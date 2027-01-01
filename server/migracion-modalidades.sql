-- Solo añade: no borra ni cambia datos existentes. Aplicar una vez.
create table if not exists badges (user_id text not null, kind text not null, status text not null, about text not null default '', created integer not null, decided integer, decided_by text, reason text not null default '', primary key (user_id, kind));
alter table events add column prev text;
alter table events add column reason text;
