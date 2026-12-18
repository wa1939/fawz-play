
-- 1) Add caller-identity guard to assign_random_room
CREATE OR REPLACE FUNCTION public.assign_random_room(p_user_id uuid)
 RETURNS TABLE(room_number text, zone text, space_type text, location text, side text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_room record;
BEGIN
  -- Only the user themselves or an admin may invoke this for a given user_id
  IF p_user_id IS DISTINCT FROM auth.uid() AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Forbidden: cannot assign room for another user';
  END IF;

  SELECT ri.room_number, ri.zone, ri.space_type, ri.location, ri.side INTO v_room
  FROM room_inventory ri
  WHERE ri.assigned_to = p_user_id AND ri.is_assigned = true;

  IF FOUND THEN
    RETURN QUERY SELECT v_room.room_number, v_room.zone, v_room.space_type, v_room.location, v_room.side;
    RETURN;
  END IF;

  UPDATE room_inventory
  SET is_assigned = true, assigned_to = p_user_id, assigned_at = now()
  WHERE id = (
    SELECT id FROM room_inventory
    WHERE is_assigned = false
    ORDER BY random()
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  RETURNING room_inventory.room_number, room_inventory.zone, room_inventory.space_type, room_inventory.location, room_inventory.side
  INTO v_room;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No rooms available';
  END IF;

  UPDATE profiles SET room_number = v_room.room_number, room_zone = v_room.zone
  WHERE id = p_user_id;

  RETURN QUERY SELECT v_room.room_number, v_room.zone, v_room.space_type, v_room.location, v_room.side;
END;
$function$;

-- 2) Drop overpermissive blanket SELECT on profiles; rely on profiles_public view + own/admin policies
DROP POLICY IF EXISTS "Authenticated can read profile rows for peer view" ON public.profiles;

-- Ensure the safe view is readable by authenticated users
GRANT SELECT ON public.profiles_public TO authenticated;
