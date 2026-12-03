import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.mjs?url';
import type { DocumentStampPlacements, StampPlacement } from '../lib/pdfService';
import { formatThaiDate, getDefaultStampPlacements, toThaiNumerals } from '../lib/pdfService';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  ExternalLink,
  Loader2,
  Move,
  RotateCcw,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export type StampSlotKey = 'receipt' | 'proposal' | 'director';

interface PdfStampPlacerProps {
  file?: File | null;
  fileUrl?: string | null;
  value: DocumentStampPlacements;
  onChange: (next: DocumentStampPlacements) => void;
  editableKeys: StampSlotKey[];
  visibleKeys?: StampSlotKey[];
  receiptPreview?: { docNumber: string; date: string; time: string; urgency?: string };
  proposalPreview?: { summary: string; proposal: string; signer: string; date: string; signatureUrl?: string };
  directorPreview?: { order: string; signer: string; position?: string; date: string; signatureUrl?: string };
}

const SLOT_META: Record<StampSlotKey, { label: string; badgeClass: string; boxClass: string }> = {
  receipt: {
    label: 'เลขรับ/ชั้นความเร็ว',
    badgeClass: 'bg-blue-600 text-white border-blue-600',
    boxClass: 'border-blue-600 bg-blue-50/85 text-blue-900',
  },
  proposal: {
    label: 'เกษียณเสนอ',
    badgeClass: 'bg-indigo-600 text-white border-indigo-600',
    boxClass: 'border-indigo-600 bg-indigo-50/85 text-indigo-950',
  },
  director: {
    label: 'คำสั่ง ผอ./ลายเซ็น',
    badgeClass: 'bg-emerald-600 text-white border-emerald-600',
    boxClass: 'border-emerald-600 bg-emerald-50/90 text-emerald-950',
  },
};

interface PdfPageViewportLike {
  width: number;
  height: number;
}

interface PdfRenderTaskLike {
  promise: Promise<void>;
  cancel?: () => void;
}

interface PdfPageProxyLike {
  getViewport: (opts: { scale: number }) => PdfPageViewportLike;
  render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: PdfPageViewportLike }) => PdfRenderTaskLike;
}

interface PdfDocumentProxyLike {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageProxyLike>;
  destroy?: () => void;
}

