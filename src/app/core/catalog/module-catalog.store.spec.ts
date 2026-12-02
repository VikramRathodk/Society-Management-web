import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { modulesLabel } from '../../features/subscription/subscription-ui';
import { AppModule } from '../models';
import { ModuleCatalogStore } from './module-catalog.store';

const module = (code: string, name: string, paid: boolean): AppModule => ({
  number: 1,
  code,
  name,
  category: 'MONEY',
  categoryLabel: 'Money',
  status: 'BUILT',
  paid,
  description: null,
});

describe('ModuleCatalogStore', () => {
  let store: ModuleCatalogStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(ModuleCatalogStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the catalog once and names modules by code', () => {
    store.load();
    store.load();
    http.expectOne('/api/modules').flush([
      module('VISITOR', 'Visitors', false),
      module('MAINTENANCE', 'Maintenance billing', true),
      module('PARKING', 'Parking', true),
    ]);
    expect(store.paid().map((m) => m.code)).toEqual(['MAINTENANCE', 'PARKING']);
    expect(store.name('MAINTENANCE')).toBe('Maintenance billing');
    expect(store.name('UNKNOWN')).toBe('UNKNOWN');
  });

  it('labels a plan\'s modules from the catalog', () => {
    const names = new Map([['MAINTENANCE', 'Maintenance billing'], ['PARKING', 'Parking']]);
    expect(modulesLabel(['MAINTENANCE', 'PARKING'], names)).toBe('Maintenance billing, Parking');
    expect(modulesLabel(['ALL'], names)).toBe('Everything');
    expect(modulesLabel([], names)).toBe('Core modules only');
    // Not loaded yet: the code stands in.
    expect(modulesLabel(['FINANCE'], new Map())).toBe('FINANCE');
  });
});
