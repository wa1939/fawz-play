
-- 1) match-photos storage UPDATE policy (mirror of DELETE)
CREATE POLICY "Users can update own match-photos objects"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'match-photos'
  AND (auth.uid())::text = (storage.foldername(name))[1]
)
WITH CHECK (
  bucket_id = 'match-photos'
  AND (auth.uid())::text = (storage.foldername(name))[1]
);

-- 2) Realtime channel authorization on realtime.messages
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

-- Allow any authenticated user to subscribe to public/shared topics
CREATE POLICY "Authenticated can read public realtime topics"
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  (realtime.topic()) IN ('match_photos_realtime')
);

-- Admin-only realtime topics (attendance, notifications, tournaments)
CREATE POLICY "Admins can read admin realtime topics"
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
);

-- Allow authenticated users to send/broadcast on their own channels (restrict broadcast to admins by default)
CREATE POLICY "Admins can write realtime topics"
ON realtime.messages
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::public.app_role)
);
