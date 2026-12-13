import { Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTabsModule } from '@angular/material/tabs';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';

export interface SectionTab {
  label: string;
  link: string;
  /** Active only on this exact address (a module's first page), not on the pages below it. */
  exact: boolean;
}

/**
 * Links between a module's pages, under its page header. Wide screens show tabs; phones show the current
 * section as a button that lists every section, so none hide off the edge of a scrolling strip.
 */
@Component({
  selector: 'app-section-tabs',
  imports: [
    MatTabsModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    RouterLink,
    RouterLinkActive,
  ],
  template: `
    <nav
      class="tabs"
      mat-tab-nav-bar
      [tabPanel]="panel"
      mat-stretch-tabs="false"
      [attr.aria-label]="label()"
    >
      @for (tab of tabs(); track tab.link) {
        <a
          mat-tab-link
          [routerLink]="tab.link"
          routerLinkActive
          #rla="routerLinkActive"
          [routerLinkActiveOptions]="{ exact: tab.exact }"
          [active]="rla.isActive"
          >{{ tab.label }}</a
        >
      }
    </nav>
    <mat-tab-nav-panel #panel />

    <nav class="picker" [attr.aria-label]="label()">
      <button
        mat-stroked-button
        type="button"
        class="picker-button"
        [matMenuTriggerFor]="sections"
        [attr.aria-label]="label() + ' section: ' + (current()?.label ?? '') + '. ' + count()"
      >
        <span class="picker-text">
          <span class="picker-current">{{ current()?.label }}</span>
          <span class="picker-count">{{ count() }}</span>
        </span>
        <mat-icon iconPositionEnd aria-hidden="true">expand_more</mat-icon>
      </button>
      <mat-menu #sections="matMenu" class="section-menu">
        @for (tab of tabs(); track tab.link) {
          <a
            mat-menu-item
            [routerLink]="tab.link"
            [attr.aria-current]="tab === current() ? 'page' : null"
            [class.current]="tab === current()"
          >
            <mat-icon aria-hidden="true">{{ tab === current() ? 'check' : '' }}</mat-icon>
            {{ tab.label }}
          </a>
        }
      </mat-menu>
    </nav>
  `,
  styles: `
    :host {
      display: block;
      margin: -12px 0 20px;
    }
    .picker {
      display: none;
    }
    @media (max-width: 599.98px) {
      .tabs,
      mat-tab-nav-panel {
        display: none;
      }
      .picker {
        display: block;
      }
      .picker-button {
        width: 100%;
        height: 48px;
        justify-content: space-between;
      }
      .picker-text {
        display: flex;
        align-items: baseline;
        gap: 8px;
      }
      .picker-current {
        font-weight: 600;
      }
      .picker-count {
        font-size: 12px;
        color: var(--mat-sys-on-surface-variant);
      }
    }
    .current {
      font-weight: 600;
    }
  `,
})
export class SectionTabs {
  private readonly router = inject(Router);

  readonly tabs = input.required<SectionTab[]>();
  /** The module's name, for screen readers. */
  readonly label = input.required<string>();

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly current = computed(() => {
    this.url(); // follow navigation
    return this.tabs().find((tab) =>
      this.router.isActive(tab.link, {
        paths: tab.exact ? 'exact' : 'subset',
        queryParams: 'ignored',
        fragment: 'ignored',
        matrixParams: 'ignored',
      }),
    );
  });

  protected readonly count = computed(() => {
    const n = this.tabs().length;
    return `${n} ${n === 1 ? 'section' : 'sections'}`;
  });
}
