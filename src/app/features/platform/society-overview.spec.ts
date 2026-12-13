import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { INLINE_ERRORS } from '../../core/auth/error.interceptor';
import { Society, User } from '../../core/models';
import { SocietyContextStore } from '../../core/society-context/society-context.store';
import {
  SocietyOverview,
  flatLabels,
  leadersOf,
  matchesMember,
  memberCount,
  membersOf,
} from './society-overview';

const role = (r: string, roleName: string, societyId: number, flatId: number | null = null) => ({
  id: Math.random(),
  role: r,
  roleName,
  societyId,
  societyName: null,
  flatId,
  residentType: null,
});

const user = (
  id: number,
  name: string,
  roles: ReturnType<typeof role>[],
  isActive = true,
): User => ({
  id,
  name,
  phone: `98000000${id.toString().padStart(2, '0')}`,
  email: null,
  isActive,
  roles,
});

const USERS: User[] = [
  user(1, 'Resident Rao', [role('RESIDENT', 'Resident', 7, 101)]),
  user(2, 'Treasurer Tara', [role('TREASURER', 'Treasurer', 7)]),
  user(3, 'Secretary Sam', [role('SECRETARY', 'Secretary', 7), role('RESIDENT', 'Resident', 7)]),
  user(4, 'Elsewhere Eli', [role('SECRETARY', 'Secretary', 8)]),
];

const SOCIETY: Society = {
  id: 7,
  name: 'Lake View CHS',
  address: 'Gangapur Road',
  complexId: null,
  status: 'LIVE',
  source: 'SELF_SIGNUP',
  createdAt: '2026-10-01T10:00:00Z',
  wentLiveAt: '2026-10-09T10:00:00Z',
  registrationNumber: 'NSK/123',
  city: 'Nashik',
  state: 'Maharashtra',
  pincode: '422013',
  contactPhone: '9800000099',
  contactEmail: null,
  hasLogo: false,
  notes: null,
};

describe('society overview people', () => {
  it('lists who runs the society, most senior first, and only for this society', () => {
    const leaders = leadersOf(USERS, 7);
    expect(leaders.map((l) => l.name)).toEqual(['Secretary Sam', 'Treasurer Tara']);
    expect(leaders[0].roles).toEqual(['Secretary']);
  });

  it('counts everyone with a role in the society', () => {
    expect(memberCount(USERS, 7)).toBe(3);
    expect(memberCount(USERS, 8)).toBe(1);
  });

  it('lists members by name with their flat, and finds them by name, phone or flat', () => {
    const labels = flatLabels([
      {
        wing: { id: 1, societyId: 7, name: 'A' },
        flats: [{ id: 101, wingId: 1, flatNumber: '101' }],
      },
    ]);
    expect(labels.get(101)).toBe('A-101');
    const members = membersOf(USERS, 7, labels);
    expect(members.map((m) => m.name)).toEqual(['Resident Rao', 'Secretary Sam', 'Treasurer Tara']);
    expect(members[0].roles).toEqual(['Resident · A-101']);
    expect(members.filter((m) => matchesMember(m, 'a-101')).map((m) => m.name)).toEqual([
      'Resident Rao',
    ]);
    expect(members.filter((m) => matchesMember(m, '9800000003')).map((m) => m.name)).toEqual([
      'Secretary Sam',
    ]);
    expect(members.filter((m) => matchesMember(m, '  ')).length).toBe(3);
  });
});

