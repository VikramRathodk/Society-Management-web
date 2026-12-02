import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';

import { AppModule, Plan } from '../../core/models';
import { ModuleDialog, ModuleDialogData } from './module-dialog';

const parking: AppModule = {
  number: 17,
  code: 'PARKING',
  name: 'Parking',
  category: 'FACILITIES_OPERATIONS',
  categoryLabel: 'Facilities & operations',
  status: 'BUILT',
  paid: true,
  description: 'Slots and stickers',
  permissionPrefix: 'PARKING',
  sortOrder: 17,
  updatedAt: null,
};
const plans = [
  { id: 2, name: 'Basic', modules: ['MAINTENANCE'], active: true },
  { id: 3, name: 'Standard', modules: ['PARKING'], active: true },
  { id: 4, name: 'Premium', modules: ['ALL'], active: true },
] as Plan[];

describe('ModuleDialog', () => {
  let fixture: ComponentFixture<ModuleDialog>;
  let http: HttpTestingController;
  const close = vi.fn();
  const el = () => fixture.nativeElement as HTMLElement;

  async function setup(data: ModuleDialogData): Promise<void> {
    close.mockReset();
    TestBed.configureTestingModule({
      imports: [ModuleDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ModuleDialog);
    await fixture.whenStable();
  }

  afterEach(() => http.verify());

  const submit = () => el().querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  const checkbox = (label: string) =>
    [...el().querySelectorAll('mat-checkbox')].find((c) => c.textContent?.includes(label))!.querySelector('input')!;

  it('saves a paid module, then the plans that include it', async () => {
    await setup({ module: parking, plans, nextNumber: 38 });
    // Premium has everything: shown ticked and locked.
    expect(checkbox('Premium').checked).toBe(true);
    expect(checkbox('Premium').disabled).toBe(true);
    expect(checkbox('Standard').checked).toBe(true);

    checkbox('Basic').click();
    await fixture.whenStable();
    submit();

    const save = http.expectOne('/api/platform/modules/PARKING');
    expect(save.request.method).toBe('PUT');
    expect(save.request.body).toEqual({
      name: 'Parking',
      category: 'FACILITIES_OPERATIONS',
      status: 'BUILT',
      paid: true,
      permissionPrefix: 'PARKING',
      description: 'Slots and stickers',
      sortOrder: 17,
    });
    save.flush(parking);
    const setPlans = http.expectOne('/api/platform/modules/PARKING/plans');
    expect(setPlans.request.body).toEqual({ planIds: [3, 2] });
    setPlans.flush(plans);
    expect(close).toHaveBeenCalledWith(parking);
  });

  it('leaves the plans alone when they did not change', async () => {
    await setup({ module: parking, plans, nextNumber: 38 });
    submit();
    http.expectOne('/api/platform/modules/PARKING').flush(parking);
    http.expectNone('/api/platform/modules/PARKING/plans');
    expect(close).toHaveBeenCalled();
  });

  it('adds a module with its own code and number', async () => {
    await setup({ module: null, plans, nextNumber: 38 });
    const input = (name: string) => el().querySelector<HTMLInputElement>(`[formcontrolname="${name}"]`)!;
    input('code').value = 'amenity_booking';
    input('code').dispatchEvent(new Event('input'));
    input('name').value = 'Amenity booking';
    input('name').dispatchEvent(new Event('input'));
    submit();

    const req = http.expectOne('/api/platform/modules');
    expect(req.request.body.number).toBe(38);
    expect(req.request.body.code).toBe('AMENITY_BOOKING');
    expect(req.request.body.module.paid).toBe(false);
    req.flush({ ...parking, code: 'AMENITY_BOOKING', paid: false });
    http.expectNone('/api/platform/modules/AMENITY_BOOKING/plans');
  });
});
