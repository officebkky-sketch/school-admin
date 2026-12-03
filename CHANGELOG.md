# Changelog

## [1.4.4] - 2026-12-03
### Fixed
- **แก้ไขสาเหตุรากเหง้าตัวอักษรไทยใน PDF บน Desktop เป็น `▯` และเลขอารบิก (`src/components/PdfStampPlacer.tsx`, `src/lib/aiService.ts`)**:
  - ตรวจพบใน Electron 41.5.0 Console ว่า `pdfjs-dist@5.7.284` build มาตรฐานเรียกใช้ `Math.sumPrecise(...)` ระหว่างซ่อมตารางฟอนต์ TrueType (`checkAndRepair`) แล้วเกิด `TypeError: Math.sumPrecise is not a function` ทำให้ Electron โยนฟอนต์ฝังทั้งหมด (`CIDFont+F1`, `CIDFont+F2`, `THSarabunPSK`) ทิ้งเป็น `missingFile: true` และตกไปใช้ฟอนต์ระบบ Windows
  - สลับมาใช้ `pdfjs-dist/legacy/build/pdf.mjs` และ `pdfjs-dist/legacy/build/pdf.worker.mjs?url` (ที่มี Polyfill `Math.sumPrecise` ในตัว) พร้อมตั้งค่า `disableFontFace: false` และ `useSystemFonts: true` ทดสอบใน Electron 41.5.0 แล้วแสดงผลเลขไทยและสระ/วรรณยุกต์คมชัด 100%

## [1.4.3] - 2026-12-03
### Fixed
- **แก้ไขตัวอักษรภาษาไทยในพรีวิว PDF เป็นสี่เหลี่ยม/เพี้ยนบนแอป Desktop Electron (`src/components/PdfStampPlacer.tsx`, `public/pdfjs/`)**:
  - คัดลอกชุด `cmaps`, `standard_fonts` และ `wasm` ของ `pdfjs-dist` ไว้ใน `public/pdfjs/` เพื่อรองรับการทำงานแบบออฟไลน์ใน `app.asar`
  - ตั้งค่า `disableFontFace: true` และ `useSystemFonts: false` เฉพาะเมื่อรันบน Desktop Electron เพื่อวาดเส้นเวกเตอร์ตัวอักษรจากฟอนต์ที่ฝังใน PDF โดยตรง ป้องกันไม่ให้ Electron ตกไปใช้ฟอนต์ระบบจนสระ/วรรณยุกต์ไทยเพี้ยนเป็นกล่องสี่เหลี่ยม

## [1.4.2] - 2026-12-03
### Fixed
- **จัดกึ่งกลางและพอดีบรรทัดเดียวสำหรับตราประทับเกษียณผู้บริหาร/รักษาการฯ (`src/lib/pdfService.ts`, `src/components/PdfStampPlacer.tsx`)**:
  - จัดกึ่งกลางบล็อกลงนามทั้งหมด (`(ลงชื่อ) ...`, รูปลายเซ็นบนเส้นจุดไข่ปลา, `(ชื่อผู้ลงนาม)`, บรรทัดตำแหน่ง, และ `วันที่`) ให้ตรงแกนกลางสมดุลกันทุกบรรทัด
  - ปรับขนาดฟอนต์ตำแหน่งอัตโนมัติ (`posFontSize` 10–14 pt) เพื่อไม่ให้ข้อความยาวอย่าง `รักษาการในตำแหน่งผู้อำนวยการโรงเรียน...` ถูกตัดคำตกบรรทัด ครอบคลุมทั้งหน้าเว็บและ Telegram/LINE Webhook

## [1.4.1] - 2026-12-02
### Added & Enhanced
- **ระบบผู้มีอำนาจลงนามรักษาการในตำแหน่งผู้อำนวยการ (Acting Director Support — `src/lib/directorIdentity.ts`, `src/pages/Settings.tsx`, `src/pages/Users.tsx`, `supabase_migration_20261202_acting_director.sql`)**:
  - รองรับ 3 โหมดผู้บริหาร: ผู้อำนวยการตัวจริง (`director`), ครูในโรงเรียนรักษาการในตำแหน่ง ผอ. (`acting_internal`), และผู้อำนวยการโรงเรียนอื่นมารักษาการแทน (`acting_external`)
  - รองรับตำแหน่งใต้ลายเซ็นแบบหลายบรรทัด (Multi-line Position Rendering) เช่น `ครูโรงเรียน... / รักษาการในตำแหน่งผู้อำนวยการโรงเรียน...` และ `ผู้อำนวยการโรงเรียน... / รักษาการในตำแหน่งผู้อำนวยการโรงเรียน...` ครอบคลุมตราประทับ PDF (`src/lib/pdfService.ts`, `src/components/PdfStampPlacer.tsx`), คำสั่ง, หนังสือรับรอง, บันทึกข้อความ และหนังสือส่ง
  - รองรับการมอบสิทธิ์บทบาท `acting_director` และสลับคลังลายเซ็นรักษาการจากหน้าตั้งค่าระบบและหน้าจัดการผู้ใช้งาน พร้อมอัปเดตสิทธิ์ RLS Policy ระดับฐานข้อมูล
- **ความครอบคลุมทุกช่องทางแจ้งเตือนและ AI (`api/telegram-webhook.ts`, `api/line-webhook.ts`, `api/ocr-process.ts`, `api/director-pending-reminder.ts`)**:
  - รองรับการเกษียณ/อนุมัติหนังสือ, การประทับตราลายเซ็นรักษาการผ่าน Telegram/LINE Webhook, การคัดกรองผู้รับหนังสือด้วย AI OCR และสรุปงานค้างยามเช้าให้ผู้รักษาการในตำแหน่ง ผอ. โดยไม่เกิด Self-Assignment

