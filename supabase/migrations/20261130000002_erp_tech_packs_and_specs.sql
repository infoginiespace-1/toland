-- 20261130000002_erp_tech_packs_and_specs.sql
-- Tech Pack & Garment Spec Measurement Sheet (Sampling Module)

CREATE TABLE IF NOT EXISTS public.erp_tech_packs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  style_code VARCHAR(100) UNIQUE NOT NULL,
  style_name VARCHAR(255) NOT NULL,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  season VARCHAR(100) DEFAULT 'AW-2026',
  fit_type VARCHAR(100) DEFAULT 'Slim Straight',
  fabric_details TEXT DEFAULT '14.5oz Indigo Selvedge Denim, 100% Ring Spun Cotton, 3/1 Right-Hand Twill',
  wash_recipe_id UUID REFERENCES public.erp_washing_recipes(id) ON DELETE SET NULL,
  wash_type VARCHAR(100) DEFAULT 'Vintage Stone Wash & Enzyme Soften',
  thread_specs TEXT DEFAULT 'Tex 80 Gold Topstitch, Tex 40 Navy Seaming, 8-9 SPI, Clean Chainstitch',
  hardware_specs TEXT DEFAULT 'Toland 27mm Brass Shank Button, 9mm Flat Copper Rivets, YKK #5 Brass Zipper',
  sample_stage VARCHAR(50) DEFAULT 'proto_sample', -- 'proto_sample', 'fit_sample', 'wash_sample', 'pp_sample', 'top_sample'
  approval_status VARCHAR(50) DEFAULT 'draft', -- 'draft', 'sample_in_stitching', 'measure_pending', 'approved_gold_seal', 'rejected_alteration'
  graded_specs JSONB NOT NULL DEFAULT '[]',
  sample_measurements JSONB DEFAULT '{}',
  shrinkage_warp_pct NUMERIC(5,2) DEFAULT 3.00,
  shrinkage_weft_pct NUMERIC(5,2) DEFAULT 2.00,
  approved_by VARCHAR(255),
  approved_at TIMESTAMPTZ,
  comments TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index
CREATE INDEX IF NOT EXISTS idx_erp_tech_packs_status ON public.erp_tech_packs(approval_status);
CREATE INDEX IF NOT EXISTS idx_erp_tech_packs_product ON public.erp_tech_packs(product_id);

-- RLS
ALTER TABLE public.erp_tech_packs ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  DROP POLICY IF EXISTS "erp_tech_packs_all" ON public.erp_tech_packs;
  CREATE POLICY "erp_tech_packs_all" ON public.erp_tech_packs FOR ALL TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN others THEN NULL;
END $$;

-- Seed Default Master Tech Pack for Toland 14oz Selvedge Denim
INSERT INTO public.erp_tech_packs (
  style_code,
  style_name,
  season,
  fit_type,
  fabric_details,
  wash_type,
  thread_specs,
  hardware_specs,
  sample_stage,
  approval_status,
  graded_specs,
  sample_measurements,
  shrinkage_warp_pct,
  shrinkage_weft_pct,
  comments
) VALUES (
  'TP-TLD-SLV-01',
  'Toland 14oz Heavy Selvedge Slim Straight Denim',
  'AW-2026 Core Collection',
  'Slim Straight',
  '14.5oz Indigo Selvedge Denim, 100% Long Staple Cotton, Shuttle Loom Red Line Selvedge',
  'Vintage Stone Wash with 3D Whisker & Resin Dip',
  'Tex 80 Gold contrast topstitch, Tex 40 Navy chainstitch inseam, 8-9 stitches per inch',
  'Antique brass branded shank button, 9mm copper rivets, genuine veg-tan leather back patch',
  'pp_sample',
  'approved_gold_seal',
  '[
    {"pom_code": "POM-01", "name": "Waist (Straight Across Top)", "tol_cm": 1.0, "s28": 76.0, "s30": 81.0, "s32": 86.0, "s34": 91.0, "s36": 96.0, "s38": 101.0},
    {"pom_code": "POM-02", "name": "Low Hip / Seat (7in below waistband)", "tol_cm": 1.5, "s28": 94.0, "s30": 99.0, "s32": 104.0, "s34": 109.0, "s36": 114.0, "s38": 119.0},
    {"pom_code": "POM-03", "name": "Front Rise (incl. waistband)", "tol_cm": 0.5, "s28": 25.0, "s30": 26.0, "s32": 27.0, "s34": 28.0, "s36": 29.0, "s38": 30.0},
    {"pom_code": "POM-04", "name": "Back Rise (incl. waistband)", "tol_cm": 0.8, "s28": 36.0, "s30": 37.0, "s32": 38.0, "s34": 39.0, "s36": 40.0, "s38": 41.0},
    {"pom_code": "POM-05", "name": "Thigh Width (1in below crotch)", "tol_cm": 0.8, "s28": 28.0, "s30": 29.5, "s32": 31.0, "s34": 32.5, "s36": 34.0, "s38": 35.5},
    {"pom_code": "POM-06", "name": "Knee Width (14in below crotch)", "tol_cm": 0.6, "s28": 19.5, "s30": 20.5, "s32": 21.5, "s34": 22.5, "s36": 23.5, "s38": 24.5},
    {"pom_code": "POM-07", "name": "Leg Opening / Bottom Hem", "tol_cm": 0.5, "s28": 17.0, "s30": 17.5, "s32": 18.0, "s34": 18.5, "s36": 19.0, "s38": 19.5},
    {"pom_code": "POM-08", "name": "Inseam Length (Crotch to Hem)", "tol_cm": 1.0, "s28": 81.0, "s30": 81.0, "s32": 82.0, "s34": 82.0, "s36": 83.0, "s38": 83.0},
    {"pom_code": "POM-09", "name": "Waistband Height", "tol_cm": 0.3, "s28": 4.0, "s30": 4.0, "s32": 4.0, "s34": 4.0, "s36": 4.0, "s38": 4.0},
    {"pom_code": "POM-10", "name": "Zipper Fly Length", "tol_cm": 0.5, "s28": 14.0, "s30": 14.5, "s32": 15.0, "s34": 15.5, "s36": 16.0, "s38": 16.5}
  ]'::jsonb,
  '{
    "sample_size": "32",
    "measured_waist": 86.2,
    "measured_hip": 104.5,
    "measured_front_rise": 27.0,
    "measured_back_rise": 38.1,
    "measured_thigh": 31.0,
    "measured_knee": 21.6,
    "measured_leg_opening": 18.0,
    "measured_inseam": 82.0,
    "measured_by": "Masterji Ramesh",
    "inspection_date": "2026-11-28",
    "result": "Passed Gold Seal - Bulk Cut Allowed"
  }'::jsonb,
  3.20,
  1.80,
  'Gold Seal approval signed off. Pattern balance and crotch curvature tested on live mannequin. Approved for bulk production cutting.'
) ON CONFLICT (style_code) DO NOTHING;
