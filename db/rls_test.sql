-- Solo para PostgreSQL local: imita auth de Supabase.
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
\i db/schema.sql
create role app; grant usage on schema public, auth to app; grant select, insert, update, delete on all tables in schema public to app;
insert into auth.users values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
set role app; set app.uid = '00000000-0000-0000-0000-000000000001';
insert into decks(id, name) values ('aaaaaaaa-0000-0000-0000-000000000000', 'A');
set app.uid = '00000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select count(*) from decks) = 0, 'otro usuario ve el mazo';
  assert shared_deck('aaaaaaaa-0000-0000-0000-000000000000') is null, 'mazo privado expuesto';
  begin insert into cards(id,name_en,frame,type) values (1,'x','effect','x'); raise exception 'catálogo escribible';
  exception when insufficient_privilege then null; end;
end $$;
set app.uid = '00000000-0000-0000-0000-000000000001';
update decks set is_shared = true;
set app.uid = '';
do $$ begin assert shared_deck('aaaaaaaa-0000-0000-0000-000000000000')->>'name' = 'A'; raise notice 'RLS OK'; end $$;