### Fixed (Telegram/LINE Webhook Timeout, Anti-Double-Stamp & Desktop Readiness)
- **ป้องกันค้างระหว่างประทับตราจนสถานะไม่เปลี่ยนและไม่ส่งต่องาน (`src/lib/gasUpload.ts`, `src/lib/pdfService.ts`, `api/telegram-webhook.ts`, `api/line-webhook.ts`)**:
  - เพิ่ม `fetchWithTimeout` จำกัดเวลารอ Google Apps Script (`15s`), โหลดฟอนต์/รูปลายเซ็น (`8s`), ดาวน์โหลดไฟล์ (`15s`) และส่ง API Telegram/LINE (`10s`) ไม่ให้ฟังก์ชันค้างจนหมดเวลา
  - แยกบันทึก PDF ที่ประทับตราแล้วเป็นไฟล์ใหม่ (`dir_stamped_...`) ใน `temp_docs` แทนการเขียนทับไฟล์เดิม (กันตราซ้อนทับ) พร้อมคง URL ที่ประทับตราแล้วไว้ทันทีแม้ GAS ช้าหรือ Timeout และลบไฟล์ชั่วคราวเฉพาะหลัง DB commit สำเร็จ
  - เพิ่ม Early Status Guard + Atomic Claim (`.or('status.in.(pending,waiting_proposal),status.is.null')`) + Rollback สถานะอัตโนมัติหากบันทึก `doc_assignments` ล้มเหลว, ล็อกปุ่มสั่งการทันทีระหว่างประมวลผล, และส่งแจ้งเข้ากลุ่มสำรองอัตโนมัติหากส่งแชทส่วนตัวครูไม่สำเร็จ
- **ป้องกัน `file://` Origin Poisoning บนแอป Desktop Electron (`src/lib/telegramNotify.ts`, `src/lib/lineNotify.ts`, `src/lib/supabase.ts`)**:
  - แก้ไข `getVercelBaseUrl()` และ `checkAndCreateDefaultProfile()` ให้ตรวจสอบโปรโตคอล `http(s)` และกรองค่า `file://`, `https://file://`, `null`, `localhost` ออก พร้อมซ่อมแซมโปรไฟล์ใน `localStorage` อัตโนมัติ ป้องกันไม่ให้แอป Electron ส่งคำสั่งตั้งค่า `setWebhook` ของ Telegram ผิดพลาด
- **แก้ไขลิงก์ QR Code, รีเซ็ตรหัสผ่าน และระบบ ปพ.5-ปพ.6 บน Desktop (`src/pages/Certificates.tsx`, `src/pages/Orders.tsx`, `src/components/ForgotPasswordView.tsx`, `src/pages/Academic.tsx`, `src/pages/Reports.tsx`)**:
  - เปลี่ยนจาก `window.location.origin` มาใช้ `getVercelBaseUrl()` ให้ QR Code ตรวจสอบเอกสาร, อีเมลรีเซ็ตรหัสผ่าน และลิงก์เปิดระบบ ปพ.5-ปพ.6 แยกตามโรงเรียนบน Desktop (.exe) ทำงานได้ถูกต้อง
- **แยก Publish Target สำหรับ Installer โรงเรียนที่ 2 และซิงค์เวอร์ชัน (`electron-builder-school2.json`, `package.json`, `src/App.tsx`, `src/pages/Settings.tsx`)**:
  - ปรับ `electron-builder-school2.json` ให้ชี้ `publish.owner` ไปยัง `wtkpl2office-sudo` ป้องกันการเขียนทับ `latest.yml` ของโรงเรียนหลัก และปรับเลขเวอร์ชันให้ตรงกันเป็น `1.4.1`

## [1.4.0] - 2026-11-30
### Added & Enhanced
- **ระบบลาก-ย่อขยายตำแหน่งตราประทับบน PDF จริง (`src/components/PdfStampPlacer.tsx`, `src/lib/pdfService.ts`, `src/pages/IncomingDocs.tsx`)**:
  - รองรับการลากวางและปรับขนาดกรอบตราประทับ 3 จุด (`เลขรับ/ชั้นความเร็ว`, `เกษียณเสนอ`, `คำสั่ง ผอ./ลายเซ็น`) บนหน้าเอกสาร PDF จริงแบบ Interactive
  - รองรับเอกสารหลายหน้าและหน้า PDF ที่ถูกหมุน 90° / 180° / 270° พร้อมสำรองไฟล์ต้นฉบับ (`original_file_url`) และเก็บพิกัด (`receipt_pos`, `proposal_pos`, `director_pos`) ใน `incoming_docs.remark`
- **สตูดิโอลายเซ็นดิจิทัล (`src/components/SignatureStudioModal.tsx`, `src/pages/Profile.tsx`, `src/pages/Settings.tsx`)**:
  - วาดลายเซ็นสดบนจอ หรืออัปโหลดภาพถ่ายลายเซ็นบนกระดาษขาวเพื่อตัดพื้นหลังเป็น PNG โปร่งใสพร้อม Auto-Trim, เลือกสีหมึก, ข้อความใต้ลายเซ็น, และคลังลายเซ็นส่วนตัว (สูงสุด 10 แบบ)
- **คลังคำเกษียณสำเร็จรูปคลิกเดียว (`src/components/EndorsementQuickBank.tsx`, `src/pages/IncomingDocs.tsx`, `src/pages/Memos.tsx`)**:
  - เติมคำเกษียณ/สั่งการมาตรฐาน ปุ่มมอบหมายครูที่ AI แนะนำ และบันทึก/ลบข้อความใช้บ่อยส่วนตัวแยกตามบัญชีผู้ใช้
- **ตัวเลขแจ้งเตือนงานค้างบนแถบเมนู (`src/App.tsx`, `src/pages/IncomingDocs.tsx`, `src/pages/Memos.tsx`, `src/pages/Orders.tsx`, `src/pages/TaskManagement.tsx`)**:
  - แสดง Badge จำนวนงานค้างของเมนู `หนังสือรับ`, `คำสั่ง`, `บันทึกข้อความ`, และ `ติดตามงาน/สั่งการ` พร้อมอัปเดตทันทีผ่าน `refresh-saraban-badges`

