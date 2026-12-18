
-- Notifications table for admin announcements
CREATE TABLE public.notifications (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  title_ar text NOT NULL,
  title_en text NOT NULL,
  body_ar text,
  body_en text,
  type text NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'reminder', 'alert', 'update')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('high', 'normal')),
  sent_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage notifications" ON public.notifications
  FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'));

CREATE POLICY "Authenticated users can view notifications" ON public.notifications
  FOR SELECT TO authenticated USING (true);

-- Notification reads tracking
CREATE TABLE public.notification_reads (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(notification_id, user_id)
);

ALTER TABLE public.notification_reads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can mark own reads" ON public.notification_reads
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can view own reads" ON public.notification_reads
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Room inventory
CREATE TABLE public.room_inventory (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  room_number text NOT NULL UNIQUE,
  zone text NOT NULL,
  is_assigned boolean NOT NULL DEFAULT false,
  assigned_to uuid REFERENCES public.profiles(id),
  assigned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.room_inventory ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage rooms" ON public.room_inventory
  FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'));

CREATE POLICY "Authenticated can view rooms" ON public.room_inventory
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Users can claim unassigned room" ON public.room_inventory
  FOR UPDATE TO authenticated
  USING (is_assigned = false)
  WITH CHECK (assigned_to = auth.uid());

-- Push subscriptions for web push notifications
CREATE TABLE public.push_subscriptions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, endpoint)
);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own subscriptions" ON public.push_subscriptions
  FOR ALL TO authenticated USING (auth.uid() = user_id);

-- Function to assign a random room to a user
CREATE OR REPLACE FUNCTION public.assign_random_room(p_user_id uuid)
RETURNS TABLE(room_number text, zone text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room record;
BEGIN
  -- Check if user already has a room
  SELECT ri.room_number, ri.zone INTO v_room
  FROM room_inventory ri
  WHERE ri.assigned_to = p_user_id AND ri.is_assigned = true;

  IF FOUND THEN
    RETURN QUERY SELECT v_room.room_number, v_room.zone;
    RETURN;
  END IF;

  -- Pick a random unassigned room
  UPDATE room_inventory
  SET is_assigned = true, assigned_to = p_user_id, assigned_at = now()
  WHERE id = (
    SELECT id FROM room_inventory
    WHERE is_assigned = false
    ORDER BY random()
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  RETURNING room_inventory.room_number, room_inventory.zone
  INTO v_room;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No rooms available';
  END IF;

  -- Update profile
  UPDATE profiles SET room_number = v_room.room_number, room_zone = v_room.zone
  WHERE id = p_user_id;

  RETURN QUERY SELECT v_room.room_number, v_room.zone;
END;
$$;

-- Enable realtime for notifications
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
