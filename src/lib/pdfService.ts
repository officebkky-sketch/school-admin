import { PDFDocument, PDFFont, PDFPage, degrees, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const THAI_NUMERALS = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'];

export interface StampPlacement {
  pageNumber?: number;
  xPercent?: number;     // 0..100 from visible left edge
  yPercent?: number;     // 0..100 from visible top edge
  widthPercent?: number; // % of visible page width
}

export interface DocumentStampPlacements {
  receipt?: StampPlacement;
  proposal?: StampPlacement;
  director?: StampPlacement;
}

export interface DirectorStampData extends StampPlacement {
  order: string;
  signer: string;
  date: string;
  position?: string;
  signatureUrl?: string;
}

export function getDefaultStampPlacements(proposalPage = 1, directorPage?: number): DocumentStampPlacements {
  return {
    receipt: { pageNumber: 1, xPercent: 70, yPercent: 4, widthPercent: 25 },
    proposal: { pageNumber: proposalPage, xPercent: 8, yPercent: 68, widthPercent: 38 },
    director: { pageNumber: directorPage ?? proposalPage, xPercent: 60, yPercent: 68, widthPercent: 32 },
  };
}

/**
 * แยกตำแหน่งกรอบคำสั่ง ผอ. (director_pos / director_stamp_page / stamp_page) จากฟิลด์ remark
 * เพื่อใช้ร่วมกันทั้งหน้าเว็บ, Telegram Webhook และ LINE Webhook
 */
export function resolveDirectorPlacementFromRemark(remark: unknown, fallbackPage = 1): StampPlacement {
  let proposalPage = fallbackPage;
  let directorStampPage: number | undefined;
  let directorPos: StampPlacement | undefined;

  if (remark) {
    try {
      const extra =
        typeof remark === 'object'
          ? (remark as Record<string, unknown>)
          : (JSON.parse(String(remark)) as Record<string, unknown>);
      if (extra && typeof extra === 'object') {
        if (extra.stamp_page !== undefined && extra.stamp_page !== null) {
          const parsedProp = parseInt(String(extra.stamp_page), 10);
          if (parsedProp > 0) proposalPage = parsedProp;
        }
        if (extra.director_stamp_page !== undefined && extra.director_stamp_page !== null) {
          const parsedDir = parseInt(String(extra.director_stamp_page), 10);
          if (parsedDir > 0) directorStampPage = parsedDir;
        }
        if (extra.director_pos && typeof extra.director_pos === 'object') {
          directorPos = extra.director_pos as StampPlacement;
        }
      }
    } catch {
      // Legacy non-JSON remark string
    }
  }

  const baseDir = getDefaultStampPlacements(proposalPage, directorStampPage ?? proposalPage).director!;
  if (!directorPos) return baseDir;

  return {
    ...baseDir,
    ...directorPos,
    pageNumber: directorPos.pageNumber || directorStampPage || proposalPage || fallbackPage,
  };
}

export function toThaiNumerals(num: string | number): string {
  return num.toString().replace(/[0-9]/g, (digit) => THAI_NUMERALS[parseInt(digit)]);
}

export function formatThaiDate(dateStr: string): string {
  const isoDateOnly = dateStr ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim()) : null;
  let d: number;
  let m: number;
  let y: number;
  if (isoDateOnly) {
    y = parseInt(isoDateOnly[1], 10) + 543;
    m = parseInt(isoDateOnly[2], 10) - 1;
    d = parseInt(isoDateOnly[3], 10);
  } else {
    const parsed = dateStr ? new Date(dateStr) : new Date();
    const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    d = date.getDate();
    m = date.getMonth();
    y = date.getFullYear() + 543;
  }
  const monthAbbr = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][m] || 'ม.ค.';
  return `${d}/${monthAbbr}/${y}`;
}

/**
 * แยกคำภาษาไทยและตัดบรรทัดให้พอดีกับความกว้าง (ใช้ Intl.Segmenter)
 */
