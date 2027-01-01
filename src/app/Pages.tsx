import React, { useEffect, useState } from 'react';
import { req } from './session';

export const PAGES = { privacidad: 'Política de privacidad', condiciones: 'Condiciones de uso', cookies: 'Cookies', legal: 'Información legal', contacto: 'Contacto', colabora: 'Colabora con DUEL OPTIMIZER' } as const;
export type PageId = keyof typeof PAGES;
const LAST = '1 de enero de 2027';

export function Footer({ full }: { full?: boolean }) {
  return <footer className="foot">
    {full && <><img src="brand-logo-s.png" alt="DUEL OPTIMIZER" width="230" height="75" />
      <p>Plataforma en español para duelistas de Yu-Gi-Oh! TCG: mazos, análisis, práctica y comunidad.</p></>}
    <div className="links">{(Object.keys(PAGES) as PageId[]).map((p) => <a key={p} href={'#/' + p}>{p === 'colabora' ? 'Colabora' : PAGES[p]}</a>)}</div>
    {full && <a href="brand-fondo.jpg" download="duel-optimizer-fondo.jpg">Descargar fondo para el móvil</a>}
    <p className="mute">Proyecto independiente, sin relación con Konami. Yu-Gi-Oh! es una marca de sus respectivos titulares.</p>
  </footer>;
}

type Info = { titular: string; contacto: string };
const Contact = ({ c }: { c: string }) => !c ? <em>todavía no hay un contacto publicado</em>
  : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) ? <a className="inline" href={'mailto:' + c}>{c}</a>
  : /^https?:\/\/\S+$/.test(c) ? <a className="inline" href={c} target="_blank" rel="noopener noreferrer">{c}</a> : <b>{c}</b>;

