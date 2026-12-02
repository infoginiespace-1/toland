'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Camera, RefreshCw, CheckCircle2, Loader2, RotateCcw, SwitchCamera } from 'lucide-react';

interface LiveSelfieCaptureProps {
  kind: 'check_in' | 'check_out' | 'field_visit' | 'kiosk';
  defaultFacing?: 'user' | 'environment';
  allowCameraSwitch?: boolean;
  gpsCoords?: { lat: number; lng: number } | null;
  watermarkLabel?: string;
  onCaptured: (storagePath: string, previewDataUrl: string) => void;
  onReset?: () => void;
}

export function LiveSelfieCapture({
  kind,
  defaultFacing = 'user',
  allowCameraSwitch = false,
  gpsCoords,
  watermarkLabel = 'TOLAND Verified',
  onCaptured,
  onReset,
}: LiveSelfieCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>(defaultFacing);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'user' | 'environment') => {
      stopStream();
      setCameraError(null);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Live camera preview unavailable; use camera capture button below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
      } catch (err: any) {
        setCameraError(
          err?.name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access or use mobile Camera button below.'
            : 'Camera not detected. Use Camera Snap button below.'
        );
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!previewUrl) {
      startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [facingMode, previewUrl, startCamera, stopStream]);

  const stampAndUploadCanvas = async (
    drawSource: CanvasImageSource,
    srcWidth: number,
    srcHeight: number,
    mirrorHorizontal: boolean
  ) => {
    const maxW = 640;
    const scale = Math.min(1, maxW / Math.max(1, srcWidth));
    const targetW = Math.round(srcWidth * scale);
    const targetH = Math.round(srcHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unsupported');

    ctx.save();
    if (mirrorHorizontal) {
      ctx.translate(targetW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(drawSource, 0, 0, targetW, targetH);
    ctx.restore();

    // Tamper-evident IST Time + GPS Watermark Bar
    const barHeight = 36;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(0, targetH - barHeight, targetW, barHeight);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px monospace';
    const istTime = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const gpsText = gpsCoords
      ? `GPS: ${gpsCoords.lat.toFixed(5)}, ${gpsCoords.lng.toFixed(5)}`
      : 'GPS: Pending/Device';
    ctx.fillText(`${watermarkLabel} · ${istTime} IST`, 10, targetH - 20);
    ctx.font = '10px monospace';
    ctx.fillStyle = '#86EFAC';
    ctx.fillText(gpsText, 10, targetH - 6);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    const blob: Blob = await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Compression failed'))), 'image/jpeg', 0.78)
    );

    const formData = new FormData();
    formData.append('file', blob, `${kind}-${Date.now()}.jpg`);
    formData.append('kind', kind);

    const res = await fetch('/api/admin/erp/employees/selfie', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Selfie upload failed');

    setPreviewUrl(dataUrl);
    stopStream();
    onCaptured(data.path, dataUrl);
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    try {
      setUploading(true);
      setCameraError(null);
      await stampAndUploadCanvas(
        video,
        video.videoWidth,
        video.videoHeight,
        facingMode === 'user'
      );
    } catch (err: any) {
      setCameraError(err?.message || 'Failed to capture selfie');
    } finally {
      setUploading(false);
    }
  };

  const handleFallbackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      setCameraError(null);
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Invalid photo'));
        img.src = objUrl;
      });
      await stampAndUploadCanvas(img, img.width, img.height, false);
      URL.revokeObjectURL(objUrl);
    } catch (err: any) {
      setCameraError(err?.message || 'Failed to process photo');
    } finally {
      setUploading(false);
    }
  };

  const handleRetake = () => {
    setPreviewUrl(null);
    onReset?.();
    startCamera(facingMode);
  };

  return (
    <div className="space-y-2">
      <div className="relative rounded-xl overflow-hidden bg-slate-900 border border-[#CFE0D5] aspect-[4/3] max-h-60 w-full flex items-center justify-center">
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt="Captured Live Selfie" className="w-full h-full object-cover" />
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
          />
        )}

        {!previewUrl && !cameraActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-white bg-slate-900/80">
            <Camera className="w-8 h-8 text-emerald-400 mb-2" />
            <p className="text-[11px] text-slate-200 max-w-xs">
              {cameraError || 'Starting live camera...'}
            </p>
          </div>
        )}

        {previewUrl && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold shadow">
            <CheckCircle2 className="w-3 h-3" />
            Live Photo Verified
          </span>
        )}

        {allowCameraSwitch && !previewUrl && cameraActive && (
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
            className="absolute top-2 right-2 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
            title="Switch Front / Rear Camera"
          >
            <SwitchCamera className="w-4 h-4" />
          </button>
        )}
      </div>

      <input
        ref={fallbackInputRef}
        type="file"
        accept="image/*"
        capture={facingMode === 'user' ? 'user' : 'environment'}
        onChange={handleFallbackFile}
        className="hidden"
      />

      <div className="flex flex-wrap items-center gap-2">
        {previewUrl ? (
          <button
            type="button"
            onClick={handleRetake}
            className="w-full py-2 px-3 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5 hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retake Live Photo</span>
          </button>
        ) : (
          <>
            {cameraActive ? (
              <button
                type="button"
                disabled={uploading}
                onClick={handleCaptureFrame}
                className="flex-1 py-2 px-3 rounded-lg bg-[#14532D] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#14532D]/90 disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <span>{uploading ? 'Compressing & Uploading...' : 'Capture Live Photo'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={() => fallbackInputRef.current?.click()}
                className="flex-1 py-2 px-3 rounded-lg bg-[#14532D] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#14532D]/90 disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <span>{uploading ? 'Uploading...' : 'Open Camera & Snap'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => startCamera(facingMode)}
              className="py-2 px-2.5 rounded-lg border border-[#CFE0D5] bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
              title="Retry Live Camera"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
