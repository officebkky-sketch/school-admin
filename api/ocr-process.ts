import { createClient } from '@supabase/supabase-js';
import { waitUntil } from '@vercel/functions';
import { fetchExecutiveRecipientProfiles } from '../src/lib/directorIdentity.js';

declare const process: any;

/** HTML escape ป้องกัน Error ใน Telegram HTML mode */
function escapeHtml(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** แปลงเลขไทย → เลขอารบิก เพื่อ standardize เลขที่หนังสือก่อนบันทึกทุกครั้ง */
function toArabicNumerals(str: string): string {
  if (!str) return str;
  return str.replace(/[๐-๙]/g, d => '๐๑๒๓๔๕๖๗๘๙'.indexOf(d).toString());
}

/** Helper: แปลง URL ของ Google Drive ให้เป็น Direct Download Link สำหรับดาวน์โหลด Binary */
function getDirectDownloadUrl(url: string): string {
  if (!url) return '';
  if (url.includes('drive.google.com')) {
    const match1 = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const match2 = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    const fileId = match1?.[1] || match2?.[1];
    if (fileId) {
      return `https://drive.google.com/uc?export=download&id=${fileId}`;
    }
  }
  return url;
}

function getSupabase() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment variables.');
  }
  return createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
}

/** ฟังก์ชันเรียก Gemini API พร้อมหมุนเวียน Key และ Fallback โมเดลที่ Active จริง */
async function callGemini(
  system: string, 
  user: string, 
  apiKeyInput: string, 
  inlineImageData?: { mimeType: string, data: string }
): Promise<{ text: string; errorReason?: string }> {
  const keys = Array.from(new Set(
    (apiKeyInput || '')
      .split(/[\n,;\s]+/)
      .map(k => k.trim())
      .filter(Boolean)
  ));
  if (keys.length === 0) {
    return { text: '', errorReason: 'ยังไม่ได้ตั้งค่า Gemini API Key ในระบบ' };
  }

  // รองรับโมเดลทางการของ Google Gemini ตามลำดับความเร็วและเสถียรภาพจริง
  const models = [
    "gemini-3.1-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite-preview",
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.6-flash"
  ];

  let lastErrorReason = '';

  for (const apiKey of keys) {
    let switchKeyNow = false;
    for (const model of models) {
      if (switchKeyNow) break;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 22000);
      try {
        const parts: any[] = [];
        if (inlineImageData) {
          parts.push({
            inlineData: {
              mimeType: inlineImageData.mimeType,
              data: inlineImageData.data
            }
          });
        }
        parts.push({ text: user });

        const generationConfig: any = {
          temperature: 0.1,
          maxOutputTokens: 2500,
          responseMimeType: "application/json"
        };
        if (model.startsWith('gemini-2.5')) {
          generationConfig.thinkingConfig = { thinkingBudget: 0 };
        }

        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ parts }],
            generationConfig
          })
        });

        if (res.ok) {
          const data = await res.json() as any;
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) return { text };
          lastErrorReason = 'AI ไม่ได้ส่งข้อความตอบกลับ';
        } else {
          const errBody = await res.json().catch(() => ({})) as any;
          const errMsg = errBody?.error?.message || `HTTP ${res.status}`;
          console.warn(`[OCR PROCESS] Gemini ${model} failed (${res.status}):`, errMsg);
          if (res.status === 400 || res.status === 403) {
            lastErrorReason = `API Key ไม่ถูกต้องหรือถูกจำกัดสิทธิ์ (${res.status})`;
            if (errMsg.toLowerCase().includes('api key')) switchKeyNow = true;
          } else if (res.status === 429) {
            lastErrorReason = 'โควตา Gemini API เต็มชั่วคราว (429)';
          } else if (res.status === 404) {
            lastErrorReason = `ไม่พบโมเดล ${model} (404)`;
          } else {
            lastErrorReason = `Gemini API error (${res.status})`;
          }
        }
      } catch (e: any) {
        if (e?.name === 'AbortError') {
          lastErrorReason = 'การประมวลผล OCR ใช้เวลานานเกินกำหนด (Timeout 25s)';
        } else {
          lastErrorReason = 'ไม่สามารถเชื่อมต่อ Gemini API ได้';
        }
        console.warn(`[OCR PROCESS] Gemini error on model ${model}:`, e);
      } finally {
        clearTimeout(timeoutId);
      }
    }
  }
  return { text: '', errorReason: lastErrorReason || 'AI ไม่สามารถอ่านเอกสารได้' };
}

