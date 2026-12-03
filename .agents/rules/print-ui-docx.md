---
description: กฎงานพิมพ์สารบรรณ UI Tailwind v4 (html-to-image), Word Normalization และ Modal Print ของ school-admin-multischool (Rules I, K, L-Word, M)
always_on: true
---

## 🏫 กฎงานพิมพ์ UI และเอกสารราชการ (school-admin-multischool)

### Rule I — Annual Executive Saraban Print & Grid Layout Invariants
1. **Mixed Orientation Print Hierarchy**:
   - **แนวตั้ง (A4 Portrait)**: บันทึกข้อความปะหน้า (Official Memo Cover) และ ตารางสรุปการกระจายภาระงานรายบุคคล
   - **แนวนอน (A4 Landscape)**: ทะเบียนหนังสือรับ, ทะเบียนหนังสือส่ง, ทะเบียนบันทึกข้อความ, และทะเบียนคำสั่งโรงเรียน
   - ต้องใช้ CSS Named Pages: `@page landscape-page { size: A4 landscape; }` ควบคู่กับคลาส `.print-landscape { page: landscape-page; }` เพื่อให้เบราว์เซอร์สลับทิศทางหน้ากระดาษให้อัตโนมัติโดยผู้ใช้ไม่ต้องตั้งค่าเอง
2. **Proportional Column Widths via `<colgroup>`**:
   - ทุกตารางทะเบียนราชการต้องกำหนดความกว้างคอลัมน์เป็นร้อยละ (`%`) ผ่านแท็ก `<colgroup>` พร้อมตั้งสไตล์ `table-layout: fixed;` และ `word-break: break-word;` เสมอ
   - คอลัมน์ข้อความยาว (เช่น "เรื่อง", "หน่วยงาน") ต้องได้รับพื้นที่อย่างน้อย 30-45% และคอลัมน์สั้น (เลขที่, วันที่) ต้องจำกัดพื้นที่ไม่เกิน 6-12%
3. **Exact Filter Invariant**:
   - การสืบค้นข้อมูลตามปีปฏิทินใน Supabase Client ต้องใช้ `.eq('doc_year', selectedYear)` เสมอ **ห้ามใช้ `.or('doc_year.eq....')`** เด็ดขาด เนื่องจากไวยากรณ์ผิดพลาดจะทำให้คืนค่าเป็นแถวว่างโดยไม่มี error แสดง

### Rule K — html-to-image over html2canvas (Tailwind v4 oklch Invariant)
- **ห้ามใช้** `html2canvas` ในทุกโปรเจกต์ที่ใช้ **Tailwind CSS v4+** เด็ดขาด
  - เหตุผล: `html2canvas` มี CSS parser ของตัวเองที่ไม่รองรับ `oklch()` color function ซึ่ง Tailwind v4 ใช้เป็นค่าสีเริ่มต้น จะ throw Error ทันที:
    ```
    Error: Attempting to parse an unsupported color function "oklch"
    ```
- **ต้องใช้ `html-to-image`** แทนเสมอ เพราะใช้ SVG `foreignObject` ให้ Browser render เอง จึงรองรับ CSS Level 4 ครบทุกฟังก์ชัน
- **วิธีติดตั้งและใช้งาน:**
  ```bash
  npm install html-to-image
  ```
  ```typescript
  import { toPng } from 'html-to-image';

  const exportToPng = (element: HTMLElement, filename: string) => {
    const buttons = element.querySelectorAll<HTMLButtonElement>('button');
    buttons.forEach(b => (b.style.visibility = 'hidden'));
    toPng(element, {
      cacheBust: true,
      pixelRatio: 2,          // แทน scale: 2 ของ html2canvas
      backgroundColor: '#ffffff',
    }).then(dataUrl => {
      buttons.forEach(b => (b.style.visibility = 'visible'));
      const a = document.createElement('a');
      a.href = dataUrl;       // dataUrl โดยตรง ไม่ต้องเรียก .toDataURL()
      a.download = `${filename}.png`;
      a.click();
    }).catch(err => {
      buttons.forEach(b => (b.style.visibility = 'visible'));
      console.error('html-to-image error:', err);
      alert('ไม่สามารถบันทึกภาพได้ กรุณาใช้ Ctrl+P แล้วบันทึกเป็น PDF แทน');
    });
  };
  ```

