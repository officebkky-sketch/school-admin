declare const process: any;
import { createClient } from '@supabase/supabase-js';

// ── Thai Public Holidays Inline Helper (Self-Contained for Vercel Lambdas) ──
const THAI_PUBLIC_HOLIDAYS: Record<string, string> = {
  '2025-01-01': 'วันขึ้นปีใหม่', '2025-02-12': 'วันมาฆบูชา', '2025-04-06': 'วันจักรี',
  '2025-04-07': 'วันหยุดชดเชยวันจักรี', '2025-04-13': 'วันสงกรานต์', '2025-04-14': 'วันสงกรานต์',
  '2025-04-15': 'วันสงกรานต์', '2025-04-16': 'วันหยุดชดเชยวันสงกรานต์', '2025-05-04': 'วันฉัตรมงคล',
  '2025-05-05': 'วันหยุดชดเชยวันฉัตรมงคล', '2025-05-09': 'วันพืชมงคล', '2025-05-11': 'วันวิสาขบูชา',
  '2025-05-12': 'วันหยุดชดเชยวันวิสาขบูชา', '2025-06-02': 'วันหยุดพิเศษ', '2025-06-03': 'วันเฉลิมฯ พระราชินี',
  '2025-07-10': 'วันอาสาฬหบูชา', '2025-07-11': 'วันเข้าพรรษา', '2025-07-28': 'วันเฉลิมฯ ร.10',
  '2025-08-11': 'วันหยุดพิเศษ', '2025-08-12': 'วันแม่แห่งชาติ', '2025-10-13': 'วันนวมินทรมหาราช',
  '2025-10-23': 'วันปิยมหาราช', '2025-12-05': 'วันพ่อแห่งชาติ', '2025-12-10': 'วันรัฐธรรมนูญ',
  '2025-12-31': 'วันสิ้นปี',
  '2026-01-01': 'วันขึ้นปีใหม่', '2026-01-02': 'วันหยุดพิเศษ', '2026-03-03': 'วันมาฆบูชา',
  '2026-04-06': 'วันจักรี', '2026-04-13': 'วันสงกรานต์', '2026-04-14': 'วันสงกรานต์',
  '2026-04-15': 'วันสงกรานต์', '2026-05-04': 'วันฉัตรมงคล', '2026-05-13': 'วันพืชมงคล',
  '2026-05-31': 'วันวิสาขบูชา', '2026-06-01': 'วันหยุดชดเชยวันวิสาขบูชา', '2026-06-03': 'วันเฉลิมฯ พระราชินี',
  '2026-07-28': 'วันเฉลิมฯ ร.10', '2026-07-29': 'วันอาสาฬหบูชา', '2026-07-30': 'วันเข้าพรรษา',
  '2026-08-12': 'วันแม่แห่งชาติ', '2026-10-13': 'วันนวมินทรมหาราช', '2026-10-23': 'วันปิยมหาราช',
  '2026-12-05': 'วันพ่อแห่งชาติ', '2026-12-07': 'วันหยุดชดเชยวันพ่อแห่งชาติ', '2026-12-10': 'วันรัฐธรรมนูญ',
  '2026-12-31': 'วันสิ้นปี',
  '2027-01-01': 'วันขึ้นปีใหม่', '2027-02-21': 'วันมาฆบูชา', '2027-02-22': 'วันหยุดชดเชยวันมาฆบูชา',
  '2027-04-06': 'วันจักรี', '2027-04-13': 'วันสงกรานต์', '2027-04-14': 'วันสงกรานต์',
  '2027-04-15': 'วันสงกรานต์', '2027-04-16': 'วันหยุดชดเชยวันสงกรานต์', '2027-05-04': 'วันฉัตรมงคล',
  '2027-05-14': 'วันพืชมงคล', '2027-05-20': 'วันวิสาขบูชา', '2027-06-03': 'วันเฉลิมฯ พระราชินี',
  '2027-07-18': 'วันอาสาฬหบูชา', '2027-07-19': 'วันหยุดชดเชยวันอาสาฬหบูชา', '2027-07-28': 'วันเฉลิมฯ ร.10',
  '2027-08-12': 'วันแม่แห่งชาติ', '2027-10-13': 'วันนวมินทรมหาราช', '2027-10-23': 'วันปิยมหาราช',
  '2027-10-25': 'วันหยุดชดเชยวันปิยมหาราช', '2027-12-05': 'วันพ่อแห่งชาติ', '2027-12-06': 'วันหยุดชดเชยวันพ่อแห่งชาติ',
  '2027-12-10': 'วันรัฐธรรมนูญ', '2027-12-31': 'วันสิ้นปี'
};

const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
];

interface AssignmentRow {
  id: string;
  doc_id: string;
  assignee_id: string;
  instruction?: string | null;
  status: string;
  created_at?: string | null;
  parent_assignment_id?: string | null;
  forwarded_by_teacher_id?: string | null;
  last_reminded_on?: string | null;
  last_reminded_stage?: string | null;
}

interface TeacherRow {
  id: string;
  prefix?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  telegram_chat_id?: string | null;
  status?: string | null;
}

interface ProfileRow {
  id: string;
  display_name?: string | null;
  email?: string | null;
  telegram_chat_id?: string | null;
  status?: string | null;
}