### Fixed & Synced
- **ซิงค์ระบบประทับตรา ผอ. ระหว่างหน้าเว็บกับ Telegram / LINE Webhook (`src/lib/pdfService.ts`, `api/telegram-webhook.ts`, `api/line-webhook.ts`)**:
  - รวมตรรกะการอ่านพิกัด (`resolveDirectorPlacementFromRemark`), การวาดตรา ผอ. รองรับหน้าหมุน + ตัดคำไทย `Intl.Segmenter` (`applyDirectorStampWithFont`), การตรวจจับ PNG จาก Magic Bytes + `scaleToFit`, และ `formatThaiDate` ที่ไม่คลาดเคลื่อนตาม Timezone
  - เพิ่มการระบุวันที่ประทับตราฝั่ง Server ตามเขตเวลา `Asia/Bangkok` และปรับ `import ... from '../src/lib/pdfService.js'` ให้ตรงตามมาตรฐาน Node 24 ESM
  - Production Deploy (`officebkky-school-admin/school-admin`, `https://school-admin-psi.vercel.app`) สำเร็จผ่าน Remote Build (`dpl_ArUdATfrZwghrqQo39rgN3wd6RKa`) — แก้ปัญหา `.env.production.local` ที่มีค่า Sensitive ว่างจากการ pull มาทับ `.env` ระหว่าง local `--prebuilt` build

## [1.3.2] - 2026-08-21
### Fixed & Enhanced
- **Vercel Serverless Dual-Runtime & Self-Contained Functions**:
  - ปรับปรุง `api/director-pending-reminder.ts`, `api/deadline-reminder.ts`, `api/weekly-backup.ts`, และ `api/trigger-test.ts` ให้เป็น Self-Contained 100% (ฝัง Utility วันหยุดไทย ป้องกัน Lambda Bundling Error)
  - รองรับทั้ง Node.js Serverless Runtime และ Edge Runtime อย่างเสถียร 100%
  - เพิ่มระบบตรวจสอบและดึง Header/Query Param แบบปลอดภัย ครอบคลุมทั้ง Node.js `IncomingMessage` และ Web Standard `Request`
  - ปรับปรุงการเชื่อมต่อ Environment Variables ให้รองรับทั้ง `SUPABASE_URL` / `VITE_SUPABASE_URL` และ `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SERVICE_KEY` / `VITE_SUPABASE_ANON_KEY`

## [1.3.1] - 2026-08-20
### Fixed & Enhanced
- **แก้ปัญหาระบบแจ้งเตือนงานค้างเกษียณยามเช้า (Director Morning Digest)**:
  - แก้ไข `api/director-pending-reminder.ts` ให้ตรงตาม **Rule A** (Web Standard Fetch API Handler) สำหรับ Vercel Serverless
  - ปรับระบบส่งแจ้งเตือนให้ส่งเข้า **กลุ่มเสนอหนังสือ (Proposal Group)** เป็นช่องทางหลักควบคู่กับแชทส่วนตัวของ ผอ. โดยไม่ถูกข้าม
  - เพิ่ม **HTML Entity Parsing Fallback** ถอดแท็กเป็น Plain Text อัตโนมัติเมื่อ Telegram API เกิดข้อผิดพลาดด้านการจัดรูปแบบ
  - ปรับปรุงการเข้ากันได้ของ Environment Variables (`SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`) ในทุก API Crons (`deadline-reminder.ts`, `weekly-backup.ts`, `trigger-test.ts`)

## [1.3.0] - 2026-08-19
### Added
- **ระบบคลังความรู้ระเบียบราชการและคู่มือปฏิบัติงาน (RAG Knowledge Base)**:
  - เพิ่มหน้าต่างค้นหาคู่มือปฏิบัติงานและข้อระเบียบราชการบนหน้าเว็บ (`src/pages/KnowledgeBase.tsx`)
  - ค้นหาเนื้อหาจากฐานข้อมูลชิ้นส่วนเอกสาร (`ai_private_knowledge_chunks`) และประมวลผลคำตอบด้วย Gemini AI
  - เพิ่มเมนูคลังความรู้ในแถบด้านข้าง Sidebar (`src/App.tsx`)
- **ระบบตรวจสอบความถูกต้องบันทึกข้อความ (Doc Verification System)**:
  - เพิ่มคอมโพเนนต์การ์ดตรวจสอบเอกสาร (`src/components/DocVerificationCard.tsx` และ `src/lib/docChecker.ts`)
  - ตรวจสอบฟอร์แมตวันที่ไทย, คำขึ้นต้น, คำลงท้าย, เลขที่หนังสืออัตโนมัติในหน้า `Memos.tsx` ก่อนส่งเสนอ ผอ.
- **ระบบตรวจสอบวันหยุดราชการไทย (Thai Public Holidays Utility)**:
  - สร้าง Utility คำนวณวันหยุดราชการไทยและวันหยุดตามปฏิทิน (`api/_utils/thaiHolidays.ts`)
  - ใช้ใน Cron Job (`api/director-pending-reminder.ts` และ `api/deadline-reminder.ts`) เพื่อข้ามการส่งแจ้งเตือนในวันหยุดเสาร์-อาทิตย์และวันหยุดนักขัตฤกษ์
  - เพิ่ม API ทดสอบระบบแบบ Manual Trigger (`api/trigger-test.ts`) รองรับการทดสอบ Director Digest, Deadline Reminder และ Backup
- **ระบบป้องกันหน้าจอขาวและการจัดการข้อผิดพลาด (Dashboard Error Handling & UI Guards)**:
  - เพิ่ม Error Banner แจ้งเตือนเมื่อโหลดข้อมูล Dashboard ไม่สำเร็จ ป้องกันปัญหา White Screen (`src/pages/Dashboard.tsx`)
  - เพิ่ม Nullish Coalescing (`?.`, `?? '-'`) ใน `src/pages/TaskManagement.tsx` ป้องกันหน้าจอค้างจากข้อมูลไม่สมบูรณ์

### Fixed & Enhanced
- **ระบบแปลง Attachment URLs ปลอดภัย**:
  - ปรับปรุงการแปลง `attachment_urls` ให้รองรับทั้ง JSON string และ Array ใน `src/pages/IncomingDocs.tsx`
- **ความเสถียรของ Telegram Webhook**:
  - รักษาความเสถียรของระบบขอเลข, เช็คเลขจอง, ยกเลิกเลขจอง และการแจ้งเตือนหนังสือแนบผ่าน Telegram โดยคงโครงสร้างหลักของ Webhook ให้ทำงานได้อย่างราบรื่น 100%

