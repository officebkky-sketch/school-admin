-- ==============================================================================
-- Migration: Deadline Reminder & Forwarding Chain Tracking
-- Date: 2026-12-23
-- Purpose:
--   1. เก็บสายงานการส่งต่อ (parent_assignment_id, forwarded_by_teacher_id)
--      เพื่อให้แจ้งเตือนไล่ขึ้นไปถึงผู้ส่งต่อทุกทอดจนถึงหัวหน้าฝ่าย (A) ได้แม่นยำ
--   2. เก็บสถานะการแจ้งเตือนล่าสุด (last_reminded_on, last_reminded_stage)
--      เพื่อป้องกันการส่งซ้ำในวันเดียวกันและคุมจังหวะ D-3 / D-1 / D-0 / เลยกำหนด
-- หมายเหตุ: ทุกคอลัมน์เป็น NULLABLE เพื่อไม่กระทบข้อมูลเก่า
--          รันได้ทั้งบ้านควนโคกยา (vzrrpxrmtjpgfbbvhjra) และวัดท่าควาย (hvziwrrgpnlsbhiicmsc)
-- ==============================================================================

ALTER TABLE public.doc_assignments
  ADD COLUMN IF NOT EXISTS parent_assignment_id UUID REFERENCES public.doc_assignments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS forwarded_by_teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_reminded_on DATE,
  ADD COLUMN IF NOT EXISTS last_reminded_stage TEXT;

CREATE INDEX IF NOT EXISTS idx_doc_assignments_parent_id
  ON public.doc_assignments(parent_assignment_id);

CREATE INDEX IF NOT EXISTS idx_doc_assignments_status
  ON public.doc_assignments(status);

-- บังคับ Explicit GRANT ตาม Rule J
GRANT SELECT, INSERT, UPDATE, DELETE ON public.doc_assignments TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
