CREATE TABLE public.group_hours (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  time_ar text NOT NULL,
  time_en text NOT NULL,
  icon text NOT NULL DEFAULT 'sparkles',
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.group_hours ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can view active group hours"
ON public.group_hours FOR SELECT TO authenticated
USING (is_active = true);

CREATE POLICY "Admins manage group hours"
ON public.group_hours FOR ALL TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER update_group_hours_updated_at
BEFORE UPDATE ON public.group_hours
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
