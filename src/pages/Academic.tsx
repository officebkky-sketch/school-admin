import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { toast } from '../lib/toast';
import { getVercelBaseUrl } from '../lib/telegramNotify';
import { 
  BookOpen, 
  Plus, 
  Loader2, 
  Trash2, 
  Edit2, 
  Calendar,
  UserCheck,
  LayoutGrid,
  Settings as SettingsIcon,
  RefreshCcw,
  BookMarked,
  Save,
  FileText,
  ExternalLink,
  GraduationCap,
  Clock
} from 'lucide-react';
import Modal from '../components/Modal';
import LessonPlansTab from '../components/LessonPlansTab';
import HomeroomAssignmentTab from '../components/HomeroomAssignmentTab';
import { useAuth } from '../contexts/AuthContext';
import { hasExecutiveAuthority } from '../lib/directorIdentity';

type Subject = {
  id: string;
  code: string;
  name: string;
  credits: number;
  hours_per_year?: number;
  type: 'พื้นฐาน' | 'เพิ่มเติม' | 'กิจกรรม';
  class_level: string;
  academic_year: string;
};

export default function Academic() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isDirector = hasExecutiveAuthority(profile);
  const isAcademic = profile?.extra_permissions?.access_academic || isDirector;

  const [activeSubTab, setActiveSubTab] = useState<'lesson_plans' | 'subjects' | 'assignments' | 'timetable'>('lesson_plans');
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [filterClassLevel, setFilterClassLevel] = useState<string>('ทั้งหมด');
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState<any>({
    code: '',
    name: '',
    credits: 0.5,
    hours_per_year: 80,
    type: 'พื้นฐาน',
    class_level: 'ป.1',
    academic_year: '2569'
  });
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    if (activeSubTab === 'subjects') fetchSubjects();
  }, [activeSubTab]);

  async function fetchSubjects() {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('subjects')
        .select('*')
        .order('code', { ascending: true });

      if (error) {
        if (error.code === 'PGRST116' || error.message.includes('relation "subjects" does not exist')) {
          setSubjects([]); // Table might not exist yet
        } else {
          throw error;
        }
      } else {
        setSubjects(data || []);
      }
    } catch (err) {
      console.error('Error fetching subjects:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveSubject(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = { ...formData };
      const { error } = editingId 
        ? await supabase.from('subjects').update(payload).eq('id', editingId)
        : await supabase.from('subjects').insert([payload]);

      if (error) throw error;
      toast.success(editingId ? 'แก้ไขวิชาเรียบร้อยแล้วค่ะ' : 'เพิ่มรายวิชาใหม่เรียบร้อยแล้วค่ะ');
      setIsModalOpen(false);
      setEditingId(null);
      resetForm();
      fetchSubjects();
    } catch (err: any) {
      toast.error('เกิดข้อผิดพลาดในการบันทึกวิชา', err.message);
    } finally {
      setIsSaving(false);
    }
  }

  function resetForm() {
    setFormData({
      code: '',
      name: '',
      credits: 0.5,
      hours_per_year: 80,
      type: 'พื้นฐาน',
      class_level: 'ป.1',
      academic_year: '2569'
    });
  }

  return (
    <div className="space-y-8">
      {/* Tab Navigation */}
      {isAcademic && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2 bg-white/50 p-2 rounded-[32px] border border-slate-200 w-fit">
            <TabBtn active={activeSubTab === 'lesson_plans'} icon={<FileText size={18} />} label="ส่งแผนการสอน" onClick={() => setActiveSubTab('lesson_plans')} />
            <TabBtn active={activeSubTab === 'subjects'} icon={<BookMarked size={18} />} label="ทะเบียนวิชา" onClick={() => setActiveSubTab('subjects')} />
            <TabBtn active={activeSubTab === 'assignments'} icon={<UserCheck size={18} />} label="แต่งตั้งครูประจำชั้น" onClick={() => setActiveSubTab('assignments')} />
            <TabBtn active={activeSubTab === 'timetable'} icon={<Calendar size={18} />} label="ตารางเรียน/สอน" onClick={() => setActiveSubTab('timetable')} />
          </div>

          <a 
            href={
              import.meta.env.VITE_PP_APP_URL || 
              ((getVercelBaseUrl().includes('lime') || getVercelBaseUrl().includes('wtk') ||
                (typeof window !== 'undefined' && (window.location.origin.includes('lime') || window.location.origin.includes('wtk'))))
                ? 'https://school-grading-wtk.vercel.app'
                : 'https://school-grading-pp56.vercel.app')
            } 
            target="_blank" 
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-2xl font-bold shadow-md shadow-emerald-100 active:scale-95 transition-all text-xs"
            title="เปิดระบบวัดผลและออกเอกสาร ปพ. (PP5-6)"
          >
            <GraduationCap size={16} />
            <span>ระบบวัดผลและออกเอกสาร ปพ. (PP5-6)</span>
            <ExternalLink size={14} className="opacity-70" />
          </a>
        </div>
      )}

      {(activeSubTab === 'lesson_plans' || !isAcademic) && <LessonPlansTab />}

      {activeSubTab === 'assignments' && isAcademic && <HomeroomAssignmentTab />}

      {activeSubTab === 'subjects' && isAcademic && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div className="flex items-center gap-4">
              <div className="bg-blue-600 p-3 rounded-2xl text-white shadow-lg shadow-blue-100">
                <BookOpen size={24} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-lg">ทะเบียนวิชาเรียน</h3>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">
                  ปีการศึกษา {formData.academic_year} • รวม {subjects.length} รายวิชา
                </p>
              </div>
            </div>
            <button 
              onClick={() => { resetForm(); setEditingId(null); setIsModalOpen(true); }}
              className="bg-brand-primary text-white px-6 py-3 rounded-2xl font-bold flex items-center gap-2 shadow-lg shadow-green-100 active:scale-95 transition-all text-sm shrink-0"
            >
              <Plus size={18} /> เพิ่มวิชาใหม่
            </button>
          </div>

          {/* Filter Pills for Class Levels */}
          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
            {['ทั้งหมด', 'อ.2', 'อ.3', 'ป.1', 'ป.2', 'ป.3', 'ป.4', 'ป.5', 'ป.6'].map((lvl) => {
              const count = lvl === 'ทั้งหมด' ? subjects.length : subjects.filter(s => s.class_level === lvl).length;
              const isActive = filterClassLevel === lvl;

              return (
                <button
                  key={lvl}
                  onClick={() => setFilterClassLevel(lvl)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
                  }`}
                >
                  <span>{lvl === 'ทั้งหมด' ? 'ทุกระดับชั้น' : `ชั้น ${lvl}`}</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    isActive ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="py-20 text-center"><Loader2 className="animate-spin mx-auto text-brand-primary" /></div>
          ) : subjects.length === 0 ? (
            <div className="bg-white rounded-[40px] p-20 text-center border border-dashed border-slate-200">
               <p className="text-slate-400 italic">ยังไม่มีข้อมูลวิชาในระบบ (หรือยังไม่ได้สร้างตาราง subjects)</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {(filterClassLevel === 'ทั้งหมด' ? subjects : subjects.filter(s => s.class_level === filterClassLevel)).map(subject => (
                <div key={subject.id} className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-xs hover:shadow-xl transition-all group relative overflow-hidden">
                   <div className="flex justify-between items-start mb-4">
                      <span className={`px-3 py-1 rounded-lg text-[10px] font-bold ${
                        subject.type === 'พื้นฐาน' 
                          ? 'bg-blue-50 text-blue-600 border border-blue-100' 
                          : subject.type === 'กิจกรรม'
                          ? 'bg-emerald-50 text-emerald-600 border border-emerald-100'
                          : 'bg-purple-50 text-purple-600 border border-purple-100'
                      }`}>
                        {subject.type}
                      </span>
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                         <button onClick={() => { setFormData({ ...subject, hours_per_year: subject.hours_per_year ?? 80 }); setEditingId(subject.id); setIsModalOpen(true); }} className="p-2 bg-slate-50 text-slate-400 hover:text-blue-600 rounded-xl transition-colors" title="แก้ไขวิชา"><Edit2 size={14} /></button>
                         <button className="p-2 bg-slate-50 text-slate-400 hover:text-red-600 rounded-xl transition-colors" title="ลบวิชา"><Trash2 size={14} /></button>
                      </div>
                   </div>
                   <h4 className="font-bold text-slate-800 text-lg">{subject.name}</h4>
                   <p className="text-sm font-bold text-brand-primary mt-1">{subject.code}</p>
                   <div className="mt-4 flex flex-wrap items-center gap-3 text-xs font-bold text-slate-400">
                      <span className="flex items-center gap-1"><LayoutGrid size={14} /> ชั้น {subject.class_level}</span>
                      <span className="flex items-center gap-1"><SettingsIcon size={14} /> {subject.credits} หน่วยกิต</span>
                      <span className="flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-100"><Clock size={12} /> {subject.hours_per_year || 80} ชม./ปี</span>
                   </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'timetable' && isAcademic && (
        <div className="bg-white rounded-[40px] p-20 text-center border border-slate-100 shadow-sm">
          <RefreshCcw className="mx-auto text-blue-200 mb-4 animate-pulse" size={64} />
          <h4 className="text-xl font-bold text-slate-800">ระบบอัจฉริยะกำลังอยู่ในการพัฒนา</h4>
          <p className="text-slate-400 font-medium max-w-md mx-auto mt-2">
            ส่วนของ "การจัดตารางเรียน" จะเชื่อมต่อกับทะเบียนวิชาเพื่อตรวจสอบความขัดแย้งให้อัตโนมัติ
          </p>
        </div>
      )}

      {/* Subject Modal */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingId ? 'แก้ไขข้อมูลวิชา' : 'เพิ่มวิชาเรียนใหม่'}>
        <form onSubmit={handleSaveSubject} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
             <div className="space-y-1.5">
               <label className="text-xs font-bold text-slate-500 ml-1">รหัสวิชา</label>
               <input type="text" className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl font-bold font-mono text-sm" placeholder="เช่น ท 11101" required value={formData.code} onChange={e => setFormData({...formData, code: e.target.value})} />
             </div>
             <div className="space-y-1.5">
               <label className="text-xs font-bold text-slate-500 ml-1">ประเภทวิชา</label>
               <select className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl font-bold text-sm cursor-pointer" value={formData.type} onChange={e => setFormData({...formData, type: e.target.value})}>
                 <option value="พื้นฐาน">พื้นฐาน</option>
                 <option value="เพิ่มเติม">เพิ่มเติม</option>
                 <option value="กิจกรรม">กิจกรรม (พัฒนาผู้เรียน)</option>
               </select>
             </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-500 ml-1">ชื่อรายวิชา</label>
            <input type="text" className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl font-bold text-sm" placeholder="เช่น ภาษาไทย" required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
          </div>

          <div className="grid grid-cols-3 gap-3">
             <div className="space-y-1.5">
               <label className="text-xs font-bold text-slate-500 ml-1">ระดับชั้น</label>
               <select className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl font-bold text-sm cursor-pointer" value={formData.class_level} onChange={e => setFormData({...formData, class_level: e.target.value})}>
                 {['อ.1','อ.2','อ.3','ป.1','ป.2','ป.3','ป.4','ป.5','ป.6'].map(l => <option key={l} value={l}>{l}</option>)}
               </select>
             </div>
             <div className="space-y-1.5">
               <label className="text-xs font-bold text-slate-500 ml-1">หน่วยกิต/น้ำหนัก</label>
               <input type="number" step="0.5" min="0" max="10" className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl font-bold font-mono text-sm" value={formData.credits} onChange={e => setFormData({...formData, credits: parseFloat(e.target.value) || 0})} />
             </div>
             <div className="space-y-1.5">
               <label className="text-xs font-bold text-slate-500 ml-1">ชั่วโมง/ปี (ชม.)</label>
               <input type="number" step="1" min="0" max="400" className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl font-bold font-mono text-sm" placeholder="เช่น 200, 160, 80" value={formData.hours_per_year ?? 80} onChange={e => setFormData({...formData, hours_per_year: parseInt(e.target.value, 10) || 0})} />
             </div>
          </div>

          {/* Quick preset buttons for common hours */}
          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            <span className="text-[11px] font-bold text-slate-400">เลือกชั่วโมงเร็ว:</span>
            {[40, 80, 120, 160, 200].map(h => (
              <button
                key={h}
                type="button"
                onClick={() => setFormData({ ...formData, hours_per_year: h })}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition border ${
                  Number(formData.hours_per_year) === h
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border-slate-200'
                }`}
              >
                {h} ชม.
              </button>
            ))}
          </div>

          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
            <span>💡</span>
            <span>คะแนนและผลการเรียนที่บันทึกไว้ในระบบ ปพ. จะยังคงอยู่ครบถ้วน ไม่สูญหายเมื่อแก้ไขข้อมูลวิชา</span>
          </div>

          <button type="submit" disabled={isSaving} className="w-full bg-brand-primary text-white py-4 rounded-[24px] font-bold flex items-center justify-center gap-3 shadow-xl shadow-green-100 hover:bg-green-700 transition-all active:scale-[0.98]">
            {isSaving ? <Loader2 className="animate-spin" size={20} /> : <Save size={20} />} บันทึกข้อมูลวิชา
          </button>
        </form>
      </Modal>
    </div>
  );
}

function TabBtn({ active, icon, label, onClick }: any) {
  return (
    <button 
      onClick={onClick}
      className={`flex items-center gap-2 px-6 py-3 rounded-[24px] font-bold text-xs transition-all ${active ? 'bg-white text-blue-600 shadow-sm ring-1 ring-slate-200' : 'text-slate-400 hover:text-slate-600'}`}
    >
      {icon} {label}
    </button>
  );
}
