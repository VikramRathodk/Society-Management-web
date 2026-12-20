import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { catchError, of, switchMap } from 'rxjs';

import { OnboardingApi } from '../../../core/api/onboarding.api';
import { AuthStore, homeFor } from '../../../core/auth/auth.store';
import { errorMessage } from '../../../core/auth/error.interceptor';
import { SocietyContextStore } from '../../../core/society-context/society-context.store';
import { AuthPanel, AuthPanelItem } from '../../../shared/auth-panel';
import { ThemeToggle } from '../../../shared/theme-toggle';
import { MobileInput, mobileValidator } from '../../../core/phone';
import { Logo } from '../../../shared/ui';

@Component({
  selector: 'app-login',
  imports: [
    MobileInput,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    RouterLink,
    Logo,
    AuthPanel,
    ThemeToggle,
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly auth = inject(AuthStore);
  private readonly ctx = inject(SocietyContextStore);
  private readonly router = inject(Router);

  /** Bound from the `?returnUrl=` query param. */
  readonly returnUrl = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    // Filled in when arriving from a just-finished registration (navigation state, never the address).
    phone: [
      ((history.state as { phone?: unknown } | null)?.phone as string | undefined) ?? '',
      [Validators.required, mobileValidator],
    ],
    password: ['', [Validators.required, Validators.maxLength(72)]],
  });
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly hidePassword = signal(true);

  /** "Register free" shows only while self-signup is open, as on the landing page. */
  protected readonly registerOpen = toSignal(
    inject(OnboardingApi)
      .selfSignupEnabled()
      .pipe(catchError(() => of(false))),
    { initialValue: false },
  );

  /** The picture side's list (shared/auth-panel.ts). */
  protected readonly points: AuthPanelItem[] = [
    { icon: 'receipt_long', text: 'Maintenance billed and collected' },
    { icon: 'door_front', text: 'Visitors approved from your phone' },
    { icon: 'account_balance', text: 'Every rupee traceable in the books' },
  ];

  protected submit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    this.auth
      .login(this.form.getRawValue())
      // Pick the society before navigating, since route guards check permissions against it.
      .pipe(switchMap(() => this.ctx.load()))
      .subscribe({
        next: () => this.router.navigateByUrl(this.safeReturnUrl()),
        error: (err: HttpErrorResponse) => {
          this.submitting.set(false);
          this.error.set(errorMessage(err));
        },
      });
  }

  /** Only follow same-app paths, so a crafted link can't redirect off-site. */
  private safeReturnUrl(): string {
    const url = this.returnUrl();
    return url && url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/login')
      ? url
      : homeFor(this.auth);
  }
}
