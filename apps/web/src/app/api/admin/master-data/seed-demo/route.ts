import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isPrimarySuperAdmin } from '@/lib/rbac';
import { logUserActivity } from '@/lib/activity-logger';

export const dynamic = 'force-dynamic';

async function safeInsertSingle(adminDb: any, table: string, payload: Record<string, any>) {
  try {
    const { data, error } = await adminDb.from(table).insert(payload).select('*').maybeSingle();
    if (error) return { ok: false, error: error.message, data: null };
    return { ok: true, error: null, data };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'insert error', data: null };
  }
}

async function safeInsertMany(adminDb: any, table: string, rows: Record<string, any>[]) {
  try {
    const { data, error } = await adminDb.from(table).insert(rows).select('*');
    if (error) return { ok: false, error: error.message, data: [] };
    return { ok: true, error: null, data: data || [] };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'insert error', data: [] };
  }
}

export async function POST() {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !isPrimarySuperAdmin(user)) {
      return NextResponse.json(
        { error: 'Forbidden: Strictly restricted to Primary Super Admin' },
        { status: user ? 403 : 401 }
      );
    }

    const adminDb = createAdminClient() as any;
    const todayIso = new Date().toISOString().split('T')[0];
    const tag = String(Date.now()).slice(-4);
    const summary: Record<string, number> = {};

    // =========================================================================
    // STAGE 1: SUPPLIERS, RAW MATERIALS, PO, FABRIC ROLLS & WAREHOUSE BINS
    // =========================================================================
    const supRes = await safeInsertMany(adminDb, 'suppliers', [
      {
        name: `Arvind Mills Ltd. (Demo ${tag})`,
        phone: '9825011223',
        email: 'sales@arvind-demo.in',
        gstin: '24AAACA1234F1Z5',
        address: 'Naroda Road, Ahmedabad, Gujarat',
      },
      {
        name: `YKK Zippers India (Demo ${tag})`,
        phone: '9811022334',
        email: 'orders@ykk-demo.in',
        gstin: '06AAACY4321K1Z2',
        address: 'Bawal Industrial Area, Haryana',
      },
    ]);
    summary.suppliers = supRes.data.length;
    const primarySupplier = supRes.data[0];

    const rmRes = await safeInsertMany(adminDb, 'raw_materials', [
      {
        name: `12.5oz Indigo Stretch Denim (${tag})`,
        type: 'fabric',
        unit: 'meters',
        stock_qty: 1200,
        reorder_level: 200,
        unit_price: 215,
        batch_lot_no: `LOT-ARV-${tag}`,
        shade: 'Deep Indigo',
      },
      {
        name: `YKK Brass Zipper #5 (${tag})`,
        type: 'trim',
        unit: 'pcs',
        stock_qty: 2500,
        reorder_level: 400,
        unit_price: 12,
      },
      {
        name: `Copper Rivets & Shank Buttons (${tag})`,
        type: 'trim',
        unit: 'sets',
        stock_qty: 3000,
        reorder_level: 500,
        unit_price: 8,
      },
    ]);
    summary.raw_materials = rmRes.data.length;
    const denimMat = rmRes.data[0];
    const zipMat = rmRes.data[1];

    if (primarySupplier && denimMat) {
      const poRes = await safeInsertSingle(adminDb, 'purchase_orders', {
        po_number: `DEMO-PO-${tag}`,
        supplier_id: primarySupplier.id,
        status: 'received',
        total_amount: 258000,
        expected_date: todayIso,
        notes: 'Demo inward fabric consignment from Arvind Mills',
      });
      if (poRes.ok) summary.purchase_orders = 1;

      const demoRolls = [
        {
          roll_no: `DEMO-ROL-${tag}-1`,
          raw_material_id: denimMat.id,
          mill_name: 'Arvind Mills',
          lot_no: `LOT-${tag}`,
          shade: 'Deep Indigo',
          initial_meters: 120,
          current_meters: 95,
          gsm: 390,
          width_inches: 58,
          shrinkage_length_percent: 2.5,
          shrinkage_width_percent: 1.5,
          status: 'in_stock',
        },
        {
          roll_no: `DEMO-ROL-${tag}-2`,
          raw_material_id: denimMat.id,
          mill_name: 'Arvind Mills',
          lot_no: `LOT-${tag}`,
          shade: 'Deep Indigo',
          initial_meters: 115,
          current_meters: 115,
          gsm: 390,
          width_inches: 58,
          shrinkage_length_percent: 2.5,
          shrinkage_width_percent: 1.5,
          status: 'in_stock',
        },
      ];
      let rollRes = await safeInsertMany(adminDb, 'erp_fabric_rolls', demoRolls);
      if (!rollRes.ok && String(rollRes.error || '').includes('erp_fabric_rolls_status_check')) {
        rollRes = await safeInsertMany(
          adminDb,
          'erp_fabric_rolls',
          demoRolls.map((r) => ({ ...r, status: 'available' }))
        );
      }
      summary.erp_fabric_rolls = rollRes.data.length;
    }

    const binRes = await safeInsertSingle(adminDb, 'erp_warehouse_bins', {
      bin_code: `BIN-A1-${tag}`,
      zone: 'Finished Dispatch Rack',
      rack_no: 'R1',
      capacity_pcs: 500,
      current_pcs: 120,
    });
    if (binRes.ok) summary.erp_warehouse_bins = 1;

    // =========================================================================
    // STAGE 2: STOREFRONT CATEGORIES, PRODUCTS, VARIANTS, BOMS & MACHINES
    // =========================================================================
    const { data: existingCat } = await adminDb
      .from('categories')
      .select('id')
      .limit(1)
      .maybeSingle();

    let categoryId = existingCat?.id || null;
    if (!categoryId) {
      const catRes = await safeInsertSingle(adminDb, 'categories', {
        name: "Men's Denim Jeans",
        slug: `mens-denim-${tag}`,
        is_active: true,
        sort: 1,
      });
      categoryId = catRes.data?.id || null;
      if (catRes.ok) summary.categories = 1;
    }

    const prodRes = await safeInsertMany(adminDb, 'products', [
      {
        name: `TOLAND Lot 104 Selvedge Indigo (${tag})`,
        slug: `toland-lot-104-indigo-${tag}`,
        description: '12.5oz stretch denim crafted in Nalanda with enzyme stone wash finish.',
        category_id: categoryId,
        base_price: 999,
        mrp: 1799,
        gst_percent: 5,
        hsn_code: '62034200',
        is_active: true,
      },
      {
        name: `TOLAND Lot 108 Charcoal Tapered (${tag})`,
        slug: `toland-lot-108-charcoal-${tag}`,
        description: 'Premium slim tapered charcoal denim for everyday & festive wear.',
        category_id: categoryId,
        base_price: 1199,
        mrp: 1999,
        gst_percent: 12,
        hsn_code: '62034200',
        is_active: true,
      },
    ]);
    summary.products = prodRes.data.length;
    const prod1 = prodRes.data[0];
    const prod2 = prodRes.data[1];

    let var1: any = null;
    let var2: any = null;
    if (prod1) {
      const varRes = await safeInsertMany(adminDb, 'product_variants', [
        {
          product_id: prod1.id,
          sku: `TPL-104-IND-30-${tag}`,
          size: '30',
          color: 'Indigo',
          fit: 'Slim',
          wash: 'Enzyme Stone',
          price: 999,
          stock_qty: 45,
          barcode: `TPL10430${tag}`,
        },
        {
          product_id: prod1.id,
          sku: `TPL-104-IND-32-${tag}`,
          size: '32',
          color: 'Indigo',
          fit: 'Slim',
          wash: 'Enzyme Stone',
          price: 999,
          stock_qty: 60,
          barcode: `TPL10432${tag}`,
        },
        ...(prod2
          ? [
              {
                product_id: prod2.id,
                sku: `TPL-108-CHR-32-${tag}`,
                size: '32',
                color: 'Charcoal',
                fit: 'Tapered',
                wash: 'Whiskered',
                price: 1199,
                stock_qty: 35,
                barcode: `TPL10832${tag}`,
              },
            ]
          : []),
      ]);
      summary.product_variants = varRes.data.length;
      var1 = varRes.data[0];
      var2 = varRes.data[1];

      if (denimMat) {
        const bomRes = await safeInsertMany(adminDb, 'boms', [
          {
            product_id: prod1.id,
            raw_material_id: denimMat.id,
            qty_per_unit: 1.35,
          },
          ...(zipMat
            ? [
                {
                  product_id: prod1.id,
                  raw_material_id: zipMat.id,
                  qty_per_unit: 1,
                },
              ]
            : []),
        ]);
        summary.boms = bomRes.data.length;
      }

      const techRes = await safeInsertSingle(adminDb, 'erp_tech_packs', {
        style_code: `TP-104-${tag}`,
        product_id: prod1.id,
        fabric_spec: '12.5oz 98% Cotton 2% Elastane',
        stitch_spi: '8-10 SPI Heavy Denim Thread',
        notes: 'Double chain-stitch waistband + copper rivets',
      });
      if (techRes.ok) summary.erp_tech_packs = 1;
    }

    const washRes = await safeInsertSingle(adminDb, 'erp_washing_recipes', {
      recipe_name: `Enzyme Stone + Whisker (${tag})`,
      wash_type: 'Enzyme Stone',
      duration_mins: 55,
      cost_per_piece: 42,
    });
    if (washRes.ok) summary.erp_washing_recipes = 1;

    const machRes = await safeInsertMany(adminDb, 'erp_machines', [
      {
        machine_code: `JUKI-${tag}-01`,
        name: 'Juki Heavy Lockstitch #1',
        machine_type: 'Sewing',
        floor_location: 'Line A - Nalanda',
        status: 'running',
      },
      {
        machine_code: `LASER-${tag}-02`,
        name: 'Denim Laser Whiskering #2',
        machine_type: 'Finishing',
        floor_location: 'Washing Bay',
        status: 'running',
      },
    ]);
    summary.erp_machines = machRes.data.length;

    // =========================================================================
    // STAGE 3: PRODUCTION BATCH, BUNDLES, KARIGARS, JOB WORK & QC
    // =========================================================================
    const karRes = await safeInsertMany(adminDb, 'erp_karigars', [
      {
        name: `Ramesh Master Tailor (${tag})`,
        phone: '9835012345',
        department: 'stitching',
        rate_per_piece: 48,
        is_active: true,
      },
      {
        name: `Sunita Devi Packing (${tag})`,
        phone: '9835098765',
        department: 'packing',
        rate_per_piece: 12,
        is_active: true,
      },
    ]);
    summary.erp_karigars = karRes.data.length;
    const kar1 = karRes.data[0];

    let batch1: any = null;
    if (prod1) {
      const batchRes = await safeInsertSingle(adminDb, 'production_orders', {
        order_no: `DEMO-BATCH-${tag}`,
        batch_no: `DEMO-BATCH-${tag}`,
        product_id: prod1.id,
        variant_id: var1?.id || null,
        planned_qty: 100,
        completed_qty: 60,
        status: 'in_progress',
        notes: 'Demo Lot 104 live floor batch',
      });
      batch1 = batchRes.data;
      if (batchRes.ok) summary.production_orders = 1;

      if (batch1 && kar1) {
        const jwRes = await safeInsertSingle(adminDb, 'erp_job_work_challans', {
          challan_no: `DEMO-JW-${tag}`,
          karigar_id: kar1.id,
          production_order_id: batch1.id,
          process_stage: 'stitching',
          qty_issued: 100,
          qty_returned: 60,
          qty_rejected: 2,
          rate_per_piece: 48,
          total_wage: 2880,
          paid_amount: 1500,
          payment_status: 'partial',
          status: 'partial_return',
        });
        if (jwRes.ok) summary.erp_job_work_challans = 1;

        const qcRes = await safeInsertSingle(adminDb, 'erp_qc_inspections', {
          qc_no: `DEMO-QC-${tag}`,
          inspection_type: 'final_aql',
          production_order_id: batch1.id,
          stage_name: 'finishing',
          inspected_qty: 60,
          pass_qty: 58,
          rework_qty: 1,
          reject_qty: 1,
          status: 'passed',
          inspector_name: 'Suresh QC Head',
        });
        if (qcRes.ok) summary.erp_qc_inspections = 1;

        const bndRes = await safeInsertSingle(adminDb, 'erp_production_bundles', {
          bundle_no: `DEMO-BND-${tag}`,
          production_order_id: batch1.id,
          size: '32',
          piece_qty: 30,
          current_station: 'Washing & Enzyme Bay',
          status: 'in_progress',
        });
        if (bndRes.ok) summary.erp_production_bundles = 1;
      }
    }

    if (var1) {
      const ledRes = await safeInsertSingle(adminDb, 'stock_ledger', {
        item_type: 'finished_variant',
        item_id: var1.id,
        change: 45,
        reason: 'production_in',
        ref_id: batch1?.id || null,
      });
      if (ledRes.ok) summary.stock_ledger = 1;
    }

    // =========================================================================
    // STAGE 4: D2C ORDERS, WHOLESALE, B2B INVOICE, BILTY & MARKETPLACES
    // =========================================================================
    const ordRes = await safeInsertSingle(adminDb, 'orders', {
      order_no: `DEMO-ORD-${tag}`,
      status: 'confirmed',
      payment_method: 'upi',
      payment_status: 'paid',
      subtotal: 999,
      discount: 0,
      shipping: 0,
      tax: 48,
      total: 999,
      address_snapshot: {
        name: 'Rohan Verma',
        phone: '+919876500112',
        city: 'Patna',
        state: 'Bihar',
        pincode: '800001',
        line1: 'Boring Road Crossing',
      },
    });
    if (ordRes.ok) {
      summary.orders = 1;
      if (var1) {
        await safeInsertSingle(adminDb, 'order_items', {
          order_id: ordRes.data.id,
          variant_id: var1.id,
          qty: 1,
          price: 999,
          tax: 48,
        });
      }
    }

    const wsRes = await safeInsertSingle(adminDb, 'erp_wholesale_orders', {
      quote_no: `DEMO-B2B-${tag}`,
      buyer_name: 'Hari Om Garments',
      buyer_company: 'Hari Om Textiles Patna',
      buyer_phone: '9934011223',
      buyer_gst: '10AAACH1234F1Z9',
      items: var2
        ? [
            {
              product_id: prod1?.id,
              variant_id: var2.id,
              product_name: prod1?.name || 'Lot 104 Indigo',
              size: '32',
              qty: 50,
              unit_price: 680,
              line_total: 34000,
            },
          ]
        : [],
      subtotal: 34000,
      gst_percent: 5,
      gst_amount: 1700,
      total_amount: 35700,
      paid_amount: 15000,
      payment_status: 'partial',
      status: 'dispatched',
      stock_deducted: true,
    });
    if (wsRes.ok) summary.erp_wholesale_orders = 1;

    const invRes = await safeInsertSingle(adminDb, 'erp_b2b_invoices', {
      invoice_no: `DEMO-INV-${tag}`,
      wholesale_order_id: wsRes.data?.id || null,
      party_name: 'Hari Om Textiles Patna',
      party_gstin: '10AAACH1234F1Z9',
      party_state: 'Bihar',
      hsn_code: '62034200',
      invoice_date: todayIso,
      taxable_value: 34000,
      cgst_amount: 850,
      sgst_amount: 850,
      igst_amount: 0,
      total_tax: 1700,
      round_off: 0,
      grand_total: 35700,
      paid_amount: 15000,
      total_qty: 50,
      status: 'partial',
      items: [
        {
          description: "TOLAND Men's Denim Lot 104",
          hsn_code: '62034200',
          qty: 50,
          rate: 680,
          gst_rate: 5,
          taxable_value: 34000,
        },
      ],
    });
    if (invRes.ok) summary.erp_b2b_invoices = 1;

    const trRes = await safeInsertSingle(adminDb, 'erp_transporters', {
      name: `Patna Express Cargo (${tag})`,
      phone: '9431011223',
      city: 'Patna',
      gstin: '10AABCP5566L1Z1',
    });
    if (trRes.ok) {
      summary.erp_transporters = 1;
      const biltyRes = await safeInsertSingle(adminDb, 'erp_shipment_bilty', {
        bilty_no: `DEMO-LR-${tag}`,
        transporter_id: trRes.data.id,
        invoice_id: invRes.data?.id || null,
        party_name: 'Hari Om Textiles Patna',
        destination_city: 'Patna',
        booking_date: todayIso,
        freight_mode: 'to_pay',
        freight_amount: 650,
        bales_cartons_count: 2,
        gross_weight_kg: 42,
        status: 'dispatched',
      });
      if (biltyRes.ok) summary.erp_shipment_bilty = 1;
    }

    const mktRes = await safeInsertSingle(adminDb, 'erp_marketplace_orders', {
      channel: 'amazon',
      marketplace_order_id: `DEMO-AMZ-${tag}`,
      sku: var1?.sku || `TPL-104-IND-30-${tag}`,
      title: prod1?.name || 'TOLAND Lot 104',
      order_date: todayIso,
      qty: 2,
      selling_price: 999,
      total_order_value: 1998,
      order_status: 'shipped',
      fulfillment_type: 'easy_ship',
    });
    if (mktRes.ok) summary.erp_marketplace_orders = 1;

    // =========================================================================
    // STAGE 5: HR EMPLOYEES, ACCOUNTS, EXPENSES, CRM & AUDIT LOGS
    // =========================================================================
    const empRes = await safeInsertMany(adminDb, 'erp_employees', [
      {
        emp_code: `EMP-${tag}-01`,
        name: `Amit Kumar (Floor Manager ${tag})`,
        phone: '9835500101',
        designation: 'Production Supervisor',
        department: 'production',
        employment_type: 'salaried',
        base_salary: 22000,
        is_active: true,
      },
      {
        emp_code: `FSE-${tag}-02`,
        name: `Vikash Singh (Field Sales ${tag})`,
        phone: '9835500202',
        designation: 'Field Sales Executive',
        department: 'sales_field',
        employment_type: 'salaried',
        base_salary: 18000,
        is_active: true,
      },
    ]);
    summary.erp_employees = empRes.data.length;

    if (empRes.data[0]) {
      const attRes = await safeInsertSingle(adminDb, 'erp_employee_attendance', {
        employee_id: empRes.data[0].id,
        date: todayIso,
        status: 'present',
        overtime_hours: 1.5,
        source: 'admin_manual',
      });
      if (attRes.ok) summary.erp_employee_attendance = 1;
    }

    const accRes = await safeInsertMany(adminDb, 'erp_financial_accounts', [
      {
        code: `BANK-${tag}`,
        name: `HDFC Current A/C (${tag})`,
        account_type: 'bank',
        opening_balance: 250000,
        current_balance: 263500,
        is_active: true,
      },
      {
        code: `CASH-${tag}`,
        name: `Factory Petty Cash (${tag})`,
        account_type: 'cash',
        opening_balance: 35000,
        current_balance: 32500,
        is_active: true,
      },
    ]);
    summary.erp_financial_accounts = accRes.data.length;

    const expRes = await safeInsertSingle(adminDb, 'erp_expenses', {
      title: `Factory Electricity & Generator (${tag})`,
      amount: 2500,
      category_name: 'Utilities & Power',
      expense_date: todayIso,
      payment_mode: 'cash',
      payee_vendor: 'Nalanda Power Supply',
      notes: 'Demo factory overhead entry',
    });
    if (expRes.ok) summary.erp_expenses = 1;

    const crmRes = await safeInsertSingle(adminDb, 'customers_crm', {
      name: `Hari Om Textiles Patna (${tag})`,
      phone: '9934011223',
      stage: 'repeat_buyer',
      source: 'field_sales',
    });
    if (crmRes.ok) summary.customers_crm = 1;

    const leadRes = await safeInsertSingle(adminDb, 'leads', {
      name: `Muzaffarpur Denim Hub (${tag})`,
      phone: '9431299887',
      stage: 'qualified',
      source: 'whatsapp',
    });
    if (leadRes.ok) summary.leads = 1;

    await logUserActivity({
      user,
      entityType: 'master_data_seed',
      entityId: tag,
      action: 'demo_pipeline_seeded',
      description: `Seeded connected End-to-End Demo Pipeline (Batch DEMO-BATCH-${tag} -> Storefront Lot 104 -> B2B Invoice DEMO-INV-${tag})`,
    });

    return NextResponse.json({
      success: true,
      tag,
      summary,
      message: `Full End-to-End Demo Pipeline (${tag}) seeded across Production, Storefront, B2B, HR, Finance & CRM!`,
    });
  } catch (err: any) {
    console.error('[Seed Demo Pipeline Error]:', err);
    return NextResponse.json({ error: err?.message || 'Failed to seed demo data' }, { status: 500 });
  }
}
