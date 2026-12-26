import { AppModule, Plan, PlanQuote } from '../../core/models';
import { cardQuote, compareRows, pricingCard } from './landing';

const STANDARD: Plan = {
  id: 2,
  code: 'STANDARD',
  name: 'Standard',
  description: null,
  priceMonthly: 699,
  priceYearly: 6990,
  includedFlats: 50,
  extraFlatMonthly: 12,
  extraFlatYearly: 120,
  maxFlats: null,
  modules: ['MAINTENANCE', 'FINANCE', 'POLICIES'],
  active: true,
  sortOrder: 2,
  featured: true,
  recommendedFromFlats: 31,
  onlinePaymentCommissionPercent: 0,
};

const mod = (code: string, name: string, status: AppModule['status'] = 'BUILT'): AppModule => ({
  number: 1,
  code,
  name,
  category: 'MONEY',
  categoryLabel: 'Money',
  status,
  paid: true,
  description: null,
});

/** The catalog as the landing page gets it: paid modules in order, one not built yet. */
const CATALOG: AppModule[] = [
  mod('MAINTENANCE', 'Maintenance billing'),
  mod('FINANCE', 'Finance & accounts'),
  mod('POLICIES', 'Rules & policies'),
  mod('GOVERNANCE', 'Meetings & governance'),
  mod('FACILITY', 'Facilities & amenities', 'NOT_STARTED'),
];

const FREE: Plan = {
  ...STANDARD,
  id: 1,
  code: 'FREE',
  name: 'Free',
  priceMonthly: 0,
  priceYearly: 0,
  includedFlats: 15,
  extraFlatMonthly: null,
  extraFlatYearly: null,
  maxFlats: 15,
  modules: [],
  featured: false,
  recommendedFromFlats: 1,
};

describe('pricingCard', () => {
  it('shows the price a month and the flats it covers in one line', () => {
    const card = pricingCard(STANDARD, 'MONTHLY', CATALOG);
    expect(card.name).toBe('Standard');
    expect(card.price).toBe('₹699');
    expect(card.per).toBe('/ month');
    expect(card.featured).toBe(true);
    expect(card.flats).toBe('Up to 50 flats, then ₹12 a month for each extra flat');
  });

  it('shows the yearly price and extra-flat rate in the yearly view', () => {
    const card = pricingCard(STANDARD, 'YEARLY');
    expect(card.price).toBe('₹6,990');
    expect(card.per).toBe('/ year');
    expect(card.flats).toBe('Up to 50 flats, then ₹120 a year for each extra flat');
  });

  it('a free plan says Free and its flat limit', () => {
    const card = pricingCard(FREE);
    expect(card.price).toBe('Free');
    expect(card.per).toBe('');
    expect(card.flats).toBe('Up to 15 flats');
  });

  it('says when a plan has a limit above its included flats, or none at all', () => {
    expect(pricingCard({ ...STANDARD, maxFlats: 90 }).flats).toMatch(/extra flat \(at most 90\)$/);
    expect(pricingCard({ ...STANDARD, includedFlats: null }).flats).toBe('Any number of flats');
  });

  it('lists only what it adds to the plan before it', () => {
    const premium: Plan = { ...STANDARD, id: 3, name: 'Premium', modules: ['ALL'] };
    const standard = pricingCard(STANDARD, 'MONTHLY', CATALOG, [FREE]);
    expect(standard.base).toBe('Free');
    expect(standard.modules).toEqual([
      'Maintenance billing',
      'Finance & accounts',
      'Rules & policies',
    ]);
    const top = pricingCard(premium, 'MONTHLY', CATALOG, [FREE, STANDARD]);
    expect(top.base).toBe('Standard');
    // Facilities isn't built yet: never promised on a card.
    expect(top.modules).toEqual(['Meetings & governance', 'Every module we add later']);
  });

  it('never says "everything in" a plan that has something it lacks', () => {
    const meetings: Plan = { ...STANDARD, id: 4, name: 'Meetings', modules: ['GOVERNANCE'] };
    const card = pricingCard(meetings, 'MONTHLY', CATALOG, [FREE, STANDARD]);
    expect(card.base).toBe('Free');
    expect(card.modules).toEqual(['Meetings & governance']);
  });

  it('the first plan lists what every plan has; codes stand in without the catalog', () => {
    const free = pricingCard(FREE, 'MONTHLY', CATALOG);
    expect(free.base).toBeNull();
    expect(free.modules).toEqual([
      'Gate and visitors',
      'Residents and staff',
      'Notices and complaints',
    ]);
    expect(pricingCard({ ...STANDARD, modules: ['ONLINE_PAYMENTS'] }).modules).toContain(
      'Online payments',
    );
  });
});

describe('compareRows', () => {
  it('ticks each module for the plans that include it, in plan order', () => {
    const premium: Plan = {
      ...STANDARD,
      id: 3,
      name: 'Premium',
      modules: ['ALL'],
      maxFlats: null,
      includedFlats: 75,
    };
    const rows = compareRows([FREE, STANDARD, premium], CATALOG);
    expect(rows[0]).toEqual({ label: 'Flats', cells: ['Up to 15', '50 included', '75 included'] });
    expect(rows[1].cells).toEqual([true, true, true]);
    const finance = rows.find((r) => r.label.startsWith('Finance'))!;
    expect(finance.cells).toEqual([false, true, true]);
    const meetings = rows.find((r) => r.label.startsWith('Meetings'))!;
    expect(meetings.cells).toEqual([false, false, true]);
    expect(rows.at(-1)).toEqual({
      label: 'Every module we add later',
      cells: [false, false, true],
    });
    expect(rows.some((r) => r.label.startsWith('Facilities'))).toBe(false);
  });
});

describe('cardQuote', () => {
  const quote = (over: Partial<PlanQuote>): PlanQuote => ({
    plan: STANDARD,
    flats: 58,
    extraFlats: 8,
    fits: true,
    monthly: 795,
    yearly: 7950,
    recommended: true,
    ...over,
  });

  it('shows the total for the flats typed in, with the extra flats', () => {
    const q = cardQuote(quote({}), 'MONTHLY');
    expect(q.total).toBe('₹795 / month for your 58 flats');
    expect(q.breakdown).toBe('₹699 + 8 extra flats × ₹12');
    expect(q.recommended).toBe(true);
    expect(cardQuote(quote({}), 'YEARLY').total).toBe('₹7,950 / year for your 58 flats');
  });

  it('says when a plan is too small or free', () => {
    expect(cardQuote(quote({ plan: FREE, fits: false, recommended: false }), 'MONTHLY').total).toBe(
      'Too small for 58 flats',
    );
    expect(
      cardQuote(quote({ plan: FREE, flats: 10, extraFlats: 0, monthly: 0, yearly: 0 }), 'MONTHLY')
        .total,
    ).toBe('Free for your 10 flats');
  });
});
