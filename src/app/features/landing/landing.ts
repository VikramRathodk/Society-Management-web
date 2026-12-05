import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, effect, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';

import { ThemeStore } from '../../core/theme';
import { ModuleApi } from '../../core/api/module.api';
import { OnboardingApi } from '../../core/api/onboarding.api';
import { SubscriptionApi } from '../../core/api/subscription.api';
import { AppModule, Plan, PlanQuote, PlanRecommendation } from '../../core/models';
import { Avatar, Logo, StatusPill, motionAllowed } from '../../shared/ui';
import { LandingRoles } from './landing-roles';
import { LandingVideo } from './landing-video';
import { countPrices, startLandingMotion } from './landing-motion';

/**
 * Sales details. Sections that need them stay hidden until they're filled in, so the page never
 * shows a dead contact link. Prices come from the plans the platform offers (Billing → Plans).
 */
export const LANDING = {
  /** e.g. 'hello@yourdomain.in' — the demo request and the footer's contact. */
  contactEmail: 'rathodvikramk382@gmail.com' as string | null,
  /** e.g. '+91 98xxx xxxxx' — call and WhatsApp links (an Indian mobile number). */
  contactPhone: '+91 99211 20829' as string | null,
  /**
   * Real screenshots of the app (sample data only, no real residents). Put the files in
   * public/landing/screens/ and list them here, e.g.
   * { src: 'landing/screens/dues.png', alt: 'Dues list with paid and pending flats', caption: 'Dues at a glance' }.
   * The "See it in action" section stays hidden while this is empty.
   */
  screenshots: [] as { src: string; alt: string; caption: string }[],
  /** e.g. 'Pune, Maharashtra' — shown in the footer as "Built in …" (local trust). Hidden while empty. */
  builtIn: null as string | null,
  /** Links in the footer's Legal column; each one shows once it is filled in. */
  privacyUrl: '/privacy' as string | null,
  termsUrl: '/terms' as string | null,
  /**
   * Real social proof only, never made up. The section stays hidden until a quote or a figure is
   * filled in, e.g. quote: '…', name: 'R. Sharma', role: 'Secretary, Green Acres CHS, Pune',
   * figures: [{ value: '1,200', label: 'flats on Sahvasa' }].
   */
  proof: {
    quote: null as string | null,
    name: null as string | null,
    role: null as string | null,
    figures: [] as { value: string; label: string }[],
  },
};

/** One pricing card. */
export interface PricingCard {
  id: number;
  name: string;
  /** "₹699", or "Free". */
  price: string;
  /** "/ month", "/ year", or '' for a free plan. */
  per: string;
  blurb: string;
  points: string[];
  /** What the card itself shows: flats, extra flats and the yearly saving. */
  keyPoints: string[];
  /** What the plan includes, for the card: the core every plan has, then its paid modules by name. */
  modules: string[];
  /** "Most popular". */
  featured: boolean;
}

/** One row of the "Compare all features" table: a feature and, per plan in order, whether it is included. */
export interface CompareRow {
  label: string;
  /** Per plan: true / false, or a short value such as "Up to 50 flats". */
  cells: (boolean | string)[];
}

export type PricingCycle = 'MONTHLY' | 'YEARLY';

/**
 * The paid modules a plan can sell, in catalog order, by name (GET /api/public/modules). Modules not built yet
 * are left out, so a card never promises one. Without the catalog (it failed to load), the plans' own codes
 * stand in, readably ("ONLINE_PAYMENTS" → "Online payments").
 */
function sellableModules(plans: Plan[], catalog: AppModule[]): { code: string; name: string }[] {
  if (catalog.length) {
    return catalog.filter((m) => m.paid && m.status !== 'NOT_STARTED').map((m) => ({ code: m.code, name: m.name }));
  }
  const codes = [...new Set(plans.flatMap((p) => p.modules).filter((c) => c !== 'ALL'))];
  return codes.map((code) => ({ code, name: code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ') }));
}

const includes = (plan: Plan, code: string) => plan.modules.includes('ALL') || plan.modules.includes(code);

/**
 * The FAQ as schema.org FAQPage structured data, so search results can show the questions and answers. Built
 * from the questions the page shows (they depend on the plans), never from anything else.
 */
export function faqJsonLd(faqs: { q: string; a: string }[]): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  });
}

/** "+91 99211 20829" → "919921120829" for wa.me links; a 10-digit number gets India's 91 in front. */
export function whatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

