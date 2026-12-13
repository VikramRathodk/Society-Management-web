import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { homeFor } from '../../core/auth/auth.store';
import {
  Plan,
  PlatformInvoiceSummary,
  Society,
  SocietyApplication,
  SocietySubscription,
} from '../../core/models';
import { PlatformOverview, attentionItems, lastMonths, monthlyRevenue } from './platform-overview';

const NOW = new Date('2026-12-13T12:00:00Z').getTime();
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

const plan = (name: string, price: number): Plan =>
  ({
    id: price,
    code: name.toUpperCase(),
    name,
    priceMonthly: price,
    priceYearly: price * 10,
  }) as Plan;

const society = (
  id: number,
  name: string,
  status: 'SETUP' | 'LIVE',
  createdDaysAgo: number,
): Society => ({
  id,
  name,
  address: null,
  complexId: null,
  status,
  source: 'SELF_SIGNUP',
  createdAt: daysAgo(createdDaysAgo),
  wentLiveAt: status === 'LIVE' ? daysAgo(createdDaysAgo - 1) : null,
  registrationNumber: null,
  city: 'Pune',
  state: null,
  pincode: null,
  contactPhone: null,
  contactEmail: null,
  hasLogo: false,
  notes: null,
});

const subscription = (
  societyId: number,
  p: Plan,
  status: SocietySubscription['status'],
  cycle: SocietySubscription['cycle'],
  charge: number,
  flats = 40,
): SocietySubscription =>
  ({
    societyId,
    societyName: `Society ${societyId}`,
    plan: p,
    status,
    cycle,
    chargePerPeriod: charge,
    flats,
  }) as SocietySubscription;

const application = (name: string, createdDaysAgo: number): SocietyApplication =>
  ({
    id: createdDaysAgo,
    societyName: name,
    city: 'Nashik',
    approxFlats: 64,
    status: 'PENDING',
    createdAt: daysAgo(createdDaysAgo),
  }) as SocietyApplication;

const invoice = (
  societyName: string,
  balance: number,
  dueDaysAgo: number,
): PlatformInvoiceSummary =>
  ({
    id: 1,
    number: 'SV-1',
    societyId: 5,
    societyName,
    balance,
    total: balance,
    dueOn: daysAgo(dueDaysAgo),
    overdue: true,
  }) as PlatformInvoiceSummary;

const free = plan('Free', 0);
const basic = plan('Basic', 999);

describe('platform overview figures', () => {
  it('counts monthly revenue from paying societies, spreading yearly plans over 12 months', () => {
    const subs = [
      subscription(1, basic, 'ACTIVE', 'MONTHLY', 999),
      subscription(2, basic, 'PAST_DUE', 'YEARLY', 12_000),
      subscription(3, free, 'ACTIVE', 'MONTHLY', 0),
      subscription(4, basic, 'CANCELLED', 'MONTHLY', 999),
      subscription(5, basic, 'SUSPENDED', 'MONTHLY', 999),
    ];
    expect(monthlyRevenue(subs)).toBe(999 + 1000);
  });

  it('reads the charge by the scheduled cycle, since it is for the next period', () => {
    const switching = {
      ...subscription(1, basic, 'ACTIVE', 'MONTHLY', 12_000),
      pendingCycle: 'YEARLY' as const,
    };
    expect(monthlyRevenue([switching])).toBe(1000);
  });

  it('lists what needs attention, most urgent first, and leaves fresh setups alone', () => {
    const items = attentionItems(
      {
        societies: [
          society(1, 'Fresh CHS', 'SETUP', 3),
          society(2, 'Stuck CHS', 'SETUP', 30),
          society(3, 'Live CHS', 'LIVE', 60),
        ],
        applications: [application('Lake View', 3)],
        subscriptions: [subscription(9, basic, 'SUSPENDED', 'MONTHLY', 999)],
        overdueInvoices: [invoice('Avengers Tower', 2598, 5)],
      },
      NOW,
    );
    expect(items.map((i) => i.title)).toEqual([
      'Lake View',
      'Avengers Tower',
      'Society 9',
      'Stuck CHS',
    ]);
    expect(items[0]).toMatchObject({
      label: 'Waiting 3 days',
      tone: 'warning',
      link: '/registrations',
    });
    expect(items[1]).toMatchObject({ label: '5 days overdue', tone: 'danger' });
    expect(items[1].detail).toContain('₹2,598');
    expect(items[3]).toMatchObject({ label: '30 days since sign-up', link: '/societies/2' });
  });

  it('labels the last six months oldest first', () => {
    const months = lastMonths(6, new Date(2026, 11, 13));
    expect(months).toHaveLength(6);
    expect(months[0].label).toContain('Jul');
    expect(months[5].label).toContain('Dec');
  });

  it('sends the platform team to the overview and everyone else to the dashboard', () => {
    expect(homeFor({ canOnPlatform: (p) => p === 'PLATFORM.BILLING.VIEW' })).toBe('/platform');
    expect(homeFor({ canOnPlatform: () => false })).toBe('/dashboard');
  });
});

describe('PlatformOverview', () => {
  let fixture: ComponentFixture<PlatformOverview>;
  let http: HttpTestingController;
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [PlatformOverview],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PlatformOverview);
    await fixture.whenStable();
  });

  function respond(opts: { failInvoices?: boolean } = {}): void {
    http
      .expectOne('/api/societies')
      .flush([society(1, 'Stark Tower', 'LIVE', 40), society(2, 'Slow Start CHS', 'SETUP', 45)]);
    http
      .expectOne(
        (r) => r.url === '/api/society-applications' && r.params.get('status') === 'PENDING',
      )
      .flush([application('Lake View', 1)]);
    http
      .expectOne('/api/platform/subscriptions')
      .flush([
        subscription(1, basic, 'ACTIVE', 'MONTHLY', 999, 120),
        subscription(2, free, 'ACTIVE', 'MONTHLY', 0, 16),
      ]);
    const inv = http.expectOne(
      (r) => r.url === '/api/platform/invoices' && r.params.get('overdue') === 'true',
    );
    if (opts.failInvoices) inv.flush('boom', { status: 500, statusText: 'Server error' });
    else inv.flush([invoice('Stark Tower', 2598, 4)]);
  }

  it('shows the platform numbers and what needs attention', async () => {
    respond();
    await fixture.whenStable();
    expect(text()).toContain('Platform overview');
    expect(text()).toContain('Lake View');
    expect(text()).toContain('Slow Start CHS');
    expect(text()).toContain('Invoice SV-1');
    expect(text()).toContain('Recently joined');
    const flats = fixture.nativeElement.querySelector('app-stat-card[label="Flats on Sahvasa"]');
    expect(flats.getAttribute('ng-reflect-value') ?? flats.textContent).toContain('136');
  });

  it('still shows the rest when one list fails to load', async () => {
    respond({ failInvoices: true });
    await fixture.whenStable();
    expect(text()).toContain('Lake View');
    expect(text()).not.toContain('Invoice SV-1');
    expect(text()).not.toContain("Couldn't load");
  });

  it('offers a retry when the societies themselves fail', async () => {
    http.expectOne('/api/societies').flush('boom', { status: 500, statusText: 'Server error' });
    await fixture.whenStable(); // the other requests are cancelled with it
    expect(http.match(() => true).every((r) => r.cancelled)).toBe(true);
    expect(text()).toContain("Couldn't load the platform figures.");
  });
});
