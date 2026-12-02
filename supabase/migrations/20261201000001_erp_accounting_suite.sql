-- ==============================================================================
-- TOLAND ERP: Unified Accounting, Cash/Bank, Payables, CN/DN & GST Compliance Suite
-- Migration: 20261201000001_erp_accounting_suite.sql
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. ENSURE CORE ERP TABLES EXIST (Idempotent Safety for Fresh/Unmigrated DBs)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.erp_b2b_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_no TEXT NOT NULL UNIQUE,
  wholesale_order_id UUID,
  party_name TEXT NOT NULL,
  party_gstin TEXT,
  party_state TEXT NOT NULL DEFAULT 'Bihar',
  hsn_code TEXT NOT NULL DEFAULT '62034200',
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  taxable_value NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  cgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  sgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  igst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_tax NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  round_off NUMERIC(8, 2) NOT NULL DEFAULT 0.00,
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_qty INT NOT NULL DEFAULT 0,
  eway_bill_no TEXT,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid', 'cancelled')),
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_party_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  party_name TEXT NOT NULL,
  party_gstin TEXT,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('invoice', 'payment', 'return', 'debit_note', 'credit_note')),
  doc_no TEXT,
  debit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  credit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_karigar_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_name TEXT NOT NULL,
  operation_code TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'stitching',
  rate_per_piece NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  unit TEXT NOT NULL DEFAULT 'piece',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_karigar_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  karigar_id UUID NOT NULL REFERENCES public.erp_karigars(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'absent', 'half_day', 'overtime')),
  overtime_hours NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (karigar_id, date)
);