/* Textos redactados según lo que la aplicación hace de verdad. Son un borrador: conviene una revisión legal. */
const BODY: Record<PageId, (i: Info) => React.ReactNode> = {
  privacidad: ({ titular, contacto }) => <>
    <h3>Quién es el responsable</h3><p>{titular || 'El titular de DUEL OPTIMIZER'}. Contacto: <Contact c={contacto} />.</p>
    <h3>Qué datos se guardan</h3><ul>
      <li>Tu correo (o nombre de usuario antiguo) y una huella cifrada de la contraseña. La contraseña en sí no se envía ni se guarda.</li>
      <li>Lo que guardas en la app: mazos, colección, lista de compra, combos, resultados anotados, duelos de DUEL ARENA y tu saludo.</li>
      <li>En la comunidad: tu perfil, mensajes, archivos que subas y tu participación en servidores.</li>
      <li>Si pides una modalidad verificada (juez, tienda, creador u organizador): lo que escribas para comprobarla y el resultado de la revisión.</li>
      <li>Si pides una cuenta de tienda: nombre comercial, titular, NIF o CIF, correo, teléfono y dirección. Solo los ve el propietario de la plataforma, para comprobar la tienda. En el escaparate se publica lo que la tienda decida mostrar. De las visitas solo se guarda el número, no quién ha mirado.</li>
      <li>En el Mercado: tu carrito (privado), tu colección (privada; no se muestra a nadie, tampoco en el panel de administración), tus anuncios (los ven las cuentas registradas) y tus operaciones, que ven la otra parte y la administración para resolver problemas. La administración no lee tus conversaciones privadas.</li>
      <li>Avisos de tu cuenta y un registro de acciones de administración (altas, cambios de estado y publicaciones).</li>
      <li>La dirección IP, para limitar intentos de acceso y altas automáticas. Esos contadores se borran pasados uno o dos días.</li>
    </ul>
    <h3>Para qué y con qué base</h3><p>Para darte el servicio que pides al crear la cuenta, guardar tu trabajo y proteger la plataforma frente a abusos. No hay publicidad, no se venden datos y no se usan herramientas de analítica.</p>
    <h3>Quién puede verlos</h3><p>El administrador de DUEL OPTIMIZER puede acceder a los datos guardados en tu cuenta, <b>incluidos tus mazos privados</b>, para dar soporte, moderar y mantener la plataforma. Otros usuarios solo ven lo que compartes en la comunidad.</p>
    <h3>Proveedores</h3><ul>
      <li><b>Cloudflare</b>: aloja la aplicación y las bases de datos, conserva durante unos días registros técnicos de las peticiones y hace la comprobación contra robots (Turnstile) al registrarte.</li>
      <li><b>Google Fonts</b>: tu navegador descarga las tipografías de Google, que recibe tu dirección IP.</li>
      <li><b>Anthropic</b>: solo si el propietario activa su asistente de administración y consulta datos de usuarios con él.</li>
    </ul><p>Estos proveedores pueden tratar datos fuera del Espacio Económico Europeo con sus garantías contractuales.</p>
    <h3>Cuánto tiempo</h3><p>Mientras tengas la cuenta. Puedes borrarla tú en Más &gt; Cuenta: se eliminan tus datos y tus conversaciones privadas, y se vacían tus mensajes en comunidades. Se conservan las denuncias ya presentadas, con el texto denunciado, para poder resolverlas.</p>
    <h3>Tus derechos</h3><p>Puedes pedir acceso, rectificación, supresión, limitación, oposición y portabilidad. Si no quedas conforme, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p>
    <h3>Edad</h3><p>Para registrarte debes tener al menos 14 años, o contar con el permiso de tu padre, madre o tutor.</p></>,
  condiciones: ({ contacto }) => <>
    <h3>El servicio</h3><p>DUEL OPTIMIZER ofrece herramientas para jugadores de Yu-Gi-Oh! TCG. El uso básico es gratuito. No se garantiza que esté disponible sin interrupciones.</p>
    <h3>Tu cuenta</h3><p>Una cuenta por persona. Cuida tu contraseña y tu código de recuperación. Debes tener al menos 14 años o permiso de tu padre, madre o tutor.</p>
    <h3>Mercado</h3><p>La app pone en contacto a personas que compran y venden cartas. No es parte de la venta, no cobra, no guarda dinero, no envía y no garantiza las cartas. Una operación «acordada» reserva unidades, pero no significa que esté pagada o entregada. Publica solo cartas auténticas que tengas. Los menores de 18 años necesitan permiso de su padre, madre o tutor. Quien venda como negocio debe cumplir sus obligaciones legales. La administración puede retirar anuncios y suspender vendedores indicando el motivo.</p>
    <h3>Tiendas</h3><p>La cuenta de tienda se concede tras una revisión manual. «Tienda verificada» significa que se han comprobado sus datos, no que DUEL OPTIMIZER responda de sus ventas. Durante el lanzamiento no hay cuota y la comisión es del 0 %; cualquier cambio se comunicará antes de aplicarse.</p>
    <h3>Normas de convivencia</h3><ul><li>Nada de insultos, acoso, discriminación ni contenido sexual o ilegal.</li><li>No publiques datos personales de otras personas.</li><li>No suplantes a jueces, tiendas ni a otros duelistas.</li><li>No intentes acceder a cuentas o datos ajenos ni automatizar peticiones.</li></ul>
    <p>El incumplimiento puede suponer la retirada de contenido, la suspensión o el bloqueo de la cuenta.</p>
    <h3>Tus contenidos</h3><p>Siguen siendo tuyos. Al compartirlos en la comunidad permites que se muestren a quienes tengan acceso.</p>
    <h3>Recomendaciones y reglas</h3><p>Los análisis, probabilidades y recomendaciones son orientativos. No sustituyen a las reglas oficiales ni a la decisión del juez de un torneo. Comprueba la legalidad de tu mazo antes de competir.</p>
    <h3>Contacto y baja</h3><p>Puedes dejar de usar el servicio cuando quieras y borrar tu cuenta en Más &gt; Cuenta. Para cualquier duda: <Contact c={contacto} />.</p></>,
  cookies: () => <>
    <p>DUEL OPTIMIZER solo usa lo necesario para funcionar. No hay cookies de publicidad ni de analítica, por eso no aparece un aviso para aceptarlas.</p>
    <h3>Cookie de sesión</h3><p><b>do_s</b>: mantiene tu sesión iniciada hasta 90 días. Se borra al cerrar sesión.</p>
    <h3>Almacenamiento en tu dispositivo</h3><p>La app guarda en tu navegador el catálogo de cartas, tus mazos y algunos ajustes para funcionar sin conexión.</p>
    <h3>Comprobación contra robots</h3><p>Al registrarte, Cloudflare Turnstile puede usar datos técnicos de tu navegador únicamente para distinguirte de un programa automático.</p></>,
  legal: ({ titular, contacto }) => <>
    <p><b>Titular:</b> {titular || <em>pendiente de publicar</em>}<br /><b>Contacto:</b> <Contact c={contacto} /></p>
    <p>DUEL OPTIMIZER es un proyecto independiente. No está afiliado, patrocinado ni aprobado por Konami. Yu-Gi-Oh! y los nombres e imágenes de sus cartas pertenecen a sus respectivos titulares.</p>
    <p>El catálogo de cartas procede de fuentes públicas de la comunidad (YGOPRODeck y YGJSON) y puede contener errores. La referencia válida es siempre la oficial.</p>
    <p>El nombre, el logotipo y el diseño propios de DUEL OPTIMIZER no pueden usarse sin permiso de su titular.</p></>,
  contacto: ({ contacto }) => <><p>Para dudas, errores, privacidad o propuestas de tiendas y jueces:</p><p><Contact c={contacto} /></p></>,
  colabora: ({ contacto }) => <>
    <p>DUEL OPTIMIZER está creciendo. Ahora mismo se puede colaborar así:</p>
    <ul><li><b>Probando la app</b> y avisando de errores o cartas mal mostradas.</li><li><b>Proponiendo funciones</b> que echas de menos.</li><li><b>Si eres juez o tienda</b>, contándonos qué necesitarías para los futuros perfiles verificados.</li><li><b>Compartiendo la plataforma</b> con tu grupo de juego.</li></ul>
    <p>Escríbenos a: <Contact c={contacto} /></p><p className="mute">No se aceptan pagos ni donaciones en este momento.</p></>,
};

export function Page({ id, close }: { id: PageId; close: () => void }) {
  const [info, setInfo] = useState<Info>({ titular: '', contacto: '' });
  useEffect(() => { req('api/config').then((r) => r.status === 200 && setInfo(r.j)); }, []);
  return <div className="page" role="dialog" aria-label={PAGES[id]}><div>
    <button className="back" onClick={close}>← Volver</button>
    <h2>{PAGES[id]}</h2>{BODY[id](info)}
    {['privacidad', 'condiciones', 'cookies', 'legal'].includes(id) && <p className="mute">Última actualización: {LAST}.</p>}
  </div></div>;
}
