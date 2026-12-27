import {
  ERP_STAGE_ORDER,
  COMMAND_PERMISSION_ITEMS,
  STOREFRONT_PERMISSION_ITEMS,
  ERP_PERMISSION_ITEMS,
  CRM_PERMISSION_ITEMS,
  WHATSAPP_PERMISSION_ITEMS,
  getSequentialErpSteps,
} from './rbac-sequence.mjs';

export type AppRole =
  | 'customer'
  | 'staff'
  | 'erp_manager'
  | 'sales_crm'
  | 'marketing'
  | 'field_sales'
  | 'admin';

export type AdminModule =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'banners'
  | 'reviews'
  | 'coupons'
  | 'orders'
  | 'returns'
  | 'erp_overview'
  | 'erp_raw_materials'
  | 'erp_suppliers'
  | 'erp_boms'
  | 'erp_purchase_orders'
  | 'erp_production'
  | 'erp_stock_ledger'
  | 'erp_b2b_tiers'
  | 'erp_qc'
  | 'erp_job_work'
  | 'erp_wholesale'
  | 'erp_payroll'
  | 'erp_invoices'
  | 'erp_fabric_rolls'
  | 'erp_warehouse_bins'
  | 'erp_costing'
  | 'erp_transporters'
  | 'erp_washing_recipes'
  | 'erp_machines'
  | 'erp_bundles'
  | 'erp_tech_packs'
  | 'erp_expenses'
  | 'erp_sales_analytics'
  | 'erp_marketplaces'
  | 'erp_accounting'
  | 'erp_cash_bank'
  | 'erp_payables'
  | 'erp_gst_reports'
  | 'crm_customers'
  | 'crm_leads'
  | 'crm_field_sales'
  | 'crm_followups'
  | 'crm_activities'
  | 'wa_inbox'
  | 'wa_templates'
  | 'wa_campaigns'
  | 'wa_autoreplies'
  | 'wa_settings'
  | 'users';

export const SOLE_SUPER_ADMIN_LAST10 = '8797186001';
export const SOLE_SUPER_ADMIN_PHONE = '+918797186001';

export interface CompanyDirector {
  key: 'shubhjeet' | 'abhay' | 'sonu';
  name: string;
  phone10: string;
  phone: string;
  email: string;
  title: string;
}

export const COMPANY_DIRECTORS: CompanyDirector[] = [
  {
    key: 'shubhjeet',
    name: 'Shubhjeet Kumar',
    phone10: '9798380676',
    phone: '+919798380676',
    email: '9798380676@phone.toland.in',
    title: 'Director',
  },
  {
    key: 'abhay',
    name: 'Abhay Sharma',
    phone10: '7061525545',
    phone: '+917061525545',
    email: '7061525545@phone.toland.in',
    title: 'Director',
  },
  {
    key: 'sonu',
    name: 'Sonu Kumar',
    phone10: '9162068721',
    phone: '+919162068721',
    email: '9162068721@phone.toland.in',
    title: 'Director',
  },
];

export const COPILOT_AUTHORIZED_LAST10: string[] = [
  SOLE_SUPER_ADMIN_LAST10,
  '9798380676',
  '7061525545',
  '9162068721',
];
export const PRIMARY_SUPER_ADMIN_EMAIL = '8797186001@phone.toland.in';
export const SUPER_ADMIN_EMAILS = [PRIMARY_SUPER_ADMIN_EMAIL];
export const PROTECTED_OWNER_PHONES: string[] = [
  '+918797186001',
  '918797186001',
  '8797186001',
];