CREATE TABLE IF NOT EXISTS public.erp_karigar_wages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  karigar_id UUID NOT NULL REFERENCES public.erp_karigars(id) ON DELETE CASCADE,
  week_start_date DATE NOT NULL,
  week_end_date DATE NOT NULL,
  pieces_completed INT NOT NULL DEFAULT 0,
  operation_code TEXT NOT NULL DEFAULT 'STITCH_ASSEMBLY',
  gross_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  advance_deducted NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  net_payable NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'carried_forward')),
  payment_date TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_transporters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  gstin TEXT,
  contact_person TEXT,
  phone TEXT,
  booking_office_address TEXT,
  city TEXT DEFAULT 'Patna',
  tracking_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_shipment_bilty (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bilty_no TEXT NOT NULL,
  transporter_id UUID REFERENCES public.erp_transporters(id) ON DELETE SET NULL,
  invoice_id UUID REFERENCES public.erp_b2b_invoices(id) ON DELETE SET NULL,
  party_name TEXT NOT NULL,
  destination_city TEXT NOT NULL,
  booking_date DATE NOT NULL DEFAULT CURRENT_DATE,
  freight_mode TEXT NOT NULL DEFAULT 'to_pay' CHECK (freight_mode IN ('to_pay', 'paid', 'billed')),
  freight_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  bales_cartons_count INT NOT NULL DEFAULT 1,
  gross_weight_kg NUMERIC(10, 2),
  vehicle_no TEXT,
  eway_bill_no TEXT,
  status TEXT NOT NULL DEFAULT 'dispatched' CHECK (status IN ('booked', 'dispatched', 'in_transit', 'delivered')),
  receiver_phone TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_costings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  style_name TEXT NOT NULL,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  target_cost_per_piece NUMERIC(10, 2) NOT NULL DEFAULT 580.00,
  fabric_cost NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  trims_cost NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  labor_cost NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  washing_cost NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  overhead_cost NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 1B. PRODUCTION SCHEMA HARMONIZATION (Non-Breaking Legacy Column Alignment)
-- ------------------------------------------------------------------------------

-- erp_b2b_invoices legacy columns -> allow defaults & add canonical columns
ALTER TABLE public.erp_b2b_invoices
  ADD COLUMN IF NOT EXISTS wholesale_order_id UUID,
  ADD COLUMN IF NOT EXISTS taxable_value NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS total_tax NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS round_off NUMERIC(8, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS total_qty INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_b2b_invoices' AND column_name='subtotal') THEN
    ALTER TABLE public.erp_b2b_invoices ALTER COLUMN subtotal SET DEFAULT 0.00, ALTER COLUMN subtotal DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_b2b_invoices' AND column_name='is_interstate') THEN
    ALTER TABLE public.erp_b2b_invoices ALTER COLUMN is_interstate SET DEFAULT false, ALTER COLUMN is_interstate DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_b2b_invoices' AND column_name='total_amount') THEN
    ALTER TABLE public.erp_b2b_invoices ALTER COLUMN total_amount SET DEFAULT 0.00, ALTER COLUMN total_amount DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_b2b_invoices' AND column_name='payment_status') THEN
    ALTER TABLE public.erp_b2b_invoices ALTER COLUMN payment_status SET DEFAULT 'unpaid', ALTER COLUMN payment_status DROP NOT NULL;
  END IF;
END $$;

-- erp_party_ledger legacy columns -> allow defaults & add canonical columns
ALTER TABLE public.erp_party_ledger
  ADD COLUMN IF NOT EXISTS party_gstin TEXT,
  ADD COLUMN IF NOT EXISTS entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS doc_type TEXT DEFAULT 'invoice',
  ADD COLUMN IF NOT EXISTS doc_no TEXT,
  ADD COLUMN IF NOT EXISTS debit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS credit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_party_ledger' AND column_name='transaction_date') THEN
    ALTER TABLE public.erp_party_ledger ALTER COLUMN transaction_date SET DEFAULT CURRENT_DATE, ALTER COLUMN transaction_date DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_party_ledger' AND column_name='transaction_type') THEN
    ALTER TABLE public.erp_party_ledger ALTER COLUMN transaction_type SET DEFAULT 'invoice', ALTER COLUMN transaction_type DROP NOT NULL;
  END IF;
END $$;

-- erp_karigar_wages, attendance & rates harmonization
ALTER TABLE public.erp_karigar_wages
  ADD COLUMN IF NOT EXISTS week_start_date DATE DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS week_end_date DATE DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS operation_code TEXT DEFAULT 'STITCH_ASSEMBLY',
  ADD COLUMN IF NOT EXISTS payment_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_karigar_wages' AND column_name='wage_date') THEN
    ALTER TABLE public.erp_karigar_wages ALTER COLUMN wage_date SET DEFAULT CURRENT_DATE, ALTER COLUMN wage_date DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_karigar_wages' AND column_name='operation_name') THEN
    ALTER TABLE public.erp_karigar_wages ALTER COLUMN operation_name SET DEFAULT 'Stitching Assembly', ALTER COLUMN operation_name DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_karigar_wages' AND column_name='rate_per_piece') THEN
    ALTER TABLE public.erp_karigar_wages ALTER COLUMN rate_per_piece SET DEFAULT 0.00, ALTER COLUMN rate_per_piece DROP NOT NULL;
  END IF;
END $$;

ALTER TABLE public.erp_karigar_attendance
  ADD COLUMN IF NOT EXISTS date DATE DEFAULT CURRENT_DATE;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_karigar_attendance' AND column_name='attendance_date') THEN
    ALTER TABLE public.erp_karigar_attendance ALTER COLUMN attendance_date SET DEFAULT CURRENT_DATE, ALTER COLUMN attendance_date DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_karigar_attendance' AND column_name='hours') THEN
    ALTER TABLE public.erp_karigar_attendance ALTER COLUMN hours SET DEFAULT 8, ALTER COLUMN hours DROP NOT NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'erp_karigar_attendance_karigar_date_key'
  ) THEN
    ALTER TABLE public.erp_karigar_attendance ADD CONSTRAINT erp_karigar_attendance_karigar_date_key UNIQUE (karigar_id, date);
  END IF;
EXCEPTION WHEN others THEN NULL;
END $$;

ALTER TABLE public.erp_karigar_rates
  ADD COLUMN IF NOT EXISTS operation_code TEXT,
  ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT 'piece';

DO $$ BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS idx_erp_karigar_rates_op_code ON public.erp_karigar_rates(operation_code) WHERE operation_code IS NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

-- erp_fabric_rolls harmonization
ALTER TABLE public.erp_fabric_rolls
  ADD COLUMN IF NOT EXISTS current_meters NUMERIC(12, 2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS shrinkage_length_percent NUMERIC(5, 2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS shrinkage_width_percent NUMERIC(5, 2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS gsm NUMERIC(6, 2) DEFAULT 380;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='erp_fabric_rolls' AND column_name='available_meters') THEN
    ALTER TABLE public.erp_fabric_rolls ALTER COLUMN available_meters SET DEFAULT 0.00, ALTER COLUMN available_meters DROP NOT NULL;
  END IF;
END $$;

ALTER TABLE public.erp_transporters ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.erp_shipment_bilty ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ------------------------------------------------------------------------------
-- 2. SEQUENTIAL DOCUMENT GENERATORS FOR ACCOUNTING & TAX
-- ------------------------------------------------------------------------------

CREATE SEQUENCE IF NOT EXISTS public.production_order_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.purchase_order_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.job_work_challan_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.wholesale_order_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.qc_inspection_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.accounting_voucher_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.b2b_invoice_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.credit_debit_note_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.karigar_advance_seq START 1;

CREATE OR REPLACE FUNCTION public.next_erp_doc_no(doc_type TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  yr TEXT := to_char(now(), 'YYYY');
  seq_val BIGINT;
BEGIN
  IF doc_type = 'PRD' THEN
    seq_val := nextval('public.production_order_seq');
    RETURN 'TLD-PRD-' || yr || '-' || lpad(seq_val::text, 4, '0');
  ELSIF doc_type = 'PO' THEN
    seq_val := nextval('public.purchase_order_seq');
    RETURN 'TLD-PO-' || yr || '-' || lpad(seq_val::text, 4, '0');
  ELSIF doc_type = 'JW' THEN
    seq_val := nextval('public.job_work_challan_seq');
    RETURN 'TLD-JW-' || yr || '-' || lpad(seq_val::text, 4, '0');
  ELSIF doc_type = 'B2B' THEN
    seq_val := nextval('public.wholesale_order_seq');
    RETURN 'TLD-B2B-' || yr || '-' || lpad(seq_val::text, 4, '0');
  ELSIF doc_type = 'QC' THEN
    seq_val := nextval('public.qc_inspection_seq');
    RETURN 'TLD-QC-' || yr || '-' || lpad(seq_val::text, 4, '0');
  ELSIF doc_type = 'INV' THEN
    seq_val := nextval('public.b2b_invoice_seq');
    RETURN 'TLD-INV-' || yr || '-' || lpad(seq_val::text, 4, '0');
  ELSIF doc_type = 'VCH' THEN
    seq_val := nextval('public.accounting_voucher_seq');
    RETURN 'TLD-VCH-' || yr || '-' || lpad(seq_val::text, 4, '0');
  ELSIF doc_type = 'CN' THEN
    seq_val := nextval('public.credit_debit_note_seq');
    RETURN 'TLD-CN-' || yr || '-' || lpad(seq_val::text, 4, '0');
  ELSIF doc_type = 'DN' THEN
    seq_val := nextval('public.credit_debit_note_seq');
    RETURN 'TLD-DN-' || yr || '-' || lpad(seq_val::text, 4, '0');
  ELSIF doc_type = 'ADV' THEN
    seq_val := nextval('public.karigar_advance_seq');
    RETURN 'TLD-ADV-' || yr || '-' || lpad(seq_val::text, 4, '0');
  ELSE
    RAISE EXCEPTION 'Unsupported ERP doc_type: %', doc_type;
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. MODULE 2: FINANCIAL ACCOUNTS (CASH BOOK / BANK / CLEARING ACCOUNTS)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.erp_financial_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('cash', 'bank', 'upi', 'gateway_clearing', 'cod_clearing', 'marketplace_clearing')),
  bank_name TEXT,
  account_number TEXT,
  ifsc_code TEXT,
  opening_balance NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  current_balance NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.erp_financial_accounts (code, name, account_type, bank_name, account_number, ifsc_code, opening_balance, current_balance, is_default, notes)
VALUES
  ('CASH-GALLA', 'Factory Cash Drawer (Galla)', 'cash', NULL, NULL, NULL, 25000.00, 25000.00, true, 'Primary factory petty cash & daily karigar cash drawer'),
  ('BANK-SBI', 'SBI Current A/c (Toland Apparels)', 'bank', 'State Bank of India', '409182390192', 'SBIN0001234', 150000.00, 150000.00, true, 'Primary RTGS/NEFT current bank account - Patna'),
  ('UPI-MERCHANT', 'Business UPI QR Collection', 'upi', 'State Bank of India', 'toland@sbi', NULL, 0.00, 0.00, false, 'Direct UPI receipts from B2B buyers & walk-ins'),
  ('RAZORPAY-CLR', 'Razorpay Gateway Clearing', 'gateway_clearing', 'Razorpay', NULL, NULL, 0.00, 0.00, false, 'D2C prepaid online settlement clearing before bank credit'),
  ('COD-REMIT-CLR', 'Courier COD Remittance Clearing', 'cod_clearing', 'Shiprocket / Couriers', NULL, NULL, 0.00, 0.00, false, 'Delivered COD orders awaiting courier remittance UTR'),
  ('MKT-CLR', 'Amazon & Flipkart Settlement Clearing', 'marketplace_clearing', 'Marketplaces', NULL, NULL, 0.00, 0.00, false, 'Marketplace net payout holding account before bank verification')
ON CONFLICT (code) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 4. MODULE 1: UNIFIED ACCOUNTING VOUCHERS (DAY BOOK & AUTO-POSTING LEDGER)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.erp_accounting_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_no TEXT NOT NULL UNIQUE,
  voucher_date DATE NOT NULL DEFAULT CURRENT_DATE,
  voucher_type TEXT NOT NULL CHECK (voucher_type IN (
    'receipt', 'payment', 'contra', 'journal', 'sales', 'purchase', 'expense', 'payroll', 'credit_note', 'debit_note'
  )),
  account_id UUID REFERENCES public.erp_financial_accounts(id) ON DELETE SET NULL,
  contra_account_id UUID REFERENCES public.erp_financial_accounts(id) ON DELETE SET NULL,
  party_type TEXT CHECK (party_type IN ('customer', 'supplier', 'karigar', 'transporter', 'marketplace', 'internal')),
  party_id UUID,
  party_name TEXT,
  party_gstin TEXT,
  taxable_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  cgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  sgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  igst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  gst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  tds_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(14, 2) NOT NULL CHECK (total_amount >= 0),
  payment_mode TEXT DEFAULT 'bank_transfer' CHECK (payment_mode IN ('cash', 'bank_transfer', 'upi', 'cheque', 'razorpay', 'cod', 'adjustment', 'credit')),
  utr_ref TEXT,
  source_module TEXT,
  source_id UUID,
  is_reconciled BOOLEAN NOT NULL DEFAULT false,
  reconciled_at TIMESTAMPTZ,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 5. MODULE 3: SUPPLIER PAYABLES LEDGER, KARIGAR ADVANCES & CREDIT/DEBIT NOTES
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.erp_supplier_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name TEXT NOT NULL,
  supplier_gstin TEXT,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('purchase_bill', 'payment', 'debit_note', 'opening_balance')),
  doc_no TEXT,
  po_id UUID REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  debit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,  -- Payments made / Debit Notes (reduces payable)
  credit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00, -- Bills raised (increases payable)
  balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00,       -- Running payable balance owed to supplier
  payment_mode TEXT,
  utr_ref TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_karigar_advances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_no TEXT NOT NULL UNIQUE,
  karigar_id UUID NOT NULL REFERENCES public.erp_karigars(id) ON DELETE CASCADE,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('advance_given', 'wage_deduction', 'cash_refund')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  account_id UUID REFERENCES public.erp_financial_accounts(id) ON DELETE SET NULL,
  payment_mode TEXT DEFAULT 'cash' CHECK (payment_mode IN ('cash', 'upi', 'bank_transfer', 'payroll_deduction')),
  utr_ref TEXT,
  wage_id UUID REFERENCES public.erp_karigar_wages(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_credit_debit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  note_no TEXT NOT NULL UNIQUE,
  note_type TEXT NOT NULL CHECK (note_type IN ('credit_note', 'debit_note')),
  party_type TEXT NOT NULL CHECK (party_type IN ('customer', 'supplier')),
  party_name TEXT NOT NULL,
  party_gstin TEXT,
  party_state TEXT NOT NULL DEFAULT 'Bihar',
  ref_doc_no TEXT,
  ref_invoice_id UUID REFERENCES public.erp_b2b_invoices(id) ON DELETE SET NULL,
  ref_po_id UUID REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  note_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reason TEXT NOT NULL,
  taxable_value NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
  cgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  sgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  igst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_tax NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'adjusted', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 6. UPGRADE EXISTING TABLES FOR GST INPUT TAX CREDIT (ITC) & RECONCILIATION
-- ------------------------------------------------------------------------------

ALTER TABLE public.erp_expenses
  ADD COLUMN IF NOT EXISTS gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS gst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS supplier_gstin TEXT,
  ADD COLUMN IF NOT EXISTS hsn_sac_code TEXT,
  ADD COLUMN IF NOT EXISTS is_itc_eligible BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tds_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES public.erp_financial_accounts(id) ON DELETE SET NULL;

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS cgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS sgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS igst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS hsn_code TEXT DEFAULT '5209',
  ADD COLUMN IF NOT EXISTS supplier_gstin TEXT,
  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES public.erp_financial_accounts(id) ON DELETE SET NULL;

ALTER TABLE public.erp_b2b_invoices
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS total_qty INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE public.erp_marketplace_settlements
  ADD COLUMN IF NOT EXISTS is_reconciled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES public.erp_financial_accounts(id) ON DELETE SET NULL;

-- ------------------------------------------------------------------------------
-- 7. INDEXES & RLS POLICIES
-- ------------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_erp_vouchers_date ON public.erp_accounting_vouchers(voucher_date DESC);
CREATE INDEX IF NOT EXISTS idx_erp_vouchers_type ON public.erp_accounting_vouchers(voucher_type);
CREATE INDEX IF NOT EXISTS idx_erp_vouchers_account ON public.erp_accounting_vouchers(account_id);
CREATE INDEX IF NOT EXISTS idx_erp_vouchers_source ON public.erp_accounting_vouchers(source_module, source_id);
CREATE INDEX IF NOT EXISTS idx_erp_supplier_ledger_supplier ON public.erp_supplier_ledger(supplier_id, entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_erp_karigar_advances_karigar ON public.erp_karigar_advances(karigar_id, entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_erp_cd_notes_date ON public.erp_credit_debit_notes(note_date DESC);
CREATE INDEX IF NOT EXISTS idx_erp_b2b_invoices_date ON public.erp_b2b_invoices(invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_erp_party_ledger_party ON public.erp_party_ledger(party_name, entry_date DESC);

ALTER TABLE public.erp_b2b_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_party_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_karigar_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_karigar_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_karigar_wages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_transporters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_shipment_bilty ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_costings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_financial_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_accounting_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_supplier_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_karigar_advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_credit_debit_notes ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  DROP POLICY IF EXISTS "Admins manage erp_b2b_invoices" ON public.erp_b2b_invoices;
  CREATE POLICY "Admins manage erp_b2b_invoices" ON public.erp_b2b_invoices FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_party_ledger" ON public.erp_party_ledger;
  CREATE POLICY "Admins manage erp_party_ledger" ON public.erp_party_ledger FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_karigar_rates" ON public.erp_karigar_rates;
  CREATE POLICY "Admins manage erp_karigar_rates" ON public.erp_karigar_rates FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_karigar_attendance" ON public.erp_karigar_attendance;
  CREATE POLICY "Admins manage erp_karigar_attendance" ON public.erp_karigar_attendance FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_karigar_wages" ON public.erp_karigar_wages;
  CREATE POLICY "Admins manage erp_karigar_wages" ON public.erp_karigar_wages FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_transporters" ON public.erp_transporters;
  CREATE POLICY "Admins manage erp_transporters" ON public.erp_transporters FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_shipment_bilty" ON public.erp_shipment_bilty;
  CREATE POLICY "Admins manage erp_shipment_bilty" ON public.erp_shipment_bilty FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_costings" ON public.erp_costings;
  CREATE POLICY "Admins manage erp_costings" ON public.erp_costings FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_financial_accounts" ON public.erp_financial_accounts;
  CREATE POLICY "Admins manage erp_financial_accounts" ON public.erp_financial_accounts FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_accounting_vouchers" ON public.erp_accounting_vouchers;
  CREATE POLICY "Admins manage erp_accounting_vouchers" ON public.erp_accounting_vouchers FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_supplier_ledger" ON public.erp_supplier_ledger;
  CREATE POLICY "Admins manage erp_supplier_ledger" ON public.erp_supplier_ledger FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_karigar_advances" ON public.erp_karigar_advances;
  CREATE POLICY "Admins manage erp_karigar_advances" ON public.erp_karigar_advances FOR ALL TO authenticated USING (public.is_admin());

  DROP POLICY IF EXISTS "Admins manage erp_credit_debit_notes" ON public.erp_credit_debit_notes;
  CREATE POLICY "Admins manage erp_credit_debit_notes" ON public.erp_credit_debit_notes FOR ALL TO authenticated USING (public.is_admin());
EXCEPTION WHEN others THEN NULL;
END $$;
