import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { LANDING } from '../landing/landing';
import { Logo } from '../../shared/ui';

/**
 * The frame both legal pages share: the brand bar, a readable column, the "draft" notice and the contact.
 *
 * DRAFT TEXT. Written from what the code does today. Every [bracketed] item must be filled in, and the
 * whole text reviewed by someone qualified in Indian law (the DPDP Act 2023 and the IT Act), before this
 * goes live.
 */
@Component({
  selector: 'app-legal-frame',
  imports: [RouterLink, Logo],
  template: `
    <header class="bar">
      <a class="brand" routerLink="/" aria-label="Sahvasa home">
        <span class="brand-mark"><app-logo /></span>
        <span class="brand-name">Sahvasa</span>
      </a>
    </header>
    <main class="page">
      <h1>{{ heading() }}</h1>
      <p class="updated">Last updated: [date]</p>
      <p class="draft" role="note">
        Draft for review. Items in [brackets] are still to be filled in.
      </p>
      <ng-content />
      <section>
        <h2>Contact</h2>
        <p>
          Questions or requests about this page: <a [href]="'mailto:' + email">{{ email }}</a>
          @if (phone) {
            or call {{ phone }}
          }
          .
        </p>
      </section>
      <p class="back"><a routerLink="/">Back to the home page</a></p>
    </main>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100%;
      background: var(--app-page);
      color: var(--mat-sys-on-surface);
    }

    .bar {
      display: flex;
      align-items: center;
      height: 64px;
      padding: 0 24px;
      background: var(--app-brand-bar);
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: #fff;
      text-decoration: none;
    }

    .brand-mark {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: rgb(255 255 255 / 0.12);
    }

    .brand-name {
      font-family: var(--app-font-display);
      font-size: 1.2rem;
      font-weight: 600;
    }

    .page {
      max-width: 72ch;
      margin: 0 auto;
      padding: 48px 24px 80px;
      font: var(--mat-sys-body-large);
      line-height: 1.7;
    }

    h1 {
      margin: 0 0 8px;
      color: var(--app-heading);
      font-family: var(--app-font-display);
      font-size: clamp(1.8rem, 1.4rem + 1.5vw, 2.4rem);
      font-weight: 600;
    }

    :host ::ng-deep h2 {
      margin: 32px 0 8px;
      color: var(--app-heading);
      font-family: var(--app-font-display);
      font-size: 1.25rem;
      font-weight: 600;
    }

    :host ::ng-deep ul {
      padding-left: 1.25rem;
    }

    .updated {
      margin: 0 0 16px;
      color: var(--mat-sys-on-surface-variant);
    }

    .draft {
      margin: 0 0 24px;
      padding: 12px 16px;
      border-radius: 12px;
      background: var(--app-warning-container);
      color: var(--mat-sys-on-surface);
    }

    a {
      color: var(--mat-sys-primary);
    }

    .back {
      margin-top: 40px;
    }
  `,
})
export class LegalFrame {
  readonly heading = input.required<string>();
  protected readonly email = LANDING.contactEmail;
  protected readonly phone = LANDING.contactPhone;
}

