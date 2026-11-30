---
description: กฎสถาปัตยกรรม Backend, Vercel API, Supabase และ Deploy ของ school-admin-multischool (Rules A-F, J, L-RAG)
always_on: true
---

## 🏫 กฎเฉพาะโปรเจกต์ school-admin-multischool (C:\Users\bkky9\OneDrive\Desktop\school-admin-multischool)

### Rule A — Vercel API Universal Dual-Runtime Handler Pattern
- **ห้าม** `import type { VercelRequest, VercelResponse } from '@vercel/node'` เด็ดขาด เพราะ `@vercel/node` ไม่ได้ติดตั้งใน project
- ทุก API handler ใน `api/*.ts` ต้องใช้รูปแบบ **Universal Dual-Runtime Handler** ที่รองรับทั้ง Node.js Serverless runtime (`res.status().json()`) และ Web Standard (`new Response`) เพื่อป้องกันปัญหา **HTTP 504 Gateway Timeout**:
  ```typescript
  declare const process: any;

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
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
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
      return new Response(null, { status: 204 });
    }

    // 2. Parse Body แบบ Universal
    let body: any = {};
    try {
      if (req.body && typeof req.body === 'object') body = req.body;
      else if (typeof req.json === 'function') body = await req.json();
      else if (typeof req.body === 'string') body = JSON.parse(req.body);
    } catch { body = {}; }

    // Business Logic...
    return sendJson(200, { success: true });
  }
  ```

### Rule B — Telegram Group ID เป็น Pipe-Separated String
- `settings.telegram_group_id` เก็บข้อมูล 2 กลุ่มในรูปแบบ `"centralId|proposalId"` คั่นด้วย `|`
- ต้อง parse เสมอก่อนใช้งาน:
  - `.split('|')[0]?.trim()` → **กลุ่มส่วนกลาง** (แจ้งเตือนทั่วไป / Deadline Reminder)
  - `.split('|')[1]?.trim()` → **กลุ่มเสนอหนังสือ** (OCR เกษียณหนังสือ)

### Rule C — Multi-School Architecture = Separate Supabase Projects
- แต่ละโรงเรียนมี Supabase Project และ Vercel Deploy **แยกกันคนละ instance** ไม่ได้ใช้ฐานข้อมูลร่วมกัน
- **ห้ามเพิ่ม** `school_id` ใน `settings` table หรือใช้ `.eq('school_id', ...)` filter ใน settings query
- `settings` table มีเพียง 1 row ต่อ 1 โรงเรียนเสมอ
- project ใช้ **Vercel Serverless Functions** (`api/*.ts`) ไม่ใช่ Supabase Edge Functions

### Rule D — DB-First & Instant Optimistic UI State Transition
- เมื่อมีการเปลี่ยนสถานะหนังสือ (เช่น เสนอหนังสือ, เกษียณสั่งการ, มอบหมายงาน, แทงหนังสือ):
  1. **DB Update อันดับแรก (DB-First)**: ต้องสั่ง `await supabase.from(...).update(...)` ทันที
  2. **UI Update ทันที (Instant Optimistic UI)**: อัปเดต React State ในหน้าจอทันที เพื่อให้ป้ายสถานะเปลี่ยนสี/ข้อความในเสี้ยววินาที เคลียร์ Checkbox และหยุดสถานะ Loading ของปุ่มทันที
  3. **Non-blocking Concurrent Notification**: ส่งแจ้งเตือนภายนอก (LINE Notify / LINE Flex / Telegram) ด้วย `Promise.allSettled` แบบคู่ขนานในพื้นหลัง **ห้าม** นำ Network latency ของภายนอกมาบล็อกการเปลี่ยนสถานะบนหน้าจอหรือในฐานข้อมูล

### Rule E — Multi-School Remote & Deployment Disambiguation
- โครงสร้าง Remote ในเครื่อง:
  - `origin` = `https://github.com/officebkky-sketch/school-admin.git` (Repo หลัก สำหรับโรงเรียนที่ 1 `school-admin-psi` และ Production `school-admin-multischool`)
  - `school2` = `https://github.com/wtkpl2office-sudo/school-admin.git` (Repo สำหรับโรงเรียนที่ 2 `school-admin-lime`)
- ทุกการแก้ไขฟีเจอร์และบั๊ก ให้ push เข้า `origin multischool` เป็นแกนหลักเสมอ
- สำหรับโรงเรียนที่ 2: ให้ตั้ง Vercel Dashboard ของ `school-admin-lime` เชื่อมต่อ Git กับ `officebkky-sketch/school-admin` (Branch `multischool`) โดยตรง เพื่อให้อัปเดตโค้ดพร้อมกันอัตโนมัติ โดยที่ Supabase URL และ Service Key ยังคงแยกคนละ instance ตาม Rule C 100%

