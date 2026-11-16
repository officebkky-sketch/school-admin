import React, { useState } from 'react';
import { 
  ClipboardList, 
  ArrowUpRight, 
  RotateCcw, 
  Plus, 
  Printer, 
  Search, 
  Calendar, 
  User, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  X
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { AssetRecord, SupplyRecord } from '../AssetSuppliesRegistry';

export interface StockTransactionRecord {
  id: string;
  item_type: 'SUPPLY' | 'ASSET';
  item_id: string;
  item_name?: string;
  item_code?: string;
  transaction_type: 'IN' | 'DISBURSE' | 'BORROW' | 'RETURN';
  quantity: number;
  requester_id?: string;
  requester_name?: string;
  approver_id?: string;
  approver_name?: string;
  department?: string;
  transaction_date: string;
  return_due_date?: string;
  returned_date?: string;
  remarks?: string;
}

interface RequisitionsLendingTabProps {
  transactions: StockTransactionRecord[];
  onTransactionsChange: (txs: StockTransactionRecord[]) => void;
  assets: AssetRecord[];
  onAssetsChange: (assets: AssetRecord[]) => void;
  supplies: SupplyRecord[];
  teachers: any[];
}

export const RequisitionsLendingTab: React.FC<RequisitionsLendingTabProps> = ({
  transactions,
  onTransactionsChange,
  assets,
  onAssetsChange,
  supplies,
  teachers
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [isBorrowModalOpen, setIsBorrowModalOpen] = useState(false);

  // Form State สำหรับการยืมครุภัณฑ์
  const [borrowForm, setBorrowForm] = useState({
    asset_id: '',
    requester_id: '',
    requester_name: '',
    department: 'กลุ่มงานบริหารทั่วไป',
    return_due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    remarks: ''
  });

  // Handler: ทำรายการยืมครุภัณฑ์
  const handleBorrowAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!borrowForm.asset_id) {
      alert('กรุณาเลือกครุภัณฑ์ที่ต้องการยืม');
      return;
    }

    const selectedAsset = assets.find(a => a.id === borrowForm.asset_id);
    if (!selectedAsset) return;

    // หาชื่อครูผู้ยืม
    let reqName = borrowForm.requester_name;
    if (borrowForm.requester_id) {
      const t = teachers.find(x => x.id === borrowForm.requester_id);
      if (t) reqName = `${t.prefix || ''}${t.first_name} ${t.last_name}`.trim();
    }
    if (!reqName) reqName = 'ครูผู้ยืม';

    const newTx: StockTransactionRecord = {
      id: `tx-${Date.now()}`,
      item_type: 'ASSET',
      item_id: selectedAsset.id,
      item_name: selectedAsset.name,
      item_code: selectedAsset.asset_code,
      transaction_type: 'BORROW',
      quantity: 1,
      requester_id: borrowForm.requester_id || undefined,
      requester_name: reqName,
      department: borrowForm.department,
      transaction_date: new Date().toISOString(),
      return_due_date: borrowForm.return_due_date,
      remarks: borrowForm.remarks
    };

    // 1. Optimistic Update
    onTransactionsChange([newTx, ...transactions]);
    const updatedAssets = assets.map(a => 
      a.id === selectedAsset.id ? { ...a, status: 'borrowed' as const } : a
    );
    onAssetsChange(updatedAssets);
    setIsBorrowModalOpen(false);

    // 2. Persist to Supabase
    try {
      await supabase.from('stock_transactions').insert([{
        item_type: 'ASSET',
        item_id: selectedAsset.id,
        transaction_type: 'BORROW',
        quantity: 1,
        requester_id: borrowForm.requester_id || null,
        transaction_date: new Date().toISOString(),
        return_due_date: borrowForm.return_due_date,
        remarks: `[ผู้ยืม: ${reqName} - ${borrowForm.department}] ${borrowForm.remarks || ''}`.trim()
      }]);

      await supabase.from('asset_registry').update({
        status: 'borrowed'
      }).eq('id', selectedAsset.id);
    } catch (err) {
      console.warn('Supabase sync warning (working offline):', err);
    }

    alert(`บันทึกการยืม ${selectedAsset.name} (รหัส: ${selectedAsset.asset_code}) เรียบร้อยแล้ว`);
  };

  // Handler: รับคืนครุภัณฑ์
  const handleReturnAsset = async (tx: StockTransactionRecord) => {
    if (!confirm(`ยืนยันการรับคืนครุภัณฑ์: ${tx.item_name || 'รายการนี้'} ?`)) return;

    const returnDate = new Date().toISOString();

    // 1. Optimistic Update
    const updatedTxs = transactions.map(t => 
      t.id === tx.id ? { ...t, returned_date: returnDate } : t
    );
    onTransactionsChange(updatedTxs);

    const updatedAssets = assets.map(a => 
      a.id === tx.item_id ? { ...a, status: 'active' as const } : a
    );
    onAssetsChange(updatedAssets);

    // 2. Persist to Supabase
    try {
      await supabase.from('stock_transactions').update({
        returned_date: returnDate
      }).eq('id', tx.id);

      await supabase.from('asset_registry').update({
        status: 'active'
      }).eq('id', tx.item_id);
    } catch (err) {
      console.warn('Supabase sync warning:', err);
    }

    alert('บันทึกรับคืนครุภัณฑ์เรียบร้อยแล้ว สถานะกลับสู่ "พร้อมใช้งาน"');
  };

  // Handler: พิมพ์ใบเบิก/ยืมพัสดุราชการ
  const handlePrintSlip = (tx: StockTransactionRecord) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const isBorrow = tx.transaction_type === 'BORROW';
    const title = isBorrow ? 'ใบขอยืมครุภัณฑ์ทางราชการ' : 'ใบขอเบิกพัสดุและวัสดุ';
    const txDateStr = new Date(tx.transaction_date).toLocaleDateString('th-TH', {
      year: 'numeric', month: 'long', day: 'numeric'
    });
    const dueDateStr = tx.return_due_date 
      ? new Date(tx.return_due_date).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })
      : '-';

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${title}</title>
        <style>
          @page { size: A4 portrait; margin: 20mm; }
          body { font-family: 'Sarabun', 'TH Sarabun New', sans-serif; font-size: 14pt; line-height: 1.6; color: #000; }
          .header { text-align: center; font-weight: bold; font-size: 18pt; margin-bottom: 5px; }
          .sub-header { text-align: center; font-size: 15pt; margin-bottom: 25px; }
          .meta-box { display: flex; justify-content: space-between; margin-bottom: 20px; font-size: 13pt; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; margin-bottom: 25px; }
          th, td { border: 1px solid #000; padding: 8px 12px; font-size: 13pt; }
          th { background: #f2f2f2; font-weight: bold; text-align: center; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 50px; page-break-inside: avoid; }
          .sign-col { text-align: center; }
          .dots { border-bottom: 1px dotted #000; display: inline-block; width: 220px; height: 18px; margin-bottom: 8px; }
          @media print { .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="no-print" style="background: #2563eb; color: #fff; padding: 10px; text-align: center; font-size: 14px; font-weight: bold; margin-bottom: 20px;">
          กดพิมพ์เอกสาร (Ctrl + P) เพื่อออกหลักฐานทางราชการ
        </div>
        <div class="header">${title}</div>
        <div class="sub-header">โรงเรียนบ้านควนโคกยา สพป.พัทลุง เขต 2</div>

        <div class="meta-box">
          <div><b>เลขที่บันทึก/อ้างอิง:</b> ${tx.id}</div>
          <div><b>วันที่ทำรายการ:</b> ${txDateStr}</div>
        </div>

        <div><b>ผู้ขอ${isBorrow ? 'ยืม' : 'เบิก'}:</b> ${tx.requester_name || '-'} &nbsp;&nbsp;&nbsp; <b>ฝ่าย/กลุ่มงาน:</b> ${tx.department || 'บริหารทั่วไป'}</div>
        ${isBorrow ? `<div><b>กำหนดส่งคืนวันที่:</b> ${dueDateStr}</div>` : ''}
        ${tx.remarks ? `<div><b>วัตถุประสงค์ / หมายเหตุ:</b> ${tx.remarks}</div>` : ''}

        <table>
          <thead>
            <tr>
              <th style="width: 50px;">ลำดับ</th>
              <th style="width: 140px;">รหัส${isBorrow ? 'ครุภัณฑ์' : 'วัสดุ'}</th>
              <th>รายการ</th>
              <th style="width: 80px;">จำนวน</th>
              <th style="width: 120px;">สภาพ/หมายเหตุ</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="text-align: center;">1</td>
              <td style="font-family: monospace; text-align: center;">${tx.item_code || '-'}</td>
              <td><b>${tx.item_name || 'พัสดุตามรายการ'}</b></td>
              <td style="text-align: center;">${tx.quantity} ${isBorrow ? 'เครื่อง/ชิ้น' : 'หน่วย'}</td>
              <td style="text-align: center;">${tx.returned_date ? 'ส่งคืนแล้ว' : 'สภาพดี/พร้อมใช้'}</td>
            </tr>
          </tbody>
        </table>

        <div class="signatures">
          <div class="sign-col">
            <div>ลงชื่อ <span class="dots"></span> ผู้ขอ${isBorrow ? 'ยืม' : 'เบิก'}</div>
            <div>( ${tx.requester_name || '....................................................'} )</div>
            <div>ตำแหน่ง ....................................................</div>
          </div>
          <div class="sign-col">
            <div>ลงชื่อ <span class="dots"></span> ผู้จ่าย/ผู้ส่งมอบ</div>
            <div>( นายไพโรจน์ มากแก้ว )</div>
            <div>ตำแหน่ง เจ้าหน้าที่พัสดุ/ธุรการโรงเรียน</div>
          </div>
        </div>

        <div style="margin-top: 45px; text-align: center;">
          <div><b>คำสั่ง / ความเห็นผู้อนุมัติ:</b> [ &nbsp; ] อนุมัติ &nbsp;&nbsp;&nbsp; [ &nbsp; ] ไม่อนุมัติ</div>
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

  // Filtered transactions
  const filteredTxs = transactions.filter(t => {
    const matchSearch = (t.item_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                        (t.item_code || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                        (t.requester_name || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchType = filterType === 'all' || t.transaction_type === filterType;
    return matchSearch && matchType;
  });

  const availableAssetsForBorrow = assets.filter(a => a.status === 'active');
  const activeBorrowedCount = transactions.filter(t => t.transaction_type === 'BORROW' && !t.returned_date).length;

  return (
    <div className="space-y-6">
      {/* 1. Stat Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="text-xs text-slate-500 font-bold mb-1">รายการทำธุรกรรมทั้งหมด</div>
          <div className="text-2xl font-black text-slate-800">{transactions.length} รายการ</div>
          <div className="text-[11px] text-slate-400 mt-1">ประวัติเบิกจ่ายและยืมคืนรวม</div>
        </div>
        <div className="bg-amber-50 p-5 rounded-2xl border border-amber-200 shadow-sm">
          <div className="text-xs text-amber-700 font-bold mb-1">ครุภัณฑ์ที่กำลังถูกยืม</div>
          <div className="text-2xl font-black text-amber-800">{activeBorrowedCount} รายการ</div>
          <div className="text-[11px] text-amber-600 mt-1">รอการส่งมอบคืนเข้าคลัง</div>
        </div>
        <div className="bg-emerald-50 p-5 rounded-2xl border border-emerald-200 shadow-sm">
          <div className="text-xs text-emerald-700 font-bold mb-1">ครุภัณฑ์พร้อมให้ยืม</div>
          <div className="text-2xl font-black text-emerald-800">{availableAssetsForBorrow.length} รายการ</div>
          <div className="text-[11px] text-emerald-600 mt-1">สถานะปกติพร้อมใช้งาน</div>
        </div>
        <div className="bg-blue-50 p-5 rounded-2xl border border-blue-200 shadow-sm">
          <div className="text-xs text-blue-700 font-bold mb-1">เอกสารราชการ</div>
          <div className="text-2xl font-black text-blue-800">มีใบเบิก/ยืมพิมพ์ได้</div>
          <div className="text-[11px] text-blue-600 mt-1">มีช่องลงนาม ผอ. และ จนท.</div>
        </div>
      </div>

      {/* 2. Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3 w-full">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="ค้นหาชื่อพัสดุ, รหัส, ผู้ขอเบิก/ยืม..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none"
          >
            <option value="all">ทุกประเภทรายการ</option>
            <option value="BORROW">ยืมครุภัณฑ์</option>
            <option value="DISBURSE">เบิกวัสดุ</option>
            <option value="RETURN">ส่งคืนแล้ว</option>
          </select>
        </div>

        <button
          onClick={() => setIsBorrowModalOpen(true)}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer whitespace-nowrap"
        >
          <Plus size={16} />
          <span>ทำรายการยืมครุภัณฑ์</span>
        </button>
      </div>

      {/* 3. Transactions Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-100">
              <tr>
                <th className="p-3.5 text-center w-12">#</th>
                <th className="p-3.5">ประเภท</th>
                <th className="p-3.5">รหัสพัสดุ</th>
                <th className="p-3.5">รายการพัสดุ</th>
                <th className="p-3.5 text-center">จำนวน</th>
                <th className="p-3.5">ผู้ขอเบิก / ผู้ยืม</th>
                <th className="p-3.5">วันที่ทำรายการ</th>
                <th className="p-3.5">กำหนดส่งคืน / ส่งคืนจริง</th>
                <th className="p-3.5 text-center">สถานะ</th>
                <th className="p-3.5 text-center">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTxs.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400">
                    ยังไม่มีประวัติการเบิก-จ่าย หรือการยืม-คืนพัสดุ
                  </td>
                </tr>
              ) : (
                filteredTxs.map((tx, idx) => {
                  const isBorrow = tx.transaction_type === 'BORROW';
                  const isReturned = Boolean(tx.returned_date);
                  const isOverdue = isBorrow && !isReturned && tx.return_due_date && new Date(tx.return_due_date) < new Date();

                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="p-3.5 text-center text-slate-400 font-bold">{idx + 1}</td>
                      <td className="p-3.5">
                        {isBorrow ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            ยืมครุภัณฑ์
                          </span>
                        ) : tx.transaction_type === 'DISBURSE' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                            เบิกวัสดุ
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800">
                            รับเข้า
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 font-mono font-bold text-slate-700">{tx.item_code || '-'}</td>
                      <td className="p-3.5 font-bold text-slate-800">
                        <div>{tx.item_name || 'พัสดุ'}</div>
                        {tx.remarks && <div className="text-[11px] font-normal text-slate-500">{tx.remarks}</div>}
                      </td>
                      <td className="p-3.5 text-center font-bold text-slate-700">{tx.quantity}</td>
                      <td className="p-3.5 text-slate-700">
                        <div className="flex items-center gap-1 font-medium">
                          <User size={12} className="text-slate-400" />
                          <span>{tx.requester_name || '-'}</span>
                        </div>
                        {tx.department && <div className="text-[10px] text-slate-400">{tx.department}</div>}
                      </td>
                      <td className="p-3.5 text-slate-600">
                        {new Date(tx.transaction_date).toLocaleDateString('th-TH')}
                      </td>
                      <td className="p-3.5 text-slate-600">
                        {isBorrow ? (
                          <div>
                            <div>กำหนด: {tx.return_due_date ? new Date(tx.return_due_date).toLocaleDateString('th-TH') : '-'}</div>
                            {isReturned && (
                              <div className="text-[10px] text-emerald-600 font-bold">
                                ส่งคืน: {new Date(tx.returned_date!).toLocaleDateString('th-TH')}
                              </div>
                            )}
                          </div>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="p-3.5 text-center">
                        {isBorrow ? (
                          isReturned ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 size={11} /> คืนแล้ว
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                              <AlertCircle size={11} /> เกินกำหนด
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              <Clock size={11} /> กำลังยืม
                            </span>
                          )
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                            ตัดสต็อกแล้ว
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {isBorrow && !isReturned && (
                            <button
                              onClick={() => handleReturnAsset(tx)}
                              className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                              title="บันทึกส่งคืนครุภัณฑ์"
                            >
                              <RotateCcw size={12} />
                              <span>รับคืน</span>
                            </button>
                          )}
                          <button
                            onClick={() => handlePrintSlip(tx)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition-colors"
                            title="พิมพ์ใบเบิก/ยืม"
                          >
                            <Printer size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: ยืมครุภัณฑ์ */}
      {isBorrowModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-800 text-base">📋 บันทึกการยืมครุภัณฑ์ทางราชการ</h3>
              <button onClick={() => setIsBorrowModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleBorrowAsset} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">เลือกครุภัณฑ์ที่ต้องการยืม *</label>
                <select
                  required
                  value={borrowForm.asset_id}
                  onChange={(e) => setBorrowForm({ ...borrowForm, asset_id: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 font-medium"
                >
                  <option value="">-- กรุณาเลือกครุภัณฑ์ที่พร้อมใช้งาน --</option>
                  {availableAssetsForBorrow.map(a => (
                    <option key={a.id} value={a.id}>
                      [{a.asset_code}] {a.name} ({a.location})
                    </option>
                  ))}
                </select>
                {availableAssetsForBorrow.length === 0 && (
                  <p className="text-[11px] text-amber-600 mt-1">ขณะนี้ไม่มีครุภัณฑ์สถานะพร้อมใช้งานให้ยืม</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">คุณครูผู้ขอยืม (14 ท่าน) *</label>
                  <select
                    required
                    value={borrowForm.requester_id}
                    onChange={(e) => {
                      const t = teachers.find(x => x.id === e.target.value);
                      const name = t ? `${t.prefix || ''}${t.first_name} ${t.last_name}`.trim() : '';
                      const dept = t?.department || borrowForm.department;
                      setBorrowForm({ ...borrowForm, requester_id: e.target.value, requester_name: name, department: dept });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium"
                  >
                    <option value="">-- เลือกคุณครูผู้ยืม --</option>
                    {teachers.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.prefix || ''}{t.first_name} {t.last_name} ({t.position || t.department || 'ครู'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">กลุ่มงาน / ฝ่าย</label>
                  <input
                    type="text"
                    value={borrowForm.department}
                    onChange={(e) => setBorrowForm({ ...borrowForm, department: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">กำหนดส่งคืนภายในวันที่ *</label>
                <input
                  type="date"
                  required
                  value={borrowForm.return_due_date}
                  onChange={(e) => setBorrowForm({ ...borrowForm, return_due_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-amber-700"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">วัตถุประสงค์การยืมใช้งาน</label>
                <textarea
                  rows={2}
                  placeholder="เช่น ยืมใช้สำหรับกิจกรรมแข่งขันศิลปหัตถกรรมนักเรียน, อบรมเชิงปฏิบัติการ"
                  value={borrowForm.remarks}
                  onChange={(e) => setBorrowForm({ ...borrowForm, remarks: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsBorrowModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={availableAssetsForBorrow.length === 0}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-md disabled:opacity-50"
                >
                  บันทึกการยืมครุภัณฑ์
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
