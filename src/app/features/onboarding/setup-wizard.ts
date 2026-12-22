import { Component, computed, inject, input, numberAttribute, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, filter, forkJoin, of, switchMap, tap } from 'rxjs';

import { OnboardingApi } from '../../core/api/onboarding.api';
import { SocietyApi } from '../../core/api/society.api';
import { GoLiveResponse, OnboardingChecklist, ResidentImport, SendResult, Society } from '../../core/models';
import { SocietyContextStore } from '../../core/society-context/society-context.store';
import { SubscriptionAccessStore } from '../../core/subscription/subscription-access.store';
import { confirmDialog } from '../../shared/confirm-dialog';
import { EmptyState, PageHeader, Section, Skeleton, StatusPill } from '../../shared/ui';
import { inviteDialog } from '../invitations/invite-dialog';
import { SocietyProfileForm } from '../societies/society-profile-form';
import { CommitteePicker } from './committee-picker';
import { missingProfileText, setupProgress } from './onboarding-ui';
import { PlanPicker, PlanSelection } from './plan-picker';
import { ResidentImporter } from './resident-importer';
import { SentInvitations } from './sent-invitations';
import { StructureGenerator } from './structure-generator';
import { RazorpayCheckout } from '../subscription/subscription-ui';

export type SetupStep = 'profile' | 'residents' | 'live';

const STEPS: SetupStep[] = ['profile', 'residents', 'live'];

/** Old links (?step=structure, ?step=committee) open the step that now holds them. */
const OLD_STEPS: Record<string, SetupStep> = { structure: 'residents', committee: 'live' };

/**
 * The setup wizard, three steps: the society's profile (required); flats and residents from one sheet
 * (or flats built from floors); then review, pick the committee from the sheet, and go live. Rules keep
 * their defaults and are changed later in Settings. The page stays useful after go-live (bulk flats,
 * another residents sheet).
 */
@Component({
  selector: 'app-setup-wizard',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    EmptyState,
    PageHeader,
    Section,
    Skeleton,
    StatusPill,
    SocietyProfileForm,
    CommitteePicker,
    PlanPicker,
    StructureGenerator,
    ResidentImporter,
    SentInvitations,
  ],
  templateUrl: './setup-wizard.html',
  styleUrl: './setup-wizard.scss',
})
export class SetupWizard {
  private readonly societies = inject(SocietyApi);
  private readonly api = inject(OnboardingApi);
  private readonly ctx = inject(SocietyContextStore);
  private readonly access = inject(SubscriptionAccessStore);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly checkout = inject(RazorpayCheckout);

  /** Bound from the `:id` route param. */
  readonly id = input.required({ transform: numberAttribute });

  protected readonly society = signal<Society | null>(null);
  protected readonly checklist = signal<OnboardingChecklist | null>(null);
  protected readonly loading = signal(true);
  protected readonly goingLive = signal(false);
  protected readonly wentLive = signal<SendResult | null | undefined>(undefined);
  protected readonly step = signal<SetupStep>('profile');
  /** "No sheet? Build from floors" opens the generator inside the flats & residents step. */
  protected readonly floors = signal(false);
  /** The open residents sheet, as the review step last loaded it. */
  protected readonly sheet = signal<ResidentImport | null>(null);
  /** With billing on: the plan picked to start on at go-live. */
  protected readonly plan = signal<PlanSelection | null>(null);

  protected readonly live = computed(() => this.society()?.status === 'LIVE');
  protected readonly progress = computed(() => {
    const c = this.checklist();
    return c ? setupProgress(c) : null;
  });
  protected readonly steps = computed(() => {
    const c = this.checklist();
    return [
      {
        key: 'profile' as const,
        label: 'Society profile',
        required: true,
        done: !!c?.profile.done,
        detail: c?.profile.done
          ? 'Complete'
          : `Missing ${missingProfileText(c?.profile.missing ?? [])}`,
      },
      {
        key: 'residents' as const,
        label: 'Flats & residents',
        required: false,
        done: !!c?.residents.done,
        detail: c ? `${structureLine(c)} · ${residentsDetail(c)}` : '',
      },
      {
        key: 'live' as const,
        label: 'Review & go live',
        required: false,
        done: c?.status === 'LIVE',
        detail: c?.status === 'LIVE' ? 'Live' : c?.canGoLive ? 'Ready' : 'Needs the profile',
      },
    ];
  });

