import React, { useState } from 'react';
import { 
  ShieldCheck, 
  Search, 
  QrCode, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  Printer, 
  Calendar, 
  User, 
  Clock, 
  Layers, 
  Check, 
  X,
  Building
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { AssetRecord } from '../AssetSuppliesRegistry';

export interface AuditRecord {
  id: string;
  fiscal_year: number;
  asset_id: string;
  asset_code?: string;
  asset_name?: string;
  location?: string;
  inspector_id?: string;
  inspector_name?: string;
  scanned_at: string;
  condition_found: 'NORMAL' | 'DAMAGED' | 'MISSING';
  notes?: string;
}

interface AnnualAuditTabProps {
  assets: AssetRecord[];
  onAssetsChange: (assets: AssetRecord[]) => void;
  teachers: any[];
  auditLogs: AuditRecord[];
  onAuditLogsChange: (logs: AuditRecord[]) => void;
}

export const AnnualAuditTab: React.FC<AnnualAuditTabProps> = ({
  assets,
  onAssetsChange,
  teachers,
  auditLogs,
  onAuditLogsChange
}) => {
  const [fiscalYear, setFiscalYear] = useState<number>(2569);
  const [selectedInspectorId, setSelectedInspectorId] = useState<string>('');
  const [scannerInput, setScannerInput] = useState('');
  const [selectedAssetForAudit, setSelectedAssetForAudit] = useState<AssetRecord | null>(null);
  const [condition, setCondition] = useState<'NORMAL' | 'DAMAGED' | 'MISSING'>('NORMAL');
  const [notes, setNotes] = useState('');
  const [isAuditingModalOpen, setIsAuditingModalOpen] = useState(false);

  // Inspector Name
  const inspector = teachers.find(t => t.id === selectedInspectorId);
  const inspectorName = inspector 
    ? `${inspector.prefix || ''}${inspector.first_name} ${inspector.last_name}`.trim() 
    : 'คณะกรรมการตรวจนับ';

  // Audit status mapping for current fiscal year
  const currentYearAudits = auditLogs.filter(l => l.fiscal_year === fiscalYear);
  const auditedAssetIds = new Set(currentYearAudits.map(l => l.asset_id));

  // Handler: ค้นหาหรือสแกนรหัสครุภัณฑ์
  const handleScanOrSearch = (code: string) => {
    const trimmed = code.trim().toLowerCase();
    if (!trimmed) return;

    const found = assets.find(a => 
      a.asset_code.toLowerCase() === trimmed || 
      a.name.toLowerCase().includes(trimmed)
    );

    if (found) {
      setSelectedAssetForAudit(found);
      const existingAudit = currentYearAudits.find(l => l.asset_id === found.id);
      if (existingAudit) {
        setCondition(existingAudit.condition_found);
        setNotes(existingAudit.notes || '');
      } else {
        setCondition(found.status === 'repair_needed' ? 'DAMAGED' : 'NORMAL');
        setNotes('');
      }
      setIsAuditingModalOpen(true);
      setScannerInput('');
    } else {
      alert(`ไม่พบครุภัณฑ์ที่มีรหัสหรือชื่อ: "${code}" ในระบบ`);
    }
  };

  // Handler: บันทึกผลการตรวจนับครุภัณฑ์
  const handleSaveAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssetForAudit) return;

    const scannedTime = new Date().toISOString();
    const newRecord: AuditRecord = {
      id: `audit-${Date.now()}`,
      fiscal_year: fiscalYear,
      asset_id: selectedAssetForAudit.id,
      asset_code: selectedAssetForAudit.asset_code,
      asset_name: selectedAssetForAudit.name,
      location: selectedAssetForAudit.location,
      inspector_id: selectedInspectorId || undefined,
      inspector_name: inspectorName,
      scanned_at: scannedTime,
      condition_found: condition,
      notes: notes.trim()
    };

    // 1. Optimistic Update Audit Logs
    const updatedLogs = [
      newRecord,
      ...auditLogs.filter(l => !(l.asset_id === selectedAssetForAudit.id && l.fiscal_year === fiscalYear))
    ];
    onAuditLogsChange(updatedLogs);

    // 2. อัปเดตสถานะครุภัณฑ์หากตรวจพบชำรุด
    let newAssetStatus: 'active' | 'repair_needed' | 'disposed' = 'active';
    if (condition === 'DAMAGED') newAssetStatus = 'repair_needed';
    if (condition === 'MISSING') newAssetStatus = 'repair_needed';

    const updatedAssets = assets.map(a => 
      a.id === selectedAssetForAudit.id ? { ...a, status: newAssetStatus } : a
    );
    onAssetsChange(updatedAssets);
    setIsAuditingModalOpen(false);

    // 3. Persist to Supabase
    try {
      await supabase.from('annual_audits').insert([{
        fiscal_year: fiscalYear,
        asset_id: selectedAssetForAudit.id.startsWith('ast-') ? null : selectedAssetForAudit.id,
        inspector_id: selectedInspectorId || null,
        scanned_at: scannedTime,
        condition_found: condition,
        notes: `[ผู้ตรวจ: ${inspectorName}] ${notes}`.trim()
      }]);

      await supabase.from('asset_registry').update({
        status: newAssetStatus
      }).eq('id', selectedAssetForAudit.id);
    } catch (err) {
      console.warn('Supabase sync warning (working offline):', err);
    }

    alert(`บันทึกการตรวจนับ [${selectedAssetForAudit.asset_code}] ${selectedAssetForAudit.name} เรียบร้อยแล้ว`);
  };

  // Progress metrics
  const totalAssetsCount = assets.length;
  const inspectedCount = auditedAssetIds.size;
  const progressPercent = totalAssetsCount > 0 ? Math.round((inspectedCount / totalAssetsCount) * 100) : 0;

  const normalCount = currentYearAudits.filter(l => l.condition_found === 'NORMAL').length;
  const damagedCount = currentYearAudits.filter(l => l.condition_found === 'DAMAGED').length;
  const missingCount = currentYearAudits.filter(l => l.condition_found === 'MISSING').length;
  const pendingCount = totalAssetsCount - inspectedCount;

  // Handler: พิมพ์รายงานผลการตรวจสอบพัสดุประจำปี
  const handlePrintAuditReport = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>รายงานผลการตรวจสอบพัสดุประจำปี พ.ศ. ${fiscalYear}</title>
        <style>
          @page { size: A4 portrait; margin: 15mm; }
          body { font-family: 'Sarabun', 'TH Sarabun New', sans-serif; font-size: 13pt; line-height: 1.5; color: #000; }
          .title { text-align: center; font-weight: bold; font-size: 16pt; margin-bottom: 2px; }
          .sub-title { text-align: center; font-size: 14pt; margin-bottom: 20px; }
          .section-title { font-weight: bold; margin-top: 15px; margin-bottom: 5px; font-size: 13pt; border-bottom: 1px solid #000; padding-bottom: 2px; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; margin-bottom: 15px; font-size: 11pt; }
          th, td { border: 1px solid #000; padding: 6px 8px; }
          th { background: #f2f2f2; text-align: center; font-weight: bold; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 40px; page-break-inside: avoid; }
          .sign-col { text-align: center; font-size: 12pt; }
          .dots { border-bottom: 1px dotted #000; display: inline-block; width: 190px; height: 16px; margin-bottom: 4px; }
          @media print { .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="no-print" style="background: #2563eb; color: #fff; padding: 8px; text-align: center; font-size: 13px; font-weight: bold; margin-bottom: 10px;">
          กดพิมพ์เอกสาร (Ctrl + P) เพื่อออกรายงานผลการตรวจสอบพัสดุประจำปีตามระเบียบกระทรวงการคลังฯ พ.ศ. 2560 ข้อ 213
        </div>

        <div class="title">รายงานผลการตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fiscalYear}</div>
        <div class="sub-title">โรงเรียนบ้านควนโคกยา สพป.พัทลุง เขต 2</div>

        <div><b>เรียน:</b> ผู้อำนวยการโรงเรียนบ้านควนโคกยา (นายเอกคณิต สิทธิศักดิ์)</div>
        <div style="text-indent: 30px; margin-top: 8px;">
          ตามที่โรงเรียนบ้านควนโคกยา ได้แต่งตั้งคณะกรรมการตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fiscalYear} ตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. 2560 ข้อ 213 นั้น คณะกรรมการได้ดำเนินการตรวจนับครุภัณฑ์และสินทรัพย์ที่มีอยู่จริงในสถานศึกษาเสร็จสิ้นเรียบร้อยแล้ว โดยมีผลการตรวจนับดังต่อไปนี้:
        </div>

        <div class="section-title">สรุปผลการตรวจสอบพัสดุและครุภัณฑ์</div>
        <ul>
          <li><b>จำนวนครุภัณฑ์ทั้งหมดในทะเบียนคุม:</b> ${totalAssetsCount} รายการ</li>
          <li><b>ตรวจนับแล้วมีอยู่จริง สภาพปกติพร้อมใช้งาน:</b> ${normalCount} รายการ</li>
          <li><b>ตรวจพบชำรุดเสียหาย สมควรซ่อมแซม:</b> ${damagedCount} รายการ</li>
          <li><b>ไม่พบตัวครุภัณฑ์ / สูญหาย:</b> ${missingCount} รายการ</li>
          <li><b>รายการที่ยังไม่ได้ตรวจนับ:</b> ${pendingCount} รายการ</li>
        </ul>

        <div class="section-title">รายละเอียดรายการครุภัณฑ์ที่ตรวจนับ</div>
        <table>
          <thead>
            <tr>
              <th style="width: 30px;">#</th>
              <th style="width: 120px;">รหัสครุภัณฑ์</th>
              <th>รายการ</th>
              <th style="width: 100px;">สถานที่ติดตั้ง</th>
              <th style="width: 100px;">สภาพที่ตรวจพบ</th>
              <th style="width: 120px;">หมายเหตุ/ผู้ตรวจ</th>
            </tr>
          </thead>
          <tbody>
            ${assets.map((a, idx) => {
              const audit = currentYearAudits.find(l => l.asset_id === a.id);
              const cond = audit?.condition_found;
              return `
                <tr>
                  <td style="text-align: center;">${idx + 1}</td>
                  <td style="font-family: monospace; text-align: center;">${a.asset_code}</td>
                  <td><b>${a.name}</b></td>
                  <td>${a.location}</td>
                  <td style="text-align: center; font-weight: bold;">
                    ${cond === 'NORMAL' ? 'ปกติ/พร้อมใช้' : cond === 'DAMAGED' ? 'ชำรุด' : cond === 'MISSING' ? 'ไม่พบ/สูญหาย' : 'ยังไม่ตรวจ'}
                  </td>
                  <td style="font-size: 10pt;">${audit ? audit.notes || audit.inspector_name : '-'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <div class="signatures">
          <div class="sign-col">
            <div>ลงชื่อ <span class="dots"></span> ประธานกรรมการตรวจนับ</div>
            <div>( นางสาววัชรี พรหมช่วย )</div>
            <div>ครูชำนาญการพิเศษ / หัวหน้าฝ่ายวิชาการ</div>
          </div>
          <div class="sign-col">
            <div>ลงชื่อ <span class="dots"></span> กรรมการตรวจนับ</div>
            <div>( ${inspectorName} )</div>
            <div>กรรมการตรวจสอบพัสดุประจำปี</div>
          </div>
        </div>

        <div style="margin-top: 35px; text-align: center;">
          <div><b>ความเห็นและคำสั่งผู้อำนวยการสถานศึกษา:</b> [ &nbsp; ] ทราบและเห็นชอบ &nbsp;&nbsp;&nbsp; [ &nbsp; ] มอบหมายงานพัสดุดำเนินการต่อ</div>
          <div style="margin-top: 25px;">
            <div>ลงชื่อ <span class="dots"></span></div>
            <div>( นายเอกคณิต สิทธิศักดิ์ )</div>
            <div>ผู้อำนวยการโรงเรียนบ้านควนโคกยา</div>
          </div>
        </div>
      </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Compliance Banner & Inspector Selector */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-3 bg-blue-600 text-white rounded-2xl shadow-xs">
            <ShieldCheck size={24} />
          </div>
          <div>
            <div className="font-black text-slate-800 text-base">
              ระบบตรวจสอบพัสดุประจำปี (Annual Asset Audit)
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              ระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างฯ พ.ศ. 2560 ข้อ 213 (ตรวจนับสภาพจริงตามห้องเรียน)
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="flex items-center gap-1.5">
            <label className="text-xs font-bold text-slate-600">ปีงบฯ:</label>
            <select
              value={fiscalYear}
              onChange={(e) => setFiscalYear(Number(e.target.value))}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white"
            >
              <option value={2569}>2569</option>
              <option value={2570}>2570</option>
              <option value={2568}>2568</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 flex-1 md:flex-initial">
            <label className="text-xs font-bold text-slate-600">กรรมการผู้ตรวจ:</label>
            <select
              value={selectedInspectorId}
              onChange={(e) => setSelectedInspectorId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white min-w-[180px]"
            >
              <option value="">-- เลือกคุณครูกรรมการ (14 ท่าน) --</option>
              {teachers.map(t => (
                <option key={t.id} value={t.id}>
                  {t.prefix || ''}{t.first_name} {t.last_name}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handlePrintAuditReport}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer whitespace-nowrap"
            title="พิมพ์รายงานสรุปผลการตรวจสอบพัสดุประจำปีเสนอ ผอ."
          >
            <Printer size={15} />
            <span>พิมพ์รายงานเสนอ ผอ.</span>
          </button>
        </div>
      </div>

      {/* 2. Progress Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm md:col-span-2">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-bold text-slate-700">ความคืบหน้าการตรวจนับ</div>
            <div className="text-xs font-black text-blue-700">{progressPercent}% ({inspectedCount}/{totalAssetsCount})</div>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
            <div 
              className="bg-blue-600 h-3 rounded-full transition-all duration-500" 
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="text-[10px] text-slate-400 mt-2">
            {pendingCount === 0 ? '✅ ตรวจนับครบ 100% แล้วทุกรายการ' : `ยังคงเหลืออีก ${pendingCount} รายการที่ต้องตรวจสภาพ`}
          </div>
        </div>

        <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-200 shadow-sm">
          <div className="text-[11px] text-emerald-800 font-bold mb-1">สภาพปกติพร้อมใช้งาน</div>
          <div className="text-2xl font-black text-emerald-800">{normalCount} ชิ้น</div>
          <div className="text-[10px] text-emerald-600 mt-1">ใช้งานได้ 100%</div>
        </div>

        <div className="bg-amber-50 p-4 rounded-2xl border border-amber-200 shadow-sm">
          <div className="text-[11px] text-amber-800 font-bold mb-1">ตรวจพบชำรุดรอซ่อม</div>
          <div className="text-2xl font-black text-amber-800">{damagedCount} ชิ้น</div>
          <div className="text-[10px] text-amber-600 mt-1">เสนอตั้งงบซ่อม</div>
        </div>

        <div className="bg-rose-50 p-4 rounded-2xl border border-rose-200 shadow-sm">
          <div className="text-[11px] text-rose-800 font-bold mb-1">ไม่พบ / สูญหาย</div>
          <div className="text-2xl font-black text-rose-800">{missingCount} ชิ้น</div>
          <div className="text-[10px] text-rose-600 mt-1">เสนอแต่งตั้ง กก. สอบ</div>
        </div>
      </div>

      {/* 3. Fast Scanner / Search Bar */}
      <div className="bg-blue-50/60 p-4 rounded-2xl border border-blue-200 shadow-sm flex flex-col md:flex-row items-center gap-3">
        <div className="flex items-center gap-2 text-blue-900 font-bold text-xs whitespace-nowrap">
          <QrCode size={18} className="text-blue-700" />
          <span>ยิงสแกน QR หรือพิมพ์รหัส:</span>
        </div>

        <form 
          onSubmit={(e) => { e.preventDefault(); handleScanOrSearch(scannerInput); }} 
          className="flex-1 flex items-center gap-2 w-full"
        >
          <input
            type="text"
            placeholder="แตะช่องนี้แล้วใช้เครื่องยิงบาร์โค้ด/กล้อง หรือพิมพ์ เช่น 7110-001-0001, ASUS..."
            value={scannerInput}
            onChange={(e) => setScannerInput(e.target.value)}
            className="flex-1 px-4 py-2.5 rounded-xl border border-blue-300 bg-white text-xs font-mono font-bold text-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-xs"
          />
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
          >
            ค้นหา/ตรวจนับ
          </button>
        </form>
      </div>

      {/* 4. Asset List with Audit State */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-100">
              <tr>
                <th className="p-3.5 text-center w-12">#</th>
                <th className="p-3.5">รหัสครุภัณฑ์</th>
                <th className="p-3.5">รายการครุภัณฑ์</th>
                <th className="p-3.5">สถานที่ติดตั้ง</th>
                <th className="p-3.5">ผู้ดูแลรับผิดชอบ</th>
                <th className="p-3.5 text-center">สถานะการตรวจนับปี {fiscalYear}</th>
                <th className="p-3.5">บันทึกตรวจล่าสุด</th>
                <th className="p-3.5 text-center">ดำเนินการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assets.map((a, idx) => {
                const audit = currentYearAudits.find(l => l.asset_id === a.id);
                const isAudited = Boolean(audit);

                return (
                  <tr key={a.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="p-3.5 text-center text-slate-400 font-bold">{idx + 1}</td>
                    <td className="p-3.5 font-mono font-bold text-slate-700">{a.asset_code}</td>
                    <td className="p-3.5 font-bold text-slate-800">
                      <div>{a.name}</div>
                      {a.brand_model && <div className="text-[11px] font-normal text-slate-400">{a.brand_model}</div>}
                    </td>
                    <td className="p-3.5 text-slate-600">
                      <div className="flex items-center gap-1">
                        <Building size={12} className="text-slate-400" />
                        <span>{a.location}</span>
                      </div>
                    </td>
                    <td className="p-3.5 text-slate-700 font-medium">{a.custodian_name}</td>
                    <td className="p-3.5 text-center">
                      {!isAudited ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                          <Clock size={11} /> รอตรวจนับ
                        </span>
                      ) : audit?.condition_found === 'NORMAL' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          <CheckCircle2 size={11} /> ปกติ/พร้อมใช้
                        </span>
                      ) : audit?.condition_found === 'DAMAGED' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          <AlertTriangle size={11} /> ชำรุดรอซ่อม
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                          <XCircle size={11} /> ไม่พบ/สูญหาย
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 text-slate-500 text-[11px]">
                      {audit ? (
                        <div>
                          <div>{new Date(audit.scanned_at).toLocaleDateString('th-TH')} โดย {audit.inspector_name}</div>
                          {audit.notes && <div className="text-slate-400 italic">"{audit.notes}"</div>}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        onClick={() => {
                          setSelectedAssetForAudit(a);
                          if (audit) {
                            setCondition(audit.condition_found);
                            setNotes(audit.notes || '');
                          } else {
                            setCondition(a.status === 'repair_needed' ? 'DAMAGED' : 'NORMAL');
                            setNotes('');
                          }
                          setIsAuditingModalOpen(true);
                        }}
                        className={`px-3 py-1.5 rounded-xl font-bold text-[11px] transition-colors cursor-pointer ${
                          isAudited 
                            ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' 
                            : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                        }`}
                      >
                        {isAudited ? 'แก้ไขผล' : 'ตรวจนับ'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: บันทึกผลการตรวจสภาพครุภัณฑ์ */}
      {isAuditingModalOpen && selectedAssetForAudit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-800 text-base">🔍 บันทึกผลการตรวจนับสภาพครุภัณฑ์</h3>
              <button onClick={() => setIsAuditingModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                <X size={18} />
              </button>
            </div>

            <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-2xl text-xs space-y-1">
              <div className="font-mono font-bold text-blue-900 text-sm">
                รหัส: {selectedAssetForAudit.asset_code}
              </div>
              <div className="font-bold text-slate-800 text-sm">{selectedAssetForAudit.name}</div>
              <div className="text-slate-600">
                สถานที่: <b>{selectedAssetForAudit.location}</b> | ผู้ดูแล: <b>{selectedAssetForAudit.custodian_name}</b>
              </div>
            </div>

            <form onSubmit={handleSaveAudit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-2">สภาพที่ตรวจพบจริง *</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setCondition('NORMAL')}
                    className={`p-3 rounded-xl border text-center font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                      condition === 'NORMAL'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-xs'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                    }`}
                  >
                    <CheckCircle2 size={18} className={condition === 'NORMAL' ? 'text-emerald-600' : 'text-slate-400'} />
                    <span>ปกติ/พร้อมใช้งาน</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCondition('DAMAGED')}
                    className={`p-3 rounded-xl border text-center font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                      condition === 'DAMAGED'
                        ? 'border-amber-500 bg-amber-50 text-amber-800 shadow-xs'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                    }`}
                  >
                    <AlertTriangle size={18} className={condition === 'DAMAGED' ? 'text-amber-600' : 'text-slate-400'} />
                    <span>ชำรุดรอซ่อม</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCondition('MISSING')}
                    className={`p-3 rounded-xl border text-center font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                      condition === 'MISSING'
                        ? 'border-rose-500 bg-rose-50 text-rose-800 shadow-xs'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                    }`}
                  >
                    <XCircle size={18} className={condition === 'MISSING' ? 'text-rose-600' : 'text-slate-400'} />
                    <span>ไม่พบ/สูญหาย</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">กรรมการผู้ตรวจนับ</label>
                <input
                  type="text"
                  readOnly
                  value={inspectorName}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-medium"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">บันทึกเพิ่มเติม / รายละเอียดความชำรุด</label>
                <textarea
                  rows={3}
                  placeholder="เช่น ตรวจพบบนโต๊ะครูห้อง ป.3 สภาพเรียบร้อยดี, หรือ หน้าจอแตกเปิดไม่ติด"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAuditingModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md"
                >
                  บันทึกผลการตรวจนับ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
