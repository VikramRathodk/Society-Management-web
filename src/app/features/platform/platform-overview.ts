import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, of } from 'rxjs';

import { OnboardingApi } from '../../core/api/onboarding.api';
import { SocietyApi } from '../../core/api/society.api';
import { SubscriptionApi } from '../../core/api/subscription.api';
import {
  PlatformInvoiceSummary,
  Society,
  SocietyApplication,
  SocietySubscription,
} from '../../core/models';
import { ChartSeries, ChartView } from '../../shared/chart';
import {
  EmptyState,
  PageHeader,
  Section,
  Skeleton,
  StatCard,
  StatusPill,
  Tone,
} from '../../shared/ui';
import { isFreePlan } from '../subscription/subscription-ui';

const RUPEES = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
const DAY = 86_400_000;
/** A society still setting up after this many days probably needs a call. */
export const STUCK_AFTER_DAYS = 14;

/** One thing for the platform team to look at, with where to handle it. */
export interface AttentionItem {
  kind: 'registration' | 'overdue' | 'stuck' | 'subscription';
  title: string;
  detail: string;
  link: string;
  tone: Tone;
  label: string;
  /** Sort key: bigger is more urgent. */
  weight: number;
}

export interface PlatformData {
  societies: Society[];
  applications: SocietyApplication[];
  subscriptions: SocietySubscription[];
  overdueInvoices: PlatformInvoiceSummary[];
}

/** Whole days between an ISO date and now (0 for today or a missing date). */
function daysSince(iso: string | null | undefined, now: number): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY));
}

function plural(n: number, one: string, many = one + 's'): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Monthly recurring revenue: what paying societies are charged, with yearly plans spread over
 * 12 months. The charge is for the next period, so it follows a scheduled plan or cycle change.
 */
export function monthlyRevenue(subs: SocietySubscription[]): number {
  return subs
    .filter(
      (s) =>
        (s.status === 'ACTIVE' || s.status === 'PAST_DUE') && !isFreePlan(s.pendingPlan ?? s.plan),
    )
    .reduce((sum, s) => {
      const yearly = (s.pendingCycle ?? s.cycle) === 'YEARLY';
      return sum + (yearly ? s.chargePerPeriod / 12 : s.chargePerPeriod);
    }, 0);
}

/** Everything that needs the platform team, most urgent first. */
export function attentionItems(data: PlatformData, now = Date.now()): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const a of data.applications.filter((x) => x.status === 'PENDING')) {
    const days = daysSince(a.createdAt, now);
    items.push({
      kind: 'registration',
      title: a.societyName,
      detail: `New registration · ${a.city}${a.approxFlats ? ' · about ' + a.approxFlats + ' flats' : ''}`,
      link: '/registrations',
      tone: days >= 2 ? 'warning' : 'primary',
      label: days === 0 ? 'Today' : `Waiting ${plural(days, 'day')}`,
      weight: 300 + days,
    });
  }
  for (const i of data.overdueInvoices) {
    const days = daysSince(i.dueOn, now);
    items.push({
      kind: 'overdue',
      title: i.societyName,
      detail: `Invoice ${i.number} · ${RUPEES.format(i.balance)} unpaid`,
      link: '/billing',
      tone: 'danger',
      label: days === 0 ? 'Due today' : `${plural(days, 'day')} overdue`,
      weight: 200 + days,
    });
  }
  for (const s of data.subscriptions.filter(
    (x) => x.status === 'SUSPENDED' || x.status === 'PAST_DUE',
  )) {
    items.push({
      kind: 'subscription',
      title: s.societyName ?? `Society ${s.societyId}`,
      detail: `${s.plan.name} plan`,
      link: '/billing',
      tone: s.status === 'SUSPENDED' ? 'danger' : 'warning',
      label: s.status === 'SUSPENDED' ? 'Suspended' : 'Payment late',
      weight: s.status === 'SUSPENDED' ? 150 : 120,
    });
  }
  for (const s of data.societies.filter((x) => x.status === 'SETUP')) {
    const days = daysSince(s.createdAt, now);
    if (days < STUCK_AFTER_DAYS) continue;
    items.push({
      kind: 'stuck',
      title: s.name,
      detail: `Still setting up${s.city ? ' · ' + s.city : ''}`,
      link: `/societies/${s.id}`,
      tone: 'warning',
      label: `${plural(days, 'day')} since sign-up`,
      weight: 100 + Math.min(days, 90),
    });
  }
  return items.sort((a, b) => b.weight - a.weight);
}

