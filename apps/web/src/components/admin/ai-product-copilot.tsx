'use client';

import React, { useState, useRef } from 'react';
import {
  Sparkles,
  UploadCloud,
  Mic,
  MicOff,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  FileText,
  Wand2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  normalizeImageToMaster,
  uploadProductMediaFiles,
  type UploadedProductMediaItem,
} from '@/components/admin/image-upload-picker';
import type { ParsedProductAutofill, ProductCategoryOption } from '@/lib/ai-product-parser';

interface AiProductCopilotProps {
  categories: ProductCategoryOption[];
  existingImages: UploadedProductMediaItem[];
  onApplyAutofill: (
    data: ParsedProductAutofill,
    uploadedImages?: UploadedProductMediaItem[]
  ) => void;
}

const SAMPLE_PROMPTS = [
  'Ye Toland Baggy Denim hai, Light Blue aur Charcoal Black 2 color hain, size 28, 30, 32, 34 har ek me 25 pcs stock, rate 1199 MRP 2499',
  'Toland Slim Fit Dark Indigo Stretch Jeans, sizes 28, 30, 32, 34, 36 stock 30 pcs each, price 999 MRP 1999',
  'Heavyweight 6-Pocket Denim Cargo Olive Green & Grey, size 30 32 34, stock 15 pcs per size, selling price 1299 MRP 2599',
];

