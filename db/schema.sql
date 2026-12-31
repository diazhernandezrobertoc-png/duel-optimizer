-- DUEL OPTIMIZER: esquema para Supabase (PostgreSQL). La app actual aún no se conecta a él.
create table cards (id bigint primary key, konami_id bigint unique, name_en text not null, desc_en text not null default '', frame text not null, type text not null, race text, attribute text, level int, link int, atk int, def int, archetype text, tcg boolean not null default false);
create table card_translations (card_id bigint references cards on delete cascade, lang text not null, name text not null, effect text, source_url text not null, verified_at timestamptz, primary key (card_id, lang));
create table card_printings (card_id bigint references cards on delete cascade, set_code text not null, set_name text not null, rarity text not null, lang text not null default 'en', primary key (card_id, set_code, rarity, lang));
create table card_relations (source_id bigint references cards on delete cascade, target_id bigint references cards on delete cascade, kind text not null, evidence text not null check (evidence in ('texto','arquetipo','mecánica','heurística')), reason text not null, primary key (source_id, target_id, kind));
create table banlists (effective_date date not null, card_id bigint references cards on delete cascade, status text not null check (status in ('Forbidden','Limited','Semi-Limited','Unlimited')), source_url text not null, primary key (effective_date, card_id));
create table tournament_results (id uuid primary key default gen_random_uuid(), tournament text not null, held_on date not null, source_url text not null, placement int, archetype text, decklist jsonb);
create table price_snapshots (card_id bigint references cards on delete cascade, set_code text not null, rarity text not null, price_eur numeric(10,2) not null, source text not null, checked_at timestamptz not null, primary key (card_id, set_code, rarity, checked_at));

create table users (id uuid primary key references auth.users on delete cascade, display_name text);
create table decks (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, name text not null, is_shared boolean not null default false, updated_at timestamptz not null default now());
create table deck_cards (deck_id uuid references decks on delete cascade, card_id bigint references cards, zone text not null check (zone in ('main','extra','side')), qty int not null check (qty between 1 and 3), primary key (deck_id, card_id, zone));
create table collections (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, name text not null default 'Mi colección');
create table collection_cards (collection_id uuid references collections on delete cascade, card_id bigint references cards, set_code text not null default '', rarity text not null default '', lang text not null default 'es', condition text not null default 'NM', qty int not null default 0 check (qty >= 0), wanted int not null default 0 check (wanted >= 0), primary key (collection_id, card_id, set_code, rarity, lang, condition));
create table combos (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, name text not null, steps jsonb not null, verified boolean not null default false);
create table ai_recommendations (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, deck_id uuid not null references decks on delete cascade, changes jsonb not null, status text not null default 'pending' check (status in ('pending','accepted','rejected')));

do $$ declare t text; begin
  -- catálogo: solo lectura pública; escribe únicamente el rol de servicio
  foreach t in array array['cards','card_translations','card_printings','card_relations','banlists','tournament_results','price_snapshots'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy read_all on %I for select using (true)', t);
  end loop;
  foreach t in array array['users','decks','deck_cards','collections','collection_cards','combos','ai_recommendations'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;
create policy own on users for all using (id = auth.uid()) with check (id = auth.uid());
create policy own on decks for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own on collections for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own on combos for all using (user_id = auth.uid()) with check (user_id = auth.uid() and verified = false);
create policy own on ai_recommendations for all using (user_id = auth.uid()) with check (user_id = auth.uid() and exists (select 1 from decks d where d.id = deck_id and d.user_id = auth.uid()));
create policy own on deck_cards for all using (exists (select 1 from decks d where d.id = deck_id and d.user_id = auth.uid())) with check (exists (select 1 from decks d where d.id = deck_id and d.user_id = auth.uid()));
create policy own on collection_cards for all using (exists (select 1 from collections c where c.id = collection_id and c.user_id = auth.uid())) with check (exists (select 1 from collections c where c.id = collection_id and c.user_id = auth.uid()));

-- Compartir por enlace: solo quien conoce el id puede leer un mazo marcado como compartido (no se pueden listar).
create function shared_deck(p_id uuid) returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object('name', d.name, 'cards', (select coalesce(jsonb_agg(jsonb_build_object('card_id', card_id, 'zone', zone, 'qty', qty)), '[]') from deck_cards where deck_id = d.id))
  from decks d where d.id = p_id and d.is_shared $$;

-- Importaciones del catálogo e identificadores de Cardmarket
create table import_versions (version text primary key, imported_at timestamptz not null, source_commit text not null, cards int not null);
alter table import_versions enable row level security;
create policy read_all on import_versions for select using (true);
alter table cards add column cardmarket_metacard_id bigint;
alter table card_printings add column cardmarket_product_id bigint;
alter table card_translations add column status text not null default 'pendiente' check (status in ('oficial','secundaria','pendiente'));
alter table card_relations add column origin text, add column confidence text check (confidence in ('alta','media','baja')), add column status text;