/** "₹20" for whole rupees, "₹12.50" otherwise. */
function rupees(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * A plan as the landing page shows it: the society's price a month (or a year), the flats it covers
 * and what each one beyond costs, what's included, and the fine print.
 */
export function pricingCard(plan: Plan, cycle: PricingCycle = 'MONTHLY', catalog: AppModule[] = []): PricingCard {
  const yearly = cycle === 'YEARLY';
  const price = yearly ? plan.priceYearly : plan.priceMonthly;
  const extra = yearly ? plan.extraFlatYearly : plan.extraFlatMonthly;
  const free = plan.priceMonthly === 0 && plan.priceYearly === 0;
  const modules = [
    ...sellableModules([plan], catalog)
      .filter((m) => includes(plan, m.code))
      .map((m) => m.name),
    ...(plan.modules.includes('ALL') ? ['Every module we add later'] : []),
  ];

  const flatPoints: string[] = [];
  const stopsAtIncluded =
    plan.maxFlats != null && plan.includedFlats != null && plan.maxFlats <= plan.includedFlats;
  if (plan.maxFlats && (free || stopsAtIncluded)) {
    flatPoints.push(`Up to ${plan.maxFlats} flats`);
  } else if (plan.includedFlats) {
    flatPoints.push(`Up to ${plan.includedFlats} flats included`);
    if (extra != null && extra > 0) {
      flatPoints.push(`${rupees(extra)} ${yearly ? 'a year' : 'a month'} for each extra flat`);
    }
    if (plan.maxFlats) flatPoints.push(`At most ${plan.maxFlats} flats`);
  } else {
    flatPoints.push('Any number of flats');
  }
  const yearlyPoints: string[] = [];
  if (!free && !yearly && plan.priceMonthly > 0) {
    const saved = 12 - plan.priceYearly / plan.priceMonthly;
    yearlyPoints.push(
      saved >= 1 && Number.isInteger(saved)
        ? `Yearly: ${rupees(plan.priceYearly)} (${saved} month${saved === 1 ? '' : 's'} free)`
        : `Yearly: ${rupees(plan.priceYearly)}`,
    );
  }
  const points = [...flatPoints, CORE_POINT, ...modules, ...yearlyPoints];

  // The plan's own description as a sentence, then the fine print as a second one.
  const fine = free ? 'Free for good.' : 'Plus 18% GST.';
  const description = plan.description?.trim().replace(/[.\s]*$/, '.');
  return {
    id: plan.id,
    name: plan.name,
    price: free ? 'Free' : rupees(price),
    per: free ? '' : yearly ? '/ year' : '/ month',
    blurb: description ? `${description} ${fine}` : fine,
    points,
    keyPoints: [...flatPoints, ...yearlyPoints],
    modules: [CORE_POINT, ...modules],
    featured: plan.featured,
  };
}

/** Every plan includes these; the paid modules come on top. */
const CORE_POINT = 'Visitors, notices, complaints and residents';

/**
 * The "Compare all features" table: the flats each plan covers, the core every plan has, then one row
 * per paid module, ticked where the plan includes it (ALL = every module, and the ones added later).
 */
export function compareRows(plans: Plan[], catalog: AppModule[] = []): CompareRow[] {
  return [
    {
      label: 'Flats',
      cells: plans.map((p) =>
        p.maxFlats && (p.includedFlats == null || p.maxFlats <= p.includedFlats)
          ? `Up to ${p.maxFlats}`
          : p.includedFlats
            ? `${p.includedFlats} included`
            : 'Any number',
      ),
    },
    { label: 'Gate, visitors, staff, notices, complaints and residents', cells: plans.map(() => true) },
    ...sellableModules(plans, catalog).map((m) => ({ label: m.name, cells: plans.map((p) => includes(p, m.code)) })),
    { label: 'Every module we add later', cells: plans.map((p) => p.modules.includes('ALL')) },
  ];
}

/** What a plan costs a society of the size typed in, as its card shows it. */
export interface CardQuote {
  /** "₹795 / month for your 58 flats" */
  total: string;
  /** "₹699 + 8 extra flats × ₹12" when there are extra flats. */
  breakdown: string | null;
  fits: boolean;
  recommended: boolean;
}

export function cardQuote(q: PlanQuote, cycle: PricingCycle): CardQuote {
  const yearly = cycle === 'YEARLY';
  const total = yearly ? q.yearly : q.monthly;
  const price = yearly ? q.plan.priceYearly : q.plan.priceMonthly;
  const extra = yearly ? q.plan.extraFlatYearly : q.plan.extraFlatMonthly;
  const flats = `${q.flats} flat${q.flats === 1 ? '' : 's'}`;
  return {
    total: !q.fits
      ? `Too small for ${flats}`
      : total === 0
        ? `Free for your ${flats}`
        : `${rupees(total)} ${yearly ? '/ year' : '/ month'} for your ${flats}`,
    breakdown:
      q.fits && q.extraFlats > 0 && extra != null
        ? `${rupees(price)} + ${q.extraFlats} extra flat${q.extraFlats === 1 ? '' : 's'} × ${rupees(extra)}`
        : null,
    fits: q.fits,
    recommended: q.recommended,
  };
}

/**
 * Runs `tick` every `ms` once the page has rendered, unless motion is reduced or the tab is hidden;
 * stops on destroy. Call from a constructor or field initializer (it injects).
 */
function liveTicker(ms: number, tick: () => void): void {
  const destroyRef = inject(DestroyRef);
  afterNextRender(() => {
    if (!motionAllowed()) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') tick();
    }, ms);
    destroyRef.onDestroy(() => clearInterval(id));
  });
}

interface GateRow {
  id: number;
  name: string;
  meta: string;
  status: 'Waiting' | 'Approved' | 'Inside';
  tone: 'warning' | 'success' | 'primary';
}

interface WhyRow {
  id: 'dues' | 'books' | 'gate' | 'vote';
  kicker: string;
  title: string;
  text: string;
  points: string[];
}

/**
 * "Why Sahvasa": maintenance first (the feature committees buy it for), then the books, the gate and meetings, each next to a live miniature of the real screen
 * (sample data, hidden from assistive tech). Rows alternate sides on wide screens.
 */
