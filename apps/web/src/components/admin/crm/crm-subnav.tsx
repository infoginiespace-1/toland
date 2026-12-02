'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Contact,
  CalendarClock,
  Users,
  Activity,
  ArrowRight,
  MapPin,
} from 'lucide-react';
import { AdminModule } from '@/lib/rbac';

interface CrmSubNavProps {
  permissions: AdminModule[];
  isSuperAdmin?: boolean;
}

const CRM_STEPS: Array<{
  key?: AdminModule;
  step?: string;
  href: string;
  label: string;
  icon: any;
  exact?: boolean;
}> = [
  { href: '/admin/crm', label: 'CRM Overview', icon: LayoutDashboard, exact: true },
  { key: 'crm_leads', step: '1', href: '/admin/crm/leads', label: 'B2B Leads Pipeline', icon: Contact },
  { key: 'crm_field_sales', step: '2', href: '/admin/crm/field-sales', label: 'Field Sales & Beats', icon: MapPin },
  { key: 'crm_followups', step: '3', href: '/admin/crm/followups', label: 'Follow-ups', icon: CalendarClock },
  { key: 'crm_customers', step: '4', href: '/admin/crm/customers', label: 'Customer Directory', icon: Users },
  { key: 'crm_activities', step: '5', href: '/admin/crm/activities', label: 'Activity Feed', icon: Activity },
];

export function CrmSubNav({ permissions, isSuperAdmin = false }: CrmSubNavProps) {
  const pathname = usePathname() || '/admin/crm';
  const permSet = new Set(permissions);

  const visibleTabs = CRM_STEPS.filter(
    (tab) => !tab.key || isSuperAdmin || permSet.has(tab.key)
  );

  if (visibleTabs.length <= 1) return null;

  return (
    <nav
      aria-label="CRM and B2B Pipeline workflow"
      className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs"
    >
      {visibleTabs.map((tab, idx) => {
        const isActive = tab.exact
          ? pathname === tab.href
          : pathname.startsWith(tab.href);
        const Icon = tab.icon;
        return (
          <React.Fragment key={tab.href}>
            <Link
              href={tab.href}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-semibold whitespace-nowrap transition-colors ${
                isActive
                  ? 'bg-[#14532D] text-white shadow-sm'
                  : 'bg-white border border-[#CFE0D5] text-slate-700 hover:border-[#14532D] hover:bg-[#F0F7F2]/60'
              }`}
            >
              {tab.step && (
                <span
                  className={`text-[10px] font-mono font-bold px-1 rounded ${
                    isActive ? 'bg-white/20 text-white' : 'bg-[#F0F7F2] text-[#14532D]'
                  }`}
                >
                  {tab.step}
                </span>
              )}
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#14532D]'}`} />
              <span>{tab.label}</span>
            </Link>
            {idx < visibleTabs.length - 1 && (
              <ArrowRight className="w-3 h-3 text-slate-300 shrink-0" />
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
