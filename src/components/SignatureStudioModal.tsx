import React, { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import {
  BookmarkPlus,
  Check,
  Eraser,
  Palette,
  PenTool,
  Scissors,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';

interface SavedSigPreset {
  id: string;
  label: string;
  dataUrl: string;
  createdAt: string;
}

interface SignatureStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (file: File, previewUrl: string) => void;
  storageScopeKey: string;
  initialSignatureUrl?: string | null;
  title?: string;
}

const INK_OPTIONS = [
  { id: 'navy', label: 'น้ำเงินราชการ', hex: '#0F2B6D' },
  { id: 'black', label: 'ดำเข้ม', hex: '#111827' },
  { id: 'green', label: 'เขียว', hex: '#15803D' },
] as const;

const CAPTION_PRESETS = ['', 'ทราบ', 'อนุมัติตามเสนอ', 'เห็นชอบ', 'ดำเนินการตามระเบียบ'];

function canvasHasInk(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 10) return true;
  }
  return false;
}

/**
 * ตัดพื้นหลังสีขาว/เทาของกระดาษออก ให้เหลือเฉพาะเส้นลายเซ็นพื้นโปร่งใส พร้อม Auto-Trim
 */
function processUploadedImage(
  img: HTMLImageElement,
  threshold: number,
  softness: number,
  inkMode: 'original' | 'navy' | 'black'
): HTMLCanvasElement {
  const maxW = 760;
  const scale = img.width > maxW ? maxW / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const targetRgb =
    inkMode === 'navy'
      ? { r: 15, g: 43, b: 109 }
      : inkMode === 'black'
        ? { r: 17, g: 24, b: 39 }
        : null;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const origA = d[i + 3];
    if (origA < 10) {
      d[i + 3] = 0;
      continue;
    }

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);

    // Paper pixels are bright and low saturation
    if (sat < 42 && lum >= threshold) {
      d[i + 3] = 0;
      continue;
    }

    let nextA = origA;
    if (sat < 48 && lum > threshold - softness) {
      const ratio = (threshold - lum) / Math.max(1, softness);
      nextA = Math.max(0, Math.min(255, Math.round(origA * ratio)));
    }
    if (nextA < 24) {
      d[i + 3] = 0;
      continue;
    }

    d[i + 3] = nextA;
    if (targetRgb) {
      d[i] = targetRgb.r;
      d[i + 1] = targetRgb.g;
      d[i + 2] = targetRgb.b;
    }

    const pxIdx = i / 4;
    const x = pxIdx % w;
    const y = Math.floor(pxIdx / w);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  ctx.putImageData(imgData, 0, 0);

  if (maxX <= minX || maxY <= minY) {
    return work;
  }

  const pad = 14;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  out.getContext('2d')!.drawImage(work, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return out;
}

/**
 * ตัดขอบว่างรอบลายเซ็นที่วาดบน Pad แล้วเติมคำสั่งใต้ลายเซ็น (ถ้ามี)
 */
function composeFinalSignatureCanvas(
  baseCanvas: HTMLCanvasElement,
  captionText: string,
  captionColorHex: string
): HTMLCanvasElement {
  const w = baseCanvas.width;
  const h = baseCanvas.height;
  const ctx = baseCanvas.getContext('2d')!;
  const data = ctx.getImageData(0, 0, w, h).data;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 10) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  const trimmed = document.createElement('canvas');
  if (maxX > minX && maxY > minY) {
    const pad = 12;
    const cx = Math.max(0, minX - pad);
    const cy = Math.max(0, minY - pad);
    const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
    const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);
    trimmed.width = cw;
    trimmed.height = ch;
    trimmed.getContext('2d')!.drawImage(baseCanvas, cx, cy, cw, ch, 0, 0, cw, ch);
  } else {
    trimmed.width = w;
    trimmed.height = h;
    trimmed.getContext('2d')!.drawImage(baseCanvas, 0, 0);
  }

  const cleanCaption = captionText.trim();
  if (!cleanCaption) return trimmed;

  const extraH = 54;
  const finalW = Math.max(trimmed.width, Math.min(520, cleanCaption.length * 22 + 40));
  const out = document.createElement('canvas');
  out.width = finalW;
  out.height = trimmed.height + extraH;
  const outCtx = out.getContext('2d')!;
  outCtx.drawImage(trimmed, Math.round((finalW - trimmed.width) / 2), 0);

  outCtx.fillStyle = captionColorHex;
  outCtx.font = 'bold 28px "THSarabunIT๙", "TH Sarabun New", "Sarabun", sans-serif';
  outCtx.textAlign = 'center';
  outCtx.textBaseline = 'middle';
  outCtx.fillText(cleanCaption, finalW / 2, trimmed.height + 28);
  return out;
}