@Component({
  selector: 'app-landing-why',
  imports: [MatIconModule, Avatar, StatusPill],
  template: `
    @for (r of rows; track r.id; let i = $index) {
      <article class="row" [class.flip]="i % 2 === 1">
        <div class="text">
          <p class="kicker">{{ r.kicker }}</p>
          <h3>{{ r.title }}</h3>
          <p class="body">{{ r.text }}</p>
          <ul>
            @for (point of r.points; track point) {
              <li><mat-icon aria-hidden="true">check_circle</mat-icon>{{ point }}</li>
            }
          </ul>
        </div>

        <div class="stage" aria-hidden="true">
          @switch (r.id) {
            @case ('dues') {
              <div class="card">
                <div class="card-head">
                  <span>November maintenance · Wing A</span>
                  <app-status-pill tone="primary">Issued</app-status-pill>
                </div>
                <div class="collected">
                  <span><strong>31 of 36</strong> flats paid</span>
                  <span class="meter"><span style="width: 86%"></span></span>
                </div>
                @for (d of dues; track d.flat) {
                  <div class="gate-row">
                    <span class="flat">{{ d.flat }}</span>
                    <span class="who"
                      ><strong>{{ d.amount }}</strong
                      ><small>{{ d.note }}</small></span
                    >
                    <app-status-pill [tone]="d.tone">{{ d.status }}</app-status-pill>
                  </div>
                }
                <div class="card-foot"><mat-icon>notifications_active</mat-icon>Reminder sent to 5 flats with dues</div>
              </div>
            }
            @case ('books') {
              <div class="card">
                <div class="card-head">
                  <span>Bank reconciliation · November</span>
                  <app-status-pill tone="success">Matched</app-status-pill>
                </div>
                <div class="match">
                  <span class="side"><small>Bank</small>NEFT · 18 Nov<strong>₹12,000</strong></span>
                  <span class="link"><mat-icon>link</mat-icon></span>
                  <span class="side"><small>Books</small>Lift maintenance<strong>₹12,000</strong></span>
                </div>
                <ol class="trail">
                  @for (t of trail; track t.text) {
                    <li>
                      <mat-icon>{{ t.icon }}</mat-icon>
                      <span
                        ><strong>{{ t.who }}</strong> {{ t.text }}</span
                      >
                      <small>{{ t.at }}</small>
                    </li>
                  }
                </ol>
                <div class="card-foot"><mat-icon>lock</mat-icon>Books locked up to 30 Nov</div>
              </div>
            }
            @case ('gate') {
              <div class="card">
                <div class="card-head">
                  <span class="live"><span class="live-dot"></span>Live gate board</span>
                  <span>{{ insideCount() }} inside</span>
                </div>
                @for (v of gateRows(); track v.id) {
                  <div class="gate-row enter">
                    <app-avatar [name]="v.name" [size]="32" />
                    <span class="who"
                      ><strong>{{ v.name }}</strong
                      ><small>{{ v.meta }}</small></span
                    >
                    <app-status-pill [tone]="v.tone">{{ v.status }}</app-status-pill>
                  </div>
                }
              </div>
            }
            @case ('vote') {
              <div class="card">
                <div class="card-head">
                  <span>Resolution 4 · AGM 2026</span>
                  <app-status-pill tone="primary">Voting open</app-status-pill>
                </div>
                <p class="motion">Repaint the building exterior, ₹18.5 lakh from the sinking fund</p>
                @for (o of ballot; track o.label) {
                  <div class="bar">
                    <span class="label">{{ o.label }}</span>
                    <span class="track"><span class="fill" [class]="o.tone" [style.width.%]="o.pct"></span></span>
                    <strong>{{ o.pct }}%</strong>
                  </div>
                }
                <div class="card-foot"><mat-icon>how_to_vote</mat-icon>Secret ballot · 81 of 96 flats voted</div>
              </div>
            }
          }
        </div>
      </article>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 72px;
    }

    .row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
      align-items: center;
      gap: 56px;

      &.flip .text {
        order: 2;
      }
    }

    .num {
      display: block;
      margin-bottom: 4px;
      // Brand teal, not amber: amber is kept for the main button.
      color: var(--app-highlight);
      font-family: var(--app-font-display);
      font-size: 2.5rem;
      font-weight: 600;
      line-height: 1;
    }

    .kicker {
      margin: 0 0 6px;
      color: var(--mat-sys-primary);
      font: var(--mat-sys-label-large);
    }

    h3 {
      margin: 0 0 12px;
      color: var(--app-heading);
      font-family: var(--app-font-display);
      font-size: clamp(1.5rem, 1.1rem + 1.4vw, 2.1rem);
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.15;
      text-wrap: balance;
    }

    .body {
      margin: 0 0 18px;
      max-width: 52ch;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-large);
      line-height: 1.6;
    }

    ul {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      font: var(--mat-sys-body-large);

      mat-icon {
        flex: none;
        color: var(--app-success);
      }
    }

    // The miniature sits on a soft teal stage, like a product shot.
    .stage {
      display: grid;
      place-items: center;
      padding: clamp(20px, 4vw, 44px);
      border-radius: 28px;
      background:
        radial-gradient(70% 90% at 100% 0%, color-mix(in srgb, var(--app-accent) 22%, transparent), transparent 70%),
        radial-gradient(80% 100% at 0% 100%, color-mix(in srgb, var(--mat-sys-primary) 26%, transparent), transparent 70%),
        var(--mat-sys-surface-container);
    }

    .card {
      width: min(100%, 440px);
      overflow: hidden;
      border: 1px solid var(--app-card-border);
      border-radius: 18px;
      background: var(--mat-sys-surface-container-lowest);
      box-shadow: 0 24px 48px -24px rgb(10 22 40 / 0.35);
    }

    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--mat-sys-surface-container-high);
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-label-large);
    }

    .card-foot {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 12px 16px;
      border-top: 1px solid var(--mat-sys-surface-container-high);
      background: var(--mat-sys-surface-container-low);
      color: var(--app-heading);
      font: var(--mat-sys-label-large);

      mat-icon {
        width: 18px;
        height: 18px;
        font-size: 18px;
      }
    }

    // Books
    .match {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 10px;
      padding: 14px 16px;
    }

    .side {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
      font: var(--mat-sys-body-small);

      small {
        color: var(--mat-sys-on-surface-variant);
        font: var(--mat-sys-label-small);
      }

      strong {
        font: var(--mat-sys-title-medium);
        font-variant-numeric: tabular-nums;
      }
    }

    .link {
      color: var(--app-success);
    }

    .trail {
      margin: 0;
      padding: 0 16px 8px;
      list-style: none;

      li {
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        gap: 10px;
        padding: 8px 0;
        font: var(--mat-sys-body-medium);

        & + li {
          border-top: 1px dashed var(--mat-sys-outline-variant);
        }

        mat-icon {
          width: 18px;
          height: 18px;
          font-size: 18px;
          color: var(--mat-sys-primary);
        }

        small {
          color: var(--mat-sys-on-surface-variant);
          font: var(--mat-sys-label-small);
          white-space: nowrap;
        }
      }
    }

    // Gate
    .live {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: var(--app-heading);
    }

    .live-dot {
      position: relative;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--app-success);

      &::after {
        content: '';
        position: absolute;
        inset: -4px;
        border-radius: 50%;
        background: var(--app-success);
        opacity: 0.45;
        animation: ping 1.6s ease-out infinite;
      }
    }

    // The maintenance miniature: collected so far, then one row per flat.
    .collected {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 16px 14px;
      border-bottom: 1px solid var(--mat-sys-surface-container-high);
      font: var(--mat-sys-body-medium);

      strong {
        color: var(--app-heading);
      }
    }

    .meter {
      display: block;
      height: 8px;
      overflow: hidden;
      border-radius: 4px;
      background: var(--mat-sys-surface-container-high);

      span {
        display: block;
        height: 100%;
        border-radius: 4px;
        background: var(--mat-sys-primary);
      }
    }

    .flat {
      flex: none;
      min-width: 52px;
      color: var(--app-heading);
      font: var(--mat-sys-title-small);
      font-variant-numeric: tabular-nums;
    }

    .gate-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 16px;

      & + .gate-row {
        border-top: 1px solid var(--mat-sys-surface-container-high);
      }
    }

    .who {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
      font: var(--mat-sys-body-medium);

      small {
        color: var(--mat-sys-on-surface-variant);
        font: var(--mat-sys-body-small);
      }
    }

    .enter {
      animation: row-in 500ms var(--app-ease-out) both;
    }

    @keyframes row-in {
      from {
        opacity: 0;
        transform: translateY(-10px);
      }
    }

    @keyframes ping {
      to {
        opacity: 0;
        transform: scale(2.2);
      }
    }

    // Vote
    .motion {
      margin: 0;
      padding: 14px 16px 6px;
      font: var(--mat-sys-title-small);
    }

    .bar {
      display: grid;
      grid-template-columns: 64px 1fr 40px;
      align-items: center;
      gap: 10px;
      padding: 7px 16px;
      font: var(--mat-sys-body-medium);
      font-variant-numeric: tabular-nums;

      strong {
        text-align: right;
      }
    }

    .track {
      height: 10px;
      overflow: hidden;
      border-radius: 999px;
      background: var(--mat-sys-surface-container-high);
    }

    .fill {
      display: block;
      height: 100%;
      border-radius: inherit;

      &.for {
        background: var(--app-success);
      }

      &.against {
        background: var(--app-warning);
      }

      &.abstain {
        background: var(--mat-sys-outline);
      }
    }

    .bar:last-of-type {
      padding-bottom: 14px;
    }

    @media (max-width: 959.98px) {
      :host {
        gap: 56px;
      }

      .row {
        grid-template-columns: 1fr;
        gap: 28px;

        &.flip .text {
          order: 0;
        }
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .enter,
      .live-dot::after {
        animation: none;
      }
    }
  `,
})
export class LandingWhy {
  protected readonly rows: WhyRow[] = [
    {
      id: 'dues',
      kicker: 'Maintenance',
      title: 'Maintenance, billed and collected without the chasing.',
      text: 'Set your charge heads once. Each month, preview and issue every flat’s bill in one go; late fees, advance credit and parking charges are worked out for you. Residents pay online, or you record cash and cheques, and a receipt goes out either way.',
      points: [
        'Every flat’s bill in one go, with a preview before you issue',
        'Late fees, advance credit and parking charges added for you',
        'A defaulters list, and reminders sent in one click',
      ],
    },
    {
      id: 'books',
      kicker: 'Accounts',
      title: 'Audit-ready books, all year round.',
      text: 'Real double-entry accounts, not a spreadsheet. Maintenance posts itself, large expenses need a second person’s approval, and the bank statement is matched line by line, so year-end is a report, not a rescue.',
      points: [
        'Maker–checker approval above the limit you set',
        'Bank reconciliation and lock dates for closed periods',
        'Trial balance, I&E, R&P and balance sheet, ready for your auditor',
      ],
    },
    {
      id: 'gate',
      kicker: 'Gate & security',
      title: 'A gate without the intercom.',
      text: 'The guard logs the visitor with a photo; the resident approves on their phone in seconds. Domestic help check in with their own code.',
      points: [
        'Approve or turn away visitors from anywhere',
        'Maids, cooks and drivers verified by the committee',
      ],
    },
    {
      id: 'vote',
      kicker: 'Meetings',
      title: 'AGMs members can vote in from home.',
      text: 'Send the notice, track RSVPs and quorum, and let every flat vote by secret ballot. The minutes and the resolutions register follow on their own.',
      points: [
        'One secret vote per flat',
        'Quorum and attendance worked out for you',
        'Minutes approved by someone other than the drafter',
      ],
    },
  ];

