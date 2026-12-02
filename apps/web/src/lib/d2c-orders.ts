/**
 * Shared D2C Storefront & Admin Manual Order Engine
 * Enforces authoritative DB pricing, stock reservation validation, coupon logic,
 * WhatsApp confirmation dispatch, and idempotent Day Book voucher auto-posting.
 */

import { revalidatePath } from 'next/cache';
import { getApparelGstRate, postAccountingVoucher, round2 } from '@/lib/accounting';

export class OrderValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface CreateD2cOrderItemInput {
  variantId: string;
  productId?: string;
  name?: string;
  size?: string;
  price?: number;
  qty: number;
}

export interface CreateD2cOrderParams {
  customerName: string;
  phone: string;
  email?: string | null;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  pincode: string;
  paymentMethod: 'cod' | 'razorpay' | 'upi' | 'cash' | 'bank_transfer';
  paymentStatus?: 'pending' | 'paid';
  upiTransactionId?: string | null;
  userId?: string | null;
  couponCode?: string | null;
  items: CreateD2cOrderItemInput[];
  sourceChannel?: 'storefront' | 'admin_manual';
  notifyWhatsapp?: boolean;
  notes?: string | null;
}

export function normalizeIndianPhone(phone: string): string {
  const rawDigits = String(phone || '').replace(/[^0-9]/g, '');
  if (rawDigits.length === 10) return `91${rawDigits}`;
  if (rawDigits.length === 11 && rawDigits.startsWith('0')) return `91${rawDigits.slice(1)}`;
  if (rawDigits.length >= 12) return rawDigits.slice(-12);
  return `91${rawDigits.slice(-10)}`;
}

/**
 * Creates a validated D2C order with authoritative DB pricing, stock check,
 * stock_ledger deductions, WhatsApp confirmation, and optional Accounting sync.
 */
