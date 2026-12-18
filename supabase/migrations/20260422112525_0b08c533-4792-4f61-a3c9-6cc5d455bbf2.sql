
-- Flight tickets table
CREATE TABLE public.travel_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('outbound','return')),
  storage_path text NOT NULL,
  file_name text,
  arrival_time text,
  arrival_date text,
  origin text,
  destination text,
  matched_name text,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, direction)
);

ALTER TABLE public.travel_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own tickets"
  ON public.travel_documents FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Admins manage all tickets"
  ON public.travel_documents FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_travel_documents_updated
  BEFORE UPDATE ON public.travel_documents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Storage bucket (private)
INSERT INTO storage.buckets (id, name, public)
VALUES ('travel-documents', 'travel-documents', false)
ON CONFLICT (id) DO NOTHING;

-- Storage policies
CREATE POLICY "Users read own ticket files"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'travel-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Admins read all ticket files"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'travel-documents' AND has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins upload ticket files"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'travel-documents' AND has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins update ticket files"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'travel-documents' AND has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins delete ticket files"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'travel-documents' AND has_role(auth.uid(), 'admin'::app_role));
