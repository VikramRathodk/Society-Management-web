import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthStore } from '../../core/auth/auth.store';
import { SocietyContextStore } from '../../core/society-context/society-context.store';
import { RegisterSociety } from './register-society';

describe('RegisterSociety', () => {
  let fixture: ComponentFixture<RegisterSociety>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;

  async function setup(user: { name: string; phone: string } | null): Promise<void> {
    TestBed.configureTestingModule({
      imports: [RegisterSociety],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: signal(user !== null),
            user: signal(user),
            login: vi.fn(() => of(undefined)),
            restore: vi.fn(() => of(undefined)),
          },
        },
        { provide: SocietyContextStore, useValue: { load: vi.fn(() => of(undefined)) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RegisterSociety);
    await fixture.whenStable();
    http.expectOne('/api/society-applications/public/enabled').flush({ enabled: true });
    http.expectOne('/api/public/locations/states').flush([
      { code: 'MH', name: 'Maharashtra', unionTerritory: false },
      { code: 'KA', name: 'Karnataka', unionTerritory: false },
    ]);
    await fixture.whenStable();
  }

  afterEach(() => http.verify());

  function type(name: string, value: string): void {
    const input = el().querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `[formcontrolname="${name}"]`,
    )!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  /** Step 1's society fields, with the state's city list answered. */
  function fillSociety(name: string, city: string): void {
    type('societyName', name);
    type('state', 'Maharashtra');
    http.expectOne((r) => r.url === '/api/public/locations/cities').flush(['Mumbai', 'Nashik', 'Pune']);
    type('city', city);
  }

  function submit(): void {
    el().querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  }

  it('registers a new applicant with their own details and shows the number', async () => {
    await setup(null);
    fillSociety('Lake View', 'Pune');
    type('applicantName', 'Anita');
    type('applicantPhone', '9876543210');
    type('applicantEmail', 'anita@example.com');
    type('password', 'chosen-pass1');
    submit();
    const req = http.expectOne('/api/society-applications/public');
    expect(req.request.body).toEqual({
      societyName: 'Lake View',
      city: 'Pune',
      state: 'Maharashtra',
      address: undefined,
      message: undefined,
      applicantName: 'Anita',
      applicantPhone: '9876543210',
      applicantEmail: 'anita@example.com',
      password: 'chosen-pass1',
    });
    req.flush({
      number: 42,
      societyName: 'Lake View',
      status: 'PENDING',
      createdAt: '2026-11-14T10:00:00Z',
      reviewedAt: null,
      reason: null,
    });
    await fixture.whenStable();
    expect(el().querySelector('[data-testid="application-number"]')?.textContent).toBe('#42');
    expect(el().textContent).toContain('9876543210');

    // "Check status" looks it up straight away.
    [...el().querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Check status'))!
      .click();
    const status = http.expectOne((r) => r.url === '/api/society-applications/public/status');
    expect(status.request.params.get('number')).toBe('42');
    expect(status.request.params.get('phone')).toBe('9876543210');
    status.flush({
      number: 42,
      societyName: 'Lake View',
      status: 'PENDING',
      createdAt: '2026-11-14T10:00:00Z',
      reviewedAt: null,
      reason: null,
    });
    await fixture.whenStable();
    expect(el().textContent).toContain("We haven't called yet");
    // Registers and then looks up the status: the longest test here, slow on a busy machine.
  }, 15_000);

  it('needs a password and an email from someone new', async () => {
    await setup(null);
    fillSociety('Lake View', 'Pune');
    type('applicantName', 'Anita');
    type('applicantPhone', '9876543210');
    type('applicantEmail', 'anita@example.com');
    submit();
    http.expectNone('/api/society-applications/public');
    type('applicantEmail', '');
    type('password', 'chosen-pass1');
    submit();
    http.expectNone('/api/society-applications/public');
  });

  it('needs a state from the list', async () => {
    await setup(null);
    type('societyName', 'Lake View');
    type('state', 'Atlantis');
    type('city', 'Pune');
    type('applicantName', 'Anita');
    type('applicantPhone', '9876543210');
    type('applicantEmail', 'anita@example.com');
    type('password', 'chosen-pass1');
    submit();
    http.expectNone('/api/society-applications/public');
  });

  it('shows a society approved at once as registered, and sends the applicant to sign in', async () => {
    await setup(null);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fillSociety('Lake View', 'Pune');
    type('applicantName', 'Anita');
    type('applicantPhone', '9876543210');
    type('applicantEmail', 'anita@example.com');
    type('password', 'chosen-pass1');
    submit();
    http.expectOne('/api/society-applications/public').flush({
      number: 43,
      societyName: 'Lake View',
      status: 'APPROVED',
      createdAt: '2026-11-14T10:00:00Z',
      reviewedAt: '2026-11-14T10:00:00Z',
      reason: null,
      societyId: 7,
    });
    await fixture.whenStable();
    fixture.detectChanges();
    // Not signed in automatically: they see the result and sign in themselves (then land on the dashboard).
    expect(TestBed.inject(AuthStore).login).not.toHaveBeenCalled();
    expect(el().textContent).toContain('Your society is registered');
    expect(el().textContent).toContain('9876543210');
    expect(el().querySelector('[data-testid="application-number"]')?.textContent).toBe('#43');
    const signIn = [...el().querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Sign in')!;
    signIn.click();
    expect(navigate).toHaveBeenCalledWith(['/login'], { state: { phone: '9876543210' } });
  });

  it('a signed-in user registers with their account, without applicant fields', async () => {
    await setup({ name: 'Ravi', phone: '9000000001' });
    expect(el().querySelector('[formcontrolname="password"]')).toBeNull();
    expect(el().textContent).toContain('Registering as Ravi (9000000001)');
    fillSociety('Second Home', 'Nashik');
    submit();
    const req = http.expectOne('/api/society-applications/public');
    expect(req.request.body.applicantPhone).toBeUndefined();
    expect(req.request.body.password).toBeUndefined();
    req.flush({
      number: 5,
      societyName: 'Second Home',
      status: 'PENDING',
      createdAt: '2026-11-14T10:00:00Z',
      reviewedAt: null,
      reason: null,
    });
  });

  it('shows a rejected registration with its reason', async () => {
    await setup(null);
    el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button')[1].click();
    await fixture.whenStable();
    type('number', '42');
    type('phone', '9876543210');
    submit();
    http
      .expectOne((r) => r.url === '/api/society-applications/public/status')
      .flush({
        number: 42,
        societyName: 'Lake View',
        status: 'REJECTED',
        createdAt: '2026-11-14T10:00:00Z',
        reviewedAt: null,
        reason: 'Could not reach you',
      });
    await fixture.whenStable();
    expect(el().textContent).toContain('Rejected');
    expect(el().textContent).toContain('Could not reach you');
  });
});
