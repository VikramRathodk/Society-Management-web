import { Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * "Who it's for": three people, three phones. Each card opens on the moment that person lives in the app
 * (the committee's collections, a resident approving a visitor at the gate, the guard's live count), drawn
 * in HTML as a small screen with sample data, then says in three lines what they get. The resident's card,
 * the one most people will recognise, sits a little higher.
 */
@Component({
  selector: 'app-landing-roles',
  imports: [MatIconModule],
  template: `
    <div class="roles">
      @for (r of roles; track r.who; let i = $index) {
        <article [class.lead-card]="i === 1">
          <div class="screen" aria-hidden="true">
            <div class="screen-bar">
              <mat-icon>{{ r.icon }}</mat-icon><span>{{ r.app }}</span><i></i>
            </div>
            @switch (i) {
              @case (0) {
                <p class="s-label">November collections</p>
                <p class="s-big">₹2,49,600 <small>of ₹3,07,200</small></p>
                <span class="s-bar"><span style="width: 81%"></span></span>
                <div class="s-row">
                  <span>18 flats pending</span>
                  <span class="s-chip">Send reminders</span>
                </div>
              }
              @case (1) {
                <div class="s-alert">
                  <span class="s-avatar">MI</span>
                  <span>
                    <strong>Visitor at the gate</strong>
                    <small>Meera Iyer · Guest · B-204</small>
                  </span>
                </div>
                <div class="s-actions">
                  <span class="s-btn no">Turn away</span>
                  <span class="s-btn yes">Approve</span>
                </div>
                <div class="s-row">
                  <span>Maintenance · Nov</span>
                  <span class="s-paid"><mat-icon>check_circle</mat-icon>Paid</span>
                </div>
              }
              @case (2) {
                <div class="s-stats">
                  <span><strong>14</strong><small>Inside</small></span>
                  <span><strong>2</strong><small>Waiting</small></span>
                </div>
                <div class="s-row">
                  <span>Staff code · 482 913</span>
                  <span class="s-paid"><mat-icon>login</mat-icon>Sunita in</span>
                </div>
                <div class="s-row">
                  <span>Courier · Photo taken</span>
                  <span class="s-wait">Asking flat</span>
                </div>
              }
            }
          </div>
          <h3>{{ r.who }}</h3>
          <ul>
            @for (p of r.points; track p) {
              <li>{{ p }}</li>
            }
          </ul>
        </article>
      }
    </div>
    <p class="note">Sample screens, with made-up names and amounts.</p>
  `,
  styles: `
    .roles {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      align-items: start;
      gap: 24px;
      padding-top: 16px;
    }

    article {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 16px 16px 22px;
      border: 1px solid var(--app-card-border);
      border-radius: 22px;
      background: var(--mat-sys-surface-container-lowest);
      box-shadow: var(--app-card-shadow);
      transition:
        translate 300ms var(--app-ease-out),
        box-shadow 300ms var(--app-ease-out);

      &:hover {
        translate: 0 -4px;
        box-shadow: var(--app-card-shadow-hover);
      }
    }

    .lead-card {
      margin-top: -16px;
      border-color: color-mix(in srgb, var(--mat-sys-primary) 35%, transparent);
    }

    // The little phone screen: navy, like the app's own top bar, in both themes.
    .screen {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-height: 172px;
      padding: 12px 14px 14px;
      border-radius: 16px;
      background: linear-gradient(160deg, #13294b, #0a1628);
      color: #fff;
      font: var(--mat-sys-body-small);
    }

    .screen-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      color: rgb(255 255 255 / 0.7);
      font: var(--mat-sys-label-small);

      mat-icon {
        width: 16px;
        height: 16px;
        font-size: 16px;
      }

      // The camera dot, top right.
      i {
        width: 6px;
        height: 6px;
        margin-left: auto;
        border-radius: 50%;
        background: rgb(255 255 255 / 0.3);
      }
    }

    p {
      margin: 0;
    }

    .s-label {
      color: rgb(255 255 255 / 0.7);
    }

    .s-big {
      font: var(--mat-sys-title-large);
      font-weight: 600;
      font-variant-numeric: tabular-nums;

      small {
        color: rgb(255 255 255 / 0.6);
        font: var(--mat-sys-body-small);
      }
    }

    .s-bar {
      display: block;
      height: 6px;
      overflow: hidden;
      border-radius: 3px;
      background: rgb(255 255 255 / 0.15);

      span {
        display: block;
        height: 100%;
        border-radius: 3px;
        background: var(--app-accent);
      }
    }

    .s-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 10px;
      background: rgb(255 255 255 / 0.07);
    }

    .s-chip {
      padding: 3px 10px;
      border-radius: 999px;
      background: var(--app-accent);
      color: #13294b;
      font: var(--mat-sys-label-small);
      font-weight: 600;
    }

    .s-alert {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px;
      border-radius: 12px;
      background: rgb(255 255 255 / 0.1);

      strong,
      small {
        display: block;
      }

      small {
        color: rgb(255 255 255 / 0.7);
      }
    }

    .s-avatar {
      display: grid;
      flex: none;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: #93c5fd;
      color: #13294b;
      font-weight: 600;
    }

    .s-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .s-btn {
      padding: 7px;
      border-radius: 10px;
      font: var(--mat-sys-label-medium);
      text-align: center;

      &.no {
        border: 1px solid rgb(255 255 255 / 0.25);
      }

      &.yes {
        background: #22c55e;
        color: #052e16;
        font-weight: 600;
      }
    }

    .s-paid,
    .s-wait {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: #86efac;
      font-weight: 600;

      mat-icon {
        width: 15px;
        height: 15px;
        font-size: 15px;
      }
    }

    .s-wait {
      color: #fcd34d;
    }

    .s-stats {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;

      span {
        padding: 8px 10px;
        border-radius: 10px;
        background: rgb(255 255 255 / 0.07);
      }

      strong {
        display: block;
        font: var(--mat-sys-headline-small);
        font-weight: 600;
      }

      small {
        color: rgb(255 255 255 / 0.7);
      }
    }

    h3 {
      margin: 4px 4px 0;
      color: var(--app-heading);
      font: var(--mat-sys-title-large);
      font-weight: 600;
    }

    ul {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 0 4px;
      padding: 0;
      list-style: none;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-medium);
    }

    li {
      padding-left: 18px;
      background: radial-gradient(circle, var(--app-highlight) 3px, transparent 3.5px) no-repeat 0 0.55em / 8px 8px;
    }

    .note {
      margin: 20px 0 0;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
      text-align: center;
    }

    @media (max-width: 959.98px) {
      .roles {
        grid-template-columns: 1fr;
        max-width: 440px;
        margin: 0 auto;
        padding-top: 0;
      }

      .lead-card {
        margin-top: 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      article {
        transition: none;

        &:hover {
          translate: none;
        }
      }
    }
  `,
})
export class LandingRoles {
  protected readonly roles = [
    {
      icon: 'groups',
      app: 'Committee',
      who: 'For the committee',
      points: [
        'Bills for every flat, with reminders sent for you',
        'Audit-ready accounts and bank reconciliation',
        'Complaints, notices and AGMs with e-voting',
      ],
    },
    {
      icon: 'home',
      app: 'Resident',
      who: 'For residents',
      points: [
        'Approve visitors from your phone',
        'Pay maintenance online and download receipts',
        'Read notices and vote in meetings',
      ],
    },
    {
      icon: 'shield_person',
      app: 'Gate',
      who: 'For guards',
      points: [
        'Log a visitor with a photo in seconds',
        'Check staff in and out with a 6-digit code',
        'See who is inside and who is waiting',
      ],
    },
  ];
}