export async function createD2cOrder(supabase: any, params: CreateD2cOrderParams) {
  const {
    customerName,
    phone,
    email,
    addressLine1,
    addressLine2,
    city,
    state,
    pincode,
    paymentMethod,
    paymentStatus = 'pending',
    upiTransactionId,
    userId,
    couponCode,
    items,
    sourceChannel = 'storefront',
    notifyWhatsapp = true,
    notes,
  } = params;

  if (!items || items.length === 0) {
    throw new OrderValidationError('Order must contain at least one item.');
  }

  // 1. Fetch authoritative variant & product records from DB
  const variantIds = Array.from(new Set(items.map((i) => i.variantId)));
  const { data: dbVariants, error: varErr } = await supabase
    .from('product_variants')
    .select(`
      id,
      product_id,
      size,
      price,
      stock_qty,
      sku,
      product:products (id, name, base_price, gst_percent, is_active)
    `)
    .in('id', variantIds);

  if (varErr) {
    throw new OrderValidationError(varErr.message || 'Failed to validate product variants', 500);
  }

  const variantMap = new Map<string, any>();
  for (const v of dbVariants || []) {
    variantMap.set(v.id, v);
  }

  // Aggregate requested quantities per variant to prevent duplicate-line overselling
  const qtyByVariant = new Map<string, number>();
  for (const item of items) {
    const q = Math.max(1, Math.floor(Number(item.qty) || 0));
    qtyByVariant.set(item.variantId, (qtyByVariant.get(item.variantId) || 0) + q);
  }

  // Verify availability & build authoritative line items
  const resolvedItems: Array<{
    variantId: string;
    productId: string;
    name: string;
    size: string;
    unitPrice: number;
    gstPercent: number;
    qty: number;
    currentStock: number;
  }> = [];

  for (const [variantId, totalQty] of Array.from(qtyByVariant.entries())) {
    const dbVar = variantMap.get(variantId);
    if (!dbVar) {
      throw new OrderValidationError('One or more selected denim items are no longer available.');
    }
    const prod = Array.isArray(dbVar.product) ? dbVar.product[0] : dbVar.product;
    if (sourceChannel === 'storefront' && prod && prod.is_active === false) {
      throw new OrderValidationError(`${prod.name || 'Selected product'} is currently unavailable.`);
    }

    const availableStock = Number(dbVar.stock_qty || 0);
    if (availableStock < totalQty) {
      const label = `${prod?.name || 'Denim'} (Size ${dbVar.size || ''})`;
      throw new OrderValidationError(
        availableStock <= 0
          ? `${label} is currently out of stock.`
          : `Only ${availableStock} unit(s) available for ${label}.`
      );
    }

    const unitPrice = round2(Number(dbVar.price ?? prod?.base_price ?? 0));
    if (unitPrice <= 0) {
      throw new OrderValidationError(`Invalid catalog price for ${prod?.name || 'item'}.`);
    }

    const gstPercent = Number(prod?.gst_percent || getApparelGstRate(unitPrice));
    resolvedItems.push({
      variantId,
      productId: dbVar.product_id,
      name: prod?.name || 'TOLAND Denim',
      size: dbVar.size || 'Standard',
      unitPrice,
      gstPercent,
      qty: totalQty,
      currentStock: availableStock,
    });
  }

  // 2. Authoritative Financials & Database Coupon Validation
  const subtotal = round2(resolvedItems.reduce((sum, i) => sum + i.unitPrice * i.qty, 0));
  const shipping = sourceChannel === 'admin_manual' ? 0 : subtotal >= 999 ? 0 : 99;

  let discount = 0;
  let appliedCouponId: string | null = null;

  if (couponCode) {
    const cleanCode = couponCode.trim().toUpperCase();
    const { data: dbCoupon } = await supabase
      .from('coupons')
      .select('*')
      .ilike('code', cleanCode)
      .eq('is_active', true)
      .maybeSingle();

    if (dbCoupon) {
      const now = new Date();
      const isValidDate =
        (!dbCoupon.valid_from || new Date(dbCoupon.valid_from) <= now) &&
        (!dbCoupon.valid_to || new Date(dbCoupon.valid_to) >= now);
      const meetsMinAmount = subtotal >= Number(dbCoupon.min_amount || 0);
      const withinUsageLimit =
        dbCoupon.usage_limit === null ||
        dbCoupon.usage_limit === undefined ||
        Number(dbCoupon.used_count || 0) < Number(dbCoupon.usage_limit);

      if (isValidDate && meetsMinAmount && withinUsageLimit) {
        appliedCouponId = dbCoupon.id;
        if (dbCoupon.type === 'percentage') {
          discount = Math.round((subtotal * Number(dbCoupon.value)) / 100);
        } else {
          discount = Math.min(Number(dbCoupon.value), subtotal);
        }
      }
    }
  }

  const total = Math.max(0, round2(subtotal - discount + shipping));
  const weightedTax = resolvedItems.reduce((acc, item) => {
    const lineShare = subtotal > 0 ? (item.unitPrice * item.qty) / subtotal : 0;
    const netLineTotal = Math.max(0, item.unitPrice * item.qty - discount * lineShare);
    return acc + (netLineTotal * item.gstPercent) / (100 + item.gstPercent);
  }, 0);
  const tax = Math.round(weightedTax);

  // 3. Sequential Order Number & Address Snapshot
  const year = new Date().getFullYear();
  const randomSuffix = Math.floor(10000 + Math.random() * 90000);
  const orderNo = `TLD-${year}-${randomSuffix}`;
  const formattedPhone = normalizeIndianPhone(phone);

  const addressSnapshot = {
    name: customerName.trim(),
    phone: formattedPhone,
    email: email?.trim() || null,
    line1: addressLine1.trim(),
    line2: addressLine2?.trim() || null,
    city: city.trim(),
    state: state.trim(),
    pincode: pincode.trim(),
    country: 'India',
    coupon_code: couponCode || null,
    upi_utr: upiTransactionId?.trim() || null,
    source_channel: sourceChannel,
  };

  // 4. Insert order
  const { data: order, error: orderError } = await supabase
    .from('orders')
    .insert({
      order_no: orderNo,
      user_id: userId || null,
      status: 'confirmed',
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      subtotal,
      discount,
      shipping,
      tax,
      total,
      address_snapshot: addressSnapshot,
    })
    .select('*')
    .single();

  if (orderError || !order) {
    throw new OrderValidationError(orderError?.message || 'Failed to place order in database', 500);
  }

  const createdOrderId = order.id;
  const createdOrderNo = order.order_no;

  // Increment coupon used_count if applied
  if (appliedCouponId) {
    try {
      const { data: cData } = await supabase
        .from('coupons')
        .select('used_count')
        .eq('id', appliedCouponId)
        .single();
      await supabase
        .from('coupons')
        .update({ used_count: Number(cData?.used_count || 0) + 1 })
        .eq('id', appliedCouponId);
    } catch (cErr) {
      console.warn('[Coupon Count Update Warning]:', cErr);
    }
  }

  // 5. Insert order_items + deduct stock + stock_ledger
  const orderItemsRows = resolvedItems.map((item) => ({
    order_id: createdOrderId,
    variant_id: item.variantId,
    qty: item.qty,
    price: item.unitPrice,
    tax: Math.round((item.unitPrice * item.qty * item.gstPercent) / (100 + item.gstPercent)),
  }));
  await supabase.from('order_items').insert(orderItemsRows);

  for (const item of resolvedItems) {
    const nextStock = Math.max(0, item.currentStock - item.qty);
    await supabase
      .from('product_variants')
      .update({ stock_qty: nextStock, updated_at: new Date().toISOString() })
      .eq('id', item.variantId);

    await supabase.from('stock_ledger').insert({
      item_type: 'finished_variant',
      item_id: item.variantId,
      change: -item.qty,
      reason: sourceChannel === 'admin_manual' ? 'admin_sale' : 'sale',
      ref_id: createdOrderId,
    });
  }

  // 6. Status History
  const originLabel = sourceChannel === 'admin_manual' ? 'TOLAND Desk (Phone/WhatsApp Order)' : 'Storefront';
  await supabase.from('order_status_history').insert({
    order_id: createdOrderId,
    status: 'confirmed',
    note:
      notes ||
      (paymentMethod === 'upi'
        ? `Order placed via ${originLabel} (UPI QR - UTR: ${upiTransactionId || 'Awaiting'})`
        : `Order placed via ${originLabel} (${paymentMethod.toUpperCase()})`),
  });

  // 7. Auto-post Accounting receipt if paid upfront (e.g. Manual Paid order)
  if (paymentStatus === 'paid') {
    await postD2cOrderAccounting(supabase, order, 'receipt');
  }

  // 8. Queue WhatsApp Confirmation
  if (notifyWhatsapp) {
    const isCod = paymentMethod === 'cod' && sourceChannel === 'storefront';
    const paymentLabel = isCod
      ? 'Cash on Delivery'
      : paymentMethod === 'upi'
      ? `Instant UPI (UTR: ${upiTransactionId || 'Submitted'})`
      : paymentMethod.toUpperCase();
    const codConfirmUrl = `https://toland-web.vercel.app/orders/${createdOrderNo}/confirm`;

    const waBody = isCod
      ? `Namaste ${customerName}! 🙏\n\n` +
        `Aapka TOLAND Cash On Delivery (COD) order *#${createdOrderNo}* receive hua hai.\n\n` +
        `📦 *Items:* ${resolvedItems.map((i) => `${i.name} (Size: ${i.size}) x${i.qty}`).join(', ')}\n` +
        `💵 *Total Payable:* ₹${total} (Cash on Delivery)\n` +
        `📍 *Address:* ${addressLine1}, ${city}, ${state} - ${pincode}\n\n` +
        `⚡ *Dispatch Confirmation (Zaroori)*:\n` +
        `Fake orders se bachne ke liye please niche diye link par click karke confirm karein ya reply me 'YES' likhein:\n` +
        `👉 *Confirm Now:* ${codConfirmUrl}\n\n` +
        `Confirm hote hi Nalanda unit se 24 ghante me parcel dispatch kar diya jayega!`
      : `Namaste ${customerName}!\n\n` +
        `Your TOLAND order *#${createdOrderNo}* has been confirmed.\n\n` +
        `Items: ${resolvedItems.map((i) => `${i.name} (Size: ${i.size}) x${i.qty}`).join(', ')}\n` +
        `Total: ₹${total} (${paymentLabel})\n\n` +
        `Delivery Address: ${addressLine1}, ${city}, ${state} - ${pincode}\n\n` +
        `Your jeans will be packed and dispatched directly from our Nalanda factory. Track updates anytime here:\nhttps://toland-web.vercel.app/track-order?q=${createdOrderNo}`;

    await supabase.from('wa_messages').insert({
      direction: 'outbound',
      phone: formattedPhone,
      body: waBody,
      priority: isCod ? 1 : 2,
      template_key: isCod ? null : 'order_confirmed',
      status: 'queued',
      metadata: {
        order_no: createdOrderNo,
        order_id: createdOrderId,
        is_cod: isCod,
        confirm_url: isCod ? codConfirmUrl : null,
      },
    });
  }

  try {
    revalidatePath('/products');
    revalidatePath('/');
  } catch {}

  return {
    order,
    orderNo: createdOrderNo,
    orderId: createdOrderId,
    total,
  };
}

