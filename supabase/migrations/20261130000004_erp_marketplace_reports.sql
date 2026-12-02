-- ========================================================================
-- TOLAND ERP: Amazon & Flipkart Marketplace Daily Reports & Settlements
-- Migration: 20261130000004_erp_marketplace_reports.sql
-- ========================================================================

CREATE TABLE IF NOT EXISTS public.erp_marketplace_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel TEXT NOT NULL CHECK (channel IN ('amazon', 'flipkart', 'meesho', 'myntra')),
    marketplace_order_id TEXT NOT NULL,
    sku TEXT NOT NULL,
    title TEXT NOT NULL,
    order_date DATE NOT NULL DEFAULT CURRENT_DATE,
    qty INT NOT NULL DEFAULT 1,
    selling_price NUMERIC(10,2) NOT NULL,
    shipping_charged NUMERIC(10,2) DEFAULT 0,
    total_order_value NUMERIC(10,2) NOT NULL,
    order_status TEXT NOT NULL DEFAULT 'shipped' CHECK (order_status IN ('shipped', 'delivered', 'returned', 'rto', 'cancelled')),
    fulfillment_type TEXT NOT NULL DEFAULT 'easy_ship' CHECK (fulfillment_type IN ('fba', 'easy_ship', 'flipkart_fulfilled', 'self_ship')),
    courier_partner TEXT,
    tracking_id TEXT,
    customer_city TEXT,
    customer_state TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_marketplace_settlements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel TEXT NOT NULL CHECK (channel IN ('amazon', 'flipkart', 'meesho', 'myntra')),
    settlement_id TEXT NOT NULL UNIQUE,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    gross_sales NUMERIC(12,2) NOT NULL,
    commission_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
    closing_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
    shipping_weight_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
    payment_gateway_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
    pick_pack_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
    tds_tcs_tax NUMERIC(10,2) NOT NULL DEFAULT 0,
    other_penalties NUMERIC(10,2) NOT NULL DEFAULT 0,
    total_deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
    net_bank_payout NUMERIC(12,2) NOT NULL,
    payout_status TEXT NOT NULL DEFAULT 'credited' CHECK (payout_status IN ('credited', 'pending', 'under_dispute')),
    bank_reference_utr TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_marketplace_discrepancies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel TEXT NOT NULL CHECK (channel IN ('amazon', 'flipkart')),
    marketplace_order_id TEXT NOT NULL,
    sku TEXT NOT NULL,
    factory_weight_g INT NOT NULL DEFAULT 650,
    charged_weight_g INT NOT NULL,
    excess_fee_deducted NUMERIC(10,2) NOT NULL,
    claim_status TEXT NOT NULL DEFAULT 'flagged' CHECK (claim_status IN ('flagged', 'claim_filed', 'reimbursed', 'rejected')),
    claim_id TEXT,
    reimbursed_amount NUMERIC(10,2) DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexing
CREATE INDEX IF NOT EXISTS idx_erp_marketplace_orders_channel ON public.erp_marketplace_orders(channel);
CREATE INDEX IF NOT EXISTS idx_erp_marketplace_orders_date ON public.erp_marketplace_orders(order_date DESC);
CREATE INDEX IF NOT EXISTS idx_erp_marketplace_settlements_channel ON public.erp_marketplace_settlements(channel);
CREATE INDEX IF NOT EXISTS idx_erp_marketplace_settlements_date ON public.erp_marketplace_settlements(period_end DESC);

-- Enable RLS
ALTER TABLE public.erp_marketplace_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_marketplace_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_marketplace_discrepancies ENABLE ROW LEVEL SECURITY;

-- Policies for Authenticated Admin & Staff
DROP POLICY IF EXISTS "Admins and staff can manage marketplace orders" ON public.erp_marketplace_orders;
CREATE POLICY "Admins and staff can manage marketplace orders"
    ON public.erp_marketplace_orders FOR ALL
    TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'super_admin', 'staff', 'sales_crm')
    ));

DROP POLICY IF EXISTS "Admins and staff can manage marketplace settlements" ON public.erp_marketplace_settlements;
CREATE POLICY "Admins and staff can manage marketplace settlements"
    ON public.erp_marketplace_settlements FOR ALL
    TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'super_admin', 'staff', 'sales_crm')
    ));

DROP POLICY IF EXISTS "Admins and staff can manage marketplace discrepancies" ON public.erp_marketplace_discrepancies;
CREATE POLICY "Admins and staff can manage marketplace discrepancies"
    ON public.erp_marketplace_discrepancies FOR ALL
    TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'super_admin', 'staff', 'sales_crm')
    ));

-- Seed Initial Realistic Amazon & Flipkart Marketplace Orders
INSERT INTO public.erp_marketplace_orders 
    (channel, marketplace_order_id, sku, title, order_date, qty, selling_price, total_order_value, order_status, fulfillment_type, courier_partner, tracking_id, customer_city, customer_state)
