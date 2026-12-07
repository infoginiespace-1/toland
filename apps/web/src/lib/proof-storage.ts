import { createAdminClient } from '@/lib/supabase/admin';

export const PROOF_BUCKET = 'erp-proof-docs';

export interface UploadedProofRef {
  path: string;
  fileName: string;
  contentType: string;
  viewerUrl: string;
}

let bucketChecked = false;

export async function ensureProofBucket(adminDb: any): Promise<void> {
  if (bucketChecked) return;
  try {
    const { data } = await adminDb.storage.getBucket(PROOF_BUCKET);
    if (!data) {
      await adminDb.storage.createBucket(PROOF_BUCKET, {
        public: false,
        fileSizeLimit: 15 * 1024 * 1024, // 15 MB
      });
    }
    bucketChecked = true;
  } catch {
    try {
      await adminDb.storage.createBucket(PROOF_BUCKET, {
        public: false,
        fileSizeLimit: 15 * 1024 * 1024,
      });
      bucketChecked = true;
    } catch {
      // Bucket may already exist
    }
  }
}

export function getProofViewerUrl(path: string): string {
  return `/api/admin/erp/proof-docs?path=${encodeURIComponent(path)}`;
}

function sanitizeFileName(name: string): string {
  const cleaned = String(name || 'proof')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_');
  return cleaned.slice(-80) || 'proof.bin';
}

export async function uploadProofDocument(params: {
  buffer: Buffer | Uint8Array;
  fileName: string;
  contentType: string;
  module: string;
  entityId?: string | null;
}): Promise<UploadedProofRef> {
  const adminDb = createAdminClient() as any;
  await ensureProofBucket(adminDb);

  const month = new Date().toISOString().slice(0, 7);
  const safeMod = String(params.module || 'general').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeEntity = params.entityId ? `${String(params.entityId).replace(/[^a-zA-Z0-9_-]/g, '_')}_` : '';
  const safeName = sanitizeFileName(params.fileName);
  const storagePath = `${safeMod}/${month}/${safeEntity}${Date.now()}_${safeName}`;

  const { error } = await adminDb.storage
    .from(PROOF_BUCKET)
    .upload(storagePath, params.buffer, {
      contentType: params.contentType || 'application/octet-stream',
      upsert: false,
    });

  if (error) {
    throw new Error(error.message || 'Failed to upload proof document');
  }

  return {
    path: storagePath,
    fileName: params.fileName,
    contentType: params.contentType || 'application/octet-stream',
    viewerUrl: getProofViewerUrl(storagePath),
  };
}

export async function uploadProofFromBase64(params: {
  base64OrDataUrl: string;
  fileName: string;
  contentType?: string;
  module: string;
  entityId?: string | null;
}): Promise<UploadedProofRef> {
  const raw = String(params.base64OrDataUrl || '').trim();
  let detectedMime = params.contentType || 'application/octet-stream';
  let b64 = raw;

  const dataUrlMatch = raw.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    detectedMime = dataUrlMatch[1] || detectedMime;
    b64 = dataUrlMatch[2];
  }

  const buffer = Buffer.from(b64, 'base64');
  return uploadProofDocument({
    buffer,
    fileName: params.fileName,
    contentType: detectedMime,
    module: params.module,
    entityId: params.entityId,
  });
}
