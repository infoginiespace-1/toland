-- Add stage_metadata JSONB column to production_stages for rich stage-wise tracking
-- (Cutting: master, fabric roll, issued/unused/wastage meters, avg m/pc;
--  Stitching/Washing/Finishing/Packing: karigar/master, recipe, warehouse bin, etc.)
ALTER TABLE public.production_stages
  ADD COLUMN IF NOT EXISTS stage_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
