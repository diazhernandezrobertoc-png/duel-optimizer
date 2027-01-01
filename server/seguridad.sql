-- Fase final: sesiones reforzadas y registro de errores. Solo añade; una sentencia por línea.
alter table sessions add column confirmed integer not null default 0;
create table if not exists errors (k text primary key, place text not null, msg text not null, n integer not null default 1, first integer not null, last integer not null, seen integer not null default 0);
create index if not exists notifications_user on notifications(user_id, id);
