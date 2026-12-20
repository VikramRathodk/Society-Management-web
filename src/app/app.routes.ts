import { inject } from '@angular/core';
import { Routes } from '@angular/router';

import { authGuard, guestGuard } from './core/auth/auth.guard';
import { AuthStore } from './core/auth/auth.store';
import { permissionGuard, societyPermissionGuard } from './core/auth/permission.guard';
import { RouteSeo } from './core/title-strategy';
import { unsavedChangesGuard } from './core/unsaved-changes.guard';
import { meetingsGuard } from './features/governance/governance-ui';
import { invitationsGuard } from './features/invitations/invitation-ui';
import { staffGuard } from './features/staff/staff-access';
import { myParkingGuard } from './features/parking/parking-access';
import { onlinePaymentsGuard, paymentSetupGuard } from './features/payments/payments-access';
import { planModuleGuard } from './core/subscription/subscription-access.store';

// `title` is shown in the browser tab as "<title> · Sahvasa" (see AppTitleStrategy). Public pages that may
// appear in search carry `data.seo`; every other page is marked noindex.
export const routes: Routes = [
  {
    path: 'login',
    title: 'Sign in',
    canMatch: [guestGuard],
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  // Public home for signed-out visitors. Signed-in users don't match it and fall through to the
  // shell below, which sends them to the dashboard.
  {
    path: '',
    pathMatch: 'full',
    title: 'Society management platform',
    // The same title and description as index.html, so search results match what crawlers read first.
    data: {
      seo: {
        title: 'Sahvasa – Housing Society Management Software in India | Free Plan',
      } satisfies RouteSeo,
    },
    canMatch: [() => !inject(AuthStore).isAuthenticated()],
    loadComponent: () => import('./features/landing/landing').then((m) => m.Landing),
  },
  // Public: where invitation links and QR codes land, signed in or not.
  {
    path: 'invite/:token',
    title: 'Invitation',
    loadComponent: () =>
      import('./features/invitations/accept-invitation').then((m) => m.AcceptInvitation),
  },
  // Public: "Forgot password?" and where its emailed link lands.
  {
    path: 'forgot-password',
    title: 'Forgot password',
    loadComponent: () => import('./features/auth/forgot-password').then((m) => m.ForgotPassword),
  },
  {
    path: 'reset-password/:token',
    title: 'Choose a new password',
    loadComponent: () => import('./features/auth/reset-password').then((m) => m.ResetPassword),
  },
  // Public: where the "Confirm your email" link lands, signed in or not.
  {
    path: 'confirm-email/:token',
    title: 'Confirm your email',
    loadComponent: () => import('./features/auth/confirm-email').then((m) => m.ConfirmEmail),
  },
  // Public: a society registers itself (signed in or not), and checks on its registration.
  {
    path: 'register-society',
    title: 'Register your society',
    data: {
      seo: {
        title: 'Register your housing society free · Sahvasa',
        description:
          'Register your housing society on Sahvasa in a few minutes: set up wings and flats, invite residents by link or QR code, and start free.',
      } satisfies RouteSeo,
    },
    loadComponent: () =>
      import('./features/onboarding/register-society').then((m) => m.RegisterSociety),
  },
  // Public: the policy pages (privacy, terms, refunds, delivery) plus contact and about, linked from the
  // landing page footer; Razorpay checks for them.
  {
    path: 'privacy',
    title: 'Privacy policy',
    data: {
      seo: {
        description:
          'How Sahvasa collects, uses and protects the data of housing societies and their residents.',
      } satisfies RouteSeo,
    },
    loadComponent: () => import('./features/legal/legal-page').then((m) => m.PrivacyPage),
  },
  {
    path: 'terms',
    title: 'Terms of service',
    data: {
      seo: {
        description: 'The terms for using Sahvasa, the housing society management platform.',
      } satisfies RouteSeo,
    },
    loadComponent: () => import('./features/legal/legal-page').then((m) => m.TermsPage),
  },
  {
    path: 'refund-policy',
    title: 'Refund and cancellation policy',
    data: {
      seo: {
        description: 'How refunds and cancellation of Sahvasa plans work.',
      } satisfies RouteSeo,
    },
    loadComponent: () => import('./features/legal/legal-page').then((m) => m.RefundPage),
  },
  {
    path: 'shipping-policy',
    title: 'Delivery policy',
    data: {
      seo: { description: 'How Sahvasa, an online service, is delivered.' } satisfies RouteSeo,
    },
    loadComponent: () => import('./features/legal/legal-page').then((m) => m.ShippingPage),
  },
  {
    path: 'contact',
    title: 'Contact us',
    data: { seo: { description: 'How to reach the team behind Sahvasa.' } satisfies RouteSeo },
    loadComponent: () => import('./features/legal/legal-page').then((m) => m.ContactPage),
  },
  {
    path: 'about',
    title: 'About Sahvasa',
    data: { seo: { description: 'What Sahvasa is and who builds it.' } satisfies RouteSeo },
    loadComponent: () => import('./features/legal/legal-page').then((m) => m.AboutPage),
  },
  {
    path: '',
    canMatch: [authGuard],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Dashboard',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        // Society-wide roles; each section hides itself when the user may not see it.
        path: 'stats',
        title: 'Stats',
        loadComponent: () => import('./features/stats/stats-page').then((m) => m.StatsPage),
      },
      {
        path: 'profile',
        title: 'My profile',
        loadComponent: () => import('./features/profile/profile').then((m) => m.Profile),
      },
      // Before 'societies' so that route's guard doesn't run for settings and setup URLs.
      {
        path: 'societies/:id/setup',
        title: 'Society setup',
        canActivate: [societyPermissionGuard],
        data: { permission: 'SOCIETY.SETTINGS.UPDATE' },
        loadComponent: () =>
          import('./features/onboarding/setup-wizard').then((m) => m.SetupWizard),
      },
      {
        path: 'societies/:id/settings',
        title: 'Society settings',
        canActivate: [societyPermissionGuard],
        data: { permission: 'SOCIETY.SETTINGS.UPDATE' },
        loadComponent: () =>
          import('./features/societies/society-settings').then((m) => m.SocietySettings),
      },
      {
        // The platform team's page for one society (who runs it, plan, setup, payments).
        path: 'societies/:id',
        title: 'Society',
        canMatch: [permissionGuard],
        data: { permission: 'SOCIETY.SETTINGS.VIEW', platform: true },
        loadComponent: () =>
          import('./features/platform/society-overview').then((m) => m.SocietyOverview),
      },
      {
        path: 'societies',
        title: 'Societies',
        canMatch: [permissionGuard],
        data: { permission: 'SOCIETY.SETTINGS.VIEW' },
        loadComponent: () => import('./features/societies/society-list').then((m) => m.SocietyList),
      },
      {
        path: 'structure',
        title: 'Structure',
        canMatch: [permissionGuard],
        data: { permission: 'FLAT.DIRECTORY.VIEW' },
        loadComponent: () => import('./features/structure/structure').then((m) => m.Structure),
      },
      {
        path: 'users/new',
        title: 'New user',
        canMatch: [permissionGuard],
        data: { permission: 'USER.ACCOUNT.CREATE' },
        loadComponent: () => import('./features/users/user-create').then((m) => m.UserCreate),
      },
      {
        path: 'users/:id/permissions',
        title: 'Permissions',
        canMatch: [permissionGuard],
        canDeactivate: [unsavedChangesGuard],
        data: { permission: 'SOCIETY.PERMISSION.VIEW' },
        loadComponent: () =>
          import('./features/permissions/member-permissions').then((m) => m.MemberPermissionsPage),
      },
      {
        path: 'permissions',
        title: 'Roles & permissions',
        canMatch: [permissionGuard],
        canDeactivate: [unsavedChangesGuard],
        data: { permission: 'SOCIETY.PERMISSION.VIEW' },
        loadComponent: () =>
          import('./features/permissions/society-permissions').then((m) => m.SocietyPermissions),
      },
      {
        path: 'users/:id',
        title: 'User',
        canMatch: [permissionGuard],
        data: { permission: 'USER.ACCOUNT.VIEW' },
        loadComponent: () => import('./features/users/user-detail').then((m) => m.UserDetail),
      },
      {
        path: 'users',
        title: 'Users',
        canMatch: [permissionGuard],
        data: { permission: 'USER.ACCOUNT.VIEW' },
        loadComponent: () => import('./features/users/user-list').then((m) => m.UserList),
      },
      {
        path: 'invitations',
        title: 'Invitations',
        // Committee and above see all invitations; residents the ones they sent.
        canMatch: [invitationsGuard],
        loadComponent: () =>
          import('./features/invitations/invitation-list').then((m) => m.InvitationList),
      },
      {
        path: 'visitors/new',
        title: 'Log visitor',
        canMatch: [permissionGuard],
        data: { permission: 'VISITOR.ENTRY.CREATE' },
        loadComponent: () =>
          import('./features/visitors/visitor-create').then((m) => m.VisitorCreate),
      },
      {
        path: 'gate/parking',
        title: 'Parking at the gate',
        canMatch: [planModuleGuard('PARKING'), permissionGuard],
        data: { permission: 'PARKING.GATE.VIEW' },
        loadComponent: () => import('./features/parking/parking-gate').then((m) => m.ParkingGate),
      },
      {
        path: 'my-parking',
        title: 'My parking',
        canMatch: [planModuleGuard('PARKING'), myParkingGuard],
        loadComponent: () => import('./features/parking/my-parking').then((m) => m.MyParking),
      },
      {
        path: 'parking',
        title: 'Parking',
        canMatch: [planModuleGuard('PARKING'), permissionGuard],
        data: { permission: 'PARKING.ADMIN.VIEW' },
        loadComponent: () => import('./features/parking/parking-admin').then((m) => m.ParkingAdmin),
      },
      {
        path: 'online-payments/setup',
        title: 'Online payments setup',
        canMatch: [planModuleGuard('ONLINE_PAYMENTS'), paymentSetupGuard],
        loadComponent: () =>
          import('./features/payments/online-payment-setup').then((m) => m.OnlinePaymentSetup),
      },
      {
        path: 'online-payments',
        title: 'Online payments',
        canMatch: [planModuleGuard('ONLINE_PAYMENTS'), onlinePaymentsGuard],
        loadComponent: () =>
          import('./features/payments/online-payments').then((m) => m.OnlinePayments),
      },
      {
        path: 'gate/staff',
        title: 'Staff at the gate',
        canMatch: [permissionGuard],
        data: { permission: 'STAFF.ENTRY.VIEW' },
        loadComponent: () => import('./features/staff/staff-gate').then((m) => m.StaffGate),
      },
      {
        path: 'my-staff',
        title: 'My staff',
        canMatch: [permissionGuard],
        data: { permission: 'STAFF.MEMBER.VIEW' },
        loadComponent: () => import('./features/staff/my-staff').then((m) => m.MyStaff),
      },
      {
        path: 'staff/:id',
        title: 'Staff',
        // Residents (their help), the committee, the secretary and guards; the page shows what each may see.
        canMatch: [staffGuard],
        loadComponent: () => import('./features/staff/staff-detail').then((m) => m.StaffDetail),
      },
      {
        path: 'staff',
        title: 'Staff',
        canMatch: [permissionGuard],
        data: { permission: 'STAFF.DIRECTORY.VIEW' },
        loadComponent: () =>
          import('./features/staff/staff-directory').then((m) => m.StaffDirectory),
      },
      {
        path: 'gate',
        title: 'Gate',
        canMatch: [permissionGuard],
        data: { permission: 'VISITOR.ENTRY.UPDATE' },
        loadComponent: () => import('./features/visitors/gate-board').then((m) => m.GateBoard),
      },
      {
        path: 'visitors',
        title: 'Visitors',
        canMatch: [permissionGuard],
        data: { permission: 'VISITOR.ENTRY.VIEW' },
        loadComponent: () => import('./features/visitors/visitor-list').then((m) => m.VisitorList),
      },
      {
        path: 'notices',
        title: 'Notices',
        canMatch: [permissionGuard],
        data: { permission: 'NOTICE.POST.VIEW' },
        loadComponent: () => import('./features/notices/notice-list').then((m) => m.NoticeList),
      },
      {
        path: 'meetings/new',
        title: 'New meeting',
        canMatch: [planModuleGuard('GOVERNANCE'), permissionGuard],
        canDeactivate: [unsavedChangesGuard],
        data: { permission: 'GOVERNANCE.MEETING.CREATE' },
        loadComponent: () =>
          import('./features/governance/meeting-editor').then((m) => m.MeetingEditor),
      },
      {
        path: 'meetings/:id/edit',
        title: 'Edit meeting',
        canMatch: [planModuleGuard('GOVERNANCE'), permissionGuard],
        canDeactivate: [unsavedChangesGuard],
        data: { permission: 'GOVERNANCE.MEETING.CREATE' },
        loadComponent: () =>
          import('./features/governance/meeting-editor').then((m) => m.MeetingEditor),
      },
      {
        path: 'meetings/:id/attendance',
        title: 'Attendance',
        canMatch: [planModuleGuard('GOVERNANCE'), permissionGuard],
        data: { permission: 'GOVERNANCE.MINUTES.CREATE' },
        loadComponent: () =>
          import('./features/governance/meeting-attendance').then((m) => m.MeetingAttendance),
      },
      {
        path: 'meetings/:id/minutes',
        title: 'Minutes',
        canMatch: [planModuleGuard('GOVERNANCE'), permissionGuard],
        canDeactivate: [unsavedChangesGuard],
        data: { permission: 'GOVERNANCE.MINUTES.CREATE' },
        loadComponent: () =>
          import('./features/governance/minutes-editor').then((m) => m.MinutesEditor),
      },
      {
        path: 'meetings/:id',
        title: 'Meeting',
        canMatch: [planModuleGuard('GOVERNANCE'), meetingsGuard],
        loadComponent: () =>
          import('./features/governance/meeting-detail').then((m) => m.MeetingDetail),
      },
      {
        path: 'meetings',
        title: 'Meetings',
        canMatch: [planModuleGuard('GOVERNANCE'), meetingsGuard],
        loadComponent: () =>
          import('./features/governance/meeting-list').then((m) => m.MeetingList),
      },
      {
        path: 'resolutions',
        title: 'Resolutions',
        canMatch: [planModuleGuard('GOVERNANCE'), meetingsGuard],
        loadComponent: () =>
          import('./features/governance/resolution-list').then((m) => m.ResolutionList),
      },
      {
        path: 'policies/new',
        title: 'New policy',
        canMatch: [planModuleGuard('POLICIES'), permissionGuard],
        canDeactivate: [unsavedChangesGuard],
        data: { permission: 'POLICY.RULE.CREATE' },
        loadComponent: () =>
          import('./features/policies/policy-editor').then((m) => m.PolicyEditor),
      },
      {
        path: 'policies/:id/edit',
        title: 'Edit policy',
        canMatch: [planModuleGuard('POLICIES'), permissionGuard],
        canDeactivate: [unsavedChangesGuard],
        data: { permission: 'POLICY.RULE.UPDATE' },
        loadComponent: () =>
          import('./features/policies/policy-editor').then((m) => m.PolicyEditor),
      },
      {
        path: 'policies/:id/acknowledgements',
        title: 'Who has accepted',
        canMatch: [planModuleGuard('POLICIES'), permissionGuard],
        data: { permission: 'POLICY.ACKNOWLEDGEMENT.VIEW' },
        loadComponent: () =>
          import('./features/policies/acknowledgement-report').then((m) => m.AcknowledgementReport),
      },
      {
        path: 'policies/:id',
        title: 'Policy',
        canMatch: [planModuleGuard('POLICIES'), permissionGuard],
        data: { permission: 'POLICY.RULE.VIEW' },
        loadComponent: () =>
          import('./features/policies/policy-detail').then((m) => m.PolicyDetail),
      },
      {
        path: 'policies',
        title: 'Rules & policies',
        canMatch: [planModuleGuard('POLICIES'), permissionGuard],
        data: { permission: 'POLICY.RULE.VIEW' },
        loadComponent: () => import('./features/policies/policy-list').then((m) => m.PolicyList),
      },
      {
        path: 'complaints/new',
        title: 'Raise complaint',
        canMatch: [permissionGuard],
        data: { permission: 'COMPLAINT.TICKET.CREATE' },
        loadComponent: () =>
          import('./features/complaints/complaint-create').then((m) => m.ComplaintCreate),
      },
      {
        path: 'complaints/:id',
        title: 'Complaint',
        canMatch: [permissionGuard],
        data: { permission: 'COMPLAINT.TICKET.VIEW' },
        loadComponent: () =>
          import('./features/complaints/complaint-detail').then((m) => m.ComplaintDetail),
      },
      {
        path: 'complaints',
        title: 'Complaints',
        canMatch: [permissionGuard],
        data: { permission: 'COMPLAINT.TICKET.VIEW' },
        loadComponent: () =>
          import('./features/complaints/complaint-list').then((m) => m.ComplaintList),
      },
      {
        path: 'maintenance',
        canMatch: [planModuleGuard('MAINTENANCE'), permissionGuard],
        data: { permission: 'MAINTENANCE.BILL.VIEW' },
        children: [
          {
            path: '',
            pathMatch: 'full',
            title: 'Maintenance dues',
            loadComponent: () =>
              import('./features/maintenance/maintenance-dues').then((m) => m.MaintenanceDues),
          },
          {
            path: 'bills/:id',
            title: 'Bill',
            loadComponent: () =>
              import('./features/maintenance/bill-detail').then((m) => m.BillDetail),
          },
          {
            path: 'bills',
            title: 'Maintenance bills',
            loadComponent: () => import('./features/maintenance/bill-list').then((m) => m.BillList),
          },
          {
            path: 'payments/:id',
            title: 'Receipt',
            canMatch: [permissionGuard],
            data: { permission: 'MAINTENANCE.PAYMENT.VIEW' },
            loadComponent: () =>
              import('./features/maintenance/payment-detail').then((m) => m.PaymentDetail),
          },
          {
            path: 'payments',
            title: 'Maintenance payments',
            canMatch: [permissionGuard],
            data: { permission: 'MAINTENANCE.PAYMENT.VIEW' },
            loadComponent: () =>
              import('./features/maintenance/payment-list').then((m) => m.PaymentList),
          },
          {
            path: 'cycles/new',
            title: 'New billing cycle',
            canMatch: [permissionGuard],
            data: { permission: 'MAINTENANCE.BILL.CREATE' },
            loadComponent: () => import('./features/maintenance/cycle-new').then((m) => m.CycleNew),
          },
          {
            path: 'cycles/:id',
            title: 'Billing cycle',
            loadComponent: () =>
              import('./features/maintenance/cycle-detail').then((m) => m.CycleDetail),
          },
          {
            path: 'cycles',
            title: 'Billing cycles',
            loadComponent: () =>
              import('./features/maintenance/cycle-list').then((m) => m.CycleList),
          },
          {
            path: 'opening-balances',
            title: 'Opening balances',
            canMatch: [permissionGuard],
            data: { permission: 'MAINTENANCE.BILL.CREATE' },
            loadComponent: () =>
              import('./features/maintenance/opening-balances').then((m) => m.OpeningBalances),
          },
          {
            path: 'settings',
            title: 'Maintenance settings',
            canMatch: [permissionGuard],
            data: { permission: 'MAINTENANCE.CHARGE.VIEW' },
            loadComponent: () =>
              import('./features/maintenance/maintenance-settings').then(
                (m) => m.MaintenanceSettings,
              ),
          },
          {
            path: 'refunds',
            title: 'Maintenance refunds',
            canMatch: [permissionGuard],
            data: { permission: 'MAINTENANCE.PAYMENT.VIEW' },
            loadComponent: () =>
              import('./features/maintenance/refund-list').then((m) => m.RefundList),
          },
        ],
      },
      {
        path: 'finance',
        canMatch: [planModuleGuard('FINANCE'), permissionGuard],
        data: { permission: 'FINANCE.ACCOUNT.VIEW' },
        children: [
          {
            path: '',
            pathMatch: 'full',
            title: 'Finance',
            loadComponent: () =>
              import('./features/finance/finance-overview').then((m) => m.FinanceOverview),
          },
          {
            path: 'entries/:id',
            title: 'Entry',
            canMatch: [permissionGuard],
            data: { permission: 'FINANCE.VOUCHER.VIEW' },
            loadComponent: () =>
              import('./features/finance/entry-detail').then((m) => m.EntryDetail),
          },
          {
            path: 'entries',
            title: 'Entries',
            canMatch: [permissionGuard],
            data: { permission: 'FINANCE.VOUCHER.VIEW' },
            loadComponent: () => import('./features/finance/entry-list').then((m) => m.EntryList),
          },
          {
            path: 'accounts/:id',
            title: 'Ledger',
            canMatch: [permissionGuard],
            data: { permission: 'FINANCE.VOUCHER.VIEW' },
            loadComponent: () => import('./features/finance/ledger').then((m) => m.LedgerPage),
          },
          {
            path: 'accounts',
            title: 'Chart of accounts',
            loadComponent: () =>
              import('./features/finance/account-list').then((m) => m.AccountList),
          },
          {
            path: 'reconcile/statements/:id',
            title: 'Bank statement',
            canMatch: [permissionGuard],
            data: { permission: 'FINANCE.RECONCILIATION.VIEW' },
            loadComponent: () =>
              import('./features/finance/reconcile-statement').then((m) => m.ReconcileStatement),
          },
          {
            path: 'reconcile/:accountId',
            title: 'Bank reconciliation',
            canMatch: [permissionGuard],
            data: { permission: 'FINANCE.RECONCILIATION.VIEW' },
            loadComponent: () =>
              import('./features/finance/reconcile-list').then((m) => m.ReconcileList),
          },
          {
            path: 'reconcile',
            title: 'Bank reconciliation',
            canMatch: [permissionGuard],
            data: { permission: 'FINANCE.RECONCILIATION.VIEW' },
            loadComponent: () =>
              import('./features/finance/reconcile-list').then((m) => m.ReconcileList),
          },
          {
            path: 'reports',
            title: 'Financial statements',
            canMatch: [permissionGuard],
            data: { permission: 'FINANCE.REPORT.VIEW' },
            loadComponent: () =>
              import('./features/finance/finance-reports').then((m) => m.FinanceReports),
          },
          {
            path: 'settings',
            title: 'Finance settings',
            loadComponent: () =>
              import('./features/finance/finance-settings').then((m) => m.FinanceSettings),
          },
          {
            path: 'audit',
            title: 'Finance audit log',
            canMatch: [permissionGuard],
            data: { permission: 'FINANCE.AUDIT.VIEW' },
            loadComponent: () => import('./features/finance/audit-log').then((m) => m.AuditLog),
          },
        ],
      },
      {
        path: 'subscription/invoices/:id',
        title: 'Invoice',
        loadComponent: () =>
          import('./features/subscription/platform-invoice').then((m) => m.PlatformInvoicePage),
      },
      {
        path: 'subscription',
        title: 'Subscription',
        canMatch: [permissionGuard],
        data: { permission: 'SOCIETY.SUBSCRIPTION.VIEW' },
        loadComponent: () =>
          import('./features/subscription/society-subscription').then(
            (m) => m.SocietySubscriptionPage,
          ),
      },
      {
        path: 'platform',
        title: 'Platform overview',
        canMatch: [permissionGuard],
        data: { permission: 'PLATFORM.BILLING.VIEW', platform: true },
        loadComponent: () =>
          import('./features/platform/platform-overview').then((m) => m.PlatformOverview),
      },
      {
        path: 'billing',
        title: 'Billing',
        canMatch: [permissionGuard],
        data: { permission: 'PLATFORM.BILLING.VIEW', platform: true },
        loadComponent: () =>
          import('./features/subscription/platform-billing').then((m) => m.PlatformBilling),
      },
      {
        path: 'platform-payments',
        title: 'Society payouts',
        canMatch: [permissionGuard],
        data: { permission: 'PLATFORM.BILLING.VIEW', platform: true },
        loadComponent: () =>
          import('./features/payments/platform-payments').then((m) => m.PlatformPayments),
      },
      {
        path: 'modules',
        title: 'Modules',
        canMatch: [permissionGuard],
        data: { permission: 'PLATFORM.BILLING.VIEW', platform: true },
        loadComponent: () => import('./features/modules/module-list').then((m) => m.ModuleList),
      },
      {
        path: 'registrations',
        title: 'Registrations',
        canMatch: [permissionGuard],
        data: { permission: 'SOCIETY.APPLICATION.VIEW', platform: true },
        loadComponent: () =>
          import('./features/onboarding/application-list').then((m) => m.ApplicationList),
      },
      {
        path: 'enquiries',
        title: 'Enquiries',
        canMatch: [permissionGuard],
        data: { permission: 'PLATFORM.ENQUIRY.VIEW', platform: true },
        loadComponent: () => import('./features/enquiries/enquiry-list').then((m) => m.EnquiryList),
      },
      {
        path: 'roles/:code',
        title: 'Role',
        canMatch: [permissionGuard],
        canDeactivate: [unsavedChangesGuard],
        data: { permission: 'SYSTEM.ROLE.VIEW', platform: true },
        loadComponent: () => import('./features/roles/role-detail').then((m) => m.RoleDetail),
      },
      {
        path: 'roles',
        title: 'Roles',
        canMatch: [permissionGuard],
        data: { permission: 'SYSTEM.ROLE.VIEW', platform: true },
        loadComponent: () => import('./features/roles/role-list').then((m) => m.RoleList),
      },
      {
        path: 'forbidden',
        title: 'Access denied',
        loadComponent: () => import('./features/forbidden/forbidden').then((m) => m.Forbidden),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
