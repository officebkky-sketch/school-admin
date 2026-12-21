declare const process: any;
declare const Buffer: any;

import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { PDFDocument } from 'pdf-lib';
import { applyDigitalStamps, getDefaultStampPlacements } from '../src/lib/pdfService.js';
import { fetchWithTimeout, uploadStampedPdfWithGasFallback } from '../src/lib/gasUpload.js';

function getDirectDownloadUrl(url: string): string {
  if (!url) return '';
  if (url.includes('drive.google.com')) {
    const m1 = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const m2 = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    const fileId = m1?.[1] || m2?.[1];
    if (fileId) return `https://drive.google.com/uc?export=download&id=${fileId}`;
  }
  return url;
}

function loadLocalFontBuffer(): Uint8Array | null {
  const candidates = [
    path.join(process.cwd(), 'public', 'fonts', 'THSarabunNew.ttf'),
    path.join(process.cwd(), 'dist', 'fonts', 'THSarabunNew.ttf'),
    path.join(process.cwd(), 'THSarabunNew.ttf'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return fs.readFileSync(p);
    } catch {
      // try next
    }
  }
  return null;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    const { docId, signerName, signatureUrl } = (req.body || {}) as {
      docId?: string;
      signerName?: string;
      signatureUrl?: string;
    };
    if (!docId) return res.status(400).json({ error: 'docId is required' });

    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({ error: 'Missing Supabase credentials' });
    }

    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: doc, error: docErr } = await supabase
      .from('incoming_docs')
      .select('id, doc_number, doc_date, doc_year, subject, file_url, remark')
      .eq('id', docId)
      .single();

    if (docErr || !doc) return res.status(404).json({ error: 'Document not found' });
    if (!doc.file_url) return res.status(400).json({ error: 'Document has no file_url' });

    let remarkObj: Record<string, any> = {};
    try {
      if (doc.remark) {
        remarkObj = typeof doc.remark === 'string' ? JSON.parse(doc.remark) : { ...doc.remark };
      }
    } catch {
      remarkObj = {};
    }

    if (remarkObj.stamped_proposal === true) {
      return res.status(200).json({ ok: true, skipped: true, file_url: doc.file_url, remark: remarkObj });
    }

    const dlUrl = getDirectDownloadUrl(doc.file_url);
    const pdfRes = await fetchWithTimeout(dlUrl, {}, 20000);
    if (!pdfRes.ok) {
      return res.status(502).json({ error: `Failed to fetch PDF (${pdfRes.status})` });
    }
    const pdfArrayBuf = await pdfRes.arrayBuffer();

    const loaded = await PDFDocument.load(pdfArrayBuf);
    const pageCount = loaded.getPageCount();
    const rawTargetPage = Number(remarkObj.stamp_page || remarkObj.director_stamp_page || 1);
    const proposalPage = Math.max(1, Math.min(rawTargetPage, pageCount));
    const defaults = getDefaultStampPlacements(proposalPage, proposalPage);

    const fontBuf = loadLocalFontBuffer();
    const origFetch = globalThis.fetch;
    if (fontBuf) {
      globalThis.fetch = (async (input: any, init?: RequestInit) => {
        const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (u === 'fonts/THSarabunNew.ttf' || u === '/fonts/THSarabunNew.ttf') {
          return new Response(fontBuf as any, { status: 200, headers: { 'Content-Type': 'font/ttf' } });
        }
        return origFetch(input, init);
      }) as typeof fetch;
    }

    let stampedBytes: Uint8Array;
    try {
      stampedBytes = await applyDigitalStamps(
        pdfArrayBuf,
        undefined,
        {
          summary: remarkObj.proposal_summary || doc.subject || 'โปรดดูรายละเอียดตามหนังสือ',
          proposal: remarkObj.proposal_text || 'เพื่อโปรดพิจารณาและมอบหมายผู้รับผิดชอบ',
          signer: signerName || 'นายไพโรจน์ มากแก้ว',
          date: doc.doc_date || new Date().toISOString().split('T')[0],
          signatureUrl: signatureUrl || undefined,
          pageNumber: proposalPage,
          xPercent: defaults.proposal?.xPercent ?? 8,
          yPercent: defaults.proposal?.yPercent ?? 68,
          widthPercent: defaults.proposal?.widthPercent ?? 38,
        }
      );
    } finally {
      globalThis.fetch = origFetch;
    }

    const { data: settingsRow } = await supabase.from('settings').select('gas_url').limit(1).maybeSingle();
    const uploadResult = await uploadStampedPdfWithGasFallback({
      supabase,
      stampedBytes,
      doc,
      settingsGasUrl: (settingsRow as any)?.gas_url,
      logTag: '[STAMP PROPOSAL]',
      gasTimeoutMs: 25000,
    });

    const updatedRemarkObj = {
      ...remarkObj,
      stamp_page: proposalPage,
      director_stamp_page: proposalPage,
      proposal_pos: defaults.proposal,
      director_pos: defaults.director,
      stamped_proposal: true,
    };
    const updatedRemarkStr = JSON.stringify(updatedRemarkObj);

    await supabase
      .from('incoming_docs')
      .update({
        file_url: uploadResult.fileUrl,
        remark: updatedRemarkStr,
      })
      .eq('id', docId);

    return res.status(200).json({
      ok: true,
      file_url: uploadResult.fileUrl,
      remark: updatedRemarkStr,
      proposalPage,
    });
  } catch (err: any) {
    console.error('[STAMP PROPOSAL ERROR]', err);
    return res.status(500).json({ error: err?.message || 'Internal Server Error' });
  }
}
