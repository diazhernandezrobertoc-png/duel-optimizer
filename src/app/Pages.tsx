import React, { useEffect, useState } from 'react';
import { req } from './session';

export const PAGES = { 'legal-privacidad': 'Legal y privacidad', legal: 'Aviso legal', privacidad: 'Política de privacidad', derechos: 'Tus derechos sobre tus datos', cookies: 'Cookies y almacenamiento', condiciones: 'Condiciones de uso', comunidad: 'Normas de la comunidad', mercado: 'Condiciones del Mercado', contenidos: 'Contenidos y propiedad intelectual', moderacion: 'Moderación y reclamaciones', publicidad: 'Publicidad y enlaces comerciales', contacto: 'Contacto', colabora: 'Colabora con DUEL OPTIMIZER' } as const;
export type PageId = keyof typeof PAGES;
const LAST = '1 de enero de 2027', FOOT: PageId[] = ['legal-privacidad', 'privacidad', 'cookies', 'condiciones', 'contacto', 'colabora'];

export function Footer({ full }: { full?: boolean }) {
  return <footer className="foot">
    {full && <><img src="brand-logo-s.png" alt="DUEL OPTIMIZER" width="230" height="75" />
      <p>Plataforma en español para duelistas de Yu-Gi-Oh! TCG: mazos, análisis, práctica y comunidad.</p></>}
    <div className="links">{FOOT.map((p) => <a key={p} href={'#/' + p}>{p === 'colabora' ? 'Colabora' : PAGES[p]}</a>)}</div>
    {full && <a href="brand-fondo.jpg" download="duel-optimizer-fondo.jpg">Descargar fondo para el móvil</a>}
    <p className="mute">Proyecto independiente, sin relación con Konami. Yu-Gi-Oh! es una marca de sus respectivos titulares.</p>
  </footer>;
}

type Info = { titular: string; contacto: string };
const Contact = ({ c }: { c: string }) => !c ? <em>todavía no hay un contacto publicado</em>
  : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) ? <a className="inline" href={'mailto:' + c}>{c}</a>
  : /^https?:\/\/\S+$/.test(c) ? <a className="inline" href={c} target="_blank" rel="noopener noreferrer">{c}</a> : <b>{c}</b>;
const L = ({ to }: { to: PageId }) => <a className="inline" href={'#/' + to}>{PAGES[to]}</a>;
const INDEX: [PageId, string][] = [['legal', 'Quién está detrás y qué es este proyecto.'], ['privacidad', 'Qué datos guardamos, para qué, cuánto tiempo y con quién.'], ['derechos', 'Descargar, corregir o borrar tus datos.'], ['cookies', 'Qué se guarda en tu dispositivo.'], ['condiciones', 'Lo que aceptas al usar la app.'], ['comunidad', 'Cómo nos tratamos.'], ['mercado', 'Comprar y vender entre usuarios y con tiendas.'], ['contenidos', 'Lo que publicas y de quién es.'], ['moderacion', 'Denuncias, sanciones y cómo reclamar.'], ['publicidad', 'Qué es comercial y qué no.'], ['contacto', 'Dudas legales o de datos.']];