- **ตาราง API เปรียบเทียบ:**

  | | `html2canvas` | `html-to-image` |
  |---|---|---|
  | CSS `oklch()` | ❌ ไม่รองรับ (พัง) | ✅ รองรับ |
  | Tailwind v4 | ❌ Error ทันที | ✅ ทำงานได้ |
  | วิธี Render | CSS Parser ตัวเอง | SVG foreignObject |
  | API result | `canvas` → `.toDataURL()` | `dataUrl` (string โดยตรง) |
  | scale option | `scale: 2` | `pixelRatio: 2` |

### Rule L — Thai Official Word Document Triple-Layer Normalization Invariant
เมื่อทำการสร้าง หรือแก้ไขเอกสาร Microsoft Word (`.docx`) สำหรับงานราชการไทยและสถานศึกษา จะต้องปฏิบัติตามมาตรฐาน 3 เลเยอร์อย่างเคร่งครัด:

1. **Layer 1: OpenXML Core Styles & fontTable Hygiene (ระดับแม่แบบ)**
   - ต้องตรวจสอบและแก้ไขไฟล์ `word/styles.xml` (สไตล์ `Normal`, `DefaultParagraphFont`, `Heading`) ให้ค่า `w:rFonts` (`ascii`, `hAnsi`, `cs`, `eastAsia`) และขนาด `w:sz`/`w:szCs` เป็นฟอนต์ราชการที่กำหนด (เช่น `TH SarabunIT๙` ขนาด 16 pt หรือ `val="32"`) เสมอ
   - ห้ามปล่อยให้สไตล์ Normal ตกค้างเป็น `Cordia New`, `Angsana New`, `Calibri` หรือ `Times New Roman` เด็ดขาด เพราะ Word จะดึงฟอนต์เหล่านี้มาใช้เมื่อมีการเคาะบรรทัดว่างหรือพิมพ์ข้อความใหม่
   - ต้องแก้ไข `word/fontTable.xml` ให้สอดคล้องกัน

2. **Layer 2: Anti-Space-Expansion Alignment Guardrail (ระดับการจัดหน้าและบรรทัด)**
   - **ห้าม** ตั้งค่าการจัดหน้าเป็น `THAI_JUSTIFY` หรือ `JUSTIFY` บนบรรทัดที่ขึ้นต้นด้วยช่องว่าง (`leading spaces`), มีเครื่องหมาย Tab (`\t`), มีเลขข้อย่อย (๑. ๒. ๓.), หรือเป็นบล็อกลงชื่อ (`(ลงชื่อ)...`, `(นาย...)`, `ผู้อำนวยการ...`) เด็ดขาด
   - บรรทัดเหล่านี้ต้องถูกบังคับให้เป็น **`LEFT` (ชิดซ้าย)** หรือ **`CENTER` (กึ่งกลาง)** เท่านั้น เพื่อป้องกันไม่ให้ Microsoft Word ถ่างขยายช่องว่างจนตัวหนังสือกระเด็นหลุดแนวหรือแตกบรรทัด
   - กำหนดระยะห่างบรรทัดเป็น `Single` (1.0 เท่า) และ `space_before = 0`, `space_after = 0` (ยกเว้นหัวกระดาษ "บันทึกข้อความ" ที่อนุญาตให้เว้น 6 pt ตามแบบฟอร์ม)

3. **Layer 3: Explicit Run & Paragraph Mark Locks (ระดับตัวอักษรและเครื่องหมายย่อหน้า)**
   - ทุก Run (`w:r`) ต้องกำหนด `w:rFonts` ทั้ง 4 แอตทริบิวต์ (`ascii`, `hAnsi`, `cs`, `eastAsia`) และล็อคขนาด `w:sz` กับ `w:szCs` ให้ตรงกัน (เช่น 16 pt = 32, 29 pt = 58, 24 pt = 48)
   - ที่ระดับเครื่องหมายสิ้นสุดย่อหน้า (`w:pPr/w:rPr` หรือ Pilcrow `¶`) ต้องมีแท็ก `w:rFonts` และ `w:sz` กำกับไว้เสมอ เพื่อไม่ให้ฟอนต์ดีดกลับเมื่อผู้ใช้เปิดอ่านหรือแก้ไขเอกสาร

