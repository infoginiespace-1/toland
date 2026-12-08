import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { buildTolandVariantSku, parseLotMetadata } from '@/lib/sku-helper';

export const dynamic = 'force-dynamic';

// Uses GEMINI_API_KEY / OCR_API_KEY / GOOGLE_API_KEY from server environment
const DEFAULT_OCR_KEY = '';

function parsePossiblyTruncatedJson(rawText: string): { parsed: any; partial: boolean } {
  const clean = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return { parsed: JSON.parse(clean), partial: false };
  } catch {
    // Attempt safe recovery if Gemini truncated a large JSON array mid-stream
    let inString = false;
    let escaped = false;
    const stack: string[] = [];
    let lastCompleteElementEnd = -1;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\' && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;

      if (ch === '{' || ch === '[') {
        stack.push(ch);
      } else if (ch === '}' || ch === ']') {
        stack.pop();
        // When closing an object inside an array (e.g. stack is ['{', '[']), remember this safe cut point
        if (ch === '}' && stack.length === 2 && stack[0] === '{' && stack[1] === '[') {
          lastCompleteElementEnd = i;
        }
      }
    }

    if (lastCompleteElementEnd > 0) {
      const candidate = `${clean.slice(0, lastCompleteElementEnd + 1)}]}`;
      return { parsed: JSON.parse(candidate), partial: true };
    }
    throw new Error('Unexpected end of JSON input');
  }
}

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
      'crm_customers',
      'erp_raw_materials',
      'erp_fabric_rolls',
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
You are an expert garment-factory inventory OCR vision parser reading a Denim / Half-Pant Stock Register Sheet or Lot Size Matrix (PDF with 1 or more pages, or a photo of handwritten/printed paper register).
CRITICAL RULES FOR ACCURATE MATRIX EXTRACTION:
1. Extract EVERY single data row across ALL pages (do NOT stop after page 1 and do NOT summarize). Skip header rows and the final "Total" summary row inside "rows", but extract the final Total row numbers into "reported_grand_total" and "reported_size_totals".
2. Carefully align EVERY quantity to its EXACT vertical Size column header using the visual table grid borders (for example Size 26, Size 28, Size 30, Size 32, Size 34, Size 36, Size 38, or S/M/L/XL if present).
3. BLANK CELLS MUST NEVER SHIFT NUMBERS LEFT OR RIGHT:
   - Look at the vertical grid lines! The leftmost size column (e.g. Size 26) is immediately to the right of Color, and the rightmost size column (e.g. Size 38) is immediately to the left of the Total / Sizes Avail. column.
   - If Size 26 and Size 28 are visually blank and Size 30, 32, 34, 36, 38 each have "1", you MUST output {"30": 1, "32": 1, "34": 1, "36": 1, "38": 1} (NOT 28..36!).
   - Always double-check whether the rightmost cell before Total/Sizes Avail. (Size 38) is filled or blank!
4. Preserve leading zeros in lot/design numbers (e.g. "03", "04", "05", "DM001").
5. Preserve garment qualifiers such as "(Half Pant)" inside "lot_raw" (e.g. "30 (Half Pant)", "31 (Half Pant)") AND set "garment_type": "half_pant" (otherwise "jeans").
6. Cross-check each row's numbers against the rightmost "Total Pcs" / "Sizes Avail." column if printed, and include "reported_row_total".

Respond strictly with a valid JSON object without Markdown fences:
{
  "location_name": "Godown or room name from title, e.g. Room 1",
  "stock_date": "YYYY-MM-DD",
  "source_note": "Title or source note printed on sheet",
  "size_columns": ["26", "28", "30", "32", "34", "36", "38"],
  "rows": [
    {
      "lot_raw": "DM001",
      "garment_type": "jeans",
      "color": "Mid Blue",
      "sizes": { "30": 1, "32": 1, "34": 1, "36": 1, "38": 1 },
      "reported_row_total": 5
    }
  ],
  "reported_size_totals": { "26": 0, "28": 0, "30": 1, "32": 1, "34": 1, "36": 1, "38": 1 },
  "reported_grand_total": 5
}
Ensure all quantity values inside "sizes", "reported_row_total", and "reported_grand_total" are pure integers >= 0 (omit or set 0 for blank cells).`;
        } else if (documentType === 'fabric_packing_list') {
          promptText = `
