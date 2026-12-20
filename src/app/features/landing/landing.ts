import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';

import { ModuleApi } from '../../core/api/module.api';
import { OnboardingApi } from '../../core/api/onboarding.api';
import { SubscriptionApi } from '../../core/api/subscription.api';
import { AppModule, Plan, PlanQuote, PlanRecommendation } from '../../core/models';
import { Logo, motionAllowed } from '../../shared/ui';

/**
 * Sales and business details. Anything that needs a real fact stays hidden until it is filled in, so the
 * page never shows a dead link or a made-up claim. Prices come from the plans the platform offers.
 */
export const LANDING = {
  /** e.g. 'hello@yourdomain.in': the footer's contact. */
  contactEmail: 'rathodvikramk382@gmail.com' as string | null,
  /** e.g. '+91 98xxx xxxxx': call and WhatsApp links (an Indian mobile number). */
  contactPhone: '+91 99211 20829' as string | null,
  /** Links in the footer's Legal column; each one shows once it is filled in. */
  privacyUrl: '/privacy' as string | null,
  termsUrl: '/terms' as string | null,
  /**
   * Who runs the business, for the footer's last line: the registered name (else "Sahvasa"), the city or
   * address, and the GSTIN once there is one. Each part shows only when filled in.
   */
  business: {
    legalName: 'Vikram Ganpat Rathod' as string | null,
    address: 'Mumbai, Maharashtra' as string | null,
    gstin: null as string | null,
  },
  /**
   * "Who builds Sahvasa": a real person and a few lines in their own words. The section stays hidden until
   * a name and a note are filled in. photo: a file in public/landing/, e.g. 'landing/founder.jpg'.
   */
  about: {
    name: 'Vikram Rathod' as string | null,
    role: 'Founder' as string | null,
    note: [
      'I build Sahvasa so that a housing society’s committee can run maintenance, the gate and the accounts from one place, instead of notebooks, spreadsheets and WhatsApp groups.',
      'It’s built in Maharashtra, for the way societies here work: monthly maintenance with sinking and repair funds, a visitor register at the gate, AGMs with quorum and voting, and books an auditor can check.',
      'If you’re on a committee and want to try it, message me on WhatsApp or email. I’ll help you set it up.',
    ] as string[],
    photo: null as string | null,
  },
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

/**
 * Screenshots of the real app (public/landing/screens/), taken from a made-up demo society: Green Valley CHS,
 * 56 flats, fictional names and numbers.
 */
const SHOT = (file: string, alt: string) => ({ src: `landing/screens/${file}`, alt });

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
    return catalog
      .filter((m) => m.paid && m.status !== 'NOT_STARTED')
      .map((m) => ({ code: m.code, name: m.name }));
  }
  const codes = [...new Set(plans.flatMap((p) => p.modules).filter((c) => c !== 'ALL'))];
  return codes.map((code) => ({
    code,
    name: code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' '),
  }));
}

const includes = (plan: Plan, code: string) =>
  plan.modules.includes('ALL') || plan.modules.includes(code);

/**
 * The FAQ as schema.org FAQPage structured data, so search results can show the questions and answers. Built
 * from the questions the page shows (they depend on the plans), never from anything else.
 */
