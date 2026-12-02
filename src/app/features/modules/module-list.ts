import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { forkJoin } from 'rxjs';

import { ModuleApi } from '../../core/api/module.api';
import { SubscriptionApi } from '../../core/api/subscription.api';
import { AuthStore } from '../../core/auth/auth.store';
import { ModuleCatalogStore } from '../../core/catalog/module-catalog.store';
import { AppModule, MODULE_CATEGORIES, ModuleStatus, Plan } from '../../core/models';
import { Notifier } from '../../core/notifier';
import { EmptyState, PageHeader, Section, Skeleton, StatusPill, Tone } from '../../shared/ui';
import { MODULE_STATUSES, ModuleDialog, ModuleDialogData } from './module-dialog';

type Filter = 'all' | 'paid' | 'core' | 'planned';

const STATUS_TONE: Record<ModuleStatus, Tone> = { BUILT: 'success', PARTIAL: 'warning', NOT_STARTED: 'neutral' };

/**
 * The product's modules (platform): grouped by category, what each is, whether it's built, paid or core, and
 * which plans include the paid ones. The super admin edits a module, adds a planned one, and picks the plans.
 */
@Component({
  selector: 'app-module-list',
  imports: [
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
    <app-page-header title="Modules" [subtitle]="subtitle()">
      <mat-button-toggle-group
        [ngModel]="filter()"
        (ngModelChange)="filter.set($event)"
        aria-label="Show"
        hideSingleSelectionIndicator
      >
        <mat-button-toggle value="all">All</mat-button-toggle>
        <mat-button-toggle value="paid">Paid</mat-button-toggle>
        <mat-button-toggle value="core">Core</mat-button-toggle>
        <mat-button-toggle value="planned">Not built</mat-button-toggle>
      </mat-button-toggle-group>
      @if (canEdit()) {
        <button mat-flat-button (click)="add()"><mat-icon>add</mat-icon>Add module</button>
      }
    </app-page-header>

    @if (loading()) {
      <app-skeleton variant="list" />
    } @else if (loadError()) {
      <app-empty-state icon="cloud_off" message="Couldn't load the modules.">
        <button mat-stroked-button (click)="load()">Try again</button>
      </app-empty-state>
    } @else if (groups().length === 0) {
      <app-empty-state icon="widgets" message="No modules match" />
    } @else {
      @for (g of groups(); track g.value) {
        <app-section [title]="g.label" [subtitle]="g.modules.length + (g.modules.length === 1 ? ' module' : ' modules')">
          <ul class="modules">
            @for (m of g.modules; track m.code) {
              <li [attr.aria-label]="m.name">
                <span class="number">{{ m.number }}</span>
                <div class="main">
                  <p class="name">
                    {{ m.name }} <span class="code">{{ m.code }}</span>
                  </p>
                  @if (m.description) {
                    <p class="muted">{{ m.description }}</p>
                  }
                  @if (m.paid) {
                    <p class="plans">
                      <mat-icon aria-hidden="true">sell</mat-icon>
                      {{ plansFor(m) || 'No plan includes it yet' }}
                    </p>
                  }
                </div>
                <div class="pills">
                  <app-status-pill [tone]="statusTone(m.status)">{{ statusLabel(m.status) }}</app-status-pill>
                  <app-status-pill [tone]="m.paid ? 'primary' : 'neutral'" outline>{{ m.paid ? 'Paid' : 'Core' }}</app-status-pill>
                </div>
                @if (canEdit()) {
                  <button mat-icon-button (click)="edit(m)" [attr.aria-label]="'Edit ' + m.name">
                    <mat-icon>edit</mat-icon>
                  </button>
                }
              </li>
            }
          </ul>
        </app-section>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .modules {
      margin: 0;
      padding: 0;
      list-style: none;

      li {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        padding: 12px 16px;
        border-top: 1px solid var(--mat-sys-outline-variant);

        &:first-child {
          border-top: none;
        }
      }
    }

    .number {
      flex: none;
      width: 28px;
      padding-top: 2px;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-label-medium);
      font-variant-numeric: tabular-nums;
    }

    .main {
      flex: 1;
      min-width: 0;

      p {
        margin: 0;
      }
    }

    .name {
      font: var(--mat-sys-title-small);
    }

    .code {
      margin-left: 6px;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-label-small);
      letter-spacing: 0.02em;
    }

    .muted {
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }

    .plans {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 4px !important;
      color: var(--app-highlight);
      font: var(--mat-sys-body-small);

      mat-icon {
        width: 16px;
        height: 16px;
        font-size: 16px;
      }
    }

    .pills {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 6px;
    }

    @media (max-width: 599.98px) {
      .modules li {
        flex-wrap: wrap;
      }

      .pills {
        order: 3;
        width: 100%;
        justify-content: flex-start;
        padding-left: 40px;
      }
    }
  `,
})
export class ModuleList {
  private readonly api = inject(ModuleApi);
  private readonly subscriptionApi = inject(SubscriptionApi);
  private readonly catalog = inject(ModuleCatalogStore);
  private readonly dialog = inject(MatDialog);
  private readonly notifier = inject(Notifier);
  private readonly auth = inject(AuthStore);

  protected readonly modules = signal<AppModule[]>([]);
  private readonly plans = signal<Plan[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal(false);
  protected readonly filter = signal<Filter>('all');
  protected readonly canEdit = computed(() => this.auth.canOnPlatform('PLATFORM.BILLING.UPDATE'));

  protected readonly subtitle = computed(() => {
    const all = this.modules();
    if (!all.length) return null;
    const built = all.filter((m) => m.status === 'BUILT').length;
    return `${all.length} modules · ${built} built · ${all.filter((m) => m.paid).length} paid`;
  });

  /** The modules that pass the filter, under their category headings (empty categories left out). */
  protected readonly groups = computed(() => {
    const shown = this.modules().filter((m) => {
      switch (this.filter()) {
        case 'paid':
          return m.paid;
        case 'core':
          return !m.paid;
        case 'planned':
          return m.status !== 'BUILT';
        default:
          return true;
      }
    });
    return MODULE_CATEGORIES.map((c) => ({ ...c, modules: shown.filter((m) => m.category === c.value) })).filter(
      (g) => g.modules.length > 0,
    );
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    forkJoin({ modules: this.api.list(), plans: this.subscriptionApi.plans() }).subscribe({
      next: ({ modules, plans }) => {
        this.modules.set(modules);
        this.plans.set(plans);
        this.loading.set(false);
      },
      error: () => {
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  /** "Basic, Standard, Premium (everything)". */
  protected plansFor(m: AppModule): string {
    return this.plans()
      .filter((p) => p.modules.includes('ALL') || p.modules.includes(m.code))
      .map((p) => (p.modules.includes('ALL') ? `${p.name} (everything)` : p.name))
      .join(', ');
  }

  protected statusLabel(status: ModuleStatus): string {
    return MODULE_STATUSES.find((s) => s.value === status)?.label ?? status;
  }

  protected statusTone(status: ModuleStatus): Tone {
    return STATUS_TONE[status];
  }

  protected add(): void {
    this.open(null);
  }

  protected edit(module: AppModule): void {
    this.open(module);
  }

  private open(module: AppModule | null): void {
    const data: ModuleDialogData = {
      module,
      plans: this.plans(),
      nextNumber: Math.max(0, ...this.modules().map((m) => m.number)) + 1,
    };
    this.dialog
      .open(ModuleDialog, { data, width: '560px', maxWidth: '95vw', autoFocus: 'first-tabbable' })
      .afterClosed()
      .subscribe((saved) => {
        if (!saved) return;
        this.notifier.show(module ? `${saved.name} saved` : `${saved.name} added`);
        this.catalog.reload(); // names and the paid list elsewhere in the app
        this.load();
      });
  }
}
