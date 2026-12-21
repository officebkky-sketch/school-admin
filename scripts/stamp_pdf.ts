import fs from 'fs';
import path from 'path';
import { PDFDocument } from 'pdf-lib';
import { applyDigitalStamps, getDefaultStampPlacements } from '../src/lib/pdfService.ts';

// รองรับการโหลดฟอนต์ THSarabunNew.ttf ใน Node.js โดยไม่ต้องแก้ไข pdfService.ts
const origFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (urlStr === 'fonts/THSarabunNew.ttf' || urlStr === '/fonts/THSarabunNew.ttf') {
    const fontPath = path.resolve(process.cwd(), 'public', 'fonts', 'THSarabunNew.ttf');
    const buf = fs.readFileSync(fontPath);
    return new Response(buf, { status: 200, headers: { 'Content-Type': 'font/ttf' } });
  }
  return origFetch(input, init);
}) as typeof fetch;

async function main() {
  const [, , inPath, outPath, metaPath] = process.argv;
  if (!inPath || !outPath || !metaPath) {
    console.error('Usage: node stamp_pdf.ts <in.pdf> <out.pdf> <meta.json>');
    process.exit(1);
  }
  const pdfBuf = fs.readFileSync(inPath);
  const arrayBuffer = pdfBuf.buffer.slice(pdfBuf.byteOffset, pdfBuf.byteOffset + pdfBuf.byteLength);
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));

  const loaded = await PDFDocument.load(arrayBuffer);
  const pageCount = loaded.getPageCount();
  // ใช้ proposalPage ที่ตรวจจับจากหนังสือนำ (cover_end_page) หากระบุมา มิฉะนั้นใช้หน้าสุดท้าย
  const requestedProposalPage = Number(meta.proposalPage || 0);
  const proposalPage =
    requestedProposalPage >= 1
      ? Math.min(requestedProposalPage, pageCount)
      : pageCount > 1
        ? pageCount
        : 1;
  const defaults = getDefaultStampPlacements(proposalPage, proposalPage);

  const includeProposal = meta.includeProposal === true;
  const proposalArg = includeProposal
    ? {
        summary: meta.summary || 'โปรดดูรายละเอียดตามหนังสือ',
        proposal: meta.proposal || 'เพื่อโปรดพิจารณาและมอบหมายผู้รับผิดชอบ',
        signer: meta.signer || 'นายไพโรจน์ มากแก้ว',
        date: meta.date || new Date().toISOString().split('T')[0],
        signatureUrl: meta.signatureUrl || undefined,
        pageNumber: proposalPage,
        xPercent: defaults.proposal.xPercent,
        yPercent: defaults.proposal.yPercent,
        widthPercent: defaults.proposal.widthPercent,
      }
    : undefined;

  const stampedBytes = await applyDigitalStamps(
    arrayBuffer,
    {
      docNumber: String(meta.docNumber || '1'),
      date: meta.date || new Date().toISOString().split('T')[0],
      time: meta.time || new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }),
      urgency: meta.urgency || 'ปกติ',
      pageNumber: 1,
      xPercent: defaults.receipt.xPercent,
      yPercent: defaults.receipt.yPercent,
      widthPercent: defaults.receipt.widthPercent,
    },
    proposalArg
  );

  fs.writeFileSync(outPath, Buffer.from(stampedBytes));
  console.log(
    JSON.stringify({
      ok: true,
      pageCount,
      proposalPage,
      receipt_pos: defaults.receipt,
      proposal_pos: defaults.proposal,
      director_pos: defaults.director,
    })
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
