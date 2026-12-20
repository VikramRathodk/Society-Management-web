import { visitStampFormat } from './visitor-ui';

describe('visitStampFormat', () => {
  // Local times, so the calendar day is the same whatever zone the tests run in.
  const logged = new Date(2026, 11, 13, 23, 18).toISOString();

  it('shows only the time on the day the visitor was logged', () => {
    expect(visitStampFormat(new Date(2026, 11, 13, 23, 40).toISOString(), logged)).toBe('h:mm a');
  });

  it('adds the date when they came in on a later day', () => {
    expect(visitStampFormat(new Date(2026, 11, 16, 22, 48).toISOString(), logged)).toBe(
      'd MMM, h:mm a',
    );
  });
});
