import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';

import { AuthApi } from '../../core/api/auth.api';
import { AuthStore } from '../../core/auth/auth.store';
import { errorMessage } from '../../core/auth/error.interceptor';
import { passwordMix } from '../../core/validators';
import { FieldErrorPipe } from '../../shared/field-error';
import { Logo } from '../../shared/ui';

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const { password, confirm } = group.value as { password: string; confirm: string };
  return confirm && password !== confirm ? { mismatch: true } : null;
}

/** Where the "Reset your password" link lands: choose a new password. Every old session is signed out. */
@Component({
  selector: 'app-reset-password',
  imports: [
    FieldErrorPipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    RouterLink,
    Logo,
  ],
  template: `
    <main class="auth-page">
      <section class="card">
        <div class="brand-mark" aria-hidden="true"><app-logo /></div>
        @if (done()) {
          <mat-icon class="icon ok" aria-hidden="true">lock_reset</mat-icon>
          <h1>Password changed</h1>
          <p class="lead">
            Sign in with your new password. Every device signed in before has been signed out.
          </p>
          <a mat-flat-button class="wide" routerLink="/login">Sign in</a>
        } @else {
          <h1>Choose a new password</h1>
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <mat-form-field appearance="outline">
              <mat-label>New password</mat-label>
              <input
                matInput
                formControlName="password"
                type="password"
                autocomplete="new-password"
              />
              <mat-hint>At least 8 characters</mat-hint>

              <mat-error>{{ form.controls.password | fieldError: 'a new password' }}</mat-error>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>New password again</mat-label>
              <input
                matInput
                formControlName="confirm"
                type="password"
                autocomplete="new-password"
              />
            </mat-form-field>
            @if (form.hasError('mismatch') && form.controls.confirm.touched) {
              <p class="form-error" role="alert">The two passwords are different</p>
            }
            @if (error(); as message) {
              <p class="form-error" role="alert">{{ message }}</p>
            }
            <button mat-flat-button class="wide" type="submit" [disabled]="saving()">
              Save new password
            </button>
          </form>
          @if (error()) {
            <a class="back" routerLink="/forgot-password">Ask for a new link</a>
          }
        }
      </section>
    </main>
  `,
  styleUrl: './auth-card.scss',
})
export class ResetPassword {
  private readonly api = inject(AuthApi);
  private readonly auth = inject(AuthStore);

  /** Bound from the `:token` route param. */
  readonly token = input.required<string>();

  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      password: [
        '',
        [Validators.required, Validators.minLength(8), Validators.maxLength(72), passwordMix],
      ],
      confirm: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );
  protected readonly saving = signal(false);
  protected readonly done = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.api.resetPassword(this.token(), this.form.getRawValue().password).subscribe({
      next: () => {
        // A session on this browser, if any, ended with the reset.
        this.auth.logout();
        this.done.set(true);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}
