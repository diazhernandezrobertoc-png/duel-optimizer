-- Amplía las novedades sin borrar nada: las que ya existen quedan publicadas.
alter table news add column category text not null default 'Comunicados';
alter table news add column link text not null default '';
alter table news add column image integer;
alter table news add column draft integer not null default 0;
alter table news add column publish_at integer;
alter table news add column retire_at integer;
alter table news add column pinned integer not null default 0;
