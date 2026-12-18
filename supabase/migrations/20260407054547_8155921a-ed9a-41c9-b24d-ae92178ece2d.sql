
-- Create match_photos table for metadata
CREATE TABLE public.match_photos (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  storage_path TEXT NOT NULL,
  caption TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.match_photos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can view photos"
  ON public.match_photos FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Users can upload own photos"
  ON public.match_photos FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own photos"
  ON public.match_photos FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Admins can manage all photos"
  ON public.match_photos FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Create storage bucket
INSERT INTO storage.buckets (id, name, public) VALUES ('match-photos', 'match-photos', true);

-- Storage policies
CREATE POLICY "Anyone can view event photos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'match-photos');

CREATE POLICY "Authenticated users can upload event photos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'match-photos' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can delete own event photos"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'match-photos' AND auth.uid()::text = (storage.foldername(name))[1]);