## [1.1.19] - 2026-08-10
### Added
- **ระบบแจ้งเตือนหนังสือรอเกษียณสั่งการประจำวันยามเช้า (Director Morning Digest)**:
  - สร้าง Serverless Cron API ใหม่ `api/director-pending-reminder.ts` ส่งสรุปหนังสือค้างเกษียณสั่งการตอน **08:00 น. ทุกวันทำการ (จันทร์–ศุกร์)** ผ่าน Vercel Cron Schedule `0 1 * * 1-5`
  - ส่งแจ้งเตือนตรงเข้า **Telegram ส่วนตัว** ของผู้ที่มี Role `director` และ `admin` ที่ผูก Telegram ไว้ในระบบ (Strategy: Direct → Fallback กลุ่มเสนอหนังสือ)
  - **ไม่ส่งข้อความเมื่อไม่มีหนังสือค้าง** เพื่อไม่รบกวนยามเช้า
  - แสดงรายละเอียด **สูงสุด 10 ฉบับแรก** พร้อมบอกยอดรวมทั้งหมด (เช่น "มีทั้งหมด 15 ฉบับ และยังมีอีก 5 ฉบับ...")
  - แนบลิงก์คลิกเปิดดู **ต้นฉบับเอกสารหลัก** และ **ไฟล์แนบทุกไฟล์** (`attachment_urls`) ในข้อความเดียว
  - แสดง **สัญลักษณ์ความเร่งด่วน** 🔴 ด่วนที่สุด / 🟡 ด่วน / 🟢 ปกติ
  - ปุ่มกด **`[✍️ สั่งการเรื่อง ...]`** สูงสุด 5 ปุ่ม เพื่อให้ ผอ. เกษียณสั่งการได้ทันทีจาก Telegram ส่วนตัวโดยไม่ต้องเข้าหน้าเว็บ
  - ตรวจเช็คเวลาตามเขต **Asia/Bangkok** ป้องกันเสาร์-อาทิตย์ซ้ำที่ระดับโค้ด