export function faqJsonLd(faqs: { q: string; a: string }[]): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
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
export function pricingCard(
  plan: Plan,
  cycle: PricingCycle = 'MONTHLY',
  catalog: AppModule[] = [],
): PricingCard {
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
  const fine = free ? 'Free for good.' : LANDING.business.gstin ? 'Plus 18% GST.' : 'No GST.';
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
    {
      label: 'Gate, visitors, staff, notices, complaints and residents',
      cells: plans.map(() => true),
    },
    ...sellableModules(plans, catalog).map((m) => ({
      label: m.name,
      cells: plans.map((p) => includes(p, m.code)),
    })),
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
 * Public home page for signed-out visitors: what it is with the real app under it, three things it does
 * (each next to its real screen), how a society starts, pricing, questions, and the action again. Light,
 * whatever theme the app was last left in: a sales page reads as a document.
 */
@Component({
  selector: 'app-landing',
  imports: [RouterLink, NgTemplateOutlet, MatButtonModule, MatIconModule, MatMenuModule, Logo],
  templateUrl: './landing.html',
  styleUrls: ['./landing.scss', './landing-sections.scss'],
})
export class Landing {
  private readonly document = inject(DOCUMENT);

  /** "Register your society" shows only while self-signup is open. */
  protected readonly registerOpen = toSignal(
    inject(OnboardingApi)
      .selfSignupEnabled()
      .pipe(catchError(() => of(false))),
    { initialValue: false },
  );

  private readonly subscriptionApi = inject(SubscriptionApi);

  /** Module names for the cards and the comparison (empty if they can't load: the plans' codes stand in). */
  private readonly catalog = toSignal(
    inject(ModuleApi)
      .publicList()
      .pipe(catchError(() => of([] as AppModule[]))),
    { initialValue: [] as AppModule[] },
  );
  /** The plans on offer; the pricing section and its nav link show once there is one. */
  private readonly offered = toSignal(
    this.subscriptionApi.publicPlans().pipe(catchError(() => of([] as Plan[]))),
    { initialValue: [] as Plan[] },
  );
  /** Prices a month or a year. */
  protected readonly cycle = signal<PricingCycle>('MONTHLY');
  protected readonly plans = computed(() =>
    this.offered().map((p) => pricingCard(p, this.cycle(), this.catalog())),
  );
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
          : this.subscriptionApi
              .quote(flats)
              .pipe(catchError(() => of(null as PlanRecommendation | null))),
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

  protected setCycle(next: PricingCycle): void {
    this.cycle.set(next);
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

  /** A plan that costs nothing is on offer: the page can honestly say "Get started free". */
  protected readonly hasFreePlan = computed(() =>
    this.offered().some((p) => p.priceMonthly === 0 && p.priceYearly === 0),
  );
  /** How many flats the free plan covers, so the page never over-promises; null when it has no limit. */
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
      return {
        label: this.hasFreePlan() ? 'Get started free' : 'Register your society',
        link: '/register-society',
        href: null,
      };
    }
    if (this.demoLink) return { label: 'Request a demo', link: null, href: this.demoLink };
    return { label: 'Log in', link: '/login', href: null };
  });

  /**
   * The terms, said right under the main button (as SaaS sign-up buttons do): who it's free for, that no
   * card is asked for, and how long setup takes. Only what is true: the flat limit comes from the plan.
   */
  protected readonly ctaTerms = computed(() => {
    const parts: string[] = [];
    if (this.hasFreePlan()) {
      const flats = this.freePlanFlats();
      parts.push(flats ? `Free for societies up to ${flats} flats` : 'Free plan');
      parts.push('No card needed');
    }
    parts.push('Set up in minutes');
    return parts.join(' · ');
  });

  /**
   * "Talk to us": WhatsApp to the contact number (how committees in India prefer to ask first), else
   * the demo email. Null when neither is filled in.
   */
  protected readonly talkLink = LANDING.contactPhone
    ? `https://wa.me/${whatsAppNumber(LANDING.contactPhone)}?text=${encodeURIComponent('Hi, I would like to know more about Sahvasa for our society.')}`
    : this.demoLink;
  protected readonly talkLabel = LANDING.contactPhone ? 'Talk to us on WhatsApp' : 'Request a demo';

  /** The real app: the hero's dashboard, and one screen per feature below. */
  protected readonly shots = {
    hero: SHOT(
      'dashboard.jpg',
      'The committee dashboard: December bills, 46 of 56 flats paid, ₹34,000 outstanding, and maintenance collected by month',
    ),
    phone: SHOT('bill.jpg', 'A resident’s December bill on a phone, paid by UPI'),
    caption: 'The committee’s dashboard and a resident’s phone. Screenshots use a sample society.',
  };

  /** Four plain facts under the hero screenshot; all true of the product today. */
  protected readonly heroFacts = [
    { icon: 'devices', label: 'Works on any phone or computer' },
    { icon: 'upload_file', label: 'Set up from your residents sheet' },
    { icon: 'lock', label: 'Each role sees only what it should' },
    { icon: 'download', label: 'Export your records anytime' },
  ];

  /** Three things a committee does every month, each next to its real screen. */
  protected readonly features = [
    {
      id: 'dues',
      kicker: 'Maintenance',
      icon: 'receipt_long',
      title: 'Bill every flat and see who has paid',
      text: 'Set your charges once: maintenance, sinking fund, repair fund. Each month the bills for every flat go out together, with late fees worked out for you. Record cash, cheque and UPI payments, and a receipt goes to the resident.',
      points: [
        'Outstanding and overdue dues for each flat',
        'Reminders to defaulters in one click',
        'Export to Excel for the auditor',
      ],
      shot: SHOT(
        'dues.jpg',
        'Maintenance dues: ₹34,000 outstanding, and each flat with an open bill and its amount',
      ),
      phone: false,
    },
    {
      id: 'gate',
      kicker: 'Gate and visitors',
      icon: 'door_front',
      title: 'A visitor register that’s kept for you',
      text: 'The guard logs each visitor with the flat and the reason. The resident approves from their phone, and the register shows who is inside and when they left.',
      points: [
        'Approve or turn away visitors from anywhere',
        'Domestic help check in with their own code',
        'Search past visitors by name, flat or phone',
      ],
      shot: SHOT(
        'visitors.jpg',
        'Today’s visitors: deliveries, a plumber and a guest, with who is waiting, inside or gone',
      ),
      phone: false,
    },
    {
      id: 'residents',
      kicker: 'For residents',
      icon: 'smartphone',
      title: 'Residents see their own bills on their phone',
      text: 'Each resident sees what their flat owes, what the charges are made of and the receipts for what they paid. They don’t see anyone else’s dues.',
      points: [
        'Bills and receipts for their own flat only',
        'Raise a complaint and follow it to closed',
        'Notices from the committee in one place',
      ],
      shot: SHOT(
        'bill.jpg',
        'A resident’s December bill on a phone: maintenance, sinking fund and repair fund, paid by UPI',
      ),
      phone: true,
    },
  ];

  /** The rest, as a plain list under the three. */
  protected readonly alsoIncluded = [
    {
      icon: 'account_balance',
      title: 'Accounts',
      text: 'Double-entry books, bank reconciliation, and the trial balance and balance sheet.',
    },
    {
      icon: 'how_to_vote',
      title: 'Meetings',
      text: 'AGM notices, attendance and quorum, secret e-voting and minutes.',
    },
    {
      icon: 'campaign',
      title: 'Notices and complaints',
      text: 'One notice board, and complaints tracked until they’re closed.',
    },
    {
      icon: 'badge',
      title: 'Staff',
      text: 'Domestic help and society staff, with ID and attendance.',
    },
    { icon: 'local_parking', title: 'Parking', text: 'Slots, stickers and visitor parking.' },
    {
      icon: 'admin_panel_settings',
      title: 'Roles',
      text: 'Everyone sees only what their role allows, from the secretary to the guard.',
    },
  ];

  /** How a society goes live: the setup wizard's three steps, in its own words. */
  protected readonly steps = [
    {
      title: 'Society profile',
      text: 'Register with the society’s name, city and your details. Your account is ready straight away.',
    },
    {
      title: 'Flats and residents',
      text: 'Upload the residents sheet you already keep. Sahvasa creates the wings and flats from it and shows any rows to fix.',
    },
    {
      title: 'Review and go live',
      text: 'Pick the chairman and committee from the sheet, check the list, and go live. Everyone gets their invitation.',
    },
  ];

  /** "Who builds Sahvasa", only once a real name and note are filled in. */
  protected readonly about = LANDING.about.name && LANDING.about.note.length ? LANDING.about : null;

  /** Real social proof only; the section stays hidden until something is filled in. */
  protected readonly proof = LANDING.proof;
  protected readonly showProof = !!LANDING.proof.quote || LANDING.proof.figures.length > 0;

  /** The header and footer menu, in page order; Pricing only while plans are on offer. */
  protected readonly navLinks = computed(() => [
    { id: 'features', label: 'Features' },
    { id: 'start', label: 'Getting started' },
    ...(this.plans().length ? [{ id: 'pricing', label: 'Pricing' }] : []),
    ...(this.about ? [{ id: 'about', label: 'About' }] : []),
    { id: 'faq', label: 'Questions' },
  ]);

  /** The questions a committee asks before signing up. */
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
        a: 'Not hard. Upload your residents sheet and Sahvasa creates the flats from it, then add opening balances so nothing starts from zero.',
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

  constructor() {
    const destroyRef = inject(DestroyRef);

    // Light while this page is open, whatever the app's theme; the app's own choice comes back on leaving.
    const root = this.document.documentElement;
    const wasDark = root.classList.contains('theme-dark');
    const wasLight = root.classList.contains('theme-light');
    root.classList.remove('theme-dark');
    root.classList.add('theme-light');
    destroyRef.onDestroy(() => {
      root.classList.toggle('theme-dark', wasDark);
      root.classList.toggle('theme-light', wasLight);
    });

    // The FAQ as structured data in <head> while this page is open (search engines run the page's script).
    const faqData = this.document.createElement('script');
    faqData.type = 'application/ld+json';
    faqData.id = 'faq-structured-data';
    this.document.head.appendChild(faqData);
    effect(() => (faqData.textContent = faqJsonLd(this.faqs())));
    destroyRef.onDestroy(() => faqData.remove());

    afterNextRender(() => {
      const view = this.document.defaultView;
      if (!view || !('IntersectionObserver' in view)) return;

      // A section counts as current while it crosses a band just below the sticky header.
      const visible = new Set<string>();
      const spy = (this.spy = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) =>
            e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id),
          );
          const order = this.sectionIds.filter((id) => visible.has(id));
          this.activeSection.set(order.at(-1) ?? null);
        },
        { rootMargin: '-80px 0px -55% 0px' },
      ));
      this.sectionIds.forEach((id) => {
        const el = this.document.getElementById(id);
        if (el) spy.observe(el);
      });

      // The feature rows rise into place as they come into view, once each; never with reduced motion.
      if (motionAllowed()) {
        this.host.classList.add('reveal-ready');
        const reveal = new IntersectionObserver(
          (entries) =>
            entries.forEach((e) => {
              if (!e.isIntersecting) return;
              e.target.classList.add('in');
              reveal.unobserve(e.target);
            }),
          { rootMargin: '0px 0px -10% 0px' },
        );
        this.host.querySelectorAll('.feature').forEach((el) => reveal.observe(el));
        destroyRef.onDestroy(() => reveal.disconnect());
      }

      const heroCta = this.host.querySelector('.hero .hero-ctas');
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
    return this.navLinks()
      .map((l) => l.id)
      .sort(
        (a, b) =>
          (this.document.getElementById(a)?.offsetTop ?? 0) -
          (this.document.getElementById(b)?.offsetTop ?? 0),
      );
  }

  /** The contact number as a tel: link (spaces dropped). */
  protected readonly phoneLink = LANDING.contactPhone
    ? 'tel:' + LANDING.contactPhone.replace(/\s+/g, '')
    : null;

  /** "Vikram Rathod" → "VR", for the founder card when there's no photo. */
  protected initials(name: string | null): string {
    return (name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('');
  }

  /** Skip link: move keyboard focus to the page content, past the header. */
  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.document.getElementById('main')?.focus();
  }
}