You are an expert AI Document OCR parser specialized in Indian Textile Mill Packing Lists, Fabric Bail Slips, and Thaan Roll Challans.
Extract structured fabric lot and roll details from this uploaded image or PDF.
Respond strictly with a valid JSON object without Markdown fences:
{
  "mill_name": "Textile mill or supplier name",
  "lot_no": "Mill lot / bale / challan number",
  "shade": "Fabric shade / color name or code",
  "gsm": 380,
  "width_inches": 58,
  "bill_no": "Invoice or challan number if shown",
  "bill_date": "YYYY-MM-DD",
  "rolls_count": 5,
  "avg_meters_per_roll": 100,
  "rolls": [
    { "roll_no": "R-01", "meters": 100 }
  ]
}
Ensure gsm, width_inches, rolls_count, avg_meters_per_roll, and meters are pure numbers.`;
        } else if (documentType === 'job_work_bill') {
          promptText = `
You are an expert AI Document OCR parser specialized in Garment Job Work Challans (Washing, Dyeing, Embroidery, Stitching, Overlock).
Extract structured details from this uploaded image or PDF.
Respond strictly with a valid JSON object without Markdown fences:
{
  "challan_no": "Challan or bill number",
  "party_name": "Washing plant, contractor, or karigar name",
  "operation_type": "washing | dyeing | embroidery | stitching | finishing | packing",
  "batch_no": "Lot or production batch number if printed",
  "issued_qty": 0,
  "received_qty": 0,
  "rate_per_piece": 0.00,
  "gst_amount": 0.00,
  "total_amount": 0.00,
  "bill_date": "YYYY-MM-DD",
  "notes": "Summary of work or wash type"
}
Ensure all quantities and amounts are pure numbers.`;
        } else if (documentType === 'field_tada_bill') {
          promptText = `
You are an expert AI Document OCR parser specialized in Indian Field Sales Travel, Fuel, Hotel, and Food (TA/DA) bills & receipts.
Extract structured details from this uploaded image or PDF.
Respond strictly with a valid JSON object without Markdown fences:
{
  "expense_type": "fuel | travel | hotel | food | sample_courier | other",
  "title": "Short expense title e.g. Petrol - Patna Tour",
  "vendor_name": "Petrol pump, hotel, or travel agency name",
  "amount": 0.00,
  "expense_date": "YYYY-MM-DD",
  "bill_no": "Receipt or bill number if printed",
  "notes": "Any extra details like liters, route, or city"
}
Ensure amount is a pure number.`;
        } else if (documentType === 'upi_payment_proof') {
          promptText = `
You are an expert AI Document OCR parser specialized in Indian UPI payment screenshots (PhonePe, Google Pay, Paytm, BHIM, Bank transfer).
Extract structured payment verification details from this uploaded image or PDF.
Respond strictly with a valid JSON object without Markdown fences:
{
  "utr_no": "12-digit UTR or UPI Transaction Reference ID",
  "amount": 0.00,
  "payment_date": "YYYY-MM-DD",
  "sender_name": "Payer or sender name if visible",
  "upi_app": "PhonePe | GPay | Paytm | BHIM | Bank",
  "status": "SUCCESS | PENDING | FAILED"
}
Ensure amount is a pure number.`;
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
        } else if (documentType === 'party_list') {
          promptText = `
You are an expert AI Document OCR parser specialized in Indian wholesale/retail garment party lists, customer ledgers, and outstanding balance statements.
Extract EVERY single party row across ALL pages of this uploaded image or multi-page PDF. Do not skip or summarize rows.
Respond strictly with a valid JSON object matching this TypeScript structure without any Markdown fences, backticks, or other text:
{
  "report_date": "YYYY-MM-DD",
  "total_parties": 0,
  "total_outstanding": 0,
  "parties": [
    {
      "party_id": "PTY-000001",
      "name": "Party or shop name",
      "party_class": "Retailer | Wholesaler | Outlet | Direct | Other",
      "mobile": "10-digit mobile number if present, else empty string",
      "district": "District/city name if present, else empty string",
      "outstanding": 0,
      "credit_limit": 0,
      "status": "Active | Inactive"
    }
  ]
}
Rules:
- Parse Indian currency amounts like "₹1,52,306" into pure numbers (152306). Treat "—" or blank as 0.
- Keep mobile as clean digits (e.g. "9234284020") or empty string if blank.
- Ignore the final "Total Outstanding" summary row inside the "parties" array; put that total in "total_outstanding".`;
        } else if (documentType === 'employee_list') {
          promptText = `
