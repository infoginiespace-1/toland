'use client';

import React, { useState, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { UploadCloud, X, Loader2, Image as ImageIcon, Video, CheckCircle2, Sparkles } from 'lucide-react';

interface ImageUploadPickerProps {
  bucket?: 'product-images' | 'banners' | 'uploads';
  folder?: string;
  value?: string; // storage path or public URL
  onChange: (path: string, publicUrl: string, mediaType?: 'image' | 'video' | 'gif') => void;
  onRemove?: () => void;
  label?: string;
  helperText?: string;
  aspectRatio?: 'square' | 'video' | 'portrait';
  acceptMedia?: 'image' | 'video' | 'all';
}

export function ImageUploadPicker({
  bucket = 'product-images',
  folder = 'general',
  value,
  onChange,
  onRemove,
  label = 'Upload Media (Image, GIF or Video)',
  helperText = 'PNG, JPG, WEBP, GIF, or MP4/WebM video up to 50MB. Uploads directly to Supabase Storage.',
  aspectRatio = 'square',
  acceptMedia = 'all',
}: ImageUploadPickerProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const supabase = createClient();

  const getFullUrl = (val: string) => {
    if (!val) return '';
    if (val.startsWith('http://') || val.startsWith('https://')) return val;
    const { data } = supabase.storage.from(bucket).getPublicUrl(val);
    return data.publicUrl;
  };

  const previewUrl = value ? getFullUrl(value) : null;

  const isVideoUrl = (url: string) => {
    if (!url) return false;
    const lower = url.toLowerCase();
    return (
      lower.endsWith('.mp4') ||
      lower.endsWith('.webm') ||
      lower.endsWith('.mov') ||
      lower.includes('/video/')
    );
  };

  const isVideo = previewUrl ? isVideoUrl(previewUrl) : false;

  const handleFileUpload = async (file: File) => {
    if (!file) return;

    const isFileVideo = file.type.startsWith('video/');
    const isFileImage = file.type.startsWith('image/');
    const isFileGif = file.type === 'image/gif';

    if (!isFileVideo && !isFileImage) {
      setError('Please select a valid image (PNG, JPG, WEBP, GIF) or video (MP4, WebM) file');
      return;
    }

    if (acceptMedia === 'image' && !isFileImage) {
      setError('Only image files are allowed for this field');
      return;
    }

    if (acceptMedia === 'video' && !isFileVideo) {
      setError('Only video files are allowed for this field');
      return;
    }

    // 50MB Limit
    if (file.size > 50 * 1024 * 1024) {
      setError('File size exceeds the 50MB limit');
      return;
    }

    try {
      setUploading(true);
      setError(null);

      let fileToUpload = file;
      if (isFileImage && !isFileGif) {
        if (bucket === 'banners' || aspectRatio === 'video') {
          // Standard: 16:9 Landscape Banner (1920x1080)
          fileToUpload = await normalizeImageToMaster(
            file,
            BANNER_STANDARD_WIDTH,
            BANNER_STANDARD_HEIGHT,
            'cover',
            0.92
          );
        } else if (folder === 'categories' || (bucket as string) === 'categories') {
          // Standard: 1:1 Square Category/Icon (500x500)
          fileToUpload = await normalizeImageToMaster(
            file,
            CATEGORY_STANDARD_WIDTH,
            CATEGORY_STANDARD_HEIGHT,
            'contain',
            0.92
          );
        } else if (aspectRatio === 'square' || bucket === 'product-images' || aspectRatio === 'portrait') {
          // Standard: 1:1 Square Product Media Canvas (1000x1000)
          fileToUpload = await normalizeImageToMaster(
            file,
            PRODUCT_STANDARD_WIDTH,
            PRODUCT_STANDARD_HEIGHT,
            'contain',
            0.92
          );
        }
      }

      const sanitizedName = fileToUpload.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      const filePath = `${folder}/${Date.now()}-${sanitizedName}`;

      const { data, error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(filePath, fileToUpload, {
          cacheControl: '3600',
          upsert: true,
          contentType: fileToUpload.type,
        });

      if (uploadError) {
        throw uploadError;
      }

      const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(filePath);

      let detectedType: 'image' | 'video' | 'gif' = 'image';
      if (isFileVideo) detectedType = 'video';
      else if (isFileGif) detectedType = 'gif';

      onChange(filePath, publicData.publicUrl, detectedType);
    } catch (err: any) {
      console.error('[Storage Upload Error]:', err);
      setError(err?.message || 'Failed to upload media to Supabase Storage');
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileUpload(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFileUpload(file);
    }
  };

  const aspectClass =
    aspectRatio === 'video'
      ? 'aspect-video'
      : aspectRatio === 'portrait'
      ? 'aspect-[3/4]'
      : 'aspect-square';

  const acceptedTypes =
    acceptMedia === 'image'
      ? 'image/*'
      : acceptMedia === 'video'
      ? 'video/mp4,video/webm,video/quicktime'
      : 'image/*,video/mp4,video/webm,video/quicktime';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-text uppercase tracking-wider">{label}</label>
        {previewUrl && (
          <span className="text-[11px] font-bold text-success flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            <span>Uploaded</span>
          </span>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept={acceptedTypes}
        onChange={handleFileChange}
        className="hidden"
      />

      {previewUrl ? (
        <div className="relative rounded-xl border border-border p-2 bg-surface-alt">
          <div className={`relative ${aspectClass} rounded-lg overflow-hidden bg-slate-900 flex items-center justify-center`}>
            {isVideo ? (
              <video
                src={previewUrl}
                autoPlay
                loop
                muted
                playsInline
                controls
                className="w-full h-full object-cover"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt="Uploaded media preview"
                className="w-full h-full object-cover"
              />
            )}

            {uploading && (
              <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center text-white gap-2 z-20">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
                <span className="text-xs font-semibold">Uploading Media...</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between mt-2 pt-2 border-t border-border text-xs">
            <div className="flex items-center gap-1.5 truncate max-w-[200px]">
              {isVideo ? (
                <Video className="w-3.5 h-3.5 text-primary shrink-0" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 text-primary shrink-0" />
              )}
              <span className="font-mono text-muted text-3xs truncate">{value}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="px-2.5 py-1 text-primary font-bold hover:bg-primary/10 rounded transition-colors text-xs cursor-pointer"
              >
                Change
              </button>
              {onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  disabled={uploading}
                  className="px-2 py-1 text-danger font-bold hover:bg-danger/10 rounded transition-colors text-xs cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-all flex flex-col items-center justify-center gap-2 ${
            dragOver
              ? 'border-primary bg-primary/5'
              : 'border-border bg-white hover:border-primary hover:bg-surface-alt'
          }`}
        >
          {uploading ? (
            <div className="flex flex-col items-center gap-2 py-4 text-primary">
              <Loader2 className="w-8 h-8 animate-spin" />
              <span className="text-xs font-semibold">Uploading to Supabase Storage...</span>
            </div>
          ) : (
            <>
              <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <UploadCloud className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs font-bold text-text">Click to upload or drag & drop</span>
                <p className="text-[11px] text-muted mt-0.5">{helperText}</p>
              </div>
            </>
          )}
        </div>
      )}

      {error && (
        <p className="text-xs font-bold text-danger animate-in fade-in duration-200">
          {error}
        </p>
      )}
    </div>
  );
}

interface MultiImageUploadProps {
  bucket?: 'product-images' | 'banners' | 'uploads';
  folder?: string;
  images: Array<{ id?: string; path: string; sort?: number; media_type?: string }>;
  onChange: (images: Array<{ id?: string; path: string; sort?: number; media_type?: string }>) => void;
  maxImages?: number;
}

// Helper: Extract natural dimensions of a file (Image or Video)
function getMediaDimensions(file: File): Promise<{ width: number; height: number; ratio: number }> {
  return new Promise((resolve) => {
    if (file.type.startsWith('video/')) {
      const video = document.createElement('video');
      video.preload = 'metadata';
      const objUrl = URL.createObjectURL(file);
      video.onloadedmetadata = () => {
        URL.revokeObjectURL(objUrl);
        const w = video.videoWidth || 1080;
        const h = video.videoHeight || 1350;
        resolve({ width: w, height: h, ratio: w / h });
      };
      video.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve({ width: 1080, height: 1350, ratio: 1080 / 1350 });
      };
      video.src = objUrl;
    } else {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        const w = img.naturalWidth || 1080;
        const h = img.naturalHeight || 1350;
        resolve({ width: w, height: h, ratio: w / h });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve({ width: 1080, height: 1350, ratio: 1080 / 1350 });
      };
      img.src = objUrl;
    }
  });
}

// Helper: Extract dimensions from an existing image/video URL
function getUrlDimensions(url: string, isVideo = false): Promise<{ width: number; height: number; ratio: number }> {
  return new Promise((resolve) => {
    if (isVideo) {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        const w = video.videoWidth || 1080;
        const h = video.videoHeight || 1350;
        resolve({ width: w, height: h, ratio: w / h });
      };
      video.onerror = () => resolve({ width: 1080, height: 1350, ratio: 1080 / 1350 });
      video.src = url;
    } else {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const w = img.naturalWidth || 1080;
        const h = img.naturalHeight || 1350;
        resolve({ width: w, height: h, ratio: w / h });
      };
      img.onerror = () => resolve({ width: 1080, height: 1350, ratio: 1080 / 1350 });
      img.src = url;
    }
  });
}

// TOLAND Universal Brand Standards
export const PRODUCT_STANDARD_SIZE = 1000;
export const PRODUCT_STANDARD_WIDTH = 1000;
export const PRODUCT_STANDARD_HEIGHT = 1000; // 1:1 Square (High-Clarity 1000x1000px)
export const PRODUCT_STANDARD_RATIO = 1.0;

export const BANNER_STANDARD_WIDTH = 1920; // 16:9 Landscape Banner (1920x1080px)
export const BANNER_STANDARD_HEIGHT = 1080;
export const BANNER_STANDARD_RATIO = 16 / 9;

export const CATEGORY_STANDARD_SIZE = 500; // 1:1 Square Category/Icon (500x500px)
export const CATEGORY_STANDARD_WIDTH = 500;
export const CATEGORY_STANDARD_HEIGHT = 500;
export const CATEGORY_STANDARD_RATIO = 1.0;

// Backward-compatibility alias
export const BRAND_STANDARD_WIDTH = PRODUCT_STANDARD_WIDTH;
export const BRAND_STANDARD_HEIGHT = PRODUCT_STANDARD_HEIGHT;
export const BRAND_STANDARD_RATIO = PRODUCT_STANDARD_RATIO;

// Helper: Clamp master dimensions while strictly preserving aspect ratio
function clampMasterDimensions(width: number, height: number, maxDim = 1920) {
  if (width <= maxDim && height <= maxDim) {
    return { width, height };
  }
  if (width > height) {
    const scale = maxDim / width;
    return { width: maxDim, height: Math.max(1, Math.round(height * scale)) };
  } else {
    const scale = maxDim / height;
    return { width: Math.max(1, Math.round(width * scale)), height: maxDim };
  }
}

// Helper: Auto-adjust and normalize any image to Brand Standards (Square or 16:9 Banner)
export async function normalizeImageToMaster(
  file: File,
  targetWidth = PRODUCT_STANDARD_WIDTH,
  targetHeight = PRODUCT_STANDARD_HEIGHT,
  fitMode: 'contain' | 'cover' = 'contain',
  quality = 0.92
): Promise<File> {
  // If it's an animated GIF or SVG, do not flatten (preserve animation/vector)
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(file);

      // Fill studio clean neutral background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetWidth, targetHeight);

      // High-quality bicubic smoothing
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const imgWidth = img.naturalWidth || targetWidth;
      const imgHeight = img.naturalHeight || targetHeight;

      let drawWidth: number;
      let drawHeight: number;
      let offsetX: number;
      let offsetY: number;

      if (fitMode === 'cover') {
        // Cover mode: Fill frame completely with center crop (used for landscape banners)
        const scale = Math.max(targetWidth / imgWidth, targetHeight / imgHeight);
        drawWidth = imgWidth * scale;
        drawHeight = imgHeight * scale;
        offsetX = (targetWidth - drawWidth) / 2;
        offsetY = (targetHeight - drawHeight) / 2;
      } else {
        // Contain mode: Fit inside canvas without ANY cutoff, padded with neutral studio white!
        // Perfect for fashion models: full head, body, jeans, and shoes 100% visible!
        const scale = Math.min(targetWidth / imgWidth, targetHeight / imgHeight);
        drawWidth = imgWidth * scale;
        drawHeight = imgHeight * scale;
        offsetX = (targetWidth - drawWidth) / 2;
        offsetY = (targetHeight - drawHeight) / 2;
      }

      ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);

      canvas.toBlob(
        (blob) => {
          if (!blob) return resolve(file);
          const cleanName = file.name.replace(/\.[^/.]+$/, '') + '.jpg';
          const normalizedFile = new File([blob], cleanName, {
            type: 'image/jpeg',
            lastModified: Date.now(),
          });
          resolve(normalizedFile);
        },
        'image/jpeg',
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(file);
    };

    img.src = objUrl;
  });
}

export interface UploadedProductMediaItem {
  id?: string;
  path: string;
  sort?: number;
  media_type?: string;
  variant_id?: string | null;
  color_tag?: string | null;
}

export async function uploadProductMediaFiles(
  files: File[] | FileList,
  existingImages: UploadedProductMediaItem[] = [],
  options: {
    bucket?: 'product-images' | 'banners' | 'uploads';
    folder?: string;
    maxImages?: number;
    onStatus?: (msg: string) => void;
    onError?: (msg: string) => void;
  } = {}
): Promise<UploadedProductMediaItem[]> {
  const {
    bucket = 'product-images',
    folder = 'products',
    maxImages = 8,
    onStatus,
    onError,
  } = options;
  const supabase = createClient();
  const newImages = [...existingImages];

  for (let i = 0; i < files.length; i++) {
    if (newImages.length >= maxImages) break;
    let file = files[i];

    const isFileVideo = file.type.startsWith('video/');
    const isFileImage = file.type.startsWith('image/');
    const isFileGif = file.type === 'image/gif';

    if (!isFileVideo && !isFileImage) continue;

    if (file.size > 50 * 1024 * 1024) {
      onError?.(`File ${file.name} exceeds 50MB limit`);
      continue;
    }

    // Auto-normalize all image media directly to 1:1 Square Product Master Standard (1000x1000)
    if (isFileImage && !isFileGif) {
      onStatus?.(
        `Auto-adjusting #${newImages.length + 1} (${file.name}) to 1:1 Square Master Canvas (${PRODUCT_STANDARD_WIDTH}×${PRODUCT_STANDARD_HEIGHT}px)...`
      );
      file = await normalizeImageToMaster(
        file,
        PRODUCT_STANDARD_WIDTH,
        PRODUCT_STANDARD_HEIGHT,
        'contain',
        0.92
      );
    }

    onStatus?.(`Uploading #${newImages.length + 1} (${file.name}) to Supabase...`);
    const sanitizedName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
    const filePath = `${folder}/${Date.now()}-${i}-${sanitizedName}`;

    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(filePath, file, { cacheControl: '3600', upsert: true, contentType: file.type });

    if (!uploadError) {
      let detectedType = 'image';
      if (isFileVideo) detectedType = 'video';
      else if (isFileGif) detectedType = 'gif';

      newImages.push({
        path: filePath,
        sort: newImages.length,
        media_type: detectedType,
      });
    } else {
      onError?.(uploadError.message);
    }
  }

  return newImages;
}

export function MultiImageUploadPicker({
  bucket = 'product-images',
  folder = 'products',
  images = [],
  onChange,
  maxImages = 8,
}: MultiImageUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const supabase = createClient();

  const getMediaUrl = (path: string) => {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
  };

  const isVideo = (path: string) => {
    const lower = (path || '').toLowerCase();
    return lower.endsWith('.mp4') || lower.endsWith('.webm') || lower.endsWith('.mov') || lower.includes('/video/');
  };

  const handleMultipleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    try {
      setUploading(true);
      setError(null);
      const newImages = await uploadProductMediaFiles(files, images, {
        bucket,
        folder,
        maxImages,
        onStatus: (msg) => setUploadStatus(msg),
        onError: (msg) => setError(msg),
      });
      onChange(newImages);
    } catch (err: any) {
      console.error('[Multi-upload Error]:', err);
      setError(err?.message || 'Error uploading files');
    } finally {
      setUploading(false);
      setUploadStatus(null);
    }
  };

  const removeImage = (index: number) => {
    const next = images.filter((_, i) => i !== index);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-bold text-text uppercase tracking-wider">
          Product Media — Images, GIFs & Videos ({images.length}/{maxImages})
        </label>
        {images.length < maxImages && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="text-xs font-bold text-primary hover:text-emerald-700 flex items-center gap-1 cursor-pointer"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Add Media (Video / GIF / Image)</span>
          </button>
        )}
      </div>

      {uploadStatus && (
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-primary/10 border border-primary/20 text-primary text-xs font-semibold animate-pulse">
          <Loader2 className="w-4 h-4 animate-spin shrink-0 text-primary" />
          <span>{uploadStatus}</span>
        </div>
      )}

      {error && (
        <p className="text-xs text-danger font-semibold">{error}</p>
      )}

      <div className="flex items-center gap-2 text-3xs text-muted bg-[#F0F7F2] p-2.5 rounded-xl border border-[#CFE0D5]">
        <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
        <span>
          <strong>Universal 1:1 Square Studio Canvas (1000×1000px):</strong> Har photo automatically 1:1 square master canvas me neutral studio white background ke sath fit ho jati hai. Model ka sir (head) ya joote (shoes) kabhi cut nahi honge, aur storefront par sabhi products aur angles ek samaan square ratio me dikhenge.
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {images.map((img, idx) => {
          const mediaUrl = getMediaUrl(img.path);
          const videoItem = isVideo(img.path) || img.media_type === 'video';

          return (
            <div
              key={idx}
              className="relative group rounded-xl overflow-hidden border border-border aspect-square bg-slate-900"
            >
              {videoItem ? (
                <video
                  src={mediaUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={mediaUrl}
                  alt={`Product media ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
              )}

              {/* Badges */}
              <div className="absolute top-1 left-1 flex flex-wrap items-center gap-1 max-w-[85%]">
                <span className="px-1.5 py-0.5 rounded bg-black/70 text-white text-3xs font-mono font-bold">
                  #{idx + 1}
                </span>
                {idx === 0 ? (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[11px] font-extrabold uppercase tracking-wider shadow-sm">
                    Master Frame
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-extrabold uppercase tracking-wider shadow-sm">
                    Auto-Fitted
                  </span>
                )}
                {videoItem && (
                  <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-3xs font-bold uppercase flex items-center gap-0.5">
                    <Video className="w-2.5 h-2.5" />
                    <span>Video</span>
                  </span>
                )}
                {img.path.toLowerCase().endsWith('.gif') && (
                  <span className="px-1.5 py-0.5 rounded bg-purple-600 text-white text-3xs font-bold uppercase">
                    GIF
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => removeImage(idx)}
                className="absolute top-1 right-1 w-6 h-6 rounded-full bg-danger text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-sm cursor-pointer"
                title="Remove media"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}

        {images.length < maxImages && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="border-2 border-dashed border-border hover:border-primary rounded-xl aspect-square flex flex-col items-center justify-center gap-1 text-muted hover:text-primary hover:bg-surface-alt transition-colors p-2 text-center cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <UploadCloud className="w-6 h-6 text-primary" />
                <span className="text-3xs font-bold uppercase">Upload Media</span>
                <span className="text-[11px] text-muted">Image, GIF, Video</span>
              </>
            )}
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/mp4,video/webm,video/quicktime"
        onChange={(e) => handleMultipleUpload(e.target.files)}
        className="hidden"
      />
    </div>
  );
}
