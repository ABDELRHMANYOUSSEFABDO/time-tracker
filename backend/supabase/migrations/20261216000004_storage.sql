-- =============================================================================
-- Storage buckets (private). Files are written by the API with the service
-- role and read through short-lived signed URLs.
-- =============================================================================
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values
      ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
      ('exports', 'exports', false, 10485760, array['text/csv'])
    on conflict (id) do nothing;
  end if;
end $$;