function wrapThaiText(text: string, maxWidth: number, font: PDFFont, fontSize: number) {
  if (!text) return [];
  type SegmenterResult = Iterable<{ segment: string }>;
  type SegmenterConstructor = new (locale: string, options: { granularity: string }) => {
    segment: (input: string) => SegmenterResult;
  };
  const intlWithSeg = Intl as unknown as { Segmenter?: SegmenterConstructor };
  const rawSegments: string[] = intlWithSeg.Segmenter
    ? Array.from(new intlWithSeg.Segmenter('th', { granularity: 'word' }).segment(text), (s) => s.segment)
    : Array.from(text);

  const lines: string[] = [];
  let currentLine = '';

  for (const segment of rawSegments) {
    if (segment === '\n') {
      lines.push(currentLine);
      currentLine = '';
      continue;
    }
    const testLine = currentLine + segment;
    const lineWidth = font.widthOfTextAtSize(testLine, fontSize);

    if (lineWidth > maxWidth && currentLine !== '') {
      lines.push(currentLine);
      currentLine = segment;
    } else {
      currentLine = testLine;
    }
  }

  if (currentLine) lines.push(currentLine);
  return lines;
}

function getVisibleBox(page: PDFPage) {
  const crop = typeof page.getCropBox === 'function' ? page.getCropBox() : page.getMediaBox();
  const angle = ((page.getRotation?.().angle || 0) % 360 + 360) % 360;
  const swapped = angle === 90 || angle === 270;
  return {
    rawX: crop.x || 0,
    rawY: crop.y || 0,
    rawW: crop.width,
    rawH: crop.height,
    visW: swapped ? crop.height : crop.width,
    visH: swapped ? crop.width : crop.height,
    angle,
  };
}

/**
 * แปลงพิกัดจากหน้าจอมุมซ้ายบน (0..100%) ให้เป็นระบบพิกัด PDF ตามทิศทางหน้าจริง
 */
function resolveVisibleRect(
  page: PDFPage,
  placement: StampPlacement | undefined,
  fallbackPx: { x: number; yTop: number; w: number; h?: number }
) {
  const box = getVisibleBox(page);
  const wPct = placement?.widthPercent;
  const boxW = wPct !== undefined
    ? Math.max(90, Math.min(box.visW * 0.85, (wPct / 100) * box.visW))
    : fallbackPx.w;

  const visLeft = placement?.xPercent !== undefined
    ? Math.max(10, Math.min(box.visW - boxW - 10, (placement.xPercent / 100) * box.visW))
    : fallbackPx.x;

  const minTopPad = fallbackPx.h || 70;
  const visTop = placement?.yPercent !== undefined
    ? Math.max(10, Math.min(box.visH - minTopPad, (placement.yPercent / 100) * box.visH))
    : fallbackPx.yTop;

  // For angle 0 (standard), PDF origin is bottom-left.
  // For rotated PDFs we map visible (visLeft, visTop) and apply rotate: degrees(angle) so glyphs stay upright.
  const toPdfPoint = (vx: number, vyFromTop: number) => {
    if (box.angle === 90) {
      return { x: box.rawX + vyFromTop, y: box.rawY + vx };
    }
    if (box.angle === 180) {
      return { x: box.rawX + (box.rawW - vx), y: box.rawY + vyFromTop };
    }
    if (box.angle === 270) {
      return { x: box.rawX + (box.rawW - vyFromTop), y: box.rawY + (box.rawH - vx) };
    }
    return { x: box.rawX + vx, y: box.rawY + (box.visH - vyFromTop) };
  };

  const rotateOpt = box.angle ? { rotate: degrees(box.angle) } : {};

  return { box, visLeft, visTop, boxW, toPdfPoint, rotateOpt };
}

async function fetchFontBytes(): Promise<ArrayBuffer> {
  const candidates = ['fonts/THSarabunNew.ttf', '/fonts/THSarabunNew.ttf'];
  for (const url of candidates) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.arrayBuffer();
    } catch {
      // try next fallback
    }
  }
  throw new Error('ไม่สามารถโหลดฟอนต์ THSarabunNew.ttf ได้');
}

