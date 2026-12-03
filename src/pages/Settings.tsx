import { useEffect, useState } from 'react';
import { supabase, getActiveSchoolProfile } from '../lib/supabase';
import { uploadToSupabase, uploadFileToDrive, deleteFromSupabase } from '../lib/storage';
import SignatureStudioModal from '../components/SignatureStudioModal';
import { getDefaultPositionForMode, normalizeDirectorMode } from '../lib/directorIdentity';
import type { DirectorPositionMode } from '../lib/directorIdentity';
import { getVercelBaseUrl, isValidPublicHttpUrl } from '../lib/telegramNotify';
import { 
  Save, 
  Loader2, 
  School, 
  CalendarDays, 
  UserCircle,
  ImageIcon,
  Upload,
  Send,
  Sparkles,
  Info,
  Database,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
  PenTool
} from 'lucide-react';

export default function Settings() {
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [settings, setSettings] = useState({
    school_name: '',
    school_address: '',
    director_name: '',
    director_position_mode: 'director' as DirectorPositionMode,
    director_position_label: '',
    acting_director_profile_id: '',
    current_academic_year: '2568',
    current_term: '1',
    school_logo_url: '',
    director_signature_url: '',
    phone_number: '',
    local_gov_name: '',
    line_channel_access_token: '',
    line_group_id: '',
    line_oa_link: '',
    is_line_enabled: true,
    telegram_bot_token: '',
    telegram_bot_username: '',
    telegram_group_id: '',
    telegram_group_link: '',
    telegram_group_id_central: '',
    telegram_group_id_proposal: '',
    gemini_api_key: '',
    ai_cowork_api_key: '',
    start_incoming_seq: 1,
    start_outgoing_seq: 1,
    start_memo_seq: 1,
    start_order_seq: 1,
    start_certificate_seq: 1,
    school_doc_prefix: 'ศธ 04225.016/',
    certificate_doc_prefix: '', // ค่าเริ่มต้นว่าง เพื่อให้เป็นรูปแบบ "เลข/ปี พ.ศ." เช่น 1/2569
    custom_sop: ''
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedSignature, setSelectedSignature] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sigPreviewUrl, setSigPreviewUrl] = useState<string | null>(null);
  const [isDirSigStudioOpen, setIsDirSigStudioOpen] = useState(false);
  const [showTelegramModal, setShowTelegramModal] = useState(false);
  const [staffProfiles, setStaffProfiles] = useState<any[]>([]);
  const [actingSourceType, setActingSourceType] = useState<'internal' | 'external'>('internal');
  const [originSchoolName, setOriginSchoolName] = useState('');

  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationStatus, setMigrationStatus] = useState('');
  const [migrationProgress, setMigrationProgress] = useState(0);

  // Database Health Check State
  const [dbHealthLoading, setDbHealthLoading] = useState(false);
  const [dbHealthResults, setDbHealthResults] = useState<{
    name: string;
    description: string;
    status: 'pending' | 'checking' | 'pass' | 'warning' | 'error';
    detail?: string;
  }[] | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    fetchSettings();
    fetchStaffProfiles();
  }, []);

  async function fetchStaffProfiles() {
    try {
      const { data } = await supabase
        .from('profiles')
        .select('id, display_name, email, role, signature_url, status, extra_permissions')
        .in('role', ['teacher', 'director'])
        .eq('status', 'active')
        .order('display_name');
      setStaffProfiles(data || []);
    } catch (err) {
      console.error('Error fetching staff profiles:', err);
    }
  }

  async function fetchSettings() {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('settings')
        .select('*')
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      if (data) {
        const [centralId, proposalId] = (data.telegram_group_id || '').split('|');
        const labelStr = data.director_position_label || '';
        const firstLine = labelStr.split(/\r?\n/)[0]?.trim() || '';
        if (firstLine.startsWith('ผู้อำนวยการ')) {
          setActingSourceType('external');
          setOriginSchoolName(firstLine.replace(/^ผู้อำนวยการ/, '').trim());
        } else {
          setActingSourceType('internal');
          setOriginSchoolName('');
        }
        setSettings({
          ...data,
          director_position_mode: normalizeDirectorMode(data.director_position_mode),
          director_position_label: labelStr,
          acting_director_profile_id: data.acting_director_profile_id || '',
          is_line_enabled: data.is_line_enabled ?? true,
          telegram_group_id_central: centralId || '',
          telegram_group_id_proposal: proposalId || '',
        });
        setPreviewUrl(data.school_logo_url);
        setSigPreviewUrl(data.director_signature_url);
      }
    } catch (err) {
      console.error('Error fetching settings:', err);
    } finally {
      setLoading(false);
    }
  }

  const handleMigrateOldFiles = async () => {
    if (!confirm('ยืนยันที่จะโอนย้ายไฟล์เอกสารที่เคยเกษียณผ่าน LINE ในอดีตเข้า Google Drive หรือไม่? (ระบบจะค้นหาและย้ายไฟล์ให้เฉพาะเอกสารที่เก็บอยู่ใน Supabase ชั่วคราว)')) return;
    setIsMigrating(true);
    setMigrationStatus('กำลังค้นหาเอกสารเก่า...');
    setMigrationProgress(0);

    try {
      // 1. ดึงรายการเอกสารรับ (incoming_docs) ที่เกษียณแล้ว (assigned)
      const { data: docs, error } = await supabase
        .from('incoming_docs')
        .select('id, doc_number, subject, file_url')
        .eq('status', 'assigned');

      if (error) throw error;

      // คัดกรองเฉพาะไฟล์ที่เป็น Supabase Storage
      const targetDocs = (docs || []).filter(doc => doc.file_url && doc.file_url.includes('supabase.co'));

      if (targetDocs.length === 0) {
        setMigrationStatus('🎉 ไม่พบไฟล์เอกสารค้างใน Supabase แล้ว! เอกสารทั้งหมดอยู่ใน Google Drive เรียบร้อยดีค่ะ');
        setIsMigrating(false);
        return;
      }

      let successCount = 0;
      for (let i = 0; i < targetDocs.length; i++) {
        const doc = targetDocs[i];
        setMigrationStatus(`[${i + 1}/${targetDocs.length}] กำลังย้ายเรื่อง: "${doc.subject.substring(0, 30)}..."`);
        
        try {
          // 1. Fetch file จาก Supabase
          const response = await fetch(doc.file_url);
          if (!response.ok) throw new Error('ดาวน์โหลดไฟล์จาก Supabase ล้มเหลว');
          const blob = await response.blob();

          // 2. สร้างอ็อบเจกต์ไฟล์
          const sanitized = doc.subject.replace(/[\/\\?%*:|"<>]/g, '-').slice(0, 50);
          const fileName = `${doc.doc_number}_เรื่อง_${sanitized}.pdf`;
          const file = new File([blob], fileName, { type: 'application/pdf' });

          // 3. ส่งเข้า Google Drive
          const gDriveUrl = await uploadFileToDrive(file, 'incoming', fileName.replace('.pdf', ''));
          
          // 4. อัปเดตใน Supabase Database
          const { error: updateErr } = await supabase
            .from('incoming_docs')
            .update({ file_url: gDriveUrl })
            .eq('id', doc.id);

          if (updateErr) throw updateErr;

          // 5. ลบไฟล์เดิมใน Supabase Storage
          const tempPath = doc.file_url.split('/').pop()?.split('?')[0];
          if (tempPath) {
            await deleteFromSupabase('temp_docs', tempPath);
          }

          successCount++;
        } catch (err: any) {
          console.error(`Failed to migrate doc ID ${doc.id}:`, err);
        }
        setMigrationProgress(Math.round(((i + 1) / targetDocs.length) * 100));
        // หน่วงเวลาเล็กน้อยเพื่อป้องกัน Google Apps Script Rate Limit / 504 Timeout
        await new Promise(resolve => setTimeout(resolve, 600));
      }

      setMigrationStatus(`✅ โอนย้ายไฟล์เอกสารเก่าสำเร็จ ${successCount} จากทั้งหมด ${targetDocs.length} รายการแล้วค่ะ 🌸`);
    } catch (err: any) {
      setMigrationStatus(`❌ เกิดข้อผิดพลาดในการโอนย้าย: ${err.message}`);
    } finally {
      setIsMigrating(false);
    }
  };

  const RECOMMENDED_SQL_FIX = `-- 🛠️ สคริปต์ซ่อมแซมและตั้งค่า Schema อัตโนมัติ (School Admin Multi-School)
-- คัดลอกไปรันใน Supabase SQL Editor เพื่อรองรับระบบอย่างสมบูรณ์

-- 1. สร้าง Unique Constraint สำหรับการนำเข้านักเรียนซ้ำตามปีการศึกษา
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'students_student_id_academic_year_key'
    ) THEN
        ALTER TABLE students ADD CONSTRAINT students_student_id_academic_year_key UNIQUE (student_id, academic_year);
    END IF;
END $$;

-- 2. สร้าง Buckets ใน Supabase Storage
INSERT INTO storage.buckets (id, name, public)
VALUES ('system', 'system', true)
ON CONFLICT (id) DO UPDATE SET public = true;

INSERT INTO storage.buckets (id, name, public)
VALUES ('temp_docs', 'temp_docs', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 3. กำหนดสิทธิ์ความปลอดภัย Storage RLS Policies
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public Access for system bucket') THEN
        CREATE POLICY "Public Access for system bucket" ON storage.objects FOR SELECT USING (bucket_id = 'system');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public Upload for system bucket') THEN
        CREATE POLICY "Public Upload for system bucket" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'system');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public Access for temp_docs bucket') THEN
        CREATE POLICY "Public Access for temp_docs bucket" ON storage.objects FOR SELECT USING (bucket_id = 'temp_docs');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public Upload for temp_docs bucket') THEN
        CREATE POLICY "Public Upload for temp_docs bucket" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'temp_docs');
    END IF;
END $$;

-- 4. สร้างตารางคำสั่งโรงเรียน (orders) หากยังไม่มี
CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number TEXT,
    subject TEXT,
    issuer TEXT,
    order_date DATE,
    content TEXT,
    sign_name TEXT,
    sign_position TEXT,
    committees JSONB DEFAULT '[]'::jsonb,
    legal_refs JSONB DEFAULT '[]'::jsonb,
    file_url TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);
`;

  const handleCopySql = () => {
    navigator.clipboard.writeText(RECOMMENDED_SQL_FIX);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 3000);
  };

  const handleRunDatabaseCheck = async () => {
    setDbHealthLoading(true);
    const checks: {
      name: string;
      description: string;
      status: 'pending' | 'checking' | 'pass' | 'warning' | 'error';
      detail?: string;
    }[] = [
      { name: 'ตารางการตั้งค่าระบบ (settings)', description: 'ตรวจสอบแถวข้อมูลการตั้งค่าโรงเรียน', status: 'checking' },
      { name: 'ตารางทะเบียนนักเรียน (students)', description: 'ตรวจสอบการเข้าถึงและการนับข้อมูลนักเรียน', status: 'checking' },
      { name: 'โครงสร้าง Constraint นักเรียน', description: 'ตรวจสอบความพร้อมของคอลัมน์ student_id และ academic_year', status: 'checking' },
      { name: 'ระบบงานสารบรรณ (4 ตารางหลัก)', description: 'ตรวจสอบ incoming_docs, outgoing_docs, memos, orders', status: 'checking' },
      { name: 'คลังจัดเก็บไฟล์ (Storage Buckets)', description: 'ตรวจสอบความพร้อมของ bucket system และ temp_docs', status: 'checking' },
    ];
    setDbHealthResults([...checks]);

    try {
      // 1. Check settings table
      const { data: setRes, error: setErr } = await supabase.from('settings').select('id, school_name').limit(1);
      if (setErr) {
        checks[0].status = 'error';
        checks[0].detail = `ข้อผิดพลาด: ${setErr.message}`;
      } else if (!setRes || setRes.length === 0) {
        checks[0].status = 'warning';
        checks[0].detail = 'ยังไม่มีแถวข้อมูลการตั้งค่าโรงเรียน (ระบบต้องการ 1 row)';
      } else {
        checks[0].status = 'pass';
        checks[0].detail = `พบข้อมูลโรงเรียน: ${setRes[0].school_name || 'พร้อมใช้งาน'}`;
      }
      setDbHealthResults([...checks]);

      // 2. Check students table
      const { count: stuCount, error: stuErr } = await supabase.from('students').select('*', { count: 'exact', head: true });
      if (stuErr) {
        checks[1].status = 'error';
        checks[1].detail = `เข้าถึงตารางไม่ได้: ${stuErr.message}`;
      } else {
        checks[1].status = 'pass';
        checks[1].detail = `เชื่อมต่อสำเร็จ (พบข้อมูลนักเรียน ${stuCount || 0} คน)`;
      }
      setDbHealthResults([...checks]);

      // 3. Check students constraint & columns
      const { error: colErr } = await supabase.from('students').select('student_id, academic_year').limit(1);
      if (colErr) {
        checks[2].status = 'error';
        checks[2].detail = `ไม่พบคอลัมน์ที่จำเป็น: ${colErr.message}`;
      } else {
        checks[2].status = 'pass';
        checks[2].detail = 'คอลัมน์ student_id และ academic_year พร้อมรองรับการอัปเดต';
      }
      setDbHealthResults([...checks]);

      // 4. Check document tables
      const docTables = [
        { key: 'incoming_docs', label: 'หนังสือรับ' },
        { key: 'outgoing_docs', label: 'หนังสือส่ง' },
        { key: 'memos', label: 'บันทึกข้อความ' },
        { key: 'orders', label: 'คำสั่งโรงเรียน' },
        { key: 'certificates', label: 'หนังสือรับรอง' },
      ];
      const failedDocs: string[] = [];
      for (const t of docTables) {
        const { error: tErr } = await supabase.from(t.key).select('id', { count: 'exact', head: true });
        if (tErr) failedDocs.push(`${t.label} (${tErr.message})`);
      }
      if (failedDocs.length === 0) {
        checks[3].status = 'pass';
        checks[3].detail = 'ตารางงานสารบรรณครบ 5 ตาราง (หนังสือรับ, ส่ง, บันทึกข้อความ, คำสั่ง, หนังสือรับรอง) พร้อมใช้งาน 100%';
      } else {
        checks[3].status = 'error';
        checks[3].detail = `พบปัญหาในตาราง: ${failedDocs.join(', ')}`;
      }
      setDbHealthResults([...checks]);

      // 5. Check storage buckets via direct probe
      try {
        const [sysProbe, tempProbe] = await Promise.all([
          supabase.storage.from('system').list('', { limit: 1 }),
          supabase.storage.from('temp_docs').list('', { limit: 1 })
        ]);

        const hasSystem = !sysProbe.error;
        const hasTemp = !tempProbe.error;

        if (hasSystem && hasTemp) {
          checks[4].status = 'pass';
          checks[4].detail = 'พบและเข้าถึง Bucket "system" และ "temp_docs" ครบถ้วน พร้อมใช้งาน 100%';
        } else if (hasSystem || hasTemp) {
          checks[4].status = 'warning';
          checks[4].detail = `สถานะ Buckets: ${hasSystem ? 'system (พร้อม)' : 'system (ไม่พบ)'}, ${hasTemp ? 'temp_docs (พร้อม)' : 'temp_docs (ไม่พบ)'}`;
        } else {
          checks[4].status = 'warning';
          checks[4].detail = 'ยังไม่พบ Bucket หรือสิทธิ์ Storage แนะนำให้รัน SQL ซ่อมแซมด้านล่าง';
        }
      } catch (e: any) {
        checks[4].status = 'warning';
        checks[4].detail = 'ข้ามการตรวจ bucket เนื่องจากข้อจำกัดสิทธิ์ Client-side';
      }
      setDbHealthResults([...checks]);

    } catch (err: any) {
      console.error('Database check error:', err);
    } finally {
      setDbHealthLoading(false);
    }
  };

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);

    try {
      let logoUrl = settings.school_logo_url;
      let sigUrl = settings.director_signature_url;

      // ตั้งชื่อไฟล์ใหม่เป็นภาษาอังกฤษเพื่อป้องกันปัญหา Invalid Key จากภาษาไทย
      if (selectedFile) {
        const logoExt = selectedFile.name.split('.').pop() || 'png';
        const logoPath = `school_logo_${Date.now()}.${logoExt}`;
        logoUrl = await uploadToSupabase(selectedFile, 'system', logoPath);
      }

      if (selectedSignature) {
        const sigExt = selectedSignature.name.split('.').pop() || 'png';
        const sigPath = `director_sig_${Date.now()}.${sigExt}`;
        sigUrl = await uploadToSupabase(selectedSignature, 'system', sigPath);
      }

      const { telegram_group_id_central, telegram_group_id_proposal, ...settingsPayload } = settings;
      const combinedTelegramGroupId = `${(telegram_group_id_central || '').trim()}|${(telegram_group_id_proposal || '').trim()}`;

      const payload = { 
        ...settingsPayload, 
        acting_director_profile_id: settingsPayload.acting_director_profile_id || null,
        school_logo_url: logoUrl, 
        director_signature_url: sigUrl,
        telegram_group_id: combinedTelegramGroupId
      };
      
      const { data: existing } = await supabase.from('settings').select('id').maybeSingle();

      let { error } = existing 
        ? await supabase.from('settings').update(payload).eq('id', existing.id)
        : await supabase.from('settings').insert([payload]);

      // Fallback: หากตารางยังไม่มีคอลัมน์ใหม่ใน Supabase DB
      if (error && (
        error.message.includes('school_doc_prefix') ||
        error.message.includes('certificate_doc_prefix') ||
        error.message.includes('start_certificate_seq') ||
        error.message.includes('director_position_mode') ||
        error.message.includes('director_position_label') ||
        error.message.includes('acting_director_profile_id')
      )) {
        console.warn('New columns not found in DB table settings, attempting fallback save...');
        const {
          school_doc_prefix,
          certificate_doc_prefix,
          start_certificate_seq,
          director_position_mode,
          director_position_label,
          acting_director_profile_id,
          ...payloadFallback
        } = payload as any;
        const fallbackRes = existing
          ? await supabase.from('settings').update(payloadFallback).eq('id', (existing as any).id)
          : await supabase.from('settings').insert([payloadFallback]);
        error = fallbackRes.error;
      }

      if (error) throw error;

      // ซิงค์สิทธิ์ acting_director ใน profiles.extra_permissions ให้ตรงกับโหมดรักษาการฯ
      try {
        const mode = normalizeDirectorMode(settings.director_position_mode);
        const selectedActingId = mode !== 'director' ? (settings.acting_director_profile_id || '') : '';
        for (const prof of staffProfiles) {
          const currentPerms = (prof.extra_permissions && typeof prof.extra_permissions === 'object') ? prof.extra_permissions : {};
          const shouldBeActing = Boolean(selectedActingId) && prof.id === selectedActingId;
          if (Boolean(currentPerms.acting_director) !== shouldBeActing) {
            const nextPerms = { ...currentPerms, acting_director: shouldBeActing };
            await supabase.from('profiles').update({ extra_permissions: nextPerms }).eq('id', prof.id);
          }
        }
        await fetchStaffProfiles();
      } catch (syncErr) {
        console.warn('Could not sync acting_director permissions:', syncErr);
      }

      // จดทะเบียน Telegram Webhook อัตโนมัติ (หากกรอก Token ครบถ้วน)
      let telegramWebhookNotice = "";
      if (settings.telegram_bot_token && settings.telegram_bot_username) {
        try {
          const activeProfile = getActiveSchoolProfile();
          const schoolId = activeProfile?.id || 'school_default';
          const isWebUrl =
            typeof window !== 'undefined' &&
            window.location &&
            window.location.origin &&
            window.location.protocol.startsWith('http') &&
            isValidPublicHttpUrl(window.location.origin);

          let vercelBaseUrl = isWebUrl ? window.location.origin : (activeProfile?.vercelUrl || '');
          if (!isValidPublicHttpUrl(vercelBaseUrl)) {
            vercelBaseUrl = getVercelBaseUrl();
          }

          if (isValidPublicHttpUrl(vercelBaseUrl) && vercelBaseUrl.startsWith('https://')) {
            if (vercelBaseUrl.endsWith('/')) {
              vercelBaseUrl = vercelBaseUrl.slice(0, -1);
            }
            
            const webhookUrl = `${vercelBaseUrl}/api/telegram-webhook?school_id=${schoolId}`;
            const registerUrl = `https://api.telegram.org/bot${settings.telegram_bot_token}/setWebhook?url=${encodeURIComponent(webhookUrl)}`;
            
            const res = await fetch(registerUrl);
            const resData = await res.json();
            if (resData.ok) {
              telegramWebhookNotice = "\n\n🤖 ระบบได้ทำการจดทะเบียน Webhook กับ Telegram บอทให้เรียบร้อยแล้วค่ะ!";
            } else {
              telegramWebhookNotice = `\n\n⚠️ คำเตือน: จดทะเบียน Webhook ไม่สำเร็จ (${resData.description || 'ไม่สามารถติดต่อ Telegram ได้'})`;
            }
          } else {
            telegramWebhookNotice = "\n\nℹ️ หมายเหตุ: ไม่สามารถผูก Webhook อัตโนมัติในโหมดพัฒนา (Localhost) ได้ ระบบข้ามการผูกความปลอดภัยบอทไปก่อนค่ะ";
          }
        } catch (webhookErr: any) {
          console.error('Error auto-registering Telegram webhook:', webhookErr);
          telegramWebhookNotice = `\n\n⚠️ คำเตือน: ระบบขัดข้องขณะผูก Webhook (${webhookErr.message})`;
        }
      }

      alert('บันทึกการตั้งค่าเรียบร้อยแล้ว' + telegramWebhookNotice);
      fetchSettings();
    } catch (err: any) {
      console.error(err);
      alert('บันทึกไม่สำเร็จ: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleSignatureChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedSignature(file);
      setSigPreviewUrl(URL.createObjectURL(file));
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 bg-white rounded-[40px] border border-slate-100 shadow-sm">
        <Loader2 className="animate-spin text-brand-primary mb-4" size={40} />
        <p className="text-slate-400 font-bold text-sm uppercase tracking-widest">กำลังโหลดข้อมูลการตั้งค่า...</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <form onSubmit={handleSave} className="space-y-8">
        {/* Section: School Info */}
        <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-8 border-b border-slate-50 flex items-center gap-4 bg-slate-50/30">
            <div className="w-12 h-12 bg-brand-primary/10 rounded-2xl flex items-center justify-center text-brand-primary shadow-sm">
              <School size={24} />
            </div>
            <div>
              <h3 className="font-black text-slate-800 text-lg uppercase tracking-tight">ข้อมูลสถานศึกษา</h3>
              <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">School Identity & Profile</p>
            </div>
          </div>

          <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="col-span-full space-y-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-brand-primary">ชื่อโรงเรียน</label>
              <input 
                type="text" 
                className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                value={settings.school_name}
                onChange={e => setSettings({...settings, school_name: e.target.value})}
                placeholder="โรงเรียน..."
                required
              />
            </div>

            <div className="col-span-full space-y-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-brand-primary">ที่อยู่โรงเรียน</label>
              <textarea 
                className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-medium text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                rows={3}
                value={settings.school_address}
                onChange={e => setSettings({...settings, school_address: e.target.value})}
                placeholder="ที่อยู่..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-brand-primary">
                {settings.director_position_mode === 'director' ? 'ชื่อผู้อำนวยการ' : 'ชื่อผู้รักษาการในตำแหน่ง / ผู้มีอำนาจลงนาม'}
              </label>
              <div className="relative">
                <UserCircle className="absolute left-4 top-4 text-slate-300" size={20} />
                <input 
                  type="text" 
                  className="w-full pl-12 pr-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                  value={settings.director_name}
                  onChange={e => setSettings({...settings, director_name: e.target.value})}
                  placeholder="นาย/นาง/นางสาว..."
                />
              </div>
            </div>

            <div className="col-span-full p-5 bg-purple-50/70 border border-purple-200 rounded-3xl space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-black text-purple-900 uppercase tracking-widest">
                    สถานะผู้บริหารสถานศึกษา / ผู้รักษาการในตำแหน่งผู้อำนวยการ
                  </h4>
                  <p className="text-[11px] text-purple-700 font-medium mt-0.5">
                    รองรับทั้งครูภายในโรงเรียน และผู้อำนวยการโรงเรียนอื่นที่ได้รับแต่งตั้งมารักษาการแทน เพื่อให้เกษียณสั่งการและลงนามแทนได้ถูกต้องตามระเบียบ
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-purple-800 uppercase ml-1">โหมดตำแหน่งผู้ลงนาม</label>
                  <select
                    className="w-full p-3.5 bg-white border border-purple-200 rounded-2xl font-bold text-slate-700 text-sm outline-hidden focus:ring-2 focus:ring-purple-300"
                    value={settings.director_position_mode || 'director'}
                    onChange={e => {
                      const nextMode = normalizeDirectorMode(e.target.value);
                      const originArg = actingSourceType === 'external' ? originSchoolName : '';
                      setSettings(prev => ({
                        ...prev,
                        director_position_mode: nextMode,
                        director_position_label: getDefaultPositionForMode(nextMode, prev.school_name, originArg),
                        acting_director_profile_id: nextMode === 'director' ? '' : prev.acting_director_profile_id,
                      }));
                    }}
                  >
                    <option value="director">ผู้อำนวยการสถานศึกษา (ปกติ)</option>
                    <option value="acting_vacant">รักษาการในตำแหน่งผู้อำนวยการ (กรณี ผอ. ย้าย / ตำแหน่งว่าง)</option>
                    <option value="acting_delegate">รักษาราชการแทนผู้อำนวยการ (กรณี ผอ. ไม่อยู่ชั่วคราว)</option>
                  </select>
                </div>

                {settings.director_position_mode !== 'director' && (
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-purple-800 uppercase ml-1">เลือกบัญชีผู้รักษาการฯ (สำหรับรับแจ้งเตือน & เกษียณ)</label>
                    <select
                      className="w-full p-3.5 bg-white border border-purple-200 rounded-2xl font-bold text-slate-700 text-sm outline-hidden focus:ring-2 focus:ring-purple-300"
                      value={settings.acting_director_profile_id || ''}
                      onChange={e => {
                        const chosenId = e.target.value;
                        const chosenProf = staffProfiles.find(p => p.id === chosenId);
                        if (chosenId && chosenProf) {
                          const nextSig = chosenProf.signature_url || '';
                          setSettings(prev => ({
                            ...prev,
                            acting_director_profile_id: chosenId,
                            director_name: chosenProf.display_name || prev.director_name,
                            director_signature_url: nextSig,
                          }));
                          setSigPreviewUrl(nextSig || null);
                          setSelectedSignature(null);
                        } else {
                          setSettings(prev => ({
                            ...prev,
                            acting_director_profile_id: chosenId,
                          }));
                        }
                      }}
                    >
                      <option value="">-- เลือกบัญชีผู้รักษาการฯ (ถ้ามีในระบบ) --</option>
                      {staffProfiles.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.display_name || p.email} ({p.role}){p.signature_url ? ' ✓ มีลายเซ็นแล้ว' : ''}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-purple-700 font-medium ml-1">
                      * ถ้าผู้รักษาการฯ อัปโหลดลายเซ็นใน "ข้อมูลส่วนตัว" แล้วระบบจะดึงให้อัตโนมัติ หรือแอดมินอัปโหลดแทนในช่อง "ลายเซ็นดิจิทัลผู้อำนวยการ" ด้านล่างได้
                    </p>
                  </div>
                )}
              </div>

              {settings.director_position_mode !== 'director' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-black text-purple-800 uppercase mr-1">ที่มาของผู้รักษาการฯ:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setActingSourceType('internal');
                        setOriginSchoolName('');
                        setSettings(prev => ({
                          ...prev,
                          director_position_label: getDefaultPositionForMode(prev.director_position_mode, prev.school_name, ''),
                        }));
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                        actingSourceType === 'internal'
                          ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                          : 'bg-white text-purple-700 border-purple-200 hover:bg-purple-100'
                      }`}
                    >
                      ครูภายในโรงเรียน
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActingSourceType('external');
                        setSettings(prev => ({
                          ...prev,
                          director_position_label: getDefaultPositionForMode(
                            prev.director_position_mode,
                            prev.school_name,
                            originSchoolName || 'โรงเรียนต้นสังกัด'
                          ),
                        }));
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                        actingSourceType === 'external'
                          ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                          : 'bg-white text-purple-700 border-purple-200 hover:bg-purple-100'
                      }`}
                    >
                      ผอ.โรงเรียนอื่นมารักษาการฯ
                    </button>
                  </div>

                  {actingSourceType === 'external' && (
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-purple-800 uppercase ml-1">
                        โรงเรียนต้นสังกัดของ ผอ. ที่มารักษาการฯ
                      </label>
                      <input
                        type="text"
                        className="w-full p-3 bg-white border border-purple-200 rounded-2xl font-bold text-slate-700 text-sm outline-hidden focus:ring-2 focus:ring-purple-300"
                        value={originSchoolName}
                        onChange={e => {
                          const val = e.target.value;
                          setOriginSchoolName(val);
                          setSettings(prev => ({
                            ...prev,
                            director_position_label: getDefaultPositionForMode(
                              prev.director_position_mode,
                              prev.school_name,
                              val || 'โรงเรียนต้นสังกัด'
                            ),
                          }));
                        }}
                        placeholder="เช่น โรงเรียนบ้านควนโคกยา"
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-purple-800 uppercase ml-1">
                      ข้อความตำแหน่งที่จะพิมพ์ใต้ลายเซ็น (ขึ้นบรรทัดใหม่ได้ แก้ไขได้อิสระ)
                    </label>
                    <textarea
                      rows={2}
                      className="w-full p-3.5 bg-white border border-purple-200 rounded-2xl font-bold text-slate-700 text-sm outline-hidden focus:ring-2 focus:ring-purple-300"
                      value={settings.director_position_label}
                      onChange={e => setSettings({ ...settings, director_position_label: e.target.value })}
                      placeholder={getDefaultPositionForMode(settings.director_position_mode, settings.school_name, originSchoolName)}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-brand-primary">ต้นสังกัด/องค์กรปกครองส่วนท้องถิ่น</label>
              <input 
                type="text" 
                className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                value={settings.local_gov_name}
                onChange={e => setSettings({...settings, local_gov_name: e.target.value})}
                placeholder="สพป.พัทลุง เขต 2 / ทต..."
              />
            </div>

            <div className="col-span-full space-y-3 pt-4 border-t border-slate-50">
              <h4 className="text-xs font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                <CalendarDays size={16} className="text-brand-primary" /> การตั้งค่าหมวดเลขหนังสือและเลขเริ่มต้น (Document Prefix & Sequence)
              </h4>
              <p className="text-[10px] text-slate-400 font-bold ml-1">
                กำหนดรหัสตัวเลขนำหน้าหนังสือราชการของโรงเรียน และเลขลำดับเริ่มต้นกรณีรันเลขต่อจากสมุดสารบรรณเดิม
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-2">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-brand-primary ml-1">
                    รหัสตัวเลขนำหน้าหนังสือส่ง (Outgoing Document Prefix)
                  </label>
                  <input 
                    type="text" 
                    className="w-full p-3.5 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all text-xs"
                    value={settings.school_doc_prefix || ''}
                    onChange={e => setSettings({...settings, school_doc_prefix: e.target.value})}
                    placeholder="เช่น ศธ 04225.016/ หรือ ศธ 04153/"
                  />
                  <span className="text-[10px] text-slate-400 font-medium ml-1">
                    * เช่น <code>ศธ 04225.016/</code> (ออกเลขหนังสือส่ง เช่น <code>ศธ 04225.016/175</code>)
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-emerald-600 ml-1">
                    รหัสตัวเลขนำหน้าหนังสือรับรอง (Certificate Prefix)
                  </label>
                  <input 
                    type="text" 
                    className="w-full p-3.5 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all text-xs"
                    value={settings.certificate_doc_prefix || ''}
                    onChange={e => setSettings({...settings, certificate_doc_prefix: e.target.value})}
                    placeholder="ค่าเริ่มต้นว่างไว้ เพื่อเป็นรูปแบบ เลข/ปี พ.ศ. (เช่น 1/2569)"
                  />
                  <span className="text-[10px] text-slate-400 font-medium ml-1">
                    * ระเบียบสารบรรณกำหนดเป็น <code>เลข/ปี พ.ศ.</code> (เช่น <code>1/2569</code>) ให้เว้นว่างไว้ หากต้องการเติมคำนำหน้าเฉพาะค่อยระบุที่นี่
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">เลขรับเริ่มต้น</label>
                  <input 
                    type="number" 
                    min="1"
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-slate-700 focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary text-xs"
                    value={settings.start_incoming_seq || 1}
                    onChange={e => setSettings({...settings, start_incoming_seq: parseInt(e.target.value) || 1})}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">เลขส่งเริ่มต้น</label>
                  <input 
                    type="number" 
                    min="1"
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-slate-700 focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary text-xs"
                    value={settings.start_outgoing_seq || 1}
                    onChange={e => setSettings({...settings, start_outgoing_seq: parseInt(e.target.value) || 1})}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">เลขบันทึกเริ่มต้น</label>
                  <input 
                    type="number" 
                    min="1"
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-slate-700 focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary text-xs"
                    value={settings.start_memo_seq || 1}
                    onChange={e => setSettings({...settings, start_memo_seq: parseInt(e.target.value) || 1})}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">เลขคำสั่งเริ่มต้น</label>
                  <input 
                    type="number" 
                    min="1"
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-slate-700 focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary text-xs"
                    value={settings.start_order_seq || 1}
                    onChange={e => setSettings({...settings, start_order_seq: parseInt(e.target.value) || 1})}
                  />
                </div>
                <div className="space-y-1 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-black text-emerald-600 uppercase tracking-wider">เลขรับรองเริ่มต้น</label>
                  <input 
                    type="number" 
                    min="1"
                    className="w-full p-3 bg-emerald-50/50 border border-emerald-100 rounded-xl font-bold text-emerald-800 focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 text-xs"
                    value={settings.start_certificate_seq || 1}
                    onChange={e => setSettings({...settings, start_certificate_seq: parseInt(e.target.value) || 1})}
                  />
                </div>
              </div>
            </div>

            <div className="col-span-full space-y-4 pt-4 border-t border-slate-50">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50 p-5 rounded-3xl border border-slate-100 shadow-2xs">
                <div className="flex items-center gap-3.5">
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-colors shadow-sm ${settings.is_line_enabled ? 'bg-[#06C755]/10 text-[#06C755]' : 'bg-rose-50 text-rose-500'}`}>
                    <Send size={22} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-black text-slate-800 uppercase tracking-tight">สถานะการทำงาน LINE Bot</h4>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${settings.is_line_enabled ? 'bg-[#06C755]/10 text-[#06C755] border border-[#06C755]/20' : 'bg-rose-50 text-rose-500 border border-rose-200'}`}>
                        {settings.is_line_enabled ? '🟢 เปิดใช้งาน (Active)' : '🔴 ปิดใช้งาน (Disabled)'}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">
                      {settings.is_line_enabled ? 'ระบบจะรับส่งข้อมูลและส่งการแจ้งเตือนหนังสือสั่งการอัตโนมัติผ่าน LINE Bot' : 'ระบบจะระงับการส่งการแจ้งเตือนและการตอบกลับของ LINE Bot ชั่วคราว'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSettings(prev => ({ ...prev, is_line_enabled: !prev.is_line_enabled }))}
                  className={`relative inline-flex h-8 w-16 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${settings.is_line_enabled ? 'bg-[#06C755]' : 'bg-slate-300'}`}
                >
                  <span
                    className={`pointer-events-none inline-block h-7 w-7 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${settings.is_line_enabled ? 'translate-x-8' : 'translate-x-0'}`}
                  />
                </button>
              </div>

              <h4 className="text-xs font-black text-slate-800 uppercase tracking-widest flex items-center gap-2 pt-2">
                <Send size={16} className="text-brand-primary" /> การตั้งค่า LINE Messaging API
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-brand-primary">Channel Access Token</label>
                  <input 
                    type="password" 
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                    value={settings.line_channel_access_token}
                    onChange={e => setSettings({...settings, line_channel_access_token: e.target.value})}
                    placeholder="ใส่ Long-lived Channel Access Token..."
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-brand-primary">Group ID (สำหรับแจ้งเตือนส่วนกลาง)</label>
                  <input 
                    type="text" 
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                    value={settings.line_group_id}
                    onChange={e => setSettings({...settings, line_group_id: e.target.value})}
                    placeholder="เช่น C1234567890abcdef..."
                  />
                </div>
                <div className="col-span-full space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-[#06C755]">ลิงก์เพิ่มเพื่อน LINE OA (เช่น https://line.me/R/ti/p/@...)</label>
                  <input 
                    type="text" 
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-[#06C755]/10 focus:border-[#06C755] transition-all"
                    value={settings.line_oa_link || ''}
                    onChange={e => setSettings({...settings, line_oa_link: e.target.value})}
                    placeholder="ใส่ลิงก์สำหรับให้ครูกดเพิ่มเพื่อน..."
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-400 font-bold ml-1 uppercase">Messaging API จะถูกนำมาใช้แทน LINE Notify ที่กำลังจะปิดตัวลง</p>
            </div>

            <div className="col-span-full space-y-4 pt-4 border-t border-slate-50">
              <div className="flex justify-between items-center col-span-full">
                <h4 className="text-xs font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                  <Send size={16} className="text-[#229ED9]" /> การตั้งค่า Telegram Bot API
                </h4>
                <button
                  type="button"
                  onClick={() => setShowTelegramModal(true)}
                  className="text-[10px] text-[#229ED9] font-black hover:underline uppercase tracking-widest flex items-center gap-1 cursor-pointer"
                >
                  📖 ดูคู่มือและขั้นตอนตั้งค่า Telegram Bot
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-brand-primary">Telegram Bot Token</label>
                  <input 
                    type="password" 
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                    value={settings.telegram_bot_token || ''}
                    onChange={e => setSettings({...settings, telegram_bot_token: e.target.value})}
                    placeholder="ใส่ HTTP API Bot Token จาก BotFather (เช่น 123456789:ABCDefGh...)"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-brand-primary">Telegram Bot Username (ไม่ใส่ @)</label>
                  <input 
                    type="text" 
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                    value={settings.telegram_bot_username || ''}
                    onChange={e => setSettings({...settings, telegram_bot_username: e.target.value})}
                    placeholder="เช่น ChabaSchoolBot"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-[#229ED9]">Telegram Group ID (สำหรับแจ้งเตือนส่วนกลาง / PR)</label>
                  <input 
                    type="text" 
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                    value={settings.telegram_group_id_central || ''}
                    onChange={e => setSettings({...settings, telegram_group_id_central: e.target.value})}
                    placeholder="เช่น -1002030405060"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-[#229ED9]">Telegram Proposal Group ID (สำหรับเสนอหนังสือเกษียณ)</label>
                  <input 
                    type="text" 
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                    value={settings.telegram_group_id_proposal || ''}
                    onChange={e => setSettings({...settings, telegram_group_id_proposal: e.target.value})}
                    placeholder="เช่น -1002030405060"
                  />
                </div>
                <div className="space-y-1.5 col-span-full">
                  <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-[#229ED9]">ลิงก์คำเชิญเข้าร่วมกลุ่ม Telegram (Invite Link)</label>
                  <input 
                    type="text" 
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-brand-primary/10 focus:border-brand-primary transition-all"
                    value={settings.telegram_group_link || ''}
                    onChange={e => setSettings({...settings, telegram_group_link: e.target.value})}
                    placeholder="เช่น https://t.me/+AbCdEfGh1234..."
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-400 font-bold ml-1 uppercase">
                * ใช้สำหรับการผูกบัญชี Telegram Chat ID เพื่อรับส่งการแจ้งเตือนหนังสือราชการรายบุคคล
              </p>
            </div>
          </div>
        </div>

        {/* Section: Gemini AI API */}
        <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-8 border-b border-slate-50 flex items-center gap-4 bg-slate-50/30">
            <div className="w-12 h-12 bg-indigo-500/10 rounded-2xl flex items-center justify-center text-indigo-600 shadow-sm">
              <Sparkles size={24} />
            </div>
            <div>
              <h3 className="font-black text-slate-800 text-lg uppercase tracking-tight">การตั้งค่า AI (Gemini API)</h3>
              <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">AI Summary & Document Processing</p>
            </div>
          </div>

          <div className="p-8 space-y-6">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-indigo-600">Gemini API Key (หลัก)</label>
              <input 
                type="password" 
                className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 transition-all"
                value={settings.gemini_api_key}
                onChange={e => setSettings({...settings, gemini_api_key: e.target.value})}
                placeholder="ใส่ Gemini API Key หลัก (หากมีหลายคีย์ ให้คั่นด้วยเครื่องหมายจุลภาค , )"
              />
              <p className="text-[10px] text-slate-400 font-bold ml-1 uppercase">ใช้สำหรับการสรุปเนื้อหาหนังสือราชการ (งานสารบรรณ) *รองรับการใส่หลายคีย์คั่นด้วยเครื่องหมายจุลภาคเพื่อกระจายโหลดและป้องกัน Rate Limit</p>
            </div>

            <div className="space-y-1.5 pt-4 border-t border-slate-50">
              <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-brand-primary">AI Cowork API Key (เฉพาะส่วนผู้ช่วยครู)</label>
              <input 
                type="password" 
                className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-green-100 focus:border-brand-primary transition-all"
                value={settings.ai_cowork_api_key}
                onChange={e => setSettings({...settings, ai_cowork_api_key: e.target.value})}
                placeholder="ใส่ API Key แยกสำหรับ AI Cowork (หากมีหลายคีย์ ให้คั่นด้วยเครื่องหมายจุลภาค , )"
              />
              <p className="text-[10px] text-slate-400 font-bold ml-1 uppercase italic">* แนะนำให้แยก Key หรือใส่หลายคีย์คั่นด้วยเครื่องหมายจุลภาค ( , ) เพื่อกระจายการทำงานไม่ให้กระทบงานสารบรรณเมื่อคุณครูใช้งานพร้อมกันจำนวนมาก</p>
            </div>

            <div className="space-y-1.5 pt-4 border-t border-slate-50">
              <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-[#9333EA]">แนวปฏิบัติเฉพาะและ SOP ของโรงเรียน (AI System Instruction)</label>
              <textarea 
                className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-700 outline-hidden focus:ring-2 focus:ring-purple-100 focus:border-purple-500 transition-all"
                rows={5}
                value={settings.custom_sop || ''}
                onChange={e => setSettings({...settings, custom_sop: e.target.value})}
                placeholder="กรอกระเบียบ แนวปฏิบัติเฉพาะของโรงเรียน หรือแนวทางปฏิบัติต่างๆ (เช่น วัฒนธรรมองค์กร, การใช้ภาษา, ลำดับการอนุมัติเอกสาร) เพื่อให้ AI นำไปวิเคราะห์ร่วมกับการตอบคำถาม..."
              />
              <p className="text-[10px] text-slate-400 font-bold ml-1 uppercase">* ข้อมูลนี้จะทำหน้าที่เป็น Custom SOP แนบไปกับ System Instruction ของ AI ทุกฟังก์ชัน รวมถึง LINE Webhook ของโรงเรียน</p>
            </div>
          </div>

        </div>

        {/* Section: Academic Year & Logo */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden flex flex-col">
            <div className="p-8 border-b border-slate-50 flex items-center gap-4 bg-slate-50/30">
              <div className="w-12 h-12 bg-orange-500/10 rounded-2xl flex items-center justify-center text-orange-600 shadow-sm">
                <CalendarDays size={24} />
              </div>
              <div>
                <h3 className="font-black text-slate-800 text-lg uppercase tracking-tight">ปีการศึกษาปัจจุบัน</h3>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Active Academic Term</p>
              </div>
            </div>
            <div className="p-8 space-y-6 flex-1">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-orange-600">ปีการศึกษา (พ.ศ.)</label>
                <input 
                  type="text" 
                  className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl font-black text-2xl text-slate-700 text-center outline-hidden focus:ring-2 focus:ring-orange-200 focus:border-orange-500 transition-all"
                  value={settings.current_academic_year}
                  onChange={e => setSettings({...settings, current_academic_year: e.target.value})}
                  placeholder="256X"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase ml-1 tracking-widest text-orange-600">ภาคเรียน</label>
                <div className="grid grid-cols-2 gap-4">
                  {['1', '2'].map(term => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => setSettings({...settings, current_term: term})}
                      className={`py-4 rounded-2xl font-black text-xl transition-all ${settings.current_term === term ? 'bg-orange-500 text-white shadow-lg shadow-orange-100 ring-4 ring-orange-50' : 'bg-slate-50 text-slate-400 border border-slate-100 hover:bg-slate-100'}`}
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
            <div className="p-8 border-b border-slate-50 flex items-center gap-4 bg-slate-50/30">
              <div className="w-12 h-12 bg-blue-500/10 rounded-2xl flex items-center justify-center text-blue-600 shadow-sm">
                <ImageIcon size={24} />
              </div>
              <div>
                <h3 className="font-black text-slate-800 text-lg uppercase tracking-tight">ตราสัญลักษณ์โรงเรียน</h3>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">School Logo & Branding</p>
              </div>
            </div>
            <div className="p-8 flex flex-col items-center justify-center gap-6">
              <div className="w-32 h-32 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden group relative">
                {previewUrl ? (
                  <img src={previewUrl} className="w-full h-full object-contain p-2" alt="Preview" />
                ) : (
                  <School className="text-slate-200" size={48} />
                )}
                <label className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer">
                  <input type="file" className="hidden" accept="image/*" onChange={handleFileChange} />
                  <Upload className="text-white" size={24} />
                </label>
              </div>
              <p className="text-[10px] text-slate-400 font-bold uppercase text-center leading-relaxed max-w-[200px]">
                รองรับไฟล์ PNG, JPG <br/>ขนาดแนะนำ 512x512 พิกเซล
              </p>
            </div>
          </div>
        </div>

        {/* Section: Director Signature */}
        <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-8 border-b border-slate-50 flex items-center gap-4 bg-slate-50/30">
            <div className="w-12 h-12 bg-emerald-500/10 rounded-2xl flex items-center justify-center text-emerald-600 shadow-sm">
              <UserCircle size={24} />
            </div>
            <div>
              <h3 className="font-black text-slate-800 text-lg uppercase tracking-tight">ลายเซ็นดิจิทัลผู้อำนวยการ</h3>
              <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Digital Signature Image</p>
            </div>
          </div>
          <div className="p-8 flex flex-col items-center justify-center gap-6">
            <div className="w-64 h-32 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden group relative">
              {sigPreviewUrl ? (
                <img src={sigPreviewUrl} className="w-full h-full object-contain p-4" alt="Signature Preview" />
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Upload className="text-slate-300" size={32} />
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">คลิกเพื่ออัปโหลดลายเซ็น</span>
                </div>
              )}
              <label className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer">
                <input type="file" className="hidden" accept="image/*" onChange={handleSignatureChange} />
                <Upload className="text-white" size={24} />
              </label>
            </div>
            <div className="max-w-md space-y-2">
              <p className="text-[10px] text-slate-400 font-bold uppercase text-center leading-relaxed">
                แนะนำ: ไฟล์ PNG พื้นหลังโปร่งใส (Transparent) <br/>
                จะช่วยให้ลายเซ็นดูสมจริงเมื่อประทับทับเส้นประในเอกสาร PDF
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setIsDirSigStudioOpen(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white text-xs font-black transition-all flex items-center gap-1.5 border border-emerald-200"
                >
                  <PenTool size={14} /> สตูดิโอลายเซ็น (วาด / ตัดพื้นขาว)
                </button>
                {sigPreviewUrl && (
                  <button 
                    type="button" 
                    onClick={() => { setSelectedSignature(null); setSigPreviewUrl(null); setSettings({...settings, director_signature_url: ''}); }}
                    className="px-3 py-2 text-[10px] font-black text-red-400 uppercase hover:text-red-500 transition-colors"
                  >
                    ลบลายเซ็นเดิม
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="bg-brand-primary text-white px-12 py-4.5 rounded-[24px] font-black text-xl flex items-center gap-3 shadow-2xl shadow-green-200 hover:bg-green-700 active:scale-95 transition-all disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="animate-spin" size={24} /> : <Save size={24} />}
            บันทึกการตั้งค่าทั้งหมด
          </button>
        </div>
      </form>

      {/* Section: System Migration Tools */}
      <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden mb-8 mt-8">
        <div className="p-8 border-b border-slate-50 flex items-center gap-4 bg-slate-50/30">
          <div className="w-12 h-12 bg-indigo-500/10 rounded-2xl flex items-center justify-center text-indigo-600 shadow-sm">
            <Sparkles size={24} />
          </div>
          <div>
            <h3 className="font-black text-slate-800 text-lg uppercase tracking-tight">เครื่องมือจัดการเอกสารย้อนหลัง</h3>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Document Sync & Migration Tools</p>
          </div>
        </div>
        <div className="p-8 space-y-6">
          <div className="bg-indigo-50/50 p-6 rounded-3xl border border-indigo-100/50">
            <h4 className="font-black text-slate-800 text-sm flex items-center gap-2">
              🔄 โอนย้ายไฟล์เอกสารที่สั่งการผ่าน LINE ในอดีตเข้า Google Drive
            </h4>
            <p className="text-xs text-slate-500 font-bold mt-2 leading-relaxed">
              สำหรับไฟล์ PDF ที่ผู้อำนวยการเคยสั่งการหรือเกษียณหนังสือผ่านระบบ LINE OA ก่อนการอัปเดตระบบ 
              ไฟล์เหล่านั้นจะยังคงเก็บค้างอยู่ในระบบจัดเก็บชั่วคราว (Supabase Storage) 
              ท่านสามารถใช้เครื่องมือนี้ในการสแกนดึงไฟล์เก่าทั้งหมดเหล่านั้นไปจัดเก็บถาวรใน Google Drive และอัปเดตลิงก์ในระบบให้ถูกต้องโดยอัตโนมัติ
            </p>

            {migrationStatus && (
              <div className="mt-4 p-4 bg-white rounded-2xl border border-slate-100 shadow-sm space-y-2">
                <p className="text-xs font-bold text-slate-600">{migrationStatus}</p>
                {isMigrating && (
                  <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                    <div 
                      className="bg-indigo-600 h-2 rounded-full transition-all duration-300" 
                      style={{ width: `${migrationProgress}%` }}
                    ></div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex items-center justify-end">
              <button
                type="button"
                onClick={handleMigrateOldFiles}
                disabled={isMigrating}
                className="bg-indigo-600 text-white px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-wider hover:bg-indigo-700 active:scale-95 transition-all disabled:opacity-50 flex items-center gap-2"
              >
                {isMigrating ? (
                  <>
                    <Loader2 className="animate-spin" size={16} />
                    กำลังโอนย้ายไฟล์... ({migrationProgress}%)
                  </>
                ) : (
                  <>
                    <span>เริ่มโอนย้ายไฟล์ไป Google Drive</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Section: Database Health Check & Diagnostics */}
      <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden mb-8">
        <div className="p-8 border-b border-slate-50 flex items-center justify-between bg-slate-50/30">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-emerald-500/10 rounded-2xl flex items-center justify-center text-emerald-600 shadow-sm">
              <Database size={24} />
            </div>
            <div>
              <h3 className="font-black text-slate-800 text-lg uppercase tracking-tight">ตรวจสุขภาพฐานข้อมูล (Database Diagnostics)</h3>
              <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Multi-School Schema Health & Readiness Tool</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRunDatabaseCheck}
            disabled={dbHealthLoading}
            className="bg-emerald-600 text-white px-5 py-2.5 rounded-2xl font-black text-xs uppercase tracking-wider hover:bg-emerald-700 active:scale-95 transition-all disabled:opacity-50 flex items-center gap-2 shadow-sm"
          >
            {dbHealthLoading ? (
              <>
                <Loader2 className="animate-spin" size={16} />
                <span>กำลังวิเคราะห์...</span>
              </>
            ) : (
              <>
                <RefreshCw size={16} />
                <span>เริ่มตรวจสุขภาพฐานข้อมูล</span>
              </>
            )}
          </button>
        </div>

        <div className="p-8 space-y-6">
          <p className="text-xs text-slate-500 font-bold leading-relaxed">
            ระบบตรวจสอบความสมบูรณ์ของโครงสร้างฐานข้อมูล (Supabase Project) ของโรงเรียนนี้ เพื่อรับประกันว่าตารางหลัก, Constraint การนำเข้านักเรียน, และคลัง Storage พร้อมทำงานร่วมกับสถาปัตยกรรม Multi-School อย่างสมบูรณ์แบบ 🌸
          </p>

          {/* Results Checklist */}
          {dbHealthResults && (
            <div className="space-y-3">
              <h4 className="font-black text-slate-800 text-xs uppercase tracking-wider text-slate-400">ผลการวิเคราะห์โครงสร้างฐานข้อมูล:</h4>
              <div className="grid grid-cols-1 gap-3">
                {dbHealthResults.map((item, idx) => (
                  <div 
                    key={idx} 
                    className={`p-4 rounded-2xl border flex items-start gap-3 transition-all ${
                      item.status === 'pass' 
                        ? 'bg-emerald-50/40 border-emerald-100 text-emerald-900' 
                        : item.status === 'error'
                        ? 'bg-rose-50/40 border-rose-100 text-rose-900'
                        : item.status === 'warning'
                        ? 'bg-amber-50/40 border-amber-100 text-amber-900'
                        : 'bg-slate-50 border-slate-100 text-slate-700'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {item.status === 'pass' && <CheckCircle2 className="text-emerald-600" size={18} />}
                      {item.status === 'error' && <AlertTriangle className="text-rose-600" size={18} />}
                      {item.status === 'warning' && <AlertTriangle className="text-amber-500" size={18} />}
                      {item.status === 'checking' && <Loader2 className="animate-spin text-indigo-600" size={18} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <p className="font-black text-xs text-slate-800">{item.name}</p>
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                          item.status === 'pass' ? 'bg-emerald-100 text-emerald-700' :
                          item.status === 'error' ? 'bg-rose-100 text-rose-700' :
                          item.status === 'warning' ? 'bg-amber-100 text-amber-700' :
                          'bg-indigo-100 text-indigo-700'
                        }`}>
                          {item.status === 'pass' ? 'ผ่าน' : item.status === 'error' ? 'ต้องแก้ไข' : item.status === 'warning' ? 'แจ้งเตือน' : 'กำลังตรวจ'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 font-bold mt-0.5">{item.description}</p>
                      {item.detail && (
                        <p className={`text-[11px] font-semibold mt-1 ${
                          item.status === 'pass' ? 'text-emerald-700' :
                          item.status === 'error' ? 'text-rose-700' :
                          item.status === 'warning' ? 'text-amber-700' : 'text-slate-500'
                        }`}>
                          👉 {item.detail}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick SQL Fix Box */}
          <div className="bg-slate-900 text-slate-100 p-6 rounded-3xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="font-black text-sm text-white flex items-center gap-2">
                  <Database size={16} className="text-emerald-400" />
                  สคริปต์ซ่อมแซมและปรับปรุง Schema สำหรับ Supabase
                </h4>
                <p className="text-xs text-slate-400 font-bold mt-0.5">
                  หากพบข้อผิดพลาดด้าน Constraint นักเรียน หรือสิทธิ์ Storage สามารถคัดลอก SQL ด้านล่างไปกด Run ใน Supabase SQL Editor ได้ทันที
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopySql}
                className="shrink-0 bg-emerald-500 text-slate-950 hover:bg-emerald-400 px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider active:scale-95 transition-all flex items-center gap-2 shadow-sm"
              >
                {copiedSql ? (
                  <>
                    <Check size={14} className="text-slate-950 stroke-[3]" />
                    <span>คัดลอกสำเร็จ!</span>
                  </>
                ) : (
                  <>
                    <Copy size={14} />
                    <span>คัดลอกคำสั่ง SQL</span>
                  </>
                )}
              </button>
            </div>
            <pre className="bg-slate-950 p-4 rounded-2xl text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-48 scrollbar-thin border border-slate-800 leading-relaxed">
              {RECOMMENDED_SQL_FIX}
            </pre>
          </div>
        </div>
      </div>

      {/* Section: About & Changelog */}
      <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
        <div className="p-8 border-b border-slate-50 flex items-center gap-4 bg-slate-50/30">
          <div className="w-12 h-12 bg-blue-500/10 rounded-2xl flex items-center justify-center text-blue-600 shadow-sm">
            <Info size={24} />
          </div>
          <div>
            <h3 className="font-black text-slate-800 text-lg uppercase tracking-tight">เกี่ยวกับระบบ (About System)</h3>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Version info & update history</p>
          </div>
        </div>
        <div className="p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-slate-50 rounded-3xl">
            <div>
              <h4 className="font-black text-slate-800 text-md">Smart School Admin (V2)</h4>
              <p className="text-xs text-slate-500 font-bold mt-1">ระบบบริหารจัดการข้อมูลโรงเรียน</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">เวอร์ชันปัจจุบัน:</span>
              <span className="px-4 py-1.5 bg-blue-100 text-blue-700 font-black rounded-full text-xs">
                {import.meta.env.VITE_APP_VERSION || '1.4.4'}
              </span>
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="font-black text-slate-800 text-sm border-l-4 border-brand-primary pl-3 uppercase tracking-tight">ประวัติการปรับปรุง (Changelog)</h4>
            <div className="space-y-3 pl-4">
              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-brand-primary animate-pulse"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.4.4 (Electron Legacy PDF.js Polyfill — Fix Math.sumPrecise Font Fallback)</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(3 ธ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li><strong>แก้ปัญหาตัวอักษรไทยใน PDF บน Desktop เป็นกล่องสี่เหลี่ยม (<code>▯</code>) และเลขไทยกลายเป็นอารบิกถาวร</strong>: เปลี่ยนมาใช้ <code>pdfjs-dist/legacy/build</code> (มี Polyfill สำหรับ <code>Math.sumPrecise</code> ใน Electron 41 V8) ร่วมกับ <code>disableFontFace: false</code> และ <code>useSystemFonts: true</code> ทำให้ฟอนต์ฝังใน PDF ราชการ (<code>CIDFont+F1</code>/<code>THSarabun</code>) แสดงผลคมชัด 100% บน Desktop เหมือนหน้าเว็บ</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.4.3 (Desktop Electron Thai PDF Font Fix)</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(3 ธ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li><strong>แก้ปัญหาตัวอักษรภาษาไทยในพรีวิว PDF เป็นสี่เหลี่ยม/เพี้ยนบนแอป Desktop (.exe)</strong>: แนบชุด <code>pdfjs</code> CMaps, Standard Fonts และ WASM แบบออฟไลน์ในโปรเจกต์ พร้อมตั้งค่า <code>disableFontFace</code> บน Electron ให้วาดเวกเตอร์ฟอนต์จากไฟล์ PDF โดยตรง ไม่หลุดไปใช้ฟอนต์ระบบจนเกิดช่องสี่เหลี่ยม</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.4.2 (Centered &amp; Single-Line Director Stamp Layout)</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(3 ธ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li><strong>จัดกึ่งกลางและย่อขนาดอัตโนมัติในบล็อกลงนามเกษียณ ผอ./รักษาการฯ</strong>: จัดแนว <code>(ลงชื่อ)</code>, รูปลายเซ็น, ชื่อผู้ลงนาม, บรรทัดตำแหน่ง (<code>ครูโรงเรียน... / รักษาการในตำแหน่ง...</code>), และ <code>วันที่</code> ให้ตรงแกนกลางสมดุลกันทุกบรรทัด พร้อมย่อฟอนต์ตำแหน่งอัตโนมัติไม่ให้ข้อความตัดตกคำขาดบรรทัด ทั้งในไฟล์ PDF จริงและพรีวิวหน้าเว็บ</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.4.1 (Acting Director & Desktop Release Readiness)</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(2 ธ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li><strong>ระบบผู้มีอำนาจลงนามรักษาการในตำแหน่งผู้อำนวยการ (Acting Director Support)</strong>: รองรับทั้งกรณีครูในโรงเรียนรักษาการ (เช่น <code>ครูโรงเรียน... / รักษาการในตำแหน่งผู้อำนวยการโรงเรียน...</code>) และกรณีผู้อำนวยการโรงเรียนอื่นมารักษาการแทน ตั้งค่าได้ทันทีจากหน้าตั้งค่าระบบและหน้าจัดการผู้ใช้งาน พร้อมแสดงตำแหน่งหลายบรรทัดบนเอกสารราชการและตราประทับ PDF อัตโนมัติ</li>
                  <li><strong>ความปลอดภัยและ Parity ทุกช่องทาง (Telegram / LINE / OCR / Reminder)</strong>: ซิงค์สิทธิ์ <code>acting_director</code>, ลายเซ็นรักษาการ, การมอบหมายงานจาก AI OCR, และการแจ้งเตือนงานค้างยามเช้าให้รองรับทั้งโหมด ผอ.ตัวจริง และ รักษาการฯ พร้อมสคริปต์ SQL อัปเดต RLS Policy</li>
                  <li><strong>แก้ปัญหา Telegram/LINE ค้างหลังสแตมป์แล้วไม่เปลี่ยนสถานะ/ไม่ส่งต่อ</strong>: เพิ่ม Timeout ป้องกัน Google Drive (GAS) ค้าง (`15s`), แยกไฟล์ <code>dir_stamped_...</code> ป้องกันตราซ้อนทับ, ล็อกปุ่ม + Atomic Claim กันกดซ้ำ, คืนสถานะอัตโนมัติหากบันทึกมอบหมายพลาด, และแจ้งกลุ่มสำรองหากส่งแชทส่วนตัวครูไม่สำเร็จ</li>
                  <li><strong>แก้บั๊กสำคัญสำหรับแอป Desktop (Electron Multi-School Fixes)</strong>: ป้องกันการบันทึก <code>file://</code> ทับค่า Vercel URL จนทำให้ Webhook Telegram, ลิงก์รีเซ็ตรหัสผ่าน, QR Code หนังสือรับรอง/คำสั่ง, และทางลัดระบบ ปพ.5-ปพ.6 เสียหายเมื่อเปิดจากแอป Windows (.exe) พร้อมแยก Target GitHub Release ของโรงเรียนที่ 2 ไม่ให้ทับ <code>latest.yml</code></li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.4.0 (PDF Interactive Stamp & Signature Studio)</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(30 พ.ย. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li><strong>ระบบลาก-ย่อขยายตำแหน่งตราประทับบน PDF จริง</strong>: วางตำแหน่งเลขรับ, ข้อความเกษียณเสนอ และคำสั่ง/ลายเซ็น ผอ. บน PDF หลายหน้าหรือหน้าที่ถูกหมุนได้อย่างแม่นยำ</li>
                  <li><strong>สตูดิโอลายเซ็นดิจิทัล &amp; คลังคำเกษียณคลิกเดียว</strong>: วาดหรือถ่ายภาพลายเซ็นตัดพื้นหลังอัตโนมัติ (สูงสุด 10 แบบ) พร้อมแถบแจ้งเตือน Badge งานค้างบนแถบเมนูและซิงค์การประทับตราระหว่างเว็บกับ Telegram/LINE</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.3.0 - v1.3.2 (RAG Knowledge Base &amp; Serverless Crons)</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(19-21 ส.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li><strong>คลังความรู้ระเบียบราชการ RAG &amp; ระบบตรวจบันทึกข้อความ</strong>: เพิ่มหน้าค้นหาระเบียบปฏิบัติงานด้วย Gemini AI, การ์ดตรวจความถูกต้องบันทึกข้อความ, และปฏิทินวันหยุดราชการไทย</li>
                  <li><strong>ปรับปรุง Cron แจ้งเตือนและ Dual-Runtime API</strong>: รองรับทั้งกลุ่มเสนอหนังสือ + แชทส่วนตัว ผอ. และเสถียรภาพ Vercel Serverless Crons</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.2.1 (Smart Assignment & AI Draft Fix)</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(28 ก.ย. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li><strong>ระบบสารบรรณอัจฉริยะ & สายการบังคับบัญชา (Department Head Hierarchy Standard)</strong>: หนังสือรับทั่วไปที่ไม่มีการระบุตัวบุคคล AI จะแนะนำและกระจายงานตรงไปยัง "หัวหน้าฝ่าย" (วิชาการ, งบประมาณ, บริหารทั่วไป, บุคคล) เป็นลำดับแรกเสมอ ป้องกันการคั่งค้างงาน</li>
                  <li><strong>เชื่อมโยงแนวปฏิบัติเฉพาะและภาระงานโรงเรียน (Custom SOP to AI)</strong>: ดึงข้อมูล SOP โรงเรียนจากเมนูตั้งค่าระบบเข้าสู่ Gemini OCR สกัดและแนะนำครูผู้รับผิดชอบงานได้ตรงตามภาระงานจริง พร้อมแสดงป้าย <code>🎯 ตรงตามภาระงาน SOP</code> และ <code>👑 หัวหน้าฝ่าย</code></li>
                  <li><strong>เพิ่ม Interactive Dropdown เลือกเปลี่ยนครูผู้รับผิดชอบ</strong>: เจ้าหน้าที่ธุรการสามารถตรวจทานและเลือกเปลี่ยนครูผู้รับงานได้ทันทีก่อนกดยืนยันบันทึกหนังสือรับ</li>
                  <li><strong>ปรับปรุงระบบร่างหนังสือส่งด้วย AI (AI Outgoing Draft)</strong>: แก้ไขบั๊กคำลงท้าย ("จึงเรียนมาเพื่อโปรดทราบ") แสดงซ้ำซ้อน 2 จุด, กรองแท็กหลุดและ Markdown ออกจากช่องเนื้อหา, และปรับชื่อโรงเรียนให้เป็นแบบ Dynamic รองรับ Multi-School สมบูรณ์แบบ</li>
                  <li><strong>ระบบความปลอดภัยและการจัดซื้อพัสดุ (Procurement Enhancements)</strong>: ปรับปรุง RLS Policy และการจัดการรายการจัดซื้อจัดจ้างให้เสถียรยิ่งขึ้น</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.2.0 (Major Release)</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(13 ส.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li><strong>ระบบสารบรรณอัจฉริยะ 4 หมวดเอกสาร (Smart Saraban & Telegram Bot)</strong>: รองรับการขอเลข จองเลข แนบไฟล์ และยกเลิกการจองผ่าน Telegram สอดคล้องกันทั้ง 4 หมวด (คำสั่งโรงเรียน, บันทึกข้อความ, หนังสือส่ง, หนังสือรับ)</li>
                  <li><strong>ระบบแสดงชื่อผู้จองและป้ายเลขล่าสุด</strong>: แสดงป้าย <code>จองโดย: [ชื่อครู]</code> และป้าย <code>ล่าสุด: [เลขที่]</code> บนตารางหน้าเว็บเรียลไทม์</li>
                  <li><strong>เปิดสิทธิ์ให้ครูสร้างและออกเลขคำสั่งโรงเรียน</strong>: ปรับสิทธิ์ RLS ให้คุณครูทุกคนสามารถจองและร่างคำสั่งโรงเรียนได้</li>
                  <li><strong>ปรับปรุงระบบคำนวณเลขอัตโนมัติ</strong>: แก้ไขการอ่านลำดับเลขสูงสุด ป้องกันการออกเลขซ้ำซ้อนและดึงข้อมูลจาก Supabase โดยตรง 100%</li>
                  <li><strong>เพิ่มรายงานสถิตินักเรียน (Student Statistics Report)</strong>: สรุปข้อมูลแยกชั้น เพศ ศาสนา พร้อมส่งออกเป็น PDF, PNG, Excel</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.17-patch2</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(6 ส.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>เพิ่มระบบ <strong>"แนบไฟล์รูปภาพ/เอกสารหลักฐาน"</strong> ในการรายงานผลงานสูงสุด 5 ไฟล์ (ทั้งบนเว็บและ Telegram Bot)</li>
                  <li>Telegram Bot อัปโหลดไฟล์รูปภาพและเอกสารหลักฐานส่งไปจัดเก็บใน Google Drive ผ่าน Google Apps Script อัตโนมัติ (พร้อมสำรอง Supabase Storage)</li>
                  <li>แจ้งเตือนผู้อำนวยการทาง Telegram พร้อมรายการลิงก์กดเปิดดูรูปภาพ/เอกสารแนบแต่ละไฟล์ได้ทันที</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.17-patch</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(3 ส.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>แก้ไขปุ่ม <strong>"📢 ประชาสัมพันธ์ลงกลุ่มกลาง"</strong> บน Telegram / LINE แนบลิงก์เอกสารสั่งการหลักและไฟล์แนบทั้งหมดโดยอัตโนมัติ</li>
                  <li>เพิ่มปุ่ม <strong>"📝 รายงานผลงาน"</strong> ให้ครูรายงานผลการปฏิบัติงานได้ทันที แม้ลืมกดรับทราบงาน พร้อมระบบ Fast-Path พิมพ์ "งานของฉัน", "ส่งงาน"</li>
                  <li>แก้ไขปัญหาความเสถียร (PGRST116, Null Crash หัวข้อหนังสือ) และปรับคิวรี Webhook สอดคล้องตามสถาปัตยกรรม Multi-School</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.17</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(31 ก.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>เพิ่มระบบ <strong>"กำหนดส่งงาน / หมดเขตดำเนินการ (Action Deadline)"</strong> สกัดกำหนดส่งงานจาก Gemini OCR พร้อม Vercel Cron Reminders ทุกเช้า 07:00 น.</li>
                  <li>เพิ่มระบบ <strong>"สำรองข้อมูลอัตโนมัติประจำสัปดาห์ (Weekly Database Backup)"</strong> บีบอัด Gzip ส่งเข้า Telegram ผอ./ผู้ดูแลระบบ ทุกเช้าวันอาทิตย์</li>
                  <li>อัปเกรด UI แบบ Modern Glassmorphic Modal, เพิ่มระบบ Global Toast Notification และป้ายสถานะผูก Telegram</li>
                  <li>เพิ่มระบบ <strong>"ลืมรหัสผ่าน (Forgot Password)"</strong> สำหรับผู้ใช้งานพร้อม Password Strength Indicator รองรับระบบ Multi-school</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.16</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(24 ก.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>เพิ่มระบบ <strong>"Smart OCR &amp; RAG Memory"</strong> สแกนอ่านไฟล์ภาพ/PDF หนังสือรับ สกัดกำหนดเวลาทำงานและแนะนำคนรับงานอัตโนมัติ (ฟรี 100%)</li>
                  <li>เพิ่มคลังความรู้ RAG (school_knowledge) ช่วยให้น้องชบาจำเนื้อหาหนังสือรับได้ตลอดกาลและตอบแชทครูจากเนื้อหาจริงในเอกสารได้แม่นยำ 100%</li>
                  <li>ปรับปรุงเสถียรภาพ Telegram Webhook จำกัดลิมิตคลังข้อมูลหนังสือรับค้างและงานค้างเหลือ 5 รายการล่าสุด ป้องกันอาการบอทเงียบจาก Vercel Timeout</li>
                  <li>แก้ไขระบบแยก Group ID จากฟอร์แมต Pipe คั่น ป้องกันบอทส่งสารไม่ถึงกลุ่มกลางโรงเรียน</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.15</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(22 ก.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>เพิ่มแบบรายงาน ป.1 รูปแบบใหม่ <strong>"รายงานเด็กเข้าเรียน ป.1 (แนบ 386)"</strong> ขนาด A4 แนวนอน พร้อมระบบแก้ไขข้อมูลแบบ Inline บนตารางพรีวิวก่อนสั่งพิมพ์</li>
                  <li>เพิ่ม <strong>"ปุ่มบันทึกข้อมูลที่แก้ไข"</strong> บันทึกการแก้ไขทุกช่อง (ชั้นเรียน, บิดา, มารดา, ผู้ปกครอง, โรงเรียนปลายทาง) กลับลงฐานข้อมูล Supabase ทันที</li>
                  <li>เพิ่ม 3 คอลัมน์ใหม่ในตารางฐานข้อมูลเพื่อรองรับการเก็บข้อมูลเพิ่มเติม: <code>school_enrolled</code>, <code>guardian_name</code> และ <code>enroll_class</code></li>
                  <li>ปรับปรุงโครงสร้าง Sidebar และ Header รวมถึงกล่องแจ้งเตือน ให้ซ่อนตัวโดยอัตโนมัติเมื่อสั่งพิมพ์ เพื่อป้องกันปัญหาพิมพ์หน้าเปล่าและพิมพ์ติดเมนู</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.14</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(24 มิ.ย. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>เพิ่มโมดูลย่อย <strong>"ส่งแผนการสอน"</strong> ของฝ่ายวิชาการ อนุมัติโดย ผอ./วิชาการ พร้อมพิมพ์แบบคำขอเสนออนุมัติขนาด A4 มีตราครุฑตามระเบียบงานสารบรรณ</li>
                  <li>อัปเกรดระบบลงทะเบียนนักกีฬา (ระดับจังหวัด): แปลงตัวเลขในเอกสารเป็น <strong>"ตัวเลขไทย"</strong> อัตโนมัติ ปรับปรุงหน้าสิ่งพิมพ์บังคับขนาด 16pt (TH Sarabun) และลดระยะห่างกล่องลงชื่อ ผอ. เพื่อความสมบูรณ์</li>
                  <li>แก้ไขปัญหาหน้าสิ่งพิมพ์ของนักกีฬาเกิดหน้าว่างหน้าสุดท้าย ด้วยการซ่อนแถบเครดิตและโลโก้ท้ายระบบ (IdentityFooter) ขณะสั่งพิมพ์</li>
                  <li>แก้ไขการตรวจสอบข้อมูลเพศของนักเรียน รองรับคำนำหน้าย่อ <code>"ช"</code> และ <code>"ญ"</code> เพื่อป้องกันการแสดงผลผิดพลาด</li>
                  <li>ปรับปรุงสิทธิ์การเข้าใช้งาน: แยกเมนูของครูทั่วไปเป็น <strong>"งานแผนการสอน"</strong> (เข้าถึงเฉพาะส่งแผน) และซ่อนเมนูวิชาการอื่นๆ รวมถึงระบบห้องสมุด</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.13</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(18 มิ.ย. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>เพิ่มระบบโมดูล <strong>เด็กในเขตพื้นที่บริการ (ทร.14/พฐ.03)</strong> นำเข้าข้อมูล จัดเรียงตามหมู่และ ก-ฮ พร้อมส่งออก พฐ.03 แนวนอน</li>
                  <li>แก้ไขสิทธิ์ระบบเบิกค่าสาธารณูปโภค ให้ ผอ. และแอดมิน อนุมัติ/ลบรายการเบิกจ่ายของทุกคนได้สำเร็จ (แก้บั๊ก RLS บล็อก)</li>
                  <li>ปิดช่องโหว่ความปลอดภัยบน Supabase: เปิด RLS ตารางจัดสรรงบประมาณ และจำกัดสิทธิ์ SELECT ตาราง <code>profiles</code> และ <code>settings</code> ให้เฉพาะคนที่ล็อกอินแล้วเท่านั้น</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.12</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(16 มิ.ย. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>ปรับโมเดล AI หลักเป็น <strong>gemini-3.1-flash-lite</strong> เพื่อแก้ไขข้อจำกัด Rate Limit (โควต้ารายวัน 500 RPD) สำหรับบัญชี Free Tier</li>
                  <li>แก้ไขปัญหา Error 400 จาก Google Server โดยเปลี่ยนพารามิเตอร์ส่งข้อมูลกลับเป็น CamelCase <code>responseMimeType</code> และ <code>systemInstruction</code></li>
                  <li>แก้ไขระบบการจัดเก็บข้อมูลออนไลน์ด่าน AR บังคับใช้รหัส UUID v4 ป้องกันข้อผิดพลาดของ Supabase</li>
                  <li>แยกสิทธิ์จัดการบทเรียน AR: ครูวิชาการ/ผอ. จัดการบทเรียนทั้งหมดได้ ครูทั่วไปจัดการได้เฉพาะของตนเอง</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.9</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(16 มิ.ย. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>ปรับปรุงสิทธิ์หน้าจอเมนูควบคุม AR Algorithm ให้รองรับการเข้าถึงของคุณครูทุกคน</li>
                  <li>แก้ไขระบบสแกนกล้องเว็บแคมในโหมด AR หากหาอุปกรณ์ไม่พบจะสลับมาใช้โหมดเมาส์/สัมผัสทันทีโดยไม่มีหน้าต่างแจ้งเตือน Error ขวางกั้น</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.7 - v1.1.8</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(15-16 มิ.ย. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>พัฒนาระบบบอร์ดด่านการเรียนรู้ AR Algorithm "น้องชบาพาพิชิต" รูปแบบใหม่</li>
                  <li>เชื่อมต่อโครงสร้างระบบฐานข้อมูลตาราง <code>ar_lessons</code> และ <code>ar_steps</code> ออนไลน์บน Supabase</li>
                  <li>เพิ่มฟังก์ชันน้องชบาช่วยประมวลผลคิดออกแบบด่าน AR ผ่านทาง Gemini AI</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.6</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(9 มิ.ย. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>ปรับปรุงระบบตราประทับ ผอ. ในการเกษียณสั่งการ ให้ดึงข้อมูลชื่อโรงเรียนจากหน้าตั้งค่าโดยอัตโนมัติ (Dynamic School Name on Stamping)</li>
                  <li>แยกการแสดงผลและข้อมูลอย่างเป็นอิสระ 100% สำหรับการใช้งานระบบ Multi-School ของแต่ละสถานศึกษา</li>
                  <li>เผยแพร่และอัปโหลดไฟล์ตัวติดตั้งเดสก์ท็อป (Windows Setup) v1.1.6 ขึ้นสู่ GitHub Releases</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.1.5</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(8 มิ.ย. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>แก้ไขปัญหาตำแหน่งผู้อำนวยการโรงเรียนในตราประทับเกษียณ ผอ. ของโรงเรียนที่ 2 ไม่ให้มีชื่อโรงเรียนแรกปะปน</li>
                  <li>เพิ่มระบบการส่งไฟล์ที่สแตมป์เกษียณผ่าน LINE ไปจัดเก็บถาวรใน Google Drive ประจำแต่ละโรงเรียนโดยอัตโนมัติ</li>
                  <li>ติดตั้งเครื่องมือโอนย้ายไฟล์ประวัติเอกสารย้อนหลังที่เกษียณผ่าน LINE เข้าสู่ Google Drive ในหน้าตั้งค่า</li>
                  <li>เพิ่มคอลัมน์เลือกพิมพ์รายชื่อนักเรียนแบบกำหนดเอง ได้แก่ ชื่อบิดา, ชื่อมารดา, ศาสนา และสถานะความด้อยโอกาส</li>
                  <li>แก้ไขบั๊กการนำเข้าข้อมูลนักเรียน (Import Excel) ให้คำนำหน้าและชื่อจริงของผู้ปกครอง บิดา มารดา รวมกันได้อย่างถูกต้อง</li>
                  <li>เผยแพร่และอัปโหลดไฟล์ตัวติดตั้งเดสก์ท็อป (Windows Setup) v1.1.5 ขึ้นสู่ GitHub Releases</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-400">v1.1.4</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(28-29 พ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>ปรับปรุงระบบสิทธิ์ของครู (Teacher) แยกสิทธิ์พื้นฐานและสิทธิ์พิเศษ</li>
                  <li>เพิ่มสิทธิ์พิเศษตัวใหม่สำหรับงานวิชาการ (`access_academic`) และงานงบประมาณ (`access_finance`)</li>
                  <li>ติดตั้งระบบ Double-Gate Verification ดีดผู้ใช้กลับหน้าแดชบอร์ดอัตโนมัติหากไม่มีสิทธิ์</li>
                  <li>เพิ่มการส่งกลุ่ม "งานรอสั่งการ" ของ ผอ. และการโต้ตอบของบอท LINE ด้วยรูปแบบ Flex Message Carousel</li>
                  <li>เผยแพร่และอัปโหลดไฟล์ตัวติดตั้งเดสก์ท็อป (Windows Setup) v1.1.4 ขึ้นสู่ GitHub Releases</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-400">v1.1.3</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(27 พ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>ปรับปรุงการโหลดฟอนต์ไทย `THSarabunNew.ttf` ใน Vercel Serverless Function</li>
                  <li>เพิ่มระบบล้างแคชภาพ (Cache-Busting) สำหรับไฟล์ PDF หลัง ผอ. ประทับตราเกษียณเพื่อป้องกันการแสดงไฟล์เก่า</li>
                  <li>ปรับโครงสร้างการตั้งชื่อตัวติดตั้งเดสก์ท็อปให้เสถียรกับการอัปโหลดขึ้น GitHub Releases</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-400">v1.1.2</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(27 พ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>ปรับปรุงระบบกรองปีการศึกษา (Year System Filter) และรีเซ็ตเลขที่เอกสารอัตโนมัติประจำปี พ.ศ.</li>
                  <li>พัฒนา LINE Interactive Webhook และการเก็บสถานะสนทนาแบบขั้นตอน (Multi-step Chatbot) ด้วยตาราง `line_action_states`</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-400">v1.1.1</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(26 พ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>ปรับแต่งการสกัดคำค้นหา RAG คลังเอกสารใน LINE Webhook และแก้ไขบั๊ก TypeScript Compile</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-400">v1.1.0</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(24 พ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>ปรับปรุงเลย์เอาต์รายงาน LEC-2 ให้แสดงผล 25 รายชื่อต่อหน้า และแสดงช่องลงลายมือชื่อที่ส่วนท้ายในทุกหน้ากระดาษ</li>
                  <li>แก้ไขปัญหาฟอนต์ TH Sarabun New ในโหมดจัดพิมพ์รายงานให้กลับมาคมชัดสวยงาม ไม่หนาเข้มและไม่ล้นกรอบตาราง</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-400">v1.0.9</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(24 พ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-400 mt-1 space-y-1">
                  <li>แก้ไขตัวหนังสือ/ตัวเข้ม ในรายงานสรุปและรายชื่อผู้ปกครองระบบเงินเรียนฟรี (15 ปี) และรายงาน LEC</li>
                  <li>แยกความแตกต่างฟอนต์สำหรับงานพิมพ์เอกสารออกเป็น TH Sarabun New Print ป้องกันความสับสนน้ำหนักฟอนต์</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">v1.0.8</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(24 พ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>เปลี่ยนระบบ GAS_URL และ LINE_TOKEN ให้รองรับ Environment Variables</li>
                  <li>แก้ไขประเภทข้อมูลประวัติและข้อมูลส่วนตัวผู้เสนอเอกสารส่งออนไลน์</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200 pb-2">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">v1.0.7</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(23 พ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>ระบบสกัดโครงการพัสดุอัจฉริยะ (AI Project Extraction)</li>
                  <li>เชื่อมโยงข้อมูลโครงการและแผนงบประมาณ (Budget Linkage)</li>
                  <li>ระบบแนะนำร้านค้าจัดซื้อจากประวัติในระบบ (Smart Vendor Suggestion)</li>
                  <li>ระบบ Multimodal OCR สแกนบิลและวิเคราะห์เอกสารใบเสร็จด้วย AI</li>
                </ul>
              </div>

              <div className="relative pl-6 border-l border-slate-200">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">v1.0.6</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">(19 พ.ค. 2569)</span>
                </div>
                <ul className="list-disc list-inside text-xs text-slate-500 mt-1 space-y-1">
                  <li>ปรับปรุงการแสดงผลและข้อมูลรายงานเรียนฟรี LEC-1 และ LEC-2</li>
                  <li>พัฒนาระบบถัวจ่ายงบประมาณแยกโครงการ (Budget Share)</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Telegram Setup Guide Modal */}
      {showTelegramModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-[32px] max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-100 flex flex-col">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 flex justify-between items-center sticky top-0 bg-white/95 backdrop-blur-md z-10">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 bg-[#229ED9]/10 rounded-2xl flex items-center justify-center text-[#229ED9] shadow-xs">
                  <Send size={24} />
                </div>
                <div>
                  <h3 className="font-black text-slate-800 text-lg">📖 คู่มือการตั้งค่า Telegram Bot และ Group ID อย่างละเอียด</h3>
                  <p className="text-[11px] text-slate-400 font-bold uppercase tracking-wider">ขั้นตอนการสร้างบอท ดึงรหัสกลุ่ม และตั้งค่าระบบแจ้งเตือนแบบจับมือทำ</p>
                </div>
              </div>
              <button
                onClick={() => setShowTelegramModal(false)}
                className="w-9 h-9 rounded-full bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center transition-colors font-bold text-base cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-6 text-slate-600 text-xs leading-relaxed">
              {/* Overview banner */}
              <div className="bg-gradient-to-r from-blue-50 to-cyan-50 border border-blue-100 p-4 rounded-2xl flex items-start gap-3">
                <span className="text-xl">💡</span>
                <div>
                  <h4 className="font-black text-slate-800 text-xs uppercase tracking-wider">ระบบ Telegram Bot ดีอย่างไร?</h4>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Telegram ช่วยแจ้งเตือนหนังสือรับเข้าส่วนกลางให้ครูทั้งโรงเรียน และช่วยให้ผู้อำนวยการสามารถ <strong>เปิดดูเอกสาร PDF และกดเกษียณสั่งการได้ทันทีจากมือถือ</strong> โดยไม่มีค่าใช้จ่ายและเสถียร 100%
                  </p>
                </div>
              </div>

              {/* Section 1 */}
              <div className="space-y-3 bg-blue-50/40 p-5 rounded-2xl border border-blue-100">
                <div className="flex items-center justify-between">
                  <h4 className="font-black text-slate-800 text-sm flex items-center gap-2 text-[#229ED9]">
                    🤖 ส่วนที่ 1: วิธีสร้าง Telegram Bot และรับ Bot Token (ใช้เวลา 2 นาที)
                  </h4>
                  <span className="px-2.5 py-0.5 bg-blue-100 text-blue-700 rounded-full text-[10px] font-black">ขั้นตอนที่ 1</span>
                </div>
                
                <ol className="list-decimal list-inside space-y-2 text-slate-600 pl-1 leading-relaxed">
                  <li className="pl-1"><strong className="text-slate-800">เปิดแอป Telegram</strong> บนมือถือหรือคอมพิวเตอร์ของคุณครู</li>
                  <li className="pl-1">
                    ในช่องค้นหา (Search) พิมพ์คำว่า <code className="bg-white px-2 py-0.5 rounded border border-blue-200 text-blue-600 font-mono font-bold text-[11px]">@BotFather</code> 
                    <span className="text-slate-500 text-[11px] ml-1">(สังเกตต้องมีเครื่องหมายติ๊กถูกสีฟ้าข้างชื่อ)</span>
                  </li>
                  <li className="pl-1">กดปุ่ม <strong className="text-slate-800">Start</strong> แล้วพิมพ์คำสั่ง <code className="bg-white px-2 py-0.5 rounded border border-slate-200 text-blue-600 font-mono font-bold text-[11px]">/newbot</code> แล้วกดส่ง</li>
                  <li className="pl-1">
                    <strong>ตั้งชื่อแสดงบอท (Display Name):</strong> พิมพ์ส่งชื่อภาษาไทยที่ต้องการ เช่น 
                    <span className="bg-white px-2 py-0.5 rounded text-slate-700 font-bold ml-1 border border-slate-200">น้องชบาสารบรรณ โรงเรียน...</span>
                  </li>
                  <li className="pl-1">
                    <strong>ตั้ง Username ภาษาอังกฤษของบอท:</strong> พิมพ์ส่งชื่อภาษาอังกฤษ 
                    <strong className="text-rose-500 font-extrabold ml-1 uppercase">*(ต้องลงท้ายด้วยคำว่า bot หรือ _bot เสมอ และห้ามมีเว้นวรรค)*</strong>
                    <div className="mt-1 pl-4 text-[11px]">
                      <span className="text-emerald-600 font-bold">✓ ตัวอย่างที่ถูกต้อง:</span> <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 text-emerald-700 font-mono">BanKuanChabaBot</code> หรือ <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 text-emerald-700 font-mono font-bold">bk_saraban_bot</code>
                    </div>
                  </li>
                  <li className="pl-1">
                    เมื่อตั้งสำเร็จ ระบบจะส่งข้อความตอบกลับ ให้คัดลอกรหัส 2 ตัวนี้มาวางในระบบ:
                    <div className="mt-2 bg-white p-3.5 rounded-xl border border-blue-100 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-700">1. Telegram Bot Token:</span>
                        <code className="bg-slate-100 text-slate-800 px-2 py-0.5 rounded font-mono text-[10px]">8927237989:AAHG8QIPFYN...</code>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-700">2. Telegram Bot Username:</span>
                        <code className="bg-slate-100 text-slate-800 px-2 py-0.5 rounded font-mono text-[10px]">BanKuanChabaBot (ไม่ต้องใส่ @)</code>
                      </div>
                    </div>
                  </li>
                </ol>
              </div>

              {/* Section 2 */}
              <div className="space-y-3 bg-emerald-50/40 p-5 rounded-2xl border border-emerald-100">
                <div className="flex items-center justify-between">
                  <h4 className="font-black text-slate-800 text-sm flex items-center gap-2 text-emerald-600">
                    👥 ส่วนที่ 2: วิธีตั้งกลุ่ม Telegram Group และดึงบอทเข้ากลุ่ม (ใช้เวลา 1 นาที)
                  </h4>
                  <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-700 rounded-full text-[10px] font-black">ขั้นตอนที่ 2</span>
                </div>

                <ol className="list-decimal list-inside space-y-2 text-slate-600 pl-1 leading-relaxed">
                  <li className="pl-1">
                    <strong>สร้างกลุ่มใหม่ (New Group):</strong> ในแอป Telegram ดึงสมาชิกครูเข้าร่วมอย่างน้อย 1 คน ตั้งชื่อกลุ่มตามต้องการ เช่น 
                    <span className="bg-white px-2 py-0.5 rounded text-slate-700 font-bold ml-1 border border-slate-200">สารบรรณกลาง - โรงเรียนบ้านควน</span>
                  </li>
                  <li className="pl-1">
                    <strong>ดึงบอทเข้ากลุ่ม:</strong> กดที่ชื่อกลุ่มด้านบน &rarr; เลือก <strong className="text-slate-800">Add Members (เพิ่มสมาชิก)</strong> &rarr; พิมพ์ค้นหา Username บอทของคุณครู แล้วกดดึงเข้าร่วมกลุ่ม
                  </li>
                  <li className="pl-1 bg-amber-50 p-3 rounded-xl border border-amber-200/60">
                    <strong className="text-amber-700 font-black uppercase tracking-wider block mb-1">⚠️ สำคัญที่สุด: ตั้งบอทเป็น Admin ของกลุ่ม (หากไม่ตั้ง บอทจะไม่ส่งข้อความ)</strong>
                    <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-700 pl-2">
                      <li>กดชื่อกลุ่มด้านบน &rarr; กดรูปดินสอ/แก้ไข (Edit) &rarr; เลือกเมนู <strong className="text-slate-800">Administrators</strong></li>
                      <li>กด <strong className="text-slate-800">Add Admin</strong> &rarr; เลือกบอทของคุณครู</li>
                      <li>ตรวจสอบเปิดสิทธิ์ <strong className="text-emerald-700 font-black">"Send Messages" (ส่งข้อความ)</strong> แล้วกดติ๊กถูกเพื่อบันทึก</li>
                    </ul>
                  </li>
                </ol>
              </div>

              {/* Section 3 */}
              <div className="space-y-3 bg-purple-50/40 p-5 rounded-2xl border border-purple-100">
                <div className="flex items-center justify-between">
                  <h4 className="font-black text-slate-800 text-sm flex items-center gap-2 text-purple-600">
                    🔍 ส่วนที่ 3: วิธีหารหัสกลุ่ม (Group Chat ID) ที่ขึ้นต้นด้วย -100 (วิธีง่ายที่สุด)
                  </h4>
                  <span className="px-2.5 py-0.5 bg-purple-100 text-purple-700 rounded-full text-[10px] font-black">ขั้นตอนที่ 3</span>
                </div>

                <div className="space-y-2 text-slate-600 leading-relaxed">
                  <p className="text-[11px] font-bold text-slate-700"> Telegram ใช้เลขรหัสกลุ่มเป็นตัวเลขติดลบยาวๆ ขึ้นต้นด้วย <code className="bg-white px-1.5 py-0.5 rounded text-purple-700 font-mono">-100</code> เช่น <code className="bg-white px-1.5 py-0.5 rounded text-purple-700 font-mono font-bold">-1002030405060</code> วิธีเอาเลขนี้ง่ายมากดังนี้:</p>
                  <ol className="list-decimal list-inside space-y-1.5 pl-1">
                    <li className="pl-1">
                      ในกลุ่ม Telegram ของโรงเรียน กดเพิ่มสมาชิก (<strong className="text-slate-800">Add Member</strong>) พิมพ์ค้นหาบอทตัวช่วยชื่อ <code className="bg-white px-2 py-0.5 rounded border border-purple-200 text-purple-600 font-mono font-bold text-[11px]">@RawDataBot</code> แล้วดึงเข้าร่วมกลุ่ม
                    </li>
                    <li className="pl-1">
                      บอทจะส่งข้อความโครงสร้าง JSON รหัสดิบมาในกลุ่มทันที ให้ดูบรรทัด <code className="bg-white px-1.5 py-0.5 rounded text-purple-700 font-mono font-bold text-[11px]">"chat": &#123; "id": -100xxxxxxxxx &#125;</code>
                    </li>
                    <li className="pl-1 bg-white p-2.5 rounded-xl border border-purple-200">
                      คัดลอกตัวเลขทั้งหมด <strong className="text-purple-700 font-extrabold">*ต้องรวมเครื่องหมายลบ - ด้านหน้าด้วย*</strong> 
                      <div className="mt-1 text-[11px] text-slate-600">
                        ตัวอย่าง: <code className="bg-purple-50 text-purple-800 px-2 py-0.5 rounded font-mono font-black text-xs border border-purple-200">-1002030405060</code> &rarr; นำมาวางในช่อง <strong>Telegram Group ID</strong>
                      </div>
                    </li>
                    <li className="pl-1">
                      เมื่อได้รหัสแล้ว ให้กดลบ (Remove) บอท <code className="bg-white px-1.5 py-0.5 rounded text-purple-600 font-mono">@RawDataBot</code> ออกจากกลุ่มได้ทันทีครับ
                    </li>
                  </ol>
                </div>
              </div>

              {/* Section 4 */}
              <div className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                <h4 className="font-black text-slate-800 text-xs flex items-center gap-2 text-slate-700 uppercase tracking-wider">
                  ⚙️ ส่วนที่ 4: การวางรหัสในระบบและการแยกกลุ่ม
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2 text-[11px]">
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                    <h5 className="font-bold text-slate-800 text-xs text-brand-primary">1. Telegram Group ID (ส่วนกลาง)</h5>
                    <p className="text-slate-500">สำหรับส่งข่าวสาร แจ้งเตือนหนังสือรับเข้า และคำสั่งการทั่วไปให้ครูทั้งโรงเรียนทราบ</p>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                    <h5 className="font-bold text-slate-800 text-xs text-[#229ED9]">2. Proposal Group ID (เสนอเกษียณ ผอ.)</h5>
                    <p className="text-slate-500">หากต้องการแยกกลุ่มส่งให้ ผอ. เกษียณสั่งการเป็นการเฉพาะ สามารถสร้างอีก 1 กลุ่ม นำรหัส -100... มาวางช่องนี้แยกต่างหากได้ครับ</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-100 flex justify-end bg-slate-50/50 rounded-b-[32px]">
              <button
                type="button"
                onClick={() => setShowTelegramModal(false)}
                className="bg-[#229ED9] hover:bg-blue-600 text-white px-8 py-3 rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-lg shadow-blue-100 cursor-pointer active:scale-95"
              >
                เข้าใจแล้ว ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      <SignatureStudioModal
        isOpen={isDirSigStudioOpen}
        onClose={() => setIsDirSigStudioOpen(false)}
        storageScopeKey="director_settings"
        initialSignatureUrl={sigPreviewUrl}
        title="สตูดิโอลายเซ็นดิจิทัลผู้อำนวยการ"
        onConfirm={(file, preview) => {
          setSelectedSignature(file);
          setSigPreviewUrl(preview);
        }}
      />
    </div>
  );
}
