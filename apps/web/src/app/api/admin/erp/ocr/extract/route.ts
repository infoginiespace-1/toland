import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { buildTolandVariantSku, parseLotMetadata } from '@/lib/sku-helper';

export const dynamic = 'force-dynamic';

// Uses GEMINI_API_KEY / OCR_API_KEY / GOOGLE_API_KEY from server environment
const DEFAULT_OCR_KEY = '';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission([
      'erp_purchase_orders',
      'erp_expenses',
      'erp_transporters',
      'erp_marketplaces',
      'erp_accounting',
      'erp_cash_bank',
      'erp_payables',
      'erp_invoices',
      'erp_payroll',
      'erp_overview',
      'erp_stock_ledger',
      'erp_warehouse_bins',
      'erp_production',
      'products',
    ]);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const documentType = (formData.get('document_type') as string) || 'vendor_invoice';

    if (!file) {
      return NextResponse.json({ error: 'No invoice image or PDF file provided' }, { status: 400 });
    }

    // Supported formats: images (jpeg, png, webp) and PDF
    const supportedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg', 'application/pdf'];
    const mimeType = file.type || 'image/jpeg';
    if (!supportedTypes.includes(mimeType) && !file.name.match(/\.(jpg|jpeg|png|webp|pdf)$/i)) {
      return NextResponse.json(
        { error: 'Unsupported file format. Please upload JPG, PNG, WEBP, or PDF' },
        { status: 400 }
      );
    }

    // Convert file to base64
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const base64Data = buffer.toString('base64');

    const geminiKey = (
      request.headers.get('x-gemini-key') ||
      process.env.GEMINI_API_KEY ||
      process.env.OCR_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      DEFAULT_OCR_KEY
    ).trim();

    if (geminiKey) {
      try {
        let promptText = '';

        if (documentType === 'expense_voucher') {
          promptText = `
You are an expert AI Document OCR parser specialized in Indian garment manufacturing factories, machinery spares, and operational expense vouchers.
Extract all structured data from this uploaded ${documentType} (image or PDF).
Respond strictly with a valid JSON object matching this TypeScript structure without any Markdown fences, backticks, or other text:
{
  "title": "Concise descriptive title of the expense (e.g. November 3-Phase Industrial Power Bill, Sewing Needles and Spindle Oil, Boiler Diesel)",
  "amount": 0.00,
  "date": "YYYY-MM-DD",
  "vendor": "Name of the supplier, utility, contractor, or payee",
  "supplier_gstin": "15-char Indian GSTIN of vendor if printed on bill, else empty string",
  "bill_no": "Invoice number or bill/receipt number",
  "payment_mode": "cash | bank_transfer | upi | cheque",
  "category_suggestion": "Factory & Godown Rent | Electricity & Boiler Fuel | Machinery Spares & Consumables | Washing & Finishing Chemicals | Packaging Materials | Staff Salaries & Admin Wages | Logistics & Inward/Outward Freight | Petty Cash & Chai-Pani",
  "notes": "Key item details, meter readings, or voucher remarks",
  "supplier_name": "Same as vendor",
  "supplier_invoice_no": "Same as bill_no",
  "invoice_date": "Same as date",
  "total_amount": 0.00,
  "subtotal": 0.00,
  "gst_rate": 0,
  "gst_amount": 0.00,
  "tds_amount": 0.00,
  "is_itc_eligible": false,
  "items": []
}
Ensure amount, gst_rate (0, 5, 12, or 18), gst_amount, and tds_amount are pure numbers, and set is_itc_eligible=true whenever GSTIN and GST tax are printed on a B2B tax bill.`;
        } else if (documentType === 'bilty') {
          promptText = `
You are an expert AI Document OCR parser specialized in Indian road transport consignments, bilty receipts, lorry receipts (LR), and factory gate passes.
Extract all structured data from this uploaded ${documentType} (image or PDF).
Respond strictly with a valid JSON object matching this TypeScript structure without any Markdown fences, backticks, or other text:
{
  "bilty_no": "LR number or consignment note number",
  "transporter_name": "Name of the road transport carrier or logistics company",
  "destination_city": "Delivery destination town or city",
  "consignee_party": "Name of the buyer or consignee company receiving the goods",
  "booking_date": "YYYY-MM-DD",
  "cartons_count": 1,
  "gross_weight_kg": 0.00,
  "freight_amount": 0.00,
  "freight_mode": "to_pay | paid",
  "vehicle_no": "Truck or vehicle registration number if visible",
  "eway_bill_no": "E-way bill number if present",
  "notes": "Package description, e.g. Denim jeans bales in waterproof gunny packing",
  "supplier_name": "Same as transporter_name",
  "supplier_invoice_no": "Same as bilty_no",
  "total_amount": 0.00
}
Ensure numeric fields are pure numbers.`;
        } else if (documentType === 'marketplace_label') {
          promptText = `
You are an expert AI Shipping Label & Tax Invoice OCR parser specialized in Indian e-commerce marketplace shipping labels (Amazon Easy Ship / FBA, Flipkart Ekart / Smart Fulfillment, Meesho, Myntra).
This uploaded file may contain ONE shipping label OR MULTIPLE shipping labels/invoices across multiple pages of a PDF.
Extract EVERY distinct order / shipping label present in the document.
Respond strictly with a valid JSON object matching this exact TypeScript structure without any Markdown fences, backticks, or other text:
{
  "channel": "amazon | flipkart",
  "supplier_name": "Amazon Seller Central OR Flipkart Seller Hub",
  "supplier_invoice_no": "First Order ID or Batch Ref",
  "total_amount": 0.00,
  "orders": [
    {
      "channel": "amazon | flipkart",
      "marketplace_order_id": "Amazon Order ID (e.g. 402-1234567-1234567) or Flipkart Order ID (e.g. OD123456789012345678)",
      "order_date": "YYYY-MM-DD",
      "sku": "Product SKU / ASIN / FSN / Style code shown on label or invoice",
      "title": "Product title or garment description (e.g. Toland Men Slim Fit Denim Jeans)",
      "qty": 1,
      "selling_price": 0.00,
      "total_order_value": 0.00,
      "fulfillment_type": "easy_ship | fba | flipkart_fulfilled | self_ship",
      "courier_partner": "ATS | EKART | Delhivery | Shadowfax | BlueDart | Xpressbees | Other",
      "tracking_id": "AWB / Tracking ID printed below barcode",
      "customer_city": "Buyer destination city",
      "customer_state": "Buyer destination state",
      "label_weight_g": 650,
      "order_status": "shipped"
    }
  ],
  "notes": "Summary of extracted shipping labels"
}
Rules:
- If price is printed on label (COD amount / Invoice value / Net total), extract selling_price and total_order_value as pure numbers. If COD=0 or Prepaid without amount shown, set 0.
- Always infer channel accurately: 'EKART' or 'OD...' order IDs mean flipkart; 'Amazon', 'ATS', 'Easy Ship', or '402-/403-/404-' order IDs mean amazon.
- Set top-level total_amount equal to the sum of total_order_value across all orders in the array.`;
        } else if (documentType === 'bank_receipt_voucher') {
          promptText = `
You are an expert Indian accounting OCR parser reading UPI screenshots (PhonePe/GPay/Paytm), NEFT/RTGS bank slips, deposit slips, or cash vouchers.
Extract structured data from this image or PDF strictly as a valid JSON object without Markdown fences:
{
  "voucher_type": "receipt | payment",
  "amount": 0.00,
  "date": "YYYY-MM-DD",
  "party_name": "Sender or receiver name shown on transaction slip",
  "payment_mode": "upi | bank_transfer | cash | cheque",
  "utr_ref": "UTR, IMPS/NEFT ref, UPI transaction ID, or cheque number",
  "notes": "Short summary including bank/app and remarks",
  "vendor": "Same as party_name",
  "bill_no": "Same as utr_ref",
  "total_amount": 0.00
}
Ensure amount is a pure number.`;
        } else if (documentType === 'payment_receipt') {
          promptText = `
You are an expert Indian B2B receivables OCR parser reading buyer payment screenshots (NEFT/RTGS/UPI/Cheque) or payment advice PDFs.
Respond strictly with a valid JSON object without Markdown fences:
{
  "party_name": "Buyer / shop / company name that sent the payment",
  "amount": 0.00,
  "entry_date": "YYYY-MM-DD",
  "doc_no": "UTR / NEFT / UPI transaction ID or cheque no",
  "payment_mode": "upi | bank_transfer | cheque | cash",
  "notes": "Bank/UPI app name and payment remarks",
  "vendor": "Same as party_name",
  "bill_no": "Same as doc_no",
  "total_amount": 0.00
}
Ensure amount is a pure number.`;
        } else if (documentType === 'b2b_order_slip') {
          promptText = `
You are an expert Indian textile B2B wholesale invoice & order parchi OCR parser for jeans/garments (HSN 62034200).
Extract buyer details and line items from this uploaded order slip, quotation, or invoice PDF/photo.
Respond strictly with a valid JSON object without Markdown fences:
{
  "party_name": "Wholesale buyer or shop name",
  "party_gstin": "15-char buyer GSTIN if present, else empty string",
  "party_state": "Indian state name (default Bihar if unclear)",
  "invoice_date": "YYYY-MM-DD",
  "eway_bill_no": "E-way bill number if shown, else empty string",
  "items": [
    {
      "description": "Garment item name/style",
      "hsn_code": "62034200",
      "qty": 50,
      "rate": 550
    }
  ],
  "total_amount": 0.00,
  "supplier_name": "Same as party_name",
  "supplier_invoice_no": "Order/Invoice ref if visible"
}
Ensure qty and rate are pure positive numbers.`;
        } else if (documentType === 'supplier_bill_or_payment') {
          promptText = `
You are an expert Indian textile supplier payable OCR parser reading fabric mill tax invoices OR NEFT/UPI supplier payment screenshots.
Respond strictly with a valid JSON object without Markdown fences:
{
  "supplier_name": "Mill / supplier / payee name",
  "supplier_gstin": "15-char supplier GSTIN if present",
  "doc_type": "purchase_bill | payment",
  "amount": 0.00,
  "entry_date": "YYYY-MM-DD",
  "doc_no": "Supplier invoice number or payment ref",
  "utr_ref": "UTR / NEFT / UPI ref or invoice number",
  "payment_mode": "bank_transfer | upi | cash | cheque",
  "notes": "Short bill/payment details",
  "total_amount": 0.00
}
Rules: If the document is a payment screenshot/bank transfer confirmation, set doc_type="payment"; if it is a tax invoice/bill, set doc_type="purchase_bill".`;
        } else if (documentType === 'credit_debit_note') {
          promptText = `
You are an expert Indian GST Credit Note / Debit Note / Goods Return Challan OCR parser.
Respond strictly with a valid JSON object without Markdown fences:
{
  "note_type": "credit_note | debit_note",
  "party_name": "Buyer or Supplier party name",
  "party_gstin": "15-char GSTIN if printed",
  "party_state": "Indian state name (default Bihar if unclear)",
  "ref_doc_no": "Original invoice or bill reference number",
  "note_date": "YYYY-MM-DD",
  "reason": "Return/damage/rate-difference reason",
  "taxable_value": 0.00,
  "gst_rate": 5,
  "total_amount": 0.00,
  "supplier_name": "Same as party_name",
  "supplier_invoice_no": "Same as ref_doc_no"
}
Ensure taxable_value and gst_rate (0, 5, 12, or 18) are pure numbers.`;
        } else if (documentType === 'accounting_voucher') {
          promptText = `
You are an expert Indian CA accounting voucher OCR parser reading receipts, payment advice, challans, or bank advices.
Respond strictly with a valid JSON object without Markdown fences:
{
  "voucher_type": "journal | receipt | payment | expense",
  "voucher_date": "YYYY-MM-DD",
  "party_name": "Party or ledger account head",
  "total_amount": 0.00,
  "gst_amount": 0.00,
  "tds_amount": 0.00,
  "payment_mode": "bank_transfer | cash | upi | cheque | adjustment",
  "utr_ref": "UTR / voucher / cheque ref",
  "notes": "Concise accounting narration",
  "vendor": "Same as party_name",
  "bill_no": "Same as utr_ref",
  "date": "Same as voucher_date"
}
Ensure total_amount, gst_amount, and tds_amount are pure numbers.`;
        } else if (documentType === 'karigar_tally_sheet') {
          promptText = `
You are an expert garment factory payroll OCR parser reading karigar piece-rate work slips, tailor tally sheets, or advance/wage payment slips.
Respond strictly with a valid JSON object without Markdown fences:
{
  "karigar_name": "Karigar or tailor full name if visible",
  "operation_name": "Stitching, cutting, finishing, washing, or operation name",
  "pieces_completed": 0,
  "rate_per_piece": 0,
  "advance_deducted": 0,
  "total_amount": 0.00,
  "week_start_date": "YYYY-MM-DD",
  "week_end_date": "YYYY-MM-DD",
  "notes": "Summary of pcs, operation, or slip details",
  "vendor": "Same as karigar_name",
  "date": "Same as week_end_date"
}
Ensure numeric fields are pure numbers.`;
        } else if (documentType === 'stock_register_matrix') {
          promptText = `
You are an expert garment-factory inventory OCR vision parser reading a Denim / Half-Pant Stock Register Sheet or Stock Chart (PDF with 1 or more pages, or a photo of handwritten/printed paper register).
CRITICAL RULES FOR ACCURATE MATRIX EXTRACTION:
1. Extract EVERY single data row across ALL pages (do NOT stop after page 1 and do NOT summarize). Skip header rows and the final "Total" summary row inside "rows", but extract the final Total row numbers into "reported_grand_total" and "reported_size_totals".
2. Carefully align EVERY quantity to its EXACT vertical Size column header (for example Size 28, Size 30, Size 32, Size 34, Size 36, Size 38, or S/M/L/XL if present). Blank cells mean 0 — NEVER shift a number left or right into the wrong size column!
3. Preserve leading zeros in lot/design numbers (e.g. "03", "04", "05").
4. Preserve garment qualifiers such as "(Half Pant)" inside "lot_raw" (e.g. "30 (Half Pant)", "31 (Half Pant)") AND set "garment_type": "half_pant" (otherwise "jeans").
5. Cross-check each row's numbers against the rightmost "Total Pcs" column if printed, and include "reported_row_total".

Respond strictly with a valid JSON object without Markdown fences:
{
  "location_name": "Godown or room name from title, e.g. Room 1",
  "stock_date": "YYYY-MM-DD",
  "source_note": "Title or source note printed on sheet",
  "size_columns": ["28", "30", "32", "34", "36", "38"],
  "rows": [
    {
      "lot_raw": "03",
      "garment_type": "jeans",
      "color": "B Grey",
      "sizes": { "28": 4, "30": 1 },
      "reported_row_total": 5
    }
  ],
  "reported_size_totals": { "28": 278, "30": 258, "32": 357, "34": 261, "36": 124, "38": 26 },
  "reported_grand_total": 1304
}
Ensure all quantity values inside "sizes", "reported_row_total", and "reported_grand_total" are pure integers >= 0 (omit or set 0 for blank cells).`;
        } else if (documentType === 'marketplace_settlement') {
          promptText = `
You are an expert AI Document OCR parser specialized in Indian e-commerce marketplace settlement statements (Amazon Seller Central MTR / Flipkart Seller Hub).
Extract all structured data from this uploaded ${documentType} (image or PDF).
Respond strictly with a valid JSON object matching this TypeScript structure without any Markdown fences, backticks, or other text:
{
  "channel": "amazon | flipkart",
  "settlement_id": "Settlement ID or statement reference number",
  "period_start": "YYYY-MM-DD",
  "period_end": "YYYY-MM-DD",
  "gross_sales": 0.00,
  "commission_fee": 0.00,
  "closing_fee": 0.00,
  "shipping_weight_fee": 0.00,
  "payment_gateway_fee": 0.00,
  "pick_pack_fee": 0.00,
  "tds_tcs_tax": 0.00,
  "total_deductions": 0.00,
  "net_bank_payout": 0.00,
  "bank_reference_utr": "Bank UTR or NEFT reference number",
  "supplier_name": "Marketplace Channel",
  "supplier_invoice_no": "Same as settlement_id",
  "total_amount": 0.00
}
Ensure numbers are pure numeric values.`;
        } else {
          promptText = `
You are an expert AI Document OCR parser specialized in Indian textile mills, garment manufacturing, fabric roll slips, and raw material vendor invoices.
Extract all structured data from this uploaded ${documentType} (image or PDF).

Respond strictly with a valid JSON object matching this TypeScript structure without any Markdown fences, backticks, or other text:
{
  "supplier_name": "Name of the mill or vendor supplier (e.g. Arvind Mills Ltd or Royal Trims)",
  "supplier_gstin": "15-character Indian GSTIN if present, or empty string",
  "supplier_invoice_no": "Invoice number or Bill/Challan/LR number",
  "invoice_date": "YYYY-MM-DD",
  "items": [
    {
      "raw_material_name": "Full description of material, e.g. 100% Cotton 12.5oz Indigo Denim Fabric or YKK Metal Brass Zipper #5",
      "material_type": "fabric | thread | trim | packaging | chemical | other",
      "qty": 500,
      "unit": "meter | kg | cone | piece | roll | box",
      "unit_price": 145.5,
      "gst_percent": 5,
      "total": 72750
    }
  ],
  "subtotal": 72750,
  "gst_amount": 3637.5,
  "total_amount": 76387.5,
  "notes": "Any transport mill bilty details, LR number, or payment terms"
}
`;
        }

        const modelsToTry = [
          'gemini-flash-lite-latest',
          'gemini-2.5-flash-lite',
          'gemini-3.1-flash-lite',
          'gemini-flash-latest',
          'gemini-2.5-flash',
        ];

        for (const modelName of modelsToTry) {
          try {
            const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${geminiKey}`;

            const geminiRes = await fetch(geminiUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      { text: promptText },
                      {
                        inline_data: {
                          mime_type: mimeType === 'application/pdf' ? 'application/pdf' : mimeType,
                          data: base64Data,
                        },
                      },
                    ],
                  },
                ],
                generationConfig: {
                  temperature: 0.1,
                  responseMimeType: 'application/json',
                  ...(documentType === 'stock_register_matrix' ? { maxOutputTokens: 8192 } : {}),
                },
              }),
            });

            if (geminiRes.ok) {
              const geminiData = await geminiRes.json();
              const candidateText =
                geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';

              if (candidateText) {
                const cleanJsonText = candidateText
                  .replace(/^```json\s*/i, '')
                  .replace(/^```\s*/i, '')
                  .replace(/```\s*$/i, '')
                  .trim();

                const parsed = JSON.parse(cleanJsonText);
                parsed.is_simulated = false;

                if (documentType === 'stock_register_matrix') {
                  const defaultCols = ['28', '30', '32', '34', '36', '38'];
                  const sizeCols: string[] = Array.isArray(parsed.size_columns) && parsed.size_columns.length > 0
                    ? parsed.size_columns.map((c: any) => String(c).trim()).filter(Boolean)
                    : defaultCols;

                  const normalizedRows = (Array.isArray(parsed.rows) ? parsed.rows : []).map((row: any, idx: number) => {
                    const lotRaw = String(row?.lot_raw || row?.lot || row?.design || '').trim() || `${idx + 1}`;
                    const lotMeta = parseLotMetadata(lotRaw, row?.garment_type);
                    const color = String(row?.color || 'Indigo').trim();
                    const cleanSizes: Record<string, number> = {};
                    let calcTotal = 0;

                    for (const col of sizeCols) {
                      const rawQty = row?.sizes?.[col] ?? row?.sizes?.[Number(col)] ?? 0;
                      const qty = Math.max(0, Math.round(Number(rawQty) || 0));
                      if (qty > 0) {
                        cleanSizes[col] = qty;
                        calcTotal += qty;
                      }
                    }

                    // Capture any extra size keys returned outside sizeCols
                    if (row?.sizes && typeof row.sizes === 'object') {
                      for (const [k, v] of Object.entries(row.sizes)) {
                        const cleanKey = String(k).trim();
                        if (!sizeCols.includes(cleanKey)) {
                          const qty = Math.max(0, Math.round(Number(v) || 0));
                          if (qty > 0) {
                            cleanSizes[cleanKey] = qty;
                            calcTotal += qty;
                          }
                        }
                      }
                    }

                    const reportedTotal =
                      row?.reported_row_total !== undefined && row?.reported_row_total !== null
                        ? Math.max(0, Math.round(Number(row.reported_row_total) || 0))
                        : calcTotal;

                    const skuPreviewMap: Record<string, string> = {};
                    for (const [sz, qty] of Object.entries(cleanSizes)) {
                      if (qty > 0) {
                        skuPreviewMap[sz] = buildTolandVariantSku({
                          color,
                          size: sz,
                          lot: lotMeta.lotCode,
                          garmentType: lotMeta.garmentType,
                        });
                      }
                    }

                    return {
                      row_index: idx + 1,
                      lot_raw: lotRaw,
                      lot_code: lotMeta.lotCode,
                      garment_type: lotMeta.garmentType,
                      default_product_name: lotMeta.defaultProductName,
                      default_slug: lotMeta.defaultSlug,
                      color,
                      sizes: cleanSizes,
                      sku_map: skuPreviewMap,
                      calculated_row_total: calcTotal,
                      reported_row_total: reportedTotal,
                      row_mismatch: calcTotal !== reportedTotal,
                    };
                  });

                  const calcSizeTotals: Record<string, number> = {};
                  for (const col of sizeCols) calcSizeTotals[col] = 0;
                  let calcGrandTotal = 0;

                  for (const r of normalizedRows) {
                    calcGrandTotal += r.calculated_row_total;
                    for (const [sz, qty] of Object.entries(r.sizes) as Array<[string, number]>) {
                      calcSizeTotals[sz] = (calcSizeTotals[sz] || 0) + qty;
                    }
                  }

                  const reportedGrand =
                    parsed.reported_grand_total !== undefined && parsed.reported_grand_total !== null
                      ? Math.max(0, Math.round(Number(parsed.reported_grand_total) || 0))
                      : calcGrandTotal;

                  parsed.size_columns = Object.keys(calcSizeTotals);
                  parsed.rows = normalizedRows;
                  parsed.calculated_size_totals = calcSizeTotals;
                  parsed.calculated_grand_total = calcGrandTotal;
                  parsed.reported_grand_total = reportedGrand;
                  parsed.grand_total_mismatch = calcGrandTotal !== reportedGrand;
                  parsed.unique_lots_count = new Set(normalizedRows.map((r: any) => r.lot_code)).size;
                  parsed.title = `${parsed.location_name || 'Stock Chart'} (${normalizedRows.length} rows, ${calcGrandTotal} pcs)`;
                }

                return NextResponse.json({
                  success: true,
                  data: parsed,
                  source: modelName,
                  message: 'Successfully extracted real document data via Google Gemini Vision AI',
                });
              }
            } else {
              const errDetail = await geminiRes.text();
              console.warn(`[Gemini Model ${modelName} Warning]:`, errDetail);
            }
          } catch (modelErr: any) {
            console.warn(`[Gemini Model ${modelName} Error]:`, modelErr?.message);
          }
        }
      } catch (geminiError: any) {
        console.error('[Gemini OCR Execution Error]:', geminiError);
      }
    }

    // Fallback if AI was unreachable
    const isPdf = file.name.endsWith('.pdf') || mimeType === 'application/pdf';
    const fallbackData: any = {
      supplier_name: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '),
      supplier_invoice_no: `DOC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      invoice_date: new Date().toISOString().split('T')[0],
      total_amount: 0,
      subtotal: 0,
      gst_amount: 0,
      items: [],
      notes: `Scanned file: ${file.name} (${isPdf ? 'PDF Document' : 'Photo Image'})`,
      is_simulated: true,
    };

    if (documentType === 'expense_voucher') {
      fallbackData.title = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
      fallbackData.amount = 0;
      fallbackData.date = new Date().toISOString().split('T')[0];
      fallbackData.vendor = 'Factory Supplier / Payee';
      fallbackData.bill_no = `EXP-${Math.floor(1000 + Math.random() * 9000)}`;
      fallbackData.payment_mode = 'cash';
      fallbackData.category_suggestion = 'General Factory Overhead';
      fallbackData.gst_rate = 0;
      fallbackData.is_itc_eligible = false;
    } else if (
      documentType === 'bank_receipt_voucher' ||
      documentType === 'payment_receipt' ||
      documentType === 'accounting_voucher'
    ) {
      fallbackData.voucher_type = 'receipt';
      fallbackData.party_name = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
      fallbackData.amount = 0;
      fallbackData.date = new Date().toISOString().split('T')[0];
      fallbackData.entry_date = fallbackData.date;
      fallbackData.voucher_date = fallbackData.date;
      fallbackData.payment_mode = 'upi';
      fallbackData.utr_ref = fallbackData.supplier_invoice_no;
      fallbackData.doc_no = fallbackData.supplier_invoice_no;
    } else if (documentType === 'supplier_bill_or_payment') {
      fallbackData.doc_type = 'payment';
      fallbackData.amount = 0;
      fallbackData.entry_date = fallbackData.invoice_date;
      fallbackData.doc_no = fallbackData.supplier_invoice_no;
      fallbackData.utr_ref = fallbackData.supplier_invoice_no;
      fallbackData.payment_mode = 'bank_transfer';
    } else if (documentType === 'credit_debit_note') {
      fallbackData.note_type = 'credit_note';
      fallbackData.party_name = fallbackData.supplier_name;
      fallbackData.party_state = 'Bihar';
      fallbackData.note_date = fallbackData.invoice_date;
      fallbackData.reason = 'Return / Rate Difference';
      fallbackData.taxable_value = 0;
      fallbackData.gst_rate = 5;
    } else if (documentType === 'b2b_order_slip') {
      fallbackData.party_name = fallbackData.supplier_name;
      fallbackData.party_state = 'Bihar';
      fallbackData.items = [{ description: "Men's Denim Jeans", hsn_code: '62034200', qty: 50, rate: 550 }];
    } else if (documentType === 'karigar_tally_sheet') {
      fallbackData.karigar_name = fallbackData.supplier_name;
      fallbackData.pieces_completed = 0;
      fallbackData.rate_per_piece = 14;
      fallbackData.advance_deducted = 0;
    } else if (documentType === 'stock_register_matrix') {
      fallbackData.location_name = 'Room 1';
      fallbackData.stock_date = fallbackData.invoice_date;
      fallbackData.size_columns = ['28', '30', '32', '34', '36', '38'];
      fallbackData.rows = [];
      fallbackData.calculated_grand_total = 0;
      fallbackData.reported_grand_total = 0;
      fallbackData.grand_total_mismatch = false;
      fallbackData.notes = 'AI OCR service was unreachable; add or edit rows manually below.';
    } else if (documentType === 'marketplace_label') {
      fallbackData.channel = 'amazon';
      fallbackData.orders = [
        {
          channel: 'amazon',
          marketplace_order_id: `AMZ-${Math.floor(1000000 + Math.random() * 9000000)}`,
          order_date: new Date().toISOString().split('T')[0],
          sku: 'TPL-INDIGO-32-01',
          title: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '),
          qty: 1,
          selling_price: 0,
          total_order_value: 0,
          fulfillment_type: 'easy_ship',
          courier_partner: 'ATS',
          tracking_id: '',
          customer_city: '',
          customer_state: '',
          label_weight_g: 650,
          order_status: 'shipped',
        },
      ];
    } else if (documentType === 'bilty') {
      fallbackData.bilty_no = `LR-${Math.floor(10000 + Math.random() * 90000)}`;
      fallbackData.transporter_name = 'Road Transport Carrier';
      fallbackData.destination_city = 'Patna';
      fallbackData.consignee_party = 'Consignee Buyer';
      fallbackData.booking_date = new Date().toISOString().split('T')[0];
      fallbackData.cartons_count = 2;
      fallbackData.gross_weight_kg = 75;
      fallbackData.freight_amount = 0;
      fallbackData.freight_mode = 'to_pay';
    }

    return NextResponse.json({
      success: true,
      data: fallbackData,
      source: 'fallback-ready',
      message: 'Document uploaded. Review and confirm extracted details.',
    });
  } catch (err: any) {
    console.error('[Admin OCR Extraction Error]:', err);
    return NextResponse.json({ error: err?.message || 'Failed to extract document data' }, { status: 500 });
  }
}
