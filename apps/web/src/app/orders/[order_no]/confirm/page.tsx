import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  CheckCircle2,
  Package,
  Truck,
  ShieldCheck,
  ArrowRight,
  Phone,
  Clock,
  Sparkles,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

interface ConfirmPageProps {
  params: {
    order_no: string;
  };
}

export default async function CodConfirmPage({ params }: ConfirmPageProps) {
  const { order_no } = params;
  const supabase = createAdminClient();

  const { data: order } = (await (supabase.from('orders') as any)
    .select(`
      *,
      items:order_items (
        qty,
        price,
        variant:product_variants (
          size,
          product:products (
            name,
            slug
          )
        )
      )
    `)
    .eq('order_no', order_no)
    .single()) as any;

  if (!order) {
    notFound();
  }

  // Automatically mark order as verified in DB if not already stamped
  const currentNotes = order.notes || '';
  let isAlreadyVerified = currentNotes.includes('[COD Verified]');

  if (!isAlreadyVerified) {
    const nowIso = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
    const updatedNotes = `${currentNotes} [COD Verified by Customer at ${nowIso}]`.trim();

    await (supabase.from('orders') as any)
      .update({ notes: updatedNotes, updated_at: new Date().toISOString() })
      .eq('id', order.id);

    await (supabase.from('order_status_history') as any).insert({
      order_id: order.id,
      status: 'confirmed',
      note: `COD Order verified for factory dispatch at ${nowIso}`,
    });

    isAlreadyVerified = true;
  }

  return (
    <div className="min-h-screen bg-[#F0F7F2]/50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-xl mx-auto space-y-6">
        {/* Verification Success Card */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#CFE0D5] shadow-xl text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner animate-bounce duration-1000">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-200">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>COD Verification Complete</span>
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-text">
              Order Verified For Dispatch!
            </h1>
            <p className="text-xs sm:text-sm text-muted max-w-md mx-auto">
              Namaste <span className="font-bold text-text">{order.customer_name}</span>! Aapka Cash On Delivery order confirm ho gaya hai.
            </p>
          </div>

          {/* Order Snapshot Box */}
          <div className="rounded-2xl bg-[#F0F7F2] border border-[#CFE0D5] p-4 text-left space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[#CFE0D5]/60 text-xs">
              <span className="text-muted font-bold uppercase tracking-wider text-[10px]">
                Order Reference
              </span>
              <span className="font-mono font-black text-primary">#{order.order_no}</span>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-muted">Total Payable on Delivery:</span>
              <span className="font-mono font-black text-base text-text">
                ₹{Number(order.total).toLocaleString('en-IN')}
              </span>
            </div>

            <div className="text-xs space-y-1 pt-1 border-t border-[#CFE0D5]/60">
              <span className="text-muted block text-[10px] uppercase font-bold">Delivery Address:</span>
              <p className="font-medium text-text leading-relaxed">
                {order.address_line1}, {order.city}, {order.state} - {order.pincode}
              </p>
            </div>
          </div>

          {/* Factory Timeline */}
          <div className="space-y-3 text-left pt-2">
            <h4 className="text-xs font-bold text-text uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span>What Happens Next (Direct Factory Dispatch):</span>
            </h4>

            <div className="space-y-2 text-xs">
              <div className="flex items-start gap-3 p-3 rounded-xl bg-white border border-[#CFE0D5]">
                <Package className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-text block">1. Inspection & Packing (Sheikhpura Unit)</span>
                  <p className="text-muted text-[11px]">
                    Aapki jeans quality check aur packaging stage par hai.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-xl bg-white border border-[#CFE0D5]">
                <Truck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-text block">2. 24-Hour Express Dispatch</span>
                  <p className="text-muted text-[11px]">
                    Courier dispatch hote hi live AWB tracking link aapke WhatsApp par send ho jayegi.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4 border-t border-[#CFE0D5]">
            <Link
              href={`/track-order?q=${order.order_no}`}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-primary hover:bg-accent text-white font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <span>Track Order Status</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href={`https://wa.me/918797186001?text=${encodeURIComponent(
                `Namaste TOLAND Team! I verified my COD order #${order.order_no}. Please confirm expected dispatch date.`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto px-5 py-3 rounded-xl border border-success/30 bg-success/10 text-success hover:bg-success/20 font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Phone className="w-4 h-4" />
              <span>WhatsApp Factory Desk</span>
            </a>
          </div>
        </div>

        {/* Brand Promise Banner */}
        <div className="text-center text-xs text-muted space-y-1">
          <p className="flex items-center justify-center gap-1 font-semibold text-text">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>TOLAND DENIM & APPAREL · 100% Factory Direct Quality</span>
          </p>
          <p className="text-[11px]">
            Manufactured in Sheikhpura, Bihar · 7-Day Easy Doorstep Return & Size Exchange
          </p>
        </div>
      </div>
    </div>
  );
}
