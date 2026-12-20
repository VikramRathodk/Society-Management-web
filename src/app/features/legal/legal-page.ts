import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { LANDING } from '../landing/landing';
import { Logo } from '../../shared/ui';

/** When the policy pages last changed: update it with any change to their text. */
export const POLICIES_UPDATED = '20 December 2026';

/** Who runs Sahvasa, as the policy pages name them (the landing footer's business details). */
export const OPERATOR = {
  name: LANDING.business.legalName ?? 'Sahvasa',
  place: LANDING.business.address ?? 'India',
  gstin: LANDING.business.gstin,
};

/**
 * The public policy pages (privacy, terms, refunds, delivery, contact, about) and the frame they share:
 * the brand bar, a readable column, the last-updated date and the contact. Written from what the code and
 * the deployment do today; have a lawyer review them when the business grows.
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
      @if (dated()) {
        <p class="updated">Last updated: {{ updated }}</p>
      }
      <ng-content />
      <section>
        <h2>Contact</h2>
        <p>
          Questions or requests about this page: <a [href]="'mailto:' + email">{{ email }}</a
          >{{ phone ? ' or call ' + phone : '' }}.
        </p>
      </section>
      <nav class="more" aria-label="Policies">
        <a routerLink="/about">About</a>
        <a routerLink="/contact">Contact</a>
        <a routerLink="/privacy">Privacy</a>
        <a routerLink="/terms">Terms</a>
        <a routerLink="/refund-policy">Refunds and cancellation</a>
        <a routerLink="/shipping-policy">Delivery</a>
      </nav>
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

    a {
      color: var(--mat-sys-primary);
    }

    .more {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 20px;
      margin-top: 40px;
      padding-top: 20px;
      border-top: 1px solid var(--mat-sys-outline-variant);
    }

    .back {
      margin-top: 16px;
    }
  `,
})
export class LegalFrame {
  readonly heading = input.required<string>();
  /** Policies show their date; the contact and about pages don't. */
  readonly dated = input(true);
  protected readonly updated = POLICIES_UPDATED;
  protected readonly email = LANDING.contactEmail;
  protected readonly phone = LANDING.contactPhone;
}

