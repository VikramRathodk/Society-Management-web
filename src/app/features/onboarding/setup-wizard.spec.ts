import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';

import { AuthStore } from '../../core/auth/auth.store';
import { OnboardingChecklist, Society } from '../../core/models';
import { RazorpayCheckout } from '../subscription/subscription-ui';
import { SetupWizard } from './setup-wizard';

const checkout = { pay: vi.fn() };

const society: Society = {
  id: 7,
  name: 'Lake View',
  address: null,
  complexId: null,
  status: 'SETUP',
  source: 'SELF_SIGNUP',
  createdAt: '2026-11-14T10:00:00Z',
  wentLiveAt: null,
  registrationNumber: null,
  city: 'Pune',
  state: null,
  pincode: null,
  contactPhone: '9876543210',
  contactEmail: null,
  hasLogo: false,
  notes: null,
};

function checklist(over: Partial<OnboardingChecklist> = {}): OnboardingChecklist {
  return {
    societyId: 7,
    name: 'Lake View',
    status: 'SETUP',
    source: 'SELF_SIGNUP',
    createdAt: null,
    wentLiveAt: null,
    profile: { done: false, missing: ['address', 'state', 'pincode'] },
    structure: { done: true, wings: 2, flats: 48 },
    residents: { done: true, members: 0, openInvitations: 0, staged: 3 },
    committee: { done: false, members: 1, openInvitations: 0, staged: 0 },
    settings: { done: false, customized: 0 },
    stepsDone: 2,
    stepsTotal: 5,
    canGoLive: false,
    billingEnabled: false,
    ...over,
  };
}

