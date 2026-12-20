import { FormControl } from '@angular/forms';

import { fieldErrorMessage } from '../shared/field-error';
import {
  loginPhone,
  passwordMix,
  personName,
  placeName,
  societyName,
  vehicleNumber,
} from './validators';

const check = (v: (c: FormControl) => unknown, value: string) => v(new FormControl(value));

describe('shared input rules', () => {
  it('leaves empty fields to "required"', () => {
    for (const v of [personName, placeName, societyName, passwordMix, loginPhone, vehicleNumber]) {
      expect(check(v, '')).toBeNull();
    }
  });

  it('person names: letters, in any script, no digits', () => {
    expect(check(personName, 'Anita Desai')).toBeNull();
    expect(check(personName, 'अनिता')).toBeNull();
    expect(check(personName, "D'Souza")).toBeNull();
    expect(check(personName, 'A')).toEqual({ personName: true });
    expect(check(personName, 'Anita 2')).toEqual({ personName: true });
  });

  it('places and society names', () => {
    expect(check(placeName, 'Navi Mumbai')).toBeNull();
    expect(check(placeName, '400001')).toEqual({ placeName: true });
    expect(check(societyName, 'A-1 Towers CHS')).toBeNull();
    expect(check(societyName, 'AB')).toEqual({ societyName: true });
  });

  it('new passwords need a letter and a number', () => {
    expect(check(passwordMix, 'green123')).toBeNull();
    expect(check(passwordMix, 'greenvalley')).toEqual({ passwordMix: true });
    expect(check(passwordMix, '12345678')).toEqual({ passwordMix: true });
  });

  it('the sign-in phone takes 10 to 14 digits, with spaces or a +', () => {
    expect(check(loginPhone, '98765 43210')).toBeNull();
    expect(check(loginPhone, '+91 98765 43210')).toBeNull();
    expect(check(loginPhone, '98765')).toEqual({ loginPhone: true });
    expect(check(loginPhone, '98765abcde')).toEqual({ loginPhone: true });
  });

  it('vehicle numbers', () => {
    expect(check(vehicleNumber, 'MH 01 AB 1234')).toBeNull();
    expect(check(vehicleNumber, '22BH1234AA')).toBeNull();
    expect(check(vehicleNumber, 'MH01!')).toEqual({ vehicleNumber: true });
    expect(check(vehicleNumber, 'ABCDEF')).toEqual({ vehicleNumber: true });
  });

  it('every error reads the same everywhere', () => {
    const c = new FormControl('', personName);
    c.setValue('Anita 2');
    expect(fieldErrorMessage(c)).toBe('Enter a name with letters only');
    c.setErrors({ required: true });
    expect(fieldErrorMessage(c, 'the name')).toBe('Enter the name');
    c.setErrors({ maxlength: { requiredLength: 100, actualLength: 120 } });
    expect(fieldErrorMessage(c)).toBe('At most 100 characters');
    c.setErrors(null);
    expect(fieldErrorMessage(c)).toBe('');
  });
});
