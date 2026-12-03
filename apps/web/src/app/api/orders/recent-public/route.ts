import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

function anonymizeName(fullName: string | null | undefined): string {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TOLAND Customer';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1].charAt(0).toUpperCase()}.`;
}

function formatRelativeTime(isoDate: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins} mins ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? 'hr' : 'hrs'} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export async function GET() {
  try {
    const supabase = createAdminClient() as any;

    const { data: orders, error } = await supabase
      .from('orders')
      .select(`
        id,
        customer_name,
        shipping_address,
        status,
        created_at,
        items:order_items(product_name, size)
      `)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .limit(10);

    if (error || !orders) {
      return NextResponse.json({ purchases: [] });
    }

    const purchases = orders
      .map((order: any) => {
        const firstItem = Array.isArray(order.items) ? order.items[0] : null;
        if (!firstItem?.product_name) return null;
        const addr = order.shipping_address || {};
        return {
          name: anonymizeName(order.customer_name),
          city: String(addr.city || 'India').trim(),
          state: String(addr.state || '').trim(),
          item: String(firstItem.product_name).trim(),
          size: String(firstItem.size || '32').trim(),
          timeAgo: formatRelativeTime(order.created_at),
        };
      })
      .filter(Boolean);

    return NextResponse.json({ purchases });
  } catch {
    return NextResponse.json({ purchases: [] });
  }
}
