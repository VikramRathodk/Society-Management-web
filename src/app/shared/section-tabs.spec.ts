import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { SectionTab, SectionTabs } from './section-tabs';

@Component({ template: '' })
class Blank {}

@Component({
  imports: [SectionTabs],
  template: `<app-section-tabs label="Maintenance" [tabs]="tabs" />`,
})
class Host {
  tabs: SectionTab[] = [
    { label: 'Dues', link: '/maintenance', exact: true },
    { label: 'Bills', link: '/maintenance/bills', exact: false },
    { label: 'Payments', link: '/maintenance/payments', exact: false },
  ];
}

describe('SectionTabs', () => {
  async function open(url: string) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'maintenance', component: Blank },
          { path: 'maintenance/bills', component: Blank },
          { path: 'maintenance/bills/:id', component: Blank },
          { path: 'maintenance/payments', component: Blank },
        ]),
      ],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows every section as a tab', async () => {
    const el = await open('/maintenance');
    const tabs = [...el.querySelectorAll('.tabs a')].map((a) => a.textContent?.trim());
    expect(tabs).toEqual(['Dues', 'Bills', 'Payments']);
  });

  it('names the current section on the phone picker, also on pages below it', async () => {
    const el = await open('/maintenance/bills/7');
    expect(el.querySelector('.picker-current')?.textContent?.trim()).toBe('Bills');
    expect(el.querySelector('.picker-count')?.textContent?.trim()).toBe('3 sections');
  });

  it('matches the first section only on its own page', async () => {
    const el = await open('/maintenance');
    expect(el.querySelector('.picker-current')?.textContent?.trim()).toBe('Dues');
  });
});