function extractPhoneLast10(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

export const ALL_ROLES: AppRole[] = [
  'admin',
  'erp_manager',
  'sales_crm',
  'field_sales',
  'marketing',
  'staff',
  'customer',
];

export const TEAM_ROLES: AppRole[] = [
  'admin',
  'erp_manager',
  'sales_crm',
  'field_sales',
  'marketing',
  'staff',
];

export interface PermissionTabMeta {
  key: AdminModule;
  label: string;
  href: string;
  description: string;
  subGroup?: string;
}

export interface PermissionGroupMeta {
  id: 'command' | 'storefront' | 'erp' | 'crm' | 'whatsapp';
  label: string;
  description: string;
  items: PermissionTabMeta[];
}

export interface ErpSequentialStep extends PermissionTabMeta {
  stageNumber: number;
  stageTitle: string;
  stepNumberInStage: number;
  stepCode: string;
}

export { ERP_STAGE_ORDER };

export const ERP_SEQUENTIAL_STEPS: ErpSequentialStep[] = getSequentialErpSteps() as ErpSequentialStep[];

export const PERMISSION_GROUPS: PermissionGroupMeta[] = [
  {
    id: 'command',
    label: 'Overview',
    description: 'Executive overview & sales reports',
    items: COMMAND_PERMISSION_ITEMS as PermissionTabMeta[],
  },
  {
    id: 'storefront',
    label: 'Storefront',
    description: 'Products, categories, banners, coupons, orders & returns',
    items: STOREFRONT_PERMISSION_ITEMS as PermissionTabMeta[],
  },
  {
    id: 'erp',
    label: 'Factory & ERP',
    description: '1. Materials → 2. Design → 3. Production → 4. B2B → 5. Accounts & Staff',
    items: ERP_PERMISSION_ITEMS as PermissionTabMeta[],
  },
  {
    id: 'crm',
    label: 'Sales & CRM',
    description: 'Leads, field sales, follow-ups & customers',
    items: CRM_PERMISSION_ITEMS as PermissionTabMeta[],
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    description: 'Inbox, templates, campaigns & auto-reply',
    items: WHATSAPP_PERMISSION_ITEMS as PermissionTabMeta[],
  },
];

export const ALL_GRANULAR_PERMISSIONS: AdminModule[] = PERMISSION_GROUPS.flatMap(
  (g) => g.items.map((item) => item.key)
);

export const ROLE_META: Record<
  AppRole,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
    modules: AdminModule[];
  }
> = {
  admin: {
    label: 'Admin',
    shortLabel: 'Admin',
    description: 'Full operational access across Storefront, ERP, CRM & WhatsApp (Only Super Admin manages Users/Roles).',
    badgeClass: 'bg-[#14532D] text-white border-[#14532D]',
    modules: [...ALL_GRANULAR_PERMISSIONS],
  },
  erp_manager: {
    label: 'ERP & Factory Manager',
    shortLabel: 'ERP Mgr',
    description: 'Manages Raw Materials, Suppliers, BOMs, Purchase Orders, Production Runs & Catalog SKUs.',
    badgeClass: 'bg-[#F0F7F2] text-[#14532D] border-[#CFE0D5]',
    modules: [
      'dashboard',
      'products',
      'categories',
      'erp_overview',
      'erp_raw_materials',
      'erp_suppliers',
      'erp_boms',
      'erp_purchase_orders',
      'erp_production',
      'erp_stock_ledger',
      'erp_b2b_tiers',
      'erp_qc',
      'erp_job_work',
      'erp_payroll',
      'erp_wholesale',
      'erp_invoices',
      'erp_fabric_rolls',
      'erp_warehouse_bins',
      'erp_costing',
      'erp_transporters',
      'erp_washing_recipes',
      'erp_machines',
      'erp_bundles',
      'erp_tech_packs',
      'erp_expenses',
      'erp_sales_analytics',
      'erp_marketplaces',
      'erp_accounting',
      'erp_cash_bank',
      'erp_payables',
      'erp_gst_reports',
    ],
  },
  sales_crm: {
    label: 'Sales, Orders & CRM',
    shortLabel: 'Sales/CRM',
    description: 'Handles Orders, Shipments, Returns, CRM Customers, B2B Leads & WhatsApp Live Inbox.',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    modules: [
      'dashboard',
      'orders',
      'returns',
      'erp_b2b_tiers',
      'erp_wholesale',
      'erp_sales_analytics',
      'erp_marketplaces',
      'crm_customers',
      'crm_leads',
      'crm_field_sales',
      'crm_followups',
      'crm_activities',
      'wa_inbox',
    ],
  },
  field_sales: {
    label: 'Field Sales Rep',
    shortLabel: 'Field Rep',
    description: 'Market beat visits, shop check-ins, sample gaddi tracking, quick B2B booking, vasooli & TA/DA claims.',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    modules: [
      'dashboard',
      'crm_field_sales',
      'crm_leads',
      'crm_followups',
      'erp_b2b_tiers',
    ],
  },
  marketing: {
    label: 'Catalog & WhatsApp Marketing',
    shortLabel: 'Marketing',
    description: 'Manages Products, Banners, Coupons, Reviews & WhatsApp Broadcasts/Auto-Replies.',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    modules: [
      'dashboard',
      'products',
      'categories',
      'banners',
      'reviews',
      'coupons',
      'wa_inbox',
      'wa_templates',
      'wa_campaigns',
      'wa_autoreplies',
    ],
  },
  staff: {
    label: 'Operations Staff',
    shortLabel: 'Staff',
    description: 'Day-to-day Order processing, Returns, Customer Directory & WhatsApp Inbox.',
    badgeClass: 'bg-slate-200 text-slate-800 border-slate-300',
    modules: [
      'dashboard',
      'orders',
      'returns',
      'crm_customers',
      'crm_followups',
      'wa_inbox',
    ],
  },
  customer: {
    label: 'Customer',
    shortLabel: 'Customer',
    description: 'Standard storefront buyer account with no Admin ERP access.',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    modules: [],
  },
};

