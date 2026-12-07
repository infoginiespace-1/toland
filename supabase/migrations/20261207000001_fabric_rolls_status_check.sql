-- Harmonize erp_fabric_rolls.status CHECK constraint so both legacy and modern UI status values work cleanly
ALTER TABLE public.erp_fabric_rolls
  DROP CONSTRAINT IF EXISTS erp_fabric_rolls_status_check;

ALTER TABLE public.erp_fabric_rolls
  ADD CONSTRAINT erp_fabric_rolls_status_check
  CHECK (status IN ('in_stock', 'available', 'on_cutting_table', 'in_cutting', 'consumed', 'rejected', 'damaged'));