interface IncomingDocRow {
  id: string;
  doc_number?: string | null;
  subject?: string | null;
  from_agency?: string | null;
  action_deadline?: string | null;
  status?: string | null;
  file_url?: string | null;
  attachment_urls?: any;
}

function getThaiDateInfo(dateObj?: Date | string) {
  let targetDate: Date;
  if (!dateObj) targetDate = new Date();
  else if (typeof dateObj === 'string') targetDate = new Date(dateObj.includes('T') ? dateObj : `${dateObj}T00:00:00+07:00`);
  else targetDate = dateObj;

  const bangkokDateStr = targetDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const [yearStr, monthStr, dayStr] = bangkokDateStr.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);

  const bkkDate = new Date(targetDate.toLocaleString('en-US', { timeZone: 'Asia/Bangkok' }));
  const dayOfWeek = bkkDate.getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const holidayName = THAI_PUBLIC_HOLIDAYS[bangkokDateStr];
  const isHoliday = !!holidayName;
  const thaiDateStr = `${day} ${THAI_MONTHS[month - 1] || ''} ${year + 543}`;

  return { isHoliday, holidayName, isWeekend, thaiDateStr, isoDateStr: bangkokDateStr, dayOfWeek };
}

function isNonWorkingDay(dateObj?: Date | string) {
  const info = getThaiDateInfo(dateObj);
  if (info.isWeekend) {
    const dayNames = ['วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์', 'วันเสาร์'];
    return { isNonWorking: true, reason: `วันหยุดสุดสัปดาห์ (${dayNames[info.dayOfWeek]})` };
  }
  if (info.isHoliday) {
    return { isNonWorking: true, reason: `วันหยุดราชการ (${info.holidayName})` };
  }
  return { isNonWorking: false };
}

/** แปลง action_deadline เป็น YYYY-MM-DD (ค.ศ.) รองรับข้อมูลปี พ.ศ. เช่น 2569/2570 */
function normalizeDeadlineToCE(rawDate: string): string | null {
  if (!rawDate) return null;
  const m = String(rawDate).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  let year = parseInt(m[1], 10);
  const month = m[2].padStart(2, '0');
  const day = m[3].padStart(2, '0');
  if (year >= 2400) year -= 543;
  return `${year}-${month}-${day}`;
}

function formatThaiDeadline(ceDate: string): string {
  try {
    const [y, m, d] = ceDate.split('-').map(Number);
    return `${d} ${THAI_MONTHS[m - 1] || ''} ${y + 543}`;
  } catch {
    return ceDate;
  }
}

function getBangkokTodayStr(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
}

function daysUntilCE(ceDate: string, todayStr: string): number {
  const today = new Date(`${todayStr}T00:00:00+07:00`);
  const target = new Date(`${ceDate}T00:00:00+07:00`);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

/** Milestone: D-3 (จับช่วง 2-3 วัน), D-1, D-0, D+1..D+3 และตัดทิ้งหากเลยกำหนดเกิน 7 วัน */
function resolveReminderStage(days: number, lastStage?: string | null): string | null {
  if (days < -7) return null; // ตัดงานเก่าที่เลยกำหนดเกิน 7 วัน
  if (days === 3 || days === 2) return lastStage === 'd3' ? null : 'd3';
  if (days === 1) return lastStage === 'd1' ? null : 'd1';
  if (days === 0) return lastStage === 'd0' ? null : 'd0';
  if (days >= -3 && days <= -1) return `overdue_${Math.abs(days)}`;
  if (days >= -7 && days <= -4) {
    // กรณีคร่อมวันหยุดยาวแล้วยังไม่เคยแจ้งช่วงเลยกำหนด ให้แจ้งเตือนสรุปปิดท้าย 1 ครั้งภายใน 7 วัน
    if (lastStage && lastStage.startsWith('overdue_')) return null;
    return 'overdue_final';
  }
  return null;
}

function stageBadge(days: number): { header: string; status: string } {
  if (days < 0) return { header: '🚨 <b>แจ้งเตือนหนังสือเลยกำหนดปฏิบัติ</b>', status: `🔴 <b>เลยกำหนดแล้ว ${Math.abs(days)} วัน</b>` };
  if (days === 0) return { header: '🔴 <b>แจ้งเตือนหนังสือครบกำหนดวันนี้!</b>', status: '🔴 <b>ครบกำหนดวันนี้</b>' };
  if (days === 1) return { header: '🟠 <b>แจ้งเตือนหนังสือใกล้ครบกำหนด (พรุ่งนี้)</b>', status: '🟠 <b>พรุ่งนี้ครบกำหนด!</b>' };
  return { header: '⏰ <b>แจ้งเตือนหนังสือใกล้ครบกำหนดปฏิบัติ</b>', status: `🟡 อีก <b>${days} วัน</b>` };
}

function escapeHtml(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeName(str?: string | null): string {
  return String(str || '').replace(/\s+/g, '').trim().toLowerCase();
}

function teacherFullName(t?: TeacherRow | null): string {
  if (!t) return 'ไม่ระบุชื่อ';
  return `${t.prefix || ''}${t.first_name || ''} ${t.last_name || ''}`.replace(/\s+/g, ' ').trim();
}

function extractLegacyForwardSender(instruction?: string | null): string | null {
  const m = String(instruction || '').match(/^\s*\[ส่งต่อจาก\s+([^\]]+?)\]\s*:/);
  return m?.[1]?.replace(/\s+/g, ' ').trim() || null;
}

function parseAttachmentUrls(raw: any): string[] {
  if (Array.isArray(raw)) return raw.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u.trim())).map(u => u.trim());
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u.trim())).map(u => u.trim())
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

