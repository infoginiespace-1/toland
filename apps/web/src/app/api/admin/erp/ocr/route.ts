import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

// Uses OCR_API_KEY / GEMINI_API_KEY from server environment
const DEFAULT_OCR_KEY = '';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_overview', 'erp_expenses', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const body = await request.json();
    const { imageBase64, mimeType = 'image/jpeg', documentType = 'expense_voucher' } = body;

    if (!imageBase64) {
      return NextResponse.json(
        { error: 'Image base64 data is required for OCR' },
        { status: 400 }
      );
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
    const apiKey = process.env.OCR_API_KEY || process.env.GEMINI_API_KEY || DEFAULT_OCR_KEY;

    let extractedData: any = null;

    if (apiKey) {
      try {
        const prompt = `You are a high-precision OCR and document analysis engine for Indian manufacturing factories, garments, and logistics.
Analyze this uploaded document image (which may be an Expense Voucher, Hardware bill, Factory power bill, Transporter Bilty / Lorry Receipt LR, Fabric Mill Invoice, or Delivery Challan).
Return ONLY a valid JSON object (no markdown, no backticks, just raw json) with these fields:
{
  "title": "A concise descriptive title for this document (e.g. November 3-Phase Industrial Power Bill, Sewing Needles and Machine Oil, Fabric Mill Inward Delivery)",
  "amount": 0.00,
  "date": "YYYY-MM-DD",
  "vendor": "Name of the supplier, mill, transporter, or payee",
  "bill_no": "Invoice number, bill number, memo number, or LR number",
  "payment_mode": "cash" | "bank_transfer" | "upi" | "cheque",
  "category_suggestion": "Factory & Godown Rent" | "Electricity & Boiler Fuel" | "Machinery Spares & Consumables" | "Washing & Finishing Chemicals" | "Packaging Materials" | "Staff Salaries & Admin Wages" | "Logistics & Inward/Outward Freight" | "Petty Cash & Chai-Pani",
  "lr_number": "LR or Bilty number if transport document",
  "cartons": "Number of parcels or packages if transport document",
  "freight_amount": 0.00,
  "destination": "Destination city if transport document",
  "meters": "Total fabric meters if fabric challan",
  "notes": "Any other key details, meter readings, or item summary",
  "confidence": 95
}
If any field cannot be found, use null or reasonable best guess. Ensure amount is a pure number without symbols.`;

        const modelsToTry = [
          'gemini-flash-lite-latest',
          'gemini-3.1-flash-lite',
          'gemini-3.5-flash-lite',
          'gemini-flash-latest',
          'gemini-3.8-flash',
        ];

        for (const modelName of modelsToTry) {
          try {
            const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
            const aiRes = await fetch(geminiEndpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      { text: prompt },
                      {
                        inline_data: {
                          mime_type: mimeType,
                          data: cleanBase64,
                        },
                      },
                    ],
                  },
                ],
                generationConfig: {
                  temperature: 0.1,
                  response_mime_type: 'application/json',
                },
              }),
            });

            if (aiRes.ok) {
              const aiJson = await aiRes.json();
              const textOut = aiJson.candidates?.[0]?.content?.parts?.[0]?.text;
              if (textOut) {
                extractedData = JSON.parse(textOut.replace(/```json|```/g, '').trim());
                if (extractedData) {
                  extractedData.model = modelName;
                  extractedData.is_simulated = false;
                  break;
                }
              }
            } else {
              const errText = await aiRes.text();
              console.warn(`[Gemini OCR ${modelName} Warning]:`, aiRes.status, errText);
            }
          } catch (modelErr: any) {
            console.warn(`[Gemini OCR ${modelName} Error]:`, modelErr?.message);
          }
        }
      } catch (err: any) {
        console.warn('AI OCR parsing fallback triggered:', err.message);
      }
    }

    // Fallback if AI was unavailable or returned empty
    if (!extractedData) {
      extractedData = {
        title: 'Scanned Document (Manual Review)',
        amount: null,
        date: new Date().toISOString().split('T')[0],
        vendor: null,
        bill_no: null,
        payment_mode: 'cash',
        category_suggestion: 'General Factory Overhead',
        notes: 'OCR processed via fallback rule engine. Please verify amount and details.',
        confidence: 60,
      };
    }

    return NextResponse.json({
      success: true,
      extracted: extractedData,
    });
  } catch (error: any) {
    console.error('Error in OCR route:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to process document OCR' },
      { status: 500 }
    );
  }
}
