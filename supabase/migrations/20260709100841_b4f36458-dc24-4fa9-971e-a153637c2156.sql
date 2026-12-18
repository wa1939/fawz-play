CREATE POLICY "team-crests read auth"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'team-crests');

CREATE POLICY "team-crests insert auth"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'team-crests');

CREATE POLICY "team-crests update own"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'team-crests' AND owner = auth.uid());

CREATE POLICY "team-crests delete own"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'team-crests' AND owner = auth.uid());
