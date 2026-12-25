import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { EnquiryForm } from './enquiry-form';

describe('EnquiryForm', () => {
  let fixture: ComponentFixture<EnquiryForm>;
  let el: HTMLElement;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(EnquiryForm);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  afterEach(() => http.verify());

  function fill(control: string, value: string): void {
    const box = el.querySelector<HTMLInputElement>(`[formControlName="${control}"]`)!;
    box.value = value;
    box.dispatchEvent(new Event('input'));
  }

  function send(): void {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  it('sends the topic at the head of the message, and says thanks', () => {
    fixture.componentRef.setInput('about', 'Pricing');
    fixture.detectChanges();
    expect(el.querySelector('.topics input:checked + span')?.textContent).toBe('Pricing');
    fill('name', 'Asha Patil');
    fill('phone', '9876543210');
    fill('message', 'We have 80 flats in two wings.');
    send();
    const request = http.expectOne((r) => r.url.endsWith('/public/enquiries'));
    expect(request.request.body).toMatchObject({
      name: 'Asha Patil',
      email: null,
      message: 'About: Pricing\n\nWe have 80 flats in two wings.',
    });
    request.flush(null);
    fixture.detectChanges();
    expect(el.querySelector('.sent')?.textContent).toContain('your message is with us');
  });

  it('needs no topic, but a way to reply', () => {
    fill('name', 'Asha Patil');
    fill('message', 'Can we start mid-year?');
    send();
    expect(el.querySelector('.form-hint.error')?.textContent).toContain('so we can reply');
    fill('email', 'asha@example.com');
    send();
    const request = http.expectOne((r) => r.url.endsWith('/public/enquiries'));
    expect(request.request.body.message).toBe('Can we start mid-year?');
    request.flush(null);
  });
});