/**
 * Idempotently syncs paid D2C order receipts & return refunds into Accounting Day Book.
 */
export async function postD2cOrderAccounting(
  supabase: any,
  order: any,
  kind: 'receipt' | 'refund'
): Promise<void> {
  try {
    if (!order?.id || !Number(order.total || 0)) return;
    const voucherType = kind === 'receipt' ? 'receipt' : 'payment';
    const sourceModule = kind === 'receipt' ? 'd2c_order' : 'd2c_refund';

    const { data: existing } = await supabase
      .from('erp_accounting_vouchers')
      .select('id')
      .eq('source_module', sourceModule)
      .eq('source_id', order.id)
      .limit(1)
      .maybeSingle();

    if (existing?.id) return; // Idempotent guard

    const total = round2(Number(order.total || 0));
    const gstAmount = round2(Number(order.tax || Math.round((total * 12) / 112)));
    const taxableAmount = round2(Math.max(0, total - gstAmount));
    const partyState = String(order.address_snapshot?.state || 'Bihar').trim().toLowerCase();
    const isBihar = !partyState || partyState === 'bihar';
    const pm = String(order.payment_method || 'upi').toLowerCase();
    const mode = pm === 'cod' || pm === 'cash' ? 'cash' : pm === 'upi' ? 'upi' : 'bank_transfer';

    await postAccountingVoucher(supabase, {
      voucher_type: voucherType,
      party_type: 'customer',
      party_name: order.address_snapshot?.name || `Customer (${order.order_no})`,
      taxable_amount: taxableAmount,
      gst_rate: total > 0 ? round2((gstAmount / Math.max(1, taxableAmount)) * 100) : 12,
      cgst_amount: isBihar ? round2(gstAmount / 2) : 0,
      sgst_amount: isBihar ? round2(gstAmount / 2) : 0,
      igst_amount: isBihar ? 0 : gstAmount,
      gst_amount: gstAmount,
      total_amount: total,
      payment_mode: mode,
      utr_ref: order.address_snapshot?.upi_utr || order.order_no,
      source_module: sourceModule,
      source_id: order.id,
      is_reconciled: pm !== 'cod',
      notes:
        kind === 'receipt'
          ? `D2C Storefront Sale Receipt for ${order.order_no} (${pm.toUpperCase()})`
          : `D2C Return Refund Voucher for ${order.order_no}`,
    });
  } catch (err) {
    console.warn('[D2C Accounting Sync Warning]:', err);
  }
}
