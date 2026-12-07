import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { ALL_GRANULAR_PERMISSIONS } from '@/lib/rbac';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  PROOF_BUCKET,
  uploadProofDocument,
  uploadProofFromBase64,
} from '@/lib/proof-storage';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission([...ALL_GRANULAR_PERMISSIONS]);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: auth.status }
      );
    }

    const { searchParams } = new URL(request.url);
    const path = String(searchParams.get('path') || '').trim();
    if (!path || path.includes('..') || path.startsWith('/')) {
      return NextResponse.json({ error: 'Invalid proof document path' }, { status: 400 });
    }

    const adminDb = createAdminClient() as any;
    const { data, error } = await adminDb.storage.from(PROOF_BUCKET).download(path);

    if (error || !data) {
      return NextResponse.json({ error: error?.message || 'Document not found' }, { status: 404 });
    }

    const arrayBuffer = await data.arrayBuffer();
    const ext = path.split('.').pop()?.toLowerCase() || '';
    const mimeMap: Record<string, string> = {
      pdf: 'application/pdf',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      csv: 'text/csv',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
    const contentType = data.type || mimeMap[ext] || 'application/octet-stream';
    const fileName = path.split('/').pop() || 'proof_document';

    return new NextResponse(Buffer.from(arrayBuffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `inline; filename="${fileName.replace(/"/g, '')}"`,
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch (err: any) {
    console.error('[Proof Docs GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission([...ALL_GRANULAR_PERMISSIONS]);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: auth.status }
      );
    }

    const contentTypeHeader = request.headers.get('content-type') || '';

    if (contentTypeHeader.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      const mod = String(formData.get('module') || 'general');
      const entityId = formData.get('entity_id') ? String(formData.get('entity_id')) : null;

      if (!file) {
        return NextResponse.json({ error: 'File is required' }, { status: 400 });
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const uploaded = await uploadProofDocument({
        buffer,
        fileName: file.name || 'proof_upload',
        contentType: file.type || 'application/octet-stream',
        module: mod,
        entityId,
      });

      return NextResponse.json({ success: true, ...uploaded });
    }

    const body = await request.json();
    const { base64, fileName, contentType, module = 'general', entity_id = null } = body;
    if (!base64 || !fileName) {
      return NextResponse.json({ error: 'base64 and fileName are required' }, { status: 400 });
    }

    const uploaded = await uploadProofFromBase64({
      base64OrDataUrl: base64,
      fileName,
      contentType,
      module,
      entityId: entity_id,
    });

    return NextResponse.json({ success: true, ...uploaded });
  } catch (err: any) {
    console.error('[Proof Docs POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Upload failed' }, { status: 500 });
  }
}
