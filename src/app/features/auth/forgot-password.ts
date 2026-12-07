import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';

import { AuthApi } from '../../core/api/auth.api';
import { errorMessage } from '../../core/auth/error.interceptor';
import { Logo } from '../../shared/ui';

/**
 * "Forgot password?": the mobile number or email of the account. A link goes to the account's confirmed
 * email; the answer is the same whether or not an account matches.
 */
@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, RouterLink, Logo],
  template: `
    <main class="auth-page">
      <section class="card">
        <div class="brand-mark" aria-hidden="true"><app-logo /></div>
        @if (sent(); as message) {
          <mat-icon class="icon ok" aria-hidden="true">forward_to_inbox</mat-icon>
          <h1>Check your email</h1>
          <p class="lead" role="status">{{ message }}</p>
          <a mat-stroked-button class="wide" routerLink="/login">Back to sign in</a>
        } @else {
          <h1>Forgot your password?</h1>
          <p class="lead">
            Enter your mobile number or email. If your account has a confirmed email, we'll send a link
            there to choose a new password.
          </p>
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <mat-form-field appearance="outline">
              <mat-label>Mobile number or email</mat-label>
              <input matInput formControlName="login" autocomplete="username" cdkFocusInitial />
              @if (form.controls.login.invalid) {
                <mat-error>Enter your mobile number or email</mat-error>
              }
            </mat-form-field>
            @if (error(); as message) {
              <p class="form-error" role="alert">{{ message }}</p>
            }
            <button mat-flat-button class="wide" type="submit" [disabled]="sending()">Send link</button>
          </form>
          <p class="hint" style="margin-top: 16px">
            No confirmed email? Ask your society's secretary to set a new password for you.
          </p>
          <a class="back" routerLink="/login">Back to sign in</a>
        }
      </section>
    </main>
  `,
  styleUrl: './auth-card.scss',
})
export class ForgotPassword {
  private readonly api = inject(AuthApi);

  protected readonly form = inject(NonNullableFormBuilder).group({
    login: ['', [Validators.required, Validators.pattern(/\S/)]],
  });
  protected readonly sending = signal(false);
  protected readonly sent = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid || this.sending()) {
      this.form.markAllAsTouched();
      return;
    }
    this.sending.set(true);
    this.error.set(null);
    this.api.forgotPassword(this.form.getRawValue().login.trim()).subscribe({
      next: (res) => this.sent.set(res.message),
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}
