import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';

import { Enquiry, EnquiryApi } from '../../core/api/enquiry.api';
import { EmptyState, PageHeader, Section, Skeleton, StatusPill } from '../../shared/ui';

export type EnquiryFilter = 'OPEN' | 'ANSWERED' | 'ALL';

/** The enquiries a filter shows; the server sends waiting ones first (oldest on top), then the answered. */
export function filterEnquiries(list: Enquiry[], filter: EnquiryFilter): Enquiry[] {
  if (filter === 'OPEN') return list.filter((e) => !e.handledAt);
  if (filter === 'ANSWERED') return list.filter((e) => !!e.handledAt);
  return list;
}

/**
 * Messages from the website's contact form (platform only). The super admin replies by email or phone,
 * then marks the enquiry answered.
 */
@Component({
  selector: 'app-enquiry-list',
  imports: [
    DatePipe,
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    EmptyState,
    PageHeader,
    Section,
    Skeleton,
    StatusPill,
  ],
  template: `
    <app-page-header title="Enquiries" [subtitle]="subtitle()">
      <mat-button-toggle-group
        [ngModel]="filter()"
        (ngModelChange)="filter.set($event)"
        aria-label="Show"
        hideSingleSelectionIndicator
      >
        <mat-button-toggle value="OPEN">Waiting</mat-button-toggle>
        <mat-button-toggle value="ANSWERED">Answered</mat-button-toggle>
        <mat-button-toggle value="ALL">All</mat-button-toggle>
      </mat-button-toggle-group>
    </app-page-header>

    @if (loading()) {
      <app-skeleton variant="list" />
    } @else if (loadError()) {
      <app-empty-state icon="cloud_off" message="Couldn't load enquiries.">
        <button mat-stroked-button (click)="load()">Try again</button>
      </app-empty-state>
    } @else if (shown().length === 0) {
      <app-empty-state
        icon="mail"
        [message]="filter() === 'OPEN' ? 'No enquiries waiting for a reply' : 'No enquiries yet'"
      />
    } @else {
      <div class="cards">
        @for (e of shown(); track e.id) {
          <app-section padded>
            <article class="enquiry" [attr.aria-label]="'Enquiry from ' + e.name">
              <div class="top">
                <div>
                  <p class="name">{{ e.name }}</p>
                  <p class="muted">
                    @if (e.societyName) {
                      {{ e.societyName }} ·
                    }
                    @if (e.city) {
                      {{ e.city }} ·
                    }
                    {{ e.createdAt | date: 'd MMM y, h:mm a' }}
                  </p>
                </div>
                <app-status-pill [tone]="e.handledAt ? 'success' : 'warning'">{{
                  e.handledAt ? 'Answered' : 'Waiting'
                }}</app-status-pill>
              </div>
              <blockquote>{{ e.message }}</blockquote>
              <p class="contact">
                @if (e.email) {
                  <a mat-stroked-button [href]="mailto(e)">
                    <mat-icon aria-hidden="true">mail</mat-icon>{{ e.email }}
                  </a>
                }
                @if (e.phone) {
                  <a mat-stroked-button [href]="'tel:' + e.phone">
                    <mat-icon aria-hidden="true">call</mat-icon>{{ e.phone }}
                  </a>
                }
                <span class="spacer"></span>
                @if (e.handledAt) {
                  <span class="muted">Answered {{ e.handledAt | date: 'd MMM y' }}</span>
                  <button
                    mat-button
                    type="button"
                    (click)="mark(e, false)"
                    [disabled]="busy() === e.id"
                  >
                    Mark as waiting
                  </button>
                } @else {
                  <button
                    mat-flat-button
                    type="button"
                    (click)="mark(e, true)"
                    [disabled]="busy() === e.id"
                  >
                    Mark answered
                  </button>
                }
              </p>
            </article>
          </app-section>
        }
      </div>
    }
  `,
  styles: `
    .cards {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    p {
      margin: 0 0 6px;
    }
    .top {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: flex-start;
    }
    .name {
      font: var(--mat-sys-title-medium);
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
    blockquote {
      margin: 8px 0 12px;
      padding: 6px 12px;
      border-left: 3px solid var(--mat-sys-outline-variant);
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .contact {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .spacer {
      flex: 1;
    }
  `,
})
export class EnquiryList {
  private readonly api = inject(EnquiryApi);
  private readonly snack = inject(MatSnackBar);

  protected readonly filter = signal<EnquiryFilter>('OPEN');
  private readonly all = signal<Enquiry[]>([]);
  protected readonly shown = computed(() => filterEnquiries(this.all(), this.filter()));
  protected readonly loading = signal(true);
  protected readonly loadError = signal(false);
  protected readonly busy = signal<number | null>(null);
  protected readonly subtitle = computed(() => {
    if (this.loading()) return null;
    const waiting = filterEnquiries(this.all(), 'OPEN').length;
    return waiting ? `${waiting} waiting for a reply` : 'All answered';
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api
      .list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (list) => this.all.set(list),
        error: () => this.loadError.set(true),
      });
  }

  protected mailto(e: Enquiry): string {
    return `mailto:${e.email}?subject=${encodeURIComponent('Re: your enquiry about Sahvasa')}`;
  }

  protected mark(e: Enquiry, handled: boolean): void {
    this.busy.set(e.id);
    this.api.setHandled(e.id, handled).subscribe({
      next: (updated) => {
        this.busy.set(null);
        this.all.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
        this.snack.open(handled ? 'Marked answered' : 'Marked as waiting', undefined, {
          duration: 2500,
        });
      },
      error: () => this.busy.set(null),
    });
  }
}
