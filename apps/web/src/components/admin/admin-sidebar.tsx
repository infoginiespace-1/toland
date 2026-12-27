'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  Layers,
  Image as ImageIcon,
  Tag,
  ShoppingBag,
  MessageSquare,
  ExternalLink,
  LogOut,
  Menu,
  X,
  Shield,
  Users,
  Boxes,
  Factory,
  FileSpreadsheet,
  ClipboardList,
  Activity,
  Database,
  Percent,
  Contact,
  CalendarClock,
  Radio,
  Bot,
  Sliders,
  Star,
  RotateCcw,
  ShieldCheck,
  ClipboardCheck,
  Wrench,
  Receipt,
  Banknote,
  FileText,
  Disc,
  Grid,
  Calculator,
  Truck,
  Sparkles,
  Settings,
  QrCode,
  Ruler,
  TrendingUp,
  Store,
  ChevronDown,
  ChevronRight,
  Search,
  ChevronsUpDown,
  BookOpen,
  Landmark,
  FileCheck2,
  MapPin,
} from 'lucide-react';
import {
  AdminModule,
  PERMISSION_GROUPS,
  ROLE_META,
  getRoleDefaultPermissions,
  normalizeRoleValue,
} from '@/lib/rbac';

const MODULE_ICON_MAP: Record<AdminModule, any> = {
  dashboard: LayoutDashboard,
  products: Package,
  categories: Layers,
  banners: ImageIcon,
  reviews: Star,
  coupons: Tag,
  orders: ShoppingBag,
  returns: RotateCcw,
  erp_overview: LayoutDashboard,
  erp_raw_materials: Boxes,
  erp_suppliers: Factory,
  erp_boms: FileSpreadsheet,
  erp_purchase_orders: ClipboardList,
  erp_production: Layers,
  erp_stock_ledger: Activity,
  erp_b2b_tiers: Percent,
  erp_qc: ClipboardCheck,
  erp_job_work: Wrench,
  erp_payroll: Banknote,
  erp_wholesale: Receipt,
  erp_invoices: FileText,
  erp_fabric_rolls: Disc,
  erp_warehouse_bins: Grid,
  erp_costing: Calculator,
  erp_transporters: Truck,
  erp_washing_recipes: Sparkles,
  erp_machines: Settings,
  erp_bundles: QrCode,
  erp_tech_packs: Ruler,
  erp_expenses: Receipt,
  erp_sales_analytics: TrendingUp,
  erp_marketplaces: Store,
  erp_accounting: BookOpen,
  erp_cash_bank: Landmark,
  erp_payables: FileSpreadsheet,
  erp_gst_reports: FileCheck2,
  crm_customers: Users,
  crm_leads: Contact,
  crm_field_sales: MapPin,
  crm_followups: CalendarClock,
  crm_activities: Activity,
  wa_inbox: MessageSquare,
  wa_templates: FileSpreadsheet,
  wa_campaigns: Radio,
  wa_autoreplies: Bot,
  wa_settings: Sliders,
  users: ShieldCheck,
};

interface SidebarLinkItem {
  key: string;
  label: string;
  href: string;
  icon: any;
  subGroup?: string;
  stepCode?: string;
}

interface SidebarSection {
  id: string;
  group: string;
  icon: any;
  directLinks: SidebarLinkItem[];
  subGroups: Array<{
    name: string;
    stageNumber?: number;
    links: SidebarLinkItem[];
  }>;
  totalCount: number;
}

const GROUP_ICON_MAP: Record<string, any> = {
  command: LayoutDashboard,
  sales: ShoppingBag,
  crm: Contact,
  storefront: Store,
  production: Factory,
  hr: Users,
  admin_ops: ShieldCheck,
};

interface DepartmentSpec {
  id: string;
  label: string;
  directKeys?: string[];
  subGroups?: Array<{
    name: string;
    stageNumber?: number;
    keys: string[];
  }>;
}

