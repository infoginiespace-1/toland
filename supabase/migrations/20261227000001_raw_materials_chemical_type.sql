-- Allow 'chemical' as a raw_materials.type for washing chemicals & dyes stock tracking
ALTER TABLE public.raw_materials DROP CONSTRAINT IF EXISTS raw_materials_type_check;
ALTER TABLE public.raw_materials
  ADD CONSTRAINT raw_materials_type_check
  CHECK (type IN ('fabric', 'thread', 'button', 'zip', 'label', 'packaging', 'chemical'));
