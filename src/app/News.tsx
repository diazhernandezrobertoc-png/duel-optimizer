import React, { useEffect, useState } from 'react';
import { req, day, type News } from './session';

export function NewsCard({ n }: { n: News }) {
  return <article className={'news' + (n.pinned ? ' pinned' : '')}>
    {!!n.image && <img src={`media/${n.image}.jpg`} alt="" loading="lazy" />}
    <div><p className="meta">{!!n.pinned && <b>Destacado</b>}<span className="tag">{n.category}</span><small>{day(n.ts)}</small></p>
      <h3>{n.title}</h3>{n.body && <p className="text">{n.body}</p>}
      {n.link && <a href={n.link} target="_blank" rel="noopener noreferrer">Más información</a>}</div>
  </article>;
}

type Item = News & { draft: number; publish_at: number | null; retire_at: number | null };
const EMPTY = { id: 0, title: '', text: '', category: 'Comunicados', link: '', pinned: false, publish: '', retire: '', upload: '', image: 0, removeImage: false };
/** datetime-local usa la hora del dispositivo. */
const local = (ms: number | null) => (ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const status = (n: Item, now = Date.now()) => n.draft ? 'Borrador' : n.retire_at && n.retire_at <= now ? 'Retirada' : n.publish_at && n.publish_at > now ? 'Programada' : 'Publicada';

/** Reduce la foto en el propio dispositivo antes de subirla. */
async function shrink(file: File) {
  const img = new Image(), url = URL.createObjectURL(file);
  await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
  const draw = (max: number, q: number) => {
    const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  };
  let out = draw(1200, 0.85);
  if (out.length > 750000) out = draw(900, 0.75);
  URL.revokeObjectURL(url);
  return out;
}

export function NewsAdmin({ reload }: { reload: () => void }) {
  const [list, setList] = useState<Item[]>([]), [cats, setCats] = useState<string[]>([]), [f, setF] = useState(EMPTY), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [round, setRound] = useState(0);
  const load = async () => { const r = await req('api/admin/news'); if (r.status === 200) { setList(r.j.news); setCats(r.j.categories); } else setMsg(r.j.error); };
  useEffect(() => { load(); }, []);
  const set = (x: Partial<typeof EMPTY>) => setF((old) => ({ ...old, ...x }));
  const clear = () => { setF(EMPTY); setRound((n) => n + 1); };
  const send = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    const r = await req('api/admin/news', 'POST', body);
    setBusy(false); setMsg(r.status === 200 ? done : r.j.error);
    if (r.status === 200) { clear(); load(); reload(); }
  };
  const save = (draft: boolean) => {
    const publish = f.publish ? new Date(f.publish).getTime() : null;
    send({ id: f.id || undefined, title: f.title, text: f.text, category: f.category, link: f.link, pinned: f.pinned, draft, publish_at: publish, retire_at: f.retire ? new Date(f.retire).getTime() : null, upload: f.upload || undefined, removeImage: f.removeImage },
      draft ? 'Guardado como borrador.' : publish && publish > Date.now() ? 'Programada.' : 'Publicada: ya la ve cualquiera.');
  };
  const edit = (n: Item) => { setF({ id: n.id, title: n.title, text: n.body ?? '', category: n.category, link: n.link ?? '', pinned: !!n.pinned, publish: local(n.publish_at), retire: local(n.retire_at), upload: '', image: n.image ?? 0, removeImage: false }); setMsg(''); setRound((x) => x + 1); window.scrollTo(0, 0); };
  return <>
    <div className="panel"><h3>{f.id ? 'Editar publicación' : 'Nueva publicación'}</h3>
      <input aria-label="Título" placeholder="Título" maxLength={120} value={f.title} onChange={(e) => set({ title: e.target.value })} />
      <textarea aria-label="Texto" placeholder="Descripción" maxLength={4000} value={f.text} onChange={(e) => set({ text: e.target.value })} />
      <label>Categoría<select value={f.category} onChange={(e) => set({ category: e.target.value })}>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
      <input aria-label="Enlace" type="url" placeholder="Enlace para ampliar (opcional, https://…)" value={f.link} onChange={(e) => set({ link: e.target.value })} />
      <label>Imagen (opcional)<input key={round} type="file" accept="image/*" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; try { set({ upload: await shrink(file), removeImage: false }); } catch { setMsg('No se ha podido leer esa imagen.'); } }} /></label>
      {(f.upload || (f.image && !f.removeImage)) ? <><img className="preview" alt="Vista previa" src={f.upload || `media/${f.image}.jpg`} /><button onClick={() => { set({ upload: '', removeImage: true }); setRound((x) => x + 1); }}>Quitar imagen</button></> : null}
      <label>Publicar a partir de (vacío: ahora)<input type="datetime-local" value={f.publish} onChange={(e) => set({ publish: e.target.value })} /></label>
      <label>Retirar el (vacío: no se retira)<input type="datetime-local" value={f.retire} onChange={(e) => set({ retire: e.target.value })} /></label>
      <label><input type="checkbox" checked={f.pinned} onChange={(e) => set({ pinned: e.target.checked })} /> Fijar arriba como anuncio importante</label>
      <div className="row wrap"><button className="gold" disabled={busy || !f.title.trim()} onClick={() => save(false)}>Publicar</button><button disabled={busy || !f.title.trim()} onClick={() => save(true)}>Guardar borrador</button>{!!f.id && <button onClick={clear}>Cancelar</button>}</div>
      {msg && <p className="notice">{msg}</p>}</div>
    {list.map((n) => <div className="panel" key={n.id}><p className="meta"><span className={'tag s-' + (status(n) === 'Publicada' ? 'active' : 'other')}>{status(n)}</span><span className="tag">{n.category}</span>{!!n.pinned && <span className="tag">Fijada</span>}</p>
      <b>{n.title}</b>
      <div className="row wrap"><button onClick={() => edit(n)}>Editar</button><button className="danger" onClick={() => confirm(`¿Eliminar «${n.title}»? No se puede deshacer.`) && send({ remove: n.id }, 'Eliminada.')}>Eliminar</button></div></div>)}
    {!list.length && <p className="mute">Aún no hay publicaciones.</p>}
  </>;
}