/** /privacy — what personal data the platform holds, why, who else handles it, and people's rights. */
@Component({
  selector: 'app-privacy-page',
  imports: [LegalFrame, RouterLink],
  template: `
    <app-legal-frame heading="Privacy policy">
      <section>
        <h2>Who we are</h2>
        <p>
          Sahvasa is a society management platform operated by {{ op.name }}, {{ op.place }} ("we",
          "us"). This policy explains what personal data Sahvasa holds, why, who else handles it,
          and the choices you have.
        </p>
      </section>

      <section>
        <h2>Our role and the society's role</h2>
        <p>
          A housing society that signs up decides what information it keeps about its residents,
          staff and visitors, and why. Under India's Digital Personal Data Protection Act, 2023, the
          society is the
          <strong>data fiduciary</strong> for that information, and we are its
          <strong>data processor</strong>: we store and process it only to provide the service to
          the society, and on its instructions. For the accounts of the people who run the society
          on Sahvasa, and for our own billing, we decide how the data is used.
        </p>
      </section>

      <section>
        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>Your account:</strong> name, mobile number, email (optional), your flat and your
            role in the society. Passwords are stored only in a scrambled (hashed) form we cannot
            read.
          </li>
          <li>
            <strong>Visitors:</strong> name, mobile number, photo, vehicle number, purpose and entry
            and exit times, as logged by the guard.
          </li>
          <li>
            <strong>Staff and domestic help:</strong> name, mobile number, photo, the flats they
            work for, their check-in and check-out times, and an ID document the society chooses to
            record (for example Aadhaar, PAN, driving licence, voter ID or passport).
          </li>
          <li>
            <strong>Society records:</strong> maintenance bills, payments and receipts, accounting
            entries, complaints, notices, parking and vehicle details, meeting attendance and votes.
          </li>
          <li>
            <strong>Technical data:</strong> your IP address and browser details, which our servers
            see with every request. We use the IP address to keep the service secure, for example to
            limit repeated sign-up attempts.
          </li>
        </ul>
        <p>We do not use advertising trackers, and we do not sell personal data.</p>
      </section>

      <section>
        <h2>ID documents</h2>
        <p>
          ID documents such as Aadhaar are sensitive. They are visible only to the society members
          whose role allows it, and are used only to verify staff who work in the society. A society
          should record an ID document only when it needs one, and may choose another document
          instead of Aadhaar.
        </p>
      </section>

      <section>
        <h2>Storage on your device</h2>
        <p>
          Sahvasa does not use tracking or advertising cookies. Your browser keeps three items that
          the app needs to work: your sign-in token (so you stay signed in), the society you last
          opened, and a notification token if you allow notifications. Signing out removes the
          sign-in token.
        </p>
      </section>

      <section>
        <h2>Why we use it</h2>
        <p>
          Only to run the service for your society: letting people sign in, approving visitors at
          the gate, sending bills, receipts and notices, keeping the society's accounts, sending
          notifications you asked for, billing the society for its plan, and keeping the service
          secure.
        </p>
      </section>

      <section>
        <h2>Who can see it</h2>
        <p>
          Inside your society, access follows each person's role: residents see their own flat's
          information, guards see what they need at the gate, and the committee sees what its
          permissions allow. Other societies never see your society's data.
        </p>
        <p>
          These service providers handle data for us, only to provide their service and under their
          own data protection terms. They do not use it for their own purposes:
        </p>
        <ul>
          <li>
            <strong>Oracle Cloud</strong> hosts the servers and the database, in Mumbai, India.
          </li>
          <li>
            <strong>Brevo</strong> (Sendinblue SAS, France) sends our emails. It receives each
            recipient's name and email address and the email itself, such as an invitation, a
            password reset link, an invoice or a receipt, and keeps delivery records for a limited
            time.
          </li>
          <li>
            <strong>Google Firebase</strong> delivers notifications to browsers and phones. It
            receives each device's notification token and the notification's text, such as "Visitor
            at the gate", and holds a notification only until the device can receive it.
          </li>
          <li>
            <strong>Razorpay</strong> (India) processes online payments. Card, UPI and bank details
            are entered with Razorpay, not stored by us.
          </li>
        </ul>
        <p>
          Because Brevo and Firebase operate outside India, the data they receive may be processed
          outside India, as the law permits.
        </p>
        <p>
          We share data with authorities only when the law requires it, for example under a valid
          court order.
        </p>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <p>
          While your society uses Sahvasa. When a society stops using it, its data is permanently
          deleted within 90 days, unless the law requires us to keep it longer (for example
          invoices, for tax). Until then the committee can export the society's records as CSV
          files.
        </p>
      </section>

      <section>
        <h2>Your rights</h2>
        <p>
          You can ask to see, correct or delete your personal data, and to withdraw consent where
          you gave it. Because the society decides what it records, many requests are best made to
          your society's committee, who can make most changes in the app; for anything else, contact
          us below and we will help or pass the request to the society. You can also raise a
          complaint with the Data Protection Board of India.
        </p>
      </section>

      <section>
        <h2>Children</h2>
        <p>
          Sahvasa accounts are for adults. A society should not create accounts for people under 18.
          If a visitor or another person recorded by the society is under 18, the society is
          responsible for recording only what it needs.
        </p>
      </section>

      <section>
        <h2>Security</h2>
        <p>
          All traffic is encrypted (HTTPS). Access inside a society is limited by role, and every
          accounting entry is recorded in an audit log. Backup copies of the database are kept to
          recover from failures, and are deleted on the same schedule as the data itself.
        </p>
        <p>
          If a security breach affects personal data, we will tell the affected societies and the
          Data Protection Board of India without delay, as the law requires, and explain what
          happened and what we are doing about it.
        </p>
      </section>

      <section>
        <h2>Changes to this policy</h2>
        <p>
          If we change this policy, we will update the date at the top and tell societies in the app
          before the change takes effect. See also the <a routerLink="/terms">terms of service</a>.
        </p>
      </section>

      <section>
        <h2>Grievance officer</h2>
        <p>
          {{ op.name }}, Founder. Reachable at the contact below; we reply to every privacy
          complaint within 7 days.
        </p>
      </section>
    </app-legal-frame>
  `,
})
export class PrivacyPage {
  protected readonly op = OPERATOR;
}

