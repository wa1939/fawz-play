ALTER TABLE public.attendance_log ADD CONSTRAINT attendance_log_user_schedule_unique UNIQUE (user_id, schedule_item_id);