export default function PdfStampPlacer({
  file,
  fileUrl,
  value,
  onChange,
  editableKeys,
  visibleKeys,
  receiptPreview,
  proposalPreview,
  directorPreview,
}: PdfStampPlacerProps) {
  const keysToShow = visibleKeys || editableKeys;
  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxyLike | null>(null);
  const [numPages, setNumPages] = useState(1);
  const [currentPage, setCurrentPage] = useState<number>(
    value[editableKeys[0]]?.pageNumber || 1
  );
  const [activeSlot, setActiveSlot] = useState<StampSlotKey>(editableKeys[0] || 'director');
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<{ w: number; h: number }>({ w: 595, h: 842 });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const justDraggedAtRef = useRef<number>(0);
  const dragStateRef = useRef<{
    slot: StampSlotKey;
    mode: 'drag' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
  } | null>(null);

  const initialActiveSlotPageRef = useRef<number | undefined>(value[activeSlot]?.pageNumber);
  useEffect(() => {
    initialActiveSlotPageRef.current = value[activeSlot]?.pageNumber;
  });

  // Load PDF document once per file or URL change
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PdfDocumentProxyLike | null = null;

    async function load() {
      setPdfDoc(null);
      setLoadError(null);
      if (!file && !fileUrl) return;

      setIsLoading(true);
      try {
        let buffer: ArrayBuffer;
        if (file) {
          buffer = await file.arrayBuffer();
        } else if (fileUrl) {
          const res = await fetch(fileUrl);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          buffer = await res.arrayBuffer();
        } else {
          return;
        }

        const isElectronRuntime =
          typeof window !== 'undefined' &&
          (window.location?.protocol === 'file:' ||
            navigator.userAgent.includes('Electron') ||
            Boolean((window as unknown as { process?: { versions?: { electron?: string } } }).process?.versions?.electron));

        const task = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
          cMapUrl: './pdfjs/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: './pdfjs/standard_fonts/',
          wasmUrl: './pdfjs/wasm/',
          // Bypass Electron FontFace/DirectWrite fallback so embedded Thai PDF fonts (e.g. THSarabunIT9) render crisp vector paths instead of tofu boxes
          disableFontFace: isElectronRuntime,
          useSystemFonts: !isElectronRuntime,
        });
        loadedDoc = (await task.promise) as unknown as PdfDocumentProxyLike;
        if (cancelled) {
          loadedDoc.destroy?.();
          return;
        }
        setPdfDoc(loadedDoc);
        const total = loadedDoc.numPages || 1;
        setNumPages(total);
        const desired = initialActiveSlotPageRef.current || 1;
        setCurrentPage(Math.max(1, Math.min(desired, total)));
      } catch (err: unknown) {
        if (!cancelled) {
          setLoadError(
            'ไม่สามารถโหลดพรีวิวไฟล์ PDF ในหน้าต่างนี้ได้ (อาจเป็นลิงก์ภายนอกหรือถูกจำกัด CORS) คุณยังสามารถระบุเลขหน้าและกดปุ่มตำแหน่งลัดด้านล่างได้ตามปกติ'
          );
          console.warn('[PdfStampPlacer] preview unavailable:', err);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
      if (loadedDoc && typeof loadedDoc.destroy === 'function') {
        loadedDoc.destroy();
      }
    };
  }, [file, fileUrl]);

  // Render active PDF page onto canvas at crisp resolution
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let renderTask: PdfRenderTaskLike | null = null;
    let cancelled = false;

    async function render() {
      try {
        if (!pdfDoc) return;
        const page = await pdfDoc.getPage(Math.max(1, Math.min(currentPage, pdfDoc.numPages)));
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        setPageSize({ w: baseViewport.width, h: baseViewport.height });

        const scale = Math.min(2, Math.max(1.3, 920 / baseViewport.width));
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch (err: unknown) {
        if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
          console.warn('[PdfStampPlacer] render error:', err);
        }
      }
    }

    render();
    return () => {
      cancelled = true;
      if (renderTask && typeof renderTask.cancel === 'function') {
        renderTask.cancel();
      }
    };
  }, [pdfDoc, currentPage]);

  const updateSlot = (slot: StampSlotKey, patch: Partial<StampPlacement>) => {
    const defaults = getDefaultStampPlacements();
    const cur = value[slot] || defaults[slot] || { pageNumber: currentPage, xPercent: 10, yPercent: 10, widthPercent: 28 };
    onChange({
      ...value,
      [slot]: { ...cur, ...patch },
    });
  };

  const startPointer = (e: React.PointerEvent, slot: StampSlotKey, mode: 'drag' | 'resize') => {
    if (!editableKeys.includes(slot)) return;
    e.preventDefault();
    e.stopPropagation();
    setActiveSlot(slot);

    const defaults = getDefaultStampPlacements();
    const cur = value[slot] || defaults[slot]!;
    dragStateRef.current = {
      slot,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: cur.xPercent ?? 10,
      origY: cur.yPercent ?? 10,
      origW: cur.widthPercent ?? 28,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const movePointer = (e: React.PointerEvent) => {
    const ds = dragStateRef.current;
    const stage = stageRef.current;
    if (!ds || !stage) return;

    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxPct = ((e.clientX - ds.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - ds.startY) / rect.height) * 100;

    if (ds.mode === 'drag') {
      const curW = value[ds.slot]?.widthPercent ?? ds.origW;
      const nextX = Math.max(1, Math.min(99 - curW, Number((ds.origX + dxPct).toFixed(2))));
      const nextY = Math.max(1, Math.min(86, Number((ds.origY + dyPct).toFixed(2))));
      updateSlot(ds.slot, { xPercent: nextX, yPercent: nextY, pageNumber: currentPage });
    } else {
      const nextW = Math.max(16, Math.min(68, Number((ds.origW + dxPct).toFixed(2))));
      const curX = value[ds.slot]?.xPercent ?? ds.origX;
      const clampedX = Math.min(curX, 99 - nextW);
      updateSlot(ds.slot, { widthPercent: nextW, xPercent: clampedX });
    }
  };

  const endPointer = () => {
    if (dragStateRef.current) {
      justDraggedAtRef.current = Date.now();
    }
    dragStateRef.current = null;
  };

  const handleStageClickToPlace = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current || !editableKeys.includes(activeSlot) || !stageRef.current) return;
    if (Date.now() - justDraggedAtRef.current < 180) return;
    if ((e.target as HTMLElement).closest('[data-stamp-box="true"]')) return;

    const rect = stageRef.current.getBoundingClientRect();
    const clickXPct = ((e.clientX - rect.left) / rect.width) * 100;
    const clickYPct = ((e.clientY - rect.top) / rect.height) * 100;
    const curW = value[activeSlot]?.widthPercent ?? getDefaultStampPlacements()[activeSlot]?.widthPercent ?? 28;
    const nextX = Math.max(1, Math.min(99 - curW, Number((clickXPct - curW / 2).toFixed(2))));
    const nextY = Math.max(1, Math.min(84, Number((clickYPct - 4).toFixed(2))));

    updateSlot(activeSlot, { pageNumber: currentPage, xPercent: nextX, yPercent: nextY });
  };

  const applyCornerPreset = (preset: 'top-right' | 'bottom-left' | 'bottom-right' | 'bottom-center' | 'reset') => {
    const defaults = getDefaultStampPlacements();
    if (preset === 'reset') {
      const next: DocumentStampPlacements = { ...value };
      editableKeys.forEach((k) => {
        next[k] = { ...defaults[k] };
      });
      onChange(next);
      setCurrentPage(defaults[activeSlot]?.pageNumber || 1);
      return;
    }

    const w = value[activeSlot]?.widthPercent ?? defaults[activeSlot]?.widthPercent ?? 28;
    const map = {
      'top-right': { xPercent: Math.max(4, 96 - w), yPercent: 4 },
      'bottom-left': { xPercent: 6, yPercent: 68 },
      'bottom-right': { xPercent: Math.max(4, 96 - w), yPercent: 68 },
      'bottom-center': { xPercent: Math.max(4, (100 - w) / 2), yPercent: 68 },
    }[preset];
    updateSlot(activeSlot, { pageNumber: currentPage, ...map });
  };

  const defaults = getDefaultStampPlacements();

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-3 select-none">
      {/* Top Toolbar: Slot selector & Page nav */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-slate-100 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-black text-slate-400 uppercase px-1 flex items-center gap-1">
            <Move size={12} /> กำลังวาง:
          </span>
          {editableKeys.map((k) => {
            const slot = value[k] || defaults[k]!;
            const isActive = activeSlot === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setActiveSlot(k);
                  if (slot.pageNumber) setCurrentPage(slot.pageNumber);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border transition-all flex items-center gap-1.5 ${
                  isActive
                    ? `${SLOT_META[k].badgeClass} shadow-xs scale-[1.02]`
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>{SLOT_META[k].label}</span>
                <span className={`text-[9px] px-1.5 py-0.2 rounded ${isActive ? 'bg-white/25 text-white' : 'bg-slate-200 text-slate-600'}`}>
                  น.{slot.pageNumber || 1}
                </span>
              </button>
            );
          })}
        </div>

        {/* Page Navigation */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700"
            title="หน้าก่อนหน้า"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="text-xs font-black text-slate-700 px-1.5 min-w-[78px] text-center">
            หน้า {currentPage} / {numPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= numPages}
            onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700"
            title="หน้าถัดไป"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Quick Snaps + Move to Current Page */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => updateSlot(activeSlot, { pageNumber: currentPage })}
            className="px-2.5 py-1 rounded-lg bg-brand-primary/10 text-brand-primary font-black hover:bg-brand-primary/20 flex items-center gap-1"
          >
            <Crosshair size={12} /> ย้าย "{SLOT_META[activeSlot].label}" มาหน้านี้
          </button>
          <button type="button" onClick={() => applyCornerPreset('top-right')} className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-600 hover:bg-slate-100">มุมขวาบน</button>
          <button type="button" onClick={() => applyCornerPreset('bottom-left')} className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-600 hover:bg-slate-100">ซ้ายล่าง</button>
          <button type="button" onClick={() => applyCornerPreset('bottom-right')} className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-600 hover:bg-slate-100">ขวาล่าง</button>
          <button type="button" onClick={() => applyCornerPreset('bottom-center')} className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-600 hover:bg-slate-100">กลางล่าง</button>
        </div>
        <button
          type="button"
          onClick={() => applyCornerPreset('reset')}
          className="px-2 py-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 font-bold flex items-center gap-1"
        >
          <RotateCcw size={11} /> รีเซ็ตตำแหน่ง
        </button>
      </div>

      {/* Interactive PDF Canvas Stage */}
      {loadError ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3 text-xs text-amber-900">
          <p className="font-bold leading-relaxed">{loadError}</p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="font-bold flex items-center gap-2">
              ระบุหน้าประทับสำหรับ {SLOT_META[activeSlot].label}:
              <input
                type="number"
                min={1}
                value={value[activeSlot]?.pageNumber || 1}
                onChange={(e) => {
                  const pg = Math.max(1, parseInt(e.target.value, 10) || 1);
                  setCurrentPage(pg);
                  updateSlot(activeSlot, { pageNumber: pg });
                }}
                className="w-20 p-1.5 bg-white border border-amber-300 rounded-lg text-center font-black"
              />
            </label>
            {fileUrl && (
              <a
                href={fileUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-amber-300 rounded-lg font-bold text-amber-800 hover:bg-amber-100"
              >
                <ExternalLink size={12} /> เปิดดูไฟล์ต้นฉบับในแท็บใหม่
              </a>
            )}
          </div>
        </div>
      ) : (
        <div className="relative bg-slate-200/80 rounded-xl p-2 sm:p-3 overflow-auto max-h-[58vh] flex justify-center">
          {isLoading && (
            <div className="py-16 flex flex-col items-center gap-2 text-slate-500">
              <Loader2 className="animate-spin text-brand-primary" size={28} />
              <span className="text-xs font-bold">กำลังโหลดหน้ากระดาษ PDF...</span>
            </div>
          )}

          {!isLoading && (
            <div
              ref={stageRef}
              onClick={handleStageClickToPlace}
              className="relative shadow-lg bg-white cursor-crosshair shrink-0"
              style={{
                width: '100%',
                maxWidth: pageSize.w > pageSize.h ? '760px' : '560px',
                aspectRatio: `${pageSize.w} / ${pageSize.h}`,
              }}
            >
              <canvas ref={canvasRef} className="w-full h-full block pointer-events-none" />

              {keysToShow.map((key) => {
                const pos = value[key] || defaults[key]!;
                if ((pos.pageNumber || 1) !== currentPage) return null;

                const isEditable = editableKeys.includes(key);
                const isActive = activeSlot === key;
                const wPct = pos.widthPercent ?? defaults[key]?.widthPercent ?? 28;
                const xPct = pos.xPercent ?? defaults[key]?.xPercent ?? 10;
                const yPct = pos.yPercent ?? defaults[key]?.yPercent ?? 10;

                return (
                  <div
                    key={key}
                    data-stamp-box="true"
                    onPointerDown={(e) => startPointer(e, key, 'drag')}
                    onPointerMove={movePointer}
                    onPointerUp={endPointer}
                    onPointerCancel={endPointer}
                    style={{
                      left: `${xPct}%`,
                      top: `${yPct}%`,
                      width: `${wPct}%`,
                    }}
                    className={`absolute touch-none rounded-md border-2 p-1.5 transition-shadow ${
                      SLOT_META[key].boxClass
                    } ${isEditable ? 'cursor-move' : 'opacity-65 pointer-events-none border-dashed'} ${
                      isActive ? 'ring-2 ring-offset-1 ring-amber-400 shadow-lg z-20' : 'z-10 shadow-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-0.5 border-b border-current/20 pb-0.5">
                      <span className="text-[8px] font-black uppercase tracking-tight truncate">
                        {SLOT_META[key].label}
                      </span>
                      {isEditable && <Move size={9} className="shrink-0 opacity-70" />}
                    </div>

                    {/* Miniature live preview inside the dragged box */}
                    {key === 'receipt' && receiptPreview && (
                      <div className="text-[9px] leading-tight font-bold space-y-0.5">
                        {receiptPreview.urgency && receiptPreview.urgency !== 'ปกติ' && (
                          <div className="text-[9px] font-black text-red-600">[{receiptPreview.urgency}]</div>
                        )}
                        <div>เลขรับ: {toThaiNumerals(receiptPreview.docNumber || '๑')}</div>
                        <div>วันที่: {toThaiNumerals(formatThaiDate(receiptPreview.date))}</div>
                        <div>เวลา: {toThaiNumerals(receiptPreview.time)}</div>
                      </div>
                    )}

                    {key === 'proposal' && proposalPreview && (
                      <div className="text-[9px] leading-tight font-semibold space-y-0.5">
                        <div className="font-black">เรียน ผู้อำนวยการโรงเรียน</div>
                        <div className="line-clamp-2 opacity-90">{proposalPreview.summary || 'โปรดดูรายละเอียดตามหนังสือ'}</div>
                        <div className="font-bold">{proposalPreview.proposal}</div>
                        {proposalPreview.signatureUrl && (
                          <img src={proposalPreview.signatureUrl} alt="sig" className="h-5 mx-auto object-contain my-0.5" />
                        )}
                        <div className="text-center text-[8px]">({proposalPreview.signer})</div>
                      </div>
                    )}

                    {key === 'director' && directorPreview && (
                      <div className="text-[9px] leading-tight font-semibold space-y-0.5">
                        <div className="font-black">คำสั่ง / การปฏิบัติ</div>
                        <div className="line-clamp-2 font-bold">{directorPreview.order || '(ข้อความสั่งการ ผอ.)'}</div>
                        {directorPreview.signatureUrl && (
                          <img src={directorPreview.signatureUrl} alt="dir-sig" className="h-5 mx-auto object-contain my-0.5" />
                        )}
                        <div className="text-center text-[8px]">({directorPreview.signer})</div>
                        {directorPreview.position && (
                          <div className="text-center text-[6.5px] leading-tight space-y-0.5">
                            {directorPreview.position.split(/\r?\n/).map((line, idx) => (
                              <div key={idx} className="whitespace-nowrap truncate">{line.trim()}</div>
                            ))}
                          </div>
                        )}
                        <div className="text-center text-[7px]">วันที่: {toThaiNumerals(formatThaiDate(directorPreview.date))}</div>
                      </div>
                    )}

                    {/* Bottom-Right Resize Handle */}
                    {isEditable && (
                      <div
                        data-stamp-box="true"
                        onPointerDown={(e) => startPointer(e, key, 'resize')}
                        onPointerMove={movePointer}
                        onPointerUp={endPointer}
                        onPointerCancel={endPointer}
                        title="ลากเพื่อปรับขนาดกรอบ"
                        className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-white shadow cursor-nwse-resize touch-none"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <p className="text-[10px] text-slate-500 font-bold flex flex-wrap items-center justify-between gap-2">
        <span>💡 ลากกรอบบนหน้ากระดาษเพื่อย้ายตำแหน่ง หรือลากจุดวงกลมสีเหลืองมุมขวาล่างเพื่อปรับขนาด (คลิกพื้นที่ว่างเพื่อย้าย "{SLOT_META[activeSlot].label}" ทันที)</span>
      </p>
    </div>
  );
}