/** /terms — the rules for using the service. */
@Component({
  selector: 'app-terms-page',
  imports: [LegalFrame, RouterLink],
  template: `
    <app-legal-frame heading="Terms of service">
      <section>
        <h2>The service</h2>
        <p>
          Sahvasa ("we", "us") is operated by {{ op.name }}, {{ op.place }}. It provides online
          software for running a housing society: gate and visitors, staff, notices, complaints,
          maintenance billing, accounts, meetings and related features, depending on the society's
          plan.
        </p>
      </section>

      <section>
        <h2>Who agrees to these terms</h2>
        <p>
          The customer is the housing society. The person who registers the society confirms that
          they are at least 18 years old and allowed to act for the society, and accepts these terms
          on its behalf. Everyone else who uses Sahvasa, such as residents, guards and staff, must
          also follow them.
        </p>
      </section>

      <section>
        <h2>Accounts</h2>
        <ul>
          <li>The society's committee decides who is invited and what each role can do.</li>
          <li>
            Keep your password private. You are responsible for what is done with your account.
          </li>
          <li>The society is responsible for the accuracy of the information it enters.</li>
        </ul>
      </section>

      <section>
        <h2>Fair use</h2>
        <p>
          Use the service only for running your society. Do not try to access other societies' data,
          disrupt or overload the service, copy or resell it, or upload anything unlawful, or
          anything you have no right to record.
        </p>
      </section>

      <section>
        <h2>Plans and payment</h2>
        <ul>
          <li>Prices are per society, as shown in the pricing section of the home page.</li>
          @if (op.gstin) {
            <li>18% GST is added to the plan price and shown on the invoice.</li>
          } @else {
            <li>
              No GST is charged: we are not registered for GST. If that changes, we will tell
              societies first.
            </li>
          }
          <li>The Free plan costs nothing. Paid plans are billed monthly or yearly, in advance.</li>
          <li>
            We may change prices or what a plan includes. We will tell societies at least 30 days
            before; the change applies from the next billing period.
          </li>
          <li>
            Payments for plans are not refunded; a society can cancel at any time. See the
            <a routerLink="/refund-policy">refund and cancellation policy</a>.
          </li>
        </ul>
      </section>

      <section>
        <h2>Unpaid invoices</h2>
        <p>
          Invoices are due on the date shown on them, and we send reminders before and after. If an
          invoice is still unpaid 15 days after its due date, the society's account becomes
          read-only: its records can still be viewed, but new bills, accounting entries and similar
          changes are paused. Everything works again as soon as the invoice is paid. Nothing is
          deleted while an account is read-only.
        </p>
      </section>

      <section>
        <h2>Online payments and other services</h2>
        <p>
          Where a society turns on online payments, residents' maintenance payments go through
          Razorpay to the society's own bank account, and Razorpay's own terms apply to them; any
          fees are shown before paying. We are not responsible for services run by others, such as
          Razorpay, banks or UPI apps.
        </p>
      </section>

      <section>
        <h2>Messages we send</h2>
        <p>
          Sahvasa sends emails and notifications about the service: invitations, password resets,
          bills, receipts, notices, visitor alerts and invoices. We do not send marketing messages.
          You can turn notifications off in your browser or phone settings.
        </p>
      </section>

      <section>
        <h2>Your data and our software</h2>
        <p>
          The society's records belong to the society. It can export them as CSV files at any time,
          and it lets us store and process them only to provide the service. The Sahvasa software,
          its design and its name belong to us; using the service does not give anyone rights to
          them. How we handle personal data is explained in the
          <a routerLink="/privacy">privacy policy</a>.
        </p>
      </section>

      <section>
        <h2>Not professional advice</h2>
        <p>
          Sahvasa is a tool for keeping the society's records. It does not give accounting, tax or
          legal advice. The society's committee remains responsible for its accounts, audits, tax
          filings and decisions.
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
          A society can stop using Sahvasa at any time by contacting us. We may suspend or close an
          account that breaks these terms, after giving notice, or at once if needed to protect the
          service or others. After a society leaves, it can export its records, and its data is
          deleted within 90 days, as the privacy policy explains.
        </p>
      </section>

      <section>
        <h2>Liability</h2>
        <p>
          The service is provided "as is". We take reasonable care to keep it accurate, secure and
          available, but we do not guarantee that it will be free of errors or interruptions. We are
          not liable for indirect or consequential losses, such as lost revenue, lost data that the
          society could have exported, or decisions made from the society's own records. Our total
          liability for any claim is limited to the amount the society paid us in the 12 months
          before the claim. Nothing in these terms limits liability that cannot be limited under
          Indian law.
        </p>
      </section>

      <section>
        <h2>Indemnity</h2>
        <p>
          The society is responsible for what it and its users record in Sahvasa, and will cover our
          losses from claims caused by unlawful content it uploads or by its breach of these terms.
        </p>
      </section>

      <section>
        <h2>Events outside our control</h2>
        <p>
          We are not responsible for delays or failures caused by events outside our reasonable
          control, such as natural disasters, power or internet outages, or failures of the services
          we rely on.
        </p>
      </section>

      <section>
        <h2>Disputes and law</h2>
        <p>
          If something goes wrong, please contact us first; we will try to resolve it within 30
          days. These terms are governed by the laws of India, and the courts at Mumbai have
          jurisdiction.
        </p>
      </section>

      <section>
        <h2>General</h2>
        <p>
          If any part of these terms is found invalid, the rest still applies. These terms, the
          privacy policy and the refund and cancellation policy are the whole agreement between the
          society and us about Sahvasa.
        </p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>
          If we change these terms, we will update the date at the top and tell societies in the app
          before the change takes effect.
        </p>
      </section>
    </app-legal-frame>
  `,
})
export class TermsPage {
  protected readonly op = OPERATOR;
}

