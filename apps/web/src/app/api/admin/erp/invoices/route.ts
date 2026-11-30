import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission, triggerBridgeEndpoint } from '@/lib/admin-auth';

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
        .from('wholesale_orders')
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

      // Calculate totals
      let taxableValue = 0;
      const formattedItems = items.map((item: any) => {
        const qty = Number(item.qty) || 0;
        const rate = Number(item.rate) || 0;
        const lineTotal = Math.round(qty * rate * 100) / 100;
        taxableValue += lineTotal;
        return {
          description: item.description || "Men's Denim Jeans",
          hsn_code: item.hsn_code || '62034200',
          qty,
          rate,
          taxable_value: lineTotal,
        };
      });

      const isInterstate = party_state.trim().toLowerCase() !== 'bihar';
      let cgst = 0;
      let sgst = 0;
      let igst = 0;

      const taxPercent = Number(gst_rate) || 5;
      if (isInterstate) {
        igst = Math.round((taxableValue * (taxPercent / 100)) * 100) / 100;
      } else {
        const halfRate = taxPercent / 2;
        cgst = Math.round((taxableValue * (halfRate / 100)) * 100) / 100;
        sgst = Math.round((taxableValue * (halfRate / 100)) * 100) / 100;
      }

      const totalTax = isInterstate ? igst : cgst + sgst;
      const rawGrandTotal = taxableValue + totalTax;
      const roundedTotal = Math.round(rawGrandTotal);
      const roundOff = Math.round((roundedTotal - rawGrandTotal) * 100) / 100;

      // Sequential Invoice Number
      const yearStr = new Date().getFullYear().toString().slice(-2);
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const invoiceNo = `TLD/${yearStr}-${Number(yearStr) + 1}/${randomSuffix}`;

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
          taxable_value: taxableValue,
          cgst_amount: cgst,
          sgst_amount: sgst,
          igst_amount: igst,
          total_tax: totalTax,
          round_off: roundOff,
          grand_total: roundedTotal,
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
      const newBal = prevBal + roundedTotal;

      await supabase.from('erp_party_ledger').insert({
        party_name,
        party_gstin: party_gstin ? party_gstin.toUpperCase() : null,
        entry_date: invoice_date,
        doc_type: 'invoice',
        doc_no: invoiceNo,
        debit_amount: roundedTotal,
        credit_amount: 0,
        balance: newBal,
        notes: `Tax Invoice generated for ${formattedItems.length} items`,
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

      // If specific invoice is linked, update invoice status
      if (invoice_id) {
        const { data: targetInv } = await supabase
          .from('erp_b2b_invoices')
          .select('grand_total')
          .eq('id', invoice_id)
          .single();

        if (targetInv) {
          const isFullyPaid = creditAmt >= Number(targetInv.grand_total);
          await supabase
            .from('erp_b2b_invoices')
            .update({ status: isFullyPaid ? 'paid' : 'partial' })
            .eq('id', invoice_id);
        }
      }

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
        `*TOLAND APPARELS PVT LTD - B2B TAX INVOICE* 📄\n\n` +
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
        `IFSC: SBIN0001234 | Branch: Industrial Estate, Patna\n` +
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
        `*TOLAND APPARELS - B2B ACCOUNT KHATA STATEMENT* 📊\n\n` +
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
