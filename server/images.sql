-- Base aparte (duel-optimizer-img) para las imágenes de cartas.
create table if not exists images (id integer primary key, body blob not null);
