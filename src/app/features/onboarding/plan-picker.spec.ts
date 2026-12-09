import { PlanQuote } from '../../core/models';
import { yearlySaving } from './plan-picker';

const quote = (monthly: number, yearly: number) => ({ monthly, yearly }) as PlanQuote;

describe('yearlySaving', () => {
  it('says whole months free when yearly is a number of months cheaper', () => {
    expect(yearlySaving(quote(699, 6990))).toBe('2 months free');
    expect(yearlySaving(quote(500, 5500))).toBe('1 month free');
  });

  it('says the rupees saved otherwise', () => {
    expect(yearlySaving(quote(699, 7500))).toBe('save ₹888');
  });

  it('says nothing for a free plan or a yearly price that saves nothing', () => {
    expect(yearlySaving(quote(0, 0))).toBeNull();
    expect(yearlySaving(quote(699, 8388))).toBeNull();
  });
});
