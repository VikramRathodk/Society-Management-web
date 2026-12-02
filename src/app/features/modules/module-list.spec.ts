import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';

import { AuthStore } from '../../core/auth/auth.store';
import { AppModule, Plan } from '../../core/models';
import { ModuleList } from './module-list';

const module = (over: Partial<AppModule>): AppModule => ({
  number: 1,
  code: 'X',
  name: 'X',
  category: 'MONEY',
  categoryLabel: 'Money',
  status: 'BUILT',
  paid: false,
  description: null,
  permissionPrefix: null,
  sortOrder: 1,
  updatedAt: null,
  ...over,
});

const plan = (id: number, name: string, modules: string[]) => ({ id, name, modules, active: true }) as Plan;

const MODULES: AppModule[] = [
  module({ number: 10, code: 'VISITOR', name: 'Visitors', category: 'GATE_SECURITY', categoryLabel: 'Gate & security' }),
  module({ number: 14, code: 'MAINTENANCE', name: 'Maintenance billing', paid: true, permissionPrefix: 'MAINTENANCE' }),
  module({ number: 18, code: 'FACILITY', name: 'Facilities & amenities', category: 'FACILITIES_OPERATIONS', status: 'NOT_STARTED' }),
];
const PLANS = [plan(1, 'Free', []), plan(2, 'Basic', ['MAINTENANCE']), plan(4, 'Premium', ['ALL'])];

describe('ModuleList', () => {
  let fixture: ComponentFixture<ModuleList>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';

  async function setup(canEdit: boolean): Promise<void> {
    TestBed.configureTestingModule({
      imports: [ModuleList],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: AuthStore, useValue: { can: () => true, canOnPlatform: () => canEdit, access: () => null, user: () => null } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ModuleList);
    http.expectOne('/api/modules').flush(MODULES);
    http.expectOne('/api/plans').flush(PLANS);
    await fixture.whenStable();
  }

  afterEach(() => http.verify());

  it('lists modules under their categories, with the plans that include each paid one', async () => {
    await setup(true);
    const headings = [...el().querySelectorAll('app-section h2')].map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Gate & security', 'Money', 'Facilities & operations']);
    expect(text()).toContain('3 modules · 2 built · 1 paid');
    // Basic lists it, Premium has everything; Free doesn't.
    expect(text()).toContain('Basic, Premium (everything)');
    expect(text()).toContain('Not started');
    expect(el().querySelector('[aria-label="Edit Visitors"]')).not.toBeNull();
  });

  it('filters to paid modules, or the ones not built yet', async () => {
    await setup(true);
    const toggle = (label: string) =>
      [...el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button')].find((b) => b.textContent?.trim() === label)!;
    toggle('Paid').click();
    await fixture.whenStable();
    expect(el().querySelectorAll('li').length).toBe(1);
    toggle('Not built').click();
    await fixture.whenStable();
    expect(el().querySelector('li')?.getAttribute('aria-label')).toBe('Facilities & amenities');
  });

  it('is read-only without the billing update permission', async () => {
    await setup(false);
    expect(el().querySelector('[aria-label="Edit Visitors"]')).toBeNull();
    expect(text()).not.toContain('Add module');
  });
});
