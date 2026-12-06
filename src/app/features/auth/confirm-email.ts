import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router } from '@angular/router';

import { UserApi } from '../../core/api/user.api';
import { AuthStore } from '../../core/auth/auth.store';
import { errorMessage } from '../../core/auth/error.interceptor';
import { Logo } from '../../shared/ui';

type State =
  | { kind: 'loading' }
  | { kind: 'confirmed'; email: string | null }
  /** `canResend`: the link was fine once but expired or was replaced; a new one can be sent. */
  | { kind: 'failed'; message: string; canResend: boolean }
  | { kind: 'resent'; email: string | null };

/**
 * Where the "Confirm your email" link lands. Public: it works signed out and on any device, since
 * the link itself is the proof.
 */
@Component({
  selector: 'app-confirm-email',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, Logo],
  template: `
    <main class="confirm-page">
      <section class="card">
        <div class="brand-mark" aria-hidden="true"><app-logo /></div>
        @switch (state().kind) {
          @case ('loading') {
            <div class="loading"><mat-spinner diameter="32" /></div>
          }
          @case ('confirmed') {
            <mat-icon class="icon ok" aria-hidden="true">mark_email_read</mat-icon>
            <h1>Email confirmed</h1>
            <p class="lead">
              @if (email(); as e) {
                <strong>{{ e }}</strong> is confirmed.
              } @else {
                Your email is confirmed.
              }
              Thank you!
            </p>
            <button mat-flat-button class="wide" type="button" (click)="continue()">
              {{ auth.isAuthenticated() ? 'Continue' : 'Sign in' }}
            </button>
          }
          @case ('failed') {
            <mat-icon class="icon" aria-hidden="true">link_off</mat-icon>
            <h1>This link didn't work</h1>
            <p class="lead" role="alert">{{ message() }}</p>
            @if (canResend() && auth.isAuthenticated()) {
              <button mat-flat-button class="wide" type="button" [disabled]="busy()" (click)="resend()">
                Send a new link
              </button>
            } @else if (!auth.isAuthenticated()) {
              <p class="hint">Sign in to send a new link from the banner at the top of the page.</p>
              <button mat-flat-button class="wide" type="button" (click)="continue()">Sign in</button>
            } @else {
              <button mat-stroked-button class="wide" type="button" (click)="continue()">Continue</button>
            }
          }
          @case ('resent') {
            <mat-icon class="icon ok" aria-hidden="true">forward_to_inbox</mat-icon>
            <h1>New link sent</h1>
            <p class="lead">
              We sent a new link to <strong>{{ email() }}</strong>. Check your inbox and spam folder.
            </p>
            <button mat-stroked-button class="wide" type="button" (click)="continue()">Continue</button>
          }
        }
      </section>
    </main>
  `,
  styles: `
    .confirm-page {
      display: flex;
      justify-content: center;
      align-items: flex-start;
      min-height: 100%;
      padding: 32px 16px;
      background: var(--mat-sys-surface-container-low);
    }
    .card {
      width: 100%;
      max-width: 440px;
      padding: 28px 24px;
      border: 1px solid var(--app-card-border);
      border-radius: var(--app-radius);
      background: var(--mat-sys-surface-container-lowest);
      box-shadow: var(--app-card-shadow);
    }
    .brand-mark {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      margin-bottom: 20px;
      border-radius: 14px;
      background: var(--mat-sys-primary);
      color: var(--mat-sys-on-primary);
    }
    .loading {
      display: flex;
      justify-content: center;
      padding: 40px 0;
    }
    .icon {
      width: 40px;
      height: 40px;
      font-size: 40px;
      color: var(--mat-sys-error);
    }
    .icon.ok {
      color: var(--mat-sys-primary);
    }
    h1 {
      margin: 8px 0;
      font: var(--mat-sys-headline-small);
    }
    .lead {
      margin: 0 0 20px;
      color: var(--mat-sys-on-surface-variant);
    }
    .hint {
      margin: 0 0 12px;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .wide {
      width: 100%;
    }
  `,
})
export class ConfirmEmail implements OnInit {
  private readonly api = inject(UserApi);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthStore);

  /** Bound from the `:token` route param. */
  readonly token = input.required<string>();

  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly busy = signal(false);

  protected email(): string | null {
    const s = this.state();
    return s.kind === 'confirmed' || s.kind === 'resent' ? s.email : null;
  }

  protected message(): string {
    const s = this.state();
    return s.kind === 'failed' ? s.message : '';
  }

  protected canResend(): boolean {
    const s = this.state();
    return s.kind === 'failed' && s.canResend;
  }

  ngOnInit(): void {
    this.api.confirmEmail(this.token()).subscribe({
      next: (status) => {
        this.state.set({ kind: 'confirmed', email: status.email });
        // The banner reads the signed-in user: refresh it so it goes away.
        if (this.auth.isAuthenticated()) this.auth.restore().subscribe();
      },
      error: (err: HttpErrorResponse) =>
        this.state.set({ kind: 'failed', message: errorMessage(err), canResend: err.status === 409 }),
    });
  }

  protected resend(): void {
    this.busy.set(true);
    this.api.resendEmailConfirmation().subscribe({
      next: (user) => {
        this.auth.setUser(user);
        this.state.set({ kind: 'resent', email: user.pendingEmail ?? user.email });
      },
      error: () => this.busy.set(false),
    });
  }

  protected continue(): void {
    this.router.navigate([this.auth.isAuthenticated() ? '/dashboard' : '/login']);
  }
}
