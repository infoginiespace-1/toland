import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { deleteRowsWithCascade } from '@/lib/cascade-delete';
import { verifyApiPermission, triggerBridgeEndpoint } from '@/lib/admin-auth';
import { adjustVariantStock } from '@/lib/stock-helper';
import { logUserActivity } from '@/lib/activity-logger';
import {
  calculateGstSplit,
  generateAccountingDocNo,
  getApparelGstRate,
  postAccountingVoucher,
  round2,
} from '@/lib/accounting';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await verifyApiPermission(['erp_invoices', 'erp_wholesale']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;

    const [
      { data: invoices, error: invErr },
      { data: ledger, error: ledErr },
      { data: wholesaleOrders, error: whoErr },
    ] = await Promise.all([
      supabase.from('erp_b2b_invoices').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('erp_party_ledger').select('*').order('entry_date', { ascending: false }).limit(300),
      supabase
        .from('erp_wholesale_orders')
        .select('id, quote_no, buyer_name, buyer_phone, total_amount, status')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (invErr) throw invErr;
    if (ledErr) throw ledErr;
    if (whoErr) throw whoErr;

    return NextResponse.json({
      success: true,
      invoices: invoices || [],
      ledger: ledger || [],
      wholesaleOrders: wholesaleOrders || [],
    });
  } catch (err: any) {
    console.error('[Admin ERP Invoices GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_invoices', 'erp_wholesale']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    // 1. Generate New B2B GST Tax Invoice
    if (body.action === 'create_invoice') {
      const {
        party_name,
        party_gstin,
        party_state = 'Bihar',
        invoice_date = new Date().toISOString().split('T')[0],
        due_date,
        eway_bill_no,
        items = [],
        wholesale_order_id,
        gst_rate = 5, // 5% standard for apparel HSN 62034200
      } = body;

      if (!party_name) {
        return NextResponse.json({ error: 'Party Name is required' }, { status: 400 });
      }

      if (!Array.isArray(items) || items.length === 0) {
        return NextResponse.json({ error: 'At least one invoice item is required' }, { status: 400 });
      }

      // Calculate totals with Indian Apparel GST Slab (5% <= ₹1000, 12% > ₹1000 or explicit override)
      let taxableValue = 0;
      let totalQty = 0;
      let weightedTax = 0;
      const formattedItems = items.map((item: any) => {
        const qty = Number(item.qty) || 0;
        const rate = Number(item.rate) || 0;
        const lineTotal = round2(qty * rate);
        const itemGstRate =
          item.gst_rate !== undefined && item.gst_rate !== null
            ? Number(item.gst_rate)
            : body.gst_rate !== undefined && body.gst_rate !== null
            ? Number(body.gst_rate)
            : getApparelGstRate(rate);
        taxableValue = round2(taxableValue + lineTotal);
        totalQty += qty;
        weightedTax += lineTotal * (itemGstRate / 100);
        return {
          description: item.description || "Men's Denim Jeans",
          hsn_code: item.hsn_code || '62034200',
          qty,
          rate,
          gst_rate: itemGstRate,
          taxable_value: lineTotal,
        };
      });

      const effectiveGstRate =
        taxableValue > 0 ? round2((weightedTax / taxableValue) * 100) : Number(gst_rate) || 5;

      const split = calculateGstSplit({
        taxableAmount: taxableValue,
        gstRate: effectiveGstRate,
        partyState: party_state,
      });

      const invoiceNo = await generateAccountingDocNo(supabase, 'INV', 'TLD-INV');

      // Insert Invoice
      const { data: inv, error: invInsertErr } = await supabase
        .from('erp_b2b_invoices')
        .insert({
          invoice_no: invoiceNo,
          wholesale_order_id: wholesale_order_id || null,
          party_name,
          party_gstin: party_gstin ? party_gstin.toUpperCase() : null,
          party_state,
          hsn_code: '62034200',
          invoice_date,
          due_date: due_date || null,
          taxable_value: split.taxableAmount,
          cgst_amount: split.cgst,
          sgst_amount: split.sgst,
          igst_amount: split.igst,
          total_tax: split.totalTax,
          round_off: split.roundOff,
          grand_total: split.grandTotal,
          paid_amount: 0,
          total_qty: totalQty,
          eway_bill_no: eway_bill_no || null,
          status: 'unpaid',
          items: formattedItems,
        })
        .select()
        .single();

      if (invInsertErr) throw invInsertErr;

      // Automatically post a Debit entry in party ledger
      const { data: lastLedger } = await supabase
        .from('erp_party_ledger')
        .select('balance')
        .eq('party_name', party_name)
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const prevBal = Number(lastLedger?.balance) || 0;
      const newBal = round2(prevBal + split.grandTotal);

      await supabase.from('erp_party_ledger').insert({
        party_name,
        party_gstin: party_gstin ? party_gstin.toUpperCase() : null,
        entry_date: invoice_date,
        doc_type: 'invoice',
        doc_no: invoiceNo,
        debit_amount: split.grandTotal,
        credit_amount: 0,
        balance: newBal,
        notes: `Tax Invoice generated for ${formattedItems.length} items (${totalQty} pcs)`,
      });

      // Auto-post Sales Voucher to Accounting Day Book (credit sale, no immediate cash change)
      await postAccountingVoucher(supabase, {
        voucher_type: 'sales',
        voucher_date: invoice_date,
        party_type: 'customer',
        party_name,
        party_gstin: party_gstin ? party_gstin.toUpperCase() : null,
        taxable_amount: split.taxableAmount,
        gst_rate: split.gstRate,
        cgst_amount: split.cgst,
        sgst_amount: split.sgst,
        igst_amount: split.igst,
        gst_amount: split.totalTax,
        total_amount: split.grandTotal,
        payment_mode: 'credit',
        utr_ref: invoiceNo,
        source_module: 'erp_invoices',
        source_id: inv.id,
        notes: `B2B Sales Invoice ${invoiceNo} (${totalQty} pcs)`,
        skipBalanceUpdate: true,
      });

      // Sync stock deduction with linked wholesale order or explicit deduct_stock items
      if (wholesale_order_id) {
        const { data: wsOrder } = await supabase
          .from('erp_wholesale_orders')
          .select('id, items, stock_deducted')
          .eq('id', wholesale_order_id)
          .maybeSingle();

        if (wsOrder && !wsOrder.stock_deducted) {
          const wsItems = Array.isArray(wsOrder.items) ? wsOrder.items : [];
          for (const wsItem of wsItems) {
            if (wsItem.variant_id && Number(wsItem.qty || 0) > 0) {
              await adjustVariantStock(supabase, {
                variantId: wsItem.variant_id,
                delta: -Number(wsItem.qty),
                reason: 'b2b_invoice_sale',
                refId: inv.id,
              });
            }
          }
          await supabase
            .from('erp_wholesale_orders')
            .update({ stock_deducted: true, updated_at: new Date().toISOString() })
            .eq('id', wholesale_order_id);
        }
      } else if (body.deduct_stock === true) {
        for (const item of items) {
          if (item.variant_id && Number(item.qty || 0) > 0) {
            await adjustVariantStock(supabase, {
              variantId: item.variant_id,
              delta: -Number(item.qty),
              reason: 'b2b_invoice_sale',
              refId: inv.id,
            });
          }
        }
      }

      await logUserActivity({
        user: auth.user,
        entityType: 'b2b_invoice',
        entityId: inv.id,
        action: 'invoice_created',
        description: `Generated B2B Tax Invoice ${invoiceNo} for ${party_name} (₹${split.grandTotal}, ${totalQty} pcs)`,
        metadata: body.proof_doc?.path
          ? {
              proof_path: body.proof_doc.path,
              proof_name: body.proof_doc.fileName,
              proof_type: body.proof_doc.contentType,
            }
          : undefined,
      });

      return NextResponse.json({ success: true, invoice: inv });
    }

    // 2. Record B2B Party Payment & Credit Ledger
    if (body.action === 'record_payment') {
      const {
        party_name,
        party_gstin,
        entry_date = new Date().toISOString().split('T')[0],
        amount,
        doc_no, // e.g. UTR / NEFT Reference
        invoice_id,
        notes,
      } = body;

      if (!party_name || !amount) {
        return NextResponse.json({ error: 'Party Name and payment amount are required' }, { status: 400 });
      }

      const creditAmt = Number(amount) || 0;

      // Get latest party balance
      const { data: lastLedger } = await supabase
        .from('erp_party_ledger')
        .select('balance')
        .eq('party_name', party_name)
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const prevBal = Number(lastLedger?.balance) || 0;
      const newBal = prevBal - creditAmt;

      const { data: ledgerEntry, error: ledErr } = await supabase
        .from('erp_party_ledger')
        .insert({
          party_name,
          party_gstin: party_gstin || null,
          entry_date,
          doc_type: 'payment',
          doc_no: doc_no || 'BANK_TRANSFER',
          debit_amount: 0,
          credit_amount: creditAmt,
          balance: newBal,
          notes: notes || 'Payment received via Bank/UPI',
        })
        .select()
        .single();

      if (ledErr) throw ledErr;

      // If specific invoice is linked, update invoice status & cumulative paid_amount
      if (invoice_id) {
        const { data: targetInv } = await supabase
          .from('erp_b2b_invoices')
          .select('grand_total, paid_amount')
          .eq('id', invoice_id)
          .single();

        if (targetInv) {
          const nextPaid = round2((Number(targetInv.paid_amount) || 0) + creditAmt);
          const isFullyPaid = nextPaid >= Number(targetInv.grand_total);
          await supabase
            .from('erp_b2b_invoices')
            .update({ status: isFullyPaid ? 'paid' : 'partial', paid_amount: nextPaid })
            .eq('id', invoice_id);
        }
      }

      // Auto-post Receipt Voucher to Accounting & Cash/Bank Ledger
      await postAccountingVoucher(supabase, {
        voucher_type: 'receipt',
        voucher_date: entry_date,
        account_id: body.account_id || null,
        party_type: 'customer',
        party_name,
        party_gstin: party_gstin || null,
        taxable_amount: creditAmt,
        total_amount: creditAmt,
        payment_mode: body.payment_mode || 'bank_transfer',
        utr_ref: doc_no || 'BANK_TRANSFER',
        source_module: 'erp_invoices',
        source_id: ledgerEntry.id,
        notes: notes || `B2B Receipt from ${party_name}`,
      });

      return NextResponse.json({ success: true, ledgerEntry });
    }

    // 3. Send B2B Tax Invoice via WhatsApp
    if (body.action === 'send_whatsapp_invoice') {
      const { invoice_id, recipient_phone } = body;
      if (!invoice_id || !recipient_phone) {
        return NextResponse.json(
          { error: 'Invoice ID and recipient phone are required' },
          { status: 400 }
        );
      }

      const { data: inv, error: invErr } = await supabase
        .from('erp_b2b_invoices')
        .select('*')
        .eq('id', invoice_id)
        .single();

      if (invErr || !inv) {
        return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
      }

      const digits = String(recipient_phone).replace(/\D/g, '');
      const normalizedPhone = digits.length === 10 ? `91${digits}` : digits;

      const isInterstate = inv.party_state.toLowerCase() !== 'bihar';
      const taxLine = isInterstate
        ? `IGST (5%): ₹${Number(inv.igst_amount).toFixed(2)}`
        : `CGST (2.5%): ₹${Number(inv.cgst_amount).toFixed(2)} | SGST (2.5%): ₹${Number(inv.sgst_amount).toFixed(2)}`;

      const invoiceText =
        `*TOLAND - B2B TAX INVOICE* 📄\n\n` +
        `Dear *${inv.party_name}*,\n` +
        `Aapka official GST tax invoice generate ho chuka hai:\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📑 *Invoice No:* ${inv.invoice_no}\n` +
        `📅 *Invoice Date:* ${inv.invoice_date}\n` +
        `🏷 *HSN Code:* 62034200 (Cotton Denim Jeans)\n` +
        `🏛 *Place of Supply:* ${inv.party_state}\n` +
        `💵 *Taxable Value:* ₹${Number(inv.taxable_value).toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n` +
        `📊 *Tax Details:* ${taxLine}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `💰 *GRAND TOTAL: ₹${Number(inv.grand_total).toLocaleString('en-IN')}*\n` +
        `📌 *Payment Status:* ${inv.status.toUpperCase()}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🏦 *Bank Details for RTGS/NEFT:*\n` +
        `Bank: State Bank of India | Current A/C: 409182390192\n` +
        `IFSC: SBIN0001234 | Branch: Nalanda, Bihar\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Goods transport bilty (LR) details dispatch ke baad share ki jayengi. Dhanyawad! 🤝`;

      const adminDb = createAdminClient();
      await (adminDb.from('wa_messages') as any).insert({
        direction: 'outbound',
        phone: normalizedPhone,
        body: invoiceText,
        priority: 1,
        status: 'queued',
      });

      await triggerBridgeEndpoint('/trigger-queue');
      return NextResponse.json({ success: true, phone: normalizedPhone });
    }

    // 4. Send B2B Khata / Ledger Balance via WhatsApp
    if (body.action === 'send_whatsapp_ledger') {
      const { party_name, recipient_phone } = body;
      if (!party_name || !recipient_phone) {
        return NextResponse.json(
          { error: 'Party Name and recipient phone are required' },
          { status: 400 }
        );
      }

      const { data: lastLedger } = await supabase
        .from('erp_party_ledger')
        .select('*')
        .eq('party_name', party_name)
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const balance = Number(lastLedger?.balance || 0);
      const digits = String(recipient_phone).replace(/\D/g, '');
      const normalizedPhone = digits.length === 10 ? `91${digits}` : digits;

      const ledgerText =
        `*TOLAND - B2B ACCOUNT KHATA STATEMENT* 📊\n\n` +
        `Dear *${party_name}*,\n` +
        `Aapka latest running khata hisaab:\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📅 *Statement Date:* ${new Date().toISOString().split('T')[0]}\n` +
        `💰 *Current Outstanding Balance: ₹${balance.toLocaleString('en-IN')}*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Aap apna payment UTR share kar sakte hain for credit reconciliation.\n` +
        `Bank: SBI (A/C: 409182390192, IFSC: SBIN0001234).\n` +
        `Dhanyawad! 🙏`;

      const adminDb = createAdminClient();
      await (adminDb.from('wa_messages') as any).insert({
        direction: 'outbound',
        phone: normalizedPhone,
        body: ledgerText,
        priority: 1,
        status: 'queued',
      });

      await triggerBridgeEndpoint('/trigger-queue');
      return NextResponse.json({ success: true, phone: normalizedPhone });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Invoices POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_invoices', 'erp_wholesale']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    const { id, status, eway_bill_no } = body;
    if (!id) {
      return NextResponse.json({ error: 'Invoice ID required' }, { status: 400 });
    }

    const updates: any = {};
    if (status) updates.status = status;
    if (eway_bill_no !== undefined) updates.eway_bill_no = eway_bill_no;

    const { data, error } = await supabase
      .from('erp_b2b_invoices')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, invoice: data });
  } catch (err: any) {
    console.error('[Admin ERP Invoices PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_invoices', 'erp_wholesale']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const adminDb = createAdminClient() as any;
    const { searchParams } = new URL(request.url);
    const target = searchParams.get('target') || 'invoice';
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Record ID required' }, { status: 400 });

    const table = target === 'ledger' ? 'erp_party_ledger' : 'erp_b2b_invoices';
    if (table === 'erp_b2b_invoices') {
      const { data: inv } = await adminDb
        .from('erp_b2b_invoices')
        .select('invoice_no')
        .eq('id', id)
        .maybeSingle();
      if (inv?.invoice_no) {
        await adminDb.from('erp_party_ledger').delete().eq('doc_no', inv.invoice_no);
      }
    }
    await deleteRowsWithCascade(adminDb, table, [id]);
    return NextResponse.json({ success: true, message: 'Record deleted' });
  } catch (err: any) {
    console.error('[Admin ERP Invoices DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
