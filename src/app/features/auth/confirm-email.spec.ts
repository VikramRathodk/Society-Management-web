import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ConfirmEmail } from './confirm-email';

describe('ConfirmEmail', () => {
  // Signed out: no token left over from another spec.
  beforeEach(() => localStorage.clear());

  function create() {
    TestBed.configureTestingModule({
      imports: [ConfirmEmail],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(ConfirmEmail);
    fixture.componentRef.setInput('token', 'tok-123');
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const req = http.expectOne((r) => r.url.endsWith('/api/email-confirmations/confirm'));
    return { fixture, req, el: fixture.nativeElement as HTMLElement };
  }

  it('sends the token in the body and says the email is confirmed', () => {
    const { fixture, req, el } = create();
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ token: 'tok-123' });
    req.flush({ email: 'ravi@example.com', confirmed: true, pendingEmail: null });
    fixture.detectChanges();
    expect(el.textContent).toContain('Email confirmed');
    expect(el.textContent).toContain('ravi@example.com');
    // Signed out: the way on is signing in.
    expect(el.querySelector('button')?.textContent).toContain('Sign in');
  });

  it('shows why an expired link failed, and how to get a new one', () => {
    const { fixture, req, el } = create();
    req.flush({ message: 'This link has expired. Send a new one.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(el.textContent).toContain("This link didn't work");
    expect(el.textContent).toContain('This link has expired. Send a new one.');
    expect(el.textContent).toContain('Sign in to send a new link');
  });
});
