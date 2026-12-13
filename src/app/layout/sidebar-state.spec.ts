import { TestBed } from '@angular/core/testing';

import {
  SIDEBAR_COLLAPSED_KEY,
  SIDEBAR_OPEN_GROUPS_KEY,
  SidebarState,
  foldsMenu,
} from './sidebar-state';

describe('SidebarState', () => {
  afterEach(() => {
    localStorage.removeItem(SIDEBAR_COLLAPSED_KEY);
    localStorage.removeItem(SIDEBAR_OPEN_GROUPS_KEY);
  });

  /** A fresh copy, as on the next visit. */
  function nextVisit(): SidebarState {
    TestBed.resetTestingModule();
    return TestBed.inject(SidebarState);
  }

  it('starts expanded and remembers collapsing between visits', () => {
    const first = TestBed.inject(SidebarState);
    expect(first.collapsed()).toBe(false);
    first.toggle();
    expect(first.collapsed()).toBe(true);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('1');

    const next = nextVisit();
    expect(next.collapsed()).toBe(true);
    next.toggle();
    expect(next.collapsed()).toBe(false);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('0');
  });

  it('leaves the open groups to the menu until the person picks, then keeps their choice', () => {
    const first = TestBed.inject(SidebarState);
    expect(first.openGroups()).toBeNull();

    // The menu showed only Community; opening Money keeps Community open as well.
    first.toggleGroup('money', ['community']);
    expect([...first.openGroups()!]).toEqual(['community', 'money']);

    const next = nextVisit();
    expect([...next.openGroups()!]).toEqual(['community', 'money']);
    // Once chosen, what the menu shows no longer matters.
    next.toggleGroup('community', ['platform']);
    expect([...next.openGroups()!]).toEqual(['money']);
    expect(JSON.parse(localStorage.getItem(SIDEBAR_OPEN_GROUPS_KEY)!)).toEqual(['money']);

    // Folding every group is a choice too (not a return to the menu's pick).
    next.toggleGroup('money', []);
    expect(nextVisit().openGroups()?.size).toBe(0);
  });

  it('goes back to the menu’s pick when what was stored is damaged', () => {
    localStorage.setItem(SIDEBAR_OPEN_GROUPS_KEY, '{not json');
    expect(TestBed.inject(SidebarState).openGroups()).toBeNull();
  });
});

describe('foldsMenu', () => {
  it('keeps short menus, like a resident’s or a guard’s, fully open', () => {
    expect(foldsMenu(5)).toBe(false);
    expect(foldsMenu(7)).toBe(false);
    expect(foldsMenu(10)).toBe(false);
  });

  it('folds longer menus, like a secretary’s', () => {
    expect(foldsMenu(11)).toBe(true);
    expect(foldsMenu(25)).toBe(true);
  });
});
