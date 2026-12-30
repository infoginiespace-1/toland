'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
  MessageSquare,
  Menu,
  X,
  LogOut,
  ExternalLink,
  Shield,
  Tag,
  Layers,
  Image as ImageIcon,
  RotateCcw,
  Star,
  Bot,
  Send,
  Settings,
  FileText,
  ShieldCheck,
  Search,
  UserCheck,
  Sliders,
} from 'lucide-react';
import {
  ROLE_META,
  type AdminModule,
  type AppRole,
} from '@/lib/rbac';

interface FlatNavLink {
  key: string;
  permissionKey: AdminModule;
  label: string;
  href: string;
  icon: any;
}

interface FlatNavSection {
  id: string;
  label: string;
  items: FlatNavLink[];
}

const FLAT_NAV_SECTIONS: FlatNavSection[] = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      { key: 'dashboard', permissionKey: 'dashboard', label: 'Dashboard', href: '/admin', icon: LayoutDashboard },
    ],
  },
  {
    id: 'catalog',
    label: 'Catalog & Content',
    items: [
      { key: 'products', permissionKey: 'products', label: 'Products & Stock', href: '/admin/products', icon: Package },
      { key: 'categories', permissionKey: 'categories', label: 'Categories', href: '/admin/categories', icon: Layers },
      { key: 'banners', permissionKey: 'banners', label: 'Hero Banners', href: '/admin/banners', icon: ImageIcon },
      { key: 'reviews', permissionKey: 'reviews', label: 'Customer Reviews', href: '/admin/reviews', icon: Star },
    ],
  },
  {
    id: 'sales',
    label: 'Sales & Customers',
    items: [
      { key: 'orders', permissionKey: 'orders', label: 'Online Orders', href: '/admin/orders', icon: ShoppingBag },
      { key: 'returns', permissionKey: 'returns', label: 'Returns & Exchanges', href: '/admin/returns', icon: RotateCcw },
      { key: 'coupons', permissionKey: 'coupons', label: 'Discount Coupons', href: '/admin/coupons', icon: Tag },
      { key: 'customers', permissionKey: 'customers', label: 'Customers', href: '/admin/customers', icon: UserCheck },
    ],
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp & AI',
    items: [
      { key: 'wa_inbox', permissionKey: 'wa_inbox', label: 'Live Chat Inbox', href: '/admin/whatsapp', icon: MessageSquare },
      { key: 'wa_templates', permissionKey: 'wa_templates', label: 'Templates', href: '/admin/whatsapp/templates', icon: FileText },
      { key: 'wa_campaigns', permissionKey: 'wa_campaigns', label: 'Campaigns', href: '/admin/whatsapp/campaigns', icon: Send },
      { key: 'wa_autoreplies', permissionKey: 'wa_autoreplies', label: 'Auto-Replies', href: '/admin/whatsapp/auto-replies', icon: Bot },
      { key: 'wa_settings', permissionKey: 'wa_settings', label: 'WhatsApp Setup', href: '/admin/whatsapp/settings', icon: Settings },
    ],
  },
  {
    id: 'admin',
    label: 'Settings & Team',
    items: [
      { key: 'store_settings', permissionKey: 'dashboard', label: 'Store Settings', href: '/admin/settings', icon: Sliders },
      { key: 'users', permissionKey: 'users', label: 'Users & Roles', href: '/admin/users', icon: ShieldCheck },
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

export function AdminSidebar({
  userPhone = 'Admin',
  userRole = 'admin',
  isSuperAdmin = false,
  permissions,
}: AdminSidebarProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');

  const allowedSet = useMemo(() => {
    if (isSuperAdmin) {
      return new Set<AdminModule>(
        FLAT_NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.permissionKey))
      );
    }
    return new Set<AdminModule>(permissions || []);
  }, [isSuperAdmin, permissions]);

  const roleLabel = isSuperAdmin
    ? 'Super Admin'
    : ROLE_META[userRole as AppRole]?.label || userRole;

  const visibleSections = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    return FLAT_NAV_SECTIONS.map((sec) => ({
      ...sec,
      items: sec.items.filter((item) => {
        const hasPerm = isSuperAdmin || allowedSet.has(item.permissionKey);
        if (!hasPerm) return false;
        if (!q) return true;
        return (
          item.label.toLowerCase().includes(q) ||
          sec.label.toLowerCase().includes(q)
        );
      }),
    })).filter((sec) => sec.items.length > 0);
  }, [allowedSet, isSuperAdmin, navSearch]);

  const isLinkActive = (href: string) => {
    if (href === '/admin' || href === '/admin/whatsapp') {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(`${href}/`);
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
            <div className="font-bold text-sm tracking-wide uppercase">TOLAND</div>
            <div className="text-[11px] text-slate-400 font-normal">Storefront Admin</div>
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

      {/* Quick Filter */}
      <div className="px-3 pt-3 pb-2 border-b border-white/5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder="Find page..."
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
      </div>

      {/* Flat Direct Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {visibleSections.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-slate-500">
            No matching pages found.
          </div>
        ) : (
          visibleSections.map((sec) => (
            <div key={sec.id} className="space-y-1">
              <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {sec.label}
              </div>
              {sec.items.map((item) => {
                const Icon = item.icon;
                const active = isLinkActive(item.href);
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))
        )}

        {/* External Quick Link */}
        <div className="pt-2 border-t border-white/10">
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
            title="Sign out of Admin"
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
      <div className="lg:hidden bg-[#0B1120] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40 border-b border-white/10">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-primary/20 border border-primary/40 flex items-center justify-center font-bold text-emerald-400 text-xs">
            T
          </div>
          <span className="font-bold text-sm tracking-wide">TOLAND Admin</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="p-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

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

      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 border-r border-white/10">
        {sidebarContent}
      </aside>
    </>
  );
}
