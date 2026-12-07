import { FormControl } from '@angular/forms';

import { mobileValidator, normalizeMobile } from './phone';

describe('mobile numbers', () => {
  it('keeps an Indian mobile as its 10 digits however it is typed', () => {
    for (const typed of ['9876543210', '98765 43210', '+91 98765-43210', '919876543210', '09876543210']) {
      expect(normalizeMobile(typed)).toBe('9876543210');
    }
    expect(normalizeMobile('+1 (415) 555-0123')).toBe('+14155550123');
  });

  it('refuses what cannot be a mobile number, like one digit too many', () => {
    for (const typed of ['99221254587', '12', '5876543210', '9.87654321E+09']) {
      expect(normalizeMobile(typed)).toBeNull();
    }
  });

  it('leaves an empty field to "required"', () => {
    expect(mobileValidator(new FormControl(''))).toBeNull();
    expect(mobileValidator(new FormControl('99221254587'))).toEqual({ mobile: true });
    expect(mobileValidator(new FormControl('+91 98765 43210'))).toBeNull();
  });
});
