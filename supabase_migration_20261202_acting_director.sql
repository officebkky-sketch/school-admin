-- ==============================================================================
-- Acting Director Support Migration (School Admin Multischool)
-- Date: 2026-12-02
-- Description:
--   1. เพิ่มคอลัมน์รองรับโหมดผู้รักษาการในตำแหน่งผู้อำนวยการในตาราง settings
--      (รองรับทั้งครูภายในโรงเรียนและ ผอ.โรงเรียนอื่นมารักษาการฯ)
--   2. เพิ่มฟังก์ชันตรวจสอบสิทธิ์ผู้รักษาการฯ (SECURITY DEFINER + safe search_path)
--   3. อัปเดต RLS Policies บนตารางสารบรรณให้ครูรักษาการฯ อนุมัติ/เกษียณบนเว็บได้
--   4. กำหนด Explicit GRANT ตาม Rule J
-- ==============================================================================

-- 1. Columns in public.settings
ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS director_position_mode TEXT DEFAULT 'director',
  ADD COLUMN IF NOT EXISTS director_position_label TEXT,
  ADD COLUMN IF NOT EXISTS acting_director_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 2. Safe helper function to check acting director authority
CREATE OR REPLACE FUNCTION public.is_acting_director(user_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = user_uuid
      AND COALESCE(p.status, 'active') = 'active'
      AND (
        COALESCE((p.extra_permissions->>'acting_director')::boolean, false) = true
        OR EXISTS (
          SELECT 1
          FROM public.settings s
          WHERE s.acting_director_profile_id = p.id
            AND COALESCE(s.director_position_mode, 'director') <> 'director'
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_acting_director(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_acting_director(UUID) TO authenticated, service_role;

-- 3. Update RLS Policies for Saraban & Executive Tables
DO $$
BEGIN
  -- incoming_docs
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'incoming_docs') THEN
    DROP POLICY IF EXISTS "Allow authorized staff to view incoming docs" ON public.incoming_docs;
    CREATE POLICY "Allow authorized staff to view incoming docs" ON public.incoming_docs
      FOR SELECT USING (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = auth.uid()
            AND (
              profiles.role IN ('director', 'admin')
              OR (profiles.role = 'teacher' AND (profiles.extra_permissions->>'access_administrative')::boolean = true)
              OR public.is_acting_director(auth.uid())
            )
        )
      );

    DROP POLICY IF EXISTS "Allow authorized staff to manage incoming docs" ON public.incoming_docs;
    CREATE POLICY "Allow authorized staff to manage incoming docs" ON public.incoming_docs
      FOR ALL USING (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = auth.uid()
            AND (
              profiles.role IN ('director', 'admin')
              OR (profiles.role = 'teacher' AND (profiles.extra_permissions->>'access_administrative')::boolean = true)
              OR public.is_acting_director(auth.uid())
            )
        )
      );
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.incoming_docs TO authenticated, service_role;
  END IF;

  -- outgoing_docs
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'outgoing_docs') THEN
    DROP POLICY IF EXISTS "Allow authorized staff to view outgoing docs" ON public.outgoing_docs;
    CREATE POLICY "Allow authorized staff to view outgoing docs" ON public.outgoing_docs
      FOR SELECT USING (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = auth.uid()
            AND (
              profiles.role IN ('director', 'admin')
              OR (profiles.role = 'teacher' AND (profiles.extra_permissions->>'access_administrative')::boolean = true)
              OR public.is_acting_director(auth.uid())
            )
        )
      );

    DROP POLICY IF EXISTS "Allow authorized staff to manage outgoing docs" ON public.outgoing_docs;
    CREATE POLICY "Allow authorized staff to manage outgoing docs" ON public.outgoing_docs
      FOR ALL USING (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = auth.uid()
            AND (
              profiles.role IN ('director', 'admin')
              OR (profiles.role = 'teacher' AND (profiles.extra_permissions->>'access_administrative')::boolean = true)
              OR public.is_acting_director(auth.uid())
            )
        )
      );
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.outgoing_docs TO authenticated, service_role;
  END IF;

  -- memos (สำคัญ: เดิมอนุญาตเฉพาะ created_by, director, admin)
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'memos') THEN
    DROP POLICY IF EXISTS "Allow owners and admin/director to manage memos" ON public.memos;
    CREATE POLICY "Allow owners and admin/director to manage memos" ON public.memos
      FOR ALL USING (
        auth.uid() = created_by
        OR EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = auth.uid()
            AND (
              profiles.role IN ('director', 'admin')
              OR public.is_acting_director(auth.uid())
            )
        )
      );
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.memos TO authenticated, service_role;
  END IF;

  -- doc_assignments
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'doc_assignments') THEN
    DROP POLICY IF EXISTS "Allow authorized staff to manage assignments" ON public.doc_assignments;
    CREATE POLICY "Allow authorized staff to manage assignments" ON public.doc_assignments
      FOR ALL USING (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = auth.uid()
            AND (
              profiles.role IN ('director', 'admin')
              OR (profiles.role = 'teacher' AND (profiles.extra_permissions->>'access_administrative')::boolean = true)
              OR public.is_acting_director(auth.uid())
            )
        )
      );
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.doc_assignments TO authenticated, service_role;
  END IF;

  -- ai_knowledge_base
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'ai_knowledge_base') THEN
    DROP POLICY IF EXISTS "Directors can view shared files" ON public.ai_knowledge_base;
    CREATE POLICY "Directors can view shared files" ON public.ai_knowledge_base
      FOR SELECT USING (
        is_shared = TRUE AND (
          (SELECT role FROM public.profiles WHERE id = auth.uid()) IN ('director', 'admin')
          OR public.is_acting_director(auth.uid())
        )
      );
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