### Fixed
- **แก้บั๊กใน `api/telegram-webhook.ts` (Bug #1)**:
  - แก้เงื่อนไขป้องกันการเกษียณซ้ำ บรรทัด `start_assign` — เดิมบล็อค `status = waiting_proposal` ผิดพลาดว่า "เกษียณแล้ว" แก้เป็น `!== 'pending' && !== 'waiting_proposal'` ให้ผ่านได้ถูกต้อง
- **แก้บั๊กใน `api/director-pending-reminder.ts` (Bug #2-4)**:
  - **Bug #2**: แปลง `proposalGroupId` จาก string เป็น `number` ด้วย `parseInt()` ก่อนส่งเข้า Telegram API ป้องกัน `400 Bad Request` แบบเงียบ
  - **Bug #3**: เพิ่ม Helper `parseAttachmentUrls()` รองรับ `attachment_urls` ทั้งแบบ `Array` และ `JSON string` สอดคล้องกับข้อมูลจริงในฐานข้อมูล
  - **Bug #4**: แก้การคำนวณ `totalCount` จาก `totalPending || length` เป็น `null/undefined check` เพื่อไม่ให้ค่า `0` ถูกแทนที่ผิดพลาด
- **แก้ `TypeError: req.headers.get is not a function`**:
  - เปลี่ยน Handler Signature จาก Web Standard `(req: Request)` เป็น Node.js Compatible `(req: any, res?: any)` พร้อม Helper `getHeader()` และ `sendResponse()` รองรับทั้ง 2 Runtime

### Notes (สำหรับอัปเดตครั้งถัดไป)
- 🔲 เพิ่มการตรวจสอบ **วันหยุดนักขัตฤกษ์ไทย** (Thai Public Holidays) เพื่อข้ามการแจ้งเตือนในวันหยุดราชการ
- 🔲 พิจารณาเพิ่ม Endpoint สำหรับ **ทดสอบ Manual Trigger** แยกต่างหากที่ไม่ตรวจสอบวัน

## [1.1.18] - 2026-08-07
### Added
- **ระบบขอเลขหนังสือและจองเลขฉุกเฉินผ่าน Telegram (Telegram Document Booking)**:
  - เพิ่มชุดคำสั่ง Telegram: `/ขอเลข`, `/ขอเลขบันทึก`, `/ขอเลขส่ง`, `/ขอเลขคำสั่ง`, `/ขอเลขรับ` สำหรับขอเลขหนังสือฉุกเฉินล่วงหน้าแบบยังไม่มีไฟล์เอกสาร
  - เพิ่มคำสั่ง `/เช็คเลขจอง` สรุปรายการเลขหนังสือทั้งหมดที่ครูจองค้างไว้ที่ยังไม่ได้แนบไฟล์
  - เพิ่มคำสั่ง `/แนบเอกสาร [เลขที่]` รองรับการส่งไฟล์ PDF/รูปภาพ เข้า Telegram เพื่อผูกไฟล์แนบย้อนหลังและเปลี่ยนสถานะเป็นสมบูรณ์
  - เพิ่มระบบลงรับหนังสืออัตโนมัติเมื่อส่งไฟล์ PDF หรือถ่ายรูปหนังสือเข้า Telegram (Gemini OCR Read & Auto Registration)
- **ระบบคำนวณเลขถัดไปอัจฉริยะ (Smart Auto-Numbering Engine - `src/lib/docSequence.ts`)**:
  - คำนวณเลขลำดับถัดไปจากค่าสูงสุดจริง (`MAX`) โดยสกัด Regex อ่านตัวเลขจาก `doc_number` และอ้างอิงเลขเริ่มต้นประจำปี ป้องกันปัญหาเลขคลาดเคลื่อน/วนนับ 1 ใหม่
  - เพิ่มส่วนตั้งค่า **"เลขหนังสือเริ่มต้นประจำปี (Starting Sequence)"** ในหน้า `Settings.tsx` สำหรับกำหนดเลขตั้งต้นของหนังสือรับ, หนังสือส่ง, บันทึกข้อความ และคำสั่ง
- **การปรับปรุง Web UI และสถานะจองเลขย้อนหลัง**:
  - เพิ่ม Badge **"🟡 จองเลขแล้ว (รอไฟล์)"** ในตารางหนังสือรับ (`IncomingDocs`), หนังสือส่ง (`OutgoingDocs`), บันทึกข้อความ (`Memos`), และคำสั่ง (`Orders`)
  - เพิ่มช่องติ๊กเลือก **"🟡 จองเลขไว้ก่อน (ยังไม่มีไฟล์เอกสาร)"** ใน Modal สร้างเอกสารใหม่บนหน้าเว็บ
  - เพิ่มปุ่ม **"📎 แนบไฟล์"** บนตารางรายการ สำหรับอัปโหลดไฟล์แนบย้อนหลังผ่านหน้าเว็บ

## [1.1.17-patch2] - 2026-08-06
### Added
- **ระบบแนบไฟล์รูปภาพและเอกสารหลักฐานในการรายงานผลการปฏิบัติงาน (สูงสุด 5 ไฟล์)**:
  - **บนเว็บไซต์ (`TaskManagement.tsx`)**: ปรับขยายจำนวนไฟล์แนบหลักฐานการปฏิบัติงานสูงสุดจากเดิม 4 ไฟล์ เป็น 5 ไฟล์ พร้อมพรีวิวรายการไฟล์และปุ่มลบไฟล์ก่อนส่งรายงาน
  - **บน Telegram Bot (`api/telegram-webhook.ts`)**: เพิ่มระบบรับไฟล์รูปภาพ (`Photo`) และไฟล์เอกสาร (`Document`) เมื่อครูอยู่ในสถานะรายงานผลงาน (`awaiting_report_text`) 
  - **การอัปโหลดเข้า Google Drive**: บอท Telegram จะส่งไฟล์รูปภาพ/เอกสารไปอัปโหลดจัดเก็บใน Google Drive โฟลเดอร์ `reports` ผ่าน Google Apps Script (GAS) โดยอัตโนมัติ (พร้อมระบบสำรอง Supabase Storage ในกรณีบริการขัดข้อง)
  - **การแจ้งเตือนผู้อำนวยการ**: บอท Telegram จะสร้างข้อความแจ้งเตือนรายงานผลส่งตรงหา ผอ. พร้อมรายการลิงก์แนบกดเปิดดูรูปภาพ/เอกสารหลักฐานแต่ละไฟล์ทาง Telegram ได้ทันที

## [1.1.17-patch] - 2026-08-03
### Fixed
- **แก้ปุ่มและระบบประชาสัมพันธ์เข้ากลุ่มกลาง (Telegram / LINE)**:
  - แก้ไขปัญหาปุ่ม *"📢 ประชาสัมพันธ์ลงกลุ่มกลาง"* (`action=bc_grp`) กดแล้วไม่ส่งข้อความเข้ากลุ่มกลางจากคีย์ Foreign Key ไม่ตรง และเพิ่มระบบ Fallback ดึงชื่อครูและ re-parse `telegram_group_id`
  - แนบลิงก์เอกสารสั่งการหลัก (`file_url`) และไฟล์แนบ/สิ่งที่ส่งมาด้วยทั้งหมด (`attachment_urls`) เข้าไปในข้อความประชาสัมพันธ์ลงกลุ่มกลางโดยอัตโนมัติ
  - แก้ไขปัญหา PostgREST Query Syntax ผิดรูปแบบ (`teachers:assignee_id`) ใน Telegram Webhook และ LINE Webhook
- **แก้ปุ่มรายงานผลงานและกระบวนการรับทราบ**:
  - เพิ่มปุ่ม *"📝 รายงานผลงาน"* ให้ครูผู้รับมอบหมายสามารถกดรายงานผลการปฏิบัติงานได้ทันที แม้จะลืมกดรับทราบงานก่อนหน้า (ทั้งบนเว็บไซต์ `TaskManagement.tsx`, Telegram Bot และ LINE Bot)
  - เพิ่มระบบ Fast-Path บน Telegram/LINE เมื่อพิมพ์คำว่า *"งานของฉัน"*, *"รายงานผล"*, *"งานค้าง"*, *"ส่งงาน"* ให้ค้นหางานของครูผู้ถามทันที (รวมสถานะ `pending` และ `acknowledged`) พร้อมส่งปุ่มกดรายงานผลทันใจ
- **แก้ปัญหาความเสถียร (Stability & Bug Fixes)**:
  - แก้ไข Error `PGRST116` (JSON object requested, multiple rows returned) จากคำสั่ง `.maybeSingle()` ในกรณีที่มีผู้อำนวยการหลายคนในตาราง `profiles`
  - แก้ไขปัญหา Null Crash บน `doc.subject.replace(...)` เมื่อหัวข้อหนังสือรับเป็นค่าว่าง
  - ลบ Dead code `school_id` จากคิวรี `incoming_docs` ใน Webhook ทั้งหมดสอดคล้องตามสถาปัตยกรรม Multi-School (Rule C)
  - แก้ไขปัญหา `useNavigate()` Runtime Error บน Dashboard Card โดยใช้ `onNavigate` Prop

## [1.1.17] - 2026-07-31
### Added
- เพิ่มระบบ **กำหนดส่งงาน / หมดเขตดำเนินการ (Action Deadline & Smart Reminders)**:
  - สกัด `action_deadline` (วันครบกำหนดส่งงาน) จาก Gemini OCR ลงฐานข้อมูล `incoming_docs` โดยอัตโนมัติ
  - เพิ่ม Vercel Cron Job แจ้งเตือนหนังสือใกล้ครบกำหนด (`/api/deadline-reminder`) ทำงานทุกเช้า 07:00 น. ผ่าน Telegram กลุ่มส่วนกลาง
  - เพิ่มปุ่มกด Interactive Action Buttons ใน Telegram (`[✅ ดำเนินการแล้ว]` และ `[⏰ เลื่อน 3 วัน]`) ช่วยให้ครูและผู้บริหารตอบสนองอัปเดตสถานะได้ทันทีจากช่องแชท
  - เพิ่มช่องป้อนกำหนดส่งงาน (`Deadline`) บนฟอร์มลงรับหนังสือใหม่ในหน้า `IncomingDocs.tsx`
  - เพิ่มการ์ดแสดงสถิติ Real-time **"ใกล้ครบกำหนด (Deadline)"** บนหน้า `Dashboard.tsx`
- เพิ่มระบบ **สำรองข้อมูลอัตโนมัติประจำสัปดาห์ (Weekly Database Backup)**:
  - ดึงข้อมูลฐานข้อมูล 10 ตารางหลัก บีบอัดเป็นไฟล์ Gzip `.json.gz` ขนาดเล็ก
  - จัดส่งเข้า Telegram Private Chat ของผู้ดูแลระบบและผู้อำนวยการอัตโนมัติทุกเช้าวันอาทิตย์ 07:00 น. (`/api/weekly-backup`)
- เพิ่มระบบ **Global Toast Notification & Glassmorphic Modal UI**:
  - อัปเกรด `Modal.tsx` เป็น Modern Glassmorphic 3D Design (Backdrop blur, Top gradient accent, Micro-animations)
  - เพิ่มระบบ `ToastContainer.tsx` และ `toast.ts` แสดงแจ้งเตือนผลการทำงาน (Success, Error, Warning, Info) ที่มุมขวาล่างของหน้าจอ
  - เพิ่มป้ายกำกับสถานะการผูก Telegram (`✈️ ผูก Telegram แล้ว` / `⚪ ยังไม่ผูก Telegram`) บนตารางจัดการผู้ใช้ `Users.tsx`
- เพิ่มระบบ **ลืมรหัสผ่าน (Forgot Password)** สำหรับผู้ใช้งาน:
  - หน้า `ForgotPasswordView`: กรอกอีเมลเพื่อรับลิงก์รีเซ็ตรหัสผ่าน รองรับระบบ Multi-school
  - หน้า `ResetPasswordModal`: ตั้งรหัสผ่านใหม่พร้อม Password Strength Indicator, Requirements Checklist, และ Confirm Validation
  - ปุ่ม **"ลืมรหัสผ่าน?"** ในหน้า Login ใต้ช่องรหัสผ่าน

### Updated & Improved
- ปรับปรุงระบบค้นหาหนังสือบน Telegram Bot (`extractDocSearchWord` & `buildThaiDocOrFilter`):
  - สกัดคีย์เวิร์ดรองรับคำเกริ่นนำสารบรรณภาษาไทยทุกรูปแบบ เช่น *"หนังสือเลขที่รับ 415"*, *"ขอรายละเอียดหนังสือเรื่อง..."*
  - รองรับการค้นหาจากลำดับเลขที่รับของโรงเรียน (`doc_sequence`) แบบ Numeric Match Direct 100%
  - แสดงผลเลขที่รับเป็นตัวเลขอารบิก และแสดงเลขที่หนังสือต้นทางจากหน่วยงานผู้ส่งใต้เลขที่รับอย่างสวยงาม
- ปรับปรุงการส่งลิงก์แนบเอกสารบน Telegram: แทรกลิงก์ `file_url` (หนังสือนำส่ง) และ `attachment_urls` (สิ่งที่ส่งมาด้วย) กลับในคำตอบ Telegram สวยงามเป็น HTML Link `<a href="...">`
- เพิ่มระบบ **Error Alerting**: ส่งข้อความแจ้งเตือนข้อผิดพลาด OCR เข้า Telegram ของ Admin ทันทีเมื่อเกิดข้อผิดพลาดในการประมวลผลไฟล์

### Fixed
- แก้ไขปัญหา OCR เขียนทับเลขที่รับของโรงเรียน (`doc_number`) โดยย้ายเลขที่หนังสือต้นทางไปจัดเก็บใน `remark.sender_doc_number`
- แก้ไขปัญหา TypeScript Build errors บน Vercel:
  - ปรับการนำเข้า `ToastItem` ใน `ToastContainer.tsx` ให้เป็น Type-only import สอดคล้องกับ `verbatimModuleSyntax`
  - ปรับขอบเขตตัวแปร `supabase` และ `botToken` ใน `ocr-process.ts` ให้เข้าถึงได้จาก `catch` block
  - ปรับ `Uint8Array` ห่อหุ้ม `Buffer` สำหรับการสร้าง `Blob` ไฟล์ `.json.gz` ใน `weekly-backup.ts`

## [1.1.15] - 2026-07-22
### Added
- เพิ่มการสร้าง **"รายงานเด็กเข้า ป.1 (แนบ 386)"** (บัญชีรายชื่อเด็กที่มีอายุถึงเกณฑ์ภาคบังคับตามพระราชบัญญัติการศึกษาแห่งชาติ พ.ศ. 2545) ในขนาด A4 แนวนอน
- เพิ่มฟังก์ชัน **"แก้ไขข้อมูลแบบ Inline"** โดยสามารถดับเบิลคลิก/พิมพ์แก้ไขข้อมูลในตารางพิมพ์รายงาน เช่น ชั้นเรียน, ชื่อบิดา-มารดา, ผู้ปกครอง และสถานศึกษาปลายทางได้ทันทีก่อนพิมพ์ พร้อมซ่อนขอบตารางเมื่อพิมพ์ออกจริง
- เพิ่ม **"ปุ่มบันทึกข้อมูลที่แก้ไข"** ในหน้าพรีวิวก่อนสั่งพิมพ์ โดยจะปรากฏขึ้นโดยอัตโนมัติเมื่อมีการแก้ไขข้อมูลบนตาราง ช่วยบันทึกข้อมูลทุกช่อง (รวมถึงชั้นเรียนและผู้ปกครอง) ย้อนกลับไปอัปเดตลงฐานข้อมูลจริงใน Supabase ถาวรทันที
- เพิ่มคอลัมน์ใหม่ในตารางฐานข้อมูล: **`school_enrolled`** (สถานศึกษาที่เข้าเรียน), **`guardian_name`** (ชื่อผู้ปกครอง) และ **`enroll_class`** (ชั้นเรียนที่เข้าเรียน) เพื่อรองรับการเก็บข้อมูลเพิ่มเติมในระบบ ทร.14

### Updated
- ปรับปรุงการนำเข้าข้อมูล Excel (ทร.14) ทั้ง 2 รูปแบบ ให้สามารถแมปปิ้งคอลัมน์ที่ยืดหยุ่นและรองรับข้อมูลสถานศึกษาที่เข้าเรียนได้อย่างสมบูรณ์
- ปรับปรุงโครงสร้าง Sidebar และ Header รวมถึงกล่องอัปเดต ให้ซ่อนตัวโดยอัตโนมัติด้วย JavaScript DOM Manipulation และ CSS `@media print` เมื่ออยู่ในโหมดสั่งพิมพ์
- ปรับปรุงเลย์เอาต์การพิมพ์หน้ารายงานแนบ 386 ให้ย่นระยะห่างของส่วนเซ็นชื่อผู้รับรองข้อมูลให้กระชับสวยงามพอดีกับหน้ากระดาษ

### Fixed
- แก้ไขปัญหาข้อผิดพลาดการคอมไพล์ Vite / Oxc compiler (Parse Error) จาก precedence การเขียน Nullish Coalescing (`??`) ร่วมกับ Logical OR (`||`) โดยจัดระเบียบกลุ่มวงเล็บอย่างถูกต้อง
- แก้ไขปัญหาเอกสารพิมพ์ตกหล่นหรือพิมพ์ทับหน้าเมนูแอปพลิเคชัน (พิมพ์ติด Sidebar เมนู) ในเบราว์เซอร์และ Electron โดยทำการปลดล็อก parent containers สูงและ overflow ทั้งหมดในตอนพิมพ์

## [1.1.14] - 2026-06-24
### Added
- เพิ่มโมดูลย่อย **"ส่งแผนการสอน" (Lesson Plans Submission)** เพื่อช่วยให้ครูและบุคลากรทางการศึกษสามารถอัปโหลด ตรวจสอบ ติดตาม และส่งแผนการจัดการเรียนรู้ให้ฝ่ายวิชาการและผู้อำนวยการอนุมัติได้โดยตรงผ่านระบบ
- เพิ่มหน้าใบเสนออนุมัติแผนการสอนพิมพ์ขนาด A4 อิงตามระเบียบงานสารบรรณ โดยจัดตำแหน่ง "บันทึกข้อความ" กึ่งกลางหน้ากระดาษ และใช้ตราครุฑ (ขนาด 1.5 cm) ที่มุมซ้ายบนอย่างถูกต้องสวยงาม
- เพิ่มปุ่มฟังก์ชันให้ครูทั่วไปสามารถลบแผนการสอนของตนเองได้ทุกสถานะ (รวมถึงแผนที่อนุมัติแล้ว โดยจะมีหน้าต่างแจ้งเตือนยืนยันล่วงหน้า)
- เพิ่มระบบลงทะเบียนนักกีฬา (ระดับจังหวัด): แปลงตัวเลขทั้งหมดในเอกสารหนังสือรับรองให้เป็น **"ตัวเลขไทย"** โดยอัตโนมัติ (เช่น วันเกิด, ปี พ.ศ. เกิด, อายุ, ระดับชั้นเรียนและห้องเรียน เช่น ป.๖/๑)
- เพิ่มระบบลงทะเบียนนักกีฬา (ระดับจังหวัด): ทำให้ข้อมูล "ครั้งที่จัด" และ "ปีการศึกษา" ในใบหนังสือรับรองและแบนเนอร์ของระบบเปลี่ยนอัตโนมัติแบบไดนามิกอ้างอิงตามปีที่ผู้ใช้เลือก (คำนวณจาก `ปีที่เลือก - 2492` เช่น ปี ๒๕๖๙ = ครั้งที่ ๗๗)

### Updated
- ปรับปรุงการจำกัดสิทธิ์เข้าถึง (Access Control) ของหน้าระบบวิชาการ:
  - สำหรับ **ครูทั่วไป (Teacher)**: เปลี่ยนกลุ่มเมนูวิชาการใน Sidebar เป็น **"งานแผนการสอน"** และเข้าถึงได้เฉพาะส่วน **"ส่งแผนการสอน"** เท่านั้น (ซ่อนแท็บทะเบียนวิชา, มอบหมายงานสอน, และตารางเรียน/สอน)
  - สำหรับ **หัวหน้าวิชาการ / ผอ. / แอดมิน**: ยังคงเห็นกลุ่มเมนูเป็น **"งานวิชาการ"** และเข้าใช้งานฟังก์ชัน **ทะเบียนวิชา**, **มอบหมายงานสอน**, และ **ตารางเรียน/สอน** ได้ตามปกติทั้งหมด
- แยกสิทธิ์ในระบบห้องสมุด (Library) ไม่ให้ครูธรรมดาเข้าถึงได้อย่างเป็นทางการ
- ปรับปรุงการพิมพ์หนังสือรับรอง (ระดับจังหวัดและทั่วไป): บังคับใช้ขนาดฟอนต์ **16pt (TH Sarabun)** บนแท็กข้อความโดยตรง ป้องกันสไตล์ภายนอกเขียนทับ
- ปรับปรุงระยะห่างลายเซ็นและส่วนประทับตราสถานศึกษาในหนังสือรับรอง โดยลด `lineHeight` เหลือ **`1.4`** และรีเซ็ต `margin` เพื่อความเป็นระเบียบและสวยงามตามระเบียบเอกสารราชการไทย
- ปรับปรุงระบบพิมพ์เอกสาร: ซ่อนแถบตราสัญลักษณ์และเครดิตส่วนท้ายของระบบ (`IdentityFooter`) ขณะสั่งปริ้น เพื่อป้องกันปัญหาพิมพ์กระดาษเกิน/หน้าเปล่าในหน้าสุดท้าย

### Fixed
- แก้ไขปัญหาข้อผิดพลาด TypeScript ในระบบ (เช่น Property 'signature_url' Error) และการรีไดเรกต์วนซ้ำ (Redirection Loop) สำหรับแถบเมนูใน `App.tsx`
- ปรับปรุงการทำงานของโมดูล AR Learning (น้องชบาพาพิชิต) ให้รองรับการแยกข้อมูลและการเปรียบเทียบในโหมด Sequencing (เรียงลำดับขั้นตอน) และ Matching (จับคู่คำศัพท์) ในฝั่งผู้เรียนและผู้สอนได้อย่างมั่นคงขึ้น
- แก้ไขการดึงเพศจากระบบตารางหลักในโมดูลลงทะเบียนนักกีฬา (ระดับจังหวัด): แก้ไขการเช็คเพศเพื่อรองรับตัวย่อ `"ช"` และ `"ญ"` จากฐานข้อมูลนักเรียน ป้องกันการแสดงเพศผิดพลาดเป็นเพศหญิงทั้งหมด
- แก้ไขปุ่มลบรายชื่อนักกีฬาในระดับจังหวัด: อัปเดตตารางและลบออกจากสถานะแบบเลือกพิมพ์ (Print Selection) บนหน้าจอเบราว์เซอร์ทันทีหลังทำรายการสำเร็จโดยไม่ต้อง Refresh หน้าเว็บ
- แก้ไขปุ่มลงทะเบียนนักกีฬาในระดับจังหวัด: ปรับปรุงให้หน้าจอรีเฟรชอัปเดตข้อมูลนักกีฬาที่เพิ่งลงทะเบียนเสร็จใหม่เข้ามาในตารางทันทีโดยไม่ต้องทำการ Refresh หน้าเว็บ

## [1.1.13] - 2026-06-18
### Added
- เพิ่มระบบโมดูล **เด็กในเขตพื้นที่บริการ (ทร.14/พฐ.03)** สำหรับบันทึกและแก้ไขข้อมูลเด็กจากทะเบียนบ้าน ทร.14 แบบออฟไลน์/ออนไลน์
- เพิ่มการสร้างแบบรายงานบัญชีรายชื่อเด็กเข้าเรียนเกณฑ์ศึกษาภาคบังคับ (**แบบ พฐ.03**) ในขนาด A4 แนวนอน (Landscape Mode)
- เพิ่มฟังก์ชันสำหรับคัดกรองหมู่ที่ (Village Filtering) และจัดระเบียบการเรียงข้อมูลเด็กตามหมายเลขหมู่ที่ย่อยและตามชื่อจริง (ก-ฮ)
- เพิ่มช่องป้อนกำหนดเขตบริการของโรงเรียนได้เองตามต้องการผ่านหน้าจอในโหมดพรีวิวสิ่งพิมพ์
- เพิ่มระบบตัวแปลงวันเกิดภาษาไทย (Thai Date Parser) เพื่อสกัดและแปลงค่าเดือนย่อไทยกับปี พ.ศ. จาก Excel นำเข้าฐานข้อมูล Supabase ได้อย่างไร้รอยต่อ

### Updated
- อัปเดตสิทธิ์ระบบเบิกค่าสาธารณูปโภคใน [Utilities.tsx](./src/pages/Utilities.tsx) ให้รองรับการทำงานของผู้อำนวยการ (`director`) และผู้ดูแลระบบ (`admin`)
- ปรับปรุงและปิดช่องโหว่ความปลอดภัยระดับวิกฤตของ Supabase:
  - เปิดใช้งาน RLS บนตาราง `budget_allocations` ป้องกันการดัดแปลงข้อมูลการเงินจากภายนอก
  - จำกัดสิทธิ์การอ่านข้อมูลแบบ SELECT ของตาราง `profiles` (ข้อมูลครู/ลายเซ็น ผอ.) และตาราง `settings` (Gemini API Key/LINE Token) ให้เฉพาะผู้ใช้ที่ผ่านการเข้าสู่ระบบแล้วเท่านั้น (`auth.uid() IS NOT NULL`) เพื่อปิดช่องโหว่การรั่วไหลคีย์ลับสู่สาธารณะ
- อัปเดตสคริปต์ฐานข้อมูล [สคริปต์_ตารางฐานข้อมูล_Supabase.sql](./คู่มือติดตั้ง/สคริปต์_ตารางฐานข้อมูล_Supabase.sql) และเอกสาร [คู่มือการตั้งค่าระบบ.md](./คู่มือติดตั้ง/คู่มือการตั้งค่าระบบ.md) ในส่วนท้ายของคู่มือการติดตั้งเพื่อบันทึกประวัติความก้าวหน้าและการปรับปรุงด้านความปลอดภัยล่าสุด

## [1.1.12] - 2026-06-16
### Added
- เพิ่มการรองรับและสลับโมเดล **`gemini-3.1-flash-lite`** ขึ้นมาเป็นอันดับที่ 1 สำหรับการประมวลผลคำสั่งด่าน AR และฟังก์ชันสรุปทั่วไป เพื่อลดผลกระทบจาก Rate Limit (429) โดยรุ่น Lite นี้มีโควต้าการใช้งานฟรีสูงถึง 500 ครั้งต่อวัน

### Fixed
- แก้ไขรูปแบบตัวแปร `generationConfig` ใน `src/lib/aiService.ts` กลับมาเป็น **CamelCase** (`responseMimeType`, `maxOutputTokens`) เพื่อความเข้ากันได้ 100% กับโมเดลทางการของ Google REST API
- แก้ไขปัญหา Error 400 จาก Google Server โดยการปรับชื่อพารามิเตอร์จาก `body.system_instruction` เป็น **`body.systemInstruction`** (CamelCase)
- บันทึกการจำแนกสิทธิ์ผู้ใช้ในด่าน AR: ครูทั่วไปมองเห็นเฉพาะด่านของตนเอง ส่วน ผอ. และฝ่ายวิชาการมองเห็นด่านของครูทุกคนในโรงเรียนทั้งหมด
- บันทึกการแก้ไขปัญหา Supabase 400 Bad Request โดยบังคับให้ระบบสร้างรหัส ID เป็นรูปแบบ **UUID v4** ก่อนจัดเก็บข้อมูลออนไลน์ลงในฐานข้อมูล