  /** What going live will do, for the review step. */
  protected readonly review = computed(() => {
    const c = this.checklist();
    if (!c) return [];
    const sheet = this.sheet();
    const toFix = sheet?.withErrors ?? 0;
    return [
      {
        key: 'profile' as const,
        done: c.profile.done,
        required: true,
        label: c.profile.done ? 'Society profile complete' : 'Society profile',
        detail: c.profile.done ? '' : `Missing ${missingProfileText(c.profile.missing)}`,
      },
      {
        key: 'residents' as const,
        done: c.structure.done,
        required: false,
        label: structureLine(c),
        detail: c.structure.done ? '' : 'No flats yet: residents can’t join without one',
      },
      {
        key: 'residents' as const,
        done: c.residents.done && !toFix,
        required: false,
        label: `${c.residents.staged} ${c.residents.staged === 1 ? 'resident' : 'residents'} ready to invite`,
        detail: toFix
          ? `${toFix} ${toFix === 1 ? 'row' : 'rows'} to fix: left out until fixed`
          : c.residents.staged
            ? ''
            : 'No residents sheet yet',
      },
      {
        key: 'live' as const,
        done: c.committee.done,
        required: false,
        label: committeeLine(c),
        detail: c.committee.done ? '' : 'Optional: pick them below, or later',
      },
    ];
  });

  constructor() {
    const param = this.route.snapshot.queryParamMap.get('step');
    const asked = param ? (OLD_STEPS[param] ?? (param as SetupStep)) : null;
    if (asked && STEPS.includes(asked)) this.step.set(asked);
    if (param === 'structure') this.floors.set(true);

    toObservable(this.id)
      .pipe(
        tap((id) => {
          this.loading.set(true);
          // Links to Maintenance, Finance and Invitations work in the selected society.
          if (this.ctx.societies().some((s) => s.id === id)) this.ctx.select(id);
        }),
        switchMap((id) =>
          forkJoin({
            society: this.societies.get(id),
            checklist: this.api.checklist(id),
          }).pipe(catchError(() => of(null))),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((loaded) => {
        this.loading.set(false);
        this.society.set(loaded?.society ?? null);
        this.checklist.set(loaded?.checklist ?? null);
        // A society that is live opens on the tools rather than the profile.
        if (!asked && loaded?.society.status === 'LIVE') this.step.set('residents');
      });
  }

  protected go(step: SetupStep): void {
    this.step.set(step);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { step },
      replaceUrl: true,
    });
  }

  protected next(): void {
    const at = STEPS.indexOf(this.step());
    if (at < STEPS.length - 1) this.go(STEPS[at + 1]);
  }

  protected refresh(): void {
    this.api.checklist(this.id()).subscribe({
      next: (c) => this.checklist.set(c),
      error: () => {},
    });
  }

  protected profileSaved(society: Society): void {
    const renamed = society.name !== this.society()?.name;
    this.society.set(society);
    this.refresh();
    if (renamed) this.ctx.load().subscribe();
  }

  protected invite(): void {
    inviteDialog(this.dialog, { societyId: this.id() }).subscribe(() => this.refresh());
  }

  /** The first invoice of the chosen plan is already paid: going live finishes without paying again. */
  protected readonly firstPaid = computed(() => {
    const first = this.checklist()?.firstInvoice;
    const plan = this.plan();
    return !!first?.paid && !!plan && first.planId === plan.planId && (first.cycle === 'YEARLY') === plan.yearly;
  });

