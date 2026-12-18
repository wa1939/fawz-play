CREATE TABLE public.dress_code (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  is_enabled boolean NOT NULL DEFAULT true,
  text_ar text NOT NULL DEFAULT '',
  text_en text NOT NULL DEFAULT '',
  applies_to_days integer[] NOT NULL DEFAULT ARRAY[1,2,3,4],
  applies_to_categories text[] NOT NULL DEFAULT ARRAY['sessions','restaurants','field_visit'],
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);

ALTER TABLE public.dress_code ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can view dress code"
ON public.dress_code FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins can manage dress code"
ON public.dress_code FOR ALL TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER update_dress_code_updated_at
BEFORE UPDATE ON public.dress_code
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
