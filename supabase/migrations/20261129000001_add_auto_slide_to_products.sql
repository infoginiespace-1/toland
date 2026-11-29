-- ==============================================================================
-- TOLAND DATABASE MIGRATION: Add auto_slide column to products table
-- ==============================================================================

alter table public.products
add column if not exists auto_slide boolean not null default true;

comment on column public.products.auto_slide is 'Controls whether storefront PDP auto-cycles through product images';
