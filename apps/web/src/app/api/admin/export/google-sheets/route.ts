import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { ALL_GRANULAR_PERMISSIONS } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(ALL_GRANULAR_PERMISSIONS);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: auth.status }
      );
    }

    const body = await request.json();
    const { title, headers, rows, summary, webhookUrl } = body;

    const targetUrl = String(
      webhookUrl || process.env.GOOGLE_SHEETS_WEBHOOK_URL || ''
    ).trim();

    if (!targetUrl || !targetUrl.startsWith('https://script.google.com/')) {
      return NextResponse.json(
        {
          error: 'NO_WEBHOOK',
          message:
            'No Google Apps Script Web App URL configured. Use instant Copy & Open Google Sheets or configure a webhook URL.',
        },
        { status: 400 }
      );
    }

    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: title || 'TOLAND Export',
        headers: headers || [],
        rows: rows || [],
        summary: summary || [],
        exportedAt: new Date().toISOString(),
      }),
    });

    const text = await res.text();
    let parsed: any = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { raw: text };
    }

    if (!res.ok) {
      return NextResponse.json(
        { error: parsed?.error || `Apps Script returned HTTP ${res.status}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      sheetUrl: parsed?.sheetUrl || parsed?.url || null,
      message: parsed?.message || 'Synced directly to Google Sheets!',
    });
  } catch (err: any) {
    console.error('[Google Sheets Export Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to sync with Google Sheets' },
      { status: 500 }
    );
  }
}
