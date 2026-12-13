import { Injectable, signal } from '@angular/core';

/** Where the collapsed sidebar is remembered, per browser. */
export const SIDEBAR_COLLAPSED_KEY = 'sahvasa.sidebarCollapsed';
/** Where the menu groups the person opened are remembered, per browser. */
export const SIDEBAR_OPEN_GROUPS_KEY = 'sahvasa.sidebarOpenGroups';

/**
 * Menu groups fold only when the menu has at least this many items. Shorter menus (a resident's or a
 * guard's) show everything: folding them would only hide the few pages the person uses.
 */
export const FOLD_MENU_FROM_ITEMS = 11;

export function foldsMenu(itemCount: number): boolean {
  return itemCount >= FOLD_MENU_FROM_ITEMS;
}

/**
 * How the person arranged the sidebar, remembered between visits: collapsed to a rail of icons (larger
 * screens), and which menu groups they keep open.
 */
@Injectable({ providedIn: 'root' })
export class SidebarState {
  private readonly _collapsed = signal(readCollapsed());
  readonly collapsed = this._collapsed.asReadonly();

  /** The groups the person keeps open; null until they open or fold one (the menu then picks one). */
  private readonly _openGroups = signal<ReadonlySet<string> | null>(readOpenGroups());
  readonly openGroups = this._openGroups.asReadonly();

  toggle(): void {
    const next = !this._collapsed();
    this._collapsed.set(next);
    write(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
  }

  /** Opens or folds a group; `showing` is what is open right now (the menu's pick before any choice). */
  toggleGroup(id: string, showing: Iterable<string>): void {
    const next = new Set(this._openGroups() ?? showing);
    if (!next.delete(id)) next.add(id);
    this._openGroups.set(next);
    write(SIDEBAR_OPEN_GROUPS_KEY, JSON.stringify([...next]));
  }
}

function readCollapsed(): boolean {
  return read(SIDEBAR_COLLAPSED_KEY) === '1';
}

function readOpenGroups(): ReadonlySet<string> | null {
  const stored = read(SIDEBAR_OPEN_GROUPS_KEY);
  if (stored == null) return null;
  try {
    const ids: unknown = JSON.parse(stored);
    return Array.isArray(ids)
      ? new Set(ids.filter((id): id is string => typeof id === 'string'))
      : null;
  } catch {
    return null; // damaged: as if never chosen
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked: the defaults
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked: it just isn't remembered
  }
}
