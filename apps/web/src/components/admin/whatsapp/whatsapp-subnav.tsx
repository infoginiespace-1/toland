'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  MessageSquare,
  Bot,
  Radio,
  FileSpreadsheet,
  Sliders,
} from 'lucide-react';

interface WhatsAppSubNavProps {
  templatesCount?: number;
}

const WHATSAPP_TABS = [
  { step: '1', href: '/admin/whatsapp', label: 'Live Inbox & Bridge', icon: MessageSquare, exact: true },
  { step: '2', href: '/admin/whatsapp/templates', label: 'Templates', icon: FileSpreadsheet, showTemplateCount: true },
  { step: '3', href: '/admin/whatsapp/campaigns', label: 'Broadcast Campaigns', icon: Radio },
  { step: '4', href: '/admin/whatsapp/auto-replies', label: 'Auto-Reply Bot', icon: Bot },
  { step: '5', href: '/admin/whatsapp/settings', label: 'Anti-Ban Engine', icon: Sliders },
];

export function WhatsAppSubNav({ templatesCount }: WhatsAppSubNavProps) {
  const pathname = usePathname() || '/admin/whatsapp';

  return (
    <nav
      aria-label="WhatsApp and Engagement sections"
      className="flex items-center gap-2 overflow-x-auto pb-1 text-xs"
    >
      {WHATSAPP_TABS.map((tab) => {
        const isActive = tab.exact
          ? pathname === tab.href
          : pathname.startsWith(tab.href);
        const Icon = tab.icon;
        const label =
          tab.showTemplateCount && typeof templatesCount === 'number'
            ? `${tab.label} (${templatesCount})`
            : tab.label;

        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-semibold whitespace-nowrap transition-colors ${
              isActive
                ? 'bg-[#14532D] text-white shadow-sm'
                : 'bg-white border border-[#CFE0D5] text-slate-700 hover:border-[#14532D] hover:bg-[#F0F7F2]/60'
            }`}
          >
            <span
              className={`text-[10px] font-mono font-bold px-1 rounded ${
                isActive ? 'bg-white/20 text-white' : 'bg-[#F0F7F2] text-[#14532D]'
              }`}
            >
              {tab.step}
            </span>
            <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#14532D]'}`} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
