import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';

import { UserApi } from '../../core/api/user.api';
import { AuthStore } from '../../core/auth/auth.store';
import { User } from '../../core/models';
import { SocietyContextStore } from '../../core/society-context/society-context.store';
import { nameDialog } from '../../shared/name-dialog';

type Prompt =
  /** A change of a confirmed email, waiting for its link. */
  | { kind: 'pending'; email: string }
  /** The account's email is not confirmed, and the society being set up can't go live until it is. */
  | { kind: 'unconfirmed'; email: string }
  /** No email at all, while setting up a society. */
  | { kind: 'missing' };

/**
 * "Confirm your email to go live · Resend · Change email". On every page while the person sets up a
 * society with an unconfirmed email, and for anyone who asked to change a confirmed one. Never blocks setup.
 */
@Component({
  selector: 'app-email-banner',
  imports: [MatButtonModule, MatIconModule],
  template: `
    @if (prompt(); as p) {
      <aside class="banner" role="status">
        <mat-icon aria-hidden="true">mark_email_unread</mat-icon>
        <p>
          @switch (p.kind) {
            @case ('pending') {
              <strong>Confirm {{ p.email }}</strong>
              <span> · open the link we sent to finish changing your email</span>
            }
            @case ('unconfirmed') {
              <strong>Confirm your email to go live</strong>
              <span> · we sent a link to {{ p.email }}</span>
            }
            @case ('missing') {
              <strong>Add your email to go live</strong>
              <span> · we'll send a link to confirm it</span>
            }
          }
        </p>
        @if (p.kind !== 'missing') {
          <button mat-button type="button" [disabled]="busy()" (click)="resend()">Resend</button>
        }
        <button mat-flat-button type="button" [disabled]="busy()" (click)="change()">
          {{ p.kind === 'missing' ? 'Add email' : 'Change email' }}
        </button>
      </aside>
    }
  `,
  styles: `
    .banner {
      display: flex;
      align-items: center;
      gap: 8px 12px;
      flex-wrap: wrap;
      margin-bottom: 16px;
      padding: 10px 16px;
      border-radius: 12px;
      background: var(--app-warning-container);
      color: var(--app-warning);
    }
    p {
      flex: 1 1 240px;
      margin: 0;
    }
  `,
})
export class EmailBanner {
  private readonly api = inject(UserApi);
  private readonly auth = inject(AuthStore);
  private readonly ctx = inject(SocietyContextStore);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);

  protected readonly busy = signal(false);

  /** Running the setup of the selected society (the platform's own staff are never asked). */
  private readonly settingUp = computed(() => {
    const society = this.ctx.selectedSociety();
    if (!society || society.status !== 'SETUP') return false;
    if (this.auth.access()?.platformRoles.length) return false;
    return this.auth.can('SOCIETY.SETTINGS.UPDATE', society.id);
  });

  protected readonly prompt = computed<Prompt | null>(() => {
    const user = this.auth.user();
    if (!user) return null;
    if (user.pendingEmail) return { kind: 'pending', email: user.pendingEmail };
    if (!this.settingUp()) return null;
    if (!user.email) return { kind: 'missing' };
    return user.emailConfirmed === false ? { kind: 'unconfirmed', email: user.email } : null;
  });

  protected resend(): void {
    this.busy.set(true);
    this.api.resendEmailConfirmation().subscribe({
      next: (user) => this.sent(user),
      error: () => this.busy.set(false),
    });
  }

  protected change(): void {
    const user = this.auth.user();
    nameDialog(this.dialog, {
      title: user?.email ? 'Change your email' : 'Add your email',
      label: 'Email address',
      value: user?.pendingEmail ?? user?.email ?? '',
      confirmText: 'Send link',
      save: (email) => this.api.changeEmail(email),
    }).subscribe((updated) => this.sent(updated));
  }

  private sent(user: User): void {
    this.busy.set(false);
    this.auth.setUser(user);
    const to = user.pendingEmail ?? user.email;
    if (to && !(user.emailConfirmed && !user.pendingEmail)) {
      this.snack.open(`We sent a link to ${to}. Check your inbox and spam folder.`, undefined, {
        duration: 6000,
      });
    }
  }
}