describe('SetupWizard', () => {
  let fixture: ComponentFixture<SetupWizard>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const steps = () => [...el().querySelectorAll('.step .label')].map((e) => e.textContent?.trim());

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [SetupWizard],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: RazorpayCheckout, useValue: checkout },
        {
          provide: AuthStore,
          useValue: {
            can: () => true,
            canOnPlatform: () => false,
            access: () => null,
            user: () => null,
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SetupWizard);
    fixture.componentRef.setInput('id', 7);
    await fixture.whenStable();
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
  });

  async function load(c = checklist()): Promise<void> {
    http.expectOne('/api/societies/7').flush(society);
    http.expectOne('/api/societies/7/onboarding').flush(c);
    await fixture.whenStable();
  }

  /** Opens the review step and answers the committee picker's sheet request. */
  async function openReview(): Promise<void> {
    el().querySelectorAll<HTMLButtonElement>('.step')[2].click();
    await fixture.whenStable();
    http.expectOne('/api/societies/7/resident-imports/current').flush(null);
    await fixture.whenStable();
  }

  it('lists the three steps with what is done and opens on the profile', async () => {
    await load();
    expect(steps()).toEqual(['Society profile Required', 'Flats & residents', 'Review & go live']);
    expect(el().querySelector('.step.active .label')?.textContent).toContain('Society profile');
    expect(el().querySelectorAll('.step.done').length).toBe(1);
    expect(el().textContent).toContain('Missing address, state, PIN code');
    expect(el().textContent).toContain('2 wings · 48 flats · 0 residents · 3 in the sheet');
    expect(el().querySelector('app-society-profile-form')).not.toBeNull();
  });

  it('offers to build the flats from floors in the flats & residents step', async () => {
    await load();
    el().querySelectorAll<HTMLButtonElement>('.step')[1].click();
    await fixture.whenStable();
    expect(el().querySelector('app-resident-importer')).not.toBeNull();
    expect(el().querySelector('app-structure-generator')).toBeNull();
    [...el().querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Build the flats from floors'))!
      .click();
    await fixture.whenStable();
    expect(el().querySelector('app-structure-generator')).not.toBeNull();
  });

  it('reviews what going live does, with the committee and no rules step', async () => {
    await load(checklist({ committee: { done: true, members: 1, openInvitations: 0, staged: 2 } }));
    await openReview();
    const text = el().textContent ?? '';
    expect(text).toContain('2 wings · 48 flats');
    expect(text).toContain('3 residents ready to invite');
    expect(text).toContain('Committee: 1 member · 2 picked from the sheet');
    expect(text).toContain('Upload your residents sheet in the previous step');
    expect(text).toContain('Invite someone not in the sheet');
    expect(text).toContain('Society settings');
    expect(el().querySelector('app-society-rules')).toBeNull();
  });

  it('keeps go live disabled until the profile is complete', async () => {
    await load();
    await openReview();
    const button = [...el().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.includes('Go live') && !b.classList.contains('step'),
    );
    expect(button?.disabled).toBe(true);
    expect(el().textContent).toContain('(required)');
  });

  it('with billing on, asks for the plan, priced for the flats, and goes live on the one picked', async () => {
    await load(checklist({ canGoLive: true, billingEnabled: true, profile: { done: true, missing: [] } }));
    await openReview();
    const plan = (id: number, name: string, monthly: number, fits: boolean, recommended: boolean) => ({
      plan: { id, name, description: null },
      flats: 48,
      extraFlats: 0,
      fits,
      monthly,
      yearly: monthly * 10,
      recommended,
    });
    http.expectOne((r) => r.url === '/api/public/plans/quote' && r.params.get('flats') === '48').flush({
      flats: 48,
      recommendedPlanId: 2,
      quotes: [plan(1, 'Free', 0, false, false), plan(2, 'Basic', 499, true, true), plan(3, 'Standard', 699, true, false)],
    });
    await fixture.whenStable();

    expect(el().textContent).toContain('Priced for your 48 flats');
    expect(el().textContent).toContain('Too small for 48 flats');
    expect(el().querySelector('.cycle')?.textContent).toContain('2 months free'); // yearly is 10 × monthly
    const choices = [...el().querySelectorAll<HTMLButtonElement>('.plans button')];
    expect(choices[0].disabled).toBe(true);
    expect(choices[1].getAttribute('aria-checked')).toBe('true'); // recommended to begin with
    choices[2].click(); // Standard
    [...el().querySelectorAll<HTMLButtonElement>('.cycle button')][1].click(); // yearly
    await fixture.whenStable();
    expect(el().textContent).toContain('₹6,990 a year + GST');

    [...el().querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Pay and go live') && !b.classList.contains('step'))!
      .click();
    await fixture.whenStable();
    expect(document.body.textContent).toContain('It starts on Standard, ₹6,990 a year + GST.');
    [...document.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button')]
      .find((b) => b.textContent?.includes('Pay and go live'))!
      .click();
    await fixture.whenStable();
    expect(http.expectOne('/api/societies/7/go-live').request.body).toEqual({ planId: 3, cycle: 'YEARLY' });
  });

  it('with billing off, shows no plan and goes live without one', async () => {
    await load(checklist({ canGoLive: true, profile: { done: true, missing: [] } }));
    await openReview();
    expect(el().querySelector('app-plan-picker')).toBeNull();
    http.expectNone('/api/public/plans/quote');
  });

  it('goes live after confirming and hands out the sheet links', async () => {
    await load(
      checklist({
        canGoLive: true,
        profile: { done: true, missing: [] },
        committee: { done: true, members: 1, openInvitations: 0, staged: 1 },
      }),
    );
    await openReview();
    expect(el().textContent).toContain('The 3 residents in your sheet are invited straight away');
    [...el().querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Go live') && !b.classList.contains('step'))!
      .click();
    await fixture.whenStable();

    const confirm = [
      ...document.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button'),
    ].find((b) => b.textContent?.includes('Go live'));
    expect(document.body.textContent).toContain(
      'The 3 residents in your sheet get their invitations now, and the 1 you picked for the committee get theirs too.',
    );
    confirm!.click();
    await fixture.whenStable();

    http.expectOne('/api/societies/7/go-live').flush({
      onboarding: checklist({
        status: 'LIVE',
        canGoLive: false,
        profile: { done: true, missing: [] },
      }),
      residentInvitations: {
        sent: [
          {
            row: 2,
            flatLabel: 'A-101',
            name: 'Meera',
            phone: '9811100001',
            invitationId: 1,
            token: 'tok',
            inviteUrl: 'http://app/invite/tok',
            role: 'Resident',
          },
        ],
        skipped: [],
      },
    });
    await fixture.whenStable();
    // The society switcher reloads (no societies in this test).
    http.match(() => true).forEach((r) => r.flush([]));
    await fixture.whenStable();

    expect(el().textContent).toContain('Lake View is live');
    expect(el().textContent).toContain('1 invitations sent');
    expect(el().textContent).toContain('Links CSV');
  });

  it('with a paid plan, opens the payment for the first invoice and goes live once it is paid', async () => {
    await load(checklist({ canGoLive: true, billingEnabled: true, profile: { done: true, missing: [] } }));
    await openReview();
    http.expectOne((r) => r.url === '/api/public/plans/quote').flush({
      flats: 48,
      recommendedPlanId: 2,
      quotes: [
        { plan: { id: 2, name: 'Basic', description: null }, flats: 48, extraFlats: 0, fits: true, monthly: 599, yearly: 5990, recommended: true },
      ],
    });
    await fixture.whenStable();
    const goLive = () =>
      [...el().querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => /Go live|Pay and go live/.test(b.textContent ?? '') && !b.classList.contains('step'),
      )!;
    expect(goLive().textContent).toContain('Pay and go live');
    // The paid modules are closed until then, so nothing links to them.
    expect(el().querySelector('a[href="/maintenance/settings"], a[href="/finance/settings"]')).toBeNull();
    expect(el().textContent).toContain('open once the society is live');
    goLive().click();
    await fixture.whenStable();
    expect(document.body.textContent).toContain('You pay the first invoice now');
    checkout.pay.mockResolvedValue({ kind: 'paid' });
    [...document.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button')]
      .find((b) => b.textContent?.includes('Pay and go live'))!
      .click();
    await fixture.whenStable();

    const first = { invoiceId: 31, number: 'SAH/2026-27/0002', total: 599, balance: 599, paid: false, planId: 2, planName: 'Basic', cycle: 'MONTHLY' as const };
    http.expectOne('/api/societies/7/go-live').flush({
      onboarding: checklist({ canGoLive: true, billingEnabled: true, profile: { done: true, missing: [] }, firstInvoice: first }),
      residentInvitations: null,
      paymentInvoiceId: 31,
    });
    await fixture.whenStable();
    expect(checkout.pay).toHaveBeenCalledWith(31);

    // Paid: going live again finishes the job.
    const again = http.expectOne('/api/societies/7/go-live');
    expect(again.request.body).toEqual({ planId: 2, cycle: 'MONTHLY' });
    again.flush({
      onboarding: checklist({ status: 'LIVE', canGoLive: false, billingEnabled: true, profile: { done: true, missing: [] } }),
      residentInvitations: null,
    });
    await fixture.whenStable();
    http.match(() => true).forEach((r) => r.flush([]));
    await fixture.whenStable();
    expect(el().textContent).toContain('Lake View is live');
  });
});
