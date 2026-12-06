import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Login } from './login';

describe('Login', () => {
  afterEach(() => history.replaceState(null, ''));

  function create() {
    TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const phoneInput = (el: HTMLElement) => el.querySelector<HTMLInputElement>('[formcontrolname="phone"]')!;

  it('fills in the mobile number when arriving from a finished registration', () => {
    history.replaceState({ phone: '9876543210', navigationId: 2 }, '');
    expect(phoneInput(create()).value).toBe('9876543210');
  });

  it('starts empty otherwise', () => {
    history.replaceState(null, '');
    expect(phoneInput(create()).value).toBe('');
  });
});
