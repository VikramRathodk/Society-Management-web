import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { catchError, of, switchMap, tap } from 'rxjs';

import { OnboardingApi } from '../../core/api/onboarding.api';
import { CommitteeRole, ImportRow, ResidentImport } from '../../core/models';
import { StatusPill } from '../../shared/ui';

export const COMMITTEE_ROLE_NAMES: Record<CommitteeRole, string> = {
  CHAIRMAN: 'Chairman',
  COMMITTEE: 'Committee member',
};

/**
 * The committee, picked from the residents sheet: search the ready rows by name, flat or phone and
 * make someone chairman (one only: picking another moves it) or a committee member. They get the
 * committee invitation along with their flat's at go-live.
 */
@Component({
  selector: 'app-committee-picker',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, StatusPill],
  template: `
    @if (!ready()) {
      <p class="muted">Loading the residents sheet…</p>
    } @else if (!sheet()) {
      <p class="muted" role="note">
        Upload your residents sheet in the previous step to pick the committee from it, or invite
        them one by one below.
      </p>
    } @else {
      @if (picked().length) {
        <ul class="picked" aria-label="Committee picked from the sheet">
          @for (r of picked(); track r.id) {
            <li>
              <app-status-pill [tone]="r.committeeRole === 'CHAIRMAN' ? 'primary' : 'neutral'">
                {{ roleName(r) }}
              </app-status-pill>
              <span class="who">
                <strong>{{ r.name }}</strong> · {{ r.flatLabel ?? r.newFlat ?? r.flatText }}
                @if (r.error) {
                  <span class="error-text">Not invited until fixed: {{ r.error }}</span>
                }
              </span>
              <button
                mat-button
                type="button"
                [disabled]="busy()"
                (click)="pick(r, null)"
                [attr.aria-label]="'Remove ' + r.name + ' from the committee'"
              >
                Remove
              </button>
            </li>
          }
        </ul>
      } @else {
        <p class="muted">No one picked yet.</p>
      }

      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
        <mat-label>Find a resident in the sheet</mat-label>
        <mat-icon matPrefix>search</mat-icon>
        <input
          matInput
          [value]="query()"
          (input)="query.set($any($event.target).value)"
          placeholder="Name, flat or phone"
          autocomplete="off"
        />
      </mat-form-field>

      @if (query().trim()) {
        @if (matches().length) {
          <ul class="matches" aria-label="Matching residents">
            @for (r of matches(); track r.id) {
              <li>
                <span class="who">
                  <strong>{{ r.name }}</strong> · {{ r.flatLabel }} · {{ r.phone }}
                </span>
                <button mat-stroked-button type="button" [disabled]="busy()" (click)="pick(r, 'CHAIRMAN')">
                  {{ hasChairman() ? 'Make chairman instead' : 'Chairman' }}
                </button>
                <button mat-stroked-button type="button" [disabled]="busy()" (click)="pick(r, 'COMMITTEE')">
                  Committee member
                </button>
              </li>
            }
          </ul>
        } @else {
          <p class="muted">No ready row matches “{{ query().trim() }}”.</p>
        }
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .muted {
      margin: 0;
      color: var(--mat-sys-on-surface-variant);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      padding: 6px 0;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    .who {
      flex: 1;
      min-width: 180px;
    }
    .error-text {
      display: block;
      color: var(--mat-sys-error);
      font: var(--mat-sys-body-small);
    }
    .search {
      max-width: 420px;
    }
  `,
})
export class CommitteePicker {
  private readonly api = inject(OnboardingApi);

  readonly societyId = input.required<number>();
  /** The sheet as first loaded (null: none staged). */
  readonly loaded = output<ResidentImport | null>();
  /** The sheet after a pick changed it. */
  readonly changed = output<ResidentImport>();

  protected readonly sheet = signal<ResidentImport | null>(null);
  protected readonly ready = signal(false);
  protected readonly busy = signal(false);
  protected readonly query = signal('');

  /** The chairman first, then members in sheet order. */
  protected readonly picked = computed(() =>
    (this.sheet()?.rows ?? [])
      .filter((r) => r.committeeRole && !r.invitationId)
      .sort((a, b) => Number(b.committeeRole === 'CHAIRMAN') - Number(a.committeeRole === 'CHAIRMAN')),
  );
  protected readonly hasChairman = computed(() =>
    this.picked().some((r) => r.committeeRole === 'CHAIRMAN'),
  );
  /** Ready rows not picked yet that match the search; a few at a time. */
  protected readonly matches = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return [];
    return (this.sheet()?.rows ?? [])
      .filter((r) => !r.error && !r.invitationId && !r.committeeRole)
      .filter((r) =>
        [r.name, r.flatLabel, r.phone].some((v) => v?.toLowerCase().includes(q)),
      )
      .slice(0, 6);
  });

  constructor() {
    toObservable(this.societyId)
      .pipe(
        tap(() => this.ready.set(false)),
        switchMap((id) => this.api.currentResidents(id).pipe(catchError(() => of(null)))),
        takeUntilDestroyed(),
      )
      .subscribe((sheet) => {
        this.sheet.set(sheet);
        this.ready.set(true);
        this.loaded.emit(sheet);
      });
  }

  protected roleName(r: ImportRow): string {
    return r.committeeRole ? COMMITTEE_ROLE_NAMES[r.committeeRole] : '';
  }

  protected pick(row: ImportRow, role: CommitteeRole | null): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.api.setCommitteeRole(this.societyId(), row.id, role).subscribe({
      next: (sheet) => {
        this.busy.set(false);
        this.sheet.set(sheet);
        if (role) this.query.set('');
        this.changed.emit(sheet);
      },
      error: () => this.busy.set(false),
    });
  }
}