describe('SocietyOverview', () => {
  let fixture: ComponentFixture<SocietyOverview>;
  let http: HttpTestingController;
  const select = vi.fn();
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(async () => {
    select.mockReset();
    TestBed.configureTestingModule({
      imports: [SocietyOverview],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SocietyContextStore, useValue: { select } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SocietyOverview);
    fixture.componentRef.setInput('id', 7);
    await fixture.whenStable();
  });

  function respondExtras(opts: { noSubscription?: boolean } = {}): void {
    const quietly = (url: string) =>
      http.expectOne((r) => {
        if (r.url !== url) return false;
        expect(r.context.get(INLINE_ERRORS)).toBe(true);
        return true;
      });
    quietly('/api/societies/7/onboarding').flush({
      societyId: 7,
      stepsDone: 4,
      stepsTotal: 5,
      profile: { done: false, missing: ['contactPhone'] },
      structure: { done: true, wings: 2, flats: 48 },
      residents: { done: true, members: 30, openInvitations: 5, staged: 0 },
      committee: { done: true, members: 3, openInvitations: 0, staged: 0 },
      settings: { done: true, customized: 2 },
    });
    const sub = quietly('/api/societies/7/subscription');
    if (opts.noSubscription)
      sub.flush({ message: 'none' }, { status: 404, statusText: 'Not found' });
    else
      sub.flush({
        societyId: 7,
        societyName: 'Lake View CHS',
        plan: { id: 2, code: 'STANDARD', name: 'Standard', priceMonthly: 1499 },
        status: 'ACTIVE',
        cycle: 'MONTHLY',
        chargePerPeriod: 1499,
        flats: 48,
        nextInvoiceOn: '2027-01-01',
        pendingPlan: null,
        discountPercent: 0,
        discountPeriodsLeft: 0,
      });
    quietly('/api/societies/7/subscription/invoices').flush(
      opts.noSubscription
        ? []
        : [
            {
              id: 11,
              number: 'SV-0011',
              total: 1768.82,
              balance: 1768.82,
              status: 'ISSUED',
              overdue: true,
              periodStart: '2026-11-01',
              periodEnd: '2026-11-30',
              issuedOn: '2026-11-01',
              dueOn: '2026-11-15',
            },
          ],
    );
    http.expectOne((r) => r.url === '/api/users' && r.params.get('societyId') === '7').flush(USERS);
    quietly('/api/societies/7/payment-account').flush({ societyId: 7, status: null, reason: null });
    quietly('/api/societies/7/invitations').flush([
      {
        id: 31,
        societyId: 7,
        name: 'Waiting Wanda',
        phone: '9800000031',
        role: 'RESIDENT',
        roleName: 'Resident',
        flatLabel: 'A-101',
        residentType: 'OWNER',
        status: 'PENDING',
        createdAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 32,
        societyId: 7,
        name: 'Joined Jay',
        phone: '9800000032',
        roleName: 'Resident',
        status: 'ACCEPTED',
        createdAt: '2026-12-01T10:00:00Z',
      },
    ]);
    quietly('/api/societies/7/wings').flush([{ id: 1, societyId: 7, name: 'A' }]);
    quietly('/api/wings/1/flats').flush([
      { id: 101, wingId: 1, flatNumber: '101' },
      { id: 102, wingId: 1, flatNumber: '102' },
    ]);
  }

  it('brings the society, its people, plan, setup and payments together', async () => {
    http.expectOne('/api/societies/7').flush(SOCIETY);
    respondExtras();
    await fixture.whenStable();
    const t = text();
    expect(t).toContain('Lake View CHS');
    expect(t).toContain('Nashik, Maharashtra');
    expect(t).toContain('Secretary Sam');
    expect(t).not.toContain('Elsewhere Eli');
    expect(t).toContain('SV-0011');
    expect(t).toContain('Overdue');
    expect(t).toContain('4 of 5 steps done');
    expect(t).toContain('missing contact phone');
    expect(t).toContain('Not set up.');
    const call = fixture.nativeElement.querySelector(
      'a[aria-label="Call Secretary Sam"]',
    ) as HTMLAnchorElement;
    expect(call.getAttribute('href')).toBe('tel:9800000003');
    // Waiting invitations (not the accepted one), members with their flat, and the flats.
    expect(t).toContain('Waiting Wanda');
    expect(t).not.toContain('Joined Jay');
    expect(t).toContain('Resident · A-101');
    expect(t).toContain('1 wing, 2 flats');
    expect(t).toContain('3 people');
    expect(t).not.toContain('Start subscription');
  });

  it('issues the next invoice from the Manage menu and reloads', async () => {
    http.expectOne('/api/societies/7').flush(SOCIETY);
    respondExtras();
    await fixture.whenStable();
    const manage = [...fixture.nativeElement.querySelectorAll('button')].find(
      (b: HTMLButtonElement) => b.textContent?.includes('Manage'),
    ) as HTMLButtonElement;
    manage.click();
    await fixture.whenStable();
    const issue = [...document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-item')].find(
      (b) => b.textContent?.includes('Issue the next invoice'),
    )!;
    issue.click();
    const req = http.expectOne('/api/societies/7/subscription/invoices/issue-due');
    expect(req.request.method).toBe('POST');
    req.flush({ summary: { number: 'SV-0012' } });
    await fixture.whenStable();
    // The page loads its parts again to show the new invoice.
    respondExtras();
    await fixture.whenStable();
    expect(text()).toContain('SV-0011');
  });

  it('explains a missing subscription instead of failing', async () => {
    http.expectOne('/api/societies/7').flush({ ...SOCIETY, status: 'SETUP', wentLiveAt: null });
    respondExtras({ noSubscription: true });
    await fixture.whenStable();
    expect(text()).toContain('No subscription yet.');
    expect(text()).toContain('It starts when the society goes live.');
    // Only a live society can start one.
    expect(text()).not.toContain('Start subscription');
    expect(text()).toContain('Secretary Sam');
  });

  it("says so when the society doesn't exist", async () => {
    http
      .expectOne('/api/societies/7')
      .flush({ message: 'nope' }, { status: 404, statusText: 'Not found' });
    respondExtras();
    await fixture.whenStable();
    expect(text()).toContain("This society doesn't exist.");
  });

  it('switches into the society to see what its committee sees', async () => {
    http.expectOne('/api/societies/7').flush(SOCIETY);
    respondExtras();
    await fixture.whenStable();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const open = [...fixture.nativeElement.querySelectorAll('button')].find(
      (b: HTMLButtonElement) => b.textContent?.includes('Open this society'),
    ) as HTMLButtonElement;
    open.click();
    expect(select).toHaveBeenCalledWith(7);
    expect(navigate).toHaveBeenCalledWith('/dashboard');
  });
});
