import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface SchoolProfile {
  id: string;
  name: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  vercelUrl: string;
  gasUrl?: string;
}

let currentClient: SupabaseClient | null = null;

export function getActiveSchoolProfile(): SchoolProfile | null {
  try {
    const profilesJson = localStorage.getItem('school_profiles');
    if (!profilesJson) return null;
    const profiles: SchoolProfile[] = JSON.parse(profilesJson);
    if (!Array.isArray(profiles) || profiles.length === 0) return null;

    const activeId = localStorage.getItem('active_school_id');
    const matched = profiles.find((p: SchoolProfile) => p.id === activeId);
    if (matched) return matched;

    // Self-Healing Fallback: หาก active_school_id หลุดหาย ให้เลือกโปรไฟล์แรกและบันทึกคืน
    localStorage.setItem('active_school_id', profiles[0].id);
    return profiles[0];
  } catch (e) {
    console.error('Error reading active profile:', e);
    return null;
  }
}

export function getSchoolProfiles(): SchoolProfile[] {
  try {
    const profilesJson = localStorage.getItem('school_profiles');
    return profilesJson ? JSON.parse(profilesJson) : [];
  } catch (e) {
    console.error('Error reading profiles:', e);
    return [];
  }
}

export function checkAndCreateDefaultProfile() {
  try {
    const profilesJson = localStorage.getItem('school_profiles');
    let profiles: SchoolProfile[] = profilesJson ? JSON.parse(profilesJson) : [];
    
    // ตรวจสอบว่าใน .env มี config ที่ตั้งค่าไว้จริงและไม่ใช่ placeholder
    const envUrl = import.meta.env.VITE_SUPABASE_URL || '';
    const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
    const envSchoolName = import.meta.env.VITE_SCHOOL_NAME || 'โรงเรียนบ้านควนโคกยา';
    const isRealEnv = envUrl && 
                      envUrl !== 'https://your-project.supabase.co' && 
                      envUrl !== 'https://YOUR_SECOND_SCHOOL_SUPABASE_URL.supabase.co' &&
                      envKey && 
                      envKey !== 'your-anon-key' &&
                      envKey !== 'YOUR_SECOND_SCHOOL_SUPABASE_ANON_KEY';

    const isWebHttp =
      typeof window !== 'undefined' &&
      window.location &&
      window.location.protocol.startsWith('http') &&
      window.location.origin &&
      window.location.origin !== 'null';
    const fallbackVercelUrl =
      import.meta.env.VITE_VERCEL_URL ||
      (isWebHttp ? window.location.origin : '') ||
      (envSchoolName.includes('วัดท่าควาย') ? 'https://school-admin-lime.vercel.app' : 'https://school-admin-psi.vercel.app');

    if (profiles.length === 0 && isRealEnv) {
      const defaultProfile: SchoolProfile = {
        id: 'school_default',
        name: envSchoolName,
        supabaseUrl: envUrl,
        supabaseAnonKey: envKey,
        vercelUrl: fallbackVercelUrl,
        gasUrl: import.meta.env.VITE_GAS_URL || ''
      };
      
      localStorage.setItem('school_profiles', JSON.stringify([defaultProfile]));
      localStorage.setItem('active_school_id', defaultProfile.id);
    } else if (profiles.length > 0 && isRealEnv) {
      let updated = false;
      profiles = profiles.map(p => {
        const hasPoisonedVercelUrl = !p.vercelUrl || p.vercelUrl.includes('file:') || p.vercelUrl === 'null';
        if (p.id === 'school_default') {
          updated = true;
          return {
            ...p,
            name: envSchoolName,
            supabaseUrl: envUrl,
            supabaseAnonKey: envKey,
            vercelUrl: hasPoisonedVercelUrl ? fallbackVercelUrl : p.vercelUrl,
            gasUrl: import.meta.env.VITE_GAS_URL || p.gasUrl
          };
        }
        if (hasPoisonedVercelUrl) {
          updated = true;
          return {
            ...p,
            vercelUrl: import.meta.env.VITE_VERCEL_URL || (p.name?.includes('วัดท่าควาย') ? 'https://school-admin-lime.vercel.app' : fallbackVercelUrl)
          };
        }
        return p;
      });

      if (updated) {
        localStorage.setItem('school_profiles', JSON.stringify(profiles));
      }
    }
  } catch (e) {
    console.error('Error checking/creating default profile:', e);
  }
}

export function initSupabase() {
  const profile = getActiveSchoolProfile();
  const url = profile?.supabaseUrl || import.meta.env.VITE_SUPABASE_URL || '';
  const key = profile?.supabaseAnonKey || import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  
  if (url && key) {
    currentClient = createClient(url, key);
  } else {
    currentClient = createClient(
      url || 'https://placeholder-url.supabase.co', 
      key || 'placeholder-key'
    );
  }
}

// Auto-create default profile from ENV if online/configured
checkAndCreateDefaultProfile();

// Initialize on load
initSupabase();

export const supabase = new Proxy({} as SupabaseClient, {
  get(target, prop, receiver) {
    if (!currentClient) {
      initSupabase();
    }
    return Reflect.get(currentClient!, prop, receiver);
  }
});
