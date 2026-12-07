import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Shown under a mobile number field that fails `mobileValidator`. */
export const MOBILE_MESSAGE = 'Enter a 10-digit mobile number (or + and the country code)';

/**
 * The same rule as the server (Phones.kt): an Indian mobile is its 10 digits starting with 6–9, typed with
 * or without spaces, dashes, +91, 91 or a leading 0; a number from elsewhere is + and 10–14 digits.
 * Null when it can't be a mobile number.
 */
export function normalizeMobile(text: string | null | undefined): string | null {
  const raw = (text ?? '').trim();
  if (!raw || /[a-z]/i.test(raw)) return null;
  const plus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  let indian: string;
  if (plus && digits.length === 12 && digits.startsWith('91')) indian = digits.slice(2);
  else if (plus) return digits.length >= 10 && digits.length <= 14 ? `+${digits}` : null;
  else if (digits.length === 10) indian = digits;
  else if (digits.length === 12 && digits.startsWith('91')) indian = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) indian = digits.slice(1);
  else return null;
  return /^[6-9]\d{9}$/.test(indian) ? indian : null;
}

/** Validator for a mobile number field; an empty field is left to `Validators.required`. */
export function mobileValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value as string | null;
  if (!value?.trim()) return null;
  return normalizeMobile(value) ? null : { mobile: true };
}
