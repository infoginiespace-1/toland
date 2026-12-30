/**
 * Client-side smart image auto-fitter for Admin uploads.
 * Trims excess blank/white margins (when enabled) and fits the image
 * cleanly inside a fixed aspect canvas without cropping or distortion.
 */
export async function autoFitImageForUpload(
  file: File,
  options?: {
    width?: number;
    height?: number;
    bgHex?: string;
    paddingRatio?: number;
    trimWhitespace?: boolean;
  }
): Promise<File> {
  if (
    typeof window === 'undefined' ||
    !file.type.startsWith('image/') ||
    file.type === 'image/gif' ||
    file.type === 'image/svg+xml'
  ) {
    return file;
  }

  const targetW = options?.width ?? 1000;
  const targetH = options?.height ?? 1000;
  const bgHex = options?.bgHex ?? '#FFFFFF';
  const paddingRatio = options?.paddingRatio ?? 0.04;
  const trimWhitespace = options?.trimWhitespace ?? true;

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return file;

    // Draw source onto temp canvas to detect non-blank bounds
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = srcW;
    srcCanvas.height = srcH;
    const srcCtx = srcCanvas.getContext('2d');
    if (!srcCtx) return file;
    srcCtx.drawImage(img, 0, 0, srcW, srcH);

    let cropX = 0;
    let cropY = 0;
    let cropW = srcW;
    let cropH = srcH;

    if (trimWhitespace) {
      try {
        const imgData = srcCtx.getImageData(0, 0, srcW, srcH).data;
        let minX = srcW;
        let minY = srcH;
        let maxX = -1;
        let maxY = -1;
        const step = Math.max(1, Math.floor(Math.max(srcW, srcH) / 400));

        for (let y = 0; y < srcH; y += step) {
          for (let x = 0; x < srcW; x += step) {
            const idx = (y * srcW + x) * 4;
            const r = imgData[idx];
            const g = imgData[idx + 1];
            const b = imgData[idx + 2];
            const a = imgData[idx + 3];
            const isBlank = a < 18 || (r > 244 && g > 244 && b > 244);
            if (!isBlank) {
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX > minX && maxY > minY) {
          const bw = maxX - minX + step;
          const bh = maxY - minY + step;
          if (bw >= srcW * 0.15 && bh >= srcH * 0.15) {
            cropX = Math.max(0, minX - step);
            cropY = Math.max(0, minY - step);
            cropW = Math.min(srcW - cropX, bw + step * 2);
            cropH = Math.min(srcH - cropY, bh + step * 2);
          }
        }
      } catch {
        // Fallback to full source bounds if pixel read fails
      }
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = targetW;
    outCanvas.height = targetH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return file;

    outCtx.fillStyle = bgHex;
    outCtx.fillRect(0, 0, targetW, targetH);

    const innerW = targetW * (1 - paddingRatio * 2);
    const innerH = targetH * (1 - paddingRatio * 2);
    const scale = Math.min(innerW / cropW, innerH / cropH);
    const drawW = Math.round(cropW * scale);
    const drawH = Math.round(cropH * scale);
    const drawX = Math.round((targetW - drawW) / 2);
    const drawY = Math.round((targetH - drawH) / 2);

    outCtx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, drawX, drawY, drawW, drawH);

    const blob = await new Promise<Blob | null>((resolve) =>
      outCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    if (!blob) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'upload';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}
