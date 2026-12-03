import { buildTolandVariantSku, inferLotFromText } from './sku-helper';

export interface ProductCategoryOption {
  id: string;
  name: string;
  slug: string;
}

export interface ParsedVariantDraft {
  size: string;
  fit: string;
  wash: string;
  color: string;
  stock_qty: number;
  sku: string;
  price?: number;
}

export interface ParsedProductAutofill {
  name: string;
  slug: string;
  category_id: string;
  description: string;
  base_price: number;
  mrp: number;
  gst_percent: number;
  hsn_code: string;
  meta_title: string;
  meta_description: string;
  variants: ParsedVariantDraft[];
  ai_summary?: string;
  is_simulated?: boolean;
}

export function slugifyProductName(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 70);
}

function shortCode(text: string, len = 4): string {
  const clean = String(text || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return (clean || 'GEN').slice(0, len);
}

export function matchBestCategoryId(
  textHint: string,
  categories: ProductCategoryOption[],
  explicitId?: string
): string {
  if (explicitId && categories.some((c) => c.id === explicitId)) {
    return explicitId;
  }
  const q = textHint.toLowerCase();
  const exact = categories.find(
    (c) => q.includes(c.name.toLowerCase()) || q.includes(c.slug.toLowerCase())
  );
  if (exact) return exact.id;

  // Keyword heuristics for denim fits
  const keywords = ['baggy', 'slim', 'straight', 'relaxed', 'cargo', 'jacket', 'jogger', 'bootcut', 'skinny'];
  for (const kw of keywords) {
    if (q.includes(kw)) {
      const cat = categories.find(
        (c) => c.name.toLowerCase().includes(kw) || c.slug.toLowerCase().includes(kw)
      );
      if (cat) return cat.id;
    }
  }
  return categories[0]?.id || '';
}

export function normalizeAutofillPayload(
  raw: any,
  userPrompt: string,
  categories: ProductCategoryOption[]
): ParsedProductAutofill {
  const cleanName = String(raw?.name || '').trim() || 'Toland Signature Denim Jeans';
  const cleanSlug = slugifyProductName(raw?.slug || cleanName) || `toland-denim-${Date.now()}`;
  const basePrice = Math.max(0, Number(raw?.base_price || raw?.selling_price || 999)) || 999;
  const mrpRaw = Number(raw?.mrp || 0);
  const mrp = mrpRaw >= basePrice ? mrpRaw : Math.round(basePrice * 1.6);

  const gstExplicit = Number(raw?.gst_percent);
  const gstPercent =
    gstExplicit === 5 || gstExplicit === 12 || gstExplicit === 18 || gstExplicit === 28
      ? gstExplicit
      : basePrice <= 1000
      ? 5
      : 12;

  const matchedCategoryId = matchBestCategoryId(
    `${raw?.category_name || ''} ${cleanName} ${userPrompt}`,
    categories,
    raw?.category_id
  );

  const styleCode = inferLotFromText(`${cleanName} ${cleanSlug}`, shortCode(cleanSlug.replace(/toland/gi, ''), 5));
  const seenSkus = new Set<string>();

  const rawVariants = Array.isArray(raw?.variants) ? raw.variants : [];
  const variants: ParsedVariantDraft[] = rawVariants
    .map((v: any, idx: number) => {
      const size = String(v?.size || '32').trim();
      const color = String(v?.color || 'Indigo').trim();
      const fit = String(v?.fit || 'Regular').trim();
      const wash = String(v?.wash || `${color} Wash`).trim();
      const stockQty = Math.max(0, Math.round(Number(v?.stock_qty ?? 20)));
      let sku = String(v?.sku || '').trim().toUpperCase();
      if (!sku) {
        sku = buildTolandVariantSku({
          color,
          size,
          lot: v?.lot || styleCode,
          garmentType: cleanName,
        });
      }
      if (seenSkus.has(sku)) {
        sku = `${sku}-${idx + 1}`;
      }
      seenSkus.add(sku);
      return {
        size,
        fit,
        wash,
        color,
        stock_qty: stockQty,
        sku,
        price: v?.price ? Number(v.price) : basePrice,
      };
    })
    .filter((v: ParsedVariantDraft) => Boolean(v.size));

  const fallbackVariants: ParsedVariantDraft[] =
    variants.length > 0
      ? variants
      : ['28', '30', '32', '34'].map((sz) => ({
          size: sz,
          fit: 'Regular',
          wash: 'Raw Indigo',
          color: 'Indigo',
          stock_qty: 20,
          sku: buildTolandVariantSku({
            color: 'Indigo',
            size: sz,
            lot: styleCode,
            garmentType: cleanName,
          }),
          price: basePrice,
        }));

  const metaTitle =
    String(raw?.meta_title || `${cleanName} | TOLAND Denim`).trim().slice(0, 70);
  const metaDescription =
    String(
      raw?.meta_description ||
        raw?.description ||
        `Shop ${cleanName} direct from TOLAND Nalanda factory. Premium heavyweight cotton denim.`
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160);

  return {
    name: cleanName,
    slug: cleanSlug,
    category_id: matchedCategoryId,
    description:
      String(raw?.description || '').trim() ||
      `Crafted at TOLAND's Nalanda manufacturing unit, ${cleanName} combines durable heavyweight denim construction with clean finishing and all-day comfort.`,
    base_price: basePrice,
    mrp,
    gst_percent: gstPercent,
    hsn_code: String(raw?.hsn_code || '620342').trim() || '620342',
    meta_title: metaTitle,
    meta_description: metaDescription,
    variants: fallbackVariants,
    ai_summary: raw?.ai_summary ? String(raw.ai_summary) : undefined,
    is_simulated: Boolean(raw?.is_simulated),
  };
}

export function buildDeterministicProductFallback(
  userPrompt: string,
  fileNames: string[],
  categories: ProductCategoryOption[]
): ParsedProductAutofill {
  const prompt = userPrompt.trim();
  const lower = prompt.toLowerCase();

  // Extract price & MRP
  const mrpMatch = lower.match(/mrp[\s:₹rs.-]*(\d{3,5})/i);
  const priceMatch = lower.match(/(?:rate|price|rs\.?|₹|bechna|selling)[\s:]*(\d{3,5})/i);
  const genericNums = (prompt.match(/\b\d{3,5}\b/g) || []).map(Number).filter((n) => n >= 250 && n <= 9999);
  const basePrice = priceMatch ? Number(priceMatch[1]) : genericNums[0] || 999;
  const mrp = mrpMatch ? Number(mrpMatch[1]) : genericNums.find((n) => n > basePrice) || Math.round(basePrice * 1.6);

  // Extract stock quantity
  const stockMatch = lower.match(/(?:stock|qty|quantity|pcs|piece)[\s:]*(\d{1,5})|(\d{1,5})[\s-]*(?:pcs|piece|pieces|stock)/i);
  const stockQty = stockMatch ? Number(stockMatch[1] || stockMatch[2]) : 20;

  // Extract denim waist/apparel sizes
  const sizeMatches = Array.from(new Set((prompt.match(/\b(26|28|30|32|34|36|38|40|S|M|L|XL|XXL)\b/g) || [])));
  const sizes = sizeMatches.length > 0 ? sizeMatches : ['28', '30', '32', '34'];

  // Extract colors
  const knownColors = [
    'Light Blue',
    'Ice Blue',
    'Dark Blue',
    'Mid Blue',
    'Sky Blue',
    'Indigo',
    'Raw Indigo',
    'Charcoal',
    'Black',
    'Grey',
    'Gray',
    'Olive',
    'Khaki',
    'Beige',
    'White',
    'Navy',
    'Brown',
  ];
  const matchedColors = knownColors.filter((c) => lower.includes(c.toLowerCase()));
  const colors = matchedColors.length > 0 ? matchedColors.slice(0, 4) : ['Indigo'];

  // Extract fit
  const fitMap: Array<[string, string]> = [
    ['baggy', 'Baggy Fit'],
    ['loose', 'Loose Fit'],
    ['slim', 'Slim Fit'],
    ['straight', 'Straight Fit'],
    ['relaxed', 'Relaxed Fit'],
    ['cargo', 'Cargo Fit'],
    ['bootcut', 'Bootcut'],
    ['skinny', 'Skinny Fit'],
  ];
  const fitFound = fitMap.find(([kw]) => lower.includes(kw))?.[1] || 'Regular';

  // Guess product name
  let guessedName = '';
  const nameMatch = prompt.match(/(?:name|naam|product)[\s:is-]+([^\n,.]+)/i);
  if (nameMatch?.[1]) {
    guessedName = nameMatch[1].trim();
  } else if (prompt) {
    guessedName = `Toland ${fitFound} ${colors[0]} Denim Jeans`;
  } else if (fileNames.length > 0) {
    guessedName = fileNames[0].replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim();
  } else {
    guessedName = 'Toland Premium Denim Jeans';
  }

  const variants: ParsedVariantDraft[] = [];
  for (const color of colors) {
    for (const size of sizes) {
      variants.push({
        size,
        fit: fitFound,
        wash: `${color} Wash`,
        color,
        stock_qty: stockQty,
        sku: '',
        price: basePrice,
      });
    }
  }

  return normalizeAutofillPayload(
    {
      name: guessedName,
      base_price: basePrice,
      mrp,
      description: `${guessedName} — Factory-direct ${fitFound.toLowerCase()} denim crafted in ${colors.join(
        ', '
      )} colorway(s). Available in sizes ${sizes.join(', ')} with reinforced stitching and breathable cotton comfort.`,
      variants,
      ai_summary: `Parsed ${colors.length} color(s) × ${sizes.length} size(s) = ${variants.length} variants (Fallback mode).`,
      is_simulated: true,
    },
    prompt,
    categories
  );
}