const SIDEBAR_DEPARTMENTS: DepartmentSpec[] = [
  {
    id: 'command',
    label: 'Dashboard & Reports',
    directKeys: ['dashboard', 'erp_overview', 'erp_sales_analytics'],
  },
  {
    id: 'sales',
    label: 'Sales & Orders',
    subGroups: [
      { name: 'Online Store (D2C)', keys: ['orders', 'returns', 'coupons'] },
      {
        name: 'Wholesale (B2B)',
        keys: ['erp_wholesale', 'erp_b2b_tiers', 'erp_invoices', 'erp_transporters'],
      },
      { name: 'Marketplaces', keys: ['erp_marketplaces'] },
    ],
  },
  {
    id: 'crm',
    label: 'CRM & Field Sales',
    directKeys: [
      'crm_overview',
      'crm_leads',
      'crm_field_sales',
      'crm_followups',
      'crm_customers',
      'crm_activities',
    ],
  },
  {
    id: 'storefront',
    label: 'Storefront & Catalog',
    directKeys: ['products', 'categories', 'banners', 'reviews'],
  },
  {
    id: 'production',
    label: 'Production & Inventory',
    subGroups: [
      {
        name: 'Materials & Stock',
        stageNumber: 1,
        keys: [
          'erp_suppliers',
          'erp_raw_materials',
          'erp_purchase_orders',
          'erp_fabric_rolls',
          'erp_stock_ledger',
          'erp_warehouse_bins',
        ],
      },
      {
        name: 'Design & Planning',
        stageNumber: 2,
        keys: ['erp_tech_packs', 'erp_boms', 'erp_washing_recipes', 'erp_machines'],
      },
      {
        name: 'Manufacturing & QC',
        stageNumber: 3,
        keys: ['erp_production', 'erp_bundles', 'erp_qc', 'erp_costing'],
      },
    ],
  },
  {
    id: 'hr',
    label: 'HR, Staff & Karigars',
    directKeys: ['erp_payroll', 'erp_job_work'],
  },
  {
    id: 'admin_ops',
    label: 'Accounts, WhatsApp & Admin',
    subGroups: [
      {
        name: 'Accounts & GST',
        keys: [
          'erp_cash_bank',
          'erp_expenses',
          'erp_payables',
          'erp_accounting',
          'erp_gst_reports',
        ],
      },
      {
        name: 'WhatsApp & Toland AI',
        keys: ['wa_inbox', 'wa_templates', 'wa_campaigns', 'wa_autoreplies', 'wa_settings'],
      },
      {
        name: 'Admin Control',
        keys: ['approvals', 'users', 'master_data'],
      },
    ],
  },
];

interface AdminSidebarProps {
  userPhone?: string;
  userRole?: string;
  isSuperAdmin?: boolean;
  permissions?: AdminModule[];
  pendingApprovalsCount?: number;
}

interface QuickAccessItem {
  key: string;
  permissionKey: AdminModule;
  label: string;
  href: string;
  icon: any;
}

