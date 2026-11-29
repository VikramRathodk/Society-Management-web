import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { ThemeStore } from '../core/theme';

/**
 * One-tap light/dark switch for the public pages. "System" (the default) follows the device; the first
 * tap pins the opposite of what is showing. The choice is shared with the app (ThemeStore).
 */
@Component({
  selector: 'app-theme-toggle',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <button
      mat-icon-button
      type="button"
      (click)="toggle()"
      [attr.aria-label]="isDark() ? 'Switch to light mode' : 'Switch to dark mode'"
    >
      <mat-icon>{{ isDark() ? 'light_mode' : 'dark_mode' }}</mat-icon>
    </button>
  `,
})
export class ThemeToggle {
  private readonly theme = inject(ThemeStore);
  private readonly systemDark = signal(
    typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches,
  );
  protected readonly isDark = computed(() => {
    const mode = this.theme.mode();
    return mode === 'system' ? this.systemDark() : mode === 'dark';
  });

  protected toggle(): void {
    this.theme.set(this.isDark() ? 'light' : 'dark');
  }
}
