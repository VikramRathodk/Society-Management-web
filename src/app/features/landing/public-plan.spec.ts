import { isPublicPlan } from './landing';

describe('isPublicPlan', () => {
  it('shows real plans', () => {
    expect(isPublicPlan({ code: 'BASIC' })).toBe(true);
    expect(isPublicPlan({ code: 'FREE' })).toBe(true);
  });

  it('never shows a test plan, whatever its case', () => {
    expect(isPublicPlan({ code: 'TEST1' })).toBe(false);
    expect(isPublicPlan({ code: 'test_rupee' })).toBe(false);
  });
});