  protected readonly trail = [
    { icon: 'add_circle', who: 'Treasurer', text: 'recorded ₹12,000 for lift maintenance', at: '18 Nov' },
    { icon: 'task_alt', who: 'Secretary', text: 'approved the entry', at: '18 Nov' },
    { icon: 'sync_alt', who: 'Treasurer', text: 'matched it to the bank', at: '2 Dec' },
  ];

  /** Sample dues for the maintenance miniature (made-up flats, hidden from assistive tech). */
  protected readonly dues = [
    { flat: 'A-101', amount: '₹3,200', note: 'Paid online by UPI', status: 'Paid', tone: 'success' as const },
    { flat: 'A-102', amount: '₹3,200', note: 'Cash, receipt issued', status: 'Paid', tone: 'success' as const },
    { flat: 'A-103', amount: '₹3,450', note: 'Includes ₹250 late fee', status: 'Due', tone: 'warning' as const },
    { flat: 'A-104', amount: '₹2,700', note: '₹500 advance credit used', status: 'Paid', tone: 'success' as const },
  ];

  protected readonly ballot = [
    { label: 'For', pct: 68, tone: 'for' },
    { label: 'Against', pct: 22, tone: 'against' },
    { label: 'Abstain', pct: 10, tone: 'abstain' },
  ];

