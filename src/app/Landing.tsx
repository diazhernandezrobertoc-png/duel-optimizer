import React, { useEffect, useState } from 'react';
import { req, type News } from './session';
import { SECTIONS, Scene, Lock, type Section, type SectionId } from './sections';
import { NewsCard } from './News';
import { Footer } from './Pages';

const NAV: [string, string][] = [['inicio', 'Inicio'], ['herramientas', 'Herramientas'], ['arena', 'DUEL ARENA'], ['comunidad', 'Comunidad'], ['market', 'Mercado'], ['rules', 'Reglas y Jueces'], ['novedades', 'Novedades']];
const KNOW: [string, string, SectionId][] = [
  ['Construye tus propios mazos', 'Busca en el catálogo TCG y ordena Main, Extra y Side.', 'deck'],
  ['Analiza y mejora tus estrategias', 'Consistencia, probabilidades y puntos débiles.', 'opt'],
  ['Descubre interacciones entre cartas', 'Desde una carta, encuentra las que trabajan con ella.', 'combo'],
  ['Aprende y consulta reglas', 'Reglas con su fuente y consultas anónimas a jueces verificados.', 'rules'],
  ['Utiliza herramientas en tus duelos', 'DUEL ARENA en la mesa y práctica guiada antes de jugar.', 'arena'],
  ['Comparte estrategias', 'Servidores, canales y mazos compartidos.', 'community'],
  ['Compra y vende cartas', 'Mercado entre duelistas con la rareza y la versión exactas.', 'market'],
  ['Descubre torneos y eventos', 'Inscripción, mesas, resultados y clasificación.', 'tournaments'],
];
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

/** Ventana que explica una sección y ofrece entrar. */
function Locked({ s, close }: { s: Section; close: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && close(); document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, []);
  return <div className="lockmodal" onClick={close}><div className="sheet" role="dialog" aria-modal="true" aria-label={s.name} onClick={(e) => e.stopPropagation()}>
    <span className="biglock"><Lock size={30} /></span>
    <h2>{s.name}</h2><p>{s.short}</p>
    <ul>{s.long.map((x) => <li key={x}>{x}</li>)}</ul>
    {!s.ready && <p className="notice">Esta sección está en preparación: todavía no se puede usar. Con tu cuenta tendrás acceso cuando se publique.</p>}
    <a className="gold big" href="#/registro">Crear cuenta gratis</a>
    <a className="big" href="#/entrar">Iniciar sesión</a>
    <button className="link" onClick={close}>Seguir mirando</button>
  </div></div>;
}

