import React from 'react';

const ICONS: Record<string, string> = {
  home: 'M3 11l9-8 9 8M6 10v10h12V10', mail: 'M3 6h18v12H3zM3 7l9 7 9-7', plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  pin: 'M9 3h6l-1 6 3 4H7l3-4zM12 13v8', bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-6 12-6 12 0M16 11a3 3 0 1 0 0-6M17 14c3 0 4 2 4 6',
  menu: 'M4 6h16M4 12h16M4 18h16', send: 'M4 12l16-8-6 16-3-6z', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', x: 'M6 6l12 12M18 6L6 18', megaphone: 'M4 10v4h3l8 5V5l-8 5zM18 9a4 4 0 0 1 0 6',
};
export const Icon = ({ n, s = 20 }: { n: string; s?: number }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[n]} /></svg>;

export const Avatar = ({ name, file, size = 40, online }: { name: string; file?: number | null; size?: number; online?: boolean }) =>
  <span className="cav" style={{ width: size, height: size, fontSize: size * 0.4, background: `hsl(${[...(name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) * 47 % 360} 35% 32%)` }}>
    {file ? <img src={`api/c/files/${file}`} alt="" /> : (name || '?').slice(0, 2).toUpperCase()}{online !== undefined && <i className={online ? 'on' : ''} title={online ? 'Conectado' : 'Desconectado'} />}
  </span>;

export const Modal = ({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) =>
  <div className="cmodal" onClick={close}><div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
    <header><h3>{title}</h3><button className="icon" aria-label="Cerrar" onClick={close}><Icon n="x" /></button></header>{children}</div></div>;