function buildFileLinks(doc: IncomingDocRow): { label: string; url: string }[] {
  const files: { label: string; url: string }[] = [];
  if (doc.file_url && /^https?:\/\//i.test(String(doc.file_url).trim())) {
    files.push({ label: '📄 เปิดหนังสือนำ/ฉบับสั่งการ', url: String(doc.file_url).trim() });
  }
  parseAttachmentUrls(doc.attachment_urls).forEach((u, i) => {
    files.push({ label: `📎 ไฟล์แนบที่ ${i + 1}`, url: u });
  });
  return files;
}

function buildFileKeyboardRows(files: { label: string; url: string }[], assignIdForDownload: string): any[][] {
  const rows: any[][] = [];
  // จำกัดปุ่ม URL สูงสุด 8 ปุ่ม (4 แถว) ป้องกัน Telegram ปฏิเสธ inline_keyboard ที่ใหญ่เกิน (ลิงก์ครบอยู่ในข้อความเสมอ)
  const limited = files.slice(0, 8);
  for (let i = 0; i < limited.length; i += 2) {
    const pair = limited.slice(i, i + 2).map(f => ({ text: f.label, url: f.url }));
    rows.push(pair);
  }
  if (files.length > 0) {
    rows.push([{ text: '📎 ส่งไฟล์จริงทั้งหมดเข้าแชทนี้', callback_data: `action=asg_files&id=${assignIdForDownload}` }]);
  }
  return rows;
}

function statusLabelTh(status?: string | null): string {
  if (status === 'pending') return '⏳ รอรับทราบ';
  if (status === 'acknowledged') return '🟡 รับทราบแล้ว / รอดำเนินการ';
  if (status === 'completed') return '✅ รายงานผลแล้ว';
  if (status === 'closed') return '🔒 ปิดงานแล้ว';
  return status || '-';
}

/** Rule G: ส่ง Telegram พร้อม retry 429 (<=5s), fallback ตัดปุ่มเสีย และ fallback plain text */
async function sendTelegramSingle(token: string, chatId: string, text: string, replyMarkup?: any, attempt = 1): Promise<boolean> {
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const payload: any = { chat_id: Number(chatId) || chatId, text: text.slice(0, 4000), parse_mode: 'HTML' };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (resp.ok) return true;
    const err = await resp.json().catch(() => ({})) as any;
    console.error(`[DEADLINE-REMINDER] Telegram error HTTP ${resp.status}:`, err);
    if (resp.status === 429 && attempt <= 2) {
      const retryAfter = Number(err?.parameters?.retry_after || 2);
      if (retryAfter <= 5) {
        await new Promise(r => setTimeout(r, (retryAfter * 1000) + 300));
        return sendTelegramSingle(token, chatId, text, replyMarkup, attempt + 1);
      }
      return false;
    }
    if (err?.description && /BUTTON_URL_INVALID|BUTTON_DATA_INVALID/i.test(err.description) && replyMarkup) {
      return sendTelegramSingle(token, chatId, text, undefined, attempt + 1);
    }
    if (err?.description && /entities|html|bad request/i.test(err.description)) {
      const plainResp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: Number(chatId) || chatId, text: text.replace(/<\/?[^>]+(>|$)/g, '').slice(0, 4000) })
      });
      return plainResp.ok;
    }
    return false;
  } catch (err) {
    console.error('[DEADLINE-REMINDER] sendTelegram exception:', err);
    return false;
  }
}

/** ตรวจสถานะระงับ/ย้าย/พ้นสภาพ (รองรับทั้ง inactive จากปุ่ม "ระงับ" ใน Users.tsx และสถานะอื่นที่ไม่ใช่ active) */
function isInactiveStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toLowerCase();
  if (!s) return false;
  return s !== 'active';
}

function findLinkedProfile(teacher: TeacherRow, profiles: ProfileRow[]): ProfileRow | undefined {
  const tEmail = (teacher.email || '').trim().toLowerCase();
  if (tEmail) {
    const byEmail = profiles.find(p => (p.email || '').trim().toLowerCase() === tEmail);
    if (byEmail) return byEmail;
  }
  const name = teacherFullName(teacher);
  const normFull = normalizeName(name);
  const normFirstLast = normalizeName(`${teacher.first_name || ''}${teacher.last_name || ''}`);
  // Pass 1: จับคู่ชื่อเต็มตรงเป๊ะก่อน (กันชื่อ-สกุลคล้ายกันชนกัน)
  const exact = profiles.find(p => normFull && normalizeName(p.display_name) === normFull);
  if (exact) return exact;
  // Pass 2: จับคู่จากชื่อ+สกุล
  if (normFirstLast) {
    return profiles.find(p => normalizeName(p.display_name).includes(normFirstLast));
  }
  return undefined;
}

