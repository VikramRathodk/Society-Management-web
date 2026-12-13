import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, numberAttribute, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { Router, RouterLink } from '@angular/router';
import { Observable, catchError, filter, forkJoin, map, of, switchMap } from 'rxjs';

import { InvitationApi } from '../../core/api/invitation.api';
import { StructureApi } from '../../core/api/structure.api';
import { Notifier } from '../../core/notifier';

import { OnboardingApi } from '../../core/api/onboarding.api';
import { PaymentApi } from '../../core/api/payment.api';
import { SocietyApi } from '../../core/api/society.api';
import { SubscriptionApi } from '../../core/api/subscription.api';
import { UserApi } from '../../core/api/user.api';
import {
  Flat,
  Invitation,
  OnboardingChecklist,
  PaymentAccount,
  PlatformInvoiceSummary,
  Society,
  SocietySubscription,
  User,
  Wing,
} from '../../core/models';
import { inlineErrors } from '../../core/auth/error.interceptor';
import { SocietyContextStore } from '../../core/society-context/society-context.store';
import { missingProfileText } from '../onboarding/onboarding-ui';
import { ACCOUNT_STATUS, rupees } from '../payments/payments-ui';
import { INVITATION_STATUS, invitedAs } from '../invitations/invitation-ui';
import { inviteDialog } from '../invitations/invite-dialog';
import {
  INVOICE_STATUS,
  SUBSCRIPTION_STATUS,
  amountDialog,
  choosePlanDialog,
  cycleLabel,
  isFreePlan,
} from '../subscription/subscription-ui';
import { ResetPasswordDialog, ResetPasswordDialogData } from '../users/reset-password-dialog';
import { confirmDialog } from '../../shared/confirm-dialog';
import { nameDialog } from '../../shared/name-dialog';
import {
  Avatar,
  EmptyState,
  PageHeader,
  Section,
  Skeleton,
  StatCard,
  StatusPill,
} from '../../shared/ui';

/** Roles that run a society, in the order they're listed. */
const LEADER_ROLES = ['SECRETARY', 'CHAIRMAN', 'ADMIN', 'TREASURER', 'COMMITTEE'];

export interface Leader {
  id: number;
  name: string;
  phone: string;
  email: string | null;
  roles: string[];
  isActive: boolean;
  rank: number;
}

/** The people who run the society (secretary, chairman, committee…), most senior first. */
export function leadersOf(users: User[], societyId: number): Leader[] {
  return users
    .map((u) => {
      const here = u.roles.filter(
        (r) => r.societyId === societyId && LEADER_ROLES.includes(r.role),
      );
      const rank = Math.min(...here.map((r) => LEADER_ROLES.indexOf(r.role)));
      return {
        id: u.id,
        name: u.name,
        phone: u.phone,
        email: u.email,
        roles: here.map((r) => r.roleName),
        isActive: u.isActive,
        rank,
      };
    })
    .filter((l) => l.roles.length > 0)
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
}

/** Members with any role in this society. */
export function memberCount(users: User[], societyId: number): number {
  return users.filter((u) => u.roles.some((r) => r.societyId === societyId)).length;
}

export interface Member {
  id: number;
  name: string;
  phone: string;
  isActive: boolean;
  /** "Secretary", "Owner · A-101" */
  roles: string[];
}