  /** "Pay and go live" when the chosen plan costs money and isn't paid yet. */
  protected readonly goLiveText = computed(() =>
    this.checklist()?.billingEnabled && this.plan()?.paid && !this.firstPaid() ? 'Pay and go live' : 'Go live',
  );

  protected goLive(): void {
    const c = this.checklist();
    if (!c?.canGoLive || this.goingLive()) return;
    const plan = c.billingEnabled ? this.plan() : null;
    if (c.billingEnabled && !plan) return;
    const staged = c.residents.staged;
    const committee = c.committee.staged;
    const payFirst = !!plan?.paid && !this.firstPaid();
    confirmDialog(this.dialog, {
      title: `Make ${c.name} live`,
      message:
        (payFirst ? 'You pay the first invoice now; the society goes live as soon as it is paid. ' : '') +
        (staged
          ? `The ${staged} residents in your sheet get their invitations now` +
            (committee ? `, and the ${committee} you picked for the committee get theirs too. ` : '. ')
          : 'Residents can be invited once it is live. ') +
        (plan ? `It starts on ${plan.label}. ` : '') +
        'This can’t be undone.',
      confirmText: this.goLiveText(),
    })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.goingLive.set(true);
          return this.api.goLive(this.id(), plan ?? undefined);
        }),
      )
      .subscribe({
        next: (res) => {
          if (res.paymentInvoiceId != null && plan) void this.payThenGoLive(res, plan);
          else this.finish(res);
        },
        error: () => this.goingLive.set(false),
      });
  }

  /** Opens Razorpay for the first invoice; once paid, goes live (the backend sees it paid). */
  private async payThenGoLive(res: GoLiveResponse, plan: PlanSelection): Promise<void> {
    this.checklist.set(res.onboarding);
    const outcome = await this.checkout.pay(res.paymentInvoiceId!);
    if (outcome.kind !== 'paid') {
      this.goingLive.set(false);
      this.snack.open(
        outcome.kind === 'failed' ? outcome.message : 'Not live yet: pay the first invoice to go live.',
        'Close',
      );
      this.refresh();
      return;
    }
    this.api.goLive(this.id(), plan).subscribe({
      next: (again) => this.finish(again),
      error: () => {
        this.goingLive.set(false);
        this.refresh();
      },
    });
  }

  private finish(res: GoLiveResponse): void {
    this.goingLive.set(false);
    this.checklist.set(res.onboarding);
    this.wentLive.set(res.residentInvitations);
    this.society.update((s) => (s ? { ...s, status: 'LIVE', wentLiveAt: res.onboarding.wentLiveAt } : s));
    this.snack.open(`${res.onboarding.name} is live`, undefined, { duration: 4000 });
    this.ctx.load().subscribe(); // the Setup banner goes away
    this.access.refresh(); // the plan now applies: the menu shows only its modules
  }
}

function committeeLine(c: OnboardingChecklist): string {
  const { members, openInvitations, staged } = c.committee;
  const parts = [`Committee: ${members} ${members === 1 ? 'member' : 'members'}`];
  if (openInvitations) parts.push(`${openInvitations} invited`);
  if (staged) parts.push(`${staged} picked from the sheet`);
  return parts.join(' · ');
}

function residentsDetail(c: OnboardingChecklist): string {
  const parts = [count(c.residents.members, 'resident')];
  if (c.residents.openInvitations) parts.push(`${c.residents.openInvitations} invited`);
  if (c.residents.staged) parts.push(`${c.residents.staged} in the sheet`);
  return parts.join(' · ');
}

function structureLine(c: OnboardingChecklist): string {
  return `${count(c.structure.wings, 'wing')} · ${count(c.structure.flats, 'flat')}`;
}

/** "1 wing", "2 wings". */
function count(n: number, word: string): string {
  return `${n} ${n === 1 ? word : word + 's'}`;
}
