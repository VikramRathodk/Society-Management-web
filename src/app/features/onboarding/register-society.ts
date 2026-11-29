import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

import { IndiaState, LocationApi } from '../../core/api/location.api';
import { OnboardingApi } from '../../core/api/onboarding.api';
import { AuthStore } from '../../core/auth/auth.store';
import { errorMessage } from '../../core/auth/error.interceptor';
import { ApplicationStatusView } from '../../core/models';
import { SocietyContextStore } from '../../core/society-context/society-context.store';
import { AuthPanel, AuthPanelItem } from '../../shared/auth-panel';
import { ThemeToggle } from '../../shared/theme-toggle';
import { Logo, StatusPill } from '../../shared/ui';
import { PHONE_PATTERN } from '../societies/society-create-dialog';
import { APPLICATION_STATUS } from './onboarding-ui';

type Mode = 'register' | 'status';

/**
 * Public: a secretary registers their society, in two steps (the society, then themselves). With the
 * backend's auto-approve on (the default) the society and account exist the moment they submit, so they are
 * signed in and taken to its setup; otherwise the registration waits for the platform and they see its
 * number. The same page looks up a registration by its number and phone. A signed-in user registers with
 * their own account.
 */
@Component({
  selector: 'app-register-society',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatAutocompleteModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    StatusPill,
    Logo,
    AuthPanel,
    ThemeToggle,
  ],
  templateUrl: './register-society.html',
  styleUrl: './register-society.scss',
})
export class RegisterSociety {
  private readonly api = inject(OnboardingApi);
  private readonly locations = inject(LocationApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly ctx = inject(SocietyContextStore);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthStore);

  protected readonly enabled = signal<boolean | null>(null);
  protected readonly mode = signal<Mode>('register');
  protected readonly saving = signal(false);
  protected readonly hidePassword = signal(true);
  /** The register form's two steps: 1, the society; 2, the applicant. */
  protected readonly step = signal<1 | 2>(1);
  protected readonly error = signal<string | null>(null);
  protected readonly submitted = signal<{ view: ApplicationStatusView; phone: string } | null>(
    null,
  );
  protected readonly found = signal<ApplicationStatusView | null>(null);
  protected readonly lookupError = signal<string | null>(null);
  /** What happens after this form, on the picture side: the landing page's "How it starts". */
  protected readonly steps: AuthPanelItem[] = [
    { icon: 'app_registration', text: 'Register your society', detail: 'This form. Takes a few minutes.' },
    { icon: 'login', text: "You're in straight away", detail: 'Your account is ready the moment you register.' },
    { icon: 'apartment', text: 'Add wings, flats and residents', detail: 'From a pattern and a spreadsheet.' },
    { icon: 'qr_code_2', text: 'Invite everyone', detail: 'Residents join by link or QR code.' },
  ];
  protected readonly statusOf = (s: ApplicationStatusView) => APPLICATION_STATUS[s.status];

  /** India's states and union territories (empty if the list can't load: then any name is accepted). */
  protected readonly states = toSignal(
    this.locations.states().pipe(catchError(() => of([] as IndiaState[]))),
    { initialValue: [] as IndiaState[] },
  );

  protected readonly form = this.fb.group({
    societyName: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    state: [
      '',
      [Validators.required, Validators.maxLength(60), (c: AbstractControl) => this.knownState(c)],
    ],
    city: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    address: ['', Validators.maxLength(500)],
    applicantName: ['', Validators.maxLength(255)],
    applicantPhone: ['', Validators.pattern(PHONE_PATTERN)],
    applicantEmail: ['', [Validators.email, Validators.maxLength(255)]],
    password: ['', [Validators.minLength(8), Validators.maxLength(72)]],
    message: ['', Validators.maxLength(1000)],
  });

  private readonly stateText = toSignal(
    this.form.controls.state.valueChanges.pipe(startWith('')),
    { initialValue: '' },
  );
  /** States matching what is typed in the State field. */
  protected readonly stateOptions = computed(() => {
    const q = this.stateText().trim().toLowerCase();
    return this.states().filter((s) => s.name.toLowerCase().includes(q));
  });
  /** The chosen state, once the typed text matches one. */
  protected readonly selectedState = computed(() => this.findState(this.stateText()));

  /** The chosen state's main cities; any other town can still be typed. */
  private readonly cities = toSignal(
    this.form.controls.state.valueChanges.pipe(
      map((v) => this.findState(v)?.code ?? null),
      distinctUntilChanged(),
      switchMap(
        (code): Observable<string[]> =>
          code ? this.locations.cities(code).pipe(catchError(() => of([] as string[]))) : of([]),
      ),
    ),
    { initialValue: [] as string[] },
  );
  private readonly cityText = toSignal(this.form.controls.city.valueChanges.pipe(startWith('')), {
    initialValue: '',
  });
  protected readonly cityOptions = computed(() => {
    const q = this.cityText().trim().toLowerCase();
    return this.cities()
      .filter((c) => c.toLowerCase().includes(q))
      .slice(0, 50);
  });

