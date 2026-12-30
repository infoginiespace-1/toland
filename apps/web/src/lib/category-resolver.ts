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
    /3[\s-]*quarter|half[\s-]*pant|short|capri|bermuda/.test(text);
  const isShirt =
    opts.garmentType === 'shirt' || /\bshirts?\b|shirting|overshirt/.test(text);
  const isTrouser =
    /\blinen\b|\blenin\b|\bchino\b|\btrouser\b/.test(text);
  const isCottonJeans =
    opts.garmentType === 'cotton_linen' ||
    /\bkhaki\b|non[\s-]*denim|\bcotton\b/.test(text);

  const keywordGroups: string[][] = isHalfPant
    ? [['3 quarter', '3-quarter', 'half', 'short', 'capri'], ['denim']]
    : isShirt
    ? [['shirt'], ['denim']]
    : isTrouser
    ? [['trouser', 'linen', 'chino'], ['cotton']]
    : isCottonJeans
    ? [['cotton'], ['trouser']]
    : [['denim', 'jeans']];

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
    ? '3 Quarter Pants'
    : isShirt
    ? 'Shirts'
    : isTrouser
    ? 'Trousers'
    : isCottonJeans
    ? 'Cotton Jeans'
    : 'Denim Jeans';
  const defaultSlug = isHalfPant
    ? '3-quarter-pants'
    : isShirt
    ? 'shirts'
    : isTrouser
    ? 'trousers'
    : isCottonJeans
    ? 'cotton-jeans'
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
