import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta, Title } from '@angular/platform-browser';
import { TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { faqJsonLd } from '../features/landing/landing';
import { AppTitleStrategy, RouteSeo } from './title-strategy';

@Component({ template: '' })
class Blank {}

describe('AppTitleStrategy', () => {
  let harness: RouterTestingHarness;
  const meta = () => TestBed.inject(Meta);
  const canonical = () => document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');

  beforeEach(async () => {
    document.head.querySelector('meta[name="description"]')?.remove();
    const description = document.createElement('meta');
    description.name = 'description';
    description.content = 'From index.html';
    document.head.appendChild(description);

    TestBed.configureTestingModule({
      providers: [
        { provide: TitleStrategy, useClass: AppTitleStrategy },
        provideRouter([
          { path: '', component: Blank, title: 'Home', data: { seo: { title: 'Full search title' } satisfies RouteSeo } },
          {
            path: 'register-society',
            component: Blank,
            title: 'Register your society',
            data: { seo: { description: 'Register free' } satisfies RouteSeo },
          },
          { path: 'dashboard', component: Blank, title: 'Dashboard' },
        ]),
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => canonical()?.remove());

  it('gives a public page its own title, description and canonical address, indexable', async () => {
    await harness.navigateByUrl('/register-society?ref=whatsapp');
    expect(TestBed.inject(Title).getTitle()).toBe('Register your society · Sahvasa');
    expect(meta().getTag('name="description"')?.content).toBe('Register free');
    expect(meta().getTag('name="robots"')?.content).toBe('index, follow');
    expect(canonical()?.href).toBe(`${location.origin}/register-society`);
  });

  it('uses a full search title when the page sets one, and index.html\'s description otherwise', async () => {
    await harness.navigateByUrl('/register-society');
    await harness.navigateByUrl('/');
    expect(TestBed.inject(Title).getTitle()).toBe('Full search title');
    expect(meta().getTag('name="description"')?.content).toBe('From index.html');
    expect(canonical()?.href).toBe(`${location.origin}/`);
  });

  it('keeps app pages out of search, without a canonical address', async () => {
    await harness.navigateByUrl('/');
    await harness.navigateByUrl('/dashboard');
    expect(TestBed.inject(Title).getTitle()).toBe('Dashboard · Sahvasa');
    expect(meta().getTag('name="robots"')?.content).toBe('noindex, nofollow');
    expect(canonical()).toBeNull();
  });
});

describe('faqJsonLd', () => {
  it('turns the page\'s questions into FAQPage structured data', () => {
    const data = JSON.parse(faqJsonLd([{ q: 'Can residents see each other’s dues?', a: 'No.' }]));
    expect(data['@type']).toBe('FAQPage');
    expect(data.mainEntity).toEqual([
      { '@type': 'Question', name: 'Can residents see each other’s dues?', acceptedAnswer: { '@type': 'Answer', text: 'No.' } },
    ]);
  });
});