  protected readonly lookup = this.fb.group({
    number: this.fb.control<number | null>(null, Validators.required),
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
  });

  constructor() {
    const q = inject(ActivatedRoute).snapshot.queryParamMap;
    if (q.get('number')) {
      this.mode.set('status');
      this.lookup.patchValue({ number: Number(q.get('number')), phone: q.get('phone') ?? '' });
    }
    // New applicants need their own name, mobile number, email and password.
    if (!this.auth.isAuthenticated()) {
      for (const name of ['applicantName', 'applicantPhone', 'applicantEmail', 'password'] as const) {
        this.form.controls[name].addValidators(Validators.required);
      }
    }
    this.api.selfSignupEnabled().subscribe({
      next: (on) => this.enabled.set(on),
      error: () => this.enabled.set(true), // the form still answers if registration is closed
    });
  }

  /** Step 1 → 2, once the society's fields are valid. */
  protected next(): void {
    if (this.markStepOne()) this.step.set(2);
  }

  /** Touches the society's fields so their errors show; true when they are all valid. */
  private markStepOne(): boolean {
    const c = this.form.controls;
    const fields = [c.societyName, c.state, c.city, c.address];
    fields.forEach((f) => f.markAsTouched());
    return fields.every((f) => f.valid);
  }

  protected submit(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      // A problem in the first step: go back to it, where the error is.
      if (!this.markStepOne()) this.step.set(1);
      return;
    }
    const v = this.form.getRawValue();
    const t = (s: string) => s.trim() || undefined;
    const signedIn = this.auth.isAuthenticated();
    this.saving.set(true);
    this.error.set(null);
    this.api
      .apply({
        societyName: v.societyName.trim(),
        city: v.city.trim(),
        state: this.findState(v.state)?.name ?? v.state.trim(),
        address: t(v.address),
        message: t(v.message),
        ...(signedIn
          ? {}
          : {
              applicantName: t(v.applicantName),
              applicantPhone: t(v.applicantPhone),
              applicantEmail: t(v.applicantEmail),
              password: v.password,
            }),
      })
      .subscribe({
        next: (view) => {
          const phone = signedIn ? (this.auth.user()?.phone ?? '') : v.applicantPhone.trim();
          // Approved at once (auto-approve): sign in and open the society's setup.
          if (view.status === 'APPROVED' && view.societyId) {
            this.openSetup(view, phone, signedIn ? null : v.password);
          } else {
            this.saving.set(false);
            this.submitted.set({ view, phone });
          }
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.error.set(errorMessage(err));
        },
      });
  }

  /**
   * The society exists already: sign in (or reload a signed-in applicant's roles) and go to its setup.
   * If that fails, show the thank-you page instead, which offers "Sign in".
   */
  private openSetup(view: ApplicationStatusView, phone: string, password: string | null): void {
    const signIn$ = password === null ? this.auth.restore() : this.auth.login({ phone, password });
    signIn$.pipe(switchMap(() => this.ctx.load())).subscribe({
      next: () => void this.router.navigate(['/societies', view.societyId, 'setup']),
      error: () => {
        this.saving.set(false);
        this.submitted.set({ view, phone });
      },
    });
  }

  private findState(name: string): IndiaState | undefined {
    const n = name.trim().toLowerCase();
    return n ? this.states().find((s) => s.name.toLowerCase() === n) : undefined;
  }

  /** The State must be one from the list, once the list has loaded. */
  private knownState(c: AbstractControl): ValidationErrors | null {
    const value = (c.value as string).trim();
    // Runs once before `states` exists (the form is built first).
    if (!value || !this.states?.().length) return null;
    return this.findState(value) ? null : { unknownState: true };
  }

  protected check(): void {
    if (this.lookup.invalid) {
      this.lookup.markAllAsTouched();
      return;
    }
    const { number, phone } = this.lookup.getRawValue();
    this.lookupError.set(null);
    this.found.set(null);
    this.api.applicationStatus(number!, phone.trim()).subscribe({
      next: (view) => this.found.set(view),
      error: (err: HttpErrorResponse) => this.lookupError.set(errorMessage(err)),
    });
  }

  protected showStatus(): void {
    const s = this.submitted();
    if (s) this.lookup.patchValue({ number: s.view.number, phone: s.phone });
    this.submitted.set(null); // leave the thank-you page for the lookup
    this.mode.set('status');
    this.check();
  }

  /** A signed-in applicant who was just approved: load the new role and open the setup. */
  protected openSociety(): void {
    this.auth
      .restore()
      .pipe(switchMap(() => this.ctx.load()))
      .subscribe(() => void this.router.navigate(['/dashboard']));
  }
}