---

### Rule M — Web & Desktop Print Modal Isolation, Zero-Bleed A4 Layout & Executive Signature Triad Standard

เมื่อพัฒนาหรือปรับแต่งระบบพิมพ์เอกสารราชการ (ปพ.๕, ปพ.๖, บัญชีเวลาเรียน, เกียรติบัตร, รายงาน SAR) ทั้งบน Web และ Desktop (Electron) จะต้องปฏิบัติตามมาตรฐาน 3 ประการอย่างเคร่งครัด:

1. **Print Modal Isolation & Dialog Flattening (การพิมพ์จาก Modal ป้องกันกรอบหน้าต่างลอยและ Scrollbar)**:
   - **Background Deactivation**: เมื่อมี Print Modal หรือ Dialog ถูกเปิดขึ้น (`isPrintModalOpen`), โครงสร้าง DOM หน้าจอหลักด้านหลัง (`space-y-6` หรือ layout หลัก) จะต้องถูกตัดออกจากการพิมพ์ด้วยคลาส `print:hidden` หรือ `.no-print` เสมอ เพื่อป้องกันไม่ให้ข้อมูลตารางหน้าจอหรือปุ่มบนเว็บทะลุไปซ้อนกับกระดาษพิมพ์
   - **Modal Backdrop & Dialog Flattening**: ใน `@media print` ตัวครอบ Pop-up (`.fixed.inset-0`, `[role="dialog"]`) จะต้องถูกล้างสถานะ `fixed` ให้กลายเป็น `static block !important`, ล้างพื้นหลังสีเข้ม (`.bg-slate-900/70`, `backdrop-blur`) ให้เป็น `transparent !important`, ล้างเงา (`shadow-*`), ขอบมน (`rounded-*`), ขอบ (`border-*`), และการจำกัดความสูง (`max-h-[95vh]`) ให้เป็น `overflow: visible !important` เพื่อให้มีเพียงแผ่นกระดาษขาวบริสุทธิ์ถูกส่งเข้าเครื่องพิมพ์ 100% ปราศจากกรอบหน้าต่างลอยและ Scrollbar
   - **Universal CSS Reset in `src/index.css`**: ต้องมีกฎ Global รองรับใน `@media print`:
     ```css
     .fixed.inset-0 {
       position: static !important;
       inset: auto !important;
       width: 100% !important;
       height: auto !important;
       max-height: none !important;
       padding: 0 !important;
       margin: 0 !important;
       overflow: visible !important;
       background: transparent !important;
       backdrop-filter: none !important;
       -webkit-backdrop-filter: none !important;
       display: block !important;
       z-index: auto !important;
     }
     .fixed.inset-0 > div {
       max-width: 100% !important;
       max-height: none !important;
       width: 100% !important;
       height: auto !important;
       padding: 0 !important;
       margin: 0 !important;
       border: none !important;
       border-radius: 0 !important;
       box-shadow: none !important;
       background: transparent !important;
       overflow: visible !important;
     }
     ```

2. **A4 Orientation & Compact Grid Density (การคุมทิศทางกระดาษและการย่อหัวตารางในหน้าแนวตั้ง)**:
   - **A4 Portrait**: บังคับใช้ `w-[210mm] max-w-[210mm] min-h-[297mm] print-portrait` ควบคู่กับ `@page { size: A4 portrait; margin: 0; }`
   - **A4 Landscape**: บังคับใช้ `w-[297mm] max-w-[297mm] min-h-[210mm] print-landscape` ควบคู่กับ `@page landscape-page { size: A4 landscape; margin: 0; }`
   - **Portrait Multi-Column Density Rule**: ตารางประเมินที่มีหลายคอลัมน์ (เช่น แบบประเมินคุณลักษณะ ๘ ข้อ, กิจกรรม ๔ กิจกรรม) เมื่อพิมพ์ในหน้าแนวตั้ง (กว้าง ~190mm) **ห้ามใส่ชื่อตัวชี้วัดเต็มในหัวคอลัมน์** เพราะจะทำให้ตัวอักษรทับกันหรือตกขอบกระดาษ ให้ใช้รหัสตัวเลขย่อ (`๑`, `๒`, `๓`... หรือ `๑.ชาติ`, `๒.ซื่อสัตย์`) แล้วแนบแถบคำอธิบายตัวชี้วัดฉบับเต็มและเกณฑ์การตัดสินไว้ใต้ตาราง (Legend & Criteria) เสมอ

