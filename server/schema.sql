create table if not exists users (id text primary key, name text unique not null, salt text not null, hash text not null);
create table if not exists sessions (token_hash text primary key, user_id text not null, expires integer not null);
create table if not exists saves (user_id text primary key, version integer not null, data text not null);
create table if not exists images (id integer primary key, body blob not null);
create table if not exists limits (k text primary key, n integer not null);