/** Rule H: หา Telegram chat_id พร้อมบล็อกครู/บัญชีที่อยู่ในสถานะ "ระงับ" (inactive) */
function resolveTeacherContact(
  teacher: TeacherRow | undefined,
  profiles: ProfileRow[],
  fallbackName?: string | null
): { name: string; chatId: string | null; skippedReason?: 'teacher_inactive' | 'profile_inactive' } {
  if (teacher) {
    const name = teacherFullName(teacher);
    if (isInactiveStatus(teacher.status)) {
      return { name, chatId: null, skippedReason: 'teacher_inactive' };
    }
    // ตรวจสถานะบัญชีใน profiles เสมอ แม้ครูจะมี teachers.telegram_chat_id (เพราะปุ่ม "ระงับ" อยู่ที่ Users.tsx)
    const linkedProfile = findLinkedProfile(teacher, profiles);
    if (linkedProfile && isInactiveStatus(linkedProfile.status)) {
      return { name, chatId: null, skippedReason: 'profile_inactive' };
    }
    if (teacher.telegram_chat_id) return { name, chatId: String(teacher.telegram_chat_id).trim() };
    if (linkedProfile?.telegram_chat_id) return { name, chatId: String(linkedProfile.telegram_chat_id).trim() };
    return { name, chatId: null };
  }

  if (fallbackName) {
    const norm = normalizeName(fallbackName);
    const matched =
      profiles.find(p => norm && normalizeName(p.display_name) === norm) ||
      profiles.find(p => norm.length >= 4 && normalizeName(p.display_name).includes(norm));
    if (matched) {
      if (isInactiveStatus(matched.status)) {
        return { name: fallbackName, chatId: null, skippedReason: 'profile_inactive' };
      }
      if (matched.telegram_chat_id) {
        return { name: fallbackName, chatId: String(matched.telegram_chat_id).trim() };
      }
    }
    return { name: fallbackName, chatId: null };
  }

  return { name: 'ไม่ระบุชื่อ', chatId: null };
}

function findTeacherByName(teachers: TeacherRow[], rawName: string): TeacherRow | undefined {
  const norm = normalizeName(rawName);
  if (!norm) return undefined;
  // Pass 1: ชื่อเต็มตรงเป๊ะก่อน เพื่อกันสลับคนเมื่อนามสกุลซ้ำ
  const exact = teachers.find(t => normalizeName(teacherFullName(t)) === norm);
  if (exact) return exact;
  // Pass 2: จับคู่ชื่อ+สกุล
  return teachers.find(t => {
    const fl = normalizeName(`${t.first_name || ''}${t.last_name || ''}`);
    return !!fl && (norm.includes(fl) || fl.includes(norm));
  });
}

