import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { deleteRowsWithCascade } from '@/lib/cascade-delete';
import { verifyApiPermission } from '@/lib/admin-auth';
import { getDirectorForUser } from '@/lib/rbac';
import { maybeTriggerThresholdApproval } from '@/lib/director-approvals';
import { postAccountingVoucher, round2 } from '@/lib/accounting';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_purchase_orders');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');

    let query = supabase
      .from('purchase_orders')
      .select(`
        *,
        supplier:suppliers (*),
        items:purchase_order_items (
          *,
          raw_material:raw_materials (*)
        )
      `)
      .order('created_at', { ascending: false });

    if (status && status !== 'all') {
      query = query.eq('status', status);
    }

    const { data: purchaseOrders, error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, purchaseOrders: purchaseOrders || [] });
  } catch (err: any) {
    console.error('[Admin Purchase Orders GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_purchase_orders');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const body = await request.json();
    const {
      supplier_id,
      items,
      status = 'ordered',
      gst_amount = 0,
      supplier_invoice_no,
      expected_date,
      notes,
    } = body;

    if (!supplier_id || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'Supplier ID and at least one material line item are required' },
        { status: 400 }
      );
    }

    const subtotal = items.reduce(
      (sum: number, item: any) => sum + Number(item.qty || 0) * Number(item.unit_price || 0),
      0
    );
    const safeGst = Math.max(0, Number(gst_amount || 0));
    const totalAmount = Math.round((subtotal + safeGst) * 100) / 100;

    let poNo = '';
    const { data: seqNo } = await (supabase.rpc as any)('next_erp_doc_no', { doc_type: 'PO' });
    if (seqNo) {
      poNo = String(seqNo);
    } else {
      const year = new Date().getFullYear();
      poNo = `TLD-PO-${year}-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const { data: po, error: poErr } = (await (supabase.from('purchase_orders') as any)
      .insert({
        po_no: poNo,
        supplier_id,
        status,
        total_amount: totalAmount,
        gst_amount: safeGst,
        supplier_invoice_no: supplier_invoice_no ? String(supplier_invoice_no).trim() : null,
        expected_date: expected_date || null,
        notes: notes ? String(notes).trim() : null,
        payment_status: 'unpaid',
        paid_amount: 0,
      })
      .select('*')
      .single()) as any;

    if (poErr) throw poErr;

    const poItemsPayload = items.map((item: any) => ({
      purchase_order_id: po.id,
      raw_material_id: item.raw_material_id,
      qty: Number(item.qty),
      received_qty: 0,
      unit_price: Number(item.unit_price),
      total: Number(item.qty) * Number(item.unit_price),
    }));

    const { error: itemsErr } = await (supabase.from('purchase_order_items') as any).insert(
      poItemsPayload
    );

    if (itemsErr) throw itemsErr;

    // Best-effort Supplier Ledger + Accounting Purchase Voucher
    try {
      const { data: sup } = (await (supabase.from('suppliers') as any)
        .select('name, gst_number')
        .eq('id', supplier_id)
        .maybeSingle()) as { data: { name?: string; gst_number?: string } | null };
      const { data: lastLed } = await (supabase as any)
        .from('erp_supplier_ledger')
        .select('balance')
        .eq('supplier_id', supplier_id)
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      const nextBal = round2((Number(lastLed?.balance) || 0) + totalAmount);
      await (supabase as any).from('erp_supplier_ledger').insert({
        supplier_id,
        supplier_name: sup?.name || 'Supplier',
        supplier_gstin: sup?.gst_number || null,
        entry_date: new Date().toISOString().split('T')[0],
        doc_type: 'purchase_bill',
        doc_no: supplier_invoice_no || poNo,
        po_id: po.id,
        debit_amount: 0,
        credit_amount: totalAmount,
        balance: nextBal,
        notes: `Purchase Order ${poNo}`,
      });
      await postAccountingVoucher(supabase, {
        voucher_type: 'purchase',
        party_type: 'supplier',
        party_id: supplier_id,
        party_name: sup?.name || 'Supplier',
        party_gstin: sup?.gst_number || null,
        taxable_amount: round2(subtotal),
        gst_amount: round2(safeGst),
        total_amount: totalAmount,
        payment_mode: 'credit',
        utr_ref: supplier_invoice_no || poNo,
        source_module: 'erp_purchase_orders',
        source_id: po.id,
        notes: `PO ${poNo} created`,
        skipBalanceUpdate: true,
      });
    } catch {
      // Non-blocking
    }

    let approvalRequest: any = null;
    try {
      const currentDirector = getDirectorForUser(auth.user);
      approvalRequest = await maybeTriggerThresholdApproval({
        ruleKey: 'purchase_order_high',
        amount: totalAmount,
        title: `Purchase Order ${poNo} (₹${totalAmount.toLocaleString('en-IN')})`,
        description: notes ? String(notes).trim() : `Supplier PO ${poNo}`,
        entityType: 'purchase_order',
        entityId: po.id,
        userId: auth.user?.id,
        userName: currentDirector?.name || auth.user?.phone || auth.user?.email || 'Team',
        director: currentDirector,
      });
    } catch {
      // Non-blocking approval trigger
    }

    return NextResponse.json({
      success: true,
      purchaseOrder: po,
      approval_request_id: approvalRequest?.id || null,
    });
  } catch (err: any) {
    console.error('[Admin Purchase Orders POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_purchase_orders');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const body = await request.json();
    const {
      id,
      action,
      status,
      receive_items,
      supplier_invoice_no,
      paid_amount,
      notes,
    } = body;

    if (!id) {
      return NextResponse.json({ error: 'Purchase Order ID is required' }, { status: 400 });
    }

    const { data: existingPo, error: fetchErr } = (await supabase
      .from('purchase_orders')
      .select('*, items:purchase_order_items(*)')
      .eq('id', id)
      .single()) as any;

    if (fetchErr || !existingPo) {
      return NextResponse.json({ error: 'Purchase Order not found' }, { status: 404 });
    }

    // 1. Update supplier payment & invoice tracking
    if (action === 'update_payment') {
      const nextPaid = Math.max(0, Number(paid_amount ?? existingPo.paid_amount ?? 0));
      const total = Number(existingPo.total_amount || 0);
      const nextPaymentStatus =
        total > 0 && nextPaid >= total ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid';

      const { data: updated, error: payErr } = (await (supabase.from('purchase_orders') as any)
        .update({
          paid_amount: nextPaid,
          payment_status: nextPaymentStatus,
          supplier_invoice_no:
            supplier_invoice_no !== undefined
              ? supplier_invoice_no
                ? String(supplier_invoice_no).trim()
                : null
              : existingPo.supplier_invoice_no,
          notes: notes !== undefined ? notes : existingPo.notes,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single()) as any;

      if (payErr) throw payErr;

      // Post supplier payment delta to Supplier Ledger + Cash/Bank Voucher
      const prevPaid = Number(existingPo.paid_amount || 0);
      const deltaPaid = round2(Math.max(0, nextPaid - prevPaid));
      if (deltaPaid > 0 && existingPo.supplier_id) {
        try {
          const { data: sup } = (await (supabase.from('suppliers') as any)
            .select('name, gst_number')
            .eq('id', existingPo.supplier_id)
            .maybeSingle()) as { data: { name?: string; gst_number?: string } | null };
          const { data: lastLed } = await (supabase as any)
            .from('erp_supplier_ledger')
            .select('balance')
            .eq('supplier_id', existingPo.supplier_id)
            .order('entry_date', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          const nextBal = round2((Number(lastLed?.balance) || 0) - deltaPaid);
          await (supabase as any).from('erp_supplier_ledger').insert({
            supplier_id: existingPo.supplier_id,
            supplier_name: sup?.name || 'Supplier',
            supplier_gstin: sup?.gst_number || null,
            entry_date: new Date().toISOString().split('T')[0],
            doc_type: 'payment',
            doc_no: body.utr_ref || existingPo.po_no,
            po_id: id,
            debit_amount: deltaPaid,
            credit_amount: 0,
            balance: nextBal,
            payment_mode: body.payment_mode || 'bank_transfer',
            utr_ref: body.utr_ref || null,
            notes: `PO Payment for ${existingPo.po_no}`,
          });
          await postAccountingVoucher(supabase, {
            voucher_type: 'payment',
            account_id: body.account_id || null,
            party_type: 'supplier',
            party_id: existingPo.supplier_id,
            party_name: sup?.name || 'Supplier',
            party_gstin: sup?.gst_number || null,
            taxable_amount: deltaPaid,
            total_amount: deltaPaid,
            payment_mode: body.payment_mode || 'bank_transfer',
            utr_ref: body.utr_ref || existingPo.po_no,
            source_module: 'erp_purchase_orders',
            source_id: id,
            notes: `Supplier Payment for ${existingPo.po_no}`,
          });
        } catch {
          // Non-blocking
        }
      }

      return NextResponse.json({ success: true, purchaseOrder: updated });
    }

    // 2. Cancel PO (only if nothing received yet)
    if (action === 'cancel' || status === 'cancelled') {
      const anyReceived = (existingPo.items || []).some(
        (it: any) => Number(it.received_qty || 0) > 0
      );
      if (anyReceived || existingPo.status === 'received' || existingPo.status === 'partial') {
        return NextResponse.json(
          { error: 'Cannot cancel PO after goods have been partially or fully received' },
          { status: 400 }
        );
      }

      const { data: cancelledPo, error: cancelErr } = (await (
        supabase.from('purchase_orders') as any
      )
        .update({
          status: 'cancelled',
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single()) as any;

      if (cancelErr) throw cancelErr;
      return NextResponse.json({ success: true, purchaseOrder: cancelledPo });
    }

    // 3. Partial or Full GRN Receiving
    if (action === 'receive_grn' || status === 'received') {
      if (existingPo.status === 'received' || existingPo.status === 'cancelled') {
        return NextResponse.json(
          { error: `Purchase Order is already ${existingPo.status}` },
          { status: 400 }
        );
      }

      const poItems: any[] = existingPo.items || [];
      const receiveMap = new Map<string, number>();
      if (Array.isArray(receive_items)) {
        for (const r of receive_items) {
          if (r?.id) receiveMap.set(r.id, Math.max(0, Number(r.receive_qty || 0)));
        }
      }

      let totalUnitsReceivedThisGrn = 0;

      for (const item of poItems) {
        const orderedQty = Number(item.qty || 0);
        const alreadyReceived = Number(item.received_qty || 0);
        const remaining = Math.max(0, orderedQty - alreadyReceived);

        const delta = Array.isArray(receive_items)
          ? Math.min(remaining, receiveMap.get(item.id) || 0)
          : remaining;

        if (delta <= 0) continue;

        totalUnitsReceivedThisGrn += delta;
        const nextItemReceived = Math.round((alreadyReceived + delta) * 1000) / 1000;

        await (supabase.from('purchase_order_items') as any)
          .update({ received_qty: nextItemReceived })
          .eq('id', item.id);

        const { data: mat } = (await supabase
          .from('raw_materials')
          .select('stock_qty')
          .eq('id', item.raw_material_id)
          .single()) as any;

        const currentStock = Number(mat?.stock_qty || 0);
        const newStock = Math.round((currentStock + delta) * 1000) / 1000;

        await (supabase.from('raw_materials') as any)
          .update({
            stock_qty: newStock,
            unit_price: Number(item.unit_price),
            updated_at: new Date().toISOString(),
          })
          .eq('id', item.raw_material_id);

        await (supabase.from('stock_ledger') as any).insert({
          item_type: 'raw_material',
          item_id: item.raw_material_id,
          change: delta,
          reason: 'purchase',
          ref_id: id,
        });

        item.received_qty = nextItemReceived;
      }

      if (totalUnitsReceivedThisGrn <= 0) {
        return NextResponse.json(
          { error: 'Specify at least one item quantity greater than 0 to receive' },
          { status: 400 }
        );
      }

      const allComplete = poItems.every(
        (it: any) => Number(it.received_qty || 0) >= Number(it.qty || 0) - 0.0001
      );
      const nextStatus = allComplete ? 'received' : 'partial';

      const { data: updatedPo, error: upErr } = (await (supabase.from('purchase_orders') as any)
        .update({
          status: nextStatus,
          supplier_invoice_no:
            supplier_invoice_no !== undefined
              ? supplier_invoice_no
                ? String(supplier_invoice_no).trim()
                : null
              : existingPo.supplier_invoice_no,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single()) as any;

      if (upErr) throw upErr;

      return NextResponse.json({
        success: true,
        purchaseOrder: updatedPo,
        message:
          nextStatus === 'received'
            ? 'All goods received and credited to raw material inventory.'
            : 'Partial GRN recorded and credited to raw material inventory.',
      });
    }

    // 4. Generic status update (e.g. draft -> ordered)
    const { data: updated, error: updateErr } = (await (supabase.from('purchase_orders') as any)
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single()) as any;

    if (updateErr) throw updateErr;

    return NextResponse.json({ success: true, purchaseOrder: updated });
  } catch (err: any) {
    console.error('[Admin Purchase Orders PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_purchase_orders');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const adminDb = createAdminClient() as any;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'PO ID required' }, { status: 400 });

    await deleteRowsWithCascade(adminDb, 'purchase_orders', [id]);
    return NextResponse.json({ success: true, message: 'Purchase order deleted' });
  } catch (err: any) {
    console.error('[Admin PO DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
