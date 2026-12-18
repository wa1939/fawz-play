
ALTER TABLE public.room_inventory
  ADD COLUMN IF NOT EXISTS space_type text,
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS side text;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'room_inventory_room_number_key') THEN
    ALTER TABLE public.room_inventory ADD CONSTRAINT room_inventory_room_number_key UNIQUE (room_number);
  END IF;
END $$;
