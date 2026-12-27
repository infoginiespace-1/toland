-- Multi-Director Approval & Sehmati Engine (3 Directors: Shubhjeet Kumar, Abhay Sharma, Sonu Kumar)
CREATE TABLE IF NOT EXISTS public.erp_approval_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_key text NOT NULL UNIQUE,
  label text NOT NULL,
  module text NOT NULL,
  threshold_amount numeric(14, 2) NOT NULL DEFAULT 0,
  required_count int NOT NULL DEFAULT 2 CHECK (required_count BETWEEN 1 AND 3),
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.erp_director_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_key text NOT NULL,
  module text NOT NULL,
  entity_type text,
  entity_id text,
  title text NOT NULL,
  description text,
  amount numeric(14, 2) NOT NULL DEFAULT 0,
  required_count int NOT NULL DEFAULT 2 CHECK (required_count BETWEEN 1 AND 3),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_by_id uuid,
  requested_by_name text,
  votes jsonb NOT NULL DEFAULT '[]'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.erp_approval_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_director_approvals ENABLE ROW LEVEL SECURITY;