const QUICK_ACCESS_ITEMS: QuickAccessItem[] = [
  { key: 'qa_dashboard', permissionKey: 'dashboard', label: 'Main Dashboard', href: '/admin', icon: LayoutDashboard },
  { key: 'qa_approvals', permissionKey: 'dashboard', label: 'Director Approvals', href: '/admin/approvals', icon: ShieldCheck },
  { key: 'qa_sales_order', permissionKey: 'erp_wholesale', label: 'Sales Order', href: '/admin/erp/wholesale', icon: Receipt },
  { key: 'qa_sales_invoice', permissionKey: 'erp_invoices', label: 'Sales Invoice', href: '/admin/erp/invoices', icon: FileText },
  { key: 'qa_karigar_work', permissionKey: 'erp_job_work', label: 'Karigar Work', href: '/admin/erp/job-work', icon: Wrench },
  { key: 'qa_purchase_order', permissionKey: 'erp_purchase_orders', label: 'Purchase Order', href: '/admin/erp/purchase-orders', icon: ClipboardList },
  { key: 'qa_purchase_invoice', permissionKey: 'erp_payables', label: 'Purchase Invoice', href: '/admin/erp/payables?tab=purchase_invoices', icon: FileSpreadsheet },
  { key: 'qa_leads', permissionKey: 'crm_leads', label: 'Leads', href: '/admin/crm/leads', icon: Contact },
  { key: 'qa_party_ledger', permissionKey: 'erp_invoices', label: 'Party Ledger', href: '/admin/erp/invoices?tab=ledger', icon: BookOpen },
  { key: 'qa_rokad', permissionKey: 'erp_cash_bank', label: 'Rokad', href: '/admin/erp/cash-bank?tab=rokad', icon: Landmark },
  { key: 'qa_expenses', permissionKey: 'erp_expenses', label: 'Expenses', href: '/admin/erp/expenses', icon: Banknote },
  { key: 'qa_online_orders', permissionKey: 'orders', label: 'Online Orders', href: '/admin/orders', icon: ShoppingBag },
  { key: 'qa_products', permissionKey: 'products', label: 'Products Catalog', href: '/admin/products', icon: Package },
  { key: 'qa_raw_materials', permissionKey: 'erp_raw_materials', label: 'Raw Materials', href: '/admin/erp/raw-materials', icon: Boxes },
  { key: 'qa_fabric_rolls', permissionKey: 'erp_fabric_rolls', label: 'Fabric Rolls', href: '/admin/erp/fabric-rolls', icon: Disc },
  { key: 'qa_production', permissionKey: 'erp_production', label: 'Production Batches', href: '/admin/erp/production', icon: Layers },
  { key: 'qa_payroll', permissionKey: 'erp_payroll', label: 'Staff, Attendance & Salary', href: '/admin/erp/payroll', icon: Users },
  { key: 'qa_accounting', permissionKey: 'erp_accounting', label: 'Day Book & P&L', href: '/admin/erp/accounting', icon: Calculator },
  { key: 'qa_customers', permissionKey: 'crm_customers', label: 'Customer Directory', href: '/admin/crm/customers', icon: Users },
  { key: 'qa_wa_inbox', permissionKey: 'wa_inbox', label: 'Live Chat Inbox', href: '/admin/whatsapp', icon: MessageSquare },
  { key: 'qa_users', permissionKey: 'users', label: 'Team & Permissions', href: '/admin/users', icon: ShieldCheck },
];

