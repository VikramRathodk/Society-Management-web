import { Pipe, PipeTransform } from '@angular/core';
import { AbstractControl } from '@angular/forms';

import { MOBILE_MESSAGE } from '../core/phone';

/**
 * The message for a field's first error, worded the same everywhere:
 * `<mat-error>{{ form.controls.phone | fieldError }}</mat-error>`. `label` names the field for
 * "required" ("Enter the name"); without it the message is generic.
 */
export function fieldErrorMessage(control: AbstractControl | null, label?: string): string {
  const e = control?.errors;
  if (!e) return '';
  if (e['required']) return label ? `Enter ${label}` : 'This is required';
  if (e['pattern'] && e['pattern'].requiredPattern === String(/\S/)) {
    return label ? `Enter ${label}` : 'This is required';
  }
  if (e['mobile']) return MOBILE_MESSAGE;
  if (e['loginPhone']) return 'Enter your 10-digit mobile number';
  if (e['email']) return 'Enter a valid email address';
  if (e['personName']) return 'Enter a name with letters only';
  if (e['placeName']) return 'Enter a place name with letters only';
  if (e['societyName']) return 'Enter the full name';
  if (e['passwordMix']) return 'Use at least one letter and one number';
  if (e['vehicleNumber']) return 'Enter a vehicle number like MH 01 AB 1234';
  if (e['minlength']) return `At least ${e['minlength'].requiredLength} characters`;
  if (e['maxlength']) return `At most ${e['maxlength'].requiredLength} characters`;
  if (e['min']) return `At least ${e['min'].min}`;
  if (e['max']) return `At most ${e['max'].max}`;
  return 'Check this value';
}

/** `fieldErrorMessage` for templates; impure so it follows the control as it changes. */
@Pipe({ name: 'fieldError', pure: false })
export class FieldErrorPipe implements PipeTransform {
  transform(control: AbstractControl | null, label?: string): string {
    return fieldErrorMessage(control, label);
  }
}
