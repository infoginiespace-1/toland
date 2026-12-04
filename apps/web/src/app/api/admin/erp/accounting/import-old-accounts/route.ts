import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';
import { round2 } from '@/lib/accounting';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

function normalizeDate(raw: unknown): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // e.g. 26-Apr-26 or 09-Jun-2026
  const m = s.match(/^(\d{1,2})[\-\s/]([A-Za-z]{3})[\-\s/](\d{2,4})$/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (mon) {
      const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
      return `${yr}-${mon}-${m[1].padStart(2, '0')}`;
    }
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return new Date().toISOString().split('T')[0];
}

function parseAmount(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? round2(raw) : 0;
  const cleaned = String(raw || '').replace(/[^0-9.\-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? round2(n) : 0;
}

function parsePossiblyTruncatedJson(rawText: string): { parsed: any; partial: boolean } {
  const clean = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return { parsed: JSON.parse(clean), partial: false };
  } catch {
    let inString = false;
    let escaped = false;
    const stack: string[] = [];
    let lastCompleteEnd = -1;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\' && inString) { escaped = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (inString) continue;
      if (ch === '{' || ch === '[') stack.push(ch);
      else if (ch === '}' || ch === ']') {
        stack.pop();
        if (ch === '}' && stack.length === 2 && stack[0] === '{' && stack[1] === '[') {
          lastCompleteEnd = i;
        }
      }
    }
    if (lastCompleteEnd > 0) {
      return { parsed: JSON.parse(`${clean.slice(0, lastCompleteEnd + 1)}]}`), partial: true };
    }
    throw new Error('Could not parse AI JSON response');
  }
}

function extractPartyAndAccount(desc: string) {
  const text = String(desc || '').trim();
  // Party is usually before first "·"
  const parts = text.split('·').map((x) => x.trim());
  const partyName = parts[0] || text.slice(0, 80);

  let accountName = 'Cash';
  let accountUnknown = false;
  const accMatch = text.match(/Account:\s*([^·\n]+)/i);
  if (accMatch) {
    const rawAcc = accMatch[1].trim();
    if (/unknown/i.test(rawAcc)) {
      accountUnknown = true;
      accountName = 'unknown';
    } else {
      accountName = rawAcc.split('·')[0].trim();
    }
  }

  let paymentNote = '';
  const payMatch = text.match(/Payment:\s*([^·;\n]+)/i);
  if (payMatch) paymentNote = payMatch[1].trim();

  return { partyName, accountName, accountUnknown, paymentNote };
}

