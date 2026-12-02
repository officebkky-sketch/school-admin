export type DirectorPositionMode = 'director' | 'acting_vacant' | 'acting_delegate';

export interface DirectorIdentitySettings {
  school_name?: string | null;
  director_name?: string | null;
  director_signature_url?: string | null;
  director_position_mode?: string | null;
  director_position_label?: string | null;
  acting_director_profile_id?: string | null;
  [key: string]: any;
}

export interface ExecutiveProfileLike {
  id?: string | null;
  role?: string | null;
  display_name?: string | null;
  email?: string | null;
  signature_url?: string | null;
  telegram_chat_id?: string | null;
  line_user_id?: string | null;
  status?: string | null;
  extra_permissions?: Record<string, any> | string | null;
}

export interface ResolvedExecutiveSigner {
  name: string;
  position: string;
  signatureUrl?: string;
  mode: DirectorPositionMode;
  isActing: boolean;
}

function parseExtraPermissions(raw: ExecutiveProfileLike['extra_permissions']): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function normalizeDirectorMode(mode?: string | null): DirectorPositionMode {
  if (mode === 'acting_vacant' || mode === 'acting_delegate') return mode;
  return 'director';
}

export function formatSchoolLabel(schoolName?: string | null): string {
  const trimmed = (schoolName || '').trim();
  if (!trimmed) return 'โรงเรียน';
  return trimmed.startsWith('โรงเรียน') ? trimmed : `โรงเรียน${trimmed}`;
}

export function isActingDirectorProfile(
  profile?: ExecutiveProfileLike | null,
  settings?: DirectorIdentitySettings | null
): boolean {
  if (!profile) return false;
  const perms = parseExtraPermissions(profile.extra_permissions);
  if (perms.acting_director === true) return true;
  if (settings?.acting_director_profile_id && profile.id && profile.id === settings.acting_director_profile_id) {
    return true;
  }
  return false;
}

/**
 * ตรวจสอบสิทธิ์ผู้บริหาร (ผู้อำนวยการ, ผู้ดูแลระบบ, หรือครูรักษาการในตำแหน่งผู้อำนวยการ)
 */
export function hasExecutiveAuthority(
  profile?: ExecutiveProfileLike | null,
  settings?: DirectorIdentitySettings | null
): boolean {
  if (!profile) return false;
  if (profile.role === 'director' || profile.role === 'admin') return true;
  return isActingDirectorProfile(profile, settings);
}

/**
 * ตรวจสอบว่าเป็นผู้รับแจ้งเตือนระดับผู้บริหารหรือไม่ (ผอ. ตัวจริง หรือ ครูรักษาการฯ)
 */
export function isExecutiveRecipient(
  profile?: ExecutiveProfileLike | null,
  settings?: DirectorIdentitySettings | null
): boolean {
  if (!profile) return false;
  if (profile.status && profile.status !== 'active') return false;
  if (profile.role === 'director') return true;
  return isActingDirectorProfile(profile, settings);
}

export function getDefaultPositionForMode(
  mode: DirectorPositionMode,
  schoolName?: string | null,
  originSchoolName?: string | null
): string {
  const schoolLabel = formatSchoolLabel(schoolName);
  const originClean = (originSchoolName || '').trim();
  const baseRoleLine = originClean
    ? `ผู้อำนวยการ${formatSchoolLabel(originClean)}`
    : `ครู${schoolLabel}`;
  if (mode === 'acting_vacant') {
    return `${baseRoleLine}\nรักษาการในตำแหน่งผู้อำนวยการ${schoolLabel}`;
  }
  if (mode === 'acting_delegate') {
    return `${baseRoleLine}\nรักษาราชการแทนผู้อำนวยการ${schoolLabel}`;
  }
  return `ผู้อำนวยการ${schoolLabel}`;
}

export function resolveDirectorPositionText(params: {
  settings?: DirectorIdentitySettings | null;
}): string {
  const { settings } = params;
  const mode = normalizeDirectorMode(settings?.director_position_mode);
  const customLabel = (settings?.director_position_label || '').trim();
  if (customLabel) return customLabel;
  return getDefaultPositionForMode(mode, settings?.school_name);
}

/**
 * คำนวณชื่อ ตำแหน่ง และลายเซ็นผู้มีอำนาจลงนามอย่างถูกต้องตามโหมด ผอ. ปกติ vs รักษาการฯ
 */
