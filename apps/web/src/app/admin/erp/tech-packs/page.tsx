import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { TechPacksManager } from '@/components/admin/erp/tech-packs-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpTechPacksPage() {
  const supabase = createClient() as any;

  const [
    { data: techPacks },
    { data: products },
    { data: washRecipes },
  ] = await Promise.all([
    supabase
      .from('erp_tech_packs')
      .select(`
        *,
        product:products (id, name, slug),
        wash_recipe:erp_washing_recipes (id, recipe_name, wash_type)
      `)
      .order('created_at', { ascending: false }),
    supabase.from('products').select('id, name, slug').eq('is_active', true).order('name'),
    supabase.from('erp_washing_recipes').select('id, recipe_name, wash_type').order('recipe_name'),
  ]);

  return (
    <div className="space-y-6">
      <TechPacksManager
        initialTechPacks={techPacks || []}
        products={products || []}
        washRecipes={washRecipes || []}
      />
    </div>
  );
}