/** The last `months` calendar months (oldest first) as labels and keys. */
export function lastMonths(months: number, now = new Date()): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({
      key: `${d.getFullYear()}-${d.getMonth()}`,
      label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
    });
  }
  return out;
}

function monthKey(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}`;
}

/**
 * Home page for the platform team: every society at once, instead of one at a time. Numbers, what needs
 * attention (waiting registrations, overdue invoices, stuck setups, paused subscriptions), growth and the plan
 * mix. Built from the lists the platform pages already load; each part links to where it's handled.
 */
@Component({
  selector: 'app-platform-overview',
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    ChartView,
    EmptyState,
    PageHeader,
    Section,
    Skeleton,
    StatCard,
    StatusPill,
  ],
  template: `
    <app-page-header title="Platform overview" subtitle="All societies on Sahvasa">
      <a mat-stroked-button routerLink="/registrations">
        <mat-icon>how_to_reg</mat-icon>
        Registrations
      </a>
      <a mat-flat-button routerLink="/billing">
        <mat-icon>request_quote</mat-icon>
        Billing
      </a>
    </app-page-header>

    @if (loadError()) {
      <app-empty-state icon="cloud_off" message="Couldn't load the platform figures.">
        <button mat-stroked-button (click)="load()">Try again</button>
      </app-empty-state>
    } @else {
      <div class="stats">
        <app-stat-card
          icon="apartment"
          label="Live societies"
          [value]="stat(stats()?.live)"
          link="/societies"
        />
        <app-stat-card
          icon="construction"
          label="Setting up"
          [value]="stat(stats()?.settingUp)"
          link="/societies"
        />
        <app-stat-card
          icon="how_to_reg"
          label="Waiting registrations"
          [value]="stat(stats()?.waiting)"
          link="/registrations"
          [tone]="(stats()?.waiting ?? 0) > 0 ? 'warning' : 'neutral'"
        />
        <app-stat-card
          icon="trending_up"
          label="Monthly revenue"
          [value]="money(stats()?.mrr)"
          link="/billing"
          tone="success"
        />
        <app-stat-card
          icon="schedule"
          label="Overdue"
          [value]="money(stats()?.overdue)"
          link="/billing"
          [tone]="(stats()?.overdue ?? 0) > 0 ? 'warning' : 'neutral'"
        />
        <app-stat-card
          icon="door_front"
          label="Flats on Sahvasa"
          [value]="stat(stats()?.flats)"
          link="/billing"
        />
      </div>

      <div class="grid">
        <app-section
          class="attention"
          title="Needs attention"
          [subtitle]="
            attention().length ? plural(attention().length, 'item') + ', most urgent first' : null
          "
        >
          @if (loading()) {
            <app-skeleton variant="rows" [count]="4" />
          } @else if (attention().length === 0) {
            <app-empty-state
              icon="task_alt"
              message="Nothing needs you right now."
              hint="Waiting registrations, overdue invoices and societies stuck in setup show up here."
            />
          } @else {
            <ul class="rows">
              @for (item of attentionShown(); track $index) {
                <li>
                  <a [routerLink]="item.link">
                    <span class="row-icon" [attr.data-kind]="item.kind" aria-hidden="true"
                      ><mat-icon>{{ kindIcon[item.kind] }}</mat-icon></span
                    >
                    <span class="row-text">
                      <span class="row-title">{{ item.title }}</span>
                      <span class="row-sub">{{ item.detail }}</span>
                    </span>
                    <app-status-pill [tone]="item.tone" icon="none">{{
                      item.label
                    }}</app-status-pill>
                  </a>
                </li>
              }
            </ul>
            @if (attention().length > attentionShown().length) {
              <p class="more">and {{ attention().length - attentionShown().length }} more</p>
            }
          }
        </app-section>

        <app-section title="Growth" subtitle="Societies by month, last 6 months">
          <div class="chart">
            @if (loading()) {
              <app-skeleton variant="rows" [count]="3" />
            } @else {
              <app-chart
                type="bar"
                [labels]="growth().labels"
                [series]="growth().series"
                [height]="220"
                ariaLabel="New and newly live societies per month"
              />
            }
          </div>
        </app-section>

        <app-section title="Plans" subtitle="Active subscriptions">
          @if (loading()) {
            <app-skeleton variant="rows" [count]="3" />
          } @else if (plans().length === 0) {
            <app-empty-state icon="sell" message="No active subscriptions yet." />
          } @else {
            <ul class="plans">
              @for (p of plans(); track p.name) {
                <li>
                  <span class="plan-name">{{ p.name }}</span>
                  <span class="bar" aria-hidden="true"
                    ><span [style.width.%]="p.share"></span
                  ></span>
                  <span class="plan-count tabular">{{ p.count }}</span>
                </li>
              }
            </ul>
          }
        </app-section>

        <app-section title="Recently joined">
          <a sectionActions mat-button routerLink="/societies">All societies</a>
          @if (loading()) {
            <app-skeleton variant="rows" [count]="4" />
          } @else if (recent().length === 0) {
            <app-empty-state icon="apartment" message="No societies yet." />
          } @else {
            <ul class="rows">
              @for (s of recent(); track s.id) {
                <li>
                  <a [routerLink]="['/societies', s.id]">
                    <span class="row-text">
                      <span class="row-title">{{ s.name }}</span>
                      <span class="row-sub"
                        >{{ s.city || s.address || 'No address' }} · joined
                        {{ s.createdAt | date: 'd MMM y' }}</span
                      >
                    </span>
                    @if (s.status === 'SETUP') {
                      <app-status-pill tone="warning" icon="construction"
                        >Setting up</app-status-pill
                      >
                    } @else {
                      <app-status-pill tone="success">Live</app-status-pill>
                    }
                  </a>
                </li>
              }
            </ul>
          }
        </app-section>
      </div>
    }
  `,
  styles: `
    // Six numbers: three by three, or one row on wide screens (never five and a straggler).
    .stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    @media (min-width: 1400px) {
      .stats {
        grid-template-columns: repeat(6, minmax(0, 1fr));
      }
    }
    @media (max-width: 599.98px) {
      .stats {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
      gap: 16px;
      align-items: start;
    }
    .rows {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .rows li + li {
      border-top: 1px solid var(--app-card-border);
    }
    .rows a {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 56px;
      padding: 10px 16px 10px 20px;
      color: inherit;
      text-decoration: none;
    }
    .rows a:hover {
      background: color-mix(in srgb, var(--mat-sys-on-surface) 4%, transparent);
    }
    .rows a:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: -2px;
    }
    .row-icon {
      display: grid;
      flex: none;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container-high);
      color: var(--mat-sys-on-surface-variant);
    }
    .row-icon mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .row-icon[data-kind='overdue'],
    .row-icon[data-kind='subscription'] {
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
    .row-icon[data-kind='registration'] {
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
    }
    .row-icon[data-kind='stuck'] {
      background: var(--app-warning-container);
      color: var(--app-warning);
    }
    .row-text {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
    }
    .row-title {
      overflow: hidden;
      font: var(--mat-sys-label-large);
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .row-sub {
      overflow: hidden;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .more {
      margin: 0;
      padding: 10px 20px 14px;
      border-top: 1px solid var(--app-card-border);
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
    .chart {
      padding: 16px 20px 20px;
    }
    .plans {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 18px 20px 20px;
      list-style: none;
    }
    .plans li {
      display: grid;
      grid-template-columns: minmax(80px, 140px) 1fr auto;
      align-items: center;
      gap: 12px;
    }
    .plan-name {
      font: var(--mat-sys-label-large);
      font-weight: 500;
    }
    .bar {
      height: 8px;
      border-radius: 4px;
      background: var(--mat-sys-surface-container-high);
      overflow: hidden;
    }
    .bar span {
      display: block;
      height: 100%;
      border-radius: 4px;
      background: var(--mat-sys-primary);
    }
    .plan-count {
      min-width: 2ch;
      text-align: right;
      font: var(--mat-sys-label-large);
      font-weight: 600;
    }
  `,
})
export class PlatformOverview {
  private readonly societyApi = inject(SocietyApi);
  private readonly onboardingApi = inject(OnboardingApi);
  private readonly subscriptionApi = inject(SubscriptionApi);

  protected readonly loading = signal(true);
  protected readonly loadError = signal(false);
  private readonly data = signal<PlatformData | null>(null);

  protected readonly plural = plural;
  protected readonly kindIcon: Record<AttentionItem['kind'], string> = {
    registration: 'how_to_reg',
    overdue: 'receipt_long',
    subscription: 'pause_circle',
    stuck: 'construction',
  };

  protected readonly stats = computed(() => {
    const d = this.data();
    if (!d) return null;
    return {
      live: d.societies.filter((s) => s.status === 'LIVE').length,
      settingUp: d.societies.filter((s) => s.status === 'SETUP').length,
      waiting: d.applications.filter((a) => a.status === 'PENDING').length,
      mrr: monthlyRevenue(d.subscriptions),
      overdue: d.overdueInvoices.reduce((sum, i) => sum + i.balance, 0),
      flats: d.subscriptions
        .filter((s) => s.status !== 'CANCELLED')
        .reduce((sum, s) => sum + s.flats, 0),
    };
  });

  protected readonly attention = computed(() => {
    const d = this.data();
    return d ? attentionItems(d) : [];
  });
  protected readonly attentionShown = computed(() => this.attention().slice(0, 8));

  protected readonly growth = computed<{ labels: string[]; series: ChartSeries[] }>(() => {
    const months = lastMonths(6);
    const societies = this.data()?.societies ?? [];
    const count = (pick: (s: Society) => string | null) =>
      months.map((m) => societies.filter((s) => monthKey(pick(s)) === m.key).length);
    return {
      labels: months.map((m) => m.label),
      series: [
        { label: 'Signed up', data: count((s) => s.createdAt), color: 'neutral' },
        { label: 'Went live', data: count((s) => s.wentLiveAt), color: 'primary' },
      ],
    };
  });

  protected readonly plans = computed(() => {
    const active = (this.data()?.subscriptions ?? []).filter(
      (s) => s.status === 'ACTIVE' || s.status === 'PAST_DUE',
    );
    const counts = new Map<string, number>();
    for (const s of active) counts.set(s.plan.name, (counts.get(s.plan.name) ?? 0) + 1);
    const max = Math.max(1, ...counts.values());
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count, share: (count / max) * 100 }))
      .sort((a, b) => b.count - a.count);
  });

  protected readonly recent = computed(() =>
    [...(this.data()?.societies ?? [])]
      .filter((s) => s.createdAt)
      .sort((a, b) => b.createdAt!.localeCompare(a.createdAt!))
      .slice(0, 6),
  );

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    // Each list is fetched on its own, so one failing still leaves the rest of the page useful.
    const soft = <T>(source: Observable<T[]>) => source.pipe(catchError(() => of([] as T[])));
    forkJoin({
      societies: this.societyApi.list(),
      applications: soft(this.onboardingApi.applications('PENDING')),
      subscriptions: soft(this.subscriptionApi.subscriptions()),
      overdueInvoices: soft(this.subscriptionApi.allInvoices({ overdue: true })),
    }).subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
      },
      error: () => {
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  protected stat(n: number | undefined): string | null {
    return n == null ? null : String(n);
  }

  protected money(n: number | undefined): string | null {
    return n == null ? null : RUPEES.format(Math.round(n));
  }
}
