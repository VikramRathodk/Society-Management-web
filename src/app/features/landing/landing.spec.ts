import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { LANDING, Landing } from './landing';

describe('Landing', () => {
  // Compiled first: the enquiry form is loaded only when it is reached (@defer).
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [Landing],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents(),
  );

  function render() {
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .match(() => true)
      .forEach((r) => r.flush(r.request.url.includes('self-signup') ? false : []));
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => document.documentElement.classList.remove('theme-dark', 'theme-light'));

  it('shows the society at dusk in the hero, then one real screenshot per feature', () => {
    const el: HTMLElement = render().nativeElement;
    expect(el.querySelector('.hero h1')?.textContent).toContain('outgrown its WhatsApp group');
    expect(
      el.querySelector('.hero app-hero-building svg[role=img]')?.getAttribute('aria-label'),
    ).toContain('flats that have paid');
    const srcs = [...el.querySelectorAll('.shot img')].map((i) => i.getAttribute('src'));
    expect(srcs).toEqual([
      'landing/screens/dues.jpg',
      'landing/screens/visitors.jpg',
      'landing/screens/bill.jpg',
    ]);
    expect([...el.querySelectorAll('.shot img')].every((i) => i.getAttribute('alt'))).toBe(true);
  });

  it('is light while open, and gives back the app’s dark theme on leaving', () => {
    const root = document.documentElement;
    root.classList.add('theme-dark');
    const fixture = render();
    expect(root.classList.contains('theme-light')).toBe(true);
    expect(root.classList.contains('theme-dark')).toBe(false);
    fixture.destroy();
    expect(root.classList.contains('theme-dark')).toBe(true);
    expect(root.classList.contains('theme-light')).toBe(false);
  });

  it('leaves the business line out until real details are filled in', () => {
    const saved = LANDING.business;
    LANDING.business = { legalName: null, address: null, gstin: null };
    try {
      const el: HTMLElement = render().nativeElement;
      expect(el.querySelector('.footer-base')?.textContent?.trim()).toMatch(/^© \d{4} Sahvasa$/);
    } finally {
      LANDING.business = saved;
    }
  });

  it('ends with a place to ask, which the menu leads to', () => {
    const el: HTMLElement = render().nativeElement;
    expect(el.querySelector('#contact h2')?.textContent).toContain('Ask us');
    expect(el.querySelector('.nav-links a[href="#contact"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Who builds Sahvasa');
  });
});