export interface UserAuthLike {
  email?: string | null;
  phone?: string | null;
  app_metadata?: Record<string, any> | null;
  user_metadata?: Record<string, any> | null;
}

export function normalizeRoleValue(raw?: string | null): AppRole {
  const val = String(raw || '').trim().toLowerCase() as AppRole;
  if (ALL_ROLES.includes(val)) return val;
  return 'customer';
}

export function isPrimarySuperAdmin(
  user?: {
    email?: string | null;
    phone?: string | null;
    app_metadata?: Record<string, any> | null;
    user_metadata?: Record<string, any> | null;
  } | null
): boolean {
  if (!user) return false;
  const email = (user.email || '').trim().toLowerCase();
  if (email && SUPER_ADMIN_EMAILS.some((e) => e.toLowerCase() === email)) {
    return true;
  }
  const phoneLast10 = extractPhoneLast10(
    user.phone || user.user_metadata?.phone || user.app_metadata?.phone
  );
  return phoneLast10 === SOLE_SUPER_ADMIN_LAST10;
}

export function resolveUserRole(user?: UserAuthLike | null): AppRole {
  if (!user) return 'customer';
  if (isPrimarySuperAdmin(user)) return 'admin';
  return normalizeRoleValue(user.app_metadata?.role || user.user_metadata?.role);
}

export function isTeamRole(role: AppRole): boolean {
  return TEAM_ROLES.includes(role);
}

export function sanitizePermissionList(list: unknown): AdminModule[] | null {
  if (!Array.isArray(list)) return null;
  const validSet = new Set<AdminModule>(ALL_GRANULAR_PERMISSIONS);
  const cleaned: AdminModule[] = [];
  for (const item of list) {
    const key = String(item || '').trim() as AdminModule;
    if (validSet.has(key) && !cleaned.includes(key)) {
      cleaned.push(key);
    }
  }
  return cleaned;
}

export function getRoleDefaultPermissions(role: AppRole): AdminModule[] {
  return [...(ROLE_META[role]?.modules || [])];
}

export function resolveUserPermissions(
  user?: UserAuthLike | null,
  explicitCustomPermissions?: unknown
): AdminModule[] {
  if (!user) return [];
  if (isPrimarySuperAdmin(user)) {
    return [...ALL_GRANULAR_PERMISSIONS, 'users'];
  }
  const role = resolveUserRole(user);
  if (!isTeamRole(role)) return [];

  const rawCustom =
    explicitCustomPermissions !== undefined
      ? explicitCustomPermissions
      : user.app_metadata?.permissions;

  const custom = sanitizePermissionList(rawCustom);
  if (custom !== null) {
    return custom;
  }
  return getRoleDefaultPermissions(role);
}

