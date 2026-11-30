-- 20261130000001_erp_bundles_and_line_balancing.sql
-- Real-time Bundle QR Tracking & WIP Line Balancing for Denim Manufacturing

CREATE TABLE IF NOT EXISTS public.erp_production_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  section VARCHAR(50) NOT NULL DEFAULT 'stitching',
  default_station VARCHAR(100),
  machine_type VARCHAR(100),
  standard_smv NUMERIC(6,2) DEFAULT 1.50,
  piece_rate NUMERIC(8,2) DEFAULT 2.50,
  sequence_order INT NOT NULL DEFAULT 1,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_production_bundles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bundle_no VARCHAR(100) UNIQUE NOT NULL,
  production_order_id UUID NOT NULL REFERENCES public.production_orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  size VARCHAR(20) NOT NULL,
  lot_no VARCHAR(50),
  piece_qty INT NOT NULL DEFAULT 20,
  qr_code VARCHAR(255) NOT NULL,
  current_operation_id UUID REFERENCES public.erp_production_operations(id) ON DELETE SET NULL,
  current_station VARCHAR(100) DEFAULT 'Cutting Table',
  status VARCHAR(50) DEFAULT 'cut_ready', -- 'cut_ready', 'in_progress', 'hold_defect', 'completed'
  completed_operations_count INT DEFAULT 0,
  total_operations_count INT DEFAULT 10,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_bundle_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bundle_id UUID NOT NULL REFERENCES public.erp_production_bundles(id) ON DELETE CASCADE,
  operation_id UUID NOT NULL REFERENCES public.erp_production_operations(id) ON DELETE CASCADE,
  station_name VARCHAR(100) NOT NULL,
  scanned_by_karigar_id UUID REFERENCES public.erp_karigars(id) ON DELETE SET NULL,
  karigar_name VARCHAR(255),
  machine_id UUID REFERENCES public.erp_machines(id) ON DELETE SET NULL,
  pass_qty INT NOT NULL DEFAULT 20,
  defect_qty INT NOT NULL DEFAULT 0,
  defect_reason TEXT,
  cycle_time_seconds INT DEFAULT 0,
  scanned_at TIMESTAMPTZ DEFAULT NOW(),
  notes TEXT
);

-- Indexes for lightning fast floor barcode scanning & line balancing aggregation
CREATE INDEX IF NOT EXISTS idx_erp_bundles_order ON public.erp_production_bundles(production_order_id);
CREATE INDEX IF NOT EXISTS idx_erp_bundles_qr ON public.erp_production_bundles(qr_code);
CREATE INDEX IF NOT EXISTS idx_erp_bundles_status ON public.erp_production_bundles(status);
CREATE INDEX IF NOT EXISTS idx_erp_bundles_station ON public.erp_production_bundles(current_station);
CREATE INDEX IF NOT EXISTS idx_erp_bundle_scans_bundle ON public.erp_bundle_scans(bundle_id);
CREATE INDEX IF NOT EXISTS idx_erp_bundle_scans_operation ON public.erp_bundle_scans(operation_id);
CREATE INDEX IF NOT EXISTS idx_erp_bundle_scans_karigar ON public.erp_bundle_scans(scanned_by_karigar_id);

-- Enable RLS
ALTER TABLE public.erp_production_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_production_bundles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_bundle_scans ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  DROP POLICY IF EXISTS "erp_operations_all" ON public.erp_production_operations;
  CREATE POLICY "erp_operations_all" ON public.erp_production_operations FOR ALL TO authenticated USING (true) WITH CHECK (true);

  DROP POLICY IF EXISTS "erp_bundles_all" ON public.erp_production_bundles;
  CREATE POLICY "erp_bundles_all" ON public.erp_production_bundles FOR ALL TO authenticated USING (true) WITH CHECK (true);

  DROP POLICY IF EXISTS "erp_bundle_scans_all" ON public.erp_bundle_scans;
  CREATE POLICY "erp_bundle_scans_all" ON public.erp_bundle_scans FOR ALL TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN others THEN NULL;
END $$;

-- Seed Default Standard Denim Stitching & Assembly Operations
INSERT INTO public.erp_production_operations 
(code, name, section, default_station, machine_type, standard_smv, piece_rate, sequence_order)
VALUES
('OP-01', 'Front Pocket & Coin Pocket Stitch', 'stitching', 'Stitching Line A - Stn 1', 'Single Needle Lockstitch', 1.20, 2.20, 1),
('OP-02', 'Zipper Fly & J-Stitch Formation', 'stitching', 'Stitching Line A - Stn 2', 'Single Needle Lockstitch', 1.50, 2.50, 2),
('OP-03', 'Back Pocket Hem & Decorative Stitch', 'stitching', 'Stitching Line A - Stn 3', 'Twin Needle Lockstitch', 1.80, 3.00, 3),
('OP-04', 'Back Yoke & Back Rise Join', 'stitching', 'Stitching Line A - Stn 4', '5-Thread Overlock (Safety Stitch)', 1.10, 2.00, 4),
('OP-05', 'Side Seam & Inseam Join', 'stitching', 'Stitching Line A - Stn 5', 'Feed-of-the-Arm Chainstitch', 2.00, 3.50, 5),
('OP-06', 'Kansai Waistband Attachment', 'stitching', 'Stitching Line A - Stn 6', 'Multi-Needle Kansai Special', 2.20, 4.00, 6),
('OP-07', 'Belt Loops & Critical Bartacks', 'stitching', 'Stitching Line A - Stn 7', 'Computerized Bartack Machine', 1.40, 2.40, 7),
('OP-08', 'Bottom Leg Hemming', 'stitching', 'Stitching Line A - Stn 8', 'Cylinder Bed Chainstitch Hemmer', 0.90, 1.60, 8),
('OP-09', 'Buttonhole & Shank Button Riveting', 'finishing', 'Finishing Station 1', 'Eyelet Buttonhole & Pneumatic Press', 1.00, 1.80, 9),
('OP-10', 'End-Line QC Inspection & Trimming', 'finishing', 'QC Line Audit Table', 'Manual Inspection Station', 1.50, 2.00, 10)
ON CONFLICT (code) DO NOTHING;
