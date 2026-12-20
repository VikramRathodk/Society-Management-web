import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  IsActiveMatchOptions,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter, firstValueFrom, map } from 'rxjs';

import { AuthStore, homeFor } from '../core/auth/auth.store';
import { PermissionCode } from '../core/auth/permissions';
import { PushService } from '../core/push';
import { SocietyContextStore } from '../core/society-context/society-context.store';
import { ThemeMode, ThemeStore } from '../core/theme';
import { inviteDialog } from '../features/invitations/invite-dialog';
import { canOpenMeetings } from '../features/governance/governance-ui';
import { canOpenInvitations } from '../features/invitations/invitation-ui';
import { canOpenMyStaff } from '../features/staff/staff-access';
import { canOpenMyParking, canOpenParkingGate } from '../features/parking/parking-access';
import { canOpenStats } from '../features/stats/stats-ui';
import { PendingInvitations } from '../features/invitations/pending-invitations';
import { SetupBanner } from '../features/onboarding/setup-banner';
import { EmailBanner } from '../features/auth/email-banner';
import { SubscriptionBanner } from '../features/subscription/subscription-banner';
import { PlanModule } from '../core/models';
import { SubscriptionAccessStore } from '../core/subscription/subscription-access.store';
import { confirmDialog } from '../shared/confirm-dialog';
import { Command, CommandPaletteService } from './command-palette';
import { SidebarState, foldsMenu } from './sidebar-state';
import { Avatar, Logo } from '../shared/ui';

interface NavItem {
  label: string;
  icon: string;
  link: string;
  /** Hidden unless the user holds this permission (in the selected society, or platform-wide). */
  permission?: PermissionCode;
  platform?: boolean;
  /** Instead of a permission: shown when this returns true for the selected society. */
  visible?: (auth: AuthStore, societyId: number | null) => boolean;
  /** A paid module: hidden when the society's plan doesn't include it. */
  module?: PlanModule;
  /** The sidebar heading it sits under; none (the dashboard) sits above every heading. */
  group?: NavGroupId;
}

/** A menu item counts as the current page for its own address and the pages below it. */
const ACTIVE_MATCH: IsActiveMatchOptions = {
  paths: 'subset',
  queryParams: 'ignored',
  fragment: 'ignored',
  matrixParams: 'ignored',
};

type NavGroupId = 'community' | 'gate' | 'money' | 'people' | 'settings' | 'platform';

/**
 * Sidebar headings, in display order; a heading with no visible item is left out. They follow what people
 * do: daily community and gate work, then money, then the people and settings the committee looks after.
 */
const NAV_GROUPS: { id: NavGroupId; label: string }[] = [
  { id: 'community', label: 'Community' },
  { id: 'gate', label: 'Gate & security' },
  { id: 'money', label: 'Money' },
  { id: 'people', label: 'People' },
  { id: 'settings', label: 'Society settings' },
  { id: 'platform', label: 'Platform' },
];

/**
 * Groups of committee work: a menu without them belongs to someone at the gate, who sees the gate first.
 * Settings isn't one: guards may look up the flats (Structure) too.
 */
const OFFICE_GROUPS: ReadonlySet<NavGroupId> = new Set(['money', 'people', 'platform']);

interface NavSection {
  /** Null for the items above every heading. */
  id: NavGroupId | null;
  label: string | null;
  items: NavItem[];
  /** Whether the heading opens and folds the group (not on short menus or on the rail of icons). */
  foldable: boolean;
  /** Folded away by the person (never on the rail of icons, which shows every icon). */
  folded: boolean;
  /** What shows under the heading: everything, or when folded only the page being shown. */
  shown: NavItem[];
}