export function resolveExecutiveSigner(params: {
  settings?: DirectorIdentitySettings | null;
  actorProfile?: ExecutiveProfileLike | null;
  actingProfile?: ExecutiveProfileLike | null;
}): ResolvedExecutiveSigner {
  const { settings, actorProfile, actingProfile } = params;
  const mode = normalizeDirectorMode(settings?.director_position_mode);
  const isActing = mode !== 'director';
  const position = resolveDirectorPositionText({ settings });

  if (!isActing) {
    const name =
      settings?.director_name?.trim() ||
      actingProfile?.display_name?.trim() ||
      (actorProfile?.role === 'director' ? actorProfile?.display_name?.trim() : '') ||
      'ผู้อำนวยการโรงเรียน';
    const signatureUrl =
      settings?.director_signature_url ||
      actingProfile?.signature_url ||
      (actorProfile?.role === 'director' ? actorProfile?.signature_url || undefined : undefined) ||
      undefined;
    return { name, position, signatureUrl, mode, isActing: false };
  }

  // โหมดรักษาการฯ: ใช้ชื่อและลายเซ็นของครู/ผอ.ผู้รักษาการที่กดจริง (ถ้าแอดมินกด/พรีวิว ให้ใช้โปรไฟล์รักษาการที่ตั้งไว้)
  const actorIsActingExec =
    Boolean(actorProfile) &&
    actorProfile?.role !== 'admin' &&
    (actorProfile?.role === 'director' || isActingDirectorProfile(actorProfile, settings));

  const primaryProfile = actorIsActingExec ? actorProfile : actingProfile;

  const name =
    primaryProfile?.display_name?.trim() ||
    settings?.director_name?.trim() ||
    'ผู้รักษาการในตำแหน่งผู้อำนวยการโรงเรียน';

  const signatureUrl =
    primaryProfile?.signature_url ||
    settings?.director_signature_url ||
    undefined;

  return { name, position, signatureUrl, mode, isActing: true };
}

export function formatPositionSingleLine(position?: string | null): string {
  return (position || '').replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function escapeHtmlBasic(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatPositionHtmlLines(position?: string | null): string {
  const clean = (position || '').trim();
  if (!clean) return '';
  return clean
    .split(/\r?\n/)
    .map((line) => escapeHtmlBasic(line.trim()))
    .filter(Boolean)
    .join('<br/>');
}

/**
 * ดึง settings (1 row) พร้อมโปรไฟล์ของครูรักษาการฯ (ถ้ามี) อย่างปลอดภัยแม้ DB ยังไม่มีคอลัมน์ใหม่
 */
export async function fetchExecutiveSettingsAndActingProfile(supabase: any): Promise<{
  settings: DirectorIdentitySettings | null;
  actingProfile: ExecutiveProfileLike | null;
}> {
  const { data: settings } = await supabase.from('settings').select('*').limit(1).maybeSingle();
  let actingProfile: ExecutiveProfileLike | null = null;

  if (settings?.acting_director_profile_id) {
    const { data: actProf } = await supabase
      .from('profiles')
      .select('id, role, display_name, email, signature_url, telegram_chat_id, line_user_id, status, extra_permissions')
      .eq('id', settings.acting_director_profile_id)
      .maybeSingle();
    if (actProf) actingProfile = actProf;
  }

  if (!actingProfile && normalizeDirectorMode(settings?.director_position_mode) !== 'director') {
    const { data: allProfiles } = await supabase
      .from('profiles')
      .select('id, role, display_name, email, signature_url, telegram_chat_id, line_user_id, status, extra_permissions')
      .in('role', ['teacher', 'director'])
      .eq('status', 'active');
    actingProfile = (allProfiles || []).find((p: ExecutiveProfileLike) => isActingDirectorProfile(p, settings)) || null;
  }

  return { settings: settings || null, actingProfile };
}

/**
 * ดึงรายชื่อโปรไฟล์ที่มีสิทธิ์ผู้บริหารสำหรับรับแจ้งเตือน (ผอ. ตัวจริง + ครูรักษาการฯ)
 */
export async function fetchExecutiveRecipientProfiles(
  supabase: any,
  settings?: DirectorIdentitySettings | null,
  includeAdmins = false
): Promise<ExecutiveProfileLike[]> {
  const roles = includeAdmins ? ['director', 'teacher', 'admin'] : ['director', 'teacher'];
  const { data: candidates } = await supabase
    .from('profiles')
    .select('id, role, display_name, email, signature_url, telegram_chat_id, line_user_id, status, extra_permissions')
    .in('role', roles);

  const list = (candidates || []) as ExecutiveProfileLike[];
  return list.filter((p) => {
    if (p.status && p.status !== 'active') return false;
    if (includeAdmins && p.role === 'admin') return true;
    return isExecutiveRecipient(p, settings);
  });
}
