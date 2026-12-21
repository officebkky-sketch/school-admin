-- ตารางคิวรับหนังสือราชการจากเว็บเขต (เฉพาะโรงเรียนบ้านควนโคกยา)
CREATE TABLE IF NOT EXISTS public.district_doc_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id text UNIQUE NOT NULL,
  doc_number text,
  subject text,
  sender_info text,
  main_pdf_url text,
  attachment_urls jsonb DEFAULT '[]'::jsonb,
  ai_summary text,
  suggested_teacher_id text,
  suggested_teacher_name text,
  status text NOT NULL DEFAULT 'pending_review',
  requested_by_chat_id text,
  incoming_doc_id uuid,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_district_doc_queue_status ON public.district_doc_queue(status);

-- บังคับ Explicit GRANT ตาม Rule J ของโปรเจกต์
ALTER TABLE public.district_doc_queue DISABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.district_doc_queue TO anon, authenticated, service_role;
