-- ========================================================================
-- TOLAND ERP: Factory Operational Expenses & Overhead Module
-- Migration: 20261130000003_erp_expenses_and_sales_analytics.sql
-- ========================================================================

CREATE TABLE IF NOT EXISTS public.erp_expense_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    is_direct_cost BOOLEAN DEFAULT false,
    display_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed Standard Garment & Denim Factory Expense Categories
INSERT INTO public.erp_expense_categories (code, name, description, is_direct_cost, display_order)
VALUES
    ('RENT', 'Factory & Godown Rent', 'Monthly lease for manufacturing unit, cutting floor, and finished goods warehouse', false, 1),
    ('POWER_FUEL', 'Electricity & Boiler Fuel', 'Heavy 3-phase industrial power, washing boiler diesel/briquet fuel, generator backup', false, 2),
    ('MACH_SPARES', 'Machinery Spares & Consumables', 'Sewing needles, looper parts, folder attachments, cutter blades, machine oil', false, 3),
    ('WASH_CHEM', 'Washing & Finishing Chemicals', 'Industrial enzymes, softeners, pumice stones, bleach, resin, silicone sprays', true, 4),
    ('PACKAGING', 'Packaging Materials', 'Master carton boxes, polybags, hanger packs, size stickers, branded security tape', true, 5),
    ('SALARY_ADMIN', 'Staff Salaries & Admin Wages', 'Floor supervisors, master pattern cutter, QC checking team, guard & office staff', false, 6),
    ('FREIGHT', 'Logistics & Inward/Outward Freight', 'Raw fabric mill transportation, washing laundry tempo, courier deliveries', true, 7),
    ('PETTY_CASH', 'Petty Cash & Chai-Pani', 'Daily factory refreshments, urgent hardware runs, cleaning supplies', false, 8),
    ('MARKETING', 'E-Commerce Marketing & Ads', 'Meta/Google ads spend, shoot models, cataloging costs', false, 9),
    ('MISC_OVERHEAD', 'Repairs & Miscellaneous Overhead', 'Civil repairs, electrical fixtures, printer paper, software subscriptions', false, 10)
ON CONFLICT (code) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    is_direct_cost = EXCLUDED.is_direct_cost,
    display_order = EXCLUDED.display_order;

-- Factory Expenses / Vouchers Table
CREATE TABLE IF NOT EXISTS public.erp_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    voucher_no TEXT NOT NULL UNIQUE,
    category_id UUID REFERENCES public.erp_expense_categories(id) ON DELETE SET NULL,
    category_name TEXT NOT NULL,
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    title TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    payment_mode TEXT NOT NULL DEFAULT 'cash' CHECK (payment_mode IN ('cash', 'bank_transfer', 'upi', 'cheque')),
    payee_vendor TEXT,
    invoice_bill_no TEXT,
    job_challan_id UUID REFERENCES public.erp_job_work_challans(id) ON DELETE SET NULL,
    batch_reference TEXT,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexing for fast reporting by date, category, and payment mode
CREATE INDEX IF NOT EXISTS idx_erp_expenses_date ON public.erp_expenses(expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_erp_expenses_category ON public.erp_expenses(category_id);
CREATE INDEX IF NOT EXISTS idx_erp_expenses_payment_mode ON public.erp_expenses(payment_mode);
CREATE INDEX IF NOT EXISTS idx_erp_expenses_challan ON public.erp_expenses(job_challan_id);

-- Enable RLS
ALTER TABLE public.erp_expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_expenses ENABLE ROW LEVEL SECURITY;

-- Policies for Authenticated Admin & Staff
DROP POLICY IF EXISTS "Admins and staff can manage expense categories" ON public.erp_expense_categories;
CREATE POLICY "Admins and staff can manage expense categories"
    ON public.erp_expense_categories FOR ALL
    TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'super_admin', 'staff')
    ));

DROP POLICY IF EXISTS "Admins and staff can manage expenses" ON public.erp_expenses;
CREATE POLICY "Admins and staff can manage expenses"
    ON public.erp_expenses FOR ALL
    TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'super_admin', 'staff')
    ));

-- Seed initial real factory operational expense vouchers
INSERT INTO public.erp_expenses (voucher_no, category_name, expense_date, title, amount, payment_mode, payee_vendor, invoice_bill_no, notes)
VALUES
    ('EXP-2026-1101', 'Factory & Godown Rent', CURRENT_DATE - INTERVAL '15 days', 'Factory Shed Unit 1 & Finishing Floor Monthly Rent', 65000.00, 'bank_transfer', 'Mahaveer Industrial Compound', 'MIC/NOV-26/102', 'Monthly lease payment'),
    ('EXP-2026-1102', 'Electricity & Boiler Fuel', CURRENT_DATE - INTERVAL '12 days', 'Industrial 3-Phase Power Bill & Boiler Diesel for Steam Ironing', 38400.00, 'bank_transfer', 'State Power Corp & Bharat Petroleum', 'EB-9921827', 'High consumption due to continuous batch washing & curing'),
    ('EXP-2026-1103', 'Machinery Spares & Consumables', CURRENT_DATE - INTERVAL '10 days', 'Groz-Beckert Heavy Needles (100pk) + Golden Eagle Thread Snips + Spindle Oil', 5800.00, 'cash', 'Shree Balaji Sewing Spares Co.', 'SBS-4412', 'Stock replacement for flatlock & feed-off-the-arm machines'),
    ('EXP-2026-1104', 'Washing & Finishing Chemicals', CURRENT_DATE - INTERVAL '8 days', 'Bio-Polishing Enzyme (50L Drum) + Cationic Silicone Softener', 19500.00, 'upi', 'TexChem Specialty Formulations', 'TC-8891', 'Used in Vintage Washed Slim-Fit batches'),
    ('EXP-2026-1105', 'Packaging Materials', CURRENT_DATE - INTERVAL '6 days', '3-Ply Corrugated Master Cartons (200 Pcs) & Toland Branded Polybags', 14200.00, 'bank_transfer', 'National Paper & Packaging Corp', 'NP-5501', 'Heavy gauge packaging for e-com dispatch'),
    ('EXP-2026-1106', 'Staff Salaries & Admin Wages', CURRENT_DATE - INTERVAL '4 days', 'Master Pattern Cutter & Final QC Supervisors Mid-Month Stoppage Advance', 28000.00, 'bank_transfer', 'Staff Payroll Account', 'SAL-NOV-W2', 'Supervisor & QC monthly fixed salaries'),
    ('EXP-2026-1107', 'Logistics & Inward/Outward Freight', CURRENT_DATE - INTERVAL '3 days', 'Fabric Mill Inward Logistics from Ahmedabad (2,500 Meters Denim)', 8900.00, 'upi', 'Gujarat-Delhi Road Carrier (Bilty 4921)', 'BTY-4921', 'Tempo transport to factory gate'),
    ('EXP-2026-1108', 'Petty Cash & Chai-Pani', CURRENT_DATE - INTERVAL '1 day', 'Daily Floor Tea, Refreshments, Overtime Snacks & Emergency Hardware Supplies', 3450.00, 'cash', 'Factory Petty Cash Drawer', 'PC-VOUCH-88', 'Voucher signed by Factory Supervisor')
ON CONFLICT (voucher_no) DO NOTHING;