function isPngSignatureBytes(bytes: ArrayBuffer): boolean {
  const view = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength));
  return view.length >= 4 && view[0] === 0x89 && view[1] === 0x50 && view[2] === 0x4e && view[3] === 0x47;
}

async function embedSignatureImage(pdfDoc: PDFDocument, signatureUrl?: string) {
  if (!signatureUrl) return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const sigRes = await fetch(signatureUrl, controller ? { signal: controller.signal } : undefined);
    if (!sigRes.ok) return null;
    const sigBytes = await sigRes.arrayBuffer();
    const contentType = (sigRes.headers.get('content-type') || '').toLowerCase();
    const isPng =
      isPngSignatureBytes(sigBytes) ||
      contentType.includes('image/png') ||
      signatureUrl.toLowerCase().includes('.png') ||
      signatureUrl.toLowerCase().includes('image/png') ||
      signatureUrl.startsWith('data:image/png');
    return isPng ? await pdfDoc.embedPng(sigBytes) : await pdfDoc.embedJpg(sigBytes);
  } catch (err) {
    console.warn('Signature image embed error:', err);
    return null;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function drawDirectorStampOnDoc(
  pdfDoc: PDFDocument,
  customFont: PDFFont,
  directorData: DirectorStampData
) {
  const pages = pdfDoc.getPages();
  const pageCount = pages.length;
  const requestedPage = directorData.pageNumber;
  const targetPage =
    !requestedPage || requestedPage < 1 ? pages[0] : pages[Math.min(requestedPage - 1, pageCount - 1)];

  const stampColor = rgb(0.1, 0.2, 0.7);
  const vis = getVisibleBox(targetPage);
  const defaultW = 160;
  const { visLeft, visTop, boxW, toPdfPoint, rotateOpt } = resolveVisibleRect(targetPage, directorData, {
    x: vis.visW - defaultW - 30,
    yTop: Math.max(40, vis.visH - 255),
    w: defaultW,
    h: 170,
  });

  const fSize = Math.max(12, Math.min(16, Math.round((boxW / 170) * 14.5)));
  const lineStep = fSize + 3;
  let cursorFromTop = visTop + fSize + 2;

  const hdrPt = toPdfPoint(visLeft, cursorFromTop);
  targetPage.drawText('คำสั่ง / การปฏิบัติ', {
    x: hdrPt.x,
    y: hdrPt.y,
    size: fSize + 1,
    font: customFont,
    color: stampColor,
    ...rotateOpt,
  });
  cursorFromTop += lineStep + 2;

  const orderLines = wrapThaiText(directorData.order, Math.max(80, boxW - 6), customFont, fSize);
  for (const line of orderLines) {
    const pt = toPdfPoint(visLeft, cursorFromTop);
    targetPage.drawText(line, { x: pt.x, y: pt.y, size: fSize, font: customFont, color: stampColor, ...rotateOpt });
    cursorFromTop += lineStep;
  }

  const sigCenterX = visLeft + boxW / 2;
  const clampCenteredX = (lineWidth: number) =>
    Math.max(10, Math.min(vis.visW - lineWidth - 10, sigCenterX - lineWidth / 2));

  const dotsText = '(ลงชื่อ) ........................................';
  const dotsPrefix = '(ลงชื่อ) ';
  const dotsWidth = customFont.widthOfTextAtSize(dotsText, fSize);
  const dotsPrefixWidth = customFont.widthOfTextAtSize(dotsPrefix, fSize);
  const dotsStartX = clampCenteredX(dotsWidth);

  cursorFromTop += 32;
  const sigImg = await embedSignatureImage(pdfDoc, directorData.signatureUrl);
  if (sigImg) {
    const sigDims = sigImg.scaleToFit(Math.min(115, boxW * 0.62), 36);
    const dottedLineCenterX = dotsStartX + dotsPrefixWidth + (dotsWidth - dotsPrefixWidth) / 2;
    const sigX = Math.max(10, Math.min(vis.visW - sigDims.width - 10, dottedLineCenterX - sigDims.width / 2));
    const imgPt = toPdfPoint(sigX, cursorFromTop - 2);
    targetPage.drawImage(sigImg, {
      x: imgPt.x,
      y: imgPt.y,
      width: sigDims.width,
      height: sigDims.height,
      ...rotateOpt,
    });
  }

  const dotsPt = toPdfPoint(dotsStartX, cursorFromTop);
  targetPage.drawText(dotsText, {
    x: dotsPt.x,
    y: dotsPt.y,
    size: fSize,
    font: customFont,
    color: stampColor,
    ...rotateOpt,
  });

  cursorFromTop += lineStep;
  const nameText = `(${directorData.signer})`;
  const nameWidth = customFont.widthOfTextAtSize(nameText, fSize);
  const namePt = toPdfPoint(clampCenteredX(nameWidth), cursorFromTop);
  targetPage.drawText(nameText, {
    x: namePt.x,
    y: namePt.y,
    size: fSize,
    font: customFont,
    color: stampColor,
    ...rotateOpt,
  });

  if (directorData.position) {
    const rawSegments = directorData.position.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const isMultiOrLong = rawSegments.length > 1 || directorData.position.length > 34;
    const maxAllowedPosW = Math.min(vis.visW - 20, Math.max(boxW + 32, 195));
    let posFontSize = isMultiOrLong ? Math.max(10.5, fSize - 2) : fSize;
    while (
      posFontSize > 10 &&
      rawSegments.some(seg => customFont.widthOfTextAtSize(seg, posFontSize) > maxAllowedPosW)
    ) {
      posFontSize -= 0.5;
    }
    const posLineStep = posFontSize + 2.5;
    const wrappedPosLines: string[] = [];
    for (const seg of rawSegments) {
      if (customFont.widthOfTextAtSize(seg, posFontSize) <= maxAllowedPosW) {
        wrappedPosLines.push(seg);
      } else {
        wrappedPosLines.push(...wrapThaiText(seg, maxAllowedPosW, customFont, posFontSize));
      }
    }
    for (const posLine of wrappedPosLines) {
      cursorFromTop += posLineStep;
      const lineWidth = customFont.widthOfTextAtSize(posLine, posFontSize);
      const posPt = toPdfPoint(clampCenteredX(lineWidth), cursorFromTop);
      targetPage.drawText(posLine, {
        x: posPt.x,
        y: posPt.y,
        size: posFontSize,
        font: customFont,
        color: stampColor,
        ...rotateOpt,
      });
    }
  }

  cursorFromTop += lineStep;
  const dateText = `วันที่: ${toThaiNumerals(formatThaiDate(directorData.date))}`;
  const dateWidth = customFont.widthOfTextAtSize(dateText, fSize);
  const datePt = toPdfPoint(clampCenteredX(dateWidth), cursorFromTop);
  targetPage.drawText(dateText, {
    x: datePt.x,
    y: datePt.y,
    size: fSize,
    font: customFont,
    color: stampColor,
    ...rotateOpt,
  });
}

/**
 * ประทับตราคำสั่ง ผอ. ด้วยฟอนต์ที่โหลดไว้ล่วงหน้า (สำหรับ Webhook ฝั่ง Server เช่น Telegram / LINE)
 * ใช้พิกัด xPercent / yPercent / widthPercent และรองรับหน้า PDF ที่หมุน 0/90/180/270 องศาเหมือนหน้าเว็บทุกประการ
 */
export async function applyDirectorStampWithFont(
  pdfBuffer: ArrayBuffer,
  fontBytes: ArrayBuffer,
  directorData: DirectorStampData
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBuffer);
  pdfDoc.registerFontkit(fontkit);
  const customFont = await pdfDoc.embedFont(fontBytes);
  await drawDirectorStampOnDoc(pdfDoc, customFont, directorData);
  return await pdfDoc.save();
}

