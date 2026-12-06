import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AuthStore } from '../../core/auth/auth.store';
import { User } from '../../core/models';
import { SocietyContextStore } from '../../core/society-context/society-context.store';
import { EmailBanner } from './email-banner';

describe('EmailBanner', () => {
  function create(user: Partial<User>, opts: { status?: 'SETUP' | 'LIVE'; canSetUp?: boolean; platform?: boolean } = {}) {
    const auth = {
      user: signal({ id: 1, name: 'Ravi', phone: '9876543210', email: null, isActive: true, roles: [], ...user }),
      access: signal({ platformRoles: opts.platform ? ['SUPER_ADMIN'] : [], platformPermissions: [], societies: [] }),
      can: () => opts.canSetUp ?? true,
      setUser: () => {},
    };
    const society = signal({ id: 7, status: opts.status ?? 'SETUP' });
    TestBed.configureTestingModule({
      imports: [EmailBanner],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthStore, useValue: auth },
        { provide: SocietyContextStore, useValue: { selectedSociety: computed(() => society()) } },
      ],
    });
    const fixture = TestBed.createComponent(EmailBanner);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('asks the person setting up a society to confirm their email', () => {
    const text = create({ email: 'ravi@example.com', emailConfirmed: false });
    expect(text).toContain('Confirm your email to go live');
    expect(text).toContain('ravi@example.com');
    expect(text).toContain('Resend');
    expect(text).toContain('Change email');
  });

  it('asks for an email when there is none', () => {
    expect(create({ email: null })).toContain('Add your email to go live');
  });

  it('shows a pending change to anyone', () => {
    const text = create(
      { email: 'old@example.com', emailConfirmed: true, pendingEmail: 'new@example.com' },
      { status: 'LIVE' },
    );
    expect(text).toContain('Confirm new@example.com');
  });

  it('stays out of the way otherwise', () => {
    // Confirmed.
    expect(create({ email: 'ravi@example.com', emailConfirmed: true }).trim()).toBe('');
  });

  it('does not nag residents of a live society, or the platform', () => {
    expect(create({ email: 'r@example.com', emailConfirmed: false }, { status: 'LIVE' }).trim()).toBe('');
    TestBed.resetTestingModule();
    expect(create({ email: 'p@example.com', emailConfirmed: false }, { platform: true }).trim()).toBe('');
  });
});
