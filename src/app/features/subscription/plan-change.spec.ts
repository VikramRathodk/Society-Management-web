import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { SubscriptionApi } from '../../core/api/subscription.api';
import { ChangeQuote, Plan } from '../../core/models';
import { describeChange } from './subscription-ui';

const standard = { id: 3, name: 'Standard' } as Plan;

function quote(over: Partial<ChangeQuote>): ChangeQuote {
  return {
    timing: 'NOW',
    plan: standard,
    cycle: 'MONTHLY',
    chargePerPeriod: 849,
    prorated: null,
    daysLeft: 0,
    startsOn: '2027-01-20',
    invoiceId: null,
    ...over,
  };
}

describe('describeChange', () => {
  it('says what an upgrade costs now for the days left', () => {
    const text = describeChange(quote({ prorated: 166.67, daysLeft: 20 }));
    expect(text).toContain('Switches to Standard today');
    expect(text).toContain('166.67');
    expect(text).toContain('20 days left');
  });

  it('says an upgrade on the last day costs nothing extra', () => {
    expect(describeChange(quote({ prorated: 0.5, daysLeft: 1 }))).toContain('no extra cost');
  });

  it('says leaving a free plan invoices the first period today', () => {
    expect(describeChange(quote({}))).toContain('first period');
  });

  it('says a downgrade starts with the next period', () => {
    const text = describeChange(quote({ timing: 'NEXT_PERIOD', cycle: 'YEARLY', chargePerPeriod: 5990 }));
    expect(text).toContain('when this period ends');
    expect(text).toContain('a year');
  });

  it('says choosing the current plan cancels the scheduled change', () => {
    expect(describeChange(quote({ timing: 'KEEP' }))).toContain('cancels the change');
  });
});

describe('SubscriptionApi plan change', () => {
  let http: HttpTestingController;
  let api: SubscriptionApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(SubscriptionApi);
  });

  afterEach(() => http.verify());

  it('previews a change with the plan and cycle', () => {
    api.changePreview(14, 3, 'MONTHLY').subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/societies/14/subscription/change-preview'));
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('planId')).toBe('3');
    expect(req.request.params.get('cycle')).toBe('MONTHLY');
    req.flush(quote({}));
  });

  it('posts the change', () => {
    api.changeOwnPlan(14, 3, 'YEARLY').subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/societies/14/subscription/change'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ planId: 3, cycle: 'YEARLY' });
    req.flush(quote({ timing: 'NEXT_PERIOD' }));
  });
});
