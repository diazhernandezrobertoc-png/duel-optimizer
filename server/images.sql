-- Base aparte (duel-optimizer-img) para las imágenes de cartas.
create table if not exists images (id integer primary key, body blob not null);
create table if not exists media (id integer primary key autoincrement, body blob not null, created integer);
