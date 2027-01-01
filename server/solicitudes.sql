-- Solicitudes para entrar en una comunidad. Solo añade una tabla; una sentencia por línea.
create table if not exists c_requests (server_id integer not null, user_id text not null, text text not null default '', status text not null default 'pending', ts integer not null, primary key (server_id, user_id));
create index if not exists c_requests_user on c_requests(user_id, status);
