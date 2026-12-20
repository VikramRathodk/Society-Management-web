import { Directive, ElementRef, inject } from '@angular/core';
import { AbstractControl, NgControl, ValidationErrors } from '@angular/forms';

/** Shown under a mobile number field that fails `mobileValidator`. */
export const MOBILE_MESSAGE = 'Enter a valid 10-digit mobile number';

/**
 * An Indian mobile as its 10 digits starting with 6–9, typed with or without spaces, dashes, +91, 91 or a
 * leading 0. Null when it can't be one. (Sahvasa is for societies in India, so numbers from elsewhere
 * aren't taken.)
 */
export function normalizeMobile(text: string | null | undefined): string | null {
  const raw = (text ?? '').trim();
  if (!raw || /[a-z]/i.test(raw)) return null;
  const digits = raw.replace(/\D/g, '');
  let indian: string;
  if (digits.length === 10) indian = digits;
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

/**
 * What a mobile number box keeps of what is typed or pasted: digits only, at most 10. A pasted
 * "+91 98765 43210" or "09876543210" becomes "9876543210".
 */
export function mobileDigits(text: string): string {
  const digits = text.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(0, 10);
}

/**
 * Put on a mobile number input (`<input appMobileInput formControlName="phone">`): opens the number pad
 * on phones and keeps the box to 10 digits as the person types or pastes.
 */
@Directive({
  selector: 'input[appMobileInput]',
  host: {
    type: 'tel',
    inputmode: 'numeric',
    '(input)': 'onInput()',
  },
})
export class MobileInput {
  private readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private readonly control = inject(NgControl, { optional: true, self: true });

  protected onInput(): void {
    const kept = mobileDigits(this.el.value);
    if (kept === this.el.value) return;
    this.el.value = kept;
    this.control?.control?.setValue(kept);
  }
}
