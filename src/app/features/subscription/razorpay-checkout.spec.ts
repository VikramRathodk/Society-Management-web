import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AuthStore } from '../../core/auth/auth.store';
import { RazorpayCheckout } from './subscription-ui';

type Handler = (response: unknown) => void;

/** A stand-in for Razorpay's Checkout: the test drives its callbacks. */
class FakeRazorpay {
  static last: FakeRazorpay;
  readonly events: Record<string, Handler> = {};
  constructor(readonly options: { handler: Handler; modal: { ondismiss: () => void } }) {
    FakeRazorpay.last = this;
  }
  on(event: string, handler: Handler): void {
    this.events[event] = handler;
  }
  open(): void {}
}

describe('RazorpayCheckout', () => {
  let http: HttpTestingController;
  let checkout: RazorpayCheckout;

  beforeEach(() => {
    (window as unknown as { Razorpay: unknown }).Razorpay = FakeRazorpay;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthStore, useValue: { user: () => null } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    checkout = TestBed.inject(RazorpayCheckout);
  });

  afterEach(() => delete (window as unknown as { Razorpay?: unknown }).Razorpay);

  async function open(): Promise<{ outcome: Promise<unknown> }> {
    const outcome = checkout.pay(5);
    http.expectOne('/api/platform-invoices/5/razorpay-order').flush({
      keyId: 'rzp_test_x', orderId: 'order_1', amount: 59900, currency: 'INR',
      invoiceId: 5, invoiceNumber: 'SAH/1', merchantName: 'Sahvasa',
    });
    await new Promise((r) => setTimeout(r));
    return { outcome };
  }

  it('waits through a failed attempt and reports the retry that is paid', async () => {
    const { outcome } = await open();
    FakeRazorpay.last.events['payment.failed']({ error: { description: 'International cards are not supported.' } });
    FakeRazorpay.last.options.handler({ razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'sig' });
    http.expectOne('/api/platform-invoices/5/razorpay-verify').flush({ summary: { status: 'PAID' } });
    expect(await outcome).toEqual({ kind: 'paid', invoice: { summary: { status: 'PAID' } } as never });
  });

  it('reports the last failure when Checkout is closed after it', async () => {
    const { outcome } = await open();
    FakeRazorpay.last.events['payment.failed']({ error: { description: 'International cards are not supported.' } });
    FakeRazorpay.last.options.modal.ondismiss();
    expect(await outcome).toEqual({ kind: 'failed', message: 'International cards are not supported.' });
  });

  it('is dismissed when closed without trying', async () => {
    const { outcome } = await open();
    FakeRazorpay.last.options.modal.ondismiss();
    expect(await outcome).toEqual({ kind: 'dismissed' });
  });
});