You are an expert AI Document OCR parser specialized in Indian garment factory employee rosters, worker registers, and payroll summaries.
Extract EVERY single employee/worker row across ALL pages of this uploaded image or multi-page PDF. Do not skip or summarize rows.
Respond strictly with a valid JSON object matching this TypeScript structure without any Markdown fences, backticks, or other text:
{
  "report_date": "YYYY-MM-DD",
  "total_employees": 0,
  "active_count": 0,
  "inactive_count": 0,
  "employees": [
    {
      "emp_code": "EMP-000001",
      "name": "Employee full name",
      "department": "Raw department from document (e.g. Stitching, Washing, Packing, Marketing, Management, Ecommerce, Accounts, Sales)",
      "unit": "Factory unit or branch if present, else empty string",
      "type": "Salary | Piece Rate | Daily",
      "current_rate": 0,
      "advance_os": 0,
      "status": "Active | Inactive",
      "phone": "Mobile number if present, else empty string"
    }
  ]
}
Rules:
- Parse Indian currency amounts like "₹0.00" or "₹12,500" into pure numbers.
- Preserve exact Employee ID (emp_code), Name, Department, Unit, Type, and Status for each row.`;
        } else if (documentType === 'product_lot_master') {
          promptText = `
You are an expert AI Document OCR parser specialized in Indian garment manufacturing product & lot master sheets.
Extract EVERY single product/lot row across ALL pages of this uploaded image or multi-page PDF. Do not skip or summarize rows.
Respond strictly with a valid JSON object matching this TypeScript structure without any Markdown fences, backticks, or other text:
{
  "report_date": "YYYY-MM-DD",
  "total_skus": 0,
  "lots": [
    {
      "sku_code": "SKU001",
      "lot_no": "DM001",
      "product_name": "Denim Jeans",
      "category": "Denim Jeans",
      "fit": "Regular",
      "colours": ["Mid Blue", "Dark Blue", "Sky Blue"],
      "sizes": ["30", "32", "34", "36", "38"],
      "fabric": "Instagram-55 / Slub",
      "mrp": 1349,
      "std_cost": 230.84,
      "flow": "purana",
      "status": "Active"
    }
  ]
}
Rules:
- Split comma-separated Colours into string array "colours". If Colours is "—" or empty, return [].
- Split space-separated Sizes into string array "sizes" (e.g. ["28","30","32","34","36"] or ["28","30","32","34","36","MIX"]).
- Parse MRP and Std cost (e.g. "₹1,349", "₹230.84", "—") into pure numbers (treat "—" or blank as 0).`;
        } else if (documentType === 'day_book') {
          promptText = `
You are an expert Indian CA Accounting Day Book OCR parser reading a multi-page double-entry Day Book report (PDF or image).
Group the Dr/Cr lines by Voucher number across ALL pages and extract EVERY unique voucher. Do not skip or summarize vouchers.
Respond strictly with a valid JSON object matching this TypeScript structure without any Markdown fences, backticks, or other text:
{
  "period_from": "YYYY-MM-DD",
  "period_to": "YYYY-MM-DD",
  "total_dr": 0.00,
  "total_cr": 0.00,
  "vouchers": [
    {
      "voucher_no": "EXP-2026-000001",
      "voucher_date": "YYYY-MM-DD",
      "voucher_kind": "opening_fund | opening_party | payment | purchase | expense | sale | journal",
      "description": "Concise voucher description",
      "party_name": "Debtor, Creditor, or Fund/Staff name if applicable, else empty string",
      "bank_cash_account": "Exact Bank/Cash account name after 'Bank/Cash:' if present, else empty string",
      "expense_category": "Category after 'Expense:' if expense voucher, else empty string",
      "taxable_amount": 0.00,
      "gst_amount": 0.00,
      "total_amount": 0.00,
      "payment_mode": "cash | bank_transfer | upi | credit"
    }
  ]
}
Rules:
- One entry per unique voucher_no (combine its Dr and Cr rows into one voucher object).
- For OPEN-FUND-* set voucher_kind="opening_fund", bank_cash_account=fund name, total_amount=Dr/Cr amount.
- For OPEN-PTY-* set voucher_kind="opening_party", party_name=Debtor name (without 'Debtor: '), total_amount=amount.
- For PAY-* set voucher_kind="payment", party_name=Creditor/party name, bank_cash_account=Bank/Cash name, total_amount=amount.
- For PUR-* set voucher_kind="purchase", party_name=Creditor name, taxable_amount=Purchases Dr, gst_amount=GST input Dr, total_amount=Creditor Cr.
- For EXP-* set voucher_kind="expense", bank_cash_account=Bank/Cash name, expense_category=Expense category, total_amount=amount, payment_mode="cash" if Cash in account name else "bank_transfer".
- For SALE-* set voucher_kind="sale", party_name=Debtor name, taxable_amount=Sales Cr, gst_amount=GST output Cr, total_amount=Debtor Dr.
- Parse Indian numbers like "1,506,554.15" into pure numbers.`;
        } else if (documentType === 'fabric_list') {
          promptText = `
