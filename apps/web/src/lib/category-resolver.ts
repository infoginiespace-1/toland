/**
 * Resolves the best matching category ID from `categories` based on product name / garment type.
 * If no categories exist or none match, ensures a sensible default category exists and returns its ID.
 */
export async function resolveOrCreateProductCategoryId(
  supabase: any,
  opts: { name?: string; garmentType?: string }
): Promise<string | null> {
  const { data: cats } = await supabase
    .from('categories')
    .select('id, name, slug, is_active')
    .order('sort', { ascending: true });

  const list: Array<{ id: string; name: string; slug: string; is_active?: boolean }> = Array.isArray(cats)
    ? cats
    : [];

  const text = `${opts.name || ''} ${opts.garmentType || ''}`.toLowerCase();
  const isHalfPant =
    opts.garmentType === 'half_pant' ||
    /half[\s-]*pant|short|capri|bermuda/.test(text);
  const isShirt =
    opts.garmentType === 'shirt' || /\bshirts?\b|shirting|overshirt/.test(text);
  const isCottonLinen =
    opts.garmentType === 'cotton_linen' ||
    /\blinen\b|\blenin\b|\bchino\b|\btrouser\b|\bkhaki\b|non[\s-]*denim/.test(text) ||
    (/\bcotton\b/.test(text) && !/\bdenim\b|\bjeans\b/.test(text));
  const isCargo = /cargo|6[\s-]*pocket/.test(text);
  const isBaggy = /baggy|wide|loose|relaxed/.test(text);
  const isSlim = /slim|skinny|narrow|taper/.test(text);

  const keywordGroups: string[][] = isHalfPant
    ? [['half', 'short', 'capri'], ['denim', 'jeans', 'men']]
    : isShirt
    ? [['shirt'], ['men']]
    : isCottonLinen
    ? [['cotton', 'linen', 'chino', 'trouser'], ['men']]
    : isCargo
    ? [['cargo'], ['denim', 'jeans', 'men']]
    : isBaggy
    ? [['baggy', 'wide', 'loose', 'relaxed'], ['denim', 'jeans', 'men']]
    : isSlim
    ? [['slim', 'skinny', 'taper'], ['denim', 'jeans', 'men']]
    : [['denim', 'jeans', 'regular', 'men']];

  for (const keywords of keywordGroups) {
    const matched = list.find((c) => {
      const hay = `${c.name || ''} ${c.slug || ''}`.toLowerCase();
      return keywords.some((kw) => hay.includes(kw));
    });
    if (matched?.id) return matched.id;
  }

  if (list.length > 0 && list[0]?.id) {
    return list[0].id;
  }

  // Create default category if table is completely empty
  const defaultName = isHalfPant
    ? 'Half Pants & Shorts'
    : isShirt
    ? 'Shirts'
    : isCottonLinen
    ? 'Cotton & Linen Pants'
    : 'Denim Jeans';
  const defaultSlug = isHalfPant
    ? 'half-pants-shorts'
    : isShirt
    ? 'shirts'
    : isCottonLinen
    ? 'cotton-linen-pants'
    : 'denim-jeans';
  const { data: created } = await supabase
    .from('categories')
    .insert({
      name: defaultName,
      slug: defaultSlug,
      is_active: true,
      sort: 1,
    })
    .select('id')
    .maybeSingle();

  return created?.id || null;
}