/** ฟังก์ชันส่ง Telegram Message พร้อม fallback plain text เมื่อ entity parse error */
async function sendTelegramMessage(botToken: string, chatId: number | string, text: string, replyMarkup?: any) {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: text.substring(0, 4000),
        parse_mode: 'HTML',
        reply_markup: replyMarkup
      }),
    });

    if (!res.ok) {
      const err: any = await res.json().catch(() => ({}));
      // หากเกิด HTML parse error ให้ส่งแบบ Clean Plain text ทันที
      if (err?.description?.includes("can't parse entities")) {
        const cleanText = text.replace(/<[^>]+>/g, '').substring(0, 4000);
        await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: cleanText,
            reply_markup: replyMarkup
          }),
        });
      }
    }
  } catch (tgErr) {
    console.warn('[OCR PROCESS] Telegram send warning:', tgErr);
  }
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Content-Type': 'application/json'
};

export default async function handler(req: any, res?: any): Promise<any> {
  const sendJson = (status: number, data: any) => {
    if (res && typeof res.status === 'function') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      return res.status(status).json(data);
    }
    return new Response(JSON.stringify(data), { 
      status, 
      headers: corsHeaders 
    });
  };

  // 1. รองรับ CORS Preflight
  if (req.method === 'OPTIONS') {
    if (res && typeof res.status === 'function') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      return res.status(204).end();
    }
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return sendJson(405, { message: 'Method not allowed' });
  }

  // 2. Parse Request Body แบบ Universal
  let body: any = {};
  try {
    if (req.body && typeof req.body === 'object') {
      body = req.body;
    } else if (typeof req.json === 'function') {
      body = await req.json();
    } else if (typeof req.body === 'string') {
      body = JSON.parse(req.body);
    }
  } catch (e) {
    console.warn('[OCR PROCESS] Body parsing warning:', e);
    body = {};
  }

  const processTask = async () => {
    const { docId, fileUrl, silent = false } = body || {};
    if (!docId || !fileUrl) return;

    let supabase: any = null;
    let botToken: string | undefined = undefined;

    try {
      supabase = getSupabase();

      // 1. ดึงข้อมูล Settings & Teachers (Rule C: ไม่ระบุ school_id)
      const { data: settings } = await supabase
        .from('settings')
        .select('school_name, telegram_bot_token, telegram_group_id, gemini_api_key, ai_cowork_api_key, current_academic_year, google_vision_api_key, custom_sop')
        .limit(1)
        .maybeSingle();

      if (!settings) return;
      const combinedKeys = [
        settings.gemini_api_key || '',
        settings.ai_cowork_api_key || '',
        process.env.GEMINI_API_KEY || '',
        process.env.VITE_GEMINI_API_KEY || ''
      ]
        .flatMap(k => k.split(/[\n,;\s]+/))
        .map(k => k.trim())
        .filter(Boolean);
      const apiKey = Array.from(new Set(combinedKeys)).join(',');
      botToken = settings.telegram_bot_token;

      // ดึงรายชื่อครูและประวัติการมอบหมายงาน 120 รายการล่าสุดคู่ขนานกัน (Historical Assignment Telemetry)
      const [teachersRes, assignmentsRes] = await Promise.all([
        supabase
          .from('teachers')
          .select('id, prefix, first_name, last_name, position, department')
          .eq('status', 'active'),
        supabase
          .from('doc_assignments')
          .select('assignee_id, status, incoming_docs(subject, from_agency)')
          .order('created_at', { ascending: false })
          .limit(120)
      ]);

      const teachers = teachersRes.data || [];
      const recentAssignments = assignmentsRes.data || [];

      // สรุปสถิติภาระงานค้าง (Active Workload) และประวัติงานจริงในอดีต (Expertise Profile Tags)
      const teacherWorkloads: Record<string, number> = {};
      const teacherPastTopics: Record<string, string[]> = {};

      recentAssignments.forEach((asg: any) => {
        const tId = asg.assignee_id;
        if (!tId) return;
        if (asg.status === 'pending') {
          teacherWorkloads[tId] = (teacherWorkloads[tId] || 0) + 1;
        }
        const incDoc = asg.incoming_docs;
        const subj = incDoc?.subject;
        if (subj && subj !== '-' && subj !== 'หนังสือรับ' && !subj.startsWith('จองเลข')) {
          if (!teacherPastTopics[tId]) teacherPastTopics[tId] = [];
          const cleanSubj = subj.length > 38 ? subj.substring(0, 35) + '...' : subj;
          if (teacherPastTopics[tId].length < 4 && !teacherPastTopics[tId].includes(cleanSubj)) {
            teacherPastTopics[tId].push(cleanSubj);
          }
        }
      });

      const teachersListStr = teachers.map((t: any) => {
        const name = `${t.prefix || ''}${t.first_name} ${t.last_name}`;
        const dept = t.department || 'ไม่ระบุ';
        const pos = t.position || 'ครู';
        const pendingCount = teacherWorkloads[t.id] || 0;
        const topics = teacherPastTopics[t.id] || [];
        const topicsStr = topics.length > 0 ? ` | งานที่เคยรับผิดชอบในอดีต: [${topics.join(', ')}]` : ' | (ยังไม่มีประวัติงานในระบบ)';
        const workloadStr = `ภาระงานค้าง: ${pendingCount} เรื่อง`;
        return `- ครู ID: "${t.id}" | ชื่อ: ${name} (${pos}, ฝ่าย: ${dept}) [${workloadStr}${topicsStr}]`;
      }).join('\n');

      // 2. ดาวน์โหลดไฟล์เอกสารเพื่อนำมาทำ OCR (พร้อม Timeout 20 วินาที และตรวจป้องกันหน้า HTML จาก Google Drive)
      let inlineImageData: { mimeType: string, data: string } | undefined = undefined;
      const directDownloadUrl = getDirectDownloadUrl(fileUrl);
      
      const fileController = new AbortController();
      const fileTimeout = setTimeout(() => fileController.abort(), 20000);

      const fileRes = await fetch(directDownloadUrl, { signal: fileController.signal, redirect: 'follow' });
      clearTimeout(fileTimeout);

      if (!fileRes.ok) {
        throw new Error(`ไม่สามารถดาวน์โหลดไฟล์เอกสารได้ (HTTP ${fileRes.status})`);
      }

      const contentType = (fileRes.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) {
        throw new Error('ลิงก์ไฟล์คืนค่าเป็นหน้าเว็บ HTML (Google Drive อาจติดหน้ายืนยัน/ยังไม่เปิดสิทธิ์ดาวน์โหลด)');
      }

      const arrayBuffer = await fileRes.arrayBuffer();
      const base64Data = Buffer.from(arrayBuffer).toString('base64');
      const isPdf = fileUrl.toLowerCase().endsWith('.pdf') || contentType.includes('pdf');
      const mimeType = isPdf ? 'application/pdf' : 'image/jpeg';
      inlineImageData = { mimeType, data: base64Data };

      const customSop = (settings?.custom_sop || '').trim();

      // 3. Single-Pass Multimodal Extraction: สกัดทั้ง Text ฉบับเต็ม, Metadata และวิเคราะห์ผู้รับมอบหมายจากประวัติจริง
      const systemPrompt = `คุณคือผู้เชี่ยวชาญสารบรรณอิเล็กทรอนิกส์และ OCR เอกสารราชการไทย
หน้าที่ของคุณคืออ่านเอกสารที่ได้รับ และตอบกลับเป็น JSON เท่านั้น โดยมีโครงสร้างดังนี้:
{
  "extracted_text": "เนื้อหาทั้งหมดที่อ่านได้จากเอกสาร (รักษารูปแบบ Markdown และหัวข้อ)",
  "doc_number": "เลขที่หนังสือของผู้ส่ง เช่น ศธ 04225/2666 หรือ ที่ 29/2569 (ถ้าไม่มีให้ใส่ null)",
  "subject": "ชื่อเรื่องของหนังสือ (สกัดจาก 'เรื่อง:' หรือสาระสำคัญ ห้ามใช้ชื่อหน่วยงานหรือหัวกระดาษ)",
  "from_agency": "ชื่อหน่วยงานผู้ส่ง (สกัดจาก 'จาก:' หรือหัวจดหมาย)",
  "doc_date": "วันที่หนังสือในรูปแบบ YYYY-MM-DD (ถ้าไม่ทราบให้ใส่ null)",
  "urgency": "ปกติ หรือ ด่วน หรือ ด่วนมาก หรือ ด่วนที่สุด",
  "summary": "สรุปสาระสำคัญของหนังสือ 1-2 ประโยค ระบุวัตถุประสงค์และสิ่งที่ต้องดำเนินการ",
  "action_deadline": "วันที่ต้องส่งงาน/หมดเขต ในรูปแบบ YYYY-MM-DDTHH:mm:ssZ (ถ้าไม่มีใส่ null)",
  "suggested_assignee_id": "ID ของครูจากรายชื่อด้านล่างที่เหมาะสมที่สุดในการรับผิดชอบงานนี้ (หากไม่แน่ใจให้ใส่ null)",
  "suggested_assignee_name": "ชื่อ-นามสกุลครูจากรายชื่อที่เหมาะสมที่สุดในการรับผิดชอบงานนี้",
  "suggested_assignee_dept": "ฝ่ายที่ควรรับผิดชอบ เช่น งานวิชาการ, งานบริหารงานบุคคล, งานงบประมาณและแผน, งานบริหารทั่วไป, กิจการนักเรียน",
  "suggested_reason": "เหตุผลสั้นๆ 1 ประโยค ทำไมจึงแนะนำครูท่านนี้ โดยวิเคราะห์เปรียบเทียบจากงานที่เคยรับผิดชอบในอดีต หรือสายงานบังคับบัญชา พร้อมระบุสถานะงานค้าง"
}

กฎการวิเคราะห์ผู้รับผิดชอบงานที่เหมาะสม (Smart Assignee Engine):
1. นำสาระสำคัญและชื่อเรื่องของหนังสือฉบับนี้ ไปเปรียบเทียบกับ "งานที่เคยรับผิดชอบในอดีต" ของครูแต่ละท่านเป็นอันดับแรก หากตรงกับงานเฉพาะ (เช่น ปัจจัยพื้นฐาน CCT, นม/อาหารกลางวัน, พัสดุ/จัดซื้อจัดจ้าง, สอบ O-NET/NT, งานบุคลากร/อัตราจ้าง) ให้แนะนำครูท่านที่เคยปฏิบัติงานนั้น
2. หากเป็นเรื่องใหม่ที่ไม่เคยมีในประวัติงาน ให้แนะนำ "หัวหน้าฝ่าย" ที่ตรงกับฝ่ายงานนั้นตามสายการบังคับบัญชา
3. พิจารณาภาระงานค้าง (หากงานค้างสะสมเกิน 5 เรื่อง ให้ชั่งน้ำหนักเลือกผู้ร่วมฝ่ายท่านอื่นหากเหมาะสมใกล้เคียงกัน)
4. ระบุ ID ของครูที่เลือกในฟิลด์ "suggested_assignee_id" และชื่อใน "suggested_assignee_name" พร้อมเหตุผลสรุปใน "suggested_reason"

รายชื่อครูและบุคลากรในโรงเรียน พร้อมประวัติงานจริงและภาระงานค้าง:
${teachersListStr}
${customSop ? `\n[แนวปฏิบัติเฉพาะและภาระงานของโรงเรียน (SOP)]:\n${customSop}\n` : ''}
`;

      const userPrompt = "โปรดอ่านเอกสารฉบับนี้ แล้วสกัดข้อมูลสำคัญทั้งหมดตามโครงสร้าง JSON ที่กำหนดอย่างละเอียดถูกต้อง";
      const aiResult = await callGemini(systemPrompt, userPrompt, apiKey, inlineImageData);
      const aiResponseJson = aiResult.text;

      if (!aiResponseJson) {
        throw new Error(aiResult.errorReason || 'AI ไม่สามารถอ่านเอกสารได้');
      }

      let parsedInfo: any = {};
      try {
        const cleaned = aiResponseJson.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const jsonMatch = cleaned.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          parsedInfo = Array.isArray(parsed) ? (parsed[0] || {}) : parsed;
        }
      } catch (e) {
        console.error('[OCR PROCESS] JSON parse error:', e);
        throw new Error('AI ตอบกลับไม่เป็นรูปแบบ JSON ที่สมบูรณ์');
      }

      if (!parsedInfo.doc_number && !parsedInfo.subject && !parsedInfo.summary && !parsedInfo.extracted_text) {
        throw new Error('AI อ่านเอกสารแล้วแต่ไม่พบข้อมูลสำคัญในเอกสาร');
      }

      const extractedText = parsedInfo.extracted_text || '';

      // Phase 2: Matching หาครูที่ตรงจาก ID, ชื่อ (SOP/ประวัติงาน) หรือฝ่ายงานตามกฎสายการบังคับบัญชา
      let matchedTeacher: any = null;
      let suggestedReason = (parsedInfo.suggested_reason || '').trim();

      if (teachers && teachers.length > 0) {
        const rawSuggestedId = (parsedInfo.suggested_assignee_id || '').trim();
        const suggestedName = (parsedInfo.suggested_assignee_name || '').toLowerCase().trim();
        const suggestedDept = (parsedInfo.suggested_assignee_dept || '').toLowerCase().trim();

        // 1. ตรวจสอบจาก ID ที่ AI ระบุตรงจากรายการ
        if (rawSuggestedId) {
          matchedTeacher = teachers.find((t: any) => t.id === rawSuggestedId) || null;
        }

        // 2. หากยังไม่พบ ID ให้ตรวจสอบชื่อตรงจาก SOP / ประวัติงานในอดีต
        if (!matchedTeacher && suggestedName) {
          matchedTeacher = teachers.find((t: any) => {
            const firstName = (t.first_name || '').toLowerCase().trim();
            const lastName = (t.last_name || '').toLowerCase().trim();
            const fullName = `${t.prefix || ''}${firstName} ${lastName}`.toLowerCase();
            return fullName.includes(suggestedName) ||
                   suggestedName.includes(firstName) ||
                   suggestedName.includes(lastName);
          }) || null;
        }

        // 3. แมตช์ตามฝ่ายงาน โดยส่งหา "หัวหน้าฝ่าย" ก่อนเสมอ (Department Head Hierarchy)
        if (!matchedTeacher && suggestedDept) {
          const deptKeywords = [
            { key: 'วิชาการ', label: 'วิชาการ' },
            { key: 'งบประมาณ', label: 'งบประมาณ' },
            { key: 'บุคคล', label: 'บุคคล' },
            { key: 'บริหารทั่วไป', label: 'บริหารทั่วไป' },
            { key: 'ทั่วไป', label: 'บริหารทั่วไป' },
            { key: 'กิจการนักเรียน', label: 'กิจการนักเรียน' }
          ];

          const matchedKeyword = deptKeywords.find(k => suggestedDept.includes(k.key));
          if (matchedKeyword) {
            const targetKey = matchedKeyword.key;
            // 3.1 First Priority: หัวหน้าฝ่าย
            const headTeacher = teachers.find((t: any) => {
              const d = (t.department || '').toLowerCase();
              const p = (t.position || '').toLowerCase();
              const isHead = d.includes('หัวหน้า') || p.includes('หัวหน้า');
              return isHead && (d.includes(targetKey) || p.includes(targetKey));
            });

            if (headTeacher) {
              matchedTeacher = headTeacher;
              if (!suggestedReason) suggestedReason = `แนะนำตามสายงานหัวหน้าฝ่าย${targetKey} (โครงการใหม่/ยังไม่มีประวัติเฉพาะ)`;
            } else {
              // 3.2 Second Priority: ครูคนอื่นในฝ่าย
              matchedTeacher = teachers.find((t: any) => {
                const d = (t.department || '').toLowerCase();
                const p = (t.position || '').toLowerCase();
                return d.includes(targetKey) || p.includes(targetKey);
              }) || null;
              if (matchedTeacher && !suggestedReason) {
                suggestedReason = `แนะนำตามบุคลากรในฝ่าย${targetKey}`;
              }
            }
          }
        }

        // หากยังไม่มีเหตุผล ให้สร้างเหตุผลอัตโนมัติตามประวัติงาน
        if (matchedTeacher && !suggestedReason) {
          const pastList = teacherPastTopics[matchedTeacher.id] || [];
          if (pastList.length > 0) {
            suggestedReason = `ตรงตามประวัติที่เคยรับผิดชอบงานในอดีต (${pastList.slice(0, 2).join(', ')})`;
          } else {
            suggestedReason = `แนะนำตามสายงาน ${matchedTeacher.department || 'ประจำฝ่าย'}`;
          }
        }
      }

      // 4. ดึงข้อมูลเดิมของ incoming_docs
      const { data: currentDoc } = await supabase.from('incoming_docs')
        .select('remark, subject, from_agency, doc_number').eq('id', docId).single();
      
      let existingRemarkObj: any = {};
      if (currentDoc?.remark) {
        try {
          existingRemarkObj = typeof currentDoc.remark === 'string' && currentDoc.remark.startsWith('{') 
            ? JSON.parse(currentDoc.remark) 
            : { summary_text: currentDoc.remark };
        } catch (e) {
          existingRemarkObj = { summary_text: currentDoc.remark };
        }
      }

      // เก็บเลขที่หนังสือผู้ส่ง และสรุป AI อย่างปลอดภัย
      if (parsedInfo.doc_number) {
        const arabicDocNum = toArabicNumerals(parsedInfo.doc_number);
        if (!existingRemarkObj.sender_doc_number) {
          existingRemarkObj.sender_doc_number = arabicDocNum;
        } else {
          existingRemarkObj.ocr_doc_number = arabicDocNum;
        }
      }

      if (parsedInfo.summary) {
        existingRemarkObj.ai_summary = parsedInfo.summary;
        if (!existingRemarkObj.proposal_summary) {
          existingRemarkObj.proposal_summary = parsedInfo.summary;
        }
      }

      if (matchedTeacher) {
        existingRemarkObj.suggested_teacher_id = matchedTeacher.id;
        existingRemarkObj.suggested_teacher_name = `${matchedTeacher.prefix || ''}${matchedTeacher.first_name} ${matchedTeacher.last_name}`;
        if (suggestedReason) {
          existingRemarkObj.suggested_reason = suggestedReason;
        }
      }

      const updatePayload: any = {
        extracted_text: extractedText,
        auto_processed_at: new Date().toISOString(),
        ai_status: 'success',
        remark: JSON.stringify(existingRemarkObj)
      };

      if (parsedInfo.subject && (!currentDoc?.subject || currentDoc.subject === 'หนังสือรับ' || currentDoc.subject === '-' || currentDoc.subject === '')) {
        updatePayload.subject = parsedInfo.subject;
      }
      if (parsedInfo.from_agency && (!currentDoc?.from_agency || currentDoc.from_agency === '-' || currentDoc.from_agency === '')) {
        updatePayload.from_agency = parsedInfo.from_agency;
      }
      if (parsedInfo.doc_date) updatePayload.doc_date = parsedInfo.doc_date;
      if (parsedInfo.urgency) updatePayload.urgency = parsedInfo.urgency;
      if (parsedInfo.action_deadline) updatePayload.action_deadline = parsedInfo.action_deadline;
      if (matchedTeacher) updatePayload.suggested_assignee_id = matchedTeacher.id;

      await supabase
        .from('incoming_docs')
        .update(updatePayload)
        .eq('id', docId);

      // 5. บันทึกเข้า RAG Knowledge Base (`school_knowledge`) แบบ Batch Upsert ในคราวเดียว!
      if (extractedText) {
        const docSubject = parsedInfo.subject || currentDoc?.subject || 'หนังสือรับ';
        const chunkSize = 1500;
        const knowledgeRows = [];

        for (let i = 0; i < extractedText.length; i += chunkSize) {
          knowledgeRows.push({
            document_name: `[หนังสือรับ] ${docSubject} (ส่วน ${Math.floor(i / chunkSize) + 1})`,
            chunk_text: extractedText.substring(i, i + chunkSize),
            source_doc_id: docId,
            source_type: 'incoming_doc'
          });
        }

        if (knowledgeRows.length > 0) {
          await supabase.from('school_knowledge').upsert(knowledgeRows, { onConflict: 'document_name' });
        }
      }

      // 6. แจ้งเตือนเข้า Telegram ผอ. / กลุ่ม (ข้ามเมื่อ silent = true เพื่อไม่ให้แจ้งเตือนซ้ำ)
      if (botToken && !silent) {
        let aiConfidence = 0;
        if (parsedInfo.doc_number) aiConfidence++;
        if (parsedInfo.subject) aiConfidence++;
        if (parsedInfo.summary) aiConfidence++;
        if (parsedInfo.action_deadline) aiConfidence++;
        if (matchedTeacher) aiConfidence++;
        const totalFields = 5;

        const suggestedTeacherName = matchedTeacher
          ? `${matchedTeacher.prefix || ''}${matchedTeacher.first_name} ${matchedTeacher.last_name}`
          : '';

        const displaySubject = updatePayload.subject || currentDoc?.subject || parsedInfo.subject || 'ไม่ระบุ';
        const proposalSummary = existingRemarkObj.proposal_summary || '';

        let notifyMsg = `📄 <b>สแกนอ่านหนังสือรับสำเร็จเรียบร้อย!</b>\n\n`;
        notifyMsg += `📌 <b>เลขรับที่:</b> <code>${escapeHtml(currentDoc?.doc_number || '-')}</code>\n`;
        notifyMsg += `<b>เรื่อง:</b> ${escapeHtml(displaySubject)}\n`;
        notifyMsg += `<b>เลขที่หนังสือ (ผู้ส่ง):</b> ${escapeHtml(toArabicNumerals(parsedInfo.doc_number || '') || '-')}\n`;
        
        if (proposalSummary) {
          notifyMsg += `📝 <b>เนื้อหาที่เสนอ:</b> ${escapeHtml(proposalSummary)}\n`;
        }
        notifyMsg += `\n`;
        notifyMsg += `<b>สรุปสาระสำคัญ (AI):</b> ${parsedInfo.summary ? `"${escapeHtml(parsedInfo.summary)}"` : '<i>(วิเคราะห์ไม่ได้)</i>'}\n`;
        
        if (parsedInfo.action_deadline) {
          const deadlineDate = new Date(parsedInfo.action_deadline).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
          notifyMsg += `⏰ <b>กำหนดการดำเนินการ:</b> <u>${deadlineDate}</u>\n`;
        } else {
          notifyMsg += `⏰ <b>กำหนดการดำเนินการ:</b> <i>(ไม่พบในเอกสาร)</i>\n`;
        }

        if (suggestedTeacherName) {
          notifyMsg += `🧑‍🏫 <b>ครูผู้รับงานที่ AI แนะนำ:</b> <b>${escapeHtml(suggestedTeacherName)}</b>\n`;
          if (suggestedReason) {
            notifyMsg += `🎯 <b>เหตุผลที่แนะนำ:</b> <i>${escapeHtml(suggestedReason)}</i>\n`;
          }
        } else if (parsedInfo.suggested_assignee_dept) {
          notifyMsg += `🧑‍🏫 <b>ครูผู้รับงานที่ AI แนะนำ:</b> <i>(ฝ่ายที่ควรรับ: ${escapeHtml(parsedInfo.suggested_assignee_dept)})</i>\n`;
        } else {
          notifyMsg += `🧑‍🏫 <b>ครูผู้รับงานที่ AI แนะนำ:</b> <i>(กรุณาเลือกด้วยตนเอง)</i>\n`;
        }
        notifyMsg += `\n🤖 <i>AI วิเคราะห์ได้ ${aiConfidence}/${totalFields} ฟิลด์</i>`;

        const inlineButtons: any[] = [];
        if (matchedTeacher) {
          inlineButtons.push([{
            text: `✅ มอบหมาย ${suggestedTeacherName} ทันที`,
            callback_data: `action=sm_asg&id=${docId}`
          }]);
        }
        inlineButtons.push([{
          text: `✍️ เลือกครูท่านอื่น / ระบุคำสั่งเอง`,
          callback_data: `action=start_assign&id=${docId}`
        }]);

        // ส่งให้ ผอ. / รักษาการ ผอ. ส่วนตัว
        const directors = await fetchExecutiveRecipientProfiles(supabase, settings);
        if (directors.length > 0) {
          for (const dir of directors) {
            if (dir.telegram_chat_id) {
              await sendTelegramMessage(botToken, dir.telegram_chat_id, notifyMsg, { inline_keyboard: inlineButtons });
            }
          }
        }

        // Rule B: ส่งเข้ากลุ่มเสนอหนังสือ
        const rawGroupId = settings.telegram_group_id || '';
        const proposalGroupId = rawGroupId.split('|')[1]?.trim() || rawGroupId.split('|')[0]?.trim();
        if (proposalGroupId) {
          await sendTelegramMessage(botToken, proposalGroupId, notifyMsg, { inline_keyboard: inlineButtons });
        }
      }

    } catch (err: any) {
      console.error('[OCR PROCESS ERROR]', err);
      try {
        await supabase.from('incoming_docs').update({ ai_status: 'failed' }).eq('id', docId);
        if (botToken && !silent) {
          const admins = await fetchExecutiveRecipientProfiles(supabase, undefined, true);
          if (admins.length > 0) {
            for (const adm of admins) {
              if (adm.telegram_chat_id) {
                const alertMsg = `⚠️ <b>แจ้งเตือนข้อผิดพลาด OCR</b>\n\nเกิดข้อผิดพลาดขณะวิเคราะห์เอกสาร ID: <code>${docId}</code>\n❌ <b>รายละเอียด:</b> ${escapeHtml(err.message || 'Unknown error')}`;
                await sendTelegramMessage(botToken, parseInt(adm.telegram_chat_id), alertMsg);
              }
            }
          }
        }
      } catch (alertErr) {
        console.error('[OCR ALERT ERROR]', alertErr);
      }
    }
  };

  try {
    waitUntil(processTask());
  } catch (waitUntilErr) {
    console.warn('[OCR PROCESS] waitUntil fallback:', waitUntilErr);
    processTask().catch(e => console.error('[DETACHED OCR TASK ERROR]', e));
  }

  return sendJson(200, {
    ok: true,
    message: 'เริ่มต้นประมวลผล OCR และความจำ RAG เรียบร้อยแล้ว'
  });
}