/** Everyone with a role in the society, by name, with their flat where the role has one. */
export function membersOf(
  users: User[],
  societyId: number,
  flatLabels: Map<number, string>,
): Member[] {
  return users
    .map((u) => ({
      id: u.id,
      name: u.name,
      phone: u.phone,
      isActive: u.isActive,
      roles: u.roles
        .filter((r) => r.societyId === societyId)
        .map((r) => {
          const flat = r.flatId != null ? flatLabels.get(r.flatId) : null;
          return flat ? `${r.roleName} · ${flat}` : r.roleName;
        }),
    }))
    .filter((m) => m.roles.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Matches a member by name, phone or role/flat ("a-101"). */
export function matchesMember(m: Member, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    m.name.toLowerCase().includes(q) ||
    m.phone.includes(q) ||
    m.roles.some((r) => r.toLowerCase().includes(q))
  );
}

export interface WingFlats {
  wing: Wing;
  flats: Flat[];
}

/** Flat id → "A-101", as the rest of the app labels flats. */
export function flatLabels(wings: WingFlats[]): Map<number, string> {
  const labels = new Map<number, string>();
  for (const w of wings)
    for (const flat of w.flats) labels.set(flat.id, `${w.wing.name}-${flat.flatNumber}`);
  return labels;
}

/** Invitations still waiting on someone: the link sent but not used, or a resident's awaiting approval. */
const OPEN_INVITATIONS = new Set(['PENDING', 'AWAITING_APPROVAL']);

interface Extras {
  checklist: OnboardingChecklist | null;
  subscription: SocietySubscription | null;
  invoices: PlatformInvoiceSummary[];
  users: User[];
  account: PaymentAccount | null;
  invitations: Invitation[];
  wings: WingFlats[];
}

const FLATS_SHOWN = 60;
const MEMBERS_SHOWN = 50;

/**
 * One page per society for the platform team: who runs it, its plan and invoices, setup progress and online
 * payments, which otherwise sit on four pages, some only after switching into the society. Each part loads on
 * its own, so one failing (say, no subscription yet) still leaves the rest.
 */
@Component({
  selector: 'app-society-overview',
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    Avatar,
    EmptyState,
    PageHeader,
    Section,
    Skeleton,
    StatCard,
    StatusPill,
  ],
  template: `
    @if (notFound()) {
      <app-empty-state
        icon="search_off"
        message="This society doesn't exist."
        hint="It may have been deleted."
      >
        <a mat-stroked-button routerLink="/societies">All societies</a>
      </app-empty-state>
    } @else if (loadError()) {
      <app-empty-state icon="cloud_off" message="Couldn't load the society.">
        <button mat-stroked-button (click)="load(id())">Try again</button>
      </app-empty-state>
    } @else if (society(); as s) {
      <app-page-header
        [title]="s.name"
        [subtitle]="place(s)"
        back="/societies"
        backLabel="All societies"
      >
        <span headerMeta>
          @if (s.status === 'SETUP') {
            <app-status-pill tone="warning" icon="construction">Setting up</app-status-pill>
          } @else {
            <app-status-pill tone="success">Live</app-status-pill>
          }
        </span>
        <a
          mat-stroked-button
          [routerLink]="['/societies', s.id, s.status === 'SETUP' ? 'setup' : 'settings']"
        >
          <mat-icon>{{ s.status === 'SETUP' ? 'checklist' : 'settings' }}</mat-icon>
          {{ s.status === 'SETUP' ? 'Setup' : 'Settings' }}
        </a>
        <button mat-flat-button (click)="openAsSociety(s.id)">
          <mat-icon>login</mat-icon>
          Open this society
        </button>
      </app-page-header>

      <div class="stats">
        <app-stat-card
          icon="door_front"
          label="Flats"
          [value]="num(extras()?.checklist?.structure?.flats)"
        />
        <app-stat-card icon="group" label="Members" [value]="extras() ? num(members()) : null" />
        <app-stat-card
          icon="sell"
          label="Plan"
          [value]="extras() ? (sub()?.plan?.name ?? 'None') : null"
          link="/billing"
        />
        <app-stat-card
          icon="schedule"
          label="Balance due"
          [value]="extras() ? money(balance()) : null"
          link="/billing"
          [tone]="balance() > 0 ? 'warning' : 'neutral'"
        />
      </div>

      <div class="grid">
        <app-section
          title="Who runs it"
          [subtitle]="leaders().length ? 'Call them first for anything about this society' : null"
        >
          @if (!extras()) {
            <app-skeleton variant="rows" [count]="3" />
          } @else if (leaders().length === 0) {
            <app-empty-state
              icon="person_off"
              message="No secretary or committee yet."
              [hint]="s.contactPhone ? 'The society contact is ' + s.contactPhone + '.' : null"
            />
          } @else {
            <ul class="rows">
              @for (l of leaders(); track l.id) {
                <li>
                  <app-avatar [name]="l.name" [size]="36" />
                  <span class="row-text">
                    <span class="row-title">{{ l.name }}</span>
                    <span class="row-sub"
                      >{{ l.roles.join(', ') }}{{ l.isActive ? '' : ' · inactive' }}</span
                    >
                  </span>
                  <a
                    mat-stroked-button
                    class="call"
                    [href]="'tel:' + l.phone"
                    [attr.aria-label]="'Call ' + l.name"
                  >
                    <mat-icon>call</mat-icon>
                    {{ l.phone }}
                  </a>
                  <button
                    mat-icon-button
                    [matMenuTriggerFor]="personMenu"
                    [attr.aria-label]="'More for ' + l.name"
                  >
                    <mat-icon>more_vert</mat-icon>
                  </button>
                  <mat-menu #personMenu="matMenu" xPosition="before">
                    <a mat-menu-item [routerLink]="['/users', l.id]">
                      <mat-icon>person</mat-icon>
                      Open profile
                    </a>
                    <button mat-menu-item (click)="resetPassword(l.id, l.name)">
                      <mat-icon>lock_reset</mat-icon>
                      Set a new password
                    </button>
                  </mat-menu>
                </li>
              }
            </ul>
          }
        </app-section>

        <app-section title="Details">
          <button sectionActions mat-button (click)="editNotes(s)">
            <mat-icon>edit_note</mat-icon>
            {{ s.notes ? 'Edit notes' : 'Add notes' }}
          </button>
          <dl class="facts padded">
            <dt>Address</dt>
            <dd>{{ fullAddress(s) || '—' }}</dd>
            <dt>Contact</dt>
            <dd>
              @if (s.contactPhone) {
                <a [href]="'tel:' + s.contactPhone">{{ s.contactPhone }}</a>
              }
              @if (s.contactPhone && s.contactEmail) {
                ·
              }
              @if (s.contactEmail) {
                <a [href]="'mailto:' + s.contactEmail">{{ s.contactEmail }}</a>
              }
              @if (!s.contactPhone && !s.contactEmail) {
                —
              }
            </dd>
            <dt>Registration no.</dt>
            <dd>{{ s.registrationNumber || '—' }}</dd>
            <dt>Joined</dt>
            <dd>
              {{ s.createdAt ? (s.createdAt | date: 'd MMM y') : '—' }}
              · {{ s.source === 'SELF_SIGNUP' ? 'signed up themselves' : 'added by the platform' }}
            </dd>
            <dt>Went live</dt>
            <dd>
              {{
                s.wentLiveAt
                  ? (s.wentLiveAt | date: 'd MMM y')
                  : s.status === 'LIVE'
                    ? '—'
                    : 'Not yet'
              }}
            </dd>
            <dt>Notes</dt>
            <dd class="notes">{{ s.notes || 'None yet. Only the platform team sees these.' }}</dd>
          </dl>
        </app-section>

        <app-section title="Subscription">
          @if (sub(); as current) {
            <ng-container ngProjectAs="[sectionActions]">
              <button mat-button [matMenuTriggerFor]="subMenu" [disabled]="busy()">
                Manage
                <mat-icon iconPositionEnd>expand_more</mat-icon>
              </button>
              <mat-menu #subMenu="matMenu" xPosition="before">
                @if (current.status !== 'CANCELLED') {
                  <button mat-menu-item (click)="changePlan(current)">
                    <mat-icon>swap_horiz</mat-icon>
                    Change plan
                  </button>
                  <button mat-menu-item (click)="discount(current)">
                    <mat-icon>percent</mat-icon>
                    {{ current.discountPercent > 0 ? 'Change discount' : 'Give a discount' }}
                  </button>
                  <button mat-menu-item (click)="issueDue(current)">
                    <mat-icon>receipt_long</mat-icon>
                    Issue the next invoice
                  </button>
                  <button mat-menu-item class="danger" (click)="cancel(current)">
                    <mat-icon>block</mat-icon>
                    Cancel subscription
                  </button>
                }
                <a mat-menu-item routerLink="/billing">
                  <mat-icon>payments</mat-icon>
                  All billing
                </a>
              </mat-menu>
            </ng-container>
          } @else if (extras() && s.status === 'LIVE') {
            <button sectionActions mat-button (click)="startSubscription(s)" [disabled]="busy()">
              <mat-icon>play_arrow</mat-icon>
              Start subscription
            </button>
          }
          @if (!extras()) {
            <app-skeleton variant="rows" [count]="2" />
          } @else if (sub(); as sub) {
            <div class="padded">
              <div class="sub-head">
                <span class="sub-plan">{{ sub.plan.name }}</span>
                <app-status-pill [tone]="subStatus[sub.status].tone">{{
                  subStatus[sub.status].label
                }}</app-status-pill>
              </div>
              <dl class="facts">
                <dt>Charge</dt>
                <dd>
                  @if (isFree(sub)) {
                    Free
                  } @else {
                    <!-- The charge is for the next period, so it follows a scheduled change. -->
                    {{ money(sub.chargePerPeriod) }}
                    {{ cycle(sub.pendingCycle ?? sub.cycle).toLowerCase() }}
                  }
                  @if (sub.discountPercent > 0) {
                    · {{ sub.discountPercent }}% off for {{ sub.discountPeriodsLeft }} more
                  }
                </dd>
                <dt>Flats billed</dt>
                <dd>{{ sub.flats }}</dd>
                <dt>Next invoice</dt>
                <dd>
                  {{ sub.status === 'CANCELLED' ? '—' : (sub.nextInvoiceOn | date: 'd MMM y') }}
                </dd>
                @if (sub.pendingPlan || sub.pendingCycle) {
                  <dt>Changing to</dt>
                  <dd>
                    {{ (sub.pendingPlan ?? sub.plan).name }},
                    {{ cycle(sub.pendingCycle ?? sub.cycle).toLowerCase() }}, from
                    {{ sub.nextInvoiceOn | date: 'd MMM y' }}
                  </dd>
                }
              </dl>
            </div>
            @if (invoices().length) {
              <ul class="rows invoices">
                @for (i of invoices(); track i.id) {
                  <li>
                    <span class="row-text">
                      <a class="row-title link" [routerLink]="['/subscription/invoices', i.id]">{{
                        i.number
                      }}</a>
                      <span class="row-sub"
                        >{{ i.periodStart | date: 'd MMM' }} – {{ i.periodEnd | date: 'd MMM y' }} ·
                        {{ money(i.total) }}</span
                      >
                    </span>
                    @if (i.overdue) {
                      <app-status-pill tone="danger"
                        >Overdue · {{ money(i.balance) }}</app-status-pill
                      >
                    } @else {
                      <app-status-pill [tone]="invoiceStatus[i.status].tone">{{
                        invoiceStatus[i.status].label
                      }}</app-status-pill>
                    }
                  </li>
                }
              </ul>
            }
          } @else {
            <app-empty-state
              icon="sell"
              message="No subscription yet."
              [hint]="
                s.status === 'SETUP'
                  ? 'It starts when the society goes live.'
                  : 'Start one with the button above.'
              "
            />
          }
        </app-section>

        <app-section
          title="Setup"
          [subtitle]="
            checklist()
              ? checklist()!.stepsDone + ' of ' + checklist()!.stepsTotal + ' steps done'
              : null
          "
        >
          @if (!extras()) {
            <app-skeleton variant="rows" [count]="3" />
          } @else if (checklist(); as c) {
            <ul class="steps">
              <li [class.done]="c.profile.done">
                <mat-icon aria-hidden="true">{{
                  c.profile.done ? 'check_circle' : 'radio_button_unchecked'
                }}</mat-icon>
                <span
                  >Profile{{
                    c.profile.missing.length ? ' · missing ' + missingText(c.profile.missing) : ''
                  }}</span
                >
              </li>
              <li [class.done]="c.structure.done">
                <mat-icon aria-hidden="true">{{
                  c.structure.done ? 'check_circle' : 'radio_button_unchecked'
                }}</mat-icon>
                <span
                  >Wings and flats · {{ c.structure.wings }} wings,
                  {{ c.structure.flats }} flats</span
                >
              </li>
              <li [class.done]="c.residents.done">
                <mat-icon aria-hidden="true">{{
                  c.residents.done ? 'check_circle' : 'radio_button_unchecked'
                }}</mat-icon>
                <span
                  >Residents · {{ c.residents.members }} joined,
                  {{ c.residents.openInvitations }} invited</span
                >
              </li>
              <li [class.done]="c.committee.done">
                <mat-icon aria-hidden="true">{{
                  c.committee.done ? 'check_circle' : 'radio_button_unchecked'
                }}</mat-icon>
                <span
                  >Committee · {{ c.committee.members }} joined,
                  {{ c.committee.openInvitations }} invited</span
                >
              </li>
              <li [class.done]="c.settings.done">
                <mat-icon aria-hidden="true">{{
                  c.settings.done ? 'check_circle' : 'radio_button_unchecked'
                }}</mat-icon>
                <span>Settings reviewed</span>
              </li>
            </ul>
          } @else {
            <app-empty-state icon="checklist" message="Setup progress isn't available." />
          }
        </app-section>

        <app-section title="Online payments">
          <a sectionActions mat-button routerLink="/platform-payments">Society payouts</a>
          @if (!extras()) {
            <app-skeleton variant="rows" [count]="1" />
          } @else if (account()?.status; as status) {
            <div class="padded">
              <div class="sub-head">
                <span class="sub-plan">Razorpay account</span>
                <app-status-pill [tone]="accountStatus[status].tone">{{
                  accountStatus[status].label
                }}</app-status-pill>
              </div>
              <p class="muted">{{ account()!.reason || accountStatus[status].help }}</p>
            </div>
          } @else {
            <app-empty-state
              icon="credit_card_off"
              message="Not set up."
              hint="Residents can't pay maintenance online until the secretary links a bank account."
            />
          }
        </app-section>
      </div>

      @if (openInvitations().length) {
        <app-section
          class="wide"
          title="Waiting invitations"
          [subtitle]="openInvitations().length + ' sent but not used yet'"
        >
          <ul class="rows">
            @for (i of openInvitations(); track i.id) {
              <li>
                <span class="row-text">
                  <span class="row-title">{{ i.name }}</span>
                  <span class="row-sub"
                    >{{ asRole(i) }} · {{ i.phone }} · sent {{ i.createdAt | date: 'd MMM' }}</span
                  >
                </span>
                <app-status-pill [tone]="invitationStatus[i.status].tone">{{
                  invitationStatus[i.status].label
                }}</app-status-pill>
                <button mat-stroked-button (click)="resendInvitation(i)" [disabled]="busy()">
                  <mat-icon>send</mat-icon>
                  New link
                </button>
              </li>
            }
          </ul>
        </app-section>
      }

      <app-section
        class="wide"
        title="Members"
        [subtitle]="
          extras()
            ? memberList().length + (memberList().length === 1 ? ' person' : ' people')
            : null
        "
      >
        @if (!extras()) {
          <app-skeleton variant="rows" [count]="4" />
        } @else if (memberList().length === 0) {
          <app-empty-state icon="group_off" message="No members yet." />
        } @else {
          @if (memberList().length > 8) {
            <mat-form-field appearance="outline" class="search" subscriptSizing="dynamic">
              <mat-icon matPrefix>search</mat-icon>
              <mat-label>Search name, phone or flat</mat-label>
              <input matInput [value]="memberQuery()" (input)="onMemberSearch($event)" />
            </mat-form-field>
          }
          @if (shownMembers().length === 0) {
            <app-empty-state icon="search_off" message="No member matches." />
          } @else {
            <ul class="rows">
              @for (m of shownMembers(); track m.id) {
                <li>
                  <app-avatar [name]="m.name" [size]="32" />
                  <span class="row-text">
                    <a class="row-title link" [routerLink]="['/users', m.id]">{{ m.name }}</a>
                    <span class="row-sub">{{ m.roles.join(', ') }}</span>
                  </span>
                  @if (!m.isActive) {
                    <app-status-pill tone="neutral">Inactive</app-status-pill>
                  }
                  <a class="phone" [href]="'tel:' + m.phone">{{ m.phone }}</a>
                </li>
              }
            </ul>
            @if (matchingMembers().length > shownMembers().length) {
              <p class="more">
                Showing {{ shownMembers().length }} of {{ matchingMembers().length }}. Search to
                find someone.
              </p>
            }
          }
        }
      </app-section>

      <app-section class="wide" title="Flats" [subtitle]="extras() ? flatsSummary() : null">
        @if (!extras()) {
          <app-skeleton variant="rows" [count]="2" />
        } @else if (wings().length === 0) {
          <app-empty-state
            icon="apartment"
            message="No wings or flats yet."
            [hint]="s.status === 'SETUP' ? 'The secretary adds them during setup.' : null"
          />
        } @else {
          <ul class="rows">
            @for (w of wings(); track w.wing.id) {
              <li class="wing">
                <span class="row-text">
                  <span class="row-title">{{ w.wing.name }}</span>
                  <span class="row-sub"
                    >{{ w.flats.length }} {{ w.flats.length === 1 ? 'flat' : 'flats' }}</span
                  >
                </span>
                <span class="flat-list">
                  @for (flat of w.flats.slice(0, flatsShown); track flat.id) {
                    <span class="flat">{{ flat.flatNumber }}</span>
                  }
                  @if (w.flats.length > flatsShown) {
                    <span class="flat more-flats">+{{ w.flats.length - flatsShown }}</span>
                  }
                </span>
              </li>
            }
          </ul>
        }
      </app-section>
    } @else {
      <app-skeleton variant="rows" [count]="4" />
    }
  `,
  styles: `
    .wide {
      display: block;
      margin-top: 16px;
    }
    .link {
      color: inherit;
      text-decoration: none;
    }
    .link:hover,
    .link:focus-visible {
      color: var(--app-highlight);
      text-decoration: underline;
    }
    .notes {
      white-space: pre-line;
    }
    .danger {
      color: var(--mat-sys-error);
    }
    .danger mat-icon {
      color: inherit;
    }
    .search {
      display: block;
      max-width: 360px;
      margin: 12px 20px 4px;
    }
    .phone {
      flex: none;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-medium);
      font-variant-numeric: tabular-nums;
      text-decoration: none;
    }
    .more {
      margin: 0;
      padding: 10px 20px 14px;
      border-top: 1px solid var(--app-card-border);
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
    .rows li.wing {
      align-items: flex-start;
    }
    .wing .row-text {
      flex: 0 0 120px;
    }
    .flat-list {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }
    .flat {
      padding: 2px 8px;
      border: 1px solid var(--app-card-border);
      border-radius: 6px;
      font: var(--mat-sys-label-medium);
      font-variant-numeric: tabular-nums;
    }
    .more-flats {
      color: var(--mat-sys-on-surface-variant);
    }
    @media (max-width: 599.98px) {
      .phone {
        display: none;
      }
      .rows li.wing {
        flex-direction: column;
      }
      .wing .row-text {
        flex: none;
      }
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    @media (max-width: 799.98px) {
      .stats {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
      gap: 16px;
      align-items: start;
    }
    .rows {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .rows li {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 56px;
      padding: 10px 16px 10px 20px;
    }
    .rows li + li,
    .invoices {
      border-top: 1px solid var(--app-card-border);
    }
    .row-text {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
    }
    .row-title {
      overflow: hidden;
      font: var(--mat-sys-label-large);
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .row-sub,
    .muted {
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
    .muted {
      margin: 8px 0 0;
    }
    .call {
      flex: none;
    }
    .facts {
      display: grid;
      grid-template-columns: minmax(110px, auto) 1fr;
      gap: 10px 16px;
      margin: 0;
      font: var(--mat-sys-body-medium);
    }
    .facts dt {
      color: var(--mat-sys-on-surface-variant);
    }
    .facts dd {
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .facts a {
      color: var(--app-highlight);
    }
    .padded {
      padding: 16px 20px 18px;
    }
    .sub-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }
    .sub-plan {
      font: var(--mat-sys-title-small);
      font-weight: 600;
    }
    .padded .sub-head:last-child {
      margin-bottom: 0;
    }
    .steps {
      display: grid;
      gap: 10px;
      margin: 0;
      padding: 16px 20px 18px;
      list-style: none;
    }
    .steps li {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-medium);
    }
    .steps li.done {
      color: var(--mat-sys-on-surface);
    }
    .steps mat-icon {
      flex: none;
      width: 20px;
      height: 20px;
      font-size: 20px;
      color: var(--mat-sys-outline);
    }
    .steps li.done mat-icon {
      color: var(--app-success);
    }
  `,
})
export class SocietyOverview {
  private readonly societyApi = inject(SocietyApi);
  private readonly onboardingApi = inject(OnboardingApi);
  private readonly subscriptionApi = inject(SubscriptionApi);
  private readonly userApi = inject(UserApi);
  private readonly paymentApi = inject(PaymentApi);
  private readonly structureApi = inject(StructureApi);
  private readonly invitationApi = inject(InvitationApi);
  private readonly ctx = inject(SocietyContextStore);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly notifier = inject(Notifier);