You are an expert textile mill & garment factory OCR parser reading a Fabrics Master & Stock List (PDF or image).
Extract EVERY single fabric row across ALL pages. Do not skip or summarize rows, and ignore the final "Total stock" summary row inside "fabrics".
Respond strictly with a valid JSON object matching this TypeScript structure without any Markdown fences, backticks, or other text:
{
  "as_of_date": "YYYY-MM-DD",
  "total_fabrics": 0,
  "total_stock_meters": 0,
  "fabrics": [
    {
      "code": "FAB-001",
      "name": "Instagram-55 / Slub",
      "composition": "Denim",
      "fabric_type": "RFD",
      "gsm": 0,
      "width_inches": 0,
      "in_stock_meters": 0,
      "status": "Active"
    }
  ]
}
Rules:
- Parse "471 m", "0 m", "1,189 m" into pure numbers (471, 0, 1189).
- Parse "72 inch", "198 inch" into pure numbers for width_inches (72, 198). Treat "—" or blank as 0 or empty string.
- Parse GSM like "81.8" into a number (81.8), or 0 if "—".`;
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

        const modelsToTry =
          documentType === 'stock_register_matrix'
            ? [
                'gemini-flash-latest',
                'gemini-3.5-flash-lite',
                'gemini-flash-lite-latest',
                'gemini-3.1-flash-lite',
              ]
            : [
                'gemini-3.5-flash-lite',
                'gemini-flash-latest',
                'gemini-flash-lite-latest',
                'gemini-3.1-flash-lite',
              ];

        const isLargeMatrix =
          documentType === 'stock_register_matrix' ||
          documentType === 'party_list' ||
          documentType === 'employee_list' ||
          documentType === 'product_lot_master' ||
          documentType === 'day_book' ||
          documentType === 'fabric_list';

        let lastFailureStatus = 0;
        let lastFailureMsg = '';

        const callGemini = async (modelName: string) => {
          const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${geminiKey}`;
          return fetch(geminiUrl, {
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
                ...(isLargeMatrix ? { maxOutputTokens: 32768 } : {}),
              },
            }),
          });
        };

        for (const modelName of modelsToTry) {
          try {
            let geminiRes = await callGemini(modelName);
            if (geminiRes.status === 503) {
              await new Promise((r) => setTimeout(r, 1500));
              geminiRes = await callGemini(modelName);
            }

            if (geminiRes.ok) {
              const geminiData = await geminiRes.json();
              const candidateText =
                geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';

              if (candidateText) {
                const { parsed, partial } = parsePossiblyTruncatedJson(candidateText);
                parsed.is_simulated = false;
                if (partial) {
                  parsed.is_partial_recovery = true;
                }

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
              lastFailureStatus = geminiRes.status;
              const errDetail = await geminiRes.text();
              lastFailureMsg = errDetail.slice(0, 160);
              console.warn(`[Gemini Model ${modelName} Warning]:`, errDetail);
            }
          } catch (modelErr: any) {
            lastFailureMsg = modelErr?.message || 'parse_error';
            console.warn(`[Gemini Model ${modelName} Error]:`, modelErr?.message);
          }
        }

        if (lastFailureStatus === 503) {
          return NextResponse.json(
            {
              error:
                'Google Gemini AI is temporarily experiencing high demand (503). Please wait 5-10 seconds and click Retry.',
            },
            { status: 503 }
          );
        }
      } catch (geminiError: any) {
        console.error('[Gemini OCR Execution Error]:', geminiError);
      }
    }

    return NextResponse.json(
      {
        error: geminiKey
          ? 'AI Vision could not parse this document completely. Please check document clarity and retry, or enter details manually.'
          : 'GEMINI_API_KEY is not configured on the server.',
      },
      { status: 503 }
    );
  } catch (err: any) {
    console.error('[Admin OCR Extraction Error]:', err);
    return NextResponse.json({ error: err?.message || 'Failed to extract document data' }, { status: 500 });
  }
}
