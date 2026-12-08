import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';
import { buildTolandVariantSku, inferLotFromText } from '@/lib/sku-helper';
import { resolveOrCreateProductCategoryId } from '@/lib/category-resolver';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('products');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const categoryId = searchParams.get('categoryId') || '';
    const status = searchParams.get('status') || ''; // 'active' | 'inactive' | 'all'

    let query = supabase
      .from('products')
      .select(`
        *,
        category:categories(id, name, slug),
        variants:product_variants(*),
        images:product_images(*)
      `)
      .order('created_at', { ascending: false });

    if (search) {
      query = query.or(`name.ilike.%${search}%,slug.ilike.%${search}%`);
    }

    if (categoryId) {
      query = query.eq('category_id', categoryId);
    }

    if (status === 'active') {
      query = query.eq('is_active', true);
    } else if (status === 'inactive') {
      query = query.eq('is_active', false);
    }

    const { data: products, error } = await query;

    if (error) {
      throw error;
    }

    return NextResponse.json({ success: true, products: products || [] });
  } catch (err: any) {
    console.error('[Admin Products GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('products');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const body = await request.json();

    if (body.action === 'fix_uncategorized') {
      const adminDb = createAdminClient() as any;
      const { data: uncatProds, error: fetchErr } = await adminDb
        .from('products')
        .select('id, name')
        .is('category_id', null);
      if (fetchErr) throw fetchErr;

      let fixedCount = 0;
      for (const p of uncatProds || []) {
        const catId = await resolveOrCreateProductCategoryId(adminDb, { name: p.name });
        if (catId) {
          const { error: updErr } = await adminDb
            .from('products')
            .update({ category_id: catId })
            .eq('id', p.id);
          if (!updErr) fixedCount++;
        }
      }
      return NextResponse.json({
        success: true,
        fixed_count: fixedCount,
        message: `Assigned categories to ${fixedCount} uncategorized product(s)!`,
      });
    }

    const {
      name,
      slug,
      description,
      category_id,
      base_price,
      mrp,
      gst_percent = 12,
      hsn_code = '620342',
      is_active = true,
      is_featured = false,
      auto_slide = true,
      meta_title,
      meta_description,
      variants = [],
      images = [],
    } = body;

    if (!name || !slug || !base_price) {
      return NextResponse.json(
        { error: 'Name, slug, and base price are required' },
        { status: 400 }
      );
    }

    // 1. Insert product
    const insertPayload: any = {
      name,
      slug,
      description: description || null,
      category_id: category_id || null,
      base_price: Number(base_price),
      mrp: mrp ? Number(mrp) : Number(base_price),
      gst_percent: Number(gst_percent),
      hsn_code: hsn_code || '620342',
      is_active: Boolean(is_active),
      is_featured: Boolean(is_featured),
      meta_title: meta_title || null,
      meta_description: meta_description || null,
    };
    if (auto_slide !== undefined) {
      insertPayload.auto_slide = Boolean(auto_slide);
    }

    let product: any;
    let productError: any;

    const { data: res1, error: err1 } = (await (supabase.from('products') as any)
      .insert(insertPayload)
      .select('*')
      .single()) as any;

    if (err1 && (err1.code === 'PGRST204' || err1.message?.includes('auto_slide'))) {
      delete insertPayload.auto_slide;
      const { data: res2, error: err2 } = (await (supabase.from('products') as any)
        .insert(insertPayload)
        .select('*')
        .single()) as any;
      product = res2;
      productError = err2;
    } else {
      product = res1;
      productError = err1;
    }

    if (productError || !product) {
      throw productError || new Error('Failed to create product');
    }

    const productId = product.id;

    // 2. Insert variants
    const variantIdByColor = new Map<string, string>();
    if (variants && variants.length > 0) {
      const inferredLot = inferLotFromText(`${name || ''} ${slug || ''}`);
      const seenSkus = new Set<string>();
      const variantRows = variants.map((v: any, index: number) => {
        const sizeVal = String(v.size || '32').trim();
        const colorVal = String(v.color || 'Indigo').trim();
        let generatedSku =
          String(v.sku || '').trim().toUpperCase() ||
          buildTolandVariantSku({
            color: colorVal,
            size: sizeVal,
            lot: v.lot || inferredLot,
          });
        if (seenSkus.has(generatedSku)) {
          generatedSku = `${generatedSku}-${index + 1}`;
        }
        seenSkus.add(generatedSku);
        return {
          product_id: productId,
          sku: generatedSku,
          size: sizeVal,
          fit: v.fit || 'Regular',
          color: colorVal,
          wash: v.wash || 'Raw',
          price: v.price ? Number(v.price) : Number(base_price),
          stock_qty: Number(v.stock_qty || 0),
          barcode: v.barcode || generatedSku,
        };
      });

      const { data: insertedVariants } = await (supabase.from('product_variants') as any)
        .insert(variantRows as any)
        .select('id, color');
      for (const iv of insertedVariants || []) {
        const cKey = String(iv.color || '').trim().toLowerCase();
        if (cKey && !variantIdByColor.has(cKey)) {
          variantIdByColor.set(cKey, iv.id);
        }
      }
    }

    // 3. Insert images
    if (images && images.length > 0) {
      const imageRows = images.map((img: any, index: number) => {
        const colorTag = typeof img === 'object' && img?.color_tag ? String(img.color_tag).trim().toLowerCase() : '';
        const resolvedVariantId = colorTag ? variantIdByColor.get(colorTag) || null : null;
        return {
          product_id: productId,
          variant_id: resolvedVariantId,
          path: typeof img === 'string' ? img : img.path,
          sort: typeof img.sort === 'number' ? img.sort : index,
        };
      });

      await supabase.from('product_images').insert(imageRows as any);
    }

    // Storefront cache revalidation
    try {
      revalidatePath('/products');
      revalidatePath('/');
      if (product.slug) {
        revalidatePath(`/products/${product.slug}`);
      }
    } catch (e) {
      console.warn('[Revalidate Warning]:', e);
    }

    return NextResponse.json({ success: true, product });
  } catch (err: any) {
    console.error('[Admin Products POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const isQuickToggle =
      body?.action === 'toggle_active' ||
      (body?.is_active !== undefined && !body?.name && !body?.base_price);

    const auth = await verifyApiPermission(
      isQuickToggle ? ['products', 'erp_production'] : 'products'
    );
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const {
      id,
      action,
      name,
      slug,
      description,
      category_id,
      base_price,
      mrp,
      gst_percent,
      hsn_code,
      is_active,
      is_featured,
      auto_slide,
      meta_title,
      meta_description,
      variants,
      images,
    } = body;

    if (!id) {
      return NextResponse.json({ error: 'Product ID is required for update' }, { status: 400 });
    }

    // Quick toggle active / 1-click publish
    if (action === 'toggle_active' || (is_active !== undefined && !name && !base_price)) {
      const toggleUpdate: Record<string, any> = {
        is_active: Boolean(is_active),
        updated_at: new Date().toISOString(),
      };
      if (is_featured !== undefined) {
        toggleUpdate.is_featured = Boolean(is_featured);
      }

      const { data: toggled, error: toggleErr } = (await (supabase.from('products') as any)
        .update(toggleUpdate)
        .eq('id', id)
        .select('*')
        .single()) as any;

      if (toggleErr) throw toggleErr;

      try {
        revalidatePath('/products');
        revalidatePath('/');
        if (toggled?.slug) {
          revalidatePath(`/products/${toggled.slug}`);
        }
      } catch (e) {
        console.warn('[Revalidate Warning]:', e);
      }

      return NextResponse.json({
        success: true,
        product: toggled,
        message: toggled.is_active ? 'Product published to Storefront' : 'Product moved to Draft',
      });
    }

    // 1. Update product base record
    const updatePayload: any = {
      name,
      slug,
      description: description || null,
      category_id: category_id || null,
      base_price: Number(base_price),
      mrp: mrp ? Number(mrp) : Number(base_price),
      gst_percent: Number(gst_percent),
      hsn_code: hsn_code || '620342',
      is_active: Boolean(is_active),
      is_featured: Boolean(is_featured),
      meta_title: meta_title || null,
      meta_description: meta_description || null,
      updated_at: new Date().toISOString(),
    };
    if (auto_slide !== undefined) {
      updatePayload.auto_slide = Boolean(auto_slide);
    }

    let updatedProduct: any;
    let updateError: any;

    const { data: uRes1, error: uErr1 } = (await (supabase.from('products') as any)
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single()) as any;

    if (uErr1 && (uErr1.code === 'PGRST204' || uErr1.message?.includes('auto_slide'))) {
      delete updatePayload.auto_slide;
      const { data: uRes2, error: uErr2 } = (await (supabase.from('products') as any)
        .update(updatePayload)
        .eq('id', id)
        .select('*')
        .single()) as any;
      updatedProduct = uRes2;
      updateError = uErr2;
    } else {
      updatedProduct = uRes1;
      updateError = uErr1;
    }

    if (updateError) {
      throw updateError;
    }

    // 2. Update variants in-place (preserving variant UUIDs referenced by production batches & orders)
    if (variants && variants.length > 0) {
      const { data: oldVariants } = (await supabase
        .from('product_variants')
        .select('id, size, color, sku, stock_qty')
        .eq('product_id', id)) as any;

      const prevStockByKey = new Map<string, number>();
      const prevStockBySize = new Map<string, number>();
      const oldById = new Map<string, any>();
      const oldBySku = new Map<string, any>();
      const oldByColorSize = new Map<string, any>();
      const oldBySize = new Map<string, any>();
      const matchedOldIds = new Set<string>();

      for (const ov of oldVariants || []) {
        const szKey = String(ov.size || '').trim();
        const colKey = String(ov.color || '').trim().toLowerCase();
        const compKey = `${colKey}::${szKey.toLowerCase()}`;
        prevStockByKey.set(compKey, Number(ov.stock_qty || 0));
        prevStockBySize.set(szKey, Math.max(prevStockBySize.get(szKey) || 0, Number(ov.stock_qty || 0)));
        if (ov.id) oldById.set(ov.id, ov);
        if (ov.sku) oldBySku.set(String(ov.sku).trim().toLowerCase(), ov);
        if (szKey && !oldByColorSize.has(compKey)) oldByColorSize.set(compKey, ov);
        if (szKey && !oldBySize.has(szKey.toLowerCase())) oldBySize.set(szKey.toLowerCase(), ov);
      }

      const inferredLot = inferLotFromText(`${name || ''} ${slug || ''}`);
      const seenSkus = new Set<string>();
      const variantRows = variants.map((v: any, index: number) => {
        const sizeVal = String(v.size || '32').trim();
        const colorVal = String(v.color || 'Indigo').trim();
        let generatedSku =
          String(v.sku || '').trim().toUpperCase() ||
          buildTolandVariantSku({
            color: colorVal,
            size: sizeVal,
            lot: v.lot || inferredLot,
          });
        if (seenSkus.has(generatedSku)) {
          generatedSku = `${generatedSku}-${index + 1}`;
        }
        seenSkus.add(generatedSku);
        return {
          _clientId: v.id as string | undefined,
          product_id: id,
          sku: generatedSku,
          size: sizeVal,
          fit: v.fit || 'Regular',
          color: colorVal,
          wash: v.wash || 'Raw',
          price: v.price ? Number(v.price) : Number(base_price),
          stock_qty: Number(v.stock_qty || 0),
          barcode: v.barcode || generatedSku,
        };
      });

      const toInsert: any[] = [];
      for (const row of variantRows) {
        const { _clientId, ...dbFields } = row;
        const compKey = `${String(dbFields.color || '').trim().toLowerCase()}::${String(dbFields.size || '').trim().toLowerCase()}`;
        const matched =
          (_clientId && oldById.get(_clientId)) ||
          oldBySku.get(String(dbFields.sku).trim().toLowerCase()) ||
          oldByColorSize.get(compKey) ||
          oldBySize.get(String(dbFields.size).trim().toLowerCase());

        if (matched && !matchedOldIds.has(matched.id)) {
          matchedOldIds.add(matched.id);
          await (supabase.from('product_variants') as any)
            .update({
              ...dbFields,
              updated_at: new Date().toISOString(),
            })
            .eq('id', matched.id);
        } else {
          toInsert.push(dbFields);
        }
      }

      if (toInsert.length > 0) {
        await supabase.from('product_variants').insert(toInsert as any);
      }

      const removedIds = (oldVariants || [])
        .map((ov: any) => ov.id)
        .filter((oldId: string) => oldId && !matchedOldIds.has(oldId));

      if (removedIds.length > 0) {
        try {
          await supabase.from('product_variants').delete().in('id', removedIds);
        } catch (delErr) {
          console.warn('[Variant Cleanup Warning]:', delErr);
        }
      }

      // Find sizes that transitioned from 0 (or missing) to > 0 stock
      const restockedSizes = new Set(
        variantRows
          .filter((vr: any) => {
            const sz = String(vr.size || '').trim();
            return Number(vr.stock_qty || 0) > 0 && (prevStockBySize.get(sz) ?? 0) <= 0;
          })
          .map((vr: any) => String(vr.size || '').trim())
      );

      if (restockedSizes.size > 0 && updatedProduct?.is_active !== false) {
        try {
          const adminDb = createAdminClient();
          const { data: waitingLeads } = (await adminDb
            .from('leads')
            .select('id, phone, name, notes')
            .eq('source', 'out_of_stock_alert')
            .eq('stage', 'new')
            .ilike('notes', `%Product ID: ${id}%`)) as any;

          for (const lead of waitingLeads || []) {
            const sizeMatch = String(lead.notes || '').match(/Size:\s*([^|]+)/i);
            const reqSize = sizeMatch ? sizeMatch[1].trim() : '';
            if (reqSize && reqSize !== 'N/A' && !restockedSizes.has(reqSize)) continue;

            const cleanPhone = String(lead.phone || '').replace(/\D/g, '');
            if (cleanPhone.length < 10) continue;

            const prodLink = `https://toland-web.vercel.app/products/${updatedProduct?.slug || slug}`;
            const waText =
              `🎉 *BACK IN STOCK ALERT — TOLAND Denim!*\n\n` +
              `Namaste! Aapke wait kiye hue *${updatedProduct?.name || name}*` +
              `${reqSize && reqSize !== 'N/A' ? ` (Waist Size: *${reqSize}*)` : ''} ka fresh batch hamari Nalanda unit se ready ho kar stock me aa gaya hai!\n\n` +
              `👉 *Order Now Before It Sells Out:*\n${prodLink}`;

            await (adminDb.from('wa_messages') as any).insert({
              direction: 'outbound',
              phone: cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone,
              body: waText,
              priority: 1,
              template_key: 'back_in_stock_alert',
              status: 'queued',
              metadata: { product_id: id, size: reqSize, lead_id: lead.id },
            });

            await (adminDb.from('leads') as any)
              .update({
                stage: 'contacted',
                notes: `${lead.notes || ''} | Auto-notified back-in-stock on ${new Date().toISOString().split('T')[0]}`,
              })
              .eq('id', lead.id);
          }
        } catch (alertErr) {
          console.warn('[Back-in-Stock Alert Warning]:', alertErr);
        }
      }
    }

    // 3. Refresh images (preserving/updating variant_id color tag links)
    if (images) {
      const { data: currentVariants } = await (supabase.from('product_variants') as any)
        .select('id, color')
        .eq('product_id', id);

      const variantIdByColor = new Map<string, string>();
      const validVariantIds = new Set<string>();
      for (const cv of currentVariants || []) {
        if (cv.id) validVariantIds.add(cv.id);
        const cKey = String(cv.color || '').trim().toLowerCase();
        if (cKey && !variantIdByColor.has(cKey)) {
          variantIdByColor.set(cKey, cv.id);
        }
      }

      await supabase.from('product_images').delete().eq('product_id', id);
      if (images.length > 0) {
        const imageRows = images.map((img: any, index: number) => {
          const hasExplicitTag = typeof img === 'object' && img !== null && 'color_tag' in img;
          const colorTag = hasExplicitTag ? String(img.color_tag || '').trim().toLowerCase() : '';
          let resolvedVariantId: string | null = null;
          if (hasExplicitTag) {
            resolvedVariantId = colorTag ? variantIdByColor.get(colorTag) || null : null;
          } else if (img?.variant_id && validVariantIds.has(img.variant_id)) {
            resolvedVariantId = img.variant_id;
          }
          return {
            product_id: id,
            variant_id: resolvedVariantId,
            path: typeof img === 'string' ? img : img.path,
            sort: typeof img.sort === 'number' ? img.sort : index,
          };
        });
        await supabase.from('product_images').insert(imageRows as any);
      }
    }

    // Storefront cache revalidation
    try {
      revalidatePath('/products');
      revalidatePath('/');
      if (updatedProduct?.slug) {
        revalidatePath(`/products/${updatedProduct.slug}`);
      }
    } catch (e) {
      console.warn('[Revalidate Warning]:', e);
    }

    return NextResponse.json({ success: true, product: updatedProduct });
  } catch (err: any) {
    console.error('[Admin Products PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('products');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Product ID is required' }, { status: 400 });
    }

    const { data: prod } = (await supabase.from('products').select('slug').eq('id', id).single()) as any;

    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) {
      throw error;
    }

    try {
      revalidatePath('/products');
      revalidatePath('/');
      if (prod?.slug) {
        revalidatePath(`/products/${prod.slug}`);
      }
    } catch (e) {
      console.warn('[Revalidate Warning]:', e);
    }

    return NextResponse.json({ success: true, message: 'Product deleted' });
  } catch (err: any) {
    console.error('[Admin Products DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