  readonly id = input.required({ transform: numberAttribute });

  protected readonly society = signal<Society | null>(null);
  protected readonly extras = signal<Extras | null>(null);
  protected readonly notFound = signal(false);
  protected readonly loadError = signal(false);
  /** An action is on its way (stops double clicks). */
  protected readonly busy = signal(false);
  protected readonly memberQuery = signal('');
  protected readonly flatsShown = FLATS_SHOWN;
  protected readonly invitationStatus = INVITATION_STATUS;
  protected readonly asRole = invitedAs;

  protected readonly subStatus = SUBSCRIPTION_STATUS;
  protected readonly invoiceStatus = INVOICE_STATUS;
  protected readonly accountStatus = ACCOUNT_STATUS;
  protected readonly cycle = cycleLabel;
  protected readonly missingText = missingProfileText;

  protected readonly checklist = computed(() => this.extras()?.checklist ?? null);
  protected readonly sub = computed(() => this.extras()?.subscription ?? null);
  protected readonly account = computed(() => this.extras()?.account ?? null);
  protected readonly invoices = computed(() =>
    [...(this.extras()?.invoices ?? [])]
      .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn))
      .slice(0, 5),
  );
  protected readonly balance = computed(() =>
    (this.extras()?.invoices ?? []).reduce((sum, i) => sum + i.balance, 0),
  );
  protected readonly leaders = computed(() => leadersOf(this.extras()?.users ?? [], this.id()));
  protected readonly members = computed(() => memberCount(this.extras()?.users ?? [], this.id()));
  protected readonly wings = computed(() => this.extras()?.wings ?? []);
  protected readonly memberList = computed(() =>
    membersOf(this.extras()?.users ?? [], this.id(), flatLabels(this.wings())),
  );
  protected readonly matchingMembers = computed(() =>
    this.memberList().filter((m) => matchesMember(m, this.memberQuery())),
  );
  protected readonly shownMembers = computed(() => this.matchingMembers().slice(0, MEMBERS_SHOWN));
  protected readonly openInvitations = computed(() =>
    (this.extras()?.invitations ?? []).filter((i) => OPEN_INVITATIONS.has(i.status)),
  );
  protected readonly flatsSummary = computed(() => {
    const flats = this.wings().reduce((n, w) => n + w.flats.length, 0);
    const wings = this.wings().length;
    return `${wings} ${wings === 1 ? 'wing' : 'wings'}, ${flats} ${flats === 1 ? 'flat' : 'flats'}`;
  });

  constructor() {
    effect(() => this.load(this.id()));
  }

  load(id: number): void {
    this.society.set(null);
    this.extras.set(null);
    this.notFound.set(false);
    this.loadError.set(false);
    this.memberQuery.set('');
    this.societyApi.get(id).subscribe({
      next: (s) => this.society.set(s),
      error: (e) => (e?.status === 404 ? this.notFound : this.loadError).set(true),
    });
    this.loadExtras(id);
  }

  /** Everything but the society itself; also after an action, keeping the page as it is meanwhile. */
  private loadExtras(id: number): void {
    // Missing parts are normal (no subscription before go-live, no payment account): load them quietly.
    const soft = <T>(source: Observable<T>, fallback: T) =>
      source.pipe(catchError(() => of(fallback)));
    const quiet = inlineErrors();
    forkJoin({
      checklist: soft<OnboardingChecklist | null>(this.onboardingApi.checklist(id, quiet), null),
      subscription: soft<SocietySubscription | null>(this.subscriptionApi.get(id, quiet), null),
      invoices: soft(this.subscriptionApi.invoicesOf(id, quiet), [] as PlatformInvoiceSummary[]),
      users: soft(this.userApi.list(id, quiet), [] as User[]),
      account: soft<PaymentAccount | null>(this.paymentApi.account(id, quiet), null),
      invitations: soft(this.invitationApi.list(id, { size: 200 }, quiet), [] as Invitation[]),
      wings: soft(
        this.structureApi
          .wings(id, quiet)
          .pipe(
            switchMap((wings) =>
              wings.length
                ? forkJoin(
                    wings.map((wing) =>
                      this.structureApi
                        .flats(wing.id, quiet)
                        .pipe(map((flats) => ({ wing, flats }))),
                    ),
                  )
                : of([] as WingFlats[]),
            ),
          ),
        [] as WingFlats[],
      ),
    })
      .pipe(map((x) => x as Extras))
      .subscribe((x) => this.extras.set(x));
  }

  protected onMemberSearch(event: Event): void {
    this.memberQuery.set((event.target as HTMLInputElement).value);
  }

  // ---- Actions ----

  private refresh(): void {
    this.loadExtras(this.id());
  }

  protected startSubscription(s: Society): void {
    this.busy.set(true);
    this.subscriptionApi.plans().subscribe({
      next: (plans) => {
        this.busy.set(false);
        choosePlanDialog(this.dialog, {
          title: `Start ${s.name}'s subscription`,
          intro: 'A paid plan is invoiced today for its first period.',
          confirmText: 'Start subscription',
          plans: plans.filter((p) => p.active),
          planId: null,
          cycle: 'MONTHLY',
          save: (planId, cycle) => this.subscriptionApi.startSubscription(s.id, planId, cycle),
        }).subscribe(() => {
          this.notifier.show('Subscription started', 'Close');
          this.refresh();
        });
      },
      error: () => this.busy.set(false),
    });
  }

  protected changePlan(sub: SocietySubscription): void {
    this.busy.set(true);
    this.subscriptionApi.plans().subscribe({
      next: (plans) => {
        this.busy.set(false);
        choosePlanDialog(this.dialog, {
          title: `Plan for ${sub.societyName}`,
          intro: isFreePlan(sub.plan)
            ? 'Leaving the free plan applies at once; the first period is invoiced today.'
            : 'Applies from the next billing period; the next invoice uses it.',
          confirmText: 'Change plan',
          plans: plans.filter((p) => p.active),
          planId: sub.pendingPlan?.id ?? sub.plan.id,
          cycle: sub.pendingCycle ?? sub.cycle,
          save: (planId, cycle) => this.subscriptionApi.changePlan(sub.societyId, planId, cycle),
        }).subscribe(() => {
          this.notifier.show('Plan changed', 'Close');
          this.refresh();
        });
      },
      error: () => this.busy.set(false),
    });
  }

  protected discount(sub: SocietySubscription): void {
    amountDialog(this.dialog, {
      title: `Discount for ${sub.societyName}`,
      intro: 'A percentage off the next invoices. 0% or 0 periods removes it.',
      amountLabel: 'Percent off',
      amount: sub.discountPercent || null,
      max: 100,
      whole: true,
      countLabel: 'For how many periods',
      count: sub.discountPeriodsLeft || 3,
      textLabel: 'Note (optional)',
      confirmText: 'Save discount',
      save: (percent, note, periods) =>
        this.subscriptionApi.setDiscount(sub.societyId, Math.round(percent), periods, note),
    }).subscribe(() => {
      this.notifier.show('Discount saved', 'Close');
      this.refresh();
    });
  }

  protected issueDue(sub: SocietySubscription): void {
    this.busy.set(true);
    this.subscriptionApi.issueDue(sub.societyId).subscribe({
      next: (invoice) => {
        this.busy.set(false);
        const next = new Date(sub.nextInvoiceOn).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
        });
        this.notifier.show(
          invoice
            ? `Issued ${invoice.summary.number}`
            : `Nothing is due yet. The next invoice is on ${next}.`,
          'Close',
        );
        if (invoice) this.refresh();
      },
      error: () => this.busy.set(false),
    });
  }

  protected cancel(sub: SocietySubscription): void {
    nameDialog(this.dialog, {
      title: `Cancel ${sub.societyName}'s subscription`,
      label: 'Why is the society leaving?',
      confirmText: 'Cancel subscription',
      save: (note) => this.subscriptionApi.cancel(sub.societyId, note),
    }).subscribe(() => {
      this.notifier.show('Subscription cancelled', 'Close');
      this.refresh();
    });
  }

  protected editNotes(s: Society): void {
    nameDialog(this.dialog, {
      title: `Notes on ${s.name}`,
      label: 'Notes (only the platform team sees these)',
      value: s.notes ?? '',
      multiline: true,
      optional: true,
      confirmText: 'Save notes',
      save: (notes) => this.societyApi.update(s.id, { notes }),
    }).subscribe((updated) => {
      this.society.set(updated);
      this.notifier.show('Notes saved', 'Close');
    });
  }

  protected resetPassword(userId: number, userName: string): void {
    this.dialog
      .open<ResetPasswordDialog, ResetPasswordDialogData, boolean>(ResetPasswordDialog, {
        width: '420px',
        data: { userId, userName },
      })
      .afterClosed()
      .pipe(filter(Boolean))
      .subscribe(() => this.notifier.show(`Password set for ${userName}`, 'Close'));
  }

  /** A new link (the old one stops working), shown with its QR code and WhatsApp message to pass on. */
  protected resendInvitation(invitation: Invitation): void {
    confirmDialog(this.dialog, {
      title: `New link for ${invitation.name}?`,
      message:
        'This makes a new invitation link and starts its expiry again. The link sent before stops working.',
      confirmText: 'New link',
    })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.busy.set(true);
          return this.invitationApi.resend(invitation.id);
        }),
      )
      .subscribe({
        next: (issued) => {
          this.busy.set(false);
          inviteDialog(this.dialog, { societyId: issued.invitation.societyId, issued }).subscribe();
          this.refresh();
        },
        error: () => this.busy.set(false),
      });
  }

  /** Switches the app to this society and opens its dashboard, to see what its committee sees. */
  protected openAsSociety(id: number): void {
    this.ctx.select(id);
    void this.router.navigateByUrl('/dashboard');
  }

  protected place(s: Society): string {
    return [s.city, s.state].filter(Boolean).join(', ') || 'Society';
  }

  protected fullAddress(s: Society): string {
    return [s.address, s.city, s.state, s.pincode].filter(Boolean).join(', ');
  }

  /** Whether the charge shown (the next period's) is free. */
  protected isFree(sub: SocietySubscription): boolean {
    return isFreePlan(sub.pendingPlan ?? sub.plan);
  }

  protected num(n: number | null | undefined): string | null {
    return n == null ? null : String(n);
  }

  protected money(n: number): string {
    return rupees(n);
  }
}