  /** Visitors who walk up to the gate in turn on the live board. */
  private readonly arrivals = [
    { name: 'Sanjay Patil', meta: 'Courier · B-101' },
    { name: 'Lakshmi Nair', meta: 'Guest · A-603' },
    { name: 'Imran Shaikh', meta: 'Electrician · C-204' },
    { name: 'Priya Desai', meta: 'Tutor · B-502' },
    { name: 'Ravi Kumar', meta: 'Delivery · A-101' },
    { name: 'Meera Iyer', meta: 'Guest · B-204' },
  ];
  private nextId = 4;
  private nextArrival = 0;

  protected readonly gateRows = signal<GateRow[]>([
    { id: 3, name: 'Anil Shah', meta: 'Plumber · C-302', status: 'Waiting', tone: 'warning' },
    { id: 2, name: 'Meera Iyer', meta: 'Guest · B-204', status: 'Approved', tone: 'success' },
    { id: 1, name: 'Ravi Kumar', meta: 'Delivery · A-101', status: 'Inside', tone: 'primary' },
    { id: 0, name: 'Farah Khan', meta: 'Cab · A-404', status: 'Inside', tone: 'primary' },
  ]);
  protected readonly insideCount = computed(
    () => 12 + this.gateRows().filter((r) => r.status === 'Inside').length,
  );

  constructor() {
    // Every beat the board moves on: waiting → approved → inside, and the next visitor arrives.
    liveTicker(1800, () => {
      this.gateRows.update((rows) => {
        const moved = rows.map((r): GateRow =>
          r.status === 'Waiting'
            ? { ...r, status: 'Approved', tone: 'success' }
            : r.status === 'Approved'
              ? { ...r, status: 'Inside', tone: 'primary' }
              : r,
        );
        const a = this.arrivals[this.nextArrival++ % this.arrivals.length];
        const fresh: GateRow = { id: this.nextId++, ...a, status: 'Waiting', tone: 'warning' };
        return [fresh, ...moved].slice(0, 4);
      });
    });
  }
}

/**
 * Public home page for signed-out visitors, built to convert: the outcome and one action first, the
 * pain it removes, three differentiators, everything included at a glance, pricing, objections, and the
 * action again (sticky on phones).
 */
@Component({
  selector: 'app-landing',
  imports: [
    RouterLink,
    NgTemplateOutlet,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    LandingWhy,
    LandingVideo,
    LandingRoles,
    Logo,
  ],
  templateUrl: './landing.html',
  styleUrls: ['./landing.scss', './landing-blocks.scss', './landing-sections.scss'],
})
export class Landing {
  private readonly document = inject(DOCUMENT);

  /** One-tap light/dark switch in the header. "System" (the default) follows the device; the first tap pins the
   *  opposite of what is showing, and the choice is shared with the app (ThemeStore). */
  private readonly theme = inject(ThemeStore);
  private readonly systemDark = signal(
    typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches,
  );
  protected readonly isDark = computed(() => {
    const mode = this.theme.mode();
    return mode === 'system' ? this.systemDark() : mode === 'dark';
  });
  protected toggleTheme(): void {
    this.theme.set(this.isDark() ? 'light' : 'dark');
  }

