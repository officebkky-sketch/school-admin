import { useState } from 'react';
import { BookmarkPlus, MessageSquarePlus, X } from 'lucide-react';

interface EndorsementQuickBankProps {
  mode: 'proposal' | 'director';
  currentValue: string;
  onSelect: (text: string) => void;
  userId?: string;
  suggestedTeacherLabel?: string;
}

const DEFAULT_PHRASES: Record<'proposal' | 'director', string[]> = {
  proposal: [
    'เพื่อโปรดพิจารณา',
    'เพื่อโปรดทราบ',
    'เห็นควรอนุมัติตามเสนอ',
    'เห็นควรมอบฝ่ายงานที่เกี่ยวข้องดำเนินการ',
    'เพื่อโปรดพิจารณาลงนาม',
  ],
  director: [
    'อนุมัติตามเสนอ',
    'ทราบ / แจ้งผู้เกี่ยวข้องถือปฏิบัติ',
    'เห็นชอบ มอบดำเนินการตามระเบียบและรายงานผล',
    'มอบฝ่ายวิชาการดำเนินการ',
    'มอบฝ่ายงบประมาณและพัสดุตรวจสอบ',
    'มอบฝ่ายบริหารทั่วไปดำเนินการ',
  ],
};

const loadCustomPhrases = (key: string): string[] => {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
};

export default function EndorsementQuickBank({
  mode,
  currentValue,
  onSelect,
  userId,
  suggestedTeacherLabel,
}: EndorsementQuickBankProps) {
  const storageKey = `school_admin_endorsement_bank_${mode}_${userId || 'default'}`;
  const [loadedKey, setLoadedKey] = useState(storageKey);
  const [customPhrases, setCustomPhrases] = useState<string[]>(() => loadCustomPhrases(storageKey));

  if (storageKey !== loadedKey) {
    setLoadedKey(storageKey);
    setCustomPhrases(loadCustomPhrases(storageKey));
  }

  const saveCustom = (next: string[]) => {
    setCustomPhrases(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleAddCurrent = () => {
    const trimmed = currentValue.trim();
    if (!trimmed) return;
    if (DEFAULT_PHRASES[mode].includes(trimmed) || customPhrases.includes(trimmed)) return;
    saveCustom([trimmed, ...customPhrases].slice(0, 12));
  };

  const handleRemoveCustom = (phrase: string) => {
    saveCustom(customPhrases.filter((p) => p !== phrase));
  };

  const builtIn = DEFAULT_PHRASES[mode];
  const canSaveCurrent =
    currentValue.trim().length > 0 &&
    !builtIn.includes(currentValue.trim()) &&
    !customPhrases.includes(currentValue.trim());

  return (
    <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-black text-slate-500 flex items-center gap-1 uppercase tracking-wider">
          <MessageSquarePlus size={12} className="text-brand-primary" />
          คลังคำเกษียนสำเร็จรูป (คลิก 1 ครั้งเพื่อเติมข้อความ)
        </span>
        {canSaveCurrent && (
          <button
            type="button"
            onClick={handleAddCurrent}
            className="px-2 py-0.5 rounded-lg bg-brand-primary/10 text-brand-primary hover:bg-brand-primary hover:text-white text-[10px] font-black transition-all flex items-center gap-1"
          >
            <BookmarkPlus size={11} /> บันทึกข้อความนี้
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {mode === 'director' && suggestedTeacherLabel && (
          <button
            type="button"
            onClick={() => onSelect(`มอบ ${suggestedTeacherLabel} ดำเนินการตามระเบียบและรายงานผล`)}
            className="px-2.5 py-1 rounded-lg bg-purple-100 hover:bg-purple-600 text-purple-800 hover:text-white text-[11px] font-bold border border-purple-200 transition-all"
          >
            ✨ มอบ {suggestedTeacherLabel} ดำเนินการ
          </button>
        )}

        {customPhrases.map((phrase) => (
          <span
            key={`custom-${phrase}`}
            className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold"
          >
            <button
              type="button"
              onClick={() => onSelect(phrase)}
              className="hover:underline text-left"
            >
              ⭐ {phrase}
            </button>
            <button
              type="button"
              onClick={() => handleRemoveCustom(phrase)}
              className="p-0.5 rounded hover:bg-amber-200/80 text-amber-600"
              title="ลบออกจากคลังส่วนตัว"
            >
              <X size={10} />
            </button>
          </span>
        ))}

        {builtIn.map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => onSelect(phrase)}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-brand-primary hover:text-white text-slate-700 text-[11px] font-bold border border-slate-200 transition-all"
          >
            {phrase}
          </button>
        ))}
      </div>
    </div>
  );
}
