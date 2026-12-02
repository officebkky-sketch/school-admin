declare const process: any;
declare const Buffer: any;

const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycbzvITJ2HwYAB3tlDDbnjv52b97goxigd2KzNGSIu3jfnlNIpZyNB4hC2nCg_0lxek9E/exec';

/**
 * Fetch wrapper with an explicit AbortController timeout so external calls
 * (e.g. Google Apps Script, Telegram, font CDN) cannot hang until Vercel's 60s limit.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

export function resolveGasUrl(settingsGasUrl?: string | null): string {
  return (
    settingsGasUrl?.trim() ||
    (typeof process !== 'undefined' ? process.env?.VITE_GAS_URL : '') ||
    DEFAULT_GAS_URL
  );
}

/**
 * Extracts the Supabase `temp_docs` object path only if the URL genuinely belongs
 * to the `temp_docs` bucket; returns null for Google Drive or external URLs.
 */
function extractTempDocsStoragePath(fileUrl: string): string | null {
  if (!fileUrl || !fileUrl.includes('supabase.co')) return null;
  const marker = '/temp_docs/';
  const idx = fileUrl.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = fileUrl.slice(idx + marker.length).split('?')[0];
  if (!rawPath) return null;
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return rawPath;
  }
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

export interface StampedPdfUploadParams {
  supabase: any;
  doc: {
    file_url: string;
    doc_number?: string | null;
    subject?: string | null;
    doc_year?: number | null;
  };
  stampedBytes: Uint8Array;
  settingsGasUrl?: string | null;
  logTag?: string;
  gasTimeoutMs?: number;
}

export interface StampedPdfUploadResult {
  fileUrl: string;
  /** Paths in `temp_docs` that are safe to delete ONLY AFTER DB commit succeeds */
  cleanupPaths: string[];
  /** Newly created `dir_stamped_*` path in `temp_docs` (safe to delete on DB claim conflict) */
  tempStampedPath: string | null;
}

/**
 * Uploads a director-stamped PDF to Supabase `temp_docs` for an immediately
 * durable URL, then attempts a bounded Google Drive upload via GAS.
 * Does NOT delete `sourceStoragePath` eagerly — returns `cleanupPaths` so callers
 * clean up `temp_docs` only after `incoming_docs` and `doc_assignments` commit.
 */
export async function uploadStampedPdfWithGasFallback({
  supabase,
  doc,
  stampedBytes,
  settingsGasUrl,
  logTag = '[WEBHOOK]',
  gasTimeoutMs = 15000,
}: StampedPdfUploadParams): Promise<StampedPdfUploadResult> {
  let finalFileUrl = doc.file_url;
  const sourceStoragePath = extractTempDocsStoragePath(doc.file_url);
  const sourceBaseName = sourceStoragePath?.split('/').pop() || '';
  const safeBaseName = sourceBaseName || `doc_${Date.now()}.pdf`;
  // แยกชื่อไฟล์ใหม่สำหรับตราประทับ ผอ. เพื่อไม่เขียนทับไฟล์รอเสนอเดิม (กันสแตมป์ซ้อนทับหากเกิดข้อผิดพลาดกลางทาง)
  const stampedStoragePath = `dir_stamped_${Date.now()}_${safeBaseName}`;

  let tempStampedUploaded = false;
  const { error: uploadErr } = await supabase.storage
    .from('temp_docs')
    .upload(stampedStoragePath, stampedBytes, { contentType: 'application/pdf', upsert: true });

  if (!uploadErr) {
    const { data: publicData } = supabase.storage.from('temp_docs').getPublicUrl(stampedStoragePath);
    if (publicData?.publicUrl) {
      finalFileUrl = `${publicData.publicUrl}?t=${Date.now()}`;
      tempStampedUploaded = true;
    }
  } else {
    console.warn(`${logTag} Failed to upload stamped PDF to temp_docs:`, uploadErr);
  }

  const gasUrl = resolveGasUrl(settingsGasUrl);
  const sanitizedSubject = (doc.subject || '').replace(/[\/\\?%*:|"<>]/g, '-').slice(0, 50);
  const finalFileName = `${doc.doc_number || 'doc'}_เรื่อง_${sanitizedSubject || 'untitled'}.pdf`;

  let uploadedToDrive = false;
  try {
    const driveRes = await fetchWithTimeout(
      gasUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folder: 'incoming',
          filename: finalFileName,
          mimeType: 'application/pdf',
          base64: uint8ArrayToBase64(stampedBytes),
          year: doc.doc_year || new Date().getFullYear() + 543,
        }),
      },
      gasTimeoutMs
    );

    if (driveRes.ok) {
      const driveResult = (await driveRes.json()) as any;
      if (driveResult?.status === 'success' && driveResult?.url) {
        finalFileUrl = driveResult.url;
        uploadedToDrive = true;
      } else {
        console.warn(`${logTag} GAS upload returned non-success:`, driveResult?.message);
      }
    } else {
      console.warn(`${logTag} GAS upload HTTP ${driveRes.status}; keeping temp_docs URL`);
    }
  } catch (driveErr: any) {
    const isAbort = driveErr?.name === 'AbortError';
    console.warn(
      `${logTag} GAS Drive upload ${isAbort ? `timed out after ${gasTimeoutMs}ms` : 'failed'}; keeping durable temp_docs URL:`,
      driveErr?.message || driveErr
    );
  }

  const cleanupPaths: string[] = [];
  if (uploadedToDrive) {
    if (tempStampedUploaded) cleanupPaths.push(stampedStoragePath);
    if (sourceStoragePath && sourceStoragePath !== stampedStoragePath) {
      cleanupPaths.push(sourceStoragePath);
    }
  } else if (tempStampedUploaded && sourceStoragePath && sourceStoragePath !== stampedStoragePath) {
    // GAS ล้มเหลว/ช้า แต่มีไฟล์ใหม่ใน temp_docs แล้ว: ลบเฉพาะไฟล์รอเสนอเดิมหลัง DB ชี้มาที่ไฟล์ใหม่สำเร็จ
    cleanupPaths.push(sourceStoragePath);
  }

  return {
    fileUrl: finalFileUrl,
    cleanupPaths,
    tempStampedPath: tempStampedUploaded ? stampedStoragePath : null,
  };
}

/**
 * Removes temporary `temp_docs` objects safely after database commit.
 */
export async function cleanupTempDocsPaths(
  supabase: any,
  paths: string[],
  logTag = '[WEBHOOK]'
): Promise<void> {
  const uniquePaths = Array.from(new Set((paths || []).filter(Boolean)));
  if (uniquePaths.length === 0) return;
  try {
    await supabase.storage.from('temp_docs').remove(uniquePaths);
  } catch (cleanupErr) {
    console.warn(`${logTag} Failed to clean up temp Supabase files:`, cleanupErr);
  }
}
