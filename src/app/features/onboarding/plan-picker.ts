import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { catchError, of, switchMap } from 'rxjs';

import { SubscriptionApi } from '../../core/api/subscription.api';
import { PlanQuote, PlanRecommendation } from '../../core/models';

/** What the society starts on when it goes live. */
export interface PlanSelection {
  planId: number;
  yearly: boolean;
  /** "Standard, ₹1,499 a month + GST": for the go-live confirmation. */
  label: string;
  /** Costs money: the first invoice is paid before the society goes live. */
  paid: boolean;
}

/** "₹1,499" for whole rupees, "₹12.50" otherwise. */
export function rupees(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/** A plan's price for this society, as the picker says it: "Free", or "₹1,499 a month + GST". */
export function quotePrice(q: PlanQuote, yearly: boolean): string {
  const amount = yearly ? q.yearly : q.monthly;
  return amount === 0 ? 'Free' : `${rupees(amount)} ${yearly ? 'a year' : 'a month'} + GST`;
}

/** "Standard, ₹1,499 a month + GST"; a free plan is just its name, not "Free, Free". */
function planLabel(q: PlanQuote, yearly: boolean): string {
  const price = quotePrice(q, yearly);
  if (price !== 'Free') return `${q.plan.name}, ${price}`;
  return q.plan.name.toLowerCase().includes('free') ? q.plan.name : `${q.plan.name}, free`;
}

/**
 * What paying yearly saves against twelve months, from the plan's own prices (they can be edited):
 * "2 months free" when it's whole months, else "save ₹500"; null when it saves nothing.
 */
export function yearlySaving(q: PlanQuote): string | null {
  const saving = q.monthly * 12 - q.yearly;
  if (q.monthly <= 0 || saving <= 0) return null;
  const months = saving / q.monthly;
  if (Number.isInteger(months)) return `${months} ${months === 1 ? 'month' : 'months'} free`;
  return `save ${rupees(Math.round(saving))}`;
}

/**
 * The plan a society starts on at go-live, priced for its flats: each plan on offer as a choice, the one
 * recommended for its size picked to begin with, monthly or yearly. Plans too small for its flats are shown
 * but can't be picked. Emits the selection (null until the plans have loaded).
 */
@Component({
  selector: 'app-plan-picker',
  imports: [MatIconModule],
  template: `
    @if (error()) {
      <p class="error-text" role="alert">The plans couldn’t be loaded. Reload the page to try again.</p>
    } @else if (!quotes().length) {
      <p class="muted">Loading the plans…</p>
    } @else {
      <div class="cycle" role="radiogroup" aria-label="Pay">
        <button type="button" role="radio" [attr.aria-checked]="!yearly()" (click)="yearly.set(false)">Monthly</button>
        <button type="button" role="radio" [attr.aria-checked]="yearly()" (click)="yearly.set(true)">
          Yearly
          @if (yearlySaving(); as saving) {
            <small>{{ saving }}</small>
          }
        </button>
      </div>

      <div class="plans" role="radiogroup" [attr.aria-label]="'Plan for ' + flats() + ' flats'">
        @for (q of quotes(); track q.plan.id) {
          <button
            type="button"
            role="radio"
            class="plan"
            [class.selected]="q.plan.id === planId()"
            [attr.aria-checked]="q.plan.id === planId()"
            [disabled]="!q.fits"
            (click)="planId.set(q.plan.id)"
          >
            <span class="plan-head">
              <strong>{{ q.plan.name }}</strong>
              @if (q.recommended) {
                <span class="tag">Recommended for {{ flats() }} flats</span>
              }
            </span>
            <span class="price">{{ q.fits ? price(q) : 'Too small for ' + flats() + ' flats' }}</span>
            @if (q.plan.description) {
              <span class="desc">{{ q.plan.description }}</span>
            }
            <mat-icon class="check" aria-hidden="true">{{
              q.plan.id === planId() ? 'radio_button_checked' : 'radio_button_unchecked'
            }}</mat-icon>
          </button>
        }
      </div>

      @if (selected(); as q) {
        <p class="aside" role="status">
          @if ((yearly() ? q.yearly : q.monthly) === 0) {
            {{ q.plan.name }} costs nothing. You can move to a paid plan later from the Subscription page.
          } @else {
            {{ q.plan.name }} starts when you go live, and its first invoice is on the Subscription page.
            You can change plan later.
          }
        </p>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .cycle {
      display: inline-flex;
      align-self: flex-start;
      padding: 4px;
      border: 1px solid var(--app-card-border);
      border-radius: 10px;

      button {
        min-height: 40px;
        padding: 6px 14px;
        border: 0;
        border-radius: 7px;
        background: transparent;
        color: var(--mat-sys-on-surface-variant);
        font: var(--mat-sys-label-large);
        cursor: pointer;

        small {
          margin-left: 4px;
          color: var(--app-success);
        }

        &[aria-checked='true'] {
          background: var(--mat-sys-secondary-container);
          color: var(--mat-sys-on-secondary-container);
        }
      }
    }

    .plans {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 12px;
    }

    .plan {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      padding: 16px 44px 16px 16px;
      border: 1px solid var(--app-card-border);
      border-radius: 12px;
      background: var(--mat-sys-surface-container-lowest);
      color: var(--mat-sys-on-surface);
      font: var(--mat-sys-body-medium);
      text-align: left;
      cursor: pointer;

      &.selected {
        border-color: var(--mat-sys-primary);
        box-shadow: 0 0 0 1px var(--mat-sys-primary);
      }

      &:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }

      &:focus-visible {
        outline: 2px solid var(--mat-sys-primary);
        outline-offset: 2px;
      }
    }

    .plan-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;

      strong {
        font: var(--mat-sys-title-medium);
      }
    }

    .tag {
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
      font: var(--mat-sys-label-small);
    }

    .price {
      color: var(--app-heading);
      font: var(--mat-sys-title-small);
    }

    .desc {
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }

    .check {
      position: absolute;
      top: 14px;
      right: 12px;
      color: var(--mat-sys-primary);
    }

    .muted,
    .aside {
      margin: 0;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class PlanPicker {
  private readonly subscriptions = inject(SubscriptionApi);

  /** The society's flats today: plans are priced for this many. */
  readonly flats = input.required<number>();
  /** The plan and cycle picked, null until the plans have loaded. */
  readonly selection = output<PlanSelection | null>();

  protected readonly error = signal(false);
  private readonly recommendation = signal<PlanRecommendation | null>(null);
  protected readonly quotes = computed(() => this.recommendation()?.quotes ?? []);
  protected readonly planId = signal<number | null>(null);
  protected readonly yearly = signal(false);
  protected readonly selected = computed(() => this.quotes().find((q) => q.plan.id === this.planId()) ?? null);
  /** What paying yearly saves on the picked plan, from its real prices: "2 months free", "save ₹500", or null. */
  protected readonly yearlySaving = computed(() => {
    const q = this.selected();
    return q ? yearlySaving(q) : null;
  });

  constructor() {
    toObservable(this.flats)
      .pipe(
        switchMap((flats) =>
          this.subscriptions.quote(Math.max(1, flats)).pipe(
            catchError(() => {
              this.error.set(true);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((r) => {
        this.recommendation.set(r);
        if (!r) return;
        // Keep the pick while it still fits; otherwise start from the plan recommended for this size.
        const still = r.quotes.find((q) => q.plan.id === this.planId() && q.fits);
        const recommended = r.quotes.find((q) => q.recommended) ?? r.quotes.find((q) => q.fits);
        this.planId.set(still?.plan.id ?? recommended?.plan.id ?? null);
      });

    effect(() => {
      const q = this.selected();
      const yearly = this.yearly();
      this.selection.emit(
        q ? { planId: q.plan.id, yearly, label: planLabel(q, yearly), paid: (yearly ? q.yearly : q.monthly) > 0 } : null,
      );
    });
  }

  protected price(q: PlanQuote): string {
    return quotePrice(q, this.yearly());
  }
}