/** /refund-policy — refunds and cancellation of plan payments (Razorpay asks for it). */
@Component({
  selector: 'app-refund-page',
  imports: [LegalFrame],
  template: `
    <app-legal-frame heading="Refund and cancellation policy">
      <section>
        <h2>Plans</h2>
        <p>
          Sahvasa's Free plan costs nothing. Paid plans are paid monthly or yearly, in advance, by
          the society.
        </p>
      </section>

      <section>
        <h2>Cancellation</h2>
        <p>
          A society can cancel its paid plan at any time by contacting us. It keeps its plan until
          the end of the period it has already paid for, and is not charged again.
        </p>
      </section>

      <section>
        <h2>Refunds</h2>
        <ul>
          <li>
            Payments for a plan period are not refunded, in full or in part, once the period has
            started.
          </li>
          <li>
            If a society is charged twice or charged in error, tell us and we refund the extra
            amount to the original payment method within 7 working days. The bank may take a few
            more days to show it.
          </li>
        </ul>
      </section>

      <section>
        <h2>Residents' maintenance payments</h2>
        <p>
          When residents pay their society's maintenance online, the money goes to the society, not
          to us. Refunds of maintenance payments are decided and issued by the society's committee.
        </p>
      </section>
    </app-legal-frame>
  `,
})
export class RefundPage {}

/** /shipping-policy — how the service is delivered (Razorpay asks for it; nothing physical ships). */
@Component({
  selector: 'app-shipping-page',
  imports: [LegalFrame],
  template: `
    <app-legal-frame heading="Delivery policy">
      <section>
        <h2>Online service, nothing is shipped</h2>
        <p>
          Sahvasa is software used in a web browser. We do not sell or ship physical goods, so there
          are no shipping charges or delivery times.
        </p>
      </section>

      <section>
        <h2>When you get access</h2>
        <ul>
          <li>A society gets access as soon as it registers and is approved.</li>
          <li>A paid plan's features turn on as soon as the payment is confirmed.</li>
          <li>Invoices and receipts are shown in the app and sent by email.</li>
        </ul>
        <p>If something isn't working after a payment, contact us and we will sort it out.</p>
      </section>
    </app-legal-frame>
  `,
})
export class ShippingPage {}

/** /contact — who runs Sahvasa and how to reach them. */
@Component({
  selector: 'app-contact-page',
  imports: [LegalFrame],
  template: `
    <app-legal-frame heading="Contact us" [dated]="false">
      <section>
        <p>Sahvasa is operated by {{ op.name }}, {{ op.place }}.</p>
        <ul>
          @if (email) {
            <li>
              Email: <a [href]="'mailto:' + email">{{ email }}</a>
            </li>
          }
          @if (phone && phoneLink) {
            <li>
              Phone: <a [href]="phoneLink">{{ phone }}</a>
            </li>
          }
          @if (whatsApp) {
            <li>WhatsApp: <a [href]="whatsApp" target="_blank" rel="noopener">message us</a></li>
          }
        </ul>
        <p>
          Residents and guards: your society's committee manages your account, so contact them first
          for access or flat details.
        </p>
      </section>
    </app-legal-frame>
  `,
})
export class ContactPage {
  protected readonly op = OPERATOR;
  protected readonly email = LANDING.contactEmail;
  protected readonly phone = LANDING.contactPhone;
  protected readonly phoneLink = phoneDigits() ? `tel:+${phoneDigits()}` : null;
  protected readonly whatsApp = phoneDigits() ? `https://wa.me/${phoneDigits()}` : null;
}

/** The contact phone as digits with the country code, e.g. '919921120829'; '' when there is none. */
function phoneDigits(): string {
  return (LANDING.contactPhone ?? '').replace(/\D/g, '');
}

/** /about — what Sahvasa is and who runs it. */
@Component({
  selector: 'app-about-page',
  imports: [LegalFrame, RouterLink],
  template: `
    <app-legal-frame heading="About Sahvasa" [dated]="false">
      <section>
        <p>
          Sahvasa is software for housing society committees in India. It brings maintenance
          billing, visitor approvals at the gate, the society's accounts, notices, complaints and
          meetings into one app, used by the committee, residents and guards.
        </p>
        <p>
          It is built and run by {{ op.name }} in {{ op.place }}. Plans and prices are on the
          <a routerLink="/" fragment="pricing">home page</a>, and a society can
          <a routerLink="/register-society">register</a> and start using it the same day.
        </p>
      </section>
    </app-legal-frame>
  `,
})
export class AboutPage {
  protected readonly op = OPERATOR;
}