VALUES
    ('amazon', '402-8819201-9921821', 'TLND-DNM-SLM-32', 'Toland Men Slim Fit Mid Blue 14oz Selvedge Denim', CURRENT_DATE - INTERVAL '2 days', 1, 1899.00, 1899.00, 'delivered', 'easy_ship', 'Amazon Shipping', 'ATS-DEL-9921', 'Bengaluru', 'Karnataka'),
    ('amazon', '403-1192842-8821910', 'TLND-DNM-STR-34', 'Toland Men Straight Leg Dark Indigo Vintage Denim', CURRENT_DATE - INTERVAL '3 days', 1, 1999.00, 1999.00, 'delivered', 'fba', 'Amazon Prime Logistics', 'FBA-BOM-4412', 'Mumbai', 'Maharashtra'),
    ('amazon', '405-7721839-4410291', 'TLND-DNM-CARGO-30', 'Toland Heavyweight Utility Denim Cargo Pant', CURRENT_DATE - INTERVAL '4 days', 2, 2299.00, 4598.00, 'delivered', 'easy_ship', 'Amazon Shipping', 'ATS-DEL-4410', 'Gurugram', 'Haryana'),
    ('amazon', '408-9920182-3310291', 'TLND-DNM-SLM-30', 'Toland Men Slim Fit Mid Blue 14oz Selvedge Denim', CURRENT_DATE - INTERVAL '5 days', 1, 1899.00, 1899.00, 'rto', 'easy_ship', 'Amazon Shipping', 'ATS-DEL-7781', 'Patna', 'Bihar'),
    ('flipkart', 'OD3399182910291000', 'TLND-DNM-SLM-32', 'Toland Men Slim Fit Mid Blue 14oz Selvedge Denim', CURRENT_DATE - INTERVAL '1 day', 1, 1799.00, 1799.00, 'shipped', 'flipkart_fulfilled', 'Ekart Logistics', 'FMPC00992182', 'Hyderabad', 'Telangana'),
    ('flipkart', 'OD3388172619283000', 'TLND-DNM-STR-32', 'Toland Men Straight Leg Dark Indigo Vintage Denim', CURRENT_DATE - INTERVAL '3 days', 1, 1899.00, 1899.00, 'delivered', 'flipkart_fulfilled', 'Ekart Logistics', 'FMPC00881920', 'Pune', 'Maharashtra'),
    ('flipkart', 'OD3377162518274000', 'TLND-DNM-TNK-36', 'Toland Men Tapered Fit Enzyme Washed Jeans', CURRENT_DATE - INTERVAL '6 days', 1, 1699.00, 1699.00, 'returned', 'flipkart_fulfilled', 'Ekart Logistics', 'FMPC00771829', 'Lucknow', 'Uttar Pradesh');

-- Seed Settlements
INSERT INTO public.erp_marketplace_settlements 
    (channel, settlement_id, period_start, period_end, gross_sales, commission_fee, closing_fee, shipping_weight_fee, payment_gateway_fee, pick_pack_fee, tds_tcs_tax, other_penalties, total_deductions, net_bank_payout, payout_status, bank_reference_utr)
VALUES
    ('amazon', 'AMZ-SETTL-202611-W3', CURRENT_DATE - INTERVAL '14 days', CURRENT_DATE - INTERVAL '7 days', 248500.00, 37275.00, 9940.00, 24850.00, 4970.00, 7455.00, 4970.00, 1200.00, 90660.00, 157840.00, 'credited', 'CMS/NEFT/AMZ/88192801'),
    ('flipkart', 'FK-SETTL-202611-W3', CURRENT_DATE - INTERVAL '14 days', CURRENT_DATE - INTERVAL '7 days', 189400.00, 26516.00, 7576.00, 18940.00, 3788.00, 5682.00, 3788.00, 850.00, 67140.00, 122260.00, 'credited', 'YESB/NEFT/FK/99218291');

-- Seed Discrepancies
INSERT INTO public.erp_marketplace_discrepancies
    (channel, marketplace_order_id, sku, factory_weight_g, charged_weight_g, excess_fee_deducted, claim_status, claim_id, notes)
VALUES
    ('amazon', '402-8819201-9921821', 'TLND-DNM-SLM-32', 650, 1350, 68.00, 'flagged', NULL, 'Amazon Easy Ship slab 1kg-1.5kg applied instead of 500g-1kg. Discrepancy: +700g.'),
    ('flipkart', 'OD3388172619283000', 'TLND-DNM-STR-32', 680, 1400, 55.00, 'claim_filed', 'SPF-DISP-99281', 'Flipkart Ekart charged volumetric weight without box dimensions proof.');
