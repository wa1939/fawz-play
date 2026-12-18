
-- Enums
CREATE TYPE public.app_role AS ENUM ('admin', 'guest');
CREATE TYPE public.activity_status AS ENUM ('going', 'interested', 'planning', 'resting');
CREATE TYPE public.agenda_class AS ENUM ('mandatory', 'reserved', 'optional', 'break');
CREATE TYPE public.schedule_tab AS ENUM ('venue', 'tournaments', 'sessions');

-- User Roles
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL,
  UNIQUE (user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Security definer function for role checks
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
  )
$$;

-- User Roles RLS
CREATE POLICY "Users can view own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Admins can manage roles" ON public.user_roles
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Profiles
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name_ar TEXT,
  full_name_en TEXT,
  email TEXT NOT NULL,
  phone TEXT,
  registration_group TEXT,
  room_number TEXT,
  room_zone TEXT,
  avatar_url TEXT,
  invited_at TIMESTAMPTZ,
  activated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id);
CREATE POLICY "Admins can view all profiles" ON public.profiles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can manage all profiles" ON public.profiles
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Trigger: auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email)
  VALUES (NEW.id, NEW.email)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Updated_at trigger function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Schedule Items
CREATE TABLE public.schedule_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  day_num INTEGER NOT NULL,
  time TEXT NOT NULL,
  end_time TEXT,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  desc_ar TEXT,
  desc_en TEXT,
  location TEXT,
  zone TEXT,
  agenda_class agenda_class NOT NULL DEFAULT 'optional',
  tab schedule_tab NOT NULL DEFAULT 'venue',
  category TEXT,
  is_mandatory BOOLEAN DEFAULT false,
  is_reserved BOOLEAN DEFAULT false,
  is_paid BOOLEAN DEFAULT false,
  credit_eligible BOOLEAN DEFAULT false,
  dont_miss BOOLEAN DEFAULT false,
  max_capacity INTEGER,
  registered_count INTEGER DEFAULT 0,
  sort_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  is_editable BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.schedule_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can view active schedule" ON public.schedule_items
  FOR SELECT TO authenticated USING (is_active = true);
CREATE POLICY "Admins can manage schedule" ON public.schedule_items
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER update_schedule_items_updated_at
  BEFORE UPDATE ON public.schedule_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Guest Activity Status
CREATE TABLE public.guest_activity_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  schedule_item_id UUID NOT NULL REFERENCES public.schedule_items(id) ON DELETE CASCADE,
  status activity_status NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, schedule_item_id)
);
ALTER TABLE public.guest_activity_status ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own status" ON public.guest_activity_status
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can upsert own status" ON public.guest_activity_status
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own status" ON public.guest_activity_status
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Admins can view all statuses" ON public.guest_activity_status
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER update_guest_activity_status_updated_at
  BEFORE UPDATE ON public.guest_activity_status
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Attendance Log
CREATE TABLE public.attendance_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  schedule_item_id UUID NOT NULL REFERENCES public.schedule_items(id) ON DELETE CASCADE,
  checked_in_by UUID REFERENCES auth.users(id),
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT,
  UNIQUE (user_id, schedule_item_id)
);
ALTER TABLE public.attendance_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own attendance" ON public.attendance_log
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Admins can manage attendance" ON public.attendance_log
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Tournament Registrations
CREATE TABLE public.tournament_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  schedule_item_id UUID NOT NULL REFERENCES public.schedule_items(id) ON DELETE CASCADE,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, schedule_item_id)
);
ALTER TABLE public.tournament_registrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own registrations" ON public.tournament_registrations
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can register" ON public.tournament_registrations
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can cancel own registration" ON public.tournament_registrations
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Admins can manage registrations" ON public.tournament_registrations
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