export function AiProductCopilot({
  categories,
  existingImages,
  onApplyAutofill,
}: AiProductCopilotProps) {
  const [expanded, setExpanded] = useState(true);
  const [selectedFiles, setSelectedFiles] = useState<Array<{ file: File; previewUrl: string | null }>>([]);
  const [prompt, setPrompt] = useState('');
  const [attachToGallery, setAttachToGallery] = useState(true);
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'hi-IN' | 'en-IN'>('hi-IN');

  const [processing, setProcessing] = useState(false);
  const [stepLabel, setStepLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resultBanner, setResultBanner] = useState<{
    summary: string;
    isSimulated: boolean;
    source: string;
    variantsCount: number;
    imagesCount: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);

  const handleFilesAdded = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const next: Array<{ file: File; previewUrl: string | null }> = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const isImg = f.type.startsWith('image/');
      const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
      if (!isImg && !isPdf) continue;
      next.push({
        file: f,
        previewUrl: isImg ? URL.createObjectURL(f) : null,
      });
    }
    setSelectedFiles((prev) => [...prev, ...next].slice(0, 6));
  };

  const removeFile = (idx: number) => {
    setSelectedFiles((prev) => {
      const target = prev[idx];
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const toggleVoiceInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRec) {
      setError('Voice typing browser me supported nahi hai (Chrome/Edge mobile ya desktop use karein).');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    setError(null);
    const rec = new SpeechRec();
    rec.lang = voiceLang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (event: any) => {
      const spoken = event?.results?.[0]?.[0]?.transcript || '';
      if (spoken) {
        setPrompt((prev) => (prev ? `${prev.trim()} ${spoken}` : spoken));
      }
    };

    recognitionRef.current = rec;
    rec.start();
  };

  const handleGenerateAndFill = async () => {
    if (selectedFiles.length === 0 && !prompt.trim()) {
      setError('Kam se kam product photos/PDF upload karein ya apni bhasha me detail likhein.');
      return;
    }

    setProcessing(true);
    setError(null);
    setResultBanner(null);

    try {
      setStepLabel('Preparing photos & prompt for Gemini AI...');
      const fd = new FormData();
      fd.append('prompt', prompt.trim());
      fd.append('categories', JSON.stringify(categories));

      // Compress image files to compact payload for fast Vercel AI parsing
      for (const item of selectedFiles) {
        if (item.file.type.startsWith('image/')) {
          const compactImg = await normalizeImageToMaster(item.file, 900, 900, 'contain', 0.78);
          fd.append('files', compactImg);
        } else {
          fd.append('files', item.file);
        }
      }

      setStepLabel('Analyzing photos & generating product catalog, SEO & variants via Gemini AI...');
      const res = await fetch('/api/admin/products/ai-autofill', {
        method: 'POST',
        body: fd,
      });

      const resData = await res.json();
      if (!res.ok || !resData.success) {
        throw new Error(resData.error || 'AI extraction failed');
      }

      const aiData: ParsedProductAutofill = resData.data;

      // Upload image files (not PDFs) to Supabase Storage if checkbox enabled
      const imageFilesOnly = selectedFiles
        .map((s) => s.file)
        .filter((f) => f.type.startsWith('image/'));

      let finalImages: UploadedProductMediaItem[] | undefined;
      if (attachToGallery && imageFilesOnly.length > 0) {
        setStepLabel(
          `Uploading ${imageFilesOnly.length} photo(s) to 1000×1000 Studio Gallery...`
        );
        finalImages = await uploadProductMediaFiles(imageFilesOnly, existingImages, {
          bucket: 'product-images',
          folder: 'products',
          maxImages: 8,
          onStatus: (msg) => setStepLabel(msg),
        });
      }

      onApplyAutofill(aiData, finalImages);

      setResultBanner({
        summary:
          aiData.ai_summary ||
          `Auto-filled"${aiData.name}" with ${aiData.variants.length} variant(s).`,
        isSimulated: Boolean(aiData.is_simulated),
        source: resData.source || 'gemini',
        variantsCount: aiData.variants.length,
        imagesCount: finalImages ? finalImages.length - existingImages.length : 0,
      });
    } catch (err: any) {
      setError(err?.message || 'Could not auto-fill product details.');
    } finally {
      setProcessing(false);
      setStepLabel('');
    }
  };

  return (
    <div className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-[#F0F7F2] p-4 sm:p-5 shadow-sm space-y-4">
      {/* Header */}
      <div className="flex items-start sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#14532D] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-slate-900">
                AI Product Copilot (Photos + Hinglish Prompt / PDF)
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-[11px] font-extrabold text-emerald-800 uppercase">
                Gemini Vision Active
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              2-4 photos ya catalog PDF daalein aur apni bhasha me rate, color, size, stock likhein — poora form khud bhar jayega!
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-800 shrink-0 cursor-pointer"
          title={expanded ? 'Collapse Copilot' : 'Expand Copilot'}
        >
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {expanded && (
        <div className="space-y-4 pt-2 border-t border-emerald-200/70">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {resultBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-100/70 border border-emerald-300 text-xs text-emerald-950 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold flex items-center gap-1.5 text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  Form Auto-Filled Successfully!
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-emerald-300 text-[11px] font-mono font-bold text-emerald-800">
                  {resultBanner.isSimulated ? 'Smart Parser' : `Gemini AI (${resultBanner.source})`}
                </span>
              </div>
              <p className="text-[11px] text-emerald-900">
                {resultBanner.summary} • <strong>{resultBanner.variantsCount}</strong> variant(s) generated
                {resultBanner.imagesCount > 0
                  ? ` • ${resultBanner.imagesCount} photo(s) uploaded to Studio Gallery`
                  : ''}
                . Neeche details check karke <strong>Publish Product</strong> dabaye!
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left: Multi-Image / PDF Dropzone */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  1. Upload Product Photos or PDF ({selectedFiles.length}/6)
                </label>
                {selectedFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedFiles([])}
                    className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFilesAdded(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-emerald-300 hover:border-[#14532D] bg-white/80 rounded-xl p-4 text-center cursor-pointer transition space-y-1.5"
              >
                <UploadCloud className="w-7 h-7 text-[#14532D] mx-auto" />
                <div className="text-xs font-bold text-slate-800">
                  Click or Drop 2–6 Product Photos or Catalog PDF
                </div>
                <div className="text-[11px] text-slate-500">
                  Supports JPG, PNG, WEBP, or PDF (Front, Back, Wash close-up, Rate slip)
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,application/pdf"
                  onChange={(e) => handleFilesAdded(e.target.files)}
                  className="hidden"
                />
              </div>

              {selectedFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedFiles.map((item, idx) => (
                    <div
                      key={idx}
                      className="relative w-16 h-16 rounded-lg border border-emerald-200 bg-white overflow-hidden flex items-center justify-center shadow-subtle"
                    >
                      {item.previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="p-1 text-center">
                          <FileText className="w-5 h-5 text-rose-600 mx-auto" />
                          <span className="text-[8px] font-mono block truncate max-w-[54px]">
                            PDF
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeFile(idx);
                        }}
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center text-[11px] cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={attachToGallery}
                  onChange={(e) => setAttachToGallery(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#14532D] cursor-pointer"
                />
                <span>
                  Attach uploaded photos directly to Product Gallery (1000×1000 Studio Fit)
                </span>
              </label>
            </div>

            {/* Right: Hinglish / Hindi / English Natural Prompt + Voice Mic */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  2. Apni Bhasha Me Details Likhein / Bolein
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={voiceLang}
                    onChange={(e) => setVoiceLang(e.target.value as 'hi-IN' | 'en-IN')}
                    className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-700"
                  >
                    <option value="hi-IN">Hindi / Hinglish</option>
                    <option value="en-IN">English (India)</option>
                  </select>
                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      listening
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'bg-white border border-emerald-300 text-[#14532D] hover:bg-emerald-50'
                    }`}
                    title="Bol kar product details type karein"
                  >
                    {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    <span>{listening ? 'Listening...' : 'Voice Input'}</span>
                  </button>
                </div>
              </div>

              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={`Example:"Ye Toland Baggy Denim hai, Light Blue aur Black 2 color hain, size 28, 30, 32, 34 aur sab me 25-25 piece stock hai. Selling price 1199 aur MRP 2499 rakhna."`}
                className="w-full px-3 py-2.5 rounded-xl border border-emerald-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#14532D]"
              />

              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_PROMPTS.map((sample, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setPrompt(sample)}
                    className="px-2 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 text-[11px] font-semibold text-slate-600 cursor-pointer"
                  >
                    Sample {i + 1}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <span className="text-[11px] text-slate-500">
              {processing && stepLabel ? stepLabel : 'AI extracts Name, Price, Category, SEO & full Color × Size Variant Matrix.'}
            </span>
            <button
              type="button"
              onClick={handleGenerateAndFill}
              disabled={processing}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#14532D]/90 text-white text-xs font-extrabold uppercase tracking-wider shadow-sm transition disabled:opacity-50 cursor-pointer"
            >
              {processing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              <span>{processing ? 'Extracting & Auto-Filling...' : 'Extract & Auto-Fill Product'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
