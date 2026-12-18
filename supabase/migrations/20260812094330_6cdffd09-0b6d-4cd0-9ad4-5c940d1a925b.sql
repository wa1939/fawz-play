GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

CREATE OR REPLACE FUNCTION private.reject_non_admin_gender_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
begin
  if new.gender is distinct from old.gender
     and auth.uid() is not null
     and not public.has_role(auth.uid(), 'admin'::public.app_role) then
    -- Allow a player to set their own division exactly once (first-time set only).
    if old.gender is null
       and new.gender in ('male', 'female')
       and new.id = auth.uid() then
      return new;
    end if;
    raise exception 'FAWZ_FORBIDDEN: athlete gender is admin-controlled'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
