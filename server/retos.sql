-- Retos diarios, experiencia y logros. Solo añade tablas; una sentencia por línea.
create table if not exists g_days (day integer primary key, card text not null, quiz text not null);
create table if not exists g_plays (user_id text not null, day integer not null, game text not null, tries integer not null default 0, state text not null default '[]', done integer not null default 0, won integer not null default 0, primary key (user_id, day, game));
create index if not exists g_plays_day on g_plays(day, game, done);
create table if not exists g_xp (user_id text not null, k text not null, ref text not null, pts integer not null, day integer not null, primary key (user_id, k, ref));
create index if not exists g_xp_day on g_xp(day);
create table if not exists g_users (user_id text primary key, xp integer not null default 0, hidden integer not null default 0, pins text not null default '[]');
create table if not exists g_feats (user_id text not null, k text not null, ts integer not null, primary key (user_id, k));
create trigger if not exists g_t_xp after insert on g_xp begin insert into g_users(user_id, xp) values (new.user_id, new.pts) on conflict(user_id) do update set xp = xp + new.pts; end;