export function hasCustomPermissionOverride(
  role: AppRole,
  permissions: AdminModule[]
): boolean {
  const defaults = getRoleDefaultPermissions(role);
  if (defaults.length !== permissions.length) return true;
  const defSet = new Set(defaults);
  return permissions.some((p) => !defSet.has(p));
}

export function hasUserPermission(
  user: UserAuthLike | null | undefined,
  required: AdminModule | AdminModule[],
  explicitCustomPermissions?: unknown
): boolean {
  if (!user) return false;
  if (isPrimarySuperAdmin(user)) return true;

  const requiredList = Array.isArray(required) ? required : [required];
  if (requiredList.includes('users') && requiredList.length === 1) {
    return false;
  }

  const perms = resolveUserPermissions(user, explicitCustomPermissions);
  return requiredList.some((r) => perms.includes(r));
}

export function hasModuleAccess(role: AppRole, mod: AdminModule): boolean {
  return ROLE_META[role]?.modules.includes(mod) ?? false;
}

export function requiredModuleForAdminPath(pathname: string): AdminModule {
  if (pathname.startsWith('/admin/users')) return 'users';
  if (pathname.startsWith('/admin/products')) return 'products';
  if (pathname.startsWith('/admin/categories')) return 'categories';
  if (pathname.startsWith('/admin/banners')) return 'banners';
  if (pathname.startsWith('/admin/reviews')) return 'reviews';
  if (pathname.startsWith('/admin/coupons')) return 'coupons';
  if (pathname.startsWith('/admin/orders')) return 'orders';
  if (pathname.startsWith('/admin/returns')) return 'returns';

  if (pathname.startsWith('/admin/erp/raw-materials')) return 'erp_raw_materials';
  if (pathname.startsWith('/admin/erp/suppliers')) return 'erp_suppliers';
  if (pathname.startsWith('/admin/erp/boms')) return 'erp_boms';
  if (pathname.startsWith('/admin/erp/purchase-orders')) return 'erp_purchase_orders';
  if (pathname.startsWith('/admin/erp/production')) return 'erp_production';
  if (pathname.startsWith('/admin/erp/stock-ledger')) return 'erp_stock_ledger';
  if (pathname.startsWith('/admin/erp/b2b-tiers')) return 'erp_b2b_tiers';
  if (pathname.startsWith('/admin/erp/qc')) return 'erp_qc';
  if (pathname.startsWith('/admin/erp/job-work')) return 'erp_job_work';
  if (pathname.startsWith('/admin/erp/payroll')) return 'erp_payroll';
  if (pathname.startsWith('/admin/erp/wholesale')) return 'erp_wholesale';
  if (pathname.startsWith('/admin/erp/invoices')) return 'erp_invoices';
  if (pathname.startsWith('/admin/erp/fabric-rolls')) return 'erp_fabric_rolls';
  if (pathname.startsWith('/admin/erp/warehouse-bins')) return 'erp_warehouse_bins';
  if (pathname.startsWith('/admin/erp/costing')) return 'erp_costing';
  if (pathname.startsWith('/admin/erp/transporters')) return 'erp_transporters';
  if (pathname.startsWith('/admin/erp/washing-recipes')) return 'erp_washing_recipes';
  if (pathname.startsWith('/admin/erp/machines')) return 'erp_machines';
  if (pathname.startsWith('/admin/erp/bundles')) return 'erp_bundles';
  if (pathname.startsWith('/admin/erp/tech-packs')) return 'erp_tech_packs';
  if (pathname.startsWith('/admin/erp/expenses')) return 'erp_expenses';
  if (pathname.startsWith('/admin/erp/sales-analytics')) return 'erp_sales_analytics';
  if (pathname.startsWith('/admin/erp/marketplaces')) return 'erp_marketplaces';
  if (pathname.startsWith('/admin/erp/accounting')) return 'erp_accounting';
  if (pathname.startsWith('/admin/erp/cash-bank')) return 'erp_cash_bank';
  if (pathname.startsWith('/admin/erp/payables')) return 'erp_payables';
  if (pathname.startsWith('/admin/erp/gst-reports')) return 'erp_gst_reports';
  if (pathname.startsWith('/admin/erp')) return 'erp_overview';

  if (pathname.startsWith('/admin/crm/customers')) return 'crm_customers';
  if (pathname.startsWith('/admin/crm/field-sales')) return 'crm_field_sales';
  if (pathname.startsWith('/admin/crm/leads')) return 'crm_leads';
  if (pathname.startsWith('/admin/crm/followups')) return 'crm_followups';
  if (pathname.startsWith('/admin/crm/activities')) return 'crm_activities';
  if (pathname.startsWith('/admin/crm')) return 'crm_leads';

  if (pathname.startsWith('/admin/whatsapp/templates')) return 'wa_templates';
  if (pathname.startsWith('/admin/whatsapp/campaigns')) return 'wa_campaigns';
  if (pathname.startsWith('/admin/whatsapp/auto-replies')) return 'wa_autoreplies';
  if (pathname.startsWith('/admin/whatsapp/settings')) return 'wa_settings';
  if (pathname.startsWith('/admin/whatsapp')) return 'wa_inbox';

  return 'dashboard';
}