/** Add an entry here as each feature route lands. */
const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', icon: 'dashboard', link: '/dashboard' },
  { label: 'Stats', icon: 'insights', link: '/stats', visible: canOpenStats },
  {
    label: 'Notices',
    icon: 'campaign',
    link: '/notices',
    group: 'community',
    permission: 'NOTICE.POST.VIEW',
  },
  {
    label: 'Complaints',
    icon: 'report_problem',
    link: '/complaints',
    group: 'community',
    permission: 'COMPLAINT.TICKET.VIEW',
  },
  {
    label: 'Meetings',
    icon: 'groups',
    link: '/meetings',
    group: 'community',
    visible: canOpenMeetings,
    module: 'GOVERNANCE',
  },
  {
    label: 'Rules',
    icon: 'gavel',
    link: '/policies',
    group: 'community',
    permission: 'POLICY.RULE.VIEW',
    module: 'POLICIES',
  },
  {
    label: 'Gate',
    icon: 'door_front',
    link: '/gate',
    group: 'gate',
    permission: 'VISITOR.ENTRY.UPDATE',
  },
  {
    // The visitor gate links to the staff gate; this is for those who only check staff.
    label: 'Staff gate',
    icon: 'how_to_reg',
    link: '/gate/staff',
    group: 'gate',
    visible: (auth, id) =>
      auth.can('STAFF.ENTRY.VIEW', id) && !auth.can('VISITOR.ENTRY.UPDATE', id),
  },
  {
    label: 'Parking gate',
    icon: 'garage',
    link: '/gate/parking',
    group: 'gate',
    visible: canOpenParkingGate,
    module: 'PARKING',
  },
  {
    label: 'Visitors',
    icon: 'badge',
    link: '/visitors',
    group: 'gate',
    permission: 'VISITOR.ENTRY.VIEW',
  },
  {
    label: 'Staff',
    icon: 'cleaning_services',
    link: '/staff',
    group: 'gate',
    permission: 'STAFF.DIRECTORY.VIEW',
  },
  {
    label: 'Parking',
    icon: 'local_parking',
    link: '/parking',
    group: 'gate',
    permission: 'PARKING.ADMIN.VIEW',
    module: 'PARKING',
  },
  {
    label: 'My staff',
    icon: 'cleaning_services',
    link: '/my-staff',
    group: 'gate',
    visible: (auth, id) => canOpenMyStaff(auth, id) && !auth.can('STAFF.DIRECTORY.VIEW', id),
  },
  {
    label: 'My parking',
    icon: 'local_parking',
    link: '/my-parking',
    group: 'gate',
    visible: (auth, id) => canOpenMyParking(auth, id) && !auth.can('PARKING.ADMIN.VIEW', id),
    module: 'PARKING',
  },
  {
    label: 'Maintenance',
    icon: 'receipt_long',
    link: '/maintenance',
    group: 'money',
    permission: 'MAINTENANCE.BILL.VIEW',
    module: 'MAINTENANCE',
  },
  {
    label: 'Finance',
    icon: 'account_balance',
    link: '/finance',
    group: 'money',
    permission: 'FINANCE.ACCOUNT.VIEW',
    module: 'FINANCE',
  },
  {
    label: 'Online payments',
    icon: 'bolt',
    link: '/online-payments',
    group: 'money',
    permission: 'PAYMENT.ONLINE.VIEW',
    module: 'ONLINE_PAYMENTS',
  },
  {
    label: 'Users',
    icon: 'group',
    link: '/users',
    group: 'people',
    permission: 'USER.ACCOUNT.VIEW',
  },
  {
    label: 'Invitations',
    icon: 'mail',
    link: '/invitations',
    group: 'people',
    visible: canOpenInvitations,
  },
  {
    label: 'Societies',
    icon: 'apartment',
    link: '/societies',
    group: 'settings',
    permission: 'SOCIETY.SETTINGS.VIEW',
  },
  {
    label: 'Structure',
    icon: 'domain',
    link: '/structure',
    group: 'settings',
    permission: 'FLAT.DIRECTORY.VIEW',
  },
  {
    label: 'Permissions',
    icon: 'tune',
    link: '/permissions',
    group: 'settings',
    permission: 'SOCIETY.PERMISSION.VIEW',
  },
  {
    label: 'Subscription',
    icon: 'workspace_premium',
    // The society's own plan, so with its setup rather than under Platform (the super admin's tools).
    link: '/subscription',
    group: 'settings',
    permission: 'SOCIETY.SUBSCRIPTION.VIEW',
  },
  {
    label: 'Overview',
    icon: 'space_dashboard',
    link: '/platform',
    group: 'platform',
    permission: 'PLATFORM.BILLING.VIEW',
    platform: true,
  },
  {
    label: 'Billing',
    icon: 'request_quote',
    link: '/billing',
    group: 'platform',
    permission: 'PLATFORM.BILLING.VIEW',
    platform: true,
  },
  {
    label: 'Society payouts',
    icon: 'account_balance',
    link: '/platform-payments',
    group: 'platform',
    permission: 'PLATFORM.BILLING.VIEW',
    platform: true,
  },
  {
    label: 'Modules',
    icon: 'widgets',
    link: '/modules',
    group: 'platform',
    permission: 'PLATFORM.BILLING.VIEW',
    platform: true,
  },
  {
    label: 'Registrations',
    icon: 'how_to_reg',
    link: '/registrations',
    group: 'platform',
    permission: 'SOCIETY.APPLICATION.VIEW',
    platform: true,
  },
  {
    label: 'Enquiries',
    icon: 'mail',
    link: '/enquiries',
    group: 'platform',
    permission: 'PLATFORM.ENQUIRY.VIEW',
    platform: true,
  },
  {
    label: 'Roles',
    icon: 'admin_panel_settings',
    link: '/roles',
    group: 'platform',
    permission: 'SYSTEM.ROLE.VIEW',
    platform: true,
  },
];