function classifyRow(ref: string, type: string) {
  const r = String(ref || '').toUpperCase();
  const t = String(type || '').toLowerCase();
  if (r.startsWith('BIKRI') || t.includes('sales bill')) {
    return { bucket: 'bikri', voucherType: 'sales', partyType: 'customer' };
  }
  if (r.startsWith('VAS') || t.includes('payment received')) {
    return { bucket: 'vas', voucherType: 'receipt', partyType: 'customer' };
  }
  if (r.startsWith('FAB') || t.includes('purchase')) {
    return { bucket: 'fab', voucherType: 'purchase', partyType: 'supplier' };
  }
  if (t.includes('salary') || t.includes('advance') || t.includes('job work')) {
    return { bucket: 'kh_payroll', voucherType: 'payment', partyType: 'karigar' };
  }
  if (t.includes('capital') || t.includes('loan')) {
    return { bucket: 'kh_capital', voucherType: 'journal', partyType: 'internal' };
  }
  return { bucket: 'kh_expense', voucherType: 'expense', partyType: 'internal' };
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_accounting', 'erp_cash_bank', 'erp_expenses', 'erp_payables']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createAdminClient() as any;
    const contentType = request.headers.get('content-type') || '';

    // -------------------------------------------------------------------------
    // MODE 1: Confirm & Sync reviewed Old Accounts entries
    // -------------------------------------------------------------------------
    if (contentType.includes('application/json')) {
      const body = await request.json();
      if (body.action !== 'confirm_sync') {
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
      }

      const rows: any[] = Array.isArray(body.entries) ? body.entries : [];
      const syncDaybook = body.sync_daybook !== false;
      const syncPendingParties = body.sync_pending_parties !== false;
      const syncExpenses = body.sync_expenses !== false;
      const syncPurchases = body.sync_purchases !== false;
      const defaultUnknownAccount = String(body.default_unknown_account || 'Cash').trim() || 'Cash';

      const selected = rows.filter((r) => r.selected !== false && String(r.ref || '').trim() && Number(r.amount || 0) > 0);
      if (selected.length === 0) {
        return NextResponse.json({ error: 'No valid non-duplicate entries selected' }, { status: 400 });
      }

      const summary = {
        vouchers_inserted: 0,
        vouchers_skipped_dup: 0,
        expenses_inserted: 0,
        suppliers_synced: 0,
        customers_linked: 0,
        followups_created: 0,
      };

      // Preload existing voucher_nos & accounts to prevent duplicates
      const [{ data: existingVouchers }, { data: accounts }, { data: existingCusts }, { data: existingSupps }] =
        await Promise.all([
          supabase.from('erp_accounting_vouchers').select('voucher_no'),
          supabase.from('erp_financial_accounts').select('id, name, account_type'),
          supabase.from('customers_crm').select('id, name'),
          supabase.from('suppliers').select('id, name'),
        ]);

      const existingVNoSet = new Set<string>((existingVouchers || []).map((v: any) => String(v.voucher_no || '').toUpperCase()));
      const accountMap = new Map<string, string>();
      for (const a of accounts || []) {
        accountMap.set(String(a.name || '').toLowerCase(), a.id);
      }

      const ensureAccountId = async (accNameRaw: string): Promise<string | null> => {
        const name = accNameRaw && accNameRaw !== 'unknown' ? accNameRaw : defaultUnknownAccount;
        const key = name.toLowerCase();
        if (accountMap.has(key)) return accountMap.get(key)!;
        const accType = key.includes('cash') ? 'cash' : key.includes('upi') ? 'upi' : 'bank';
        const code = `ACC-${name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 18)}`;
        const { data: created } = await supabase
          .from('erp_financial_accounts')
          .insert({
            code,
            name,
            account_type: accType,
            opening_balance: 0,
            current_balance: 0,
            is_active: true,
          })
          .select('id')
          .single();
        if (created?.id) {
          accountMap.set(key, created.id);
          return created.id;
        }
        return null;
      };

      const voucherBatch: any[] = [];
      const expenseBatch: any[] = [];

      for (const row of selected) {
        const ref = String(row.ref).trim();
        const refKey = ref.toUpperCase();
        if (existingVNoSet.has(refKey)) {
          summary.vouchers_skipped_dup++;
          continue;
        }
        existingVNoSet.add(refKey);

        const amt = round2(Math.max(0, Number(row.amount || 0)));
        const accId = await ensureAccountId(row.account_name);
        const payMode = String(row.account_name || defaultUnknownAccount).toLowerCase().includes('cash')
          ? 'cash'
          : 'bank_transfer';

        if (syncDaybook) {
          voucherBatch.push({
            voucher_no: ref,
            voucher_date: row.date,
            voucher_type: row.voucher_type,
            account_id: accId,
            party_type: row.party_type,
            party_name: row.party_name || null,
            taxable_amount: amt,
            gst_rate: 0,
            cgst_amount: 0,
            sgst_amount: 0,
            igst_amount: 0,
            gst_amount: 0,
            tds_amount: 0,
            total_amount: amt,
            payment_mode: payMode,
            source_module: 'old_accounts_import',
            notes: `${row.type || ''} | ${row.dept || ''} | ${row.description || ''}`.slice(0, 450),
          });
        }

        if (syncExpenses && row.bucket === 'kh_expense') {
          expenseBatch.push({
            title: `${row.party_name || 'Expense'} (${ref})`.slice(0, 140),
            category: row.dept || 'Operations',
            amount: amt,
            expense_date: row.date,
            payment_mode: payMode,
            notes: String(row.description || '').slice(0, 400),
          });
        }

        // Pending BIKRI follow-ups
        if (syncPendingParties && row.bucket === 'bikri' && Number(row.balance || 0) > 0 && row.party_name) {
          const pName = String(row.party_name).trim();
          let cust = (existingCusts || []).find((c: any) => String(c.name || '').toLowerCase() === pName.toLowerCase());
          if (!cust && row.payment_note) {
            // Best-effort log only if customer exists or create lightweight note
            summary.customers_linked++;
          } else if (cust && row.payment_note) {
            await supabase.from('followups').insert({
              customer_id: cust.id,
              due_at: new Date().toISOString(),
              note: `[${ref}] Bal ₹${row.balance}: ${row.payment_note}`,
              done: false,
            });
            summary.followups_created++;
          }
        }

        // Fabric purchases -> Suppliers & erp_supplier_ledger
        if (syncPurchases && row.bucket === 'fab' && row.party_name) {
          const sName = String(row.party_name).trim();
          if (!sName.toLowerCase().includes('not written')) {
            let supp = (existingSupps || []).find((s: any) => String(s.name || '').toLowerCase() === sName.toLowerCase());
            if (!supp) {
              const { data: newS } = await supabase
                .from('suppliers')
                .insert({ name: sName, contact_person: 'Type: Fabric' })
                .select('id, name')
                .single();
              if (newS) {
                supp = newS;
                existingSupps.push(newS);
                summary.suppliers_synced++;
              }
            }
            if (supp?.id) {
              const { data: dupLed } = await supabase
                .from('erp_supplier_ledger')
                .select('id')
                .eq('doc_no', ref)
                .maybeSingle();
              if (!dupLed) {
                await supabase.from('erp_supplier_ledger').insert({
                  supplier_id: supp.id,
                  supplier_name: supp.name,
                  entry_date: row.date,
                  doc_type: 'purchase_bill',
                  doc_no: ref,
                  debit_amount: amt,
                  credit_amount: amt,
                  balance: 0,
                  notes: String(row.description || '').slice(0, 300),
                });
              }
            }
          }
        }
      }

      // Chunked inserts for reliability
      for (let i = 0; i < voucherBatch.length; i += 100) {
        const chunk = voucherBatch.slice(i, i + 100);
        const { error: vErr } = await supabase.from('erp_accounting_vouchers').insert(chunk);
        if (vErr) throw vErr;
        summary.vouchers_inserted += chunk.length;
      }

      for (let i = 0; i < expenseBatch.length; i += 100) {
        const chunk = expenseBatch.slice(i, i + 100);
        const { error: eErr } = await supabase.from('erp_expenses').insert(chunk);
        if (!eErr) summary.expenses_inserted += chunk.length;
      }

      revalidatePath('/admin/erp/accounting');
      revalidatePath('/admin/erp/cash-bank');
      revalidatePath('/admin/erp/expenses');
      revalidatePath('/admin/erp/payables');
      revalidatePath('/admin/erp/suppliers');

      return NextResponse.json({ success: true, summary });
    }

    // -------------------------------------------------------------------------
    // MODE 2: Multipart PDF/Image -> Gemini Vision Extract + Duplicate Check
    // -------------------------------------------------------------------------
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'Old Accounts History PDF or image is required' }, { status: 400 });
    }

    const apiKey =
      process.env.GEMINI_API_KEY || process.env.OCR_API_KEY || process.env.GOOGLE_API_KEY || '';
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY is not configured on server' }, { status: 500 });
    }

    const bytes = await file.arrayBuffer();
    const base64Data = Buffer.from(bytes).toString('base64');
    const mimeType =
      file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

    const prompt = `Extract EVERY SINGLE row from ALL pages of this "Old Accounts History (Purana Hisaab)" PDF/image into compact JSON. Do NOT skip any page or row.
Use short keys to fit all rows cleanly:
{
  "entries": [
    {
      "r": "Ref string (e.g. BIKRI-2026-04-26-1, VAS-2026-08-27-1, KH-2026-08-17-1, FAB-2026-01-15-1)",
      "d": "Date string (e.g. 26-Apr-26)",
      "t": "Type string (e.g. Sales bill, Payment received, Expense, Salary, Advance, Job work payment, Capital / loan, Purchase)",
      "p": "Full Party / Description text",
      "a": 0,
      "b": 0,
      "dep": "Dept string (or empty)"
    }
  ]
}`;

    const models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
    let parsed: any = null;
    let partial = false;
    let lastErr = '';

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 65536,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) {
        lastErr = await res.text();
        continue;
      }

      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (rawText) {
        try {
          const out = parsePossiblyTruncatedJson(rawText);
          parsed = out.parsed;
          partial = out.partial;
          break;
        } catch (e: any) {
          lastErr = e?.message || 'JSON parse failed';
        }
      }
    }

    if (!parsed) {
      return NextResponse.json(
        { error: `AI extraction failed: ${lastErr || 'No response from Gemini'}` },
        { status: 500 }
      );
    }

    const { data: existingVouchers } = await supabase
      .from('erp_accounting_vouchers')
      .select('voucher_no');
    const existingSet = new Set<string>((existingVouchers || []).map((v: any) => String(v.voucher_no || '').toUpperCase()));

    const rawEntries: any[] = Array.isArray(parsed.entries) ? parsed.entries : [];
    const seenRefs = new Set<string>();
    const enriched = rawEntries.map((item: any, idx: number) => {
      const ref = String(item.r || item.ref || '').trim();
      const refUpper = ref.toUpperCase();
      const isDup = Boolean(refUpper && (existingSet.has(refUpper) || seenRefs.has(refUpper)));
      if (refUpper) seenRefs.add(refUpper);

      const type = String(item.t || item.type || '').trim();
      const description = String(item.p || item.description || '').trim();
      const amount = parseAmount(item.a ?? item.amount);
      const balance = parseAmount(item.b ?? item.balance);
      const dept = String(item.dep || item.dept || '').trim();

      const { partyName, accountName, accountUnknown, paymentNote } = extractPartyAndAccount(description);
      const cls = classifyRow(ref, type);

      return {
        row_id: idx + 1,
        selected: !isDup && amount > 0,
        ref,
        date: normalizeDate(item.d || item.date),
        type,
        bucket: cls.bucket,
        voucher_type: cls.voucherType,
        party_type: cls.partyType,
        party_name: partyName,
        description,
        account_name: accountName,
        account_unknown: accountUnknown,
        payment_note: paymentNote,
        amount,
        balance,
        dept,
        duplicate: isDup,
      };
    });

    const stats = {
      total: enriched.length,
      partial,
      bikri: enriched.filter((e) => e.bucket === 'bikri').length,
      vas: enriched.filter((e) => e.bucket === 'vas').length,
      kh: enriched.filter((e) => e.bucket.startsWith('kh_')).length,
      fab: enriched.filter((e) => e.bucket === 'fab').length,
      duplicates: enriched.filter((e) => e.duplicate).length,
      unknown_accounts: enriched.filter((e) => e.account_unknown).length,
      pending_balance_total: round2(enriched.reduce((s, e) => s + Number(e.balance || 0), 0)),
    };

    return NextResponse.json({ success: true, entries: enriched, stats });
  } catch (err: any) {
    console.error('[Import Old Accounts Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