#### 1. Cross-Remote Investigation & Zero-Rewrite Protocol (กฎการกู้คืนฟีเจอร์ที่หายไป)
- เมื่อผู้ใช้แจ้งว่า "ฟีเจอร์ที่เคยทำไว้หายไป":
  1. **ห้ามเขียนใหม่ซ้ำซ้อนทันที**: ให้สั่ง `git fetch origin multischool` และ `git fetch school2 multischool` เพื่อตรวจสอบสถานะความแตกแขนง (Diverged commits) ของทั้งสองฝั่งก่อนเสมอ
  2. **สืบค้นข้าม Session และ Remote**: ตรวจสอบ `git log origin/multischool..school2/multischool`, `git reflog`, และบันทึกประวัติใน `~/.gemini/antigravity-cli/brain/` เพื่อค้นหาคอมมิตและไฟล์เดิม
  3. **Clean Merge & Build Gate**: รวมสายโค้ดด้วย `git merge` และต้องรัน `npm run build` (`tsc -b && vite build`) ให้ผ่าน 100% ก่อน push เสมอ

#### 2. Fast-Track Production Deploy Standard (มาตรฐานคำสั่ง "สั่ง deploy ด้วย")
- **ข้อควรระวัง `.env.production.local` Masking (บทเรียน 30 พ.ย. 2569):**
  - หลีกเลี่ยงการใช้ `--prebuilt` หากในเครื่องมีไฟล์ `.env.production.local` หรือ `.vercel/.env.production.local` จาก `vercel env pull` ที่มีค่า `VITE_SUPABASE_URL=""` ว่าง (เพราะ Vercel Mask Sensitive Vars เป็นสตริงว่างและจะไปทับ `.env` ทำให้หน้า Production หลุดไปหน้าตั้งค่าโรงเรียน)
  - ให้ใช้ **Remote Build** บนเซิร์ฟเวอร์ Vercel โดยตรงภายใต้ scope ที่ถูกต้องเสมอ เพื่อให้ Vercel ฉีดตัวแปร Production ตัวจริงเข้าทั้ง Frontend และ Serverless Functions:
  ```bash
  npx vercel deploy --prod --yes --scope officebkky-school-admin
  ```
- **Node 24 ESM Relative Import Rule (สำหรับ `api/*.ts`):**
  - เนื่องจากโปรเจกต์ตั้ง `"type": "module"` และรันบน `nodejs24.x` หากไฟล์ใน `api/*.ts` import โมดูลจาก `../src/lib/...` ต้องใส่นามสกุล `.js` เสมอ (เช่น `import { ... } from '../src/lib/pdfService.js'`) มิฉะนั้น Serverless Function จะเกิด `ERR_MODULE_NOT_FOUND`
- ตรวจสอบความพร้อมของระบบด้วยการ curl เช็ค HTTP Status 200 และเปิดตรวจหน้าเว็บจริงบน Production URL (`https://school-admin-psi.vercel.app`) ทันที

#### 3. Primary Production Target Disambiguation (ข้อห้าม Deploy ผิดบัญชี)
- **โรงเรียนที่ 1 (บ้านควนโคกยา)**: 
  - Production URL จริง: **`https://school-admin-psi.vercel.app`**
  - Vercel Scope / Team: **`officebkky-school-admin`** (Project: `school-admin`)
  - *ข้อพึงระวังขั้นเด็ดขาด:* ห้าม Deploy ขึ้นบัญชี `hourmir2-3686/school-admin-multischool` เด็ดขาด เพราะเป็นเพียงโปรเจกต์ทดสอบส่วนตัว ไม่ใช่ Production ของโรงเรียน
- **โรงเรียนที่ 2**:
  - Production URL จริง: **`https://school-admin-lime.vercel.app`**
  - Git Remote: `school2` (`https://github.com/wtkpl2office-sudo/school-admin.git`)

### Rule F — AiPASS-First Autonomous Delegation & Executive Synthesis Mandate (กฎเหล็กสูงสุด)
- **หลักการประหยัด Token สูงสุด**: ทุกการทำงาน การคิดเชิงเหตุผล (Reasoning), การเขียนโค้ด (Coding), การคำนวณระเบียบพัสดุ/งบประมาณ, และการร่างเอกสารราชการ **จะต้องเรียกใช้ทีมผู้เชี่ยวชาญ AiPASS ก่อนเสมอ** (ผ่าน aipass_router.py หรือ Subagents ประจำทีม: `aipass_saraban_lead`, `aipass_rag_intelligence`, `aipass_bot_expert`, `aipass_school_ops`, `aipass_student_telemetry`, `aipass_cloud_architect`)
- **บทบาทและหน้าที่ของ Antigravity**:
  1. **ตัวกระจายงาน (Orchestrator & Dispatcher)**: วิเคราะห์โจทย์และส่งต่องานไปยังโมเดล AiPASS ที่เชี่ยวชาญที่สุดในสายงานนั้นๆ
  2. **ผู้สังเคราะห์และตรวจสอบด่านสุดท้าย (Executive Synthesizer & Quality Gate)**: รวบรวมผลลัพธ์จาก AiPASS ตรวจสอบความถูกต้อง (Verification / Build & Lint) ดำเนินการทางเทคนิค และสังเคราะห์รายงานผลสรุปเชิงบริหารที่กระชับ ตรงจุด นำเสนอต่อผู้ใช้งานเสมอ

