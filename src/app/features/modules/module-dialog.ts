import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Observable, of, switchMap } from 'rxjs';

import { ModuleApi } from '../../core/api/module.api';
import { errorMessage } from '../../core/auth/error.interceptor';
import { AppModule, MODULE_CATEGORIES, ModuleRequest, ModuleStatus, Plan } from '../../core/models';

export interface ModuleDialogData {
  /** Null to add a module. */
  module: AppModule | null;
  plans: Plan[];
  /** For a new module: the next free number. */
  nextNumber: number;
}

export const MODULE_STATUSES: { value: ModuleStatus; label: string }[] = [
  { value: 'BUILT', label: 'Built' },
  { value: 'PARTIAL', label: 'Partly built' },
  { value: 'NOT_STARTED', label: 'Not started' },
];

/**
 * Add or edit a module of the catalog (platform). A paid module needs its permission prefix (that is how the
 * plan check knows which permissions are the module's) and chooses the plans that include it; plans with
 * "everything" always do. Answers the saved module.
 */
@Component({
  selector: 'app-module-dialog',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.module ? 'Edit ' + data.module.name : 'Add a module' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content>
        @if (!data.module) {
          <div class="row">
            <mat-form-field appearance="outline" class="narrow">
              <mat-label>Number</mat-label>
              <input matInput type="number" min="1" formControlName="number" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Code</mat-label>
              <input matInput formControlName="code" placeholder="e.g. AMENITY_BOOKING" />
              <mat-hint>Can't be changed later. Capital letters, digits and _.</mat-hint>
              @if (form.controls.code.hasError('pattern')) {
                <mat-error>Capital letters, digits and _, starting with a letter</mat-error>
              }
            </mat-form-field>
          </div>
        } @else {
          <p class="code">Code <strong>{{ data.module.code }}</strong> · number {{ data.module.number }}</p>
        }

        <mat-form-field appearance="outline">
          <mat-label>Name</mat-label>
          <input matInput formControlName="name" maxlength="80" />
          @if (form.controls.name.invalid) {
            <mat-error>Give the module a name</mat-error>
          }
        </mat-form-field>

        <div class="row">
          <mat-form-field appearance="outline">
            <mat-label>Category</mat-label>
            <mat-select formControlName="category">
              @for (c of categories; track c.value) {
                <mat-option [value]="c.value">{{ c.label }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Status</mat-label>
            <mat-select formControlName="status">
              @for (s of statuses; track s.value) {
                <mat-option [value]="s.value">{{ s.label }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>

        <mat-form-field appearance="outline">
          <mat-label>Description</mat-label>
          <textarea matInput rows="2" formControlName="description" maxlength="500"></textarea>
        </mat-form-field>

        <mat-slide-toggle formControlName="paid">Paid: only societies whose plan includes it can use it</mat-slide-toggle>
        <p class="hint">
          @if (paid()) {
            Societies get it through the plans ticked below.
          } @else {
            Core: every society has it, on every plan.
          }
        </p>

        @if (paid()) {
          <div class="row">
            <mat-form-field appearance="outline">
              <mat-label>Permission prefix</mat-label>
              <input matInput formControlName="permissionPrefix" placeholder="e.g. MAINTENANCE" />
              <mat-hint>The first part of its permission codes (MAINTENANCE.BILL.VIEW → MAINTENANCE)</mat-hint>
              @if (form.controls.permissionPrefix.invalid) {
                <mat-error>A paid module needs its permission prefix (capital letters and _)</mat-error>
              }
            </mat-form-field>
            <mat-form-field appearance="outline" class="narrow">
              <mat-label>Order</mat-label>
              <input matInput type="number" formControlName="sortOrder" />
            </mat-form-field>
          </div>

          <div class="field-label">Plans that include it</div>
          <div class="plans">
            @for (p of data.plans; track p.id) {
              <mat-checkbox
                [checked]="p.modules.includes('ALL') || selected().has(p.id)"
                [disabled]="p.modules.includes('ALL')"
                (change)="toggle(p.id, $event.checked)"
              >
                {{ p.name }}
                @if (p.modules.includes('ALL')) {
                  <span class="muted">(includes everything)</span>
                }
                @if (!p.active) {
                  <span class="muted">(not offered)</span>
                }
              </mat-checkbox>
            }
          </div>
        } @else {
          <mat-form-field appearance="outline" class="narrow">
            <mat-label>Order</mat-label>
            <input matInput type="number" formControlName="sortOrder" />
          </mat-form-field>
        }

        @if (data.module?.paid && !paid()) {
          <p class="warning" role="note">
            Making it core gives it to every society, and plans stop listing it.
          </p>
        }
        @if (error(); as message) {
          <p class="dialog-error" role="alert">{{ message }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : data.module ? 'Save module' : 'Add module' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    mat-form-field {
      width: 100%;
    }

    .row {
      display: flex;
      gap: 0 12px;

      mat-form-field {
        flex: 1;
      }

      .narrow {
        flex: 0 0 120px;
      }
    }

    .narrow {
      max-width: 160px;
    }

    .code,
    .hint,
    .muted {
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }

    .code {
      margin: 0 0 16px;
    }

    .hint {
      margin: 4px 0 16px;
    }

    .field-label {
      margin: 8px 0 4px;
      font: var(--mat-sys-title-small);
    }

    .plans {
      display: flex;
      flex-direction: column;
    }

    .warning {
      padding: 8px 12px;
      border-radius: 10px;
      background: var(--app-warning-container);
      color: var(--app-warning);
    }

    .dialog-error {
      color: var(--mat-sys-error);
    }
  `,
})
export class ModuleDialog {
  protected readonly data = inject<ModuleDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ModuleDialog, AppModule>>(MatDialogRef);
  private readonly api = inject(ModuleApi);

  protected readonly categories = MODULE_CATEGORIES;
  protected readonly statuses = MODULE_STATUSES;

  private readonly module = this.data.module;
  protected readonly form = inject(NonNullableFormBuilder).group({
    number: [this.data.nextNumber, [Validators.required, Validators.min(1)]],
    code: ['', this.module ? [] : [Validators.required, Validators.pattern(/^[A-Za-z][A-Za-z0-9_]{1,29}$/)]],
    name: [this.module?.name ?? '', [Validators.required, Validators.maxLength(80)]],
    category: [this.module?.category ?? 'FACILITIES_OPERATIONS', Validators.required],
    status: [(this.module?.status ?? 'NOT_STARTED') as ModuleStatus, Validators.required],
    description: [this.module?.description ?? ''],
    paid: [this.module?.paid ?? false],
    permissionPrefix: [this.module?.permissionPrefix ?? '', Validators.pattern(/^[A-Za-z][A-Za-z_]{1,29}$/)],
    sortOrder: [this.module?.sortOrder ?? this.module?.number ?? this.data.nextNumber],
  });
  protected readonly paid = toSignal(this.form.controls.paid.valueChanges, { initialValue: this.form.controls.paid.value });

  /** Plans (other than "everything" ones) that list this module now. */
  private readonly initialPlans = new Set(
    this.data.plans.filter((p) => !!this.module && p.modules.includes(this.module.code)).map((p) => p.id),
  );
  protected readonly selected = signal(new Set(this.initialPlans));
  private readonly plansChanged = computed(() => {
    const now = this.selected();
    return now.size !== this.initialPlans.size || [...now].some((id) => !this.initialPlans.has(id));
  });

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected toggle(planId: number, on: boolean): void {
    const next = new Set(this.selected());
    if (on) next.add(planId);
    else next.delete(planId);
    this.selected.set(next);
  }

  protected submit(): void {
    const v = this.form.getRawValue();
    const prefix = v.permissionPrefix.trim().toUpperCase();
    if (v.paid && !prefix) this.form.controls.permissionPrefix.setErrors({ required: true });
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const body: ModuleRequest = {
      name: v.name.trim(),
      category: v.category,
      status: v.status,
      paid: v.paid,
      permissionPrefix: prefix || null,
      description: v.description.trim() || null,
      sortOrder: Number(v.sortOrder) || 0,
    };
    const save$: Observable<AppModule> = this.module
      ? this.api.update(this.module.code, body)
      : this.api.create({ number: Number(v.number), code: v.code.trim().toUpperCase(), module: body });

    this.saving.set(true);
    this.error.set(null);
    save$
      .pipe(
        // Then the plans, when it is paid and they changed (a new paid module may already be picked for some).
        switchMap((saved) =>
          saved.paid && (this.plansChanged() || (!this.module && this.selected().size > 0))
            ? this.api.setPlans(saved.code, [...this.selected()]).pipe(switchMap(() => of(saved)))
            : of(saved),
        ),
      )
      .subscribe({
        next: (saved) => this.ref.close(saved),
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.error.set(errorMessage(err));
        },
      });
  }
}
