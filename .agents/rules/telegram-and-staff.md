---
description: กฎความทนทาน Telegram Webhook (HTTP 429/HTML Escape), บุคลากร teachers vs profiles, ความสอดคล้องตราประทับ PDF ระหว่าง Web-Webhook และวิธีทดสอบเงียบ (Rules G-H, N)
always_on: true
---

## 🏫 กฎ Telegram Webhook และฐานข้อมูลบุคลากร (school-admin-multischool)

### Rule G — Telegram Webhook Resilience, Non-Interference & Input Sanitation Standard
1. **การจัดการ Telegram HTTP 429 (Flood Wait & Rate Limit Backoff)**:
   - ฟังก์ชันส่งข้อความของ Telegram ทุกจุด (`sendTelegramMessageSingle`, `api/telegram-notify.ts`) **ห้ามตัดจบการทำงานเงียบๆ (Silent Drop)** เมื่อได้รับ HTTP 429
   - หาก `parameters.retry_after <= 5` วินาที: ให้หน่วงเวลารอ `(retry_after * 1000) + 300ms` แล้วลองส่งใหม่อัตโนมัติ (Retry 1 ครั้ง)
   - หาก `retry_after > 5` วินาที: ให้บันทึก Log เตือนระดับ Warning พร้อมระบุระยะเวลา Cooldown ชัดเจน เพื่อป้องกัน Lambda Gateway Timeout

2. **การป้องกัน HTML Entity Parse Error (Strict HTML Escaping)**:
   - ทุกข้อความตัวแปรที่มาจากผู้ใช้หรือฐานข้อมูล (`subject`, `display_name`, `to_agency`, `from_agency`, `error.message`) ที่จะถูกนำไปแทรกในข้อความ `parse_mode: 'HTML'` **จะต้องผ่านฟังก์ชัน `escapeHtml()` เสมอ** เพื่อป้องกันเครื่องหมาย `<`, `>`, `&` ทำให้ Telegram ปฏิเสธข้อความ (HTTP 400 Bad Request)
   - หากเกิด Parse Error จาก Telegram ให้มี Fallback ล้างแท็ก HTML แล้วส่งแบบ Plain Text เสมอ

3. **การรองรับคำสั่งแบบยืดหยุ่นและการจำกัดขอบเขตคำสั่ง (Flexible Syntax & Strict Scoping)**:
   - รองรับคำสั่งทั้งแบบมี Slash และไม่มี Slash (เช่น `ขอเลขบันทึก`, `/ขอเลขบันทึก`, `จองเลขบันทึก`, `เช็คเลขจอง`)
   - สำหรับคำสั่งลบหรือยกเลิก: **ต้องระบุ Prefix แบบเจาะจงเฉพาะคำสั่งเท่านั้น** เช่น `ยกเลิกเลขจอง`, `ยกเลิกจอง`, `ยกเลิกคำสั่ง`, `ยกเลิกส่ง`, `ยกเลิกรับ` **ห้ามใช้ Prefix กว้างอย่างคำว่า `ยกเลิก` โดดๆ** เพื่อป้องกันไม่ให้คำถามสนทนาทั่วไป (เช่น *"ยกเลิกกิจกรรมลูกเสือวันไหน"*) ถูกดักจับเข้าหมวดคำสั่งระบบสารบรรณ

4. **เมนูแนะนำคำสั่งอัตโนมัติ (Interactive Self-Discovery Guide)**:
   - เมื่อผู้ใช้พิมพ์คำสั่งหลักเดี่ยวๆ โดยไม่มีพารามิเตอร์ เช่น `ขอเลข` หรือ `/ขอเลข` บอทจะต้องตอบกลับด้วยคู่มือและตัวอย่างการขอเลขหนังสือแต่ละประเภททันที

5. **การแยกส่วนและป้องกันผลกระทบข้างเคียง (Zero-Regression Blast Radius Guarantee)**:
   - การปรับแต่งตรรกะใน Webhook Text Command จะต้องไม่แตะต้องหรือกระทบต่อส่วน `callback_query` (ระบบเกษียณสั่งการ ผอ., การปั๊มตรายาง, การลงนาม), ระบบ Cron Reminder และระบบแชทสนทนากับ AI น้องชบา (`cleanedText`) โดยเด็ดขาด

