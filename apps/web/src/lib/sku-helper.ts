/**
 * Shared TOLAND Variant SKU & Lot Normalization Utilities
 * Format: TPL-COLOR-SIZE-LOT (strictly 4 hyphen-separated uppercase tokens)
 * Examples:
 *   - Color "B Grey", Size "28", Lot "03"              -> TPL-BGREY-28-03
 *   - Color "Dark Blue", Size "32", Lot "52"          -> TPL-DARKBLUE-32-52
 *   - Color "Slate Blue", Size "34", Lot "30 (Half Pant)" -> TPL-SLATEBLUE-34-30HP
 */

export interface TolandSkuInput {
  color?: string | null;
  size?: string | number | null;
  lot?: string | number | null;
  garmentType?: string | null;
  prefix?: string;
}

export interface ParsedLotMeta {
  lotRaw: string;
  lotCode: string;
  garmentType: 'half_pant' | 'shirt' | 'cotton_linen' | 'jeans';
  garmentLabel: string;
  defaultProductName: string;
  defaultSlug: string;
  categoryKeywords: string[];
}

/**
 * Strips spaces, hyphens, and special characters into a clean uppercase token.
 */
export function normalizeSkuToken(value: string | number | null | undefined, fallback: string): string {
  const clean = String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return clean || fallback;
}

/**
 * Normalizes a lot/design label into a clean lot code while preserving leading zeros
 * and distinguishing Half Pant lots (e.g. "30 (Half Pant)" -> "30HP") from full-length lots ("30").
 */