  /** "Register your society" shows only while self-signup is open. */
  protected readonly registerOpen = toSignal(
    inject(OnboardingApi)
      .selfSignupEnabled()
      .pipe(catchError(() => of(false))),
    { initialValue: false },
  );

  private readonly subscriptionApi = inject(SubscriptionApi);

  /** The plans on offer; the pricing section and its nav link show once there is one. */
  /** Module names for the cards and the comparison (empty if they can't load: the plans' codes stand in). */
  private readonly catalog = toSignal(
    inject(ModuleApi)
      .publicList()
      .pipe(catchError(() => of([] as AppModule[]))),
    { initialValue: [] as AppModule[] },
  );
  private readonly offered = toSignal(
    this.subscriptionApi.publicPlans().pipe(catchError(() => of([] as Plan[]))),
    { initialValue: [] as Plan[] },
  );
  /** Prices a month or a year. */
  protected readonly cycle = signal<PricingCycle>('MONTHLY');
  protected readonly plans = computed(() => this.offered().map((p) => pricingCard(p, this.cycle(), this.catalog())));
  /** "Compare all features", one column per plan in the same order as the cards. */
  protected readonly compare = computed(() => compareRows(this.offered(), this.catalog()));
  protected readonly compareOpen = signal(false);

  /** "How many flats?": what each plan costs for that many, and the one recommended. */
  protected readonly flats = signal<number | null>(null);
  private readonly recommendation = toSignal(
    toObservable(this.flats).pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap((flats) =>
        flats == null
          ? of(null)
          : this.subscriptionApi.quote(flats).pipe(catchError(() => of(null as PlanRecommendation | null))),
      ),
    ),
    { initialValue: null as PlanRecommendation | null },
  );
  /** Each card's quote, by plan id (empty until a flat count is typed). */
  protected readonly quotes = computed(() => {
    const r = this.recommendation();
    const byPlan = new Map<number, CardQuote>();
    if (r && r.flats === this.flats()) {
      r.quotes.forEach((q) => byPlan.set(q.plan.id, cardQuote(q, this.cycle())));
    }
    return byPlan;
  });
  /** A plan is recommended for the flats entered, so it (not the featured one) gets the filled button. */
  protected readonly anyRecommended = computed(() =>
    [...this.quotes().values()].some((q) => q.recommended),
  );

  protected setFlats(value: string): void {
    const n = Math.floor(Number(value));
    this.flats.set(value.trim() !== '' && Number.isFinite(n) && n >= 1 && n <= 100_000 ? n : null);
  }

  protected readonly config = LANDING;
  protected readonly year = new Date().getFullYear();
  /**
   * "Request a demo": WhatsApp with a ready message when there's a phone number (a mailto: link does
   * nothing on a computer without an email app set up), else the email.
   */
  protected readonly demoLink = LANDING.contactPhone
    ? `https://wa.me/${whatsAppNumber(LANDING.contactPhone)}?text=${encodeURIComponent('Hi, I would like a demo of Sahvasa for our society.')}`
    : LANDING.contactEmail
      ? `mailto:${LANDING.contactEmail}?subject=${encodeURIComponent('Demo request')}`
      : null;

  /** A plan that costs nothing is on offer: the page can honestly say "Start free". */
  protected readonly hasFreePlan = computed(() =>
    this.offered().some((p) => p.priceMonthly === 0 && p.priceYearly === 0),
  );
  /** How many flats the free plan covers, so the pill never over-promises; null when it has no limit. */
  protected readonly freePlanFlats = computed(() => {
    const free = this.offered().find((p) => p.priceMonthly === 0 && p.priceYearly === 0);
    return free?.maxFlats ?? free?.includedFlats ?? null;
  });

  /**
   * The one main action, the same everywhere on the page: sign up while self-signup is open, else ask
   * for a demo, else log in.
   */
  protected readonly cta = computed(() => {
    if (this.registerOpen()) {
      return { label: this.hasFreePlan() ? 'Start free' : 'Register your society', link: '/register-society', href: null };
    }
    if (this.demoLink) return { label: 'Request a demo', link: null, href: this.demoLink };
    return { label: 'Log in', link: '/login', href: null };
  });

  /**
   * "Talk to us": WhatsApp to the contact number (how committees in India prefer to ask first), else
   * the demo email. Null when neither is filled in.
   */
  protected readonly talkLink = LANDING.contactPhone
    ? `https://wa.me/${whatsAppNumber(LANDING.contactPhone)}?text=${encodeURIComponent('Hi, I would like to know more about Sahvasa for our society.')}`
    : this.demoLink;
  protected readonly talkLabel = LANDING.contactPhone ? 'Talk to us on WhatsApp' : 'Request a demo';

  /** Four things a committee can check for itself; all true of the product today. */
  protected readonly trustFacts = [
    { icon: 'account_balance', label: 'Every rupee traceable in the books' },
    { icon: 'fact_check', label: 'Large expenses need a second approval' },
    { icon: 'download', label: 'Export your records as CSV anytime' },
    { icon: 'devices', label: 'Works on any phone or computer' },
  ];

  /** One column per person who uses it, so each reader finds their part at a glance. */
  /** How a society goes live: what the setup wizard does, in the order it does it. */
  protected readonly steps = [
    {
      icon: 'app_registration',
      title: 'Register your society',
      text: 'Your society’s name, state and city, then your own details. Takes a few minutes.',
    },
    {
      icon: 'login',
      title: 'You’re in straight away',
      text: 'Your account is ready the moment you register. Need a hand? We’re a WhatsApp message away.',
    },
    {
      icon: 'apartment',
      title: 'Add wings, flats and residents',
      text: 'Create all flats from a pattern like A-101 to A-1204, and import residents from a spreadsheet.',
    },
    {
      icon: 'qr_code_2',
      title: 'Invite everyone',
      text: 'Residents join by link or QR code. Guards and the committee get their own logins.',
    },
  ];

  /** Real social proof only; the section stays hidden until something is filled in. */
  protected readonly proof = LANDING.proof;
  protected readonly showProof = !!LANDING.proof.quote || LANDING.proof.figures.length > 0;

  /** The header and footer menu, in page order; Pricing only while plans are on offer. */
  protected readonly navLinks = computed(() => [
    { id: 'who', label: 'Who it’s for' },
    { id: 'included', label: 'What’s included' },
    { id: 'start', label: 'How it starts' },
    ...(this.plans().length ? [{ id: 'pricing', label: 'Pricing' }] : []),
    { id: 'faq', label: 'FAQ' },
  ]);

  /** The everyday pain the committee knows, and what replaces it. */
  /** The old-way/new-way switch: false shows the old way, true Sahvasa's. Reduced motion starts on Sahvasa's
   *  way, since it never flips on its own. */
  protected readonly baNew = signal(!motionAllowed());
  private baTouched = false;
  protected setBa(value: boolean): void {
    this.baTouched = true;
    this.baNew.set(value);
  }

  protected readonly beforeAfter = [
    {
      icon: 'menu_book',
      before: 'Maintenance kept in notebooks and Excel files',
      after: 'Every flat’s bills and payments in one place, and the history stays when the committee changes',
    },
    {
      icon: 'chat',
      before: 'Payment screenshots lost in WhatsApp groups',
      after: 'Residents pay online and each payment is recorded against their flat automatically',
    },
    {
      icon: 'sync_alt',
      before: 'Matching the bank statement line by line at month-end',
      after: 'Import the statement and Sahvasa matches bank lines to the books for you',
    },
    {
      icon: 'notifications_active',
      before: 'Pending dues nobody follows up',
      after: 'A defaulters list, and reminders sent from the app in one click',
    },
    {
      icon: 'door_front',
      before: 'A paper register at the gate nobody reads',
      after: 'Every visitor logged with a photo, approved from the resident’s phone and searchable later',
    },
    {
      icon: 'how_to_vote',
      before: 'AGM records on someone’s laptop',
      after: 'Notices, attendance, secret e-voting and approved minutes, all kept in the app',
    },
  ];

  /**
   * "What's included" as a bento grid: the modules a committee uses most get the big tiles, each with one
   * line on what it does today. `wide` spans two columns on desktop.
   */
  protected readonly bento = [
    {
      icon: 'door_front',
      title: 'Visitor gate',
      text: 'Guards log visitors with a photo; residents approve or turn them away from their phone.',
      wide: true,
    },
    {
      icon: 'receipt_long',
      title: 'Maintenance billing',
      text: 'Bills for every flat, late fees, receipts and reminders. Residents can pay online.',
      wide: true,
    },
    {
      icon: 'account_balance',
      title: 'Accounts & bank reconciliation',
      text: 'Double-entry books with approvals, trial balance and balance sheet, and bank lines matched.',
      wide: true,
    },
    { icon: 'how_to_vote', title: 'Meetings & e-voting', text: 'Notice, quorum, secret ballot and minutes.' },
    { icon: 'campaign', title: 'Notices & complaints', text: 'One notice board; complaints tracked to closed.' },
    { icon: 'cleaning_services', title: 'Staff & domestic help', text: 'ID cards, code check-in and attendance.' },
    { icon: 'local_parking', title: 'Parking', text: 'Slots, stickers, visitor parking and fines.' },
    {
      icon: 'admin_panel_settings',
      title: 'Roles & permissions',
      text: 'Everyone sees only what their role allows, from the secretary to the guard.',
      wide: true,
    },
  ];
  /** The rest, named under the grid. */
  protected readonly alsoIncluded = 'Also included: rules and policies, reports and graphs, guided setup and invitations.';

  /** The objections a committee raises before signing up. */
  protected readonly faqs = computed(() => {
    const freeFlats = this.freePlanFlats();
    return [
      ...(this.hasFreePlan()
        ? [
            {
              q: 'What do we get on the Free plan?',
              a: `The gate and visitors, staff and domestic help, notices, complaints and your residents${
                freeFlats ? `, for societies of up to ${freeFlats} flats` : ''
              }. It doesn’t run out. When you need billing, accounts, meetings or parking, move to a paid plan.`,
            },
          ]
        : []),
      {
        q: 'When a resident pays online, where does the money go?',
        a: 'Straight to your society’s own bank account. The payment gateway collects it and transfers it to the account you link, and the payment is recorded against the flat and in your books automatically.',
      },
      {
        q: 'Can residents see each other’s dues?',
        a: 'No. Each resident sees only their own flat’s bills and payments. Committee members see what their role allows.',
      },
      {
        q: 'Who sets it up? Do we need someone technical?',
        a: 'No. The secretary or any committee member can do it from a browser, and we’re on WhatsApp or a call if you’d like a hand.',
      },
      {
        q: 'We keep everything in Excel today. How hard is it to move?',
        a: 'Not hard. Create your flats from a pattern like A-101 to A-1204, import residents from your spreadsheet, and add opening balances so nothing starts from zero.',
      },
      {
        q: 'We’re halfway through the financial year. Can we still start?',
        a: 'Yes. Enter each flat’s opening balance and your accounts’ opening balances, and carry on from there.',
      },
      {
        q: 'Is our society’s data safe?',
        a: 'Only people your society invites can sign in, and everything travels over an encrypted connection. Each role sees only what it needs, and every accounting entry is kept in an audit log.',
      },
      {
        q: 'What if we want to stop?',
        a: 'Just tell us and we’ll cancel your plan. Before that, you can export your bills, payments, accounts and other records as CSV files.',
      },
    ];
  });

  /**
   * In-page links without touching the router's URL. Focus moves to the section too, so keyboard and
   * screen-reader users continue reading from there instead of from the menu.
   */
  protected scrollTo(id: string, event: Event): void {
    event.preventDefault();
    const target = this.document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: motionAllowed() ? 'smooth' : 'auto', block: 'start' });
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }

  /** The section being read, highlighted in the header menu ("you are here"). */
  protected readonly activeSection = signal<string | null>(null);
  /** While the hero's own buttons are on screen, the phone bar stays out of the way. */
  protected readonly heroCtaVisible = signal(true);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private stopPriceCount: (() => void) | null = null;

  /** Monthly ↔ yearly. With motion allowed, each price counts from its old amount to its new one. */
  protected setCycle(next: PricingCycle): void {
    if (next === this.cycle()) return;
    const amounts = (c: PricingCycle) =>
      new Map(this.offered().map((p) => [p.id, c === 'YEARLY' ? p.priceYearly : p.priceMonthly]));
    const from = amounts(this.cycle());
    this.cycle.set(next);
    if (!motionAllowed()) return;
    this.stopPriceCount?.();
    afterNextRender(() => (this.stopPriceCount = countPrices(this.host, from, amounts(next), rupees)), {
      injector: this.injector,
    });
  }

  constructor() {
    const destroyRef = inject(DestroyRef);

    // The FAQ as structured data in <head> while this page is open (search engines run the page's script).
    const faqData = this.document.createElement('script');
    faqData.type = 'application/ld+json';
    faqData.id = 'faq-structured-data';
    this.document.head.appendChild(faqData);
    effect(() => (faqData.textContent = faqJsonLd(this.faqs())));
    destroyRef.onDestroy(() => faqData.remove());

    afterNextRender(() => {
      // The page's motion (landing-motion.ts): nothing moves when the device asks for reduced motion.
      if (motionAllowed()) {
        const stopMotion = startLandingMotion(this.host, () => {
          if (!this.baTouched) this.baNew.set(true);
        });
        destroyRef.onDestroy(() => {
          stopMotion();
          this.stopPriceCount?.();
        });
      }

      const view = this.document.defaultView;
      if (!view || !('IntersectionObserver' in view)) return;

      // A section counts as current while it crosses a band just below the sticky header.
      const visible = new Set<string>();
      const spy = (this.spy = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => (e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id)));
          const order = this.sectionIds.filter((id) => visible.has(id));
          this.activeSection.set(order.at(-1) ?? null);
        },
        { rootMargin: '-80px 0px -55% 0px' },
      ));
      this.sectionIds.forEach((id) => {
        const el = this.document.getElementById(id);
        if (el) spy.observe(el);
      });

      const heroCta = this.document.querySelector('.hero .hero-ctas');
      const bar = new IntersectionObserver(([e]) => this.heroCtaVisible.set(e.isIntersecting));
      if (heroCta) bar.observe(heroCta);

      destroyRef.onDestroy(() => {
        spy.disconnect();
        bar.disconnect();
      });
    });

    // Pricing appears only once the plans have loaded, after the first render: watch it when it does.
    afterRenderEffect(() => {
      if (!this.plans().length || !this.spy || this.pricingWatched) return;
      const pricing = this.document.getElementById('pricing');
      if (pricing) {
        this.spy.observe(pricing);
        this.pricingWatched = true;
      }
    });
  }

  private spy: IntersectionObserver | null = null;
  private pricingWatched = false;

  /** Sections the header menu links to, in page order (pricing only when shown). */
  private get sectionIds(): string[] {
    return this.navLinks().map((l) => l.id).sort(
      (a, b) =>
        (this.document.getElementById(a)?.offsetTop ?? 0) - (this.document.getElementById(b)?.offsetTop ?? 0),
    );
  }

  /** Footer facts: only what the product does today. */
  protected readonly footerFacts = [
    { icon: 'verified_user', label: 'Role-based access' },
    { icon: 'fact_check', label: 'Maker–checker approvals' },
    { icon: 'history', label: 'Complete audit trail' },
    { icon: 'receipt', label: 'GST invoices' },
  ];

  /** The contact number as a tel: link (spaces dropped). */
  protected readonly phoneLink = LANDING.contactPhone ? 'tel:' + LANDING.contactPhone.replace(/\s+/g, '') : null;

  /** Back to top: scroll up and move keyboard focus to the start of the page. */
  protected toTop(): void {
    this.document.defaultView?.scrollTo({ top: 0, behavior: 'smooth' });
    this.document.getElementById('main')?.focus({ preventScroll: true });
  }

  /** Skip link: move keyboard focus to the page content, past the header. */
  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.document.getElementById('main')?.focus();
  }
}