export function requiredModulesForAdminPath(pathname: string): AdminModule[] {
  if (pathname === '/admin/crm' || pathname === '/admin/crm/') {
    return ['crm_leads', 'crm_field_sales', 'crm_followups', 'crm_customers', 'crm_activities'];
  }
  if (pathname === '/admin/erp' || pathname === '/admin/erp/') {
    return ALL_GRANULAR_PERMISSIONS.filter((k) => k.startsWith('erp_'));
  }
  return [requiredModuleForAdminPath(pathname)];
}

export function getFirstAllowedAdminPath(
  user?: UserAuthLike | null,
  explicitCustomPermissions?: unknown
): string | null {
  if (!user) return null;
  if (isPrimarySuperAdmin(user)) return '/admin';
  const perms = resolveUserPermissions(user, explicitCustomPermissions);
  for (const group of PERMISSION_GROUPS) {
    for (const item of group.items) {
      if (perms.includes(item.key)) {
        return item.href;
      }
    }
  }
  return null;
}

export function canUserAccessAdminPath(
  user: UserAuthLike | null | undefined,
  pathname: string,
  explicitCustomPermissions?: unknown
): boolean {
  if (!user) return false;
  if (isPrimarySuperAdmin(user)) return true;
  if (!isTeamRole(resolveUserRole(user))) return false;
  const required = requiredModulesForAdminPath(pathname);
  return hasUserPermission(user, required, explicitCustomPermissions);
}

export function canRoleAccessPath(
  role: AppRole,
  pathname: string,
  user?: UserAuthLike | null
): boolean {
  if (user) return canUserAccessAdminPath(user, pathname);
  if (!isTeamRole(role)) return false;
  const required = requiredModuleForAdminPath(pathname);
  if (required === 'users') return false;
  return hasModuleAccess(role, required);
}

export function isProtectedOwner(email?: string | null, phone?: string | null): boolean {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (cleanEmail === PRIMARY_SUPER_ADMIN_EMAIL) return true;
  return extractPhoneLast10(phone) === SOLE_SUPER_ADMIN_LAST10;
}

export function isCopilotAuthorizedPhone(phone?: string | null): boolean {
  const last10 = extractPhoneLast10(phone);
  if (!last10) return false;
  return COPILOT_AUTHORIZED_LAST10.includes(last10);
}

export function getDirectorForUser(user?: UserAuthLike | null): CompanyDirector | null {
  if (!user) return null;
  const last10 = extractPhoneLast10(user.phone);
  const email = (user.email || '').trim().toLowerCase();
  return (
    COMPANY_DIRECTORS.find(
      (d) => (last10 && d.phone10 === last10) || (email && d.email === email)
    ) || null
  );
}

export function isDirectorUser(user?: UserAuthLike | null): boolean {
  return Boolean(getDirectorForUser(user));
}
