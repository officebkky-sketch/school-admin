import React, { useState, useEffect } from 'react';
import { 
  Package, 
  Tag, 
  Search, 
  Filter, 
  Plus, 
  Printer, 
  QrCode, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  Calendar, 
  Building, 
  User, 
  Edit, 
  Trash2, 
  ArrowDownRight, 
  ArrowUpRight, 
  DollarSign, 
  FileSpreadsheet, 
  Layers,
  X,
  Check,
  ChevronRight,
  ClipboardList,
  Calculator,
  ShieldCheck,
  RefreshCw
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { RequisitionsLendingTab, type StockTransactionRecord } from './tabs/RequisitionsLendingTab';
import { AssetDepreciationTab } from './tabs/AssetDepreciationTab';
import { AnnualAuditTab, type AuditRecord } from './tabs/AnnualAuditTab';

export interface AssetRecord {
  id: string;
  asset_code: string;
  academic_year?: string;
  fiscal_year?: string;
  name: string;
  brand_model?: string;
  serial_number?: string;
  category: string;
  acquired_date: string;
  po_number?: string;
  inspection_number?: string;
  budget_source: string;
  unit_price: number;
  quantity: number;
  location: string;
  custodian_teacher_id?: string;
  custodian_name: string;
  status: 'active' | 'repair_needed' | 'disposed' | 'borrowed';
  remarks?: string;
  created_at?: string;
}

export interface SupplyRecord {
  id: string;
  item_code: string;
  name: string;
  category: string;
  unit: string;
  quantity_received: number;
  quantity_dispensed: number;
  quantity_remaining: number;
  unit_price: number;
  total_value: number;
  storage_location: string;
  last_restocked_date: string;
  created_at?: string;
}

// ฐานข้อมูลครูและบุคลากรทางการ 14 ท่าน (Single Source of Truth)
const FALLBACK_TEACHERS = [
  { id: 't1', prefix: 'นาย', first_name: 'เอกคณิต', last_name: 'สิทธิศักดิ์', position: 'ผู้อำนวยการโรงเรียน' },
  { id: 't2', prefix: 'นาง', first_name: 'สุธัญญา', last_name: 'เทพเกื้อ', position: 'รองผู้อำนวยการโรงเรียน' },
  { id: 't3', prefix: 'นาง', first_name: 'กานดา', last_name: 'เอียดหมุน', position: 'ครู คศ.3 / หัวหน้าฝ่ายบริหารทั่วไป' },
  { id: 't4', prefix: 'นางสาว', first_name: 'วัชรี', last_name: 'พรหมช่วย', position: 'ครู คศ.2 / หัวหน้าฝ่ายวิชาการ' },
  { id: 't5', prefix: 'นางสาว', first_name: 'ชูไฮลา', last_name: 'สุหรง', position: 'ครู คศ.2 / หัวหน้าฝ่ายงบประมาณ' },
  { id: 't6', prefix: 'นางสาว', first_name: 'อระวี', last_name: 'แจ้งนิ่มนวล', position: 'ครู คศ.2 / ฝ่ายบุคคล' },
  { id: 't7', prefix: 'นางสาว', first_name: 'สุมาลี', last_name: 'บิลยะแม', position: 'ครู คศ.2 / บริหารทั่วไป' },
  { id: 't8', prefix: 'นางสาว', first_name: 'ปภาดา', last_name: 'พรหมเศรษฐ์', position: 'ครู / สังคม' },
  { id: 't9', prefix: 'นางสาว', first_name: 'ปาริชาติ', last_name: 'แก้วนวน', position: 'ครูผู้ช่วย / การเงิน-พัสดุ' },
  { id: 't10', prefix: 'นางสาว', first_name: 'นวรัตน์', last_name: 'วัยรัตน์', position: 'ครู' },
  { id: 't11', prefix: 'นาย', first_name: 'ไพโรจน์', last_name: 'มากแก้ว', position: 'ธุรการโรงเรียน / สารบรรณ' },
  { id: 't12', prefix: 'นางสาว', first_name: 'ณัฐหทัย', last_name: 'สงแสง', position: 'ครูผู้ช่วยสอน / พี่เลี้ยงเด็กพิการ' },
  { id: 't13', prefix: 'นางสาว', first_name: 'รอกีบะห์', last_name: 'ดีนุ่ม', position: 'วิทยากรอิสลามศึกษา' },
  { id: 't14', prefix: 'นาย', first_name: 'วนา', last_name: 'ผอมสวัสดิ์', position: 'นักการภารโรง' }
];

const INITIAL_DEMO_ASSETS: AssetRecord[] = [
  {
    id: 'ast-1',
    asset_code: '7110-001-0001/2569',
    name: 'คอมพิวเตอร์ประมวลผล All-in-One Core i5',
    brand_model: 'ASUS Vivo AIO 24 M3400',
    serial_number: 'SN-ASUS-2569001',
    category: 'ครุภัณฑ์คอมพิวเตอร์',
    acquired_date: '2026-09-15',
    po_number: 'PO-15/2569',
    inspection_number: 'ตรวจรับ 15/2569',
    budget_source: 'เงินอุดหนุนรายหัวนักเรียน',
    unit_price: 19500,
    quantity: 1,
    location: 'ห้องปฏิบัติการคอมพิวเตอร์ 1',
    custodian_name: 'นายไพโรจน์ มากแก้ว',
    status: 'active',
    remarks: 'จัดซื้อจากงวดงบประมาณ 2569'
  },
  {
    id: 'ast-2',
    asset_code: '7110-001-0002/2569',
    name: 'คอมพิวเตอร์ประมวลผล All-in-One Core i5',
    brand_model: 'ASUS Vivo AIO 24 M3400',
    serial_number: 'SN-ASUS-2569002',
    category: 'ครุภัณฑ์คอมพิวเตอร์',
    acquired_date: '2026-09-15',
    po_number: 'PO-15/2569',
    inspection_number: 'ตรวจรับ 15/2569',
    budget_source: 'เงินอุดหนุนรายหัวนักเรียน',
    unit_price: 19500,
    quantity: 1,
    location: 'ห้องปฏิบัติการคอมพิวเตอร์ 1',
    custodian_name: 'นางสาววัชรี พรหมช่วย',
    status: 'active'
  },
  {
    id: 'ast-3',
    asset_code: '7440-001-0001/2569',
    name: 'เครื่องปรับอากาศ Inverter ขนาด 18,000 BTU',
    brand_model: 'Daikin FTKM18WV2S',
    serial_number: 'SN-DK-202699',
    category: 'ครุภัณฑ์ไฟฟ้าและวิทยุ',
    acquired_date: '2026-08-10',
    po_number: 'PO-10/2569',
    inspection_number: 'ตรวจรับ 10/2569',
    budget_source: 'เงินรายได้สถานศึกษา',
    unit_price: 28500,
    quantity: 1,
    location: 'ห้องธุรการโรงเรียน',
    custodian_name: 'นายไพโรจน์ มากแก้ว',
    status: 'active',
    remarks: 'ติดตั้งพร้อมท่อน้ำยาและเบรกเกอร์'
  },
  {
    id: 'ast-4',
    asset_code: 'ครุ-2569-0001',
    name: 'ตู้เอกสารเหล็ก 2 บานเลื่อนกระจก',
    brand_model: 'Lucky World K-900',
    serial_number: '-',
    category: 'ครุภัณฑ์สำนักงาน',
    acquired_date: '2026-07-01',
    budget_source: 'เงินอุดหนุนทั่วไป',
    unit_price: 6800,
    quantity: 1,
    location: 'ห้องพักครู',
    custodian_name: 'นางกานดา เอียดหมุน',
    status: 'active'
  }
];

const INITIAL_DEMO_SUPPLIES: SupplyRecord[] = [
  {
    id: 'sup-1',
    item_code: 'SUP-2569-001',
    name: 'กระดาษถ่ายเอกสาร A4 80 แกรม (Double A)',
    category: 'วัสดุสำนักงาน',
    unit: 'รีม',
    quantity_received: 50,
    quantity_dispensed: 32,
    quantity_remaining: 18,
    unit_price: 135,
    total_value: 2430,
    storage_location: 'ตู้เก็บพัสดุห้องธุรการ',
    last_restocked_date: '2026-09-01'
  },
  {
    id: 'sup-2',
    item_code: 'SUP-2569-002',
    name: 'ตลับหมึกเลเซอร์ HP Laser 107a (W1107A)',
    category: 'วัสดุคอมพิวเตอร์',
    unit: 'กล่อง',
    quantity_received: 8,
    quantity_dispensed: 6,
    quantity_remaining: 2,
    unit_price: 1490,
    total_value: 2980,
    storage_location: 'ชั้นวางหมึกห้องธุรการ',
    last_restocked_date: '2026-08-20'
  },
  {
    id: 'sup-3',
    item_code: 'SUP-2569-003',
    name: 'ปากกาเคมีและไวท์บอร์ด คละสี (ตราม้า)',
    category: 'วัสดุการศึกษา',
    unit: 'ด้าม',
    quantity_received: 60,
    quantity_dispensed: 45,
    quantity_remaining: 15,
    unit_price: 25,
    total_value: 375,
    storage_location: 'กล่องพัสดุกลางห้องพักครู',
    last_restocked_date: '2026-09-02'
  }
];

interface AssetSuppliesRegistryProps {
  onBack?: () => void;
  teachers?: any[];
}

export const AssetSuppliesRegistry: React.FC<AssetSuppliesRegistryProps> = ({ onBack, teachers = [] }) => {
  // รวมทำเนียบบุคลากร 14 ท่าน
  const effectiveTeachers = teachers.length > 0 ? teachers : FALLBACK_TEACHERS;

  // 5 ระบบหลัก: ครุภัณฑ์, วัสดุ, เบิกจ่าย/ยืมคืน, ค่าเสื่อมราคา, ตรวจสอบพัสดุประจำปี
  const [activeTab, setActiveTab] = useState<'assets' | 'supplies' | 'requisitions' | 'depreciation' | 'audits'>('assets');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [isLoading, setIsLoading] = useState(false);

  // States สำหรับข้อมูลหลัก
  const [assets, setAssets] = useState<AssetRecord[]>(() => {
    const saved = localStorage.getItem('school_asset_registry');
    return saved ? JSON.parse(saved) : INITIAL_DEMO_ASSETS;
  });

  const [supplies, setSupplies] = useState<SupplyRecord[]>(() => {
    const saved = localStorage.getItem('school_supplies_inventory');
    return saved ? JSON.parse(saved) : INITIAL_DEMO_SUPPLIES;
  });

  const [transactions, setTransactions] = useState<StockTransactionRecord[]>(() => {
    const saved = localStorage.getItem('school_stock_transactions');
    return saved ? JSON.parse(saved) : [];
  });

  const [auditLogs, setAuditLogs] = useState<AuditRecord[]>(() => {
    const saved = localStorage.getItem('school_annual_audits');
    return saved ? JSON.parse(saved) : [];
  });

  // Modals State
  const [isAddAssetModalOpen, setIsAddAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetRecord | null>(null);
  const [isAddSupplyModalOpen, setIsAddSupplyModalOpen] = useState(false);
  const [isDispenseModalOpen, setIsDispenseModalOpen] = useState(false);
  const [selectedSupplyForDispense, setSelectedSupplyForDispense] = useState<SupplyRecord | null>(null);

  // Forms State
  const [assetForm, setAssetForm] = useState({
    asset_code: '',
    name: '',
    brand_model: '',
    serial_number: '',
    category: 'ครุภัณฑ์คอมพิวเตอร์',
    acquired_date: new Date().toISOString().split('T')[0],
    po_number: '',
    inspection_number: '',
    budget_source: 'เงินอุดหนุนรายหัวนักเรียน',
    unit_price: 0,
    location: 'อาคารเรียน 1',
    custodian_teacher_id: '',
    custodian_name: '',
    status: 'active' as 'active' | 'repair_needed' | 'disposed' | 'borrowed',
    remarks: ''
  });

  const [supplyForm, setSupplyForm] = useState({
    item_code: '',
    name: '',
    category: 'วัสดุสำนักงาน',
    unit: 'ชิ้น',
    quantity_received: 1,
    unit_price: 0,
    storage_location: 'ตู้เก็บพัสดุห้องธุรการ'
  });

  const [dispenseForm, setDispenseForm] = useState({
    quantity: 1,
    requester_id: '',
    requester_name: '',
    department: 'กลุ่มบริหารงานวิชาการ',
    note: ''
  });

  // บันทึกลง localStorage เสมอเพื่อเป็น Local Cache
  useEffect(() => {
    localStorage.setItem('school_asset_registry', JSON.stringify(assets));
  }, [assets]);

  useEffect(() => {
    localStorage.setItem('school_supplies_inventory', JSON.stringify(supplies));
  }, [supplies]);

  useEffect(() => {
    localStorage.setItem('school_stock_transactions', JSON.stringify(transactions));
  }, [transactions]);

  useEffect(() => {
    localStorage.setItem('school_annual_audits', JSON.stringify(auditLogs));
  }, [auditLogs]);

  // ดึงข้อมูลจริงจาก Supabase เมื่อเริ่มต้นระบบ
  const fetchAllFromSupabase = async () => {
    setIsLoading(true);
    try {
      const [assetsRes, suppliesRes, txsRes, auditsRes] = await Promise.all([
        supabase.from('asset_registry').select('*').order('created_at', { ascending: false }),
        supabase.from('supplies_inventory').select('*').order('created_at', { ascending: false }),
        supabase.from('stock_transactions').select('*').order('transaction_date', { ascending: false }),
        supabase.from('annual_audits').select('*').order('scanned_at', { ascending: false })
      ]);

      if (assetsRes.data && assetsRes.data.length > 0) {
        setAssets(assetsRes.data as AssetRecord[]);
      }
      if (suppliesRes.data && suppliesRes.data.length > 0) {
        setSupplies(suppliesRes.data as SupplyRecord[]);
      }
      if (txsRes.data && txsRes.data.length > 0) {
        setTransactions(txsRes.data as StockTransactionRecord[]);
      }
      if (auditsRes.data && auditsRes.data.length > 0) {
        setAuditLogs(auditsRes.data as AuditRecord[]);
      }
    } catch (err) {
      console.warn('Working in resilient offline mode with local cache:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAllFromSupabase();
  }, []);

  // Handler: เพิ่มหรือแก้ไขครุภัณฑ์
  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetForm.name.trim()) return;

    const nextSeq = String(assets.length + 1).padStart(4, '0');
    const asset_code = assetForm.asset_code.trim() || `7110-001-${nextSeq}/2569`;

    let custodianName = assetForm.custodian_name;
    if (assetForm.custodian_teacher_id) {
      const t = effectiveTeachers.find(x => x.id === assetForm.custodian_teacher_id);
      if (t) custodianName = `${t.prefix || ''}${t.first_name} ${t.last_name}`.trim();
    }
    if (!custodianName) custodianName = 'ครูผู้รับผิดชอบ';

    if (editingAsset) {
      // แก้ไขรายการเดิม
      const updated = assets.map(a => {
        if (a.id === editingAsset.id) {
          return {
            ...a,
            asset_code,
            name: assetForm.name,
            brand_model: assetForm.brand_model,
            serial_number: assetForm.serial_number,
            category: assetForm.category,
            acquired_date: assetForm.acquired_date,
            po_number: assetForm.po_number,
            inspection_number: assetForm.inspection_number,
            budget_source: assetForm.budget_source,
            unit_price: Number(assetForm.unit_price) || 0,
            location: assetForm.location,
            custodian_teacher_id: assetForm.custodian_teacher_id || undefined,
            custodian_name: custodianName,
            status: assetForm.status,
            remarks: assetForm.remarks
          };
        }
        return a;
      });

      setAssets(updated);
      setEditingAsset(null);
      setIsAddAssetModalOpen(false);

      try {
        await supabase.from('asset_registry').update({
          asset_code,
          name: assetForm.name,
          brand_model: assetForm.brand_model,
          serial_number: assetForm.serial_number,
          category: assetForm.category,
          acquired_date: assetForm.acquired_date,
          po_number: assetForm.po_number,
          inspection_number: assetForm.inspection_number,
          budget_source: assetForm.budget_source,
          unit_price: Number(assetForm.unit_price) || 0,
          location: assetForm.location,
          custodian_teacher_id: assetForm.custodian_teacher_id || null,
          custodian_name: custodianName,
          status: assetForm.status,
          remarks: assetForm.remarks
        }).eq('id', editingAsset.id);
      } catch (err) {
        console.warn('Supabase sync warning:', err);
      }

      alert(`อัปเดตข้อมูลครุภัณฑ์รหัส ${asset_code} เรียบร้อยแล้ว`);
    } else {
      // เพิ่มรายการใหม่
      const newRecord: AssetRecord = {
        id: `ast-${Date.now()}`,
        asset_code,
        name: assetForm.name,
        brand_model: assetForm.brand_model,
        serial_number: assetForm.serial_number,
        category: assetForm.category,
        acquired_date: assetForm.acquired_date,
        po_number: assetForm.po_number,
        inspection_number: assetForm.inspection_number,
        budget_source: assetForm.budget_source,
        unit_price: Number(assetForm.unit_price) || 0,
        quantity: 1,
        location: assetForm.location,
        custodian_teacher_id: assetForm.custodian_teacher_id || undefined,
        custodian_name: custodianName,
        status: assetForm.status,
        remarks: assetForm.remarks
      };

      setAssets([newRecord, ...assets]);
      setIsAddAssetModalOpen(false);

      try {
        await supabase.from('asset_registry').insert([{
          asset_code,
          name: assetForm.name,
          brand_model: assetForm.brand_model,
          serial_number: assetForm.serial_number,
          category: assetForm.category,
          acquired_date: assetForm.acquired_date,
          po_number: assetForm.po_number,
          inspection_number: assetForm.inspection_number,
          budget_source: assetForm.budget_source,
          unit_price: Number(assetForm.unit_price) || 0,
          quantity: 1,
          location: assetForm.location,
          custodian_teacher_id: assetForm.custodian_teacher_id || null,
          custodian_name: custodianName,
          status: assetForm.status,
          remarks: assetForm.remarks
        }]);
      } catch (err) {
        console.warn('Supabase sync warning:', err);
      }

      alert(`ลงทะเบียนครุภัณฑ์สำเร็จ รหัส: ${asset_code}`);
    }
  };

  // Handler: ลบครุภัณฑ์
  const handleDeleteAsset = async (asset: AssetRecord) => {
    if (!confirm(`ต้องการลบครุภัณฑ์ [${asset.asset_code}] ${asset.name} ออกจากระบบหรือไม่?`)) return;

    setAssets(assets.filter(a => a.id !== asset.id));

    try {
      await supabase.from('asset_registry').delete().eq('id', asset.id);
    } catch (err) {
      console.warn('Supabase sync warning:', err);
    }

    alert('ลบรายการเรียบร้อยแล้ว');
  };

  // Handler: เพิ่มวัสดุใหม่
  const handleSaveSupply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplyForm.name.trim()) return;

    const nextSeq = String(supplies.length + 1).padStart(3, '0');
    const item_code = supplyForm.item_code.trim() || `SUP-2569-${nextSeq}`;
    const qty = Number(supplyForm.quantity_received) || 0;
    const price = Number(supplyForm.unit_price) || 0;

    const newRecord: SupplyRecord = {
      id: `sup-${Date.now()}`,
      item_code,
      name: supplyForm.name,
      category: supplyForm.category,
      unit: supplyForm.unit,
      quantity_received: qty,
      quantity_dispensed: 0,
      quantity_remaining: qty,
      unit_price: price,
      total_value: qty * price,
      storage_location: supplyForm.storage_location,
      last_restocked_date: new Date().toISOString().split('T')[0]
    };

    setSupplies([newRecord, ...supplies]);
    setIsAddSupplyModalOpen(false);

    try {
      await supabase.from('supplies_inventory').insert([{
        item_code,
        name: supplyForm.name,
        category: supplyForm.category,
        unit: supplyForm.unit,
        quantity_received: qty,
        quantity_dispensed: 0,
        quantity_remaining: qty,
        unit_price: price,
        total_value: qty * price,
        storage_location: supplyForm.storage_location,
        last_restocked_date: new Date().toISOString().split('T')[0]
      }]);
    } catch (err) {
      console.warn('Supabase sync warning:', err);
    }

    alert(`บันทึกรับเข้าวัสดุสำเร็จ รหัส: ${item_code}`);
  };

  // Handler: เบิกจ่ายวัสดุสิ้นเปลือง
  const handleDispenseSupply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplyForDispense) return;

    const qty = Number(dispenseForm.quantity) || 0;
    if (qty <= 0) {
      alert('กรุณาระบุจำนวนที่ต้องการเบิก');
      return;
    }

    if (qty > selectedSupplyForDispense.quantity_remaining) {
      alert(`จำนวนคงเหลือไม่พอ (คงเหลือเพียง ${selectedSupplyForDispense.quantity_remaining} ${selectedSupplyForDispense.unit})`);
      return;
    }

    let reqName = dispenseForm.requester_name;
    if (dispenseForm.requester_id) {
      const t = effectiveTeachers.find(x => x.id === dispenseForm.requester_id);
      if (t) reqName = `${t.prefix || ''}${t.first_name} ${t.last_name}`.trim();
    }
    if (!reqName) reqName = 'ครูผู้ขอเบิก';

    // 1. Optimistic Update ใน supplies
    const updated = supplies.map(s => {
      if (s.id === selectedSupplyForDispense.id) {
        const newDispensed = s.quantity_dispensed + qty;
        const newRemaining = s.quantity_received - newDispensed;
        return {
          ...s,
          quantity_dispensed: newDispensed,
          quantity_remaining: newRemaining,
          total_value: newRemaining * s.unit_price
        };
      }
      return s;
    });
    setSupplies(updated);

    // 2. สร้าง Transaction Log
    const newTx: StockTransactionRecord = {
      id: `tx-${Date.now()}`,
      item_type: 'SUPPLY',
      item_id: selectedSupplyForDispense.id,
      item_name: selectedSupplyForDispense.name,
      item_code: selectedSupplyForDispense.item_code,
      transaction_type: 'DISBURSE',
      quantity: qty,
      requester_id: dispenseForm.requester_id || undefined,
      requester_name: reqName,
      department: dispenseForm.department,
      transaction_date: new Date().toISOString(),
      remarks: dispenseForm.note
    };
    setTransactions([newTx, ...transactions]);
    setIsDispenseModalOpen(false);

    // 3. Persist to Supabase
    try {
      const newDispensed = selectedSupplyForDispense.quantity_dispensed + qty;
      const newRemaining = selectedSupplyForDispense.quantity_received - newDispensed;

      await supabase.from('supplies_inventory').update({
        quantity_dispensed: newDispensed,
        quantity_remaining: newRemaining,
        total_value: newRemaining * selectedSupplyForDispense.unit_price
      }).eq('id', selectedSupplyForDispense.id);

      await supabase.from('stock_transactions').insert([{
        item_type: 'SUPPLY',
        item_id: selectedSupplyForDispense.id,
        transaction_type: 'DISBURSE',
        quantity: qty,
        requester_id: dispenseForm.requester_id || null,
        transaction_date: new Date().toISOString(),
        remarks: `[ผู้เบิก: ${reqName} - ${dispenseForm.department}] ${dispenseForm.note || ''}`.trim()
      }]);
    } catch (err) {
      console.warn('Supabase sync warning:', err);
    }

    alert(`บันทึกการเบิก ${selectedSupplyForDispense.name} จำนวน ${qty} ${selectedSupplyForDispense.unit} เรียบร้อยแล้ว`);
  };

  // Handler: พิมพ์สติกเกอร์ QR Code ครุภัณฑ์
  const handlePrintAssetStickers = (assetList: AssetRecord[]) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>สติกเกอร์รหัสครุภัณฑ์โรงเรียนบ้านควนโคกยา</title>
        <style>
          @page { size: A4; margin: 10mm; }
          body { font-family: 'Sarabun', sans-serif; margin: 0; padding: 0; }
          .sticker-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; }
          .sticker { 
            border: 2px solid #000; 
            border-radius: 8px; 
            padding: 12px; 
            display: flex; 
            gap: 12px; 
            align-items: center;
            background: #fff;
            page-break-inside: avoid;
          }
          .qr-box { 
            width: 70px; 
            height: 70px; 
            border: 1px dashed #666; 
            display: flex; 
            flex-direction: column;
            align-items: center; 
            justify-content: center; 
            font-size: 8px;
            text-align: center;
          }
          .info { flex: 1; font-size: 11px; line-height: 1.4; }
          .title { font-weight: bold; font-size: 12px; border-bottom: 1px solid #ccc; padding-bottom: 2px; margin-bottom: 4px; }
          .code { font-weight: bold; font-family: monospace; font-size: 13px; color: #000; }
          @media print {
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="no-print" style="background: #2563eb; color: #fff; padding: 12px; text-align: center; font-size: 14px; font-weight: bold;">
          กด Ctrl + P หรือ Cmd + P เพื่อพิมพ์สติกเกอร์รหัสครุภัณฑ์ (รองรับกระดาษสติกเกอร์ A4 แบ่ง 2 แถว)
        </div>
        <div class="sticker-grid" style="margin-top: 15px;">
          ${assetList.map(a => `
            <div class="sticker">
              <div class="qr-box">
                <img src="https://api.qrserver.com/v1/create-qr-code/?size=65x65&data=${encodeURIComponent(a.asset_code)}" alt="QR" width="65" height="65" />
              </div>
              <div class="info">
                <div class="title">ทรัพย์สินทางราชการ รร.บ้านควนโคกยา</div>
                <div><b>รหัส:</b> <span class="code">${a.asset_code}</span></div>
                <div><b>รายการ:</b> ${a.name}</div>
                <div><b>ยี่ห้อ/รุ่น:</b> ${a.brand_model || '-'}</div>
                <div><b>สถานที่:</b> ${a.location}</div>
                <div><b>ผู้ดูแล:</b> ${a.custodian_name}</div>
              </div>
            </div>
          `).join('')}
        </div>
      </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
  };

  // Filtered lists
  const filteredAssets = assets.filter(a => {
    const matchSearch = a.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                        a.asset_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        a.custodian_name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchCat = selectedCategory === 'all' || a.category === selectedCategory;
    const matchStatus = selectedStatus === 'all' || a.status === selectedStatus;
    return matchSearch && matchCat && matchStatus;
  });

  const filteredSupplies = supplies.filter(s => {
    const matchSearch = s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                        s.item_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        s.storage_location.toLowerCase().includes(searchTerm.toLowerCase());
    const matchCat = selectedCategory === 'all' || s.category === selectedCategory;
    return matchSearch && matchCat;
  });

  // สถิติสรุป
  const totalAssetValue = assets.reduce((sum, a) => sum + (Number(a.unit_price) * Number(a.quantity || 1)), 0);
  const totalActiveAssets = assets.filter(a => a.status === 'active').length;
  const totalRepairAssets = assets.filter(a => a.status === 'repair_needed').length;
  const totalBorrowedAssets = assets.filter(a => a.status === 'borrowed').length;

  const totalSuppliesValue = supplies.reduce((sum, s) => sum + Number(s.total_value || 0), 0);
  const lowStockCount = supplies.filter(s => s.quantity_remaining <= 5).length;

  return (
    <div className="space-y-6">
      {/* 1. Master Tab Bar & Header Toolbar */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-black text-slate-800">
              🏷️ ระบบบริหารงานพัสดุและครุภัณฑ์สถานศึกษา
            </h2>
            {isLoading && (
              <RefreshCw size={14} className="animate-spin text-emerald-600" />
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            โรงเรียนบ้านควนโคกยา สพป.พัทลุง เขต 2 (ตรงตาม พ.ร.บ. พัสดุฯ 2560 และหนังสือสั่งการ สพฐ. ศธ 04002/ว 4541)
          </p>
        </div>

        {/* 5 Main Tabs */}
        <div className="flex flex-wrap items-center bg-slate-100 p-1.5 rounded-2xl gap-1 text-xs font-bold">
          <button
            onClick={() => { setActiveTab('assets'); setSelectedCategory('all'); }}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer ${
              activeTab === 'assets' 
                ? 'bg-white text-emerald-700 shadow-sm' 
                : 'text-slate-600 hover:text-slate-800'
            }`}
          >
            <Tag size={15} />
            <span>ครุภัณฑ์ ({assets.length})</span>
          </button>

          <button
            onClick={() => { setActiveTab('supplies'); setSelectedCategory('all'); }}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer ${
              activeTab === 'supplies' 
                ? 'bg-white text-blue-700 shadow-sm' 
                : 'text-slate-600 hover:text-slate-800'
            }`}
          >
            <Package size={15} />
            <span>คลังวัสดุ ({supplies.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('requisitions')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer ${
              activeTab === 'requisitions' 
                ? 'bg-white text-amber-700 shadow-sm' 
                : 'text-slate-600 hover:text-slate-800'
            }`}
          >
            <ClipboardList size={15} />
            <span>เบิกจ่าย/ยืมคืน ({transactions.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('depreciation')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer ${
              activeTab === 'depreciation' 
                ? 'bg-white text-purple-700 shadow-sm' 
                : 'text-slate-600 hover:text-slate-800'
            }`}
          >
            <Calculator size={15} />
            <span>ค่าเสื่อม สพฐ. 2569</span>
          </button>

          <button
            onClick={() => setActiveTab('audits')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer ${
              activeTab === 'audits' 
                ? 'bg-white text-indigo-700 shadow-sm' 
                : 'text-slate-600 hover:text-slate-800'
            }`}
          >
            <ShieldCheck size={15} />
            <span>ตรวจนับประจำปี</span>
          </button>
        </div>
      </div>

      {/* 2. Subview: Requisitions & Lending Tab */}
      {activeTab === 'requisitions' && (
        <RequisitionsLendingTab
          transactions={transactions}
          onTransactionsChange={setTransactions}
          assets={assets}
          onAssetsChange={setAssets}
          supplies={supplies}
          teachers={effectiveTeachers}
        />
      )}

      {/* 3. Subview: Depreciation Tab */}
      {activeTab === 'depreciation' && (
        <AssetDepreciationTab assets={assets} />
      )}

      {/* 4. Subview: Annual Audit Tab */}
      {activeTab === 'audits' && (
        <AnnualAuditTab
          assets={assets}
          onAssetsChange={setAssets}
          teachers={effectiveTeachers}
          auditLogs={auditLogs}
          onAuditLogsChange={setAuditLogs}
        />
      )}

      {/* 5. Subview: Assets Tab */}
      {activeTab === 'assets' && (
        <div className="space-y-6">
          {/* Stat Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="text-xs text-slate-500 font-bold mb-1">ครุภัณฑ์ทั้งหมด</div>
              <div className="text-2xl font-black text-slate-800">{assets.length} รายการ</div>
              <div className="text-[11px] text-slate-400 mt-1">มีรหัสคุมและสติกเกอร์พร้อม</div>
            </div>
            <div className="bg-emerald-50 p-5 rounded-2xl border border-emerald-200 shadow-sm">
              <div className="text-xs text-emerald-700 font-bold mb-1">ใช้งานได้ปกติ</div>
              <div className="text-2xl font-black text-emerald-800">{totalActiveAssets} รายการ</div>
              <div className="text-[11px] text-emerald-600 mt-1">พร้อมใช้งาน 100%</div>
            </div>
            <div className="bg-amber-50 p-5 rounded-2xl border border-amber-200 shadow-sm">
              <div className="text-xs text-amber-700 font-bold mb-1">ชำรุด / กำลังยืม</div>
              <div className="text-2xl font-black text-amber-800">
                {totalRepairAssets + totalBorrowedAssets} รายการ
              </div>
              <div className="text-[11px] text-amber-600 mt-1">ชำรุด {totalRepairAssets} | ยืม {totalBorrowedAssets}</div>
            </div>
            <div className="bg-blue-50 p-5 rounded-2xl border border-blue-200 shadow-sm">
              <div className="text-xs text-blue-700 font-bold mb-1">มูลค่าครุภัณฑ์รวม</div>
              <div className="text-2xl font-black text-blue-800">฿{totalAssetValue.toLocaleString('th-TH')}</div>
              <div className="text-[11px] text-blue-600 mt-1">ยอดประเมินตามราคาทุน</div>
            </div>
          </div>

          {/* Search & Actions Filter Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="flex flex-1 items-center gap-3 w-full">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type="text"
                  placeholder="ค้นหาชื่อครุภัณฑ์, รหัส, ผู้ดูแล..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none"
              >
                <option value="all">ทุกสถานะ</option>
                <option value="active">ปกติ/พร้อมใช้งาน</option>
                <option value="borrowed">กำลังถูกยืม</option>
                <option value="repair_needed">ชำรุดรอซ่อม</option>
                <option value="disposed">จำหน่ายแล้ว</option>
              </select>
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto">
              <button
                onClick={() => handlePrintAssetStickers(filteredAssets)}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all cursor-pointer"
                title="พิมพ์สติกเกอร์รหัสครุภัณฑ์และ QR Code ติดบนตัวทรัพย์สิน"
              >
                <QrCode size={16} />
                <span>พิมพ์สติกเกอร์ QR Code</span>
              </button>

              <button
                onClick={() => {
                  const nextSeq = String(assets.length + 1).padStart(4, '0');
                  setEditingAsset(null);
                  setAssetForm({
                    asset_code: `7110-001-${nextSeq}/2569`,
                    name: '',
                    brand_model: '',
                    serial_number: '',
                    category: 'ครุภัณฑ์คอมพิวเตอร์',
                    acquired_date: new Date().toISOString().split('T')[0],
                    po_number: '',
                    inspection_number: '',
                    budget_source: 'เงินอุดหนุนรายหัวนักเรียน',
                    unit_price: 0,
                    location: 'ห้องคอมพิวเตอร์ 1',
                    custodian_teacher_id: '',
                    custodian_name: '',
                    status: 'active',
                    remarks: ''
                  });
                  setIsAddAssetModalOpen(true);
                }}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer whitespace-nowrap"
              >
                <Plus size={16} />
                <span>ลงทะเบียนครุภัณฑ์</span>
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-100">
                  <tr>
                    <th className="p-3.5 text-center w-12">#</th>
                    <th className="p-3.5">รหัสครุภัณฑ์</th>
                    <th className="p-3.5">รายการ / ยี่ห้อรุ่น</th>
                    <th className="p-3.5">หมวดหมู่</th>
                    <th className="p-3.5">สถานที่ติดตั้ง</th>
                    <th className="p-3.5">ผู้ดูแลรับผิดชอบ</th>
                    <th className="p-3.5 text-right">ราคาต่อหน่วย</th>
                    <th className="p-3.5 text-center">สถานะ</th>
                    <th className="p-3.5 text-center">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAssets.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400">
                        ไม่พบข้อมูลครุภัณฑ์ตามเงื่อนไขที่ค้นหา
                      </td>
                    </tr>
                  ) : (
                    filteredAssets.map((a, idx) => (
                      <tr key={a.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="p-3.5 text-center text-slate-400 font-bold">{idx + 1}</td>
                        <td className="p-3.5 font-mono font-bold text-blue-700">
                          {a.asset_code}
                        </td>
                        <td className="p-3.5 font-bold text-slate-800">
                          <div>{a.name}</div>
                          {a.brand_model && (
                            <div className="text-[11px] font-normal text-slate-500">
                              {a.brand_model} {a.serial_number && a.serial_number !== '-' ? `(S/N: ${a.serial_number})` : ''}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-600">{a.category}</td>
                        <td className="p-3.5 text-slate-600">
                          <div className="flex items-center gap-1">
                            <Building size={12} className="text-slate-400" />
                            <span>{a.location}</span>
                          </div>
                        </td>
                        <td className="p-3.5 text-slate-700 font-medium">
                          <div className="flex items-center gap-1">
                            <User size={12} className="text-slate-400" />
                            <span>{a.custodian_name}</span>
                          </div>
                        </td>
                        <td className="p-3.5 text-right font-bold text-slate-800">
                          ฿{Number(a.unit_price).toLocaleString('th-TH')}
                        </td>
                        <td className="p-3.5 text-center">
                          {a.status === 'active' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 size={11} /> พร้อมใช้งาน
                            </span>
                          )}
                          {a.status === 'borrowed' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              <Clock size={11} /> กำลังถูกยืม
                            </span>
                          )}
                          {a.status === 'repair_needed' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                              <AlertTriangle size={11} /> ชำรุดรอซ่อม
                            </span>
                          )}
                          {a.status === 'disposed' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                              จำหน่ายแล้ว
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => {
                                setEditingAsset(a);
                                setAssetForm({
                                  asset_code: a.asset_code,
                                  name: a.name,
                                  brand_model: a.brand_model || '',
                                  serial_number: a.serial_number || '',
                                  category: a.category,
                                  acquired_date: a.acquired_date,
                                  po_number: a.po_number || '',
                                  inspection_number: a.inspection_number || '',
                                  budget_source: a.budget_source || 'เงินอุดหนุนรายหัวนักเรียน',
                                  unit_price: a.unit_price,
                                  location: a.location,
                                  custodian_teacher_id: a.custodian_teacher_id || '',
                                  custodian_name: a.custodian_name,
                                  status: a.status,
                                  remarks: a.remarks || ''
                                });
                                setIsAddAssetModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition-colors"
                              title="แก้ไขรายการ"
                            >
                              <Edit size={13} />
                            </button>
                            <button
                              onClick={() => handlePrintAssetStickers([a])}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition-colors"
                              title="พิมพ์สติกเกอร์รายการนี้"
                            >
                              <QrCode size={13} />
                            </button>
                            <button
                              onClick={() => handleDeleteAsset(a)}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer transition-colors"
                              title="ลบรายการ"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 6. Subview: Supplies Tab */}
      {activeTab === 'supplies' && (
        <div className="space-y-6">
          {/* Stat Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="text-xs text-slate-500 font-bold mb-1">รายการวัสดุในคลัง</div>
              <div className="text-2xl font-black text-slate-800">{supplies.length} รายการ</div>
              <div className="text-[11px] text-slate-400 mt-1">วัสดุสิ้นเปลืองทั้งหมด</div>
            </div>
            <div className="bg-blue-50 p-5 rounded-2xl border border-blue-200 shadow-sm">
              <div className="text-xs text-blue-700 font-bold mb-1">มูลค่าคงคลังรวม</div>
              <div className="text-2xl font-black text-blue-800">฿{totalSuppliesValue.toLocaleString('th-TH')}</div>
              <div className="text-[11px] text-blue-600 mt-1">ตามยอดคงเหลือจริง</div>
            </div>
            <div className="bg-amber-50 p-5 rounded-2xl border border-amber-200 shadow-sm">
              <div className="text-xs text-amber-700 font-bold mb-1">พัสดุใกล้หมด (≤ 5)</div>
              <div className="text-2xl font-black text-amber-800">{lowStockCount} รายการ</div>
              <div className="text-[11px] text-amber-600 mt-1">ควรตั้งงบประมาณขอซื้อเพิ่ม</div>
            </div>
            <div className="bg-purple-50 p-5 rounded-2xl border border-purple-200 shadow-sm">
              <div className="text-xs text-purple-700 font-bold mb-1">ระบบเบิกจ่าย</div>
              <div className="text-2xl font-black text-purple-800">ตัดสต็อกอัตโนมัติ</div>
              <div className="text-[11px] text-purple-600 mt-1">คุมยอดคงเหลือเรียลไทม์</div>
            </div>
          </div>

          {/* Search & Actions Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input
                type="text"
                placeholder="ค้นหาชื่อวัสดุ, รหัส, สถานที่จัดเก็บ..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              onClick={() => {
                const nextSeq = String(supplies.length + 1).padStart(3, '0');
                setSupplyForm({
                  item_code: `SUP-2569-${nextSeq}`,
                  name: '',
                  category: 'วัสดุสำนักงาน',
                  unit: 'ชิ้น',
                  quantity_received: 1,
                  unit_price: 0,
                  storage_location: 'ตู้เก็บพัสดุห้องธุรการ'
                });
                setIsAddSupplyModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus size={16} />
              <span>รับเข้าวัสดุ</span>
            </button>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-100">
                  <tr>
                    <th className="p-3.5 text-center w-12">#</th>
                    <th className="p-3.5">รหัสวัสดุ</th>
                    <th className="p-3.5">ชื่อวัสดุ / รายการ</th>
                    <th className="p-3.5">หมวดหมู่</th>
                    <th className="p-3.5 text-center">รับเข้าสะสม</th>
                    <th className="p-3.5 text-center">จ่ายออก</th>
                    <th className="p-3.5 text-center">คงเหลือในคลัง</th>
                    <th className="p-3.5 text-right">ราคา/หน่วย</th>
                    <th className="p-3.5 text-right">มูลค่าคงเหลือ</th>
                    <th className="p-3.5">ที่เก็บพัสดุ</th>
                    <th className="p-3.5 text-center">เบิกจ่าย</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSupplies.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="p-8 text-center text-slate-400">
                        ไม่พบข้อมูลวัสดุสิ้นเปลือง
                      </td>
                    </tr>
                  ) : (
                    filteredSupplies.map((s, idx) => (
                      <tr key={s.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="p-3.5 text-center text-slate-400 font-bold">{idx + 1}</td>
                        <td className="p-3.5 font-mono font-bold text-blue-700">{s.item_code}</td>
                        <td className="p-3.5 font-bold text-slate-800">{s.name}</td>
                        <td className="p-3.5 text-slate-600">{s.category}</td>
                        <td className="p-3.5 text-center font-bold text-slate-600">{s.quantity_received} {s.unit}</td>
                        <td className="p-3.5 text-center font-bold text-amber-700">{s.quantity_dispensed} {s.unit}</td>
                        <td className="p-3.5 text-center">
                          <span className={`px-2 py-0.5 rounded font-bold ${
                            s.quantity_remaining <= 5 
                              ? 'bg-rose-100 text-rose-700' 
                              : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {s.quantity_remaining} {s.unit}
                          </span>
                        </td>
                        <td className="p-3.5 text-right text-slate-600">฿{Number(s.unit_price).toLocaleString()}</td>
                        <td className="p-3.5 text-right font-bold text-slate-800">฿{Number(s.total_value).toLocaleString()}</td>
                        <td className="p-3.5 text-slate-600">{s.storage_location}</td>
                        <td className="p-3.5 text-center">
                          <button
                            onClick={() => {
                              setSelectedSupplyForDispense(s);
                              setDispenseForm({ 
                                quantity: 1, 
                                requester_id: '',
                                requester_name: '', 
                                department: 'กลุ่มบริหารงานวิชาการ', 
                                note: '' 
                              });
                              setIsDispenseModalOpen(true);
                            }}
                            disabled={s.quantity_remaining <= 0}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-[11px] transition-colors cursor-pointer disabled:opacity-40"
                          >
                            เบิกจ่าย
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: เพิ่ม/แก้ไข ครุภัณฑ์ */}
      {isAddAssetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-100 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-800 text-base">
                {editingAsset ? '✏️ แก้ไขข้อมูลครุภัณฑ์' : '🏷️ ลงทะเบียนคุมครุภัณฑ์ใหม่'}
              </h3>
              <button onClick={() => setIsAddAssetModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveAsset} className="space-y-4 text-xs">
              {/* กำหนดรหัสครุภัณฑ์ & ตัวอักษรนำหน้า */}
              <div className="space-y-2 p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-emerald-900 text-xs">รหัสครุภัณฑ์ (Asset Code) *</label>
                  <span className="text-[10px] text-emerald-600 font-medium">แก้ไขตัวอักษรหรือตัวเลขได้อิสระ</span>
                </div>

                {/* Quick Prefix Selectors */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="text-slate-500 font-bold">ตัวเลือกมาตรฐาน:</span>
                  {[
                    { label: '7110- (คอมพิวเตอร์)', prefix: '7110-001-' },
                    { label: '7440- (สำนักงาน)', prefix: '7440-001-' },
                    { label: 'ครุ-2569- (ทั่วไป)', prefix: 'ครุ-2569-' },
                    { label: 'คคย-ครุ- (รหัส รร.)', prefix: 'คคย-ครุ-2569/' }
                  ].map(p => {
                    const nextSeq = String(assets.length + 1).padStart(4, '0');
                    return (
                      <button
                        key={p.prefix}
                        type="button"
                        onClick={() => {
                          setAssetForm(prev => ({
                            ...prev,
                            asset_code: p.prefix.endsWith('/') ? `${p.prefix}${nextSeq}` : `${p.prefix}${nextSeq}/2569`
                          }));
                        }}
                        className="px-2 py-0.5 rounded-md bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold cursor-pointer transition-colors"
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="text"
                  required
                  placeholder="เช่น 7110-001-0001/2569, ครุ-2569-0001"
                  value={assetForm.asset_code}
                  onChange={(e) => setAssetForm({ ...assetForm, asset_code: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white font-mono font-bold text-emerald-800 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ชื่อครุภัณฑ์ *</label>
                <input
                  type="text"
                  required
                  placeholder="เช่น เครื่องปรับอากาศ ขนาด 18,000 BTU, คอมพิวเตอร์ All-in-One"
                  value={assetForm.name}
                  onChange={(e) => setAssetForm({ ...assetForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ยี่ห้อ / รุ่น</label>
                  <input
                    type="text"
                    placeholder="เช่น Daikin Inverter FTKM18"
                    value={assetForm.brand_model}
                    onChange={(e) => setAssetForm({ ...assetForm, brand_model: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">หมายเลขเครื่อง (Serial No.)</label>
                  <input
                    type="text"
                    placeholder="เช่น SN-2026-9901"
                    value={assetForm.serial_number}
                    onChange={(e) => setAssetForm({ ...assetForm, serial_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">หมวดหมู่</label>
                  <select
                    value={assetForm.category}
                    onChange={(e) => setAssetForm({ ...assetForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    <option value="ครุภัณฑ์คอมพิวเตอร์">ครุภัณฑ์คอมพิวเตอร์</option>
                    <option value="ครุภัณฑ์สำนักงาน">ครุภัณฑ์สำนักงาน</option>
                    <option value="ครุภัณฑ์การศึกษา">ครุภัณฑ์การศึกษา</option>
                    <option value="ครุภัณฑ์วิทยาศาสตร์และการแพทย์">ครุภัณฑ์วิทยาศาสตร์</option>
                    <option value="ครุภัณฑ์ยานพาหนะและขนส่ง">ครุภัณฑ์ยานพาหนะ</option>
                    <option value="ครุภัณฑ์ไฟฟ้าและวิทยุ">ครุภัณฑ์ไฟฟ้าและวิทยุ</option>
                    <option value="ครุภัณฑ์งานบ้านงานครัว">ครุภัณฑ์งานบ้านงานครัว</option>
                    <option value="ครุภัณฑ์กีฬา">ครุภัณฑ์กีฬา</option>
                    <option value="อาคารถาวร">อาคารถาวร</option>
                    <option value="สิ่งก่อสร้าง">สิ่งก่อสร้าง</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ราคาต่อหน่วย (บาท)</label>
                  <input
                    type="number"
                    value={assetForm.unit_price}
                    onChange={(e) => setAssetForm({ ...assetForm, unit_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">สถานที่ติดตั้ง / จัดวาง</label>
                  <input
                    type="text"
                    value={assetForm.location}
                    onChange={(e) => setAssetForm({ ...assetForm, location: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ผู้ดูแลรับผิดชอบ (14 ท่าน)</label>
                  <select
                    value={assetForm.custodian_teacher_id}
                    onChange={(e) => {
                      const t = effectiveTeachers.find(x => x.id === e.target.value);
                      const name = t ? `${t.prefix || ''}${t.first_name} ${t.last_name}`.trim() : '';
                      setAssetForm({ ...assetForm, custodian_teacher_id: e.target.value, custodian_name: name });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium"
                  >
                    <option value="">-- เลือกคุณครูผู้ดูแล --</option>
                    {effectiveTeachers.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.prefix || ''}{t.first_name} {t.last_name} ({t.position || t.department || 'ครู'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">สถานะครุภัณฑ์</label>
                <select
                  value={assetForm.status}
                  onChange={(e) => setAssetForm({ ...assetForm, status: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium"
                >
                  <option value="active">ปกติ / พร้อมใช้งาน</option>
                  <option value="borrowed">กำลังถูกยืมใช้งาน</option>
                  <option value="repair_needed">ชำรุดรอซ่อม</option>
                  <option value="disposed">จำหน่ายออกจากบัญชีแล้ว</option>
                </select>
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddAssetModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md"
                >
                  {editingAsset ? 'บันทึกการแก้ไข' : 'บันทึกลงทะเบียน'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: เพิ่มวัสดุ */}
      {isAddSupplyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-800 text-base">📦 บันทึกรับเข้าพัสดุ/วัสดุสิ้นเปลือง</h3>
              <button onClick={() => setIsAddSupplyModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveSupply} className="space-y-4 text-xs">
              <div className="space-y-2 p-3.5 bg-blue-50/70 border border-blue-200 rounded-2xl">
                <label className="block font-bold text-blue-900 text-xs">รหัสวัสดุ (Item Code) *</label>
                <input
                  type="text"
                  required
                  placeholder="เช่น SUP-2569-001, วสด-2569-001"
                  value={supplyForm.item_code}
                  onChange={(e) => setSupplyForm({ ...supplyForm, item_code: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-blue-300 bg-white font-mono font-bold text-blue-800"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ชื่อวัสดุ *</label>
                <input
                  type="text"
                  required
                  placeholder="เช่น กระดาษ A4 80 แกรม, ปากกาไวท์บอร์ด"
                  value={supplyForm.name}
                  onChange={(e) => setSupplyForm({ ...supplyForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">หมวดหมู่</label>
                  <select
                    value={supplyForm.category}
                    onChange={(e) => setSupplyForm({ ...supplyForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    <option value="วัสดุสำนักงาน">วัสดุสำนักงาน</option>
                    <option value="วัสดุการศึกษา">วัสดุการศึกษา</option>
                    <option value="วัสดุคอมพิวเตอร์">วัสดุคอมพิวเตอร์</option>
                    <option value="วัสดุไฟฟ้าและวิทยุ">วัสดุไฟฟ้าและวิทยุ</option>
                    <option value="วัสดุงานบ้านงานครัว">วัสดุงานบ้านงานครัว</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">หน่วยนับ</label>
                  <input
                    type="text"
                    placeholder="เช่น รีม, กล่อง, ด้าม"
                    value={supplyForm.unit}
                    onChange={(e) => setSupplyForm({ ...supplyForm, unit: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">จำนวนรับเข้า</label>
                  <input
                    type="number"
                    min="1"
                    value={supplyForm.quantity_received}
                    onChange={(e) => setSupplyForm({ ...supplyForm, quantity_received: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ราคาต่อหน่วย</label>
                  <input
                    type="number"
                    value={supplyForm.unit_price}
                    onChange={(e) => setSupplyForm({ ...supplyForm, unit_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-blue-700"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ที่เก็บพัสดุ</label>
                <input
                  type="text"
                  value={supplyForm.storage_location}
                  onChange={(e) => setSupplyForm({ ...supplyForm, storage_location: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddSupplyModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md"
                >
                  บันทึกรับเข้า
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: เบิกจ่ายวัสดุ */}
      {isDispenseModalOpen && selectedSupplyForDispense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-800 text-base">📤 บันทึกการเบิกจ่ายวัสดุ</h3>
              <button onClick={() => setIsDispenseModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                <X size={18} />
              </button>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs space-y-1">
              <div className="font-bold text-blue-900">{selectedSupplyForDispense.name}</div>
              <div className="text-blue-700">คงเหลือในคลัง: <b>{selectedSupplyForDispense.quantity_remaining} {selectedSupplyForDispense.unit}</b></div>
            </div>

            <form onSubmit={handleDispenseSupply} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">จำนวนที่ขอเบิก ({selectedSupplyForDispense.unit}) *</label>
                <input
                  type="number"
                  min="1"
                  max={selectedSupplyForDispense.quantity_remaining}
                  required
                  value={dispenseForm.quantity}
                  onChange={(e) => setDispenseForm({ ...dispenseForm, quantity: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-base text-blue-700"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">คุณครูผู้ขอเบิก (14 ท่าน) *</label>
                <select
                  required
                  value={dispenseForm.requester_id}
                  onChange={(e) => {
                    const t = effectiveTeachers.find(x => x.id === e.target.value);
                    const name = t ? `${t.prefix || ''}${t.first_name} ${t.last_name}`.trim() : '';
                    const dept = t?.department || dispenseForm.department;
                    setDispenseForm({ ...dispenseForm, requester_id: e.target.value, requester_name: name, department: dept });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium"
                >
                  <option value="">-- เลือกคุณครูผู้ขอเบิก --</option>
                  {effectiveTeachers.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.prefix || ''}{t.first_name} {t.last_name} ({t.position || t.department || 'ครู'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ฝ่าย / กลุ่มงาน</label>
                <input
                  type="text"
                  value={dispenseForm.department}
                  onChange={(e) => setDispenseForm({ ...dispenseForm, department: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">หมายเหตุ / นำไปใช้ในงาน</label>
                <input
                  type="text"
                  placeholder="เช่น ผลิตสื่อการสอน ป.1, จัดทำข้อสอบกลางภาค"
                  value={dispenseForm.note}
                  onChange={(e) => setDispenseForm({ ...dispenseForm, note: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsDispenseModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md"
                >
                  ยืนยันการเบิกจ่าย
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
