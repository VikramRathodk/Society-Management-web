import { closedWithResult } from './dialog-result';

describe('closedWithResult', () => {
  it('treats Escape, a click outside and a bare Cancel button as cancelled', () => {
    expect(closedWithResult(undefined)).toBe(false);
    expect(closedWithResult('')).toBe(false);
  });

  it('passes a saved result through, falsy values included', () => {
    expect(closedWithResult({ id: 1 })).toBe(true);
    expect(closedWithResult(0)).toBe(true);
    expect(closedWithResult(false)).toBe(true);
    expect(closedWithResult(null)).toBe(true);
  });
});
