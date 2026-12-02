import { Injectable, computed, inject, signal } from '@angular/core';

import { ModuleApi } from '../api/module.api';
import { AppModule } from '../models';

/**
 * The module catalog, loaded once and shared: names for module codes, and the paid modules a plan can
 * include. A module added on the backend shows up here without a frontend change.
 */
@Injectable({ providedIn: 'root' })
export class ModuleCatalogStore {
  private readonly api = inject(ModuleApi);
  private readonly _modules = signal<AppModule[]>([]);
  private requested = false;

  readonly modules = this._modules.asReadonly();
  /** Paid modules, the ones plans choose from, in display order. */
  readonly paid = computed(() => this._modules().filter((m) => m.paid));
  /** Code → name, e.g. MAINTENANCE → "Maintenance billing". */
  readonly names = computed(() => new Map(this._modules().map((m) => [m.code, m.name])));

  /** Loads the catalog the first time it's needed (safe to call from every page that uses it). */
  load(): void {
    if (this.requested) return;
    this.requested = true;
    this.api.list().subscribe({
      next: (modules) => this._modules.set(modules),
      error: () => (this.requested = false), // try again next time
    });
  }

  /** After the super admin changes the catalog. */
  reload(): void {
    this.requested = false;
    this.load();
  }

  name(code: string): string {
    return this.names().get(code) ?? code;
  }
}