export default function SignatureStudioModal({
  isOpen,
  onClose,
  onConfirm,
  storageScopeKey,
  initialSignatureUrl,
  title = 'สตูดิโอลายเซ็นดิจิทัล (วาด / ตัดพื้นขาว)',
}: SignatureStudioModalProps) {
  const storageKey = `school_admin_sig_presets_${storageScopeKey || 'default'}`;
  const [mode, setMode] = useState<'draw' | 'upload'>('draw');
  const [inkColor, setInkColor] = useState<string>('#0F2B6D');
  const [lineWidth, setLineWidth] = useState<number>(4);
  const [caption, setCaption] = useState<string>('');

  // Upload & Clean controls
  const [uploadedImg, setUploadedImg] = useState<HTMLImageElement | null>(null);
  const [threshold, setThreshold] = useState<number>(195);
  const [softness, setSoftness] = useState<number>(35);
  const [uploadInkMode, setUploadInkMode] = useState<'original' | 'navy' | 'black'>('navy');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const loadSavedPresets = (key: string): SavedSigPreset[] => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  };

  // Preview & Presets
  const [finalPreviewUrl, setFinalPreviewUrl] = useState<string>('');
  const [presets, setPresets] = useState<SavedSigPreset[]>(() => loadSavedPresets(storageKey));
  const [loadedScopeKey, setLoadedScopeKey] = useState<string>(storageKey);

  if (storageKey !== loadedScopeKey) {
    setLoadedScopeKey(storageKey);
    setPresets(loadSavedPresets(storageKey));
  }

  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const strokesRef = useRef<ImageData[]>([]);

  const refreshDrawPreview = () => {
    const c = drawCanvasRef.current;
    if (!c) return;
    if (!canvasHasInk(c) && !caption.trim()) {
      setFinalPreviewUrl('');
      return;
    }
    const composed = composeFinalSignatureCanvas(c, caption, inkColor);
    setFinalPreviewUrl(composed.toDataURL('image/png'));
  };

  useEffect(() => {
    if (!isOpen) return;
    const rafId = requestAnimationFrame(() => {
      if (mode === 'draw') {
        const c = drawCanvasRef.current;
        if (!c) return;
        if (!canvasHasInk(c) && !caption.trim()) {
          setFinalPreviewUrl('');
          return;
        }
        const composed = composeFinalSignatureCanvas(c, caption, inkColor);
        setFinalPreviewUrl(composed.toDataURL('image/png'));
      } else if (uploadedImg && uploadCanvasRef.current) {
        const cleaned = processUploadedImage(uploadedImg, threshold, softness, uploadInkMode);
        const uc = uploadCanvasRef.current;
        uc.width = cleaned.width;
        uc.height = cleaned.height;
        uc.getContext('2d')!.drawImage(cleaned, 0, 0);

        const captionColor =
          uploadInkMode === 'black' ? '#111827' : '#0F2B6D';
        const composed = composeFinalSignatureCanvas(cleaned, caption, captionColor);
        setFinalPreviewUrl(composed.toDataURL('image/png'));
      } else {
        setFinalPreviewUrl('');
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, mode, uploadedImg, threshold, softness, uploadInkMode, caption, inkColor]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = drawCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleDrawStart = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    strokesRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (strokesRef.current.length > 25) strokesRef.current.shift();

    const pt = getCanvasPoint(e);
    isDrawingRef.current = true;
    canvas.setPointerCapture(e.pointerId);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handleDrawMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !drawCanvasRef.current) return;
    const ctx = drawCanvasRef.current.getContext('2d')!;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleDrawEnd = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    refreshDrawPreview();
  };

  const handleUndo = () => {
    const canvas = drawCanvasRef.current;
    if (!canvas || strokesRef.current.length === 0) return;
    const prev = strokesRef.current.pop()!;
    canvas.getContext('2d')!.putImageData(prev, 0, 0);
    refreshDrawPreview();
  };

  const handleClear = () => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    strokesRef.current = [];
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
    refreshDrawPreview();
  };

  const loadImageFromUrl = (url: string) => {
    setUploadError(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setUploadedImg(img);
    img.onerror = () => {
      setUploadError('ไม่สามารถดึงรูปเดิมมาแต่งซ้ำได้ (ติดสิทธิ์ข้ามโดเมน) กรุณาอัปโหลดไฟล์ภาพจากเครื่องแทนครับ');
    };
    img.src = url;
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => setUploadedImg(img);
      img.onerror = () => setUploadError('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาใช้ JPG หรือ PNG');
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const buildOutputCanvas = (): HTMLCanvasElement | null => {
    if (mode === 'draw' && drawCanvasRef.current) {
      const hasInk = canvasHasInk(drawCanvasRef.current);
      if (!hasInk && !caption.trim()) return null;
      return composeFinalSignatureCanvas(drawCanvasRef.current, caption, inkColor);
    }
    if (mode === 'upload' && uploadedImg) {
      const cleaned = processUploadedImage(uploadedImg, threshold, softness, uploadInkMode);
      const captionColor = uploadInkMode === 'black' ? '#111827' : '#0F2B6D';
      return composeFinalSignatureCanvas(cleaned, caption, captionColor);
    }
    return null;
  };

  const dataUrlToFile = async (dataUrl: string, name: string) => {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], name, { type: 'image/png' });
  };

  const handleSavePreset = () => {
    const canvas = buildOutputCanvas();
    if (!canvas) {
      alert('กรุณาวาดลายเซ็น หรืออัปโหลดภาพลายเซ็นก่อนบันทึกเข้าคลังค่ะ');
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    const newPreset: SavedSigPreset = {
      id: `${Date.now()}`,
      label: caption.trim() || `ลายเซ็น #${presets.length + 1}`,
      dataUrl,
      createdAt: new Date().toISOString(),
    };
    const next = [newPreset, ...presets].slice(0, 10);
    setPresets(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  const handleDeletePreset = (id: string) => {
    const next = presets.filter((p) => p.id !== id);
    setPresets(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleConfirmCurrent = async () => {
    const canvas = buildOutputCanvas();
    if (!canvas) {
      alert('กรุณาวาดลายเซ็น หรืออัปโหลดภาพลายเซ็นก่อนกดใช้งานค่ะ');
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    const file = await dataUrlToFile(dataUrl, `signature_${Date.now()}.png`);
    onConfirm(file, dataUrl);
    onClose();
  };

  const handleUsePreset = async (preset: SavedSigPreset) => {
    const file = await dataUrlToFile(preset.dataUrl, `signature_preset_${preset.id}.png`);
    onConfirm(file, preset.dataUrl);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle="วาดสดบนจอ หรืออัปโหลดภาพถ่ายลายเซ็นบนกระดาษขาวเพื่อตัดพื้นหลังโปร่งใสอัตโนมัติ"
      icon={<PenTool size={22} />}
      size="2xl"
    >
      <div className="space-y-5">
        {/* Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex bg-slate-100 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => setMode('draw')}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all ${
                mode === 'draw' ? 'bg-white text-brand-primary shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <PenTool size={14} /> วาดลายเซ็นบนจอ
            </button>
            <button
              type="button"
              onClick={() => setMode('upload')}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all ${
                mode === 'upload' ? 'bg-white text-brand-primary shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Scissors size={14} /> อัปโหลดรูป & ตัดพื้นขาว
            </button>
          </div>

          {presets.length > 0 && (
            <span className="text-[11px] font-bold text-slate-400">
              มีลายเซ็นในคลัง {presets.length}/10 แบบ
            </span>
          )}
        </div>

        {/* DRAW MODE (keep mounted via CSS so ink is preserved across tab switches) */}
        <div className={mode === 'draw' ? 'space-y-3' : 'hidden'}>
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-100">
            <div className="flex items-center gap-2">
              <Palette size={15} className="text-slate-500" />
              <span className="text-[11px] font-black text-slate-500">สีปากกา:</span>
              {INK_OPTIONS.map((ink) => (
                <button
                  key={ink.id}
                  type="button"
                  onClick={() => setInkColor(ink.hex)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all flex items-center gap-1.5 ${
                    inkColor === ink.hex
                      ? 'border-slate-800 bg-white shadow-xs'
                      : 'border-slate-200 bg-white/60 text-slate-600'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: ink.hex }} />
                  {ink.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-[11px] font-bold text-slate-600">
                ขนาดเส้น: {lineWidth}px
                <input
                  type="range"
                  min={2}
                  max={9}
                  value={lineWidth}
                  onChange={(e) => setLineWidth(parseInt(e.target.value, 10))}
                  className="w-20 accent-brand-primary"
                />
              </label>
              <button
                type="button"
                onClick={handleUndo}
                className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 flex items-center gap-1"
              >
                <Undo2 size={13} /> ย้อนกลับ
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="px-2.5 py-1.5 rounded-xl bg-red-50 border border-red-100 text-xs font-bold text-red-600 hover:bg-red-100 flex items-center gap-1"
              >
                <Eraser size={13} /> ล้าง
              </button>
            </div>
          </div>

          <div className="relative rounded-3xl border-2 border-dashed border-slate-300 bg-white overflow-hidden">
            <canvas
              ref={drawCanvasRef}
              width={680}
              height={220}
              onPointerDown={handleDrawStart}
              onPointerMove={handleDrawMove}
              onPointerUp={handleDrawEnd}
              onPointerCancel={handleDrawEnd}
              className="w-full h-[200px] cursor-crosshair touch-none block"
            />
            <span className="pointer-events-none absolute bottom-2 right-3 text-[10px] font-bold text-slate-300">
              เซ็นชื่อในกรอบนี้ด้วยเมาส์หรือนิ้วมือ
            </span>
          </div>
        </div>

        {/* UPLOAD + WHITE BACKGROUND REMOVAL MODE */}
        {mode === 'upload' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex-1 min-w-[220px] p-4 border-2 border-dashed border-brand-primary/40 bg-brand-primary/5 rounded-2xl flex items-center justify-center gap-2 cursor-pointer hover:bg-brand-primary/10 transition-all">
                <input type="file" accept="image/*" className="hidden" onChange={handleUploadFile} />
                <Upload size={18} className="text-brand-primary" />
                <span className="text-xs font-black text-brand-primary">เลือกภาพถ่ายลายเซ็นจากเครื่อง (JPG / PNG)</span>
              </label>

              {initialSignatureUrl && (
                <button
                  type="button"
                  onClick={() => loadImageFromUrl(initialSignatureUrl)}
                  className="px-4 py-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                >
                  ดึงรูปลายเซ็นเดิมมาตัดพื้นขาว
                </button>
              )}
            </div>

            {uploadError && (
              <p className="text-xs font-bold text-red-600 bg-red-50 border border-red-100 p-3 rounded-xl">
                {uploadError}
              </p>
            )}

            {uploadedImg && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-slate-700">
                      <span>ระดับตัดพื้นขาว/เงากระดาษ</span>
                      <span>{threshold}</span>
                    </div>
                    <input
                      type="range"
                      min={120}
                      max={248}
                      value={threshold}
                      onChange={(e) => setThreshold(parseInt(e.target.value, 10))}
                      className="w-full accent-brand-primary"
                    />
                    <p className="text-[10px] text-slate-400 font-medium">
                      เลื่อนลดลงหากยังเห็นเงากระดาษ / เลื่อนขึ้นหากเส้นลายเซ็นบางเกินไป
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-slate-700">
                      <span>ความนุ่มขอบเส้น</span>
                      <span>{softness}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={80}
                      value={softness}
                      onChange={(e) => setSoftness(parseInt(e.target.value, 10))}
                      className="w-full accent-brand-primary"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-700 block">ปรับสีหมึกหลังตัดพื้น:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'navy', label: 'น้ำเงินราชการ' },
                        { id: 'black', label: 'ดำคมชัด' },
                        { id: 'original', label: 'สีเดิมจากภาพ' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setUploadInkMode(opt.id as 'original' | 'navy' | 'black')}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border ${
                            uploadInkMode === opt.id
                              ? 'bg-slate-800 text-white border-slate-800'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[10px] font-black text-slate-500 uppercase">ผลลัพธ์หลังตัดพื้นโปร่งใส:</span>
                  <div
                    className="h-36 rounded-2xl border border-slate-200 flex items-center justify-center p-2 overflow-hidden"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                      backgroundSize: '16px 16px',
                      backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
                      backgroundColor: '#f8fafc',
                    }}
                  >
                    <canvas ref={uploadCanvasRef} className="max-h-full max-w-full object-contain" />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Caption Under Signature (Optional) */}
        <div className="bg-blue-50/50 border border-blue-100 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
              <Sparkles size={14} className="text-brand-primary" /> เพิ่มคำสั่งใต้ลายเซ็น (ไม่บังคับ)
            </label>
            <button
              type="button"
              onClick={handleSavePreset}
              className="px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-[11px] font-bold text-blue-700 hover:bg-blue-600 hover:text-white transition-all flex items-center gap-1"
            >
              <BookmarkPlus size={12} /> บันทึกเข้าคลังลายเซ็น
            </button>
          </div>
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="เว้นว่างไว้หากต้องการเฉพาะลายเซ็น หรือพิมพ์เช่น อนุมัติตามเสนอ..."
            className="w-full p-2.5 bg-white border border-blue-200 rounded-xl text-xs font-bold text-slate-700"
          />
          <div className="flex flex-wrap gap-1.5">
            {CAPTION_PRESETS.map((cp) => (
              <button
                key={cp || 'blank'}
                type="button"
                onClick={() => setCaption(cp)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                  caption === cp
                    ? 'bg-brand-primary text-white border-brand-primary'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {cp || 'ไม่มีข้อความ (ลายเซ็นเปล่า)'}
              </button>
            ))}
          </div>
        </div>

        {/* Final Live Preview */}
        {finalPreviewUrl && (
          <div className="flex items-center justify-between gap-4 p-3 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500 shrink-0">ตัวอย่างที่จะบันทึก:</div>
            <div
              className="flex-1 h-20 rounded-xl border border-slate-200 flex items-center justify-center p-1.5"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                backgroundSize: '14px 14px',
                backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0',
                backgroundColor: '#ffffff',
              }}
            >
              <img src={finalPreviewUrl} alt="Final transparent signature" className="max-h-full max-w-full object-contain" />
            </div>
          </div>
        )}

        {/* Saved Presets Shelf */}
        {presets.length > 0 && (
          <div className="space-y-2">
            <span className="text-[11px] font-black text-slate-500 uppercase">คลังลายเซ็นที่บันทึกไว้ (คลิกเพื่อใช้งานทันที):</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {presets.map((p) => (
                <div
                  key={p.id}
                  className="group relative border border-slate-200 rounded-xl p-2 bg-white hover:border-brand-primary transition-all flex flex-col items-center gap-1"
                >
                  <button
                    type="button"
                    onClick={() => handleUsePreset(p)}
                    className="w-full flex flex-col items-center gap-1"
                    title="ใช้ลายเซ็นนี้ทันที"
                  >
                    <img src={p.dataUrl} alt={p.label} className="h-12 object-contain" />
                    <span className="text-[10px] font-bold text-slate-700 truncate w-full text-center">{p.label}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePreset(p.id)}
                    className="absolute top-1 right-1 p-1 rounded bg-white/90 text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                    title="ลบออกจากคลัง"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer Buttons */}
        <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-black hover:bg-slate-200"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={handleConfirmCurrent}
            disabled={mode === 'upload' && !uploadedImg}
            className="px-6 py-2.5 rounded-xl bg-brand-primary text-white text-xs font-black hover:bg-green-700 flex items-center gap-1.5 shadow-md disabled:opacity-40"
          >
            <Check size={15} /> ใช้ลายเซ็นโปร่งใสนี้
          </button>
        </div>
      </div>
    </Modal>
  );
}