3. **Official Signature Triad Invariant (คณะกรรมการและผู้บริหาร ๓ ตำแหน่ง)**:
   - เอกสารราชการสถานศึกษา (ปพ.๕, ปพ.๖, บัญชีเวลาเรียน, แบบประเมินคุณลักษณะและกิจกรรม) ในระดับโรงเรียน ต้องจัดวางช่องลงนามมาตรฐาน ๓ คอลัมน์ที่ครบถ้วนเสมอ:
     1. ครูประจำชั้น (`homeroomTeacher`)
     2. นายทะเบียน/หัวหน้าฝ่ายวิชาการ (`academicHeadName` ค่าเริ่มต้น "นางสาววัชรี พรหมช่วย")
     3. ผู้อำนวยการสถานศึกษา (`directorName` ค่าเริ่มต้น "นายเอกคณิต สิทธิศักดิ์")
     โดยผูกข้อมูลอัตโนมัติ ห้ามปล่อยให้ช่องชื่อของหัวหน้าฝ่ายวิชาการว่างหรือเป็นเส้นประเปล่า

---

### Rule O — Electron `pdfjs-dist` v5+ Legacy Polyfill & Thai PDF Font Rendering Invariant

เมื่อแสดงพรีวิว PDF ด้วย `pdfjs-dist` (v5+) ในโปรเจกต์ที่รันทั้ง Web และ Desktop (Electron):

1. **ห้ามใช้ `pdfjs-dist/build/pdf.mjs` และ `pdfjs-dist/build/pdf.worker.mjs` โดยตรง**:
   - รุ่นมาตรฐานของ `pdfjs-dist` v5+ เรียกใช้ `Math.sumPrecise(...)` ระหว่างซ่อมตารางฟอนต์ TrueType (`checkAndRepair`) ซึ่ง V8 ใน Electron (เช่น Electron 41.5.0) อาจยังไม่รองรับ ทำให้เกิด `Warning: TypeError: Math.sumPrecise is not a function` แล้ว worker ตีตราฟอนต์ฝังทุกตัวเป็น `missingFile: true` ส่งผลให้เลขไทยกลับเป็นเลขอารบิก และสระ/วรรณยุกต์ไทยกลายเป็นกล่องสี่เหลี่ยม (`▯`) ทั้งที่บน Chrome Web แสดงผลปกติ
   - **ต้อง import รุ่น Legacy ที่มี Polyfill ครบเสมอ**:
     ```typescript
     import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
     import pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url';
     ```
2. **แนบ Assets ของ `pdfjs-dist` แบบออฟไลน์และเปิด `FontFace` + `useSystemFonts`**:
   - คัดลอก `cmaps`, `standard_fonts` และ `wasm` จาก `node_modules/pdfjs-dist/` มาไว้ที่ `public/pdfjs/` เพื่อรองรับ `file://` ใน `app.asar`
   - ส่งค่าเริ่มต้น:
     ```typescript
     pdfjsLib.getDocument({
       data: new Uint8Array(buffer),
       cMapUrl: './pdfjs/cmaps/',
       cMapPacked: true,
       standardFontDataUrl: './pdfjs/standard_fonts/',
       wasmUrl: './pdfjs/wasm/',
       disableFontFace: false,
       useSystemFonts: true,
     });
     ```
   - **ห้าม** ตั้ง `disableFontFace: true` + `useSystemFonts: false` เพื่อแก้ปัญหาฟอนต์ระบบตก เพราะจะปิด Fallback สำหรับฟอนต์ที่ไม่ได้ฝังจริงใน PDF
