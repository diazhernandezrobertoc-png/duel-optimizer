-- Va en la base de imágenes (IMG): así un problema en la base principal no se lleva las copias.
create table if not exists copias (day text not null, tbl text not null, part integer not null, rows integer not null, sha text not null, body blob not null, primary key (day, tbl, part));