export function normalizeLotCode(
  lotRaw: string | number | null | undefined,
  garmentTypeHint?: string | null
): string {
  const raw = String(lotRaw ?? '').trim();
  const combinedHint = `${raw} ${garmentTypeHint || ''}`.toLowerCase();
  const isHalfPant =
    combinedHint.includes('half pant') ||
    combinedHint.includes('halfpant') ||
    combinedHint.includes('half-pant') ||
    /\bhp(?:\b|\d+)/i.test(combinedHint) ||
    combinedHint.includes('short');

  // Remove "lot", "design", and "(Half Pant)" words before cleaning token
  let core = raw
    .replace(/\(\s*half\s*pant\s*\)/gi, '')
    .replace(/half\s*pant/gi, '')
    .replace(/\b(lot|design|no\.?|#)\b/gi, '')
    .trim();

  let token = normalizeSkuToken(core, 'GEN');
  if (isHalfPant && !token.endsWith('HP') && !token.startsWith('HP')) {
    token = `${token}HP`;
  }
  return token;
}

/**
 * Extracts rich product & category defaults from a stock-sheet lot label.
 */
export function parseLotMetadata(
  lotRaw: string | number | null | undefined,
  garmentTypeHint?: string | null
): ParsedLotMeta {
  const rawStr = String(lotRaw ?? '').trim() || '01';
  const lotCode = normalizeLotCode(rawStr, garmentTypeHint);
  const isHalfPant = lotCode.endsWith('HP') || lotCode.startsWith('HP');
  const displayLotNum = rawStr
    .replace(/\(\s*half\s*pant\s*\)/gi, '')
    .replace(/half\s*pant/gi, '')
    .replace(/\b(lot|design|no\.?|#)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim() || lotCode;

  const rawLower = `${rawStr} ${garmentTypeHint || ''}`.toLowerCase();
  const isShirt = !isHalfPant && /\bshirts?\b|shirting|overshirt/.test(rawLower);
  const isCottonLinen =
    !isHalfPant &&
    !isShirt &&
    (/\blinen\b|\blenin\b|\bchino\b|\btrouser\b|\bkhaki\b|non[\s-]*denim/.test(rawLower) ||
      (/\bcotton\b/.test(rawLower) && !/\bdenim\b|\bjeans\b/.test(rawLower)));

  const garmentType: 'half_pant' | 'shirt' | 'cotton_linen' | 'jeans' = isHalfPant
    ? 'half_pant'
    : isShirt
    ? 'shirt'
    : isCottonLinen
    ? 'cotton_linen'
    : 'jeans';
  const garmentLabel = isHalfPant
    ? 'Denim Half Pant'
    : isShirt
    ? 'Shirt'
    : isCottonLinen
    ? 'Cotton / Linen Pant'
    : 'Denim Jeans';
  const defaultProductName = isHalfPant
    ? `TOLAND Half Pant — Lot ${displayLotNum}`
    : isShirt
    ? `TOLAND Shirt — Lot ${displayLotNum}`
    : isCottonLinen
    ? `TOLAND Cotton / Linen — Lot ${displayLotNum}`
    : `TOLAND Denim — Lot ${displayLotNum}`;

  const slugSuffix = isHalfPant
    ? `toland-half-pant-lot-${lotCode.toLowerCase()}`
    : isShirt
    ? `toland-shirt-lot-${lotCode.toLowerCase()}`
    : isCottonLinen
    ? `toland-cotton-linen-lot-${lotCode.toLowerCase()}`
    : `toland-denim-lot-${lotCode.toLowerCase()}`;

  return {
    lotRaw: rawStr,
    lotCode,
    garmentType,
    garmentLabel,
    defaultProductName,
    defaultSlug: slugSuffix.replace(/[^a-z0-9-]+/g, '-').replace(/(^-|-$)/g, ''),
    categoryKeywords: isHalfPant
      ? ['half pant', 'half-pant', 'shorts', 'half']
      : isShirt
      ? ['shirt', 'shirts']
      : isCottonLinen
      ? ['cotton', 'linen', 'chino', 'trouser']
      : ['mens-jeans', "men's jeans", 'jeans', 'denim'],
  };
}

/**
 * Returns category matching keywords based on garment fit & garment type.
 */
export function inferCategoryKeywordsFromFit(
  fit: string | null | undefined,
  garmentType: 'half_pant' | 'shirt' | 'cotton_linen' | 'jeans' = 'jeans'
): string[] {
  if (garmentType === 'half_pant') {
    return ['half pant', 'half-pant', 'shorts', 'half'];
  }
  if (garmentType === 'shirt') {
    return ['shirt', 'shirts'];
  }
  if (garmentType === 'cotton_linen') {
    return ['cotton', 'linen', 'chino', 'trouser'];
  }
  const f = String(fit || '').toLowerCase();
  if (f.includes('cargo')) return ['cargo', 'utility'];
  if (f.includes('baggy') || f.includes('relaxed')) return ['baggy', 'relaxed'];
  if (f.includes('straight')) return ['regular straight', 'straight'];
  if (f.includes('slim')) return ['slim fit', 'slim'];
  return ['mens-jeans', "men's jeans", 'jeans'];
}

/**
 * Attempts to infer a lot token from an existing product's name or slug
 * (e.g. "TOLAND Denim Lot 03" -> "03", "toland-half-pant-lot-30hp" -> "30HP").
 */
export function inferLotFromText(text: string | null | undefined, fallback = 'LOT01'): string {
  const input = String(text ?? '').trim();
  if (!input) return fallback;

  const isHalfPant = /half[\s-]*pant|\bhp\b/i.test(input);
  const lotMatch =
    input.match(/\blot[\s\-_#]*([0-9]+[a-z]*)/i) ||
    input.match(/(?:^|[\s\-_])(\d{1,4}(?:hp)?)(?:$|[\s\-_])/i);

  if (lotMatch?.[1]) {
    let code = normalizeSkuToken(lotMatch[1], fallback);
    if (isHalfPant && !code.endsWith('HP')) {
      code = `${code}HP`;
    }
    return code;
  }

  const stripped = input
    .replace(/\btoland\b/gi, '')
    .replace(/\bdenim\b/gi, '')
    .replace(/\bjeans\b/gi, '')
    .trim();
  const compact = normalizeSkuToken(stripped, fallback).slice(0, 8);
  return isHalfPant && !compact.endsWith('HP') ? `${compact}HP` : compact;
}

/**
 * Builds canonical TOLAND variant SKU: TPL-COLOR-SIZE-LOT
 */
export function buildTolandVariantSku(input: TolandSkuInput): string {
  const prefix = normalizeSkuToken(input.prefix, 'TPL');
  const colorToken = normalizeSkuToken(input.color, 'INDIGO');
  const sizeToken = normalizeSkuToken(input.size, '32');
  const lotToken = normalizeLotCode(input.lot, input.garmentType);
  return `${prefix}-${colorToken}-${sizeToken}-${lotToken}`;
}

/**
 * Parses a TPL-COLOR-SIZE-LOT SKU back into its segments when valid.
 */
export function parseTolandVariantSku(sku: string | null | undefined): {
  prefix: string;
  colorToken: string;
  sizeToken: string;
  lotToken: string;
} | null {
  const clean = String(sku ?? '').trim().toUpperCase();
  const parts = clean.split('-').filter(Boolean);
  if (parts.length !== 4 || parts[0] !== 'TPL') return null;
  return {
    prefix: parts[0],
    colorToken: parts[1],
    sizeToken: parts[2],
    lotToken: parts[3],
  };
}
