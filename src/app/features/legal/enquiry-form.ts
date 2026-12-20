import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { EnquiryApi } from '../../core/api/enquiry.api';
import { errorMessage } from '../../core/auth/error.interceptor';
import { MOBILE_MESSAGE, mobileValidator, normalizeMobile } from '../../core/phone';
import { personName, placeName } from '../../core/validators';

/** Limits shared with the server (EnquiryRequest). */
export const ENQUIRY_LIMITS = {
  name: 100,
  email: 255,
  society: 150,
  city: 100,
  message: 2000,
} as const;

/** The form needs an email or a mobile number, so there is a way to reply. */
function replyWay(group: AbstractControl): ValidationErrors | null {
  const email = (group.get('email')?.value as string).trim();
  const phone = (group.get('phone')?.value as string).trim();
  return email || phone ? null : { replyWay: true };
}

/**
 * The website's contact form: a question goes to the super admin's Enquiries list, and we reply by email or
 * phone. Nothing here shows our own number.
 */
@Component({
  selector: 'app-enquiry-form',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sent()) {
      <div class="sent" role="status">
        <mat-icon aria-hidden="true">check_circle</mat-icon>
        <div>
          <p class="sent-title">Thanks, your message is with us.</p>
          <p>We usually reply within one working day, by email or a call.</p>
          <button mat-button type="button" (click)="another()">Send another message</button>
        </div>
      </div>
    } @else {
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="row">
          <mat-form-field appearance="outline">
            <mat-label>Your name</mat-label>
            <input matInput formControlName="name" autocomplete="name" [maxlength]="limits.name" />
            @if (form.controls.name.hasError('required')) {
              <mat-error>Enter your name</mat-error>
            } @else if (form.controls.name.hasError('personName')) {
              <mat-error>Enter a name with letters only</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Society name (optional)</mat-label>
            <input matInput formControlName="societyName" [maxlength]="limits.society" />
          </mat-form-field>
        </div>
        <div class="row">
          <mat-form-field appearance="outline">
            <mat-label>Email</mat-label>
            <input
              matInput
              formControlName="email"
              type="email"
              autocomplete="email"
              [maxlength]="limits.email"
            />
            @if (form.controls.email.hasError('email')) {
              <mat-error>Enter a valid email address</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Mobile number</mat-label>
            <input
              matInput
              formControlName="phone"
              type="tel"
              inputmode="tel"
              autocomplete="tel"
              maxlength="16"
            />
            @if (form.controls.phone.hasError('mobile')) {
              <mat-error>{{ mobileMessage }}</mat-error>
            }
          </mat-form-field>
        </div>
        @if (showReplyWay()) {
          <p class="form-hint error" role="alert">
            Give an email address or a mobile number so we can reply.
          </p>
        }
        <mat-form-field appearance="outline">
          <mat-label>City (optional)</mat-label>
          <input
            matInput
            formControlName="city"
            autocomplete="address-level2"
            [maxlength]="limits.city"
          />
          @if (form.controls.city.hasError('placeName')) {
            <mat-error>Enter a city name with letters only</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Your message</mat-label>
          <textarea
            matInput
            formControlName="message"
            rows="5"
            [maxlength]="limits.message"
            placeholder="How many flats, what you'd like to manage, or any question"
          ></textarea>
          <mat-hint align="end"
            >{{ form.controls.message.value.length }} / {{ limits.message }}</mat-hint
          >
          @if (
            form.controls.message.hasError('required') || form.controls.message.hasError('pattern')
          ) {
            <mat-error>Write your message</mat-error>
          } @else if (form.controls.message.hasError('minlength')) {
            <mat-error>Tell us a little more (at least 10 characters)</mat-error>
          }
        </mat-form-field>
        <!-- A trap for bots: hidden from people and screen readers, so it stays empty. -->
        <input
          class="trap"
          formControlName="website"
          tabindex="-1"
          autocomplete="off"
          aria-hidden="true"
        />

        @if (error()) {
          <p class="form-hint error" role="alert">{{ error() }}</p>
        }
        <button mat-flat-button type="submit" [disabled]="sending()">
          {{ sending() ? 'Sending…' : 'Send message' }}
        </button>
      </form>
    }
  `,
  styles: `
    form {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0 16px;
    }

    @media (max-width: 599.98px) {
      .row {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    button[type='submit'] {
      align-self: flex-start;
      margin-top: 8px;
    }

    .form-hint {
      margin: 0 0 12px;
      font: var(--mat-sys-body-small);
    }

    .error {
      color: var(--mat-sys-error);
    }

    .trap {
      position: absolute;
      left: -10000px;
      width: 1px;
      height: 1px;
      opacity: 0;
    }

    .sent {
      display: flex;
      gap: 12px;
      padding: 16px;
      border-radius: 12px;
      background: var(--mat-sys-surface-container);

      mat-icon {
        color: var(--app-success, #15803d);
      }

      p {
        margin: 0 0 4px;
      }

      button {
        margin-left: -12px;
      }
    }

    .sent-title {
      font: var(--mat-sys-title-small);
    }
  `,
})
export class EnquiryForm {
  private readonly api = inject(EnquiryApi);
  protected readonly limits = ENQUIRY_LIMITS;
  protected readonly mobileMessage = MOBILE_MESSAGE;

  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      name: ['', [Validators.required, Validators.maxLength(ENQUIRY_LIMITS.name), personName]],
      societyName: ['', Validators.maxLength(ENQUIRY_LIMITS.society)],
      email: ['', [Validators.email, Validators.maxLength(ENQUIRY_LIMITS.email)]],
      phone: ['', mobileValidator],
      city: ['', [Validators.maxLength(ENQUIRY_LIMITS.city), placeName]],
      message: [
        '',
        [
          Validators.required,
          Validators.pattern(/\S/),
          Validators.minLength(10),
          Validators.maxLength(ENQUIRY_LIMITS.message),
        ],
      ],
      website: [''],
    },
    { validators: replyWay },
  );
  protected readonly sending = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly tried = signal(false);

  protected showReplyWay(): boolean {
    return this.tried() && this.form.hasError('replyWay');
  }

  protected submit(): void {
    this.tried.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.sending()) return;
    const v = this.form.getRawValue();
    const blank = (s: string) => s.trim() || null;
    this.sending.set(true);
    this.error.set(null);
    this.api
      .send({
        name: v.name.trim(),
        email: blank(v.email),
        phone: v.phone.trim() ? normalizeMobile(v.phone) : null,
        societyName: blank(v.societyName),
        city: blank(v.city),
        message: v.message.trim(),
        website: v.website,
      })
      .subscribe({
        next: () => {
          this.sending.set(false);
          this.sent.set(true);
        },
        error: (err: HttpErrorResponse) => {
          this.sending.set(false);
          this.error.set(errorMessage(err));
        },
      });
  }

  protected another(): void {
    this.form.reset();
    this.tried.set(false);
    this.sent.set(false);
  }
}