/* Textos redactados según lo que la aplicación hace de verdad. Son un borrador: necesitan revisión de un profesional. */
const BODY: Record<PageId, (i: Info) => React.ReactNode> = {
  'legal-privacidad': () => <>{INDEX.map(([p, d]) => <a key={p} className="legalrow" href={'#/' + p}><b>{PAGES[p]}</b><small>{d}</small></a>)}</>,
  legal: ({ titular, contacto }) => <>
    <p><b>Titular:</b> {titular || <em>pendiente de publicar</em>}<br /><b>Contacto:</b> <Contact c={contacto} /></p>
    <p>DUEL OPTIMIZER ofrece herramientas y una comunidad para jugadores de Yu-Gi-Oh! TCG. Es un proyecto independiente: no está afiliado, patrocinado ni aprobado por Konami. Yu-Gi-Oh! y los nombres e imágenes de sus cartas pertenecen a sus respectivos titulares.</p>
    <p>Las cartas proceden de yaml-yugi y YGJSON (licencia CC BY 4.0), y las imágenes, de YGOPRODeck. La lista de prohibidas y limitadas se toma de la web oficial de Konami Europa. Puede haber errores: la referencia válida es siempre la oficial.</p>
    <p>El nombre, el logotipo y el diseño propios de DUEL OPTIMIZER no pueden usarse sin permiso de su titular.</p></>,
  privacidad: ({ titular, contacto }) => <>
    <h3>Responsable</h3><p>{titular || 'El titular de DUEL OPTIMIZER'}. Contacto: <Contact c={contacto} />.</p>
    <h3>Qué guardamos, para qué y cuánto tiempo</h3><div className="scrollx"><table className="ranking"><thead><tr><th>Datos</th><th>Para qué</th><th>Cuánto tiempo</th></tr></thead><tbody>{[
      ['Correo y una huella de la contraseña. La contraseña no se envía ni se guarda.', 'Tu cuenta', 'Hasta que la borres'],
      ['Mazos, lista de compra, combos, resultados, duelos y ajustes', 'Guardarlos en la nube', 'Hasta que los borres'],
      ['Perfil de duelista, mensajes, archivos, publicaciones y comentarios', 'La comunidad', 'Hasta que los borres'],
      ['Colección, inventario, carrito, anuncios y operaciones', 'El Mercado', 'Hasta que borres la cuenta. La otra parte conserva la operación sin tu nombre'],
      ['Consultas a jueces y sus respuestas', 'Resolver tus dudas', 'Hasta que borres la cuenta. Las retiradas, 90 días'],
      ['Inscripciones, listas de mazo y resultados de torneos', 'Organizar el torneo', 'Las clasificaciones se conservan; al borrar la cuenta quedan sin tu nombre'],
      ['Datos de tienda: titular, NIF o CIF, correo, teléfono y dirección', 'Comprobar que la tienda existe', 'Mientras exista la cuenta de tienda'],
      ['Tu solicitud para entrar en una comunidad. La ven quienes la gestionan', 'Que puedan aceptarte', 'Hasta que entres o borres la cuenta'],
      ['Lo que escribes para pedir una modalidad verificada', 'Revisarla', 'Hasta que borres la cuenta'],
      ['Resultados de los retos, experiencia y logros. Los ven las cuentas registradas, salvo que lo ocultes', 'Nivel y clasificación', 'Hasta que borres la cuenta'],
      ['Avisos de tu cuenta', 'Informarte', '180 días'],
      ['Registro de acciones de administración', 'Seguridad y control', '2 años'],
      ['Dirección IP en contadores de intentos', 'Frenar abusos', '2 días'],
      ['Fallos técnicos, sin tu cuenta ni lo que escribías', 'Arreglar la app', '60 días'],
      ['Copias de seguridad de todo lo anterior', 'Recuperar el servicio', '14 días']].map((r) => <tr key={r[0]}>{r.map((x) => <td key={x}>{x}</td>)}</tr>)}</tbody></table></div>
    <h3>Con qué base</h3><p>Prestarte el servicio que pides al crear la cuenta, y nuestro interés legítimo en mantenerlo seguro. No hay publicidad personalizada, no vendemos datos y no usamos analítica.</p>
    <h3>Quién puede verlos</h3><ul><li><b>Otros usuarios:</b> solo lo que publicas o compartes, tus anuncios y tu nombre en los torneos en que te inscribes.</li><li><b>Jueces:</b> reciben tu consulta sin tu nombre, correo, foto ni perfil. La plataforma sí guarda quién la envió, por seguridad.</li><li><b>Organizadores de torneos:</b> tu nombre de duelista y, si la envías, tu lista de mazo.</li><li><b>El propietario de DUEL OPTIMIZER:</b> por su función técnica puede acceder a lo guardado en tu cuenta, <b>incluidos tus mazos privados</b>, para dar soporte, moderar y mantener la plataforma. Los mensajes privados no aparecen en el panel de administración.</li></ul>
    <h3>Proveedores</h3><ul><li><b>Cloudflare:</b> aloja la aplicación, las bases de datos y las copias, guarda registros técnicos unos días y hace la comprobación contra robots (Turnstile) al registrarte.</li><li><b>GitHub:</b> aloja el código y los datos públicos de las cartas. No recibe datos tuyos.</li><li><b>Anthropic:</b> solo si el propietario activa su asistente de administración y consulta cuentas con él.</li></ul><p>Cloudflare y Anthropic son empresas de Estados Unidos y pueden tratar datos fuera del Espacio Económico Europeo con las garantías que recogen sus contratos.</p>
    <h3>Seguridad</h3><p>Conexión cifrada, contraseñas transformadas antes de salir de tu dispositivo, permisos comprobados en el servidor, límites de intentos y copias diarias. Si hubiera una brecha con riesgo para ti, te avisaríamos y lo comunicaríamos a la autoridad cuando corresponda.</p>
    <h3>Edad</h3><p>Para registrarte debes tener al menos 14 años o contar con el permiso de tu padre, madre o tutor.</p><p>Ejerce tus derechos en <L to="derechos" />.</p></>,
  derechos: ({ contacto }) => <>
    <ul><li><b>Acceso y portabilidad:</b> en Más &gt; Cuenta &gt; «Descargar mis datos» obtienes un archivo con todo lo tuyo.</li><li><b>Rectificación:</b> cambia tu perfil y tus contenidos desde la app. Para cambiar el correo, escríbenos.</li><li><b>Supresión:</b> en Más &gt; Cuenta &gt; «Borrar mi cuenta». Es inmediato.</li><li><b>Oposición y limitación:</b> escríbenos y dinos qué tratamiento quieres parar.</li><li><b>Consentimiento:</b> hoy no pedimos ninguno, porque no usamos tus datos para nada más que el servicio. Si algún día lo pedimos, podrás retirarlo igual de fácil.</li></ul>
    <h3>Qué pasa al borrar la cuenta</h3><p>Se eliminan tu perfil, mazos, colección, anuncios, consultas, publicaciones, comentarios y conversaciones privadas, también para la otra persona. Tus mensajes en servidores quedan vacíos. Se conservan sin tu nombre las operaciones terminadas y las clasificaciones de torneos, porque también son de otras personas, y las denuncias ya presentadas, para poder resolverlas. Las copias de seguridad desaparecen a los 14 días.</p>
    <h3>Cómo pedirlo por escrito</h3><p>Escribe a <Contact c={contacto} /> desde el correo de tu cuenta y di qué derecho quieres ejercer. El plazo legal de respuesta es de un mes. Si no quedas conforme, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p></>,
  cookies: () => <>
    <p>Solo usamos lo necesario para que la app funcione. <b>No hay cookies de analítica ni de publicidad</b>, así que no hay nada que aceptar o rechazar y por eso no aparece un aviso.</p>
    <div className="scrollx"><table className="ranking"><thead><tr><th>Categoría</th><th>Qué es</th><th>Estado</th></tr></thead><tbody><tr><td>Necesaria</td><td><b>do_s</b>, tu sesión. Dura 90 días (7 en cuentas de administración) y se borra al salir</td><td>Siempre activa</td></tr><tr><td>Necesaria</td><td>Almacenamiento del navegador: catálogo, mazos, borradores y ajustes, para funcionar sin conexión</td><td>Siempre activo</td></tr><tr><td>Necesaria</td><td>Cloudflare Turnstile, solo al registrarte, para distinguirte de un robot</td><td>Solo en el registro</td></tr><tr><td>Analítica</td><td>Ninguna</td><td>No se usa</td></tr><tr><td>Publicidad</td><td>Ninguna</td><td>No se usa</td></tr></tbody></table></div>
    <p>Si en el futuro añadimos alguna no necesaria, estará apagada hasta que la aceptes, y podrás rechazarla o cambiar de idea desde esta misma página.</p><p>Las tipografías se sirven desde la propia app: tu navegador no contacta con Google.</p></>,
  condiciones: ({ contacto }) => <>
    <h3>El servicio</h3><p>DUEL OPTIMIZER ofrece herramientas para jugadores de Yu-Gi-Oh! TCG. El uso es gratuito. No se garantiza que esté disponible sin interrupciones.</p>
    <h3>Tu cuenta</h3><p>Una cuenta por persona. Cuida tu contraseña y tu código de recuperación. Debes tener al menos 14 años o permiso de tu padre, madre o tutor.</p>
    <h3>Recomendaciones y reglas</h3><p>Los análisis, probabilidades y recomendaciones son orientativos. Las respuestas de los jueces son su interpretación, no resoluciones de Konami. En un torneo decide su juez principal. Comprueba la legalidad de tu mazo antes de competir.</p>
    <h3>Torneos</h3><p>Cada torneo es responsabilidad de quien lo organiza, también el precio y los premios. La app no cobra inscripciones.</p>
    <h3>Cuentas verificadas</h3><p>«Juez», «Tienda», «Creador» u «Organizador» verificado significa que la administración ha revisado los datos aportados. No es un aval de Konami. «Juez oficial» solo se muestra si se ha comprobado su certificación.</p>
    <h3>Uso correcto</h3><p>No intentes acceder a cuentas o datos ajenos, automatizar peticiones ni saltarte los límites. Se aplican también las <L to="comunidad" /> y, si compras o vendes, las <L to="mercado" />.</p>
    <h3>Cambios y baja</h3><p>Si cambian las condiciones de forma importante, te avisaremos antes dentro de la app. Puedes irte cuando quieras y borrar tu cuenta en Más &gt; Cuenta. Dudas: <Contact c={contacto} />.</p></>,
  comunidad: () => <><ul><li>Respeta a los demás. Nada de insultos, acoso, amenazas ni discriminación.</li><li>Nada de contenido sexual, violento o ilegal.</li><li>No publiques datos personales de otras personas.</li><li>No suplantes a jueces, tiendas ni a otros duelistas.</li><li>Nada de spam ni publicidad encubierta. Si promocionas algo, dilo.</li><li>No presentes tu opinión como una resolución de juez.</li><li>En las consultas a jueces, no escribas datos que te identifiquen.</li></ul><p>Qué ocurre si no se cumplen: <L to="moderacion" />.</p></>,
  mercado: () => <>
    <h3>Nuestro papel</h3><p>Ponemos en contacto a quien compra y a quien vende. No somos parte de la venta, no cobramos, no guardamos dinero, no enviamos y no garantizamos las cartas. El pago y la entrega se acuerdan entre las dos partes.</p>
    <h3>Cómo funciona</h3><p>Un pedido es una solicitud: no obliga hasta que el vendedor acepta. «Acordada» significa que las unidades están reservadas, no que esté pagada o entregada. «Completada», que las dos partes lo han confirmado.</p>
    <h3>Si compras a un particular</h3><p>Es una venta entre particulares y <b>no se aplica la normativa de consumo</b>: no hay, por ejemplo, 14 días para desistir.</p>
    <h3>Si compras a una tienda</h3><p>Los anuncios con «Tienda» son de profesionales. Al comprar a distancia tienes los derechos que reconoce la ley a los consumidores, como desistir en 14 días salvo excepciones y la garantía legal. Responde la tienda, que debe informarte de sus datos, precios, gastos y devoluciones en su escaparate.</p>
    <h3>Si vendes</h3><p>Publica solo cartas auténticas que tengas, con su versión y estado reales. Los menores de 18 años necesitan permiso de su padre, madre o tutor. Si vendes de forma habitual, pide la cuenta de tienda y cumple tus obligaciones legales y fiscales.</p>
    <h3>Orden de los anuncios</h3><p>Se ordenan por fecha, precio o nombre, según elijas. Los destacados los marca la administración y hoy nadie paga por aparecer.</p><p>Si algo va mal, usa «Denunciar» en el anuncio. Más en <L to="moderacion" />.</p></>,
  contenidos: () => <><p>Lo que publicas sigue siendo tuyo. Al compartirlo permites que se muestre en DUEL OPTIMIZER a quienes tengan acceso, mientras lo mantengas publicado.</p><p>Publica solo lo que sea tuyo o puedas usar. Si alguien copia tu mazo desde una publicación, obtiene una copia independiente.</p><p>Si crees que algo infringe tus derechos, usa «Denunciar» o escríbenos indicando qué es, dónde está y por qué. Lo revisamos y respondemos con el motivo de la decisión.</p><p>Las imágenes y los nombres de las cartas pertenecen a sus titulares y se muestran para identificar cada carta.</p></>,
  moderacion: ({ contacto }) => <>
    <h3>Denunciar</h3><p>Hay un botón «Denunciar» en anuncios, publicaciones, comentarios y mensajes de servidores. Lo revisa una persona; no hay decisiones automáticas.</p>
    <h3>Medidas</h3><p>Según la gravedad: retirar el contenido, silenciar o expulsar de un servidor, suspender la venta, retirar una modalidad verificada, suspender la cuenta o bloquearla. Cuando retiramos algo tuyo te enviamos un aviso con el motivo.</p>
    <h3>Reclamar</h3><p>Si crees que nos equivocamos, escribe a <Contact c={contacto} /> e indica qué pasó. Lo volverá a mirar una persona y te responderá. También puedes acudir a los tribunales o a la autoridad competente.</p>
    <h3>Servidores</h3><p>Los moderadores de cada servidor aplican además sus propias normas. Sus decisiones quedan registradas.</p></>,
  publicidad: () => <><p>Hoy no hay anuncios pagados, patrocinios ni enlaces de afiliado en DUEL OPTIMIZER.</p><p>Los enlaces a Cardmarket y a Konami son informativos y no cobramos por ellos. La insignia «Tienda Fundadora» no se compra.</p><p>Si algún día hay contenido patrocinado, llevará la palabra «Patrocinado» y dirá quién lo paga. Si publicas algo a cambio de dinero o productos, tienes que indicarlo.</p></>,
  contacto: ({ contacto }) => <><p>Para dudas, errores, privacidad, reclamaciones o propuestas de tiendas y jueces:</p><p><Contact c={contacto} /></p><p className="mute">Es también el punto de contacto para autoridades y para avisos de contenido ilegal. Puedes escribir en español o en inglés.</p></>,
  colabora: ({ contacto }) => <>
    <p>DUEL OPTIMIZER está creciendo. Ahora mismo se puede colaborar así:</p>
    <ul><li><b>Probando la app</b> y avisando de errores o cartas mal mostradas.</li><li><b>Proponiendo funciones</b> que echas de menos.</li><li><b>Si eres juez u organizador</b>, pidiendo la verificación en tu perfil.</li><li><b>Si tienes una tienda</b>, en <a className="inline" href="#/tiendas">Vende con DUEL OPTIMIZER</a>.</li><li><b>Compartiendo la plataforma</b> con tu grupo de juego.</li></ul>
    <p>Escríbenos a: <Contact c={contacto} /></p><p className="mute">No se aceptan pagos ni donaciones en este momento.</p></>,
};

export function Page({ id, close }: { id: PageId; close: () => void }) {
  const [info, setInfo] = useState<Info>({ titular: '', contacto: '' });
  useEffect(() => { req('api/config').then((r) => r.status === 200 && setInfo(r.j)); }, []); useEffect(() => { document.querySelector('.page')?.scrollTo(0, 0); }, [id]);
  return <div className="page" role="dialog" aria-label={PAGES[id]}><div>
    <button className="back" onClick={close}>← Volver</button>{INDEX.some(([p]) => p === id) && <a className="back" href="#/legal-privacidad">Legal y privacidad</a>}
    <h2>{PAGES[id]}</h2>{BODY[id](info)}
    {!['contacto', 'colabora', 'legal-privacidad'].includes(id) && <p className="mute">Última actualización: {LAST}.</p>}
  </div></div>;
}