export async function applyDigitalStamps(
  pdfBuffer: ArrayBuffer,
  receiptData?: StampPlacement & {
    docNumber: string;
    date: string;
    time: string;
    urgency?: string;
  },
  proposalData?: StampPlacement & {
    summary: string;
    proposal: string;
    signer: string;
    date: string;
    signatureUrl?: string;
  },
  directorData?: DirectorStampData
) {
  try {
    const pdfDoc = await PDFDocument.load(pdfBuffer);
    pdfDoc.registerFontkit(fontkit);

    const fontBytes = await fetchFontBytes();
    const customFont = await pdfDoc.embedFont(fontBytes);

    const pages = pdfDoc.getPages();
    const pageCount = pages.length;

    const getTargetPage = (requestedPage?: number) => {
      if (!requestedPage || requestedPage < 1) return pages[0];
      const index = Math.min(requestedPage - 1, pageCount - 1);
      return pages[index];
    };

    const stampColor = rgb(0.1, 0.2, 0.7);
    const urgencyColors: Record<string, ReturnType<typeof rgb>> = {
      'ด่วนที่สุด': rgb(0.82, 0.12, 0.16),
      'ด่วนมาก': rgb(0.88, 0.36, 0.06),
      'ด่วน': rgb(0.75, 0.52, 0.04),
    };

    // --- 1. Receipt Stamp (with optional custom drag/resize placement & urgency) ---
    if (receiptData) {
      const targetPage = getTargetPage(receiptData.pageNumber || 1);
      const vis = getVisibleBox(targetPage);
      const defaultW = 148;
      const receiptBoxHeight = 62;
      const { visLeft, visTop, boxW, toPdfPoint, rotateOpt } = resolveVisibleRect(targetPage, receiptData, {
        x: vis.visW - defaultW - 30,
        yTop: 30,
        w: defaultW,
        h: receiptBoxHeight + 24,
      });

      const scaleRatio = Math.max(0.78, Math.min(1.25, boxW / defaultW));
      const fSize = Math.round(14 * scaleRatio * 10) / 10;
      const lSpace = Math.round(16 * scaleRatio);
      const bHeight = Math.round(receiptBoxHeight * scaleRatio);

      // Urgency stamp above receipt box when non-normal
      let boxOffsetY = 0;
      if (receiptData.urgency && receiptData.urgency !== 'ปกติ') {
        const uColor = urgencyColors[receiptData.urgency] || stampColor;
        const badgePt = toPdfPoint(visLeft, visTop + 14);
        targetPage.drawText(`[ ${receiptData.urgency} ]`, {
          x: badgePt.x,
          y: badgePt.y,
          size: fSize + 1,
          font: customFont,
          color: uColor,
          ...rotateOpt,
        });
        boxOffsetY = 18;
      }

      const rectPt = toPdfPoint(visLeft, visTop + boxOffsetY + bHeight);
      targetPage.drawRectangle({
        x: rectPt.x,
        y: rectPt.y,
        width: boxW,
        height: bHeight,
        borderColor: stampColor,
        borderWidth: 1,
        ...rotateOpt,
      });

      const lines = [
        `เลขรับ: ${toThaiNumerals(receiptData.docNumber)}`,
        `วันที่: ${toThaiNumerals(formatThaiDate(receiptData.date))}`,
        `เวลา: ${toThaiNumerals(receiptData.time)}`,
      ];
      lines.forEach((line, idx) => {
        const pt = toPdfPoint(visLeft + 9, visTop + boxOffsetY + 17 + idx * lSpace);
        targetPage.drawText(line, {
          x: pt.x,
          y: pt.y,
          size: fSize,
          font: customFont,
          color: stampColor,
          ...rotateOpt,
        });
      });
    }

    // --- 2. Proposal / Retirement Stamp ---
    if (proposalData) {
      const propPageNum = proposalData.pageNumber ?? receiptData?.pageNumber ?? 1;
      const targetPage = getTargetPage(propPageNum);
      const vis = getVisibleBox(targetPage);
      const defaultW = vis.visW / 2.3;
      const { visLeft, visTop, boxW, toPdfPoint, rotateOpt } = resolveVisibleRect(targetPage, proposalData, {
        x: 50,
        yTop: Math.max(40, vis.visH - 255),
        w: defaultW,
        h: 165,
      });

      const fSize = Math.max(12, Math.min(16, Math.round((boxW / 220) * 14.5)));
      const lineStep = fSize + 3;
      let cursorFromTop = visTop + fSize + 2;

      const hdrPt = toPdfPoint(visLeft, cursorFromTop);
      targetPage.drawText('เรียน ผู้อำนวยการโรงเรียน', {
        x: hdrPt.x,
        y: hdrPt.y,
        size: fSize + 1,
        font: customFont,
        color: stampColor,
        ...rotateOpt,
      });
      cursorFromTop += lineStep + 2;

      const summaryLines = wrapThaiText(proposalData.summary, Math.max(80, boxW - 14), customFont, fSize);
      for (const line of summaryLines) {
        const pt = toPdfPoint(visLeft + 8, cursorFromTop);
        targetPage.drawText(line, { x: pt.x, y: pt.y, size: fSize, font: customFont, color: stampColor, ...rotateOpt });
        cursorFromTop += lineStep;
      }

      cursorFromTop += 4;
      const propLines = wrapThaiText(proposalData.proposal, Math.max(80, boxW - 14), customFont, fSize);
      for (const line of propLines) {
        const pt = toPdfPoint(visLeft + 8, cursorFromTop);
        targetPage.drawText(line, { x: pt.x, y: pt.y, size: fSize, font: customFont, color: stampColor, ...rotateOpt });
        cursorFromTop += lineStep;
      }

      cursorFromTop += 32;
      const sigImg = await embedSignatureImage(pdfDoc, proposalData.signatureUrl);
      if (sigImg) {
        const sigDims = sigImg.scaleToFit(Math.min(110, boxW * 0.55), 34);
        const imgPt = toPdfPoint(visLeft + Math.max(18, boxW * 0.24), cursorFromTop - 2);
        targetPage.drawImage(sigImg, {
          x: imgPt.x,
          y: imgPt.y,
          width: sigDims.width,
          height: sigDims.height,
          ...rotateOpt,
        });
      }

      const dotsPt = toPdfPoint(visLeft + Math.max(8, boxW * 0.08), cursorFromTop);
      targetPage.drawText('(ลงชื่อ) ........................................', {
        x: dotsPt.x,
        y: dotsPt.y,
        size: fSize,
        font: customFont,
        color: stampColor,
        ...rotateOpt,
      });

      cursorFromTop += lineStep;
      const namePt = toPdfPoint(visLeft + Math.max(16, boxW * 0.16), cursorFromTop);
      targetPage.drawText(`(${proposalData.signer})`, {
        x: namePt.x,
        y: namePt.y,
        size: fSize,
        font: customFont,
        color: stampColor,
        ...rotateOpt,
      });

      cursorFromTop += lineStep;
      const datePt = toPdfPoint(visLeft + Math.max(18, boxW * 0.18), cursorFromTop);
      targetPage.drawText(`วันที่: ${toThaiNumerals(formatThaiDate(proposalData.date))}`, {
        x: datePt.x,
        y: datePt.y,
        size: fSize,
        font: customFont,
        color: stampColor,
        ...rotateOpt,
      });
    }

    // --- 3. Director's Order Stamp ---
    if (directorData) {
      await drawDirectorStampOnDoc(pdfDoc, customFont, directorData);
    }

    return await pdfDoc.save();
  } catch (err: unknown) {
    console.error('Digital Stamp error:', err);
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error('การประทับตราล้มเหลว: ' + msg, { cause: err });
  }
}