/** Frame for signed-in pages: top bar with society switcher, side nav and content. */
@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatListModule,
    MatMenuModule,
    MatSelectModule,
    MatSidenavModule,
    MatToolbarModule,
    MatTooltipModule,
    PendingInvitations,
    SetupBanner,
    EmailBanner,
    SubscriptionBanner,
    Logo,
    Avatar,
  ],
  host: { '(document:keydown)': 'onKeydown($event)' },
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  protected readonly auth = inject(AuthStore);
  protected readonly ctx = inject(SocietyContextStore);
  protected readonly theme = inject(ThemeStore);
  private readonly plan = inject(SubscriptionAccessStore);

  protected readonly push = inject(PushService);
  private readonly palette = inject(CommandPaletteService);
  protected readonly modKey = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

  constructor() {
    // The shell only renders for a signed-in user, so this runs after login and on reload.
    this.push.resume();
    // Someone changed what this user may do: reload their access so menus and guards follow at once.
    this.push.messages$
      .pipe(
        filter((m) => m.data['type'] === 'PERMISSIONS_CHANGED'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.auth.restore().subscribe());
  }

  protected readonly themes: { mode: ThemeMode; label: string; icon: string }[] = [
    { mode: 'light', label: 'Light', icon: 'light_mode' },
    { mode: 'dark', label: 'Dark', icon: 'dark_mode' },
    { mode: 'system', label: 'System', icon: 'contrast' },
  ];
  protected readonly themeIcon = computed(
    () => this.themes.find((t) => t.mode === this.theme.mode())!.icon,
  );

  protected readonly isHandset = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 959.98px)')
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  /** The person collapsed the sidebar to icons (larger screens; phones always slide it over). */
  private readonly sidebar = inject(SidebarState);
  protected readonly collapsed = this.sidebar.collapsed;
  protected readonly rail = computed(() => this.collapsed() && !this.isHandset());

  protected toggleCollapsed(): void {
    this.sidebar.toggle();
  }

  protected toggleGroup(id: string): void {
    const showing = this.navSections()
      .filter((section) => section.id !== null && !section.folded)
      .map((section) => section.id!);
    this.sidebar.toggleGroup(id, showing);
  }

  /** The current address, so the menu can follow navigation. */
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Where the logo leads: the platform overview for the platform team, otherwise the dashboard. */
  protected readonly home = computed(() => homeFor(this.auth));

  protected readonly navItems = computed(() => {
    const societyId = this.ctx.selectedSocietyId();
    return NAV_ITEMS.filter((item) => {
      if (item.module && !this.plan.allows(item.module)) return false;
      if (item.visible) return item.visible(this.auth, societyId);
      if (!item.permission) return true;
      return item.platform
        ? this.auth.canOnPlatform(item.permission)
        : this.auth.can(item.permission, societyId);
    });
  });

  /**
   * The visible items under their headings; headings with nothing to show are dropped. Platform comes right
   * after the dashboard: whoever sees it runs the platform, and those are their main screens (the society
   * modules below are for the society picked in the switcher). Someone with no committee work (a guard)
   * sees the gate first instead.
   */
  protected readonly navSections = computed<NavSection[]>(() => {
    const items = this.navItems();
    const top = { id: null, label: null, items: items.filter((item) => !item.group) };
    const office = items.some((item) => item.group && OFFICE_GROUPS.has(item.group));
    const first: NavGroupId = office ? 'platform' : 'gate';
    const order = [
      ...NAV_GROUPS.filter((g) => g.id === first),
      ...NAV_GROUPS.filter((g) => g.id !== first),
    ];
    const grouped = order.map((g) => ({
      id: g.id,
      label: g.label,
      items: items.filter((item) => item.group === g.id),
    }));
    const rail = this.rail();
    this.url(); // follow navigation
    const isActive = (item: NavItem) => this.router.isActive(item.link, ACTIVE_MATCH);
    const sections = [top, ...grouped].filter((section) => section.items.length > 0);
    if (rail || !foldsMenu(items.length)) {
      return sections.map((section) => ({
        ...section,
        foldable: false,
        folded: false,
        shown: section.items,
      }));
    }
    // Until the person opens or folds a group, one is open: the current page's, else the first.
    const firstGroup = sections.find((section) => section.id !== null);
    const pick =
      sections.find((section) => section.id !== null && section.items.some(isActive)) ?? firstGroup;
    const open = this.sidebar.openGroups() ?? new Set(pick?.id ? [pick.id] : []);
    return sections.map((section) => {
      const folded = section.id !== null && !open.has(section.id);
      // A folded group still shows the page being shown.
      const shown = folded ? section.items.filter(isActive) : section.items;
      return { ...section, foldable: true, folded, shown };
    });
  });

  /** Quick actions, shown when the user may perform them. */
  private readonly actions = computed<Command[]>(() => {
    const societyId = this.ctx.selectedSocietyId();
    const can = (p: PermissionCode) => this.auth.can(p, societyId);
    const go = (link: string) => () => this.router.navigateByUrl(link);
    const list: Command[] = [];
    if (can('VISITOR.ENTRY.CREATE'))
      list.push({
        id: 'act:visitor',
        group: 'Actions',
        label: 'Log visitor',
        icon: 'person_add',
        keywords: 'new visitor gate entry',
        run: go('/visitors/new'),
      });
    if (can('STAFF.ENTRY.VIEW'))
      list.push({
        id: 'act:staff-gate',
        group: 'Actions',
        label: 'Check staff in or out',
        icon: 'how_to_reg',
        keywords: 'staff maid cook driver gate code check in out attendance',
        run: go('/gate/staff'),
      });
    if (canOpenMyStaff(this.auth, societyId))
      list.push({
        id: 'act:my-staff',
        group: 'Actions',
        label: 'Add my maid, cook or driver',
        icon: 'person_add',
        keywords: 'staff domestic help maid cook driver nanny add register',
        run: go('/my-staff'),
      });
    if (can('COMPLAINT.TICKET.CREATE'))
      list.push({
        id: 'act:complaint',
        group: 'Actions',
        label: 'Raise complaint',
        icon: 'add_comment',
        keywords: 'new complaint ticket issue',
        run: go('/complaints/new'),
      });
    if (can('POLICY.RULE.CREATE'))
      list.push({
        id: 'act:policy',
        group: 'Actions',
        label: 'New policy',
        icon: 'gavel',
        keywords: 'rule rules policy by-laws bylaws draft',
        run: go('/policies/new'),
      });
    if (can('GOVERNANCE.MEETING.CREATE'))
      list.push({
        id: 'act:meeting',
        group: 'Actions',
        label: 'New meeting',
        icon: 'groups',
        keywords: 'meeting agm sgm committee agenda notice',
        run: go('/meetings/new'),
      });
    if (can('MAINTENANCE.PAYMENT.CREATE'))
      list.push({
        id: 'act:payment',
        group: 'Actions',
        label: 'Record maintenance payment',
        icon: 'add_card',
        keywords: 'receipt pay dues maintenance cash cheque upi',
        run: go('/maintenance/payments?record=1'),
      });
    if (can('FINANCE.VOUCHER.CREATE')) {
      list.push({
        id: 'act:income',
        group: 'Actions',
        label: 'Record income',
        icon: 'call_received',
        keywords: 'finance receipt income money in hall rent donation interest books',
        run: go('/finance/entries?new=RECEIPT'),
      });
      list.push({
        id: 'act:expense',
        group: 'Actions',
        label: 'Record expense',
        icon: 'call_made',
        keywords: 'finance payment expense bill money out vendor books',
        run: go('/finance/entries?new=PAYMENT'),
      });
    }
    if (can('FINANCE.REPORT.VIEW'))
      list.push({
        id: 'act:statements',
        group: 'Actions',
        label: 'Financial statements',
        icon: 'summarize',
        keywords:
          'balance sheet income expenditure receipts payments trial balance report accounts',
        run: go('/finance/reports'),
      });
    if (can('MAINTENANCE.BILL.CREATE'))
      list.push({
        id: 'act:cycle',
        group: 'Actions',
        label: 'Issue maintenance bills',
        icon: 'post_add',
        keywords: 'billing cycle new bills maintenance',
        run: go('/maintenance/cycles/new'),
      });
    if (can('USER.INVITE.CREATE') && societyId != null)
      list.push({
        id: 'act:invite',
        group: 'Actions',
        label: 'Invite someone',
        icon: 'person_add',
        keywords: 'invitation invite resident member qr link join',
        run: () => inviteDialog(this.dialog, { societyId }).subscribe(),
      });
    if (can('USER.ACCOUNT.CREATE'))
      list.push({
        id: 'act:user',
        group: 'Actions',
        label: 'New user',
        icon: 'group_add',
        keywords: 'add resident create user',
        run: go('/users/new'),
      });
    list.push({
      id: 'act:profile',
      group: 'Actions',
      label: 'My profile',
      icon: 'account_circle',
      keywords: 'password account',
      run: go('/profile'),
    });
    for (const t of this.themes) {
      if (t.mode !== this.theme.mode())
        list.push({
          id: 'theme:' + t.mode,
          group: 'Actions',
          label: t.label + ' theme',
          icon: t.icon,
          keywords: 'theme appearance mode',
          run: () => this.theme.set(t.mode),
        });
    }
    for (const s of this.ctx.societies()) {
      if (s.id !== societyId)
        list.push({
          id: 'society:' + s.id,
          group: 'Actions',
          label: 'Switch to ' + s.name,
          icon: 'swap_horiz',
          keywords: 'society change',
          run: () => this.selectSociety(s.id),
        });
    }
    list.push({
      id: 'act:logout',
      group: 'Actions',
      label: 'Log out',
      icon: 'logout',
      keywords: 'sign out',
      run: () => void this.logout(),
    });
    return list;
  });

  protected openPalette(): void {
    const pages = this.navItems().map<Command>((item) => ({
      id: 'page:' + item.link,
      group: 'Pages',
      label: item.label,
      icon: item.icon,
      hint: 'Page',
      run: () => this.router.navigateByUrl(item.link),
    }));
    this.palette.open([...pages, ...this.actions()]);
  }

  /** Ctrl/⌘+K anywhere, or / when not typing, opens the palette. */
  protected onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const typing =
      !!target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (this.palette.isOpen) return;
      this.openPalette();
    } else if (event.key === '/' && !typing && !this.palette.isOpen) {
      event.preventDefault();
      this.openPalette();
    }
  }

  protected selectSociety(societyId: number): void {
    this.ctx.select(societyId);
    // Re-run route guards: the current page may need a permission the new society doesn't grant.
    this.router.navigateByUrl(this.router.url, { onSameUrlNavigation: 'reload' });
  }

  protected async logout(): Promise<void> {
    const confirmed = await firstValueFrom(
      confirmDialog(this.dialog, {
        title: 'Log out',
        message: 'Are you sure you want to log out?',
        confirmText: 'Log out',
      }),
    );
    if (!confirmed) return;
    await this.push.unregister(); // needs the JWT, so before auth.logout()
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
