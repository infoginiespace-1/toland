import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { WashingRecipesManager } from '@/components/admin/erp/washing-recipes-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpWashingRecipesPage() {
  const supabase = createClient() as any;

  const { data: recipes } = await supabase
    .from('erp_washing_recipes')
    .select('*')
    .order('created_at', { ascending: false });

  return (
    <div className="space-y-6">
      <WashingRecipesManager initialRecipes={(recipes || []) as any[]} />
    </div>
  );
}