/** /privacy — what personal data the platform holds, why, who else handles it, and people's rights. */
@Component({
  selector: 'app-privacy-page',
  imports: [LegalFrame],
  template: `
    <app-legal-frame heading="Privacy policy">
      <section>
        <h2>Who we are</h2>
        <p>
          Sahvasa is a society management platform operated by [legal name of the business], [address]
          ("we"). A housing society that signs up decides what information it keeps about its residents,
          staff and visitors; we store and process that information for the society, to provide the service.
        </p>
      </section>

      <section>
        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>Your account:</strong> name, mobile number, email (optional), your flat and your role in
            the society. Passwords are stored only in a scrambled (hashed) form we cannot read.
          </li>
          <li>
            <strong>Visitors:</strong> name, mobile number, photo, vehicle number, purpose and entry and
            exit times, as logged by the guard.
          </li>
          <li>
            <strong>Staff and domestic help:</strong> name, mobile number, photo, ID proof, the flats they
            work for and their check-in and check-out times.
          </li>
          <li>
            <strong>Society records:</strong> maintenance bills, payments and receipts, accounting entries,
            complaints, notices, parking and vehicle details, meeting attendance and votes.
          </li>
          <li>
            <strong>Device information:</strong> a notification token, if you allow notifications in your
            browser.
          </li>
        </ul>
        <p>We do not use advertising trackers, and we do not sell personal data.</p>
      </section>

      <section>
        <h2>Why we use it</h2>
        <p>
          Only to run the service for your society: letting people sign in, approving visitors at the
          gate, sending bills, receipts and notices, keeping the society's accounts, and sending
          notifications you asked for.
        </p>
      </section>

      <section>
        <h2>Who can see it</h2>
        <p>
          Inside your society, access follows each person's role: residents see their own flat's
          information, guards see what they need at the gate, and the committee sees what its permissions
          allow. Outside the society, these service providers handle data for us:
        </p>
        <ul>
          <li>Oracle Cloud: hosting of the servers and database ([region]).</li>
          <li>Google Firebase: delivering notifications to your browser.</li>
          <li>
            Razorpay: online payments. Card and bank details are entered with Razorpay, not stored by us.
          </li>
          <li>[Email provider]: sending emails, once email is turned on.</li>
        </ul>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <p>
          While your society uses Sahvasa. If the society leaves, its data is deleted [number] days after
          the subscription ends, unless the law requires us to keep it longer. The society can export its
          records as CSV files before then.
        </p>
      </section>

      <section>
        <h2>Your rights</h2>
        <p>
          You can ask to see, correct or delete your personal data, and to withdraw consent where you gave
          it. Many corrections can be made by your society's committee in the app; for anything else,
          contact us below. You can also raise a complaint with the Data Protection Board of India.
        </p>
      </section>

      <section>
        <h2>Security</h2>
        <p>
          All traffic is encrypted (HTTPS). Access inside a society is limited by role, and every
          accounting entry is recorded in an audit log. [Backups: describe once nightly backups are set up.]
        </p>
      </section>

      <section>
        <h2>Grievance officer</h2>
        <p>[Name], [designation]. Reachable at the contact below; we reply within [number] days.</p>
      </section>
    </app-legal-frame>
  `,
})
export class PrivacyPage {}

/** /terms — the rules for using the service. */
@Component({
  selector: 'app-terms-page',
  imports: [LegalFrame],
  template: `
    <app-legal-frame heading="Terms of service">
      <section>
        <h2>The service</h2>
        <p>
          Sahvasa ("we", [legal name of the business]) provides online software for running a housing
          society: gate and visitors, staff, notices, complaints, maintenance billing, accounts, meetings
          and related features, depending on the society's plan.
        </p>
      </section>

      <section>
        <h2>Accounts</h2>
        <ul>
          <li>The society's committee decides who is invited and what each role can do.</li>
          <li>Keep your password private. You are responsible for what is done with your account.</li>
          <li>The society is responsible for the accuracy of the information it enters.</li>
        </ul>
      </section>

      <section>
        <h2>Fair use</h2>
        <p>
          Use the service only for running your society. Do not try to access other societies' data,
          disrupt the service, or upload anything unlawful.
        </p>
      </section>

      <section>
        <h2>Plans and payment</h2>
        <ul>
          <li>Prices are per society, as shown on the pricing page, plus 18% GST.</li>
          <li>The Free plan costs nothing. Paid plans are billed monthly or yearly.</li>
          <li>
            Residents' online maintenance payments go through Razorpay to the society's own bank account;
            any fees are shown before paying.
          </li>
          <li>[Refund policy for platform fees.]</li>
        </ul>
      </section>

      <section>
        <h2>Your data</h2>
        <p>
          The society's records belong to the society. It can export them as CSV files at any time. How we
          handle personal data is explained in the <a href="/privacy">privacy policy</a>.
        </p>
      </section>

      <section>
        <h2>Availability</h2>
        <p>
          We work to keep the service running at all times, but it may be briefly unavailable during
          updates or for reasons outside our control.
        </p>
      </section>

      <section>
        <h2>Ending the service</h2>
        <p>
          A society can stop using Sahvasa at any time by contacting us. We may suspend an account that
          breaks these terms or leaves invoices unpaid, after giving notice.
        </p>
      </section>

      <section>
        <h2>Liability</h2>
        <p>[Limitation of liability, to be written with legal advice.]</p>
      </section>

      <section>
        <h2>Law</h2>
        <p>These terms are governed by the laws of India. Courts at [city] have jurisdiction.</p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>If we change these terms, we will tell societies in the app before the change takes effect.</p>
      </section>
    </app-legal-frame>
  `,
})
export class TermsPage {}
