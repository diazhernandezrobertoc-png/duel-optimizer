import React, { useEffect, useRef, useState } from 'react';
import { req, stretch, day, type Me } from './session';
import { setUser } from './db';
import { syncNow, startSync } from './sync';
import { Landing } from './Landing';
import { SellPage } from './market/Shop';
import { Page, PAGES, type PageId } from './Pages';

const store = { get: () => { try { return JSON.parse(localStorage.getItem('do_me') ?? 'null') as Me | null; } catch { return null; } }, set: (v: Me | null) => { try { v ? localStorage.setItem('do_me', JSON.stringify(v)) : localStorage.removeItem('do_me'); } catch {} } };

const soon = (p: Promise<unknown>) => Promise.race([p, new Promise((ok) => setTimeout(ok, 6000))]);
export async function logout() { await soon(syncNow()); await req('api/logout', 'POST', {}); store.set(null); location.reload(); }

const Logo = () => <div className="logo"><img src="brand-logo.png" alt="DUEL OPTIMIZER" width="1100" height="356" /></div>;

/* Un enlace de mazo compartido no se pierde mientras la persona se registra. */
try { if (location.hash.startsWith('#mazo=')) localStorage.setItem('duel-mazo', location.hash); } catch { /* sin almacenamiento */ }
const route = () => (location.hash.startsWith('#/') ? location.hash.slice(2) : '');
const home = () => { history.replaceState(null, '', location.pathname); dispatchEvent(new HashChangeEvent('hashchange')); };
function useRoute() {
  const [r, set] = useState(route);
  useEffect(() => { const f = () => { set(route()); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}

/** Comprobación «no soy un robot» de Cloudflare. El script solo se carga al registrarse. */
function Captcha({ sitekey, onToken }: { sitekey: string; onToken: (t: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const w = window as any;
    let id: unknown, gone = false;
    const draw = () => { if (!gone && box.current) id = w.turnstile.render(box.current, { sitekey, theme: 'dark', language: 'es', callback: onToken, 'expired-callback': () => onToken('') }); };
    if (w.turnstile) draw();
    else {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.onload = draw;
      document.head.appendChild(s);
    }
    return () => { gone = true; onToken(''); if (id !== undefined) w.turnstile.remove(id); };
  }, [sitekey]);
  return <div ref={box} />;
}

function Login({ onDone, start }: { onDone: () => unknown; start: boolean }) {
  const [signup, setSignup] = useState(start), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [code, setCode] = useState(''), [owner, setOwner] = useState(false), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [recover, setRecover] = useState(false);
  const [sitekey, setSitekey] = useState(''), [captcha, setCaptcha] = useState(''), [round, setRound] = useState(0);
  useEffect(() => { req('api/config').then((r) => r.status === 200 && setSitekey(r.j.turnstile)); }, []);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setMsg('La contraseña necesita al menos 8 caracteres.');
    setBusy(true); setMsg('');
    const r = await req(recover ? 'api/recover' : signup ? 'api/register' : 'api/login', 'POST', { email, password: await stretch(email, password), ...(recover || (signup && owner) ? { code } : {}), ...(signup ? { captcha } : {}) });
    setBusy(false);
    if (r.status === 200) { await onDone(); home(); } else { setMsg(r.j.error); setRound(round + 1); } // cada comprobación sirve una sola vez
  };
  return <div className="auth"><form onSubmit={send}><a className="back" href="#/">← Volver a la portada</a><Logo />
    <h2>{recover ? 'Recuperar contraseña' : signup ? 'Crea tu cuenta' : 'Inicia sesión'}</h2>
    <label>Correo o usuario anterior<input type="text" inputMode="email" autoComplete="username" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
    {recover && <label>Código de recuperación<input autoCapitalize="none" autoComplete="off" required value={code} onChange={(e) => setCode(e.target.value)} /></label>}
    <label>{recover ? 'Contraseña nueva (mínimo 8)' : 'Contraseña (mínimo 8)'}<input type="password" autoComplete={signup || recover ? 'new-password' : 'current-password'} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
    {signup && owner && <label>Código de propietario<input autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} /></label>}
    {signup && sitekey && <Captcha key={round} sitekey={sitekey} onToken={setCaptcha} />}
    {msg && <p role="alert" className="warn">{msg}</p>}
    <button className="gold big" disabled={busy || (signup && !!sitekey && !captcha)}>{busy ? 'Un momento…' : recover ? 'Cambiar y entrar' : signup ? 'Registrarme' : 'Entrar'}</button>
    {!recover && <button type="button" className="wide" onClick={() => { history.replaceState(null, '', signup ? '#/entrar' : '#/registro'); setSignup(!signup); setMsg(''); }}>{signup ? 'Ya tengo cuenta' : 'Crear cuenta'}</button>}
    {!signup && <button type="button" className="link" onClick={() => { setRecover(!recover); setCode(''); setMsg(''); }}>{recover ? 'Volver' : 'He olvidado mi contraseña'}</button>}
    {signup && <button type="button" className="link" onClick={() => setOwner(!owner)}>{owner ? 'No tengo código' : 'Soy el propietario'}</button>}
    {signup && <p className="mute">Al registrarte aceptas las <a className="inline" href="#/condiciones">condiciones de uso</a> y la <a className="inline" href="#/privacidad">política de privacidad</a>. Necesitas tener 14 años o permiso de tu padre, madre o tutor.</p>}
    <p className="mute">El registro es gratuito y entras al momento. Tus mazos se guardan en tu cuenta en la nube y el administrador puede acceder a esos datos. Si olvidas la contraseña, usa tu código de recuperación o pide una temporal al administrador.</p>
  </form></div>;
}

function Blocked({ me, reload }: { me: Me; reload: () => void }) {
  const u = me.user;
  const [title, text] = u.state === 'pending' ? ['Solicitud enviada', 'Tu cuenta está pendiente de aprobación.']
    : u.state === 'expired' ? ['Tu acceso ha caducado', `Caducó el ${day(u.expires)}. El administrador tiene que renovarlo. Tus datos siguen guardados.`]
    : u.state === 'scheduled' ? ['Acceso programado', `Tu acceso empieza el ${day(u.activated)}.`]
    : u.state === 'rejected' ? ['Solicitud rechazada', 'El administrador no ha aprobado esta cuenta.']
    : ['Acceso suspendido', 'El administrador ha suspendido tu acceso.'];
  const share = `https://wa.me/?text=${encodeURIComponent(`Hola, necesito acceso a DUEL OPTIMIZER. Mi correo es ${u.email}`)}`;
  return <div className="auth"><div className="box"><Logo /><h2>{title}</h2><p>{text}</p>
    {me.contact && <p className="notice">{me.contact}</p>}
    <a className="wide" href={share} target="_blank" rel="noreferrer">Avisar por WhatsApp</a>
    <button className="gold big" onClick={reload}>Comprobar de nuevo</button>
    <button className="wide" onClick={logout}>Cerrar sesión</button></div></div>;
}

export function Gate({ children }: { children: (me: Me, reload: () => void) => React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(), [offline, setOffline] = useState(false);
  const path = useRoute(), base = useRef(path in PAGES ? '' : path);
  if (!(path in PAGES)) base.current = path; // al abrir una página legal no se pierde lo que había debajo
  const load = async () => {
    const r = await req('api/me');
    if (r.status === 200) {
      store.set(r.j); await setUser(r.j.user.id); setOffline(false);
      // Los datos de la nube se traen antes de abrir la app.
      if (r.j.user.state === 'active') { startSync(); await soon(syncNow()); }
      return setMe(r.j);
    }
    if (r.status === 401) { store.set(null); return setMe(null); }
    // Sin conexión: solo se entra si el último acceso guardado sigue en vigor.
    const c = store.get();
    if (c && c.user.state === 'active' && (!c.user.expires || c.user.expires > Date.now())) { await setUser(c.user.id); startSync(); return setMe(c); }
    setOffline(true);
  };
  useEffect(() => { load(); const f = () => document.visibilityState === 'visible' && load(); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  // Las páginas legales se abren encima, con sesión o sin ella.
  const back = () => { history.replaceState(null, '', base.current ? '#/' + base.current : location.pathname); dispatchEvent(new HashChangeEvent('hashchange')); };
  const page = path in PAGES ? <Page id={path as PageId} close={back} /> : null;
  let view: React.ReactNode;
  if (offline && !me) view = <div className="auth"><div className="box"><Logo /><p>No hay conexión con el servidor.</p><button className="gold big" onClick={load}>Reintentar</button></div></div>;
  else if (me === undefined) view = <div className="auth"><div className="box"><Logo /></div></div>;
  else if (!me) view = base.current === 'entrar' || base.current === 'registro' ? <Login key={base.current} start={base.current === 'registro'} onDone={load} /> : base.current === 'tiendas' ? <div className="auth sellwrap"><div className="box"><a className="back" href="#/">← Volver a la portada</a><Logo /><SellPage login cta={() => { try { sessionStorage.setItem('do_tienda', '1'); } catch { /* sin almacenamiento */ } location.hash = '#/registro'; }} /></div></div> : <Landing />;
  else if (me.user.state !== 'active') view = <Blocked me={me} reload={load} />;
  else view = <React.Fragment key={me.user.id}>{children(me, load)}</React.Fragment>;
  return <>{view}{page}</>;
}
