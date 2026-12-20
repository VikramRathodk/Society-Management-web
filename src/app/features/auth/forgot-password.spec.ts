import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ForgotPassword } from './forgot-password';
import { ResetPassword } from './reset-password';

function setUp<T>(component: Type<T>) {
  localStorage.clear();
  TestBed.configureTestingModule({
    imports: [component],
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(component);
  return { fixture, el: fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController) };
}

function type(el: HTMLElement, selector: string, value: string) {
  const input = el.querySelector<HTMLInputElement>(selector)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

describe('ForgotPassword', () => {
  it('sends the mobile number or email and shows the answer', () => {
    const { fixture, el, http } = setUp(ForgotPassword);
    fixture.detectChanges();
    type(el, '[formcontrolname="login"]', ' 98765 43210 ');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    const req = http.expectOne((r) => r.url.endsWith('/api/auth/password-reset/request'));
    expect(req.request.body).toEqual({ login: '98765 43210' });
    req.flush({ message: "If an account with a confirmed email matches, we've sent it a link." });
    fixture.detectChanges();
    expect(el.textContent).toContain('Check your email');
    expect(el.textContent).toContain("we've sent it a link");
  });
});

describe('ResetPassword', () => {
  function create() {
    const s = setUp(ResetPassword);
    s.fixture.componentRef.setInput('token', 'tok-9');
    s.fixture.detectChanges();
    return s;
  }

  it('saves the new password with the token from the link', () => {
    const { fixture, el, http } = create();
    type(el, '[formcontrolname="password"]', 'brand-new-pass1');
    type(el, '[formcontrolname="confirm"]', 'brand-new-pass1');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    const req = http.expectOne((r) => r.url.endsWith('/api/auth/password-reset/confirm'));
    expect(req.request.body).toEqual({ token: 'tok-9', newPassword: 'brand-new-pass1' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(el.textContent).toContain('Password changed');
  });

  it('does not send two different passwords', () => {
    const { el, http } = create();
    type(el, '[formcontrolname="password"]', 'brand-new-pass1');
    type(el, '[formcontrolname="confirm"]', 'brand-new-pasS');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    http.expectNone((r) => r.url.endsWith('/api/auth/password-reset/confirm'));
  });

  it('shows why an expired link failed, with a way to ask again', () => {
    const { fixture, el, http } = create();
    type(el, '[formcontrolname="password"]', 'brand-new-pass1');
    type(el, '[formcontrolname="confirm"]', 'brand-new-pass1');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    http
      .expectOne((r) => r.url.endsWith('/api/auth/password-reset/confirm'))
      .flush({ message: 'This link has expired (links work for 30 minutes). Ask for a new one.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(el.textContent).toContain('This link has expired');
    expect(el.textContent).toContain('Ask for a new link');
  });
});