export function AdminSidebar({
  userPhone = 'Admin',
  userRole = 'admin',
  isSuperAdmin = false,
  permissions,
  pendingApprovalsCount = 0,
}: AdminSidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');
  const [navMode, setNavMode] = useState<'daily' | 'all'>('all');

  const currentRole = normalizeRoleValue(userRole);
  const roleLabel = isSuperAdmin
    ? 'Super Admin'
    : ROLE_META[currentRole]?.shortLabel || userRole;

  const allowedSet = useMemo(() => {
    const list =
      permissions !== undefined
        ? permissions
        : getRoleDefaultPermissions(currentRole);
    return new Set<AdminModule>(list);
  }, [permissions, currentRole]);

  const navSections: SidebarSection[] = useMemo(() => {
    const itemByKey = new Map<string, SidebarLinkItem>();
    let hasAnyCrm = false;

    for (const group of PERMISSION_GROUPS) {
      for (const item of group.items) {
        if (!isSuperAdmin && !allowedSet.has(item.key)) continue;
        if (group.id === 'crm') hasAnyCrm = true;
        itemByKey.set(item.key, {
          key: item.key,
          label: item.label,
          href: item.href,
          icon: MODULE_ICON_MAP[item.key] || LayoutDashboard,
        });
      }
    }

    if (hasAnyCrm || isSuperAdmin) {
      itemByKey.set('crm_overview', {
        key: 'crm_overview',
        label: 'CRM Overview',
        href: '/admin/crm',
        icon: LayoutDashboard,
      });
    }

    if (isSuperAdmin || allowedSet.has('dashboard')) {
      itemByKey.set('approvals', {
        key: 'approvals',
        label: 'Director Approvals',
        href: '/admin/approvals',
        icon: ShieldCheck,
      });
    }

    if (isSuperAdmin) {
      itemByKey.set('users', {
        key: 'users',
        label: 'Team & Permissions',
        href: '/admin/users',
        icon: ShieldCheck,
      });
      itemByKey.set('master_data', {
        key: 'master_data',
        label: 'Data Reset & Sync',
        href: '/admin/master-data',
        icon: Database,
      });
    }

    const q = navSearch.trim().toLowerCase();
    const matchesQuery = (item: SidebarLinkItem, groupLabel: string, subName?: string) =>
      !q ||
      item.label.toLowerCase().includes(q) ||
      groupLabel.toLowerCase().includes(q) ||
      (subName ? subName.toLowerCase().includes(q) : false);

    return SIDEBAR_DEPARTMENTS.map((dept) => {
      const directLinks = (dept.directKeys || [])
        .map((k) => itemByKey.get(k))
        .filter((item): item is SidebarLinkItem => Boolean(item) && matchesQuery(item!, dept.label));

      const subGroups = (dept.subGroups || [])
        .map((sg) => {
          const links = sg.keys
            .map((k) => itemByKey.get(k))
            .filter(
              (item): item is SidebarLinkItem =>
                Boolean(item) && matchesQuery(item!, dept.label, sg.name)
            );
          return {
            name: sg.name,
            stageNumber: sg.stageNumber,
            links,
          };
        })
        .filter((sg) => sg.links.length > 0);

      const totalCount =
        directLinks.length + subGroups.reduce((sum, sg) => sum + sg.links.length, 0);

      return {
        id: dept.id,
        group: dept.label,
        icon: GROUP_ICON_MAP[dept.id] || LayoutDashboard,
        directLinks,
        subGroups,
        totalCount,
      };
    }).filter((sec) => sec.totalCount > 0);
  }, [allowedSet, isSuperAdmin, navSearch]);

  const quickAccessLinks = useMemo(
    () =>
      QUICK_ACCESS_ITEMS.filter(
        (item) => isSuperAdmin || allowedSet.has(item.permissionKey)
      ),
    [allowedSet, isSuperAdmin]
  );

  const isLinkActive = (href: string) => {
    const [targetPath, targetQuery] = href.split('?');
    if (targetQuery) {
      if (pathname !== targetPath) return false;
      const expected = new URLSearchParams(targetQuery);
      for (const [k, v] of Array.from(expected.entries())) {
        if (searchParams?.get(k) !== v) return false;
      }
      return true;
    }
    if (
      (targetPath === '/admin/erp/invoices' &&
        searchParams?.get('tab') === 'ledger') ||
      (targetPath === '/admin/erp/payables' &&
        searchParams?.get('tab') === 'purchase_invoices')
    ) {
      return false;
    }
    if (
      targetPath === '/admin' ||
      targetPath === '/admin/erp' ||
      targetPath === '/admin/crm' ||
      targetPath === '/admin/whatsapp'
    ) {
      return pathname === targetPath;
    }
    return pathname === targetPath || pathname.startsWith(`${targetPath}/`);
  };

  // Track expanded groups and nested cascade sub-groups
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    command: true,
    sales: false,
    crm: false,
    storefront: false,
    production: false,
    hr: false,
    admin_ops: false,
  });

  const [expandedSubGroups, setExpandedSubGroups] = useState<Record<string, boolean>>({});

  // Auto-expand the section & sub-group containing the current active route
  useEffect(() => {
    for (const sec of navSections) {
      const hasDirectActive = sec.directLinks.some((l) => isLinkActive(l.href));
      const activeSub = sec.subGroups.find((sg) =>
        sg.links.some((l) => isLinkActive(l.href))
      );
      if (hasDirectActive || activeSub) {
        setExpandedGroups((prev) => ({ ...prev, [sec.id]: true }));
        if (activeSub) {
          setExpandedSubGroups((prev) => ({
            ...prev,
            [`${sec.id}:${activeSub.name}`]: true,
          }));
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleSubGroup = (key: string) => {
    setExpandedSubGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const allExpanded = useMemo(
    () => navSections.length > 0 && navSections.every((s) => expandedGroups[s.id]),
    [navSections, expandedGroups]
  );

  const handleToggleAll = () => {
    const nextState = !allExpanded;
    const nextGroups: Record<string, boolean> = {};
    const nextSubs: Record<string, boolean> = {};
    for (const sec of navSections) {
      nextGroups[sec.id] = nextState;
      for (const sg of sec.subGroups) {
        nextSubs[`${sec.id}:${sg.name}`] = nextState;
      }
    }
    setExpandedGroups(nextGroups);
    setExpandedSubGroups(nextSubs);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B1120] text-white select-none">
      {/* Brand Header */}
      <div className="p-4 border-b border-white/10 flex items-center justify-between">
        <Link href="/admin" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-primary/20 border border-primary/40 flex items-center justify-center font-bold text-emerald-400 text-sm tracking-wider">
            T
          </div>
          <div>
            <div className="font-bold text-sm tracking-wide uppercase">
              TOLAND
            </div>
            <div className="text-[11px] text-slate-400 font-normal">
              Desk
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-slate-400 hover:text-white p-1"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Quick Module Filter & Daily / All Toggle */}
      <div className="px-3 pt-3 pb-2.5 border-b border-white/5 space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              placeholder="Find module..."
              className="w-full pl-8 pr-6 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
            />
            {navSearch && (
              <button
                type="button"
                onClick={() => setNavSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                title="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          {navMode === 'all' && (
            <button
              type="button"
              onClick={handleToggleAll}
              title={allExpanded ? 'Collapse all menus' : 'Expand all menus'}
              className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-white/5 border border-white/10 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setNavMode('all')}
            className={`py-1 rounded-md transition-colors cursor-pointer ${
              navMode === 'all'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Grouped Menus
          </button>
          <button
            type="button"
            onClick={() => setNavMode('daily')}
            className={`py-1 rounded-md transition-colors cursor-pointer ${
              navMode === 'daily'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Quick Access
          </button>
        </div>
      </div>

      {/* Navigation List (Flat Daily Mode OR Cascade All Mode) */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {navMode === 'daily' && !navSearch.trim() ? (
          <div className="space-y-1">
            {quickAccessLinks.map((link) => {
              const Icon = link.icon;
              const isActive = isLinkActive(link.href);
              return (
                <Link
                  key={link.key}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate flex-1">{link.label}</span>
                  {link.href === '/admin/approvals' && pendingApprovalsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black leading-none shrink-0">
                      {pendingApprovalsCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ) : navSections.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-slate-500">
            No matching modules found.
          </div>
        ) : (
          navSections.map((sec) => {
            const GroupIcon = sec.icon;
            const isSearching = navSearch.trim().length > 0;
            const hasActiveInside =
              sec.directLinks.some((l) => isLinkActive(l.href)) ||
              sec.subGroups.some((sg) => sg.links.some((l) => isLinkActive(l.href)));
            const isExpanded = isSearching || Boolean(expandedGroups[sec.id]);

            return (
              <div
                key={sec.id}
                className={`rounded-xl transition-colors ${
                  hasActiveInside ? 'bg-white/[0.04]' : ''
                }`}
              >
                {/* Top-Level Accordion Trigger */}
                <button
                  type="button"
                  onClick={() => toggleGroup(sec.id)}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left hover:bg-white/5 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <GroupIcon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        hasActiveInside
                          ? 'text-emerald-400'
                          : 'text-slate-400 group-hover:text-slate-200'
                      }`}
                    />
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wider truncate ${
                        hasActiveInside
                          ? 'text-emerald-300'
                          : 'text-slate-300 group-hover:text-white'
                      }`}
                    >
                      {sec.group}
                    </span>
                    {hasActiveInside && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-mono text-slate-500 bg-white/5 px-1.5 py-0.5 rounded">
                      {sec.totalCount}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                        isExpanded ? 'rotate-0' : '-rotate-90'
                      }`}
                    />
                  </div>
                </button>

                {/* Group Links + Cascade Sub-Groups */}
                {isExpanded && (
                  <div className="px-1.5 pb-2 pt-0.5 space-y-1">
                    {sec.directLinks.map((link) => {
                      const Icon = link.icon;
                      const isActive = isLinkActive(link.href);

                      return (
                        <Link
                          key={link.href}
                          href={link.href}
                          onClick={() => setMobileOpen(false)}
                          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all ${
                            isActive
                              ? 'bg-primary text-white font-semibold shadow-sm'
                              : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 font-medium'
                          }`}
                        >
                          {link.stepCode && (
                            <span
                              className={`text-[10px] font-mono font-bold px-1 rounded shrink-0 ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-white/5 text-slate-400'
                              }`}
                            >
                              {link.stepCode}
                            </span>
                          )}
                          <Icon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActive ? 'text-white' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{link.label}</span>
                        </Link>
                      );
                    })}

                    {/* Nested Cascade Sub-Dropdowns */}
                    {sec.subGroups.map((sg) => {
                      const subKey = `${sec.id}:${sg.name}`;
                      const subHasActive = sg.links.some((l) => isLinkActive(l.href));
                      const subOpen = isSearching || Boolean(expandedSubGroups[subKey]);

                      return (
                        <div
                          key={subKey}
                          className="mt-1 pl-2 border-l border-white/10 space-y-0.5"
                        >
                          <button
                            type="button"
                            onClick={() => toggleSubGroup(subKey)}
                            className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-left hover:bg-white/5 transition-colors cursor-pointer"
                          >
                            <span
                              className={`text-[11px] font-semibold flex items-center gap-1.5 truncate ${
                                subHasActive ? 'text-emerald-300' : 'text-slate-300'
                              }`}
                            >
                              {sg.stageNumber ? (
                                <span
                                  className={`w-4 h-4 rounded text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                                    subHasActive
                                      ? 'bg-emerald-500 text-[#0B1120]'
                                      : 'bg-white/10 text-emerald-300'
                                  }`}
                                >
                                  {sg.stageNumber}
                                </span>
                              ) : subOpen ? (
                                <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                              )}
                              <span className="truncate">{sg.name}</span>
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-[11px] font-mono text-slate-500">
                                {sg.links.length}
                              </span>
                              <ChevronDown
                                className={`w-3 h-3 text-slate-500 transition-transform ${
                                  subOpen ? 'rotate-0' : '-rotate-90'
                                }`}
                              />
                            </div>
                          </button>

                          {subOpen && (
                            <div className="pl-2 space-y-0.5 border-l border-emerald-500/20 ml-2">
                              {sg.links.map((link) => {
                                const Icon = link.icon;
                                const isActive = isLinkActive(link.href);

                                return (
                                  <Link
                                    key={link.href}
                                    href={link.href}
                                    onClick={() => setMobileOpen(false)}
                                    className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11.5px] transition-all ${
                                      isActive
                                        ? 'bg-primary text-white font-semibold shadow-sm'
                                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 font-medium'
                                    }`}
                                  >
                                    {link.stepCode && (
                                      <span
                                        className={`text-[10px] font-mono font-bold px-1 rounded shrink-0 ${
                                          isActive
                                            ? 'bg-white/20 text-white'
                                            : 'bg-white/5 text-slate-400'
                                        }`}
                                      >
                                        {link.stepCode}
                                      </span>
                                    )}
                                    <Icon
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        isActive ? 'text-white' : 'text-slate-400'
                                      }`}
                                    />
                                    <span className="truncate">{link.label}</span>
                                  </Link>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* External Quick Link */}
        <div className="pt-2 mt-2 border-t border-white/10">
          <Link
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:bg-white/5 hover:text-slate-100 transition-colors"
          >
            <span className="flex items-center gap-2">
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Live Storefront</span>
            </span>
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-white/10 text-slate-300 font-mono">
              Web
            </span>
          </Link>
        </div>
      </div>

      {/* User Footer Profile */}
      <div className="p-3.5 border-t border-white/10 bg-[#070B14] flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-full bg-emerald-600/30 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-bold text-xs shrink-0">
            {userPhone.slice(-2)}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-200 truncate">{userPhone}</p>
            <div className="flex items-center gap-1 text-[11px] text-slate-400 uppercase font-mono">
              <Shield className="w-2.5 h-2.5 text-emerald-400" />
              <span className="truncate">{roleLabel}</span>
            </div>
          </div>
        </div>

        <form action="/auth/signout" method="post">
          <button
            type="submit"
            title="Sign out of Admin ERP"
            className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top toggle bar */}
      <div className="lg:hidden bg-[#0B1120] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40 border-b border-white/10">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-primary/20 border border-primary/40 flex items-center justify-center font-bold text-emerald-400 text-xs">
            T
          </div>
          <span className="font-bold text-sm tracking-wide">TOLAND Desk</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="p-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl z-50">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 border-r border-white/10">
        {sidebarContent}
      </aside>
    </>
  );
}