### Rule J — Supabase Post-October 30 Data API Explicit GRANT Invariant
1. **Existing Tables Zero-Disruption**:
   - ตารางเดิมที่มีอยู่ใน schema `public` ก่อนวันที่ 30 ตุลาคม 2567/2024 ยังคงได้รับสิทธิ์เดิมและเข้าถึงผ่าน Data API (supabase-js, PostgREST, GraphQL) ได้ตามปกติ 100% โดยไม่ต้องแก้ไขใดๆ
2. **Explicit GRANT Requirement on New Tables & Migrations**:
   - นับตั้งแต่วันที่ 30 ตุลาคม เป็นต้นไป ตารางใหม่ทุกตารางที่สร้างขึ้นใน schema `public` (ทั้งผ่าน New Migration, Supabase Studio, Preview Branches, หรือ `supabase db reset`) Supabase จะไม่มอบสิทธิ์ Data API อัตโนมัติอีกต่อไป
   - ในไฟล์ Migration หรือคำสั่ง SQL ที่สร้างตารางใหม่ จะต้องรันคำสั่งกำหนดสิทธิ์ (Explicit GRANT) แนบท้ายตารางนั้นๆ เสมอ:
     ```sql
     -- สิทธิ์สำหรับ Authenticated Users (ล็อกอินเข้าระบบ)
     GRANT SELECT, INSERT, UPDATE, DELETE ON public.your_table TO authenticated;

     -- สิทธิ์สำหรับ Service Role (เบื้องหลัง / Cron / Serverless Backend)
     GRANT SELECT, INSERT, UPDATE, DELETE ON public.your_table TO service_role;

     -- สิทธิ์สำหรับ Anonymous Users (เฉพาะตารางที่ต้องการเปิด Public Read)
     GRANT SELECT ON public.your_table TO anon;
     ```
   - หากขาดคำสั่ง GRANT ระบบ Data API จะปฏิเสธการเชื่อมต่อด้วยข้อผิดพลาด Permission Denied (HTTP 403 / 401) ทันที

### Rule L — Gemini Embedding Vector & RAG Knowledge Base Invariant (3072 Dimensions Standard)
1. **มาตรฐานโมเดล Embedding ยุคใหม่ของ Gemini**:
   - ห้ามฮาร์ดโค้ด `text-embedding-004` เด็ดขาด เนื่องจากไม่มีใน Google Generative Language API `v1beta` แล้ว (จะเกิด HTTP 404 Not Found)
   - ต้องใช้ Candidate Models ยุคใหม่ตามลำดับ: `models/gemini-embedding-001`, `models/gemini-embedding-2`, `models/gemini-embedding-2-preview`
   - หาก API ตอบกลับ 404 ให้ข้าม (Break) ไปลองโมเดลถัดไปทันที ห้ามวน Retry ซ้ำกับโมเดลเดิม
2. **สถาปัตยกรรมเวกเตอร์ 3072 มิติ (Strict 3072 Dimensions Parity)**:
   - ฐานข้อมูล Supabase ของโปรเจกต์กำหนดฟิลด์เวกเตอร์ไว้ที่ `vector(3072)`
   - การสร้าง Embedding ต้องล็อกขนาดเวกเตอร์ที่ `outputDimensionality: 3072` เสมอ (หรือใช้ค่า Native Default 3072) **ห้ามย่อเหลือ 768 มิติเด็ดขาด** มิฉะนั้น Supabase จะปฏิเสธด้วยข้อผิดพลาด HTTP 400 (`expected 3072 dimensions, not 768`)
   - ฟังก์ชันสืบค้น RPC (`match_knowledge` และ `match_private_knowledge`) ต้องรับพารามิเตอร์ `query_embedding vector(3072)`
3. **ระบบความทนทานสองชั้น (Two-Tier Resilient Text Ingestion Fallback)**:
   - ในกระบวนการย่อยเอกสาร PDF (`processDocumentToKnowledge` และ `processPrivateDocumentToKnowledge`):
     หากการบันทึกลงฐานข้อมูล Supabase แบบมี Embedding เกิดข้อผิดพลาดใดๆ ระบบจะต้อง Fallback ทำการบันทึกข้อความ Chunk ซ้ำอีกครั้งทันทีโดยตั้งค่า `embedding: null`
   - วัตถุประสงค์เพื่อรับประกันว่าเนื้อหาข้อความจะไม่สูญหาย และผู้ใช้ยังคงสามารถสืบค้นผ่านระบบ Hybrid Search / Thai Full-Text Keyword Search ได้สมบูรณ์ 100%
4. **Twin Schools Database Sync Standard**:
   - เมื่อมีการเพิ่มโรงเรียนใหม่ หรือ Fork ระบบไปยังโรงเรียนที่ 2 (`school2`):
     จะต้องรันสคริปต์ `supabase_migration_20261028_upgrade_vector_3072.sql` ใน Supabase ของโรงเรียนนั้น เพื่อปรับคอลัมน์และฟังก์ชัน RPC เป็น 3072 มิติ พร้อมแนบสิทธิ์ `GRANT` ตาม Rule J เสมอ