export function Landing() {
  const [news, setNews] = useState<News[]>(), [locked, setLocked] = useState<Section>(), [menu, setMenu] = useState(false), [cat, setCat] = useState('');
  useEffect(() => { req('api/news').then((r) => setNews(r.status === 200 ? r.j.news : [])); }, []);
  useEffect(() => { if (/^#\/(mercado|market)$/.test(location.hash)) setLocked(SECTIONS.find((s) => s.id === 'market')); }, []);
  const open = (id: SectionId) => setLocked(SECTIONS.find((s) => s.id === id));
  const cats = [...new Set((news ?? []).map((n) => n.category))];
  return <div className="landing">
    <header className="top">
      <button className="brand" onClick={() => go('inicio')} aria-label="Inicio"><img src="brand-logo-s.png" alt="DUEL OPTIMIZER" width="150" height="49" /></button>
      <button className="burger" aria-label="Menú" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? '✕' : '☰'}</button>
      <nav className={menu ? 'menu open' : 'menu'}>{NAV.map(([id, l]) => <button key={id} onClick={() => { setMenu(false); go(id); }}>{l}</button>)}</nav>
      <div className="access"><a href="#/entrar">Iniciar sesión</a><a className="gold" href="#/registro">Registrarse</a></div>
    </header>

    <section id="inicio" className="hero2">
      <img className="arc up" src="brand-arco-sup.jpg" alt="" /><img className="arc down" src="brand-arco-inf.jpg" alt="" />
      <img className="biglogo" src="brand-logo.png" alt="DUEL OPTIMIZER" width="1100" height="356" />
      <h1>Tu mazo, afinado antes del duelo</h1>
      <p>Construye y analiza tus mazos de Yu-Gi-Oh! TCG, practica tus aperturas y comparte estrategias con otros duelistas. En español.</p>
      <div className="cta"><a className="gold" href="#/registro">Crear cuenta gratis</a><a href="#/entrar">Iniciar sesión</a></div>
      <div className="areas">{SECTIONS.map((s) => <button key={s.id} onClick={() => open(s.id)}><Scene id={s.id} /><span>{s.name}</span></button>)}</div>
    </section>

    <section id="herramientas"><h2>Todo lo que hay dentro</h2>
      <div className="blocks">{SECTIONS.map((s) => <button key={s.id} id={s.id} className={'block b-' + s.id} onClick={() => open(s.id)}>
        <span className="art2"><Scene id={s.id} /><i><Lock /></i></span>
        <b>{s.name}</b><small>{s.short}</small>
        <em>{s.ready ? 'Entrar →' : 'En preparación'}</em>
      </button>)}</div>
    </section>

    <section id="conoce"><h2>Conoce DUEL OPTIMIZER</h2>
      <ol className="know">{KNOW.map(([t, d, id]) => <li key={t}><span><Scene id={id} /></span><div><b>{t}</b><small>{d}</small></div></li>)}</ol>
    </section>

    <section id="comunidad"><h2>La comunidad</h2>
      <p className="lead">Así es por dentro. Lo que ves aquí son ejemplos preparados para la portada: los mazos y mensajes reales solo los ven las cuentas registradas.</p>
      <div className="demo" aria-label="Ejemplos ilustrativos">
        <div><em>Ejemplo · Perfil</em><p className="who2"><i>D</i><span><b>Duelista de ejemplo</b><small>Gran Canaria · juega yendo segundo</small></span></p></div>
        <div><em>Ejemplo · Mazo compartido</em><b>Mi mazo de torneo</b><p className="fan"><i /><i /><i /><i /><i /></p><small>Main 40 · Extra 15 · Side 15</small></div>
        <div><em>Ejemplo · Servidor</em><b>Club de duelo</b><p className="chans"># general<br /># estrategias<br /># dudas-de-reglas</p></div>
        <div><em>Ejemplo · Publicación</em><p className="bubble">He cambiado dos cartas del Side. ¿Cómo lo veis?</p><p className="bubble mine">Comparte la lista y la miramos.</p></div>
        <div><em>Ejemplo · Torneo</em><b>Torneo local del sábado</b><small>Organizado por una tienda verificada</small></div>
      </div>
      <a className="gold big" href="#/registro">Crear cuenta para entrar en la comunidad</a>
    </section>

    <section id="tiendas"><div className="panel shopline"><div><h2>¿Tienes una tienda?</h2><p>Abre tu escaparate en el Mercado. Alta gratuita y 0 % de comisión durante el lanzamiento.</p></div><a className="gold big" href="#/tiendas">Vende con DUEL OPTIMIZER</a></div></section>

    <section id="novedades"><h2>Novedades</h2>
      {cats.length > 1 && <div className="chips"><button className={cat ? '' : 'on'} onClick={() => setCat('')}>Todas</button>{cats.map((c) => <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}</div>}
      {news === undefined ? <p className="mute">Cargando…</p> : news.length ? <div className="newsgrid">{news.filter((n) => !cat || n.category === cat).map((n) => <NewsCard key={n.id} n={n} />)}</div> : <p className="mute">Todavía no hay publicaciones.</p>}
    </section>

    <Footer full />
    {locked && <Locked s={locked} close={() => setLocked(undefined)} />}
  </div>;
}