// ── Main Handler (Rule A Universal Dual-Runtime) ─────────────────────────────
export default async function handler(req: Request | any, res?: any): Promise<Response | void> {
  const sendJson = (status: number, data: any) => {
    if (res && typeof res.status === 'function') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(status).json(data);
    }
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  };

  const cronSecret = process.env.CRON_SECRET;
  const authHeader = typeof req?.headers?.get === 'function'
    ? req.headers.get('authorization')
    : (req?.headers?.authorization || req?.headers?.Authorization);

  let querySecret = req?.query?.secret || req?.query?.key;
  let isForce = req?.query?.force === 'true' || req?.query?.force === true;
  let isDryRun = req?.query?.dryRun === 'true' || req?.query?.dryRun === true;
  let targetChatIdOverride = req?.query?.targetChatId ? String(req.query.targetChatId).trim() : '';
  let maxSendLimit = req?.query?.limit ? parseInt(String(req.query.limit), 10) : 0;

  try {
    const url = new URL(req?.url || '/', 'http://localhost');
    if (!querySecret) querySecret = url.searchParams.get('secret') || url.searchParams.get('key');
    if (!isForce) isForce = url.searchParams.get('force') === 'true';
    if (!isDryRun) isDryRun = url.searchParams.get('dryRun') === 'true';
    if (!targetChatIdOverride) targetChatIdOverride = (url.searchParams.get('targetChatId') || '').trim();
    if (!maxSendLimit && url.searchParams.get('limit')) maxSendLimit = parseInt(url.searchParams.get('limit') || '0', 10);
  } catch { /* ignore */ }

  if (cronSecret && authHeader !== `Bearer ${cronSecret}` && querySecret !== cronSecret) {
    return sendJson(401, { error: 'Unauthorized' });
  }

  const dateInfo = getThaiDateInfo();
  const nonWorkingCheck = isNonWorkingDay();
  if (!isForce && !isDryRun && nonWorkingCheck.isNonWorking) {
    console.log(`[DEADLINE-REMINDER] Skipped: ${nonWorkingCheck.reason}`);
    return sendJson(200, {
      message: `Skipped: ${nonWorkingCheck.reason}`,
      date: dateInfo.thaiDateStr,
      isHoliday: dateInfo.isHoliday,
      holidayName: dateInfo.holidayName || null
    });
  }

  try {
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SERVICE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return sendJson(500, { error: 'Missing Supabase credentials' });
    }

    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data: settingsRows } = await supabase
      .from('settings')
      .select('telegram_bot_token, school_name')
      .limit(1);
    const botToken = settingsRows?.[0]?.telegram_bot_token || '';
    if (!botToken && !isDryRun) {
      return sendJson(200, { success: false, message: 'No telegram_bot_token configured' });
    }

    // 1. ดึงหนังสือที่ยังไม่ปิด และไม่ใช่ waiting_proposal (รวม status IS NULL กัน SQL NULL NOT IN ตัดตก)
    const { data: docsRaw, error: docsErr } = await supabase
      .from('incoming_docs')
      .select('id, doc_number, subject, from_agency, action_deadline, status, file_url, attachment_urls')
      .not('action_deadline', 'is', null)
      .or('status.is.null,status.not.in.(completed,cancelled,waiting_proposal)');

    if (docsErr) {
      console.error('[DEADLINE-REMINDER] docs query error:', docsErr);
      return sendJson(500, { error: docsErr.message });
    }

    const todayStr = getBangkokTodayStr();
    const eligibleDocs: { doc: IncomingDocRow; ceDate: string; days: number }[] = [];
    for (const d of (docsRaw || []) as IncomingDocRow[]) {
      const ceDate = normalizeDeadlineToCE(d.action_deadline || '');
      if (!ceDate) continue;
      const days = daysUntilCE(ceDate, todayStr);
      // pre-filter: เฉพาะอนาคตไม่เกิน 3 วัน หรือเลยกำหนดไม่เกิน 7 วัน
      if (days <= 3 && days >= -7) {
        eligibleDocs.push({ doc: d, ceDate, days });
      }
    }

    if (eligibleDocs.length === 0) {
      return sendJson(200, { success: true, date: todayStr, dryRun: isDryRun, matchedDocs: 0, sent: 0, preview: [] });
    }

    const docIds = eligibleDocs.map(x => x.doc.id);

    // 2. ดึง doc_assignments ทั้งหมดของหนังสือกลุ่มนี้ (fallback กรณียังไม่ได้รัน migration 4 คอลัมน์ใหม่)
    let hasExtendedColumns = true;
    let { data: allAssignsRaw, error: asgErr } = await supabase
      .from('doc_assignments')
      .select('id, doc_id, assignee_id, instruction, status, created_at, parent_assignment_id, forwarded_by_teacher_id, last_reminded_on, last_reminded_stage')
      .in('doc_id', docIds);

    if (asgErr && (asgErr.code === '42703' || String(asgErr.message || '').includes('parent_assignment_id') || String(asgErr.message || '').includes('last_reminded_on'))) {
      hasExtendedColumns = false;
      const fb = await supabase
        .from('doc_assignments')
        .select('id, doc_id, assignee_id, instruction, status, created_at')
        .in('doc_id', docIds);
      allAssignsRaw = fb.data as any;
      asgErr = fb.error;
    }

    if (asgErr) {
      console.error('[DEADLINE-REMINDER] assignments query error:', asgErr);
      return sendJson(500, { error: asgErr.message });
    }

    const allAssigns = (allAssignsRaw || []) as AssignmentRow[];
    if (allAssigns.length === 0) {
      return sendJson(200, { success: true, date: todayStr, dryRun: isDryRun, matchedDocs: eligibleDocs.length, sent: 0, preview: [] });
    }

    const [{ data: teachersRaw }, { data: profilesRaw }] = await Promise.all([
      supabase.from('teachers').select('id, prefix, first_name, last_name, email, telegram_chat_id, status'),
      supabase.from('profiles').select('id, display_name, email, telegram_chat_id, status')
    ]);
    const teachers = (teachersRaw || []) as TeacherRow[];
    const profiles = (profilesRaw || []) as ProfileRow[];
    const teacherById = new Map<string, TeacherRow>(teachers.map(t => [t.id, t]));

    const assignsByDoc = new Map<string, AssignmentRow[]>();
    for (const a of allAssigns) {
      const arr = assignsByDoc.get(a.doc_id) || [];
      arr.push(a);
      assignsByDoc.set(a.doc_id, arr);
    }

    const isActive = (s?: string | null) => s === 'pending' || s === 'acknowledged';

    let totalSent = 0;
    const preview: any[] = [];
    const reminderUpdates: { id: string; stage: string }[] = [];

    for (const { doc, ceDate, days } of eligibleDocs) {
      const docAssigns = assignsByDoc.get(doc.id) || [];
      if (docAssigns.length === 0) continue;

      const byId = new Map<string, AssignmentRow>(docAssigns.map(a => [a.id, a]));
      const parentOf = new Map<string, string>();
      const legacyForwarderOf = new Map<string, { teacher?: TeacherRow; name: string }>();
      const childrenOf = new Map<string, string[]>();

      // สร้างต้นไม้สายงานส่งต่อ (รองรับทั้ง parent_assignment_id ใหม่ และ prefix [ส่งต่อจาก ...] เดิม)
      for (const a of docAssigns) {
        let pId = a.parent_assignment_id && byId.has(a.parent_assignment_id) && a.parent_assignment_id !== a.id ? a.parent_assignment_id : '';
        if (!pId && a.forwarded_by_teacher_id) {
          const cand = docAssigns.find(x =>
            x.id !== a.id &&
            x.assignee_id === a.forwarded_by_teacher_id &&
            (!x.created_at || !a.created_at || x.created_at <= a.created_at)
          );
          if (cand) pId = cand.id;
        }
        const legacyName = extractLegacyForwardSender(a.instruction);
        if (legacyName) {
          const legacyTeacher = findTeacherByName(teachers, legacyName);
          legacyForwarderOf.set(a.id, { teacher: legacyTeacher, name: legacyName });
          if (!pId && legacyTeacher) {
            const cand = docAssigns.find(x =>
              x.id !== a.id &&
              x.assignee_id === legacyTeacher.id &&
              (!x.created_at || !a.created_at || x.created_at <= a.created_at)
            );
            if (cand) pId = cand.id;
          }
        }
        if (pId) {
          parentOf.set(a.id, pId);
          const ch = childrenOf.get(pId) || [];
          ch.push(a.id);
          childrenOf.set(pId, ch);
        }
      }

      // เลือกเฉพาะใบ (leaf) ที่ยัง pending/acknowledged และไม่ได้ถูกส่งต่อออกไปอีก
      const activeLeaves = docAssigns.filter(a => isActive(a.status) && (childrenOf.get(a.id) || []).length === 0);
      if (activeLeaves.length === 0) continue;

      const files = buildFileLinks(doc);
      const thaiDl = formatThaiDeadline(ceDate);
      const badge = stageBadge(days);
      const notifiedChatIdsForDoc = new Set<string>();

      // บันทึกข้อมูลสำหรับสร้างการ์ดติดตามงานให้ผู้ส่งต่อไล่ขึ้นไปจนถึงหัวหน้าฝ่าย (A)
      interface TrackerInfo {
        key: string;
        teacher?: TeacherRow;
        fallbackName?: string;
        chainAssignId: string;
        pendingLeaves: { name: string; status: string; chain: string; isInactive?: boolean }[];
        leafIds: string[];
        stage: string;
      }
      const trackers = new Map<string, TrackerInfo>();
      const notifiedLeafIds = new Set<string>();
      const skippedInactive: any[] = [];
      const stageByLeafId = new Map<string, string>();

      // 2.1 ส่งการ์ดปฏิบัติงานหลักให้ผู้รับคนสุดท้าย (leaf)
      for (const leaf of activeLeaves) {
        const lastOn = (leaf.last_reminded_on || '').split('T')[0];
        const stage = isForce ? (resolveReminderStage(days, null) || 'manual_test') : (lastOn === todayStr ? null : resolveReminderStage(days, leaf.last_reminded_stage));
        if (!stage) continue;
        stageByLeafId.set(leaf.id, stage);

        // เดินสายขึ้นไปจนถึงต้นสาย (A) พร้อมป้องกัน cycle
        const chainNodes: string[] = [];
        const visited = new Set<string>([leaf.id]);
        let curId: string | undefined = leaf.id;
        while (curId) {
          const cur = byId.get(curId);
          if (!cur) break;
          const curName = teacherFullName(teacherById.get(cur.assignee_id));
          chainNodes.unshift(curName);
          const pId = parentOf.get(curId);
          if (pId && !visited.has(pId)) {
            visited.add(pId);
            curId = pId;
          } else {
            const lf = legacyForwarderOf.get(curId);
            if (lf && !chainNodes.some(n => normalizeName(n) === normalizeName(lf.name))) {
              chainNodes.unshift(lf.name);
            }
            break;
          }
        }
        const chainText = chainNodes.length > 1 ? chainNodes.join(' → ') : '';

        const leafTeacher = teacherById.get(leaf.assignee_id);
        const contact = resolveTeacherContact(leafTeacher, profiles);

        // เก็บรายชื่อผู้ส่งต่อทุกทอดไล่ขึ้นไปจนถึง A (แม้ผู้รับปลายทางถูกระงับ ก็ยังแจ้งผู้ส่งต่อเพื่อมอบหมายใหม่)
        const addTracker = (tTeacher: TeacherRow | undefined, fName: string | undefined, refAssignId: string) => {
          const key = tTeacher?.id || `name:${normalizeName(fName)}`;
          if (!key || key === leaf.assignee_id) return;
          const existing = trackers.get(key) || {
            key,
            teacher: tTeacher,
            fallbackName: fName,
            chainAssignId: refAssignId,
            pendingLeaves: [],
            leafIds: [],
            stage
          };
          const stLabel = contact.skippedReason
            ? '⚠️ บัญชีผู้รับถูกระงับ/ย้ายแล้ว กรุณามอบหมายใหม่'
            : statusLabelTh(leaf.status);
          if (!existing.pendingLeaves.some(pl => pl.name === contact.name && pl.status === stLabel)) {
            existing.pendingLeaves.push({
              name: contact.name,
              status: stLabel,
              chain: chainText,
              isInactive: !!contact.skippedReason
            });
          }
          if (!existing.leafIds.includes(leaf.id)) existing.leafIds.push(leaf.id);
          trackers.set(key, existing);
        };

        const walkVisited = new Set<string>([leaf.id]);
        let ancId = parentOf.get(leaf.id);
        while (ancId && !walkVisited.has(ancId)) {
          walkVisited.add(ancId);
          const anc = byId.get(ancId);
          if (!anc) break;
          addTracker(teacherById.get(anc.assignee_id), undefined, anc.id);
          const ancLegacy = legacyForwarderOf.get(anc.id);
          if (ancLegacy) addTracker(ancLegacy.teacher, ancLegacy.name, anc.id);
          ancId = parentOf.get(anc.id);
        }
        const leafLegacy = legacyForwarderOf.get(leaf.id);
        if (leafLegacy) addTracker(leafLegacy.teacher, leafLegacy.name, leaf.id);
        if (leaf.forwarded_by_teacher_id) {
          addTracker(teacherById.get(leaf.forwarded_by_teacher_id), undefined, leaf.id);
        }

        // ถ้าครูถูกระงับ/ย้ายแล้ว (teachers.status หรือ profiles.status != active) -> ไม่ส่งเด็ดขาด!
        if (contact.skippedReason) {
          skippedInactive.push({
            doc_number: doc.doc_number,
            subject: doc.subject,
            role: 'assignee',
            recipient: contact.name,
            skipped_reason: contact.skippedReason
          });
          continue;
        }

        const actionRow = leaf.status === 'pending'
          ? [{ text: '✅ รับทราบงาน', callback_data: `action=acknowledge&id=${leaf.id}` }]
          : [{ text: '📝 รายงานผลการปฏิบัติงาน', callback_data: `action=report&id=${leaf.id}` }];

        const replyMarkup = {
          inline_keyboard: [
            ...buildFileKeyboardRows(files, leaf.id),
            actionRow,
            [{ text: '↪️ ส่งต่อเฉพาะบุคคล', callback_data: `action=fwd_start&id=${leaf.id}` }]
          ]
        };

        let msg = `${badge.header}\n━━━━━━━━━━━━━━━━━━━━\n\n`;
        msg += `📌 <b>สถานะกำหนดส่ง:</b> ${badge.status}\n`;
        msg += `📄 <b>เลขรับ:</b> <code>${escapeHtml(doc.doc_number || '-')}</code>\n`;
        msg += `📝 <b>เรื่อง:</b> <b>${escapeHtml(doc.subject || '-')}</b>\n`;
        if (doc.from_agency) msg += `🏢 <b>จาก:</b> ${escapeHtml(doc.from_agency)}\n`;
        msg += `🗓 <b>กำหนดส่ง:</b> <u>${thaiDl}</u>\n`;
        msg += `🧑‍🏫 <b>ผู้รับผิดชอบ:</b> <b>${escapeHtml(contact.name)}</b>\n`;
        if (leaf.instruction) msg += `📋 <b>คำสั่งการ:</b> ${escapeHtml(leaf.instruction)}\n`;
        if (chainText) msg += `↪️ <b>สายงานส่งต่อ:</b> ${escapeHtml(chainText)}\n`;
        if (files.length > 0) {
          msg += `\n📎 <b>ไฟล์เอกสาร (${files.length} ไฟล์):</b>\n`;
          msg += files.map(f => `• <a href="${escapeHtml(f.url)}">${escapeHtml(f.label)}</a>`).join('\n') + '\n';
        }
        msg += `\n💡 <i>หากดำเนินการเสร็จเรียบร้อยแล้ว กรุณากดปุ่ม <b>"📝 รายงานผลการปฏิบัติงาน"</b>${leaf.status === 'pending' ? ' (กดรับทราบงานก่อนแล้วรายงานผล)' : ''} เมื่อรายงานผลในระบบแล้ว ระบบจะหยุดส่งการแจ้งเตือนของหนังสือฉบับนี้โดยอัตโนมัติค่ะ 🌸</i>`;

        const dedupKey = contact.chatId || '';
        const alreadySentSameChat = !!dedupKey && notifiedChatIdsForDoc.has(dedupKey);
        if (dedupKey) notifiedChatIdsForDoc.add(dedupKey);
        const finalChatId = targetChatIdOverride || contact.chatId;

        preview.push({
          doc_number: doc.doc_number,
          subject: doc.subject,
          deadline_ce: ceDate,
          days,
          stage,
          role: 'assignee',
          recipient: contact.name,
          has_telegram: !!contact.chatId,
          chain: chainText || null,
          files_count: files.length,
          dedup_skipped: alreadySentSameChat
        });

        if (!isDryRun && finalChatId) {
          if (alreadySentSameChat) {
            if (!targetChatIdOverride) notifiedLeafIds.add(leaf.id);
            continue;
          }
          if (maxSendLimit > 0 && totalSent >= maxSendLimit) continue;
          const ok = await sendTelegramSingle(botToken, finalChatId, msg, replyMarkup);
          if (ok) {
            totalSent++;
            if (!targetChatIdOverride) notifiedLeafIds.add(leaf.id);
            await new Promise(r => setTimeout(r, 300));
          }
        }
      }

      // 2.2 ส่งการ์ดติดตามงานให้ผู้ส่งต่อไล่ขึ้นไปจนถึงหัวหน้าฝ่าย (A) — 1 ข้อความ/คน/ฉบับ
      for (const tr of trackers.values()) {
        const contact = resolveTeacherContact(tr.teacher, profiles, tr.fallbackName);
        if (contact.skippedReason) {
          skippedInactive.push({
            doc_number: doc.doc_number,
            subject: doc.subject,
            role: 'tracker',
            recipient: contact.name,
            skipped_reason: contact.skippedReason
          });
          continue;
        }
        if (contact.chatId && notifiedChatIdsForDoc.has(contact.chatId)) continue;
        if (contact.chatId) notifiedChatIdsForDoc.add(contact.chatId);

        const hasInactiveLeaf = tr.pendingLeaves.some(pl => pl.isInactive);
        const trackerHeader = hasInactiveLeaf
          ? '⚠️ <b>ติดตามงานที่ส่งต่อ (ผู้รับถูกระงับ/ย้ายแล้ว)</b>'
          : days < 0
            ? '👀 <b>ติดตามงานที่ท่านส่งต่อ (เลยกำหนดแล้ว)</b>'
            : '👀 <b>ติดตามงานที่ท่านส่งต่อ (ใกล้ครบกำหนด)</b>';
        const leafSummary = tr.pendingLeaves
          .map(pl => `• <b>${escapeHtml(pl.name)}</b> (${pl.status})${pl.chain ? `\n   <i>สายงาน: ${escapeHtml(pl.chain)}</i>` : ''}`)
          .join('\n');

        let tMsg = `${trackerHeader}\n━━━━━━━━━━━━━━━━━━━━\n\n`;
        tMsg += `📌 <b>สถานะกำหนดส่ง:</b> ${badge.status}\n`;
        tMsg += `📄 <b>เลขรับ:</b> <code>${escapeHtml(doc.doc_number || '-')}</code>\n`;
        tMsg += `📝 <b>เรื่อง:</b> <b>${escapeHtml(doc.subject || '-')}</b>\n`;
        tMsg += `🗓 <b>กำหนดส่ง:</b> <u>${thaiDl}</u>\n\n`;
        tMsg += `👤 <b>ผู้รับผิดชอบปัจจุบัน:</b>\n${leafSummary}\n`;
        if (files.length > 0) {
          tMsg += `\n📎 <b>ไฟล์เอกสาร (${files.length} ไฟล์):</b>\n`;
          tMsg += files.map(f => `• <a href="${escapeHtml(f.url)}">${escapeHtml(f.label)}</a>`).join('\n') + '\n';
        }
        tMsg += hasInactiveLeaf
          ? `\n💡 <i>กรุณากดมอบหมายหรือดำเนินการแทน เพื่อให้หนังสือฉบับนี้ไม่ตกค้างนะคะ 🌸</i>`
          : `\n💡 <i>ระบบแจ้งเพื่อติดตามความคืบหน้า และจะหยุดส่งการแจ้งเตือนฉบับนี้โดยอัตโนมัติเมื่อผู้รับผิดชอบรายงานผลเสร็จสิ้นในระบบค่ะ 🌸</i>`;

        const tMarkup = files.length > 0
          ? { inline_keyboard: buildFileKeyboardRows(files, tr.chainAssignId) }
          : undefined;

        preview.push({
          doc_number: doc.doc_number,
          subject: doc.subject,
          deadline_ce: ceDate,
          days,
          stage: tr.stage,
          role: 'tracker',
          recipient: contact.name,
          has_telegram: !!contact.chatId,
          tracking_targets: tr.pendingLeaves.map(p => p.name),
          files_count: files.length
        });

        const finalChatId = targetChatIdOverride || contact.chatId;
        if (!isDryRun && finalChatId) {
          if (maxSendLimit > 0 && totalSent >= maxSendLimit) continue;
          const ok = await sendTelegramSingle(botToken, finalChatId, tMsg, tMarkup);
          if (ok) {
            totalSent++;
            if (!targetChatIdOverride) {
              for (const lid of tr.leafIds) notifiedLeafIds.add(lid);
            }
            await new Promise(r => setTimeout(r, 300));
          }
        }
      }

      // บันทึกเฉพาะใบที่มีการส่งแจ้งเตือนสำเร็จจริง (ไม่ว่าจะส่งถึงผู้รับหรือผู้ส่งต่อ) กันส่งซ้ำในวัน/stage เดียวกัน
      for (const lid of notifiedLeafIds) {
        const st = stageByLeafId.get(lid);
        if (st) reminderUpdates.push({ id: lid, stage: st });
      }
      if (skippedInactive.length > 0) {
        preview.push(...skippedInactive.map(s => ({ ...s, skipped: true })));
      }
    }

    // 3. บันทึก last_reminded_on / last_reminded_stage (เฉพาะเมื่อมีคอลัมน์แล้วและไม่ได้อยู่ในโหมด dryRun/targetChatId)
    if (!isDryRun && !targetChatIdOverride && hasExtendedColumns && reminderUpdates.length > 0) {
      for (const u of reminderUpdates) {
        await supabase
          .from('doc_assignments')
          .update({ last_reminded_on: todayStr, last_reminded_stage: u.stage })
          .eq('id', u.id);
      }
    }

    console.log(`[DEADLINE-REMINDER] date=${todayStr} dryRun=${isDryRun} extendedCols=${hasExtendedColumns} sent=${totalSent} preview=${preview.length}`);
    return sendJson(200, {
      success: true,
      date: todayStr,
      dryRun: isDryRun,
      hasExtendedColumns,
      matchedDocs: eligibleDocs.length,
      totalRecipients: preview.length,
      sent: totalSent,
      preview
    });
  } catch (err: any) {
    console.error('[DEADLINE-REMINDER] Error:', err);
    return sendJson(500, { error: err?.message || 'Internal Server Error' });
  }
}
