import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import {
  buildDeterministicProductFallback,
  normalizeAutofillPayload,
  type ProductCategoryOption,
} from '@/lib/ai-product-parser';

export const dynamic = 'force-dynamic';

// Uses GEMINI_API_KEY / OCR_API_KEY / GOOGLE_API_KEY from server environment
const DEFAULT_OCR_KEY = '';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('products');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const formData = await request.formData();
    const rawFiles = formData.getAll('files');
    const files = rawFiles.filter((f): f is File => f instanceof File && f.size > 0);
    const prompt = String(formData.get('prompt') || '').trim();
    const rawCategories = String(formData.get('categories') || '[]');

    let categories: ProductCategoryOption[] = [];
    try {
      const parsedCats = JSON.parse(rawCategories);
      if (Array.isArray(parsedCats)) categories = parsedCats;
    } catch {
      categories = [];
    }

    if (files.length === 0 && !prompt) {
      return NextResponse.json(
        { error: 'Please upload product photos/PDF or type a product prompt in your language.' },
        { status: 400 }
      );
    }

    const supportedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg', 'application/pdf'];
    const fileParts: Array<{ inline_data: { mime_type: string; data: string } }> = [];

    for (const file of files.slice(0, 6)) {
      const mimeType = file.type || 'image/jpeg';
      if (!supportedTypes.includes(mimeType) && !file.name.match(/\.(jpg|jpeg|png|webp|pdf)$/i)) {
        continue;
      }
      const arrBuf = await file.arrayBuffer();
      const base64 = Buffer.from(arrBuf).toString('base64');
      fileParts.push({
        inline_data: {
          mime_type: mimeType === 'application/pdf' || file.name.endsWith('.pdf') ? 'application/pdf' : mimeType,
          data: base64,
        },
      });
    }

    const geminiKey = (
      request.headers.get('x-gemini-key') ||
      process.env.GEMINI_API_KEY ||
      process.env.OCR_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      DEFAULT_OCR_KEY
    ).trim();

    if (geminiKey) {
      const catContext =
        categories.length > 0
          ? `Available Store Categories (pick exact matching "id" if possible):\n${JSON.stringify(
              categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug }))
            )}`
          : 'No preset category list provided.';

      const systemPrompt = `
You are an expert e-commerce catalog merchandiser and apparel textile specialist for TOLAND Denim (an Indian denim jeans & menswear manufacturer in Nalanda, Bihar).

The user may provide:
1) One or more product photos (front/back/wash/detail) OR a catalog PDF/rate slip, AND/OR
2) A natural language prompt in Hinglish, Hindi, or English describing the product name, colors, sizes, stock counts, selling price, MRP, GST, etc.

${catContext}

USER PROMPT:
"${prompt || 'No text prompt provided — analyze all attached product images / PDF completely.'}"

INSTRUCTIONS:
- Carefully understand BOTH the visual details from the uploaded images/PDF AND every detail from the user's Hinglish/Hindi/English prompt.
- If the user mentions multiple colors (e.g. "2 color light blue aur black") and multiple sizes (e.g. "size 28, 30, 32, 34") and stock per size/color (e.g. "har size me 25 stock"), expand EVERY Color × Size combination into its own object inside "variants"!
- If specific colors or sizes aren't mentioned in text, inspect the uploaded photos or PDF to detect color, wash, fit, and create sensible standard denim waist sizes (28, 30, 32, 34, 36) with stock 20 each.
- Generate a compelling, accurate English product description (2 concise paragraphs highlighting fabric, wash, fit, pocket/hardware details, and comfort), plus SEO meta_title (max 65 chars) and meta_description (max 155 chars).
- For TOLAND Indian Apparel GST rule: if base_price <= 1000 then gst_percent = 5, if base_price > 1000 then gst_percent = 12 (unless user specifies otherwise). HSN defaults to "620342".
- Keep user's explicit prices, MRP, stock numbers, colors, sizes, and product name strictly prioritized over guesses!

Respond STRICTLY with a valid JSON object matching this schema without markdown fences or extra text:
{
  "name": "Clean Product Title",
  "slug": "kebab-case-url-slug",
  "category_id": "Matching UUID from Available Store Categories or empty string",
  "category_name": "Suggested category name",
  "description": "Storefront-ready product description highlighting fit, wash, denim fabric, and styling.",
  "base_price": 999,
  "mrp": 1999,
  "gst_percent": 5,
  "hsn_code": "620342",
  "meta_title": "SEO Title | TOLAND Denim",
  "meta_description": "Concise SEO description under 155 characters.",
  "variants": [
    {
      "size": "30",
      "fit": "Baggy Fit | Slim Fit | Regular | Straight | Relaxed | Cargo",
      "wash": "Wash style e.g. Light Ice Blue",
      "color": "Color name e.g. Light Blue",
      "stock_qty": 25,
      "sku": "TLND-STYLE-COL-30",
      "price": 999
    }
  ],
  "ai_summary": "1-sentence confirmation of what was extracted (e.g. Detected 2 colors x 4 sizes = 8 variants from photos + prompt)"
}`;

      const modelsToTry = [
        'gemini-flash-lite-latest',
        'gemini-3.1-flash-lite',
        'gemini-3.5-flash-lite',
        'gemini-flash-latest',
        'gemini-3.8-flash',
        'gemini-3.5-flash',
      ];

      for (const modelName of modelsToTry) {
        try {
          const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${geminiKey}`;
          const res = await fetch(geminiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [{ text: systemPrompt }, ...fileParts],
                },
              ],
              generationConfig: {
                temperature: 0.15,
                responseMimeType: 'application/json',
              },
            }),
          });

          if (res.ok) {
            const geminiData = await res.json();
            const candidateText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (candidateText) {
              const cleanJson = candidateText
                .replace(/^```json\s*/i, '')
                .replace(/^```\s*/i, '')
                .replace(/```\s*$/i, '')
                .trim();

              const parsedRaw = JSON.parse(cleanJson);
              const normalized = normalizeAutofillPayload(parsedRaw, prompt, categories);
              normalized.is_simulated = false;

              return NextResponse.json({
                success: true,
                data: normalized,
                source: modelName,
                message: 'Product catalog details extracted and variants generated via Gemini AI!',
              });
            }
          } else {
            const errTxt = await res.text();
            console.warn(`[Product AI Autofill ${modelName} warning]:`, errTxt);
          }
        } catch (modelErr: any) {
          console.warn(`[Product AI Autofill ${modelName} error]:`, modelErr?.message);
        }
      }
    }

    // Fallback parser if AI endpoint was unreachable
    const fallback = buildDeterministicProductFallback(
      prompt,
      files.map((f) => f.name),
      categories
    );
    return NextResponse.json({
      success: true,
      data: fallback,
      source: 'smart-fallback',
      message: 'Details extracted via smart local parser. Please review and adjust before publishing.',
    });
  } catch (err: any) {
    console.error('[Product AI Autofill Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to generate product details' },
      { status: 500 }
    );
  }
}
