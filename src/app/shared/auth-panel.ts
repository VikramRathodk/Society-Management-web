import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { Logo } from './ui';

export interface AuthPanelItem {
  icon: string;
  text: string;
  detail?: string;
}

/**
 * The picture side of the sign-in and register pages: the landing hero's Mumbai skyline under the same
 * navy wash, a two-line promise (the second line in amber) and a short list. With `steps`, the list is
 * numbered and joined by a line, for "what happens next". Decorative copy, so hidden from assistive tech;
 * hidden on screens under 960px.
 */
@Component({
  selector: 'app-auth-panel',
  imports: [MatIconModule, RouterLink, Logo],
  template: `
    <a class="brand" routerLink="/" tabindex="-1">
      <span class="brand-mark"><app-logo /></span>
      <span class="brand-name">Sahvasa</span>
    </a>
    <div>
      <p class="title">
        {{ title() }}<br /><span class="accent">{{ accent() }}</span>
      </p>
      <ol class="items" [class.steps]="steps()">
        @for (item of items(); track item.text; let i = $index) {
          <li>
            <span class="marker">
              @if (steps()) {
                {{ i + 1 }}
              } @else {
                <mat-icon>{{ item.icon }}</mat-icon>
              }
            </span>
            <span>
              {{ item.text }}
              @if (item.detail) {
                <small>{{ item.detail }}</small>
              }
            </span>
          </li>
        }
      </ol>
    </div>
    <p class="foot">Made for housing societies in India</p>
  `,
  host: { 'aria-hidden': 'true' },
  styles: `
    :host {
      position: relative;
      isolation: isolate;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 32px;
      padding: 40px 56px 48px;
      overflow: hidden;
      background: var(--app-brand-bar) url('/hero/mumbai-poster.jpg') 60% center / cover no-repeat;
      color: #fff;
    }

    :host::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      background:
        linear-gradient(180deg, rgb(10 22 40 / 0.55) 0%, rgb(10 22 40 / 0.2) 40%, rgb(10 22 40 / 0.9) 100%),
        linear-gradient(90deg, rgb(10 22 40 / 0.6), rgb(10 22 40 / 0.15));
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: inherit;
      text-decoration: none;
    }

    .brand-mark {
      display: grid;
      width: 34px;
      height: 34px;
    }

    .brand-name {
      font-family: 'Anek Latin', 'Poppins', sans-serif;
      font-size: 1.2rem;
      font-weight: 600;
      letter-spacing: -0.015em;
    }

    // 48px at full size: 1.5 × the form's 32px heading.
    .title {
      margin: 0 0 24px;
      font-family: 'Anek Latin', 'Poppins', sans-serif;
      font-size: clamp(2rem, 1.2rem + 2vw, 3rem);
      font-weight: 600;
      line-height: 1.08;
      letter-spacing: -0.025em;
    }

    .accent {
      color: var(--app-accent);
    }

    .items {
      display: flex;
      flex-direction: column;
      gap: 16px;
      margin: 0;
      padding: 0;
      list-style: none;
      color: rgb(226 232 240 / 0.92);
      font: 400 1.0625rem / 1.5 'Hind', 'Inter', sans-serif;

      li {
        position: relative;
        display: flex;
        align-items: flex-start;
        gap: 16px;
      }

      small {
        display: block;
        color: rgb(226 232 240 / 0.7);
        font-size: 0.875rem;
      }
    }

    .marker {
      display: grid;
      flex: none;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: 10px;
      background: rgb(255 255 255 / 0.12);
      color: #93c5fd;
      font-weight: 600;

      mat-icon {
        width: 18px;
        height: 18px;
        font-size: 18px;
      }
    }

    // Numbered steps: round markers joined by a line.
    .steps {
      gap: 24px;

      .marker {
        border-radius: 50%;
        background: var(--app-accent);
        color: #13294b;
      }

      li:not(:last-child)::after {
        content: '';
        position: absolute;
        top: 36px;
        bottom: -20px;
        left: 15px;
        border-left: 2px dashed rgb(255 255 255 / 0.25);
      }
    }

    .foot {
      margin: 0;
      color: rgb(226 232 240 / 0.7);
      font: 400 0.8125rem / 1.4 'Hind', 'Inter', sans-serif;
    }
  `,
})
export class AuthPanel {
  readonly title = input.required<string>();
  readonly accent = input.required<string>();
  readonly items = input.required<AuthPanelItem[]>();
  readonly steps = input(false);
}