### Rule H — Staff Registry vs Auth Identity & Workload Telemetry Standard (`teachers` vs `profiles`)
1. **Single Source of Truth สำหรับบุคลากร**:
   - ข้อมูลครูและบุคลากรทางการของสถานศึกษา ต้องยึดถือตาราง `teachers` เป็นหลัก (มีคำนำหน้าชื่อทางการ, ชื่อ, สกุล, ตำแหน่ง, ฝ่ายงาน)
   - ตาราง `profiles` มีไว้สำหรับบัญชีผู้ใช้งานระบบ (Auth User Account) และสิทธิ์การเข้าถึงเท่านั้น ห้ามนำ `profiles` มาใช้เป็นรายชื่อบุคลากรทางการแทน `teachers`
2. **Assignment Foreign Key Integrity**:
   - ในตาราง `doc_assignments` คอลัมน์ `assignee_id` **จะต้องผูกและจับคู่กับ `teachers.id` เสมอ** ห้ามนำ `profiles.id` มาเทียบเด็ดขาด เพื่อป้องกันยอดภาระงานกลายเป็น 0
3. **Two-Way Profile Synchronization Standard**:
   - เมื่อมีการสร้าง แก้ไข หรือบันทึกข้อมูลครูในหน้าจัดการข้อมูลครู (`Teachers.tsx`) หากมีอีเมลตรงกับบัญชีผู้ใช้ ระบบจะต้องส่งค่าชื่อเต็มทางการ (`${prefix}${first_name} ${last_name}`) พร้อมตัดช่องว่างซ้ำ ไปอัปเดต `profiles.display_name` อัตโนมัติเสมอ เพื่อป้องกันชื่อสะกดไม่ตรงกัน

### Rule N — Web-Webhook PDF Stamping Parity & Silent Telegram Testing Protocol
1. **Single Source of Truth สำหรับการประทับตรา ผอ. (`src/lib/pdfService.ts`):**
   - ห้ามเขียนโค้ด `pdf-lib` แยกเองใน `api/telegram-webhook.ts` หรือ `api/line-webhook.ts`
   - ทั้งหน้าเว็บ (`IncomingDocs.tsx`) และ Webhook ทั้งสองช่องทางต้องใช้ `resolveDirectorPlacementFromRemark(doc.remark)` และ `applyDirectorStampWithFont(...)` (import แบบ `.js`) ร่วมกัน เพื่อรักษาพิกัด `director_pos`, หน้า PDF ที่หมุน 90°/180°/270°, การตัดคำไทย `Intl.Segmenter`, การฝัง PNG ลายเซ็นด้วย `scaleToFit` (ห้าม `.scale(0.50)` คงที่), และวันที่เขตเวลา `Asia/Bangkok` ให้ตรงกัน 100%
2. **วิธีทดสอบเกษียณ Telegram โดยไม่รบกวน ผอ. และครูอื่น (Silent QA Flow):**
   - ลงรับหนังสือบนเว็บพร้อมติ๊ก **`📥 พักหนังสือรอเสนอภายหลัง`** (`status = 'waiting_proposal'` — ไม่ส่งแจ้งเตือนเข้ากลุ่มเสนอ/LINE)
   - ใช้บัญชี `role === 'admin'` พิมพ์ **`รอเกษียณ`** ในห้องแชท **ส่วนตัว 1-on-1** กับบอท แล้วกดสั่งการมอบหมายให้ **บัญชีตนเอง** เพื่อตรวจไฟล์ PDF จริง ก่อนลบรายการทดสอบทิ้ง (ห้ามกด `📢 ประชาสัมพันธ์ลงกลุ่มกลาง` ระหว่างทดสอบ)
3. **Director Signature Block Centering & Single-Line Position Auto-Fit (`pdfService.ts` + `PdfStampPlacer.tsx`):**
   - บล็อกลงนามในตราประทับ ผอ./ผู้รักษาการฯ (`(ลงชื่อ) ...`, รูปลายเซ็นกลางแนวเส้นจุดไข่ปลา, `(ชื่อผู้ลงนาม)`, ทุกบรรทัดของตำแหน่ง และ `วันที่`) ต้องคำนวณ `x` จากแกนกลางเดียวกัน (`sigCenterX = visLeft + boxW / 2` และ clamp ให้อยู่ในขอบหน้า `[10, vis.visW - lineWidth - 10]`) ห้าม hardcode offset แยกแต่ละบรรทัด
   - สำหรับข้อความตำแหน่งหลายบรรทัดหรือยาว (เช่น `รักษาการในตำแหน่งผู้อำนวยการโรงเรียน...`) ให้ลด `posFontSize` ลงทีละ `0.5pt` (ตั้งแต่ `fSize - 2` ถึง `10pt`) เพื่อให้แต่ละบรรทัดแสดงจบใน **1 บรรทัดเดียว** ไม่ตัดคำขาดบรรทัด และแสดง `whitespace-nowrap` แบบเดียวกันในพรีวิว `PdfStampPlacer.tsx`
