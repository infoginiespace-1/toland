import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function parseJsonSafe(rawText: string): any {
  const clean = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(clean);
}

function normalizeDateIso(raw: unknown): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const [, d, m, yRaw] = dmy;
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return new Date().toISOString().split('T')[0];
}

function makeDocNo(prefix: string): string {
  const year = new Date().getFullYear();
  const tail = String(Date.now()).slice(-4) + String(Math.floor(10 + Math.random() * 89));
  return `TLD-${prefix}-${year}-${tail}`;
}

function parseNum(raw: unknown): number {
  const cleaned = String(raw ?? '').replace(/[^0-9.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function mapOutcome(statusLabel: string): string {
  const s = String(statusLabel || '').toLowerCase();
  if (s.includes('order') || s.includes('booked')) return 'order_booked';
  if (s.includes('sample')) return 'sample_shown';
  if (s.includes('revisit') || s.includes('follow')) return 'follow_up';
  if (s.includes('not')) return 'not_interested';
  return 'interested';
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('crm_field_sales');
    if (!auth.allowed || !auth.user) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createAdminClient() as any;
    const contentType = request.headers.get('content-type') || '';

    // -------------------------------------------------------------------------
    // MODE 1: Confirm & Sync Daily Visit Report
    // -------------------------------------------------------------------------
    if (contentType.includes('application/json')) {
      const body = await request.json();
      if (body.action !== 'confirm_sync') {
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
      }

      const {
        report_date,
        beat_city = 'Market Beat',
        rep_name = 'Field Sales Rep',
        visits = [],
        travel_summary = {},
        sync_leads = true,
        sync_followups = true,
        sync_fuel_expense = true,
      } = body;

      const selectedVisits = (Array.isArray(visits) ? visits : []).filter(
        (v: any) => v.selected !== false && String(v.shop_name || '').trim()
      );
      if (selectedVisits.length === 0) {
        return NextResponse.json({ error: 'Select at least one shop visit to sync' }, { status: 400 });
      }

      const dateIso = normalizeDateIso(report_date);
      const cleanRepName = String(rep_name || 'Field Sales Rep').trim();
      const cleanCity = String(beat_city || 'Market Beat').trim();

      // Resolve rep profile if available
      const { data: repProfile } = await supabase
        .from('profiles')
        .select('id, name, phone')
        .ilike('name', `%${cleanRepName}%`)
        .limit(1)
        .maybeSingle();

      const assignedRepId = repProfile?.id || auth.user.id;
      const assignedRepName = repProfile?.name || cleanRepName;
      const assignedRepPhone = repProfile?.phone || null;

      const summary = {
        visits_logged: 0,
        visits_skipped_dup: 0,
        leads_synced: 0,
        followups_created: 0,
        fuel_expense_logged: false,
      };

      const { data: existingVisits } = await supabase
        .from('field_visits')
        .select('shop_name, visited_at')
        .gte('visited_at', `${dateIso}T00:00:00Z`)
        .lte('visited_at', `${dateIso}T23:59:59Z`);
      const existingShopSet = new Set(
        (existingVisits || []).map((v: any) => String(v.shop_name || '').trim().toLowerCase())
      );

      for (const v of selectedVisits) {
        const shopName = String(v.shop_name || '').trim();
        if (existingShopSet.has(shopName.toLowerCase())) {
          summary.visits_skipped_dup++;
          continue;
        }
        existingShopSet.add(shopName.toLowerCase());

        const digits = String(v.mobile || '').replace(/\D/g, '').slice(-10);
        const cleanPhone = digits.length === 10 ? `+91${digits}` : 'N/A';
        const outcome = String(v.outcome || mapOutcome(v.status_label));
        const notes = [v.status_label ? `[${v.status_label}]` : null, v.notes].filter(Boolean).join(' ');

        // Link / Create CRM Lead only when valid 10-digit mobile exists
        let linkedLeadId: string | null = null;
        if (sync_leads && digits.length === 10) {
          const { data: existingLead } = await supabase
            .from('leads')
            .select('id')
            .or(`phone.eq.+91${digits},phone.eq.${digits}`)
            .limit(1)
            .maybeSingle();

          if (existingLead?.id) {
            linkedLeadId = existingLead.id;
          } else {
            const { data: newLead } = await supabase
              .from('leads')
              .insert({
                name: shopName,
                phone: `+91${digits}`,
                source: 'field_visit_report',
                stage: 'contacted',
                value: 0,
              })
              .select('id')
              .single();
            if (newLead?.id) {
              linkedLeadId = newLead.id;
              summary.leads_synced++;
            }
          }
        }

        const { data: visit, error: vErr } = await supabase
          .from('field_visits')
          .insert({
            visit_no: makeDocNo('VST'),
            rep_id: assignedRepId,
            rep_name: assignedRepName,
            rep_phone: assignedRepPhone,
            beat_city: cleanCity,
            market_area: v.market_area ? String(v.market_area).trim() : null,
            shop_name: shopName,
            shop_phone: cleanPhone,
            outcome,
            lead_id: linkedLeadId,
            visited_at: `${dateIso}T12:00:00.000Z`,
            notes: notes || null,
          })
          .select('id')
          .single();

        if (vErr) throw vErr;
        summary.visits_logged++;

        await supabase.from('activities').insert({
          entity_type: 'field_visit',
          entity_id: visit.id,
          action: 'visit_logged',
          actor_name: assignedRepName,
          description: `[DVR Import] ${assignedRepName} visited ${shopName} (${cleanCity}) — ${v.status_label || outcome}`,
        });

        if (sync_followups && linkedLeadId) {
          const { error: fuErr } = await supabase.from('followups').insert({
            lead_id: linkedLeadId,
            due_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
            note: `[DVR ${cleanCity}] ${shopName}: ${notes || outcome}`,
            done: false,
          });
          if (!fuErr) summary.followups_created++;
        }
      }

      // Sync Fuel / Travel Expense
      const fuelCost = Math.max(0, Number(travel_summary.fuel_cost || 0));
      if (sync_fuel_expense && fuelCost > 0) {
        const { data: existingExp } = await supabase
          .from('field_expenses')
          .select('id')
          .eq('expense_date', dateIso)
          .eq('amount', Math.round(fuelCost * 100) / 100)
          .ilike('rep_name', `%${assignedRepName}%`)
          .limit(1)
          .maybeSingle();

        if (!existingExp) {
          const travelNote = [
            travel_summary.route ? `Route: ${travel_summary.route}` : null,
            travel_summary.total_km ? `Distance: ${travel_summary.total_km} km` : null,
            travel_summary.fuel_liters ? `Fuel: ${travel_summary.fuel_liters} L` : null,
          ]
            .filter(Boolean)
            .join(' | ');

          const { error: expErr } = await supabase.from('field_expenses').insert({
            claim_no: makeDocNo('TDA'),
            rep_id: assignedRepId,
            rep_name: assignedRepName,
            rep_phone: assignedRepPhone,
            expense_type: 'travel',
            beat_city: cleanCity,
            amount: Math.round(fuelCost * 100) / 100,
            status: 'pending',
            expense_date: dateIso,
            notes: travelNote || 'Daily Visit Report Fuel Expense',
          });
          if (!expErr) summary.fuel_expense_logged = true;
        }
      }

      revalidatePath('/admin/crm/field-sales');
      revalidatePath('/admin/crm/leads');
      revalidatePath('/admin/crm/followups');

      return NextResponse.json({ success: true, summary });
    }

    // -------------------------------------------------------------------------
    // MODE 2: Multipart Image/PDF -> Gemini Vision Extract
    // -------------------------------------------------------------------------
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'Daily Visit Report image or PDF is required' }, { status: 400 });
    }

    const apiKey =
      process.env.GEMINI_API_KEY || process.env.OCR_API_KEY || process.env.GOOGLE_API_KEY || '';
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY is not configured' }, { status: 500 });
    }

    const bytes = await file.arrayBuffer();
    const base64Data = Buffer.from(bytes).toString('base64');
    const mimeType =
      file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

    const prompt = `Extract all details from this Field Sales Daily Visit Report (DVR) image or PDF into ONLY valid JSON (no markdown fences).
IMPORTANT: Dates on Indian reports are DD/MM/YYYY (e.g. 04/12/2026 means 4 December 2026 -> output "2026-12-04", NOT 2026-04-12).
Schema:
{
  "report_date": "YYYY-MM-DD (from DD/MM/YYYY)",
  "beat_city": "string",
  "rep_name": "string",
  "visits": [
    {
      "shop_name": "string",
      "market_area": "string",
      "mobile": "10-digit mobile or empty string if N/A",
      "status_label": "e.g. PENDING, OFFICE VISIT, REVISIT",
      "notes": "full remarks including any Lot Nos mentioned"
    }
  ],
  "travel_summary": {
    "route": "string",
    "total_km": 0,
    "average_km_l": 0,
    "fuel_liters": 0,
    "fuel_cost": 0
  }
}`;

    const models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
    let parsed: any = null;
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
            maxOutputTokens: 4096,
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
          parsed = parseJsonSafe(rawText);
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

    const reportDate = normalizeDateIso(parsed.report_date);
    const { data: existingVisits } = await supabase
      .from('field_visits')
      .select('shop_name')
      .gte('visited_at', `${reportDate}T00:00:00Z`)
      .lte('visited_at', `${reportDate}T23:59:59Z`);
    const existingSet = new Set(
      (existingVisits || []).map((v: any) => String(v.shop_name || '').trim().toLowerCase())
    );

    const enrichedVisits = (Array.isArray(parsed.visits) ? parsed.visits : []).map(
      (v: any, idx: number) => {
        const shopName = String(v.shop_name || '').trim();
        const digits = String(v.mobile || '').replace(/\D/g, '').slice(-10);
        const dup = existingSet.has(shopName.toLowerCase());
        return {
          row_id: idx + 1,
          selected: !dup,
          shop_name: shopName,
          market_area: String(v.market_area || ''),
          mobile: digits.length === 10 ? digits : '',
          status_label: String(v.status_label || 'PENDING'),
          outcome: mapOutcome(v.status_label),
          notes: String(v.notes || ''),
          duplicate: dup,
        };
      }
    );

    return NextResponse.json({
      success: true,
      report: {
        report_date: reportDate,
        beat_city: String(parsed.beat_city || ''),
        rep_name: String(parsed.rep_name || ''),
        visits: enrichedVisits,
        travel_summary: {
          route: String(parsed.travel_summary?.route || ''),
          total_km: parseNum(parsed.travel_summary?.total_km),
          average_km_l: parseNum(parsed.travel_summary?.average_km_l),
          fuel_liters: parseNum(parsed.travel_summary?.fuel_liters),
          fuel_cost: parseNum(parsed.travel_summary?.fuel_cost),
        },
      },
    });
  } catch (err: any) {
    console.error('[Field Sales Import DVR Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
