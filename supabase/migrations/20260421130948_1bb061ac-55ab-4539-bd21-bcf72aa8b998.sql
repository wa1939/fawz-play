-- Restaurants catalog
CREATE TABLE public.restaurants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  cuisine_en text,
  cuisine_ar text,
  capacity int NOT NULL DEFAULT 0,
  nightly_quota int NOT NULL DEFAULT 40, -- soft cap for our group per dinner night
  price_range text,
  highlights_en text,
  highlights_ar text,
  zone text,
  is_exclusive boolean NOT NULL DEFAULT false, -- Layalina = full buyout, no booking
  requires_booking boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can view active restaurants"
ON public.restaurants FOR SELECT TO authenticated USING (is_active = true);

CREATE POLICY "Admins manage restaurants"
ON public.restaurants FOR ALL TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_restaurants_updated
BEFORE UPDATE ON public.restaurants
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Reservations: one per (user, day_num) for dinner
CREATE TABLE public.restaurant_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  day_num int NOT NULL CHECK (day_num IN (2, 3)),
  meal text NOT NULL DEFAULT 'dinner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, day_num, meal)
);

CREATE INDEX idx_resv_restaurant_day ON public.restaurant_reservations(restaurant_id, day_num, meal);

ALTER TABLE public.restaurant_reservations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can view all reservations counts"
ON public.restaurant_reservations FOR SELECT TO authenticated USING (true);

CREATE POLICY "Users insert own reservation"
ON public.restaurant_reservations FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own reservation"
ON public.restaurant_reservations FOR UPDATE TO authenticated
USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users delete own reservation"
ON public.restaurant_reservations FOR DELETE TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Admins manage reservations"
ON public.restaurant_reservations FOR ALL TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_resv_updated
BEFORE UPDATE ON public.restaurant_reservations
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Capacity guard: enforce nightly_quota
CREATE OR REPLACE FUNCTION public.enforce_restaurant_capacity()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_quota int;
  v_count int;
  v_exclusive boolean;
  v_requires boolean;
BEGIN
  SELECT nightly_quota, is_exclusive, requires_booking
    INTO v_quota, v_exclusive, v_requires
  FROM restaurants WHERE id = NEW.restaurant_id;

  IF NOT v_requires OR v_exclusive THEN
    RAISE EXCEPTION 'This restaurant does not accept individual bookings';
  END IF;

  SELECT count(*) INTO v_count
  FROM restaurant_reservations
  WHERE restaurant_id = NEW.restaurant_id
    AND day_num = NEW.day_num
    AND meal = NEW.meal
    AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);

  IF v_count >= v_quota THEN
    RAISE EXCEPTION 'Restaurant is fully booked for this night';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_resv_capacity
BEFORE INSERT OR UPDATE ON public.restaurant_reservations
FOR EACH ROW EXECUTE FUNCTION public.enforce_restaurant_capacity();
