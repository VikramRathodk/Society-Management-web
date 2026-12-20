import { AppModule, Plan, PlanQuote } from '../../core/models';
import { cardQuote, compareRows, pricingCard, whatsAppNumber } from './landing';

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
  it('shows the society price a month, the flats included, extra flats, the yearly saving and no GST (not registered)', () => {
    const card = pricingCard(STANDARD, 'MONTHLY', CATALOG);
    expect(card.name).toBe('Standard');
    expect(card.price).toBe('₹699');
    expect(card.per).toBe('/ month');
    expect(card.featured).toBe(true);
    expect(card.blurb).toBe('No GST.');
    expect(card.points[0]).toBe('Up to 50 flats included');
    expect(card.points).toContain('₹12 a month for each extra flat');
    expect(card.points).toContain('Finance & accounts');
    expect(card.points).not.toContain('Meetings & governance');
    expect(card.points).toContain('Yearly: ₹6,990 (2 months free)');
  });

  it('shows the yearly price and extra-flat rate in the yearly view', () => {
    const card = pricingCard(STANDARD, 'YEARLY');
    expect(card.price).toBe('₹6,990');
    expect(card.per).toBe('/ year');
    expect(card.points).toContain('₹120 a year for each extra flat');
    expect(card.points.some((p) => p.startsWith('Yearly:'))).toBe(false);
  });

  it('a free plan says Free and its flat limit, without GST', () => {
    const card = pricingCard(FREE);
    expect(card.price).toBe('Free');
    expect(card.per).toBe('');
    expect(card.points[0]).toBe('Up to 15 flats');
    expect(card.blurb).toBe('Free for good.');
  });

  it('ends the description as a sentence and adds the fine print after it', () => {
    expect(pricingCard({ ...STANDARD, description: 'For mid-size societies' }).blurb).toBe(
      'For mid-size societies. No GST.',
    );
    expect(pricingCard({ ...FREE, description: 'For small buildings. ' }).blurb).toBe(
      'For small buildings. Free for good.',
    );
  });

  it('ALL includes every module and the ones added later', () => {
    const points = pricingCard({ ...STANDARD, modules: ['ALL'] }, 'MONTHLY', CATALOG).points;
    expect(points).toContain('Meetings & governance');
    expect(points).toContain('Every module we add later');
    // Not built yet: never promised on a card.
    expect(points).not.toContain('Facilities & amenities');
  });

  it('lists what the plan includes on the card, by the module names in the catalog', () => {
    expect(pricingCard(STANDARD, 'MONTHLY', CATALOG).modules).toEqual([
      'Visitors, notices, complaints and residents',
      'Maintenance billing',
      'Finance & accounts',
      'Rules & policies',
    ]);
    expect(pricingCard(FREE, 'MONTHLY', CATALOG).modules).toEqual(['Visitors, notices, complaints and residents']);
    // Without the catalog, the plan's codes stand in, readably.
    expect(pricingCard({ ...STANDARD, modules: ['ONLINE_PAYMENTS'] }).modules).toContain('Online payments');
  });
});

describe('pricing card key points', () => {
  it('shows flats and the yearly saving as the key points', () => {
    const card = pricingCard(STANDARD);
    expect(card.keyPoints).toEqual([
      'Up to 50 flats included',
      '₹12 a month for each extra flat',
      'Yearly: ₹6,990 (2 months free)',
    ]);
    expect(pricingCard(FREE).keyPoints).toEqual(['Up to 15 flats']);
  });
});

describe('compareRows', () => {
  it('ticks each module for the plans that include it, in plan order', () => {
    const premium: Plan = { ...STANDARD, id: 3, name: 'Premium', modules: ['ALL'], maxFlats: null, includedFlats: 75 };
    const rows = compareRows([FREE, STANDARD, premium], CATALOG);
    expect(rows[0]).toEqual({ label: 'Flats', cells: ['Up to 15', '50 included', '75 included'] });
    expect(rows[1].cells).toEqual([true, true, true]);
    const finance = rows.find((r) => r.label.startsWith('Finance'))!;
    expect(finance.cells).toEqual([false, true, true]);
    const meetings = rows.find((r) => r.label.startsWith('Meetings'))!;
    expect(meetings.cells).toEqual([false, false, true]);
    expect(rows.at(-1)).toEqual({ label: 'Every module we add later', cells: [false, false, true] });
    expect(rows.some((r) => r.label.startsWith('Facilities'))).toBe(false);
  });
});

describe('whatsAppNumber', () => {
  it('turns an Indian number into the digits wa.me expects', () => {
    expect(whatsAppNumber('+91 99211 20829')).toBe('919921120829');
    expect(whatsAppNumber('99211 20829')).toBe('919921120829');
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
    expect(cardQuote(quote({ plan: FREE, flats: 10, extraFlats: 0, monthly: 0, yearly: 0 }), 'MONTHLY').total).toBe(
      'Free for your 10 flats',
    );
  });
});
