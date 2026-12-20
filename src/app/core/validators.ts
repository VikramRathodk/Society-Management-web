import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Letters in any script (Devanagari, Gujarati and the rest count too). */
function letterCount(value: string): number {
  return (value.match(/\p{L}/gu) ?? []).length;
}

/** A person's name: at least two letters, no digits. An empty field is left to `Validators.required`. */
export function personName(control: AbstractControl): ValidationErrors | null {
  const v = ((control.value as string | null) ?? '').trim();
  if (!v) return null;
  return /\d/.test(v) || letterCount(v) < 2 ? { personName: true } : null;
}

/** A city or town: at least two letters, no digits. */
export function placeName(control: AbstractControl): ValidationErrors | null {
  const v = ((control.value as string | null) ?? '').trim();
  if (!v) return null;
  return /\d/.test(v) || letterCount(v) < 2 ? { placeName: true } : null;
}

/** A society's name: at least three characters, two of them letters ("A-1 Towers" is fine). */
export function societyName(control: AbstractControl): ValidationErrors | null {
  const v = ((control.value as string | null) ?? '').trim();
  if (!v) return null;
  return v.length < 3 || letterCount(v) < 2 ? { societyName: true } : null;
}

/** A new password has a letter and a digit (length is checked by min/maxLength). */
export function passwordMix(control: AbstractControl): ValidationErrors | null {
  const v = (control.value as string | null) ?? '';
  if (!v) return null;
  return /\p{L}/u.test(v) && /\d/.test(v) ? null : { passwordMix: true };
}

/**
 * The phone typed at sign-in: digits (with spaces, dashes, brackets or a leading +), 10 to 14 of them.
 * Looser than `mobileValidator` so an older account with an unusual number can still sign in.
 */
export function loginPhone(control: AbstractControl): ValidationErrors | null {
  const v = ((control.value as string | null) ?? '').trim();
  if (!v) return null;
  if (!/^\+?[\d\s()-]+$/.test(v)) return { loginPhone: true };
  const digits = v.replace(/\D/g, '').length;
  return digits >= 10 && digits <= 14 ? null : { loginPhone: true };
}

/** An Indian vehicle number: letters and digits with optional spaces or dashes, e.g. "MH 01 AB 1234". */
export function vehicleNumber(control: AbstractControl): ValidationErrors | null {
  const v = ((control.value as string | null) ?? '').trim();
  if (!v) return null;
  const compact = v.replace(/[\s-]/g, '');
  return /^[A-Za-z0-9\s-]+$/.test(v) &&
    compact.length >= 4 &&
    compact.length <= 12 &&
    /\d/.test(compact)
    ? null
    : { vehicleNumber: true };
}
