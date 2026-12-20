import { DashboardCounts } from '../../core/models';
import { lessWaiting } from './dashboard';

describe('lessWaiting', () => {
  const counts = (waiting: number) =>
    ({ visitors: { waiting, inside: 0, loggedToday: 1 } }) as DashboardCounts;

  it('drops the waiting count once a pending visitor is decided', () => {
    expect(lessWaiting(counts(2), true)?.visitors?.waiting).toBe(1);
  });

  it('leaves it alone when nothing pending was decided, and never goes below zero', () => {
    expect(lessWaiting(counts(2), false)?.visitors?.waiting).toBe(2);
    expect(lessWaiting(counts(0), true)?.visitors?.waiting).toBe(0);
  });

  it('copes with counts the user may not see', () => {
    expect(lessWaiting(null, true)).toBeNull();
    expect(lessWaiting({ visitors: null } as DashboardCounts, true)?.visitors).toBeNull();
  });
});
