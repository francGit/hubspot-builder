// Catálogo de bloques del panel «Añadir», secciones prehechas y diseños de página.
// Cada `make()` devuelve un árbol nuevo (ids nuevos); los estilos usan las variables del tema.
import { node } from './model.mjs';

const wrapStyle = { 'max-width': 'var(--max-width)', 'margin-left': 'auto', 'margin-right': 'auto', width: '100%' };
const sectionStyle = { padding: '80px 24px' };
const btnStyle = { display: 'inline-block', padding: '12px 24px', background: 'var(--c-primary)', color: '#ffffff', 'border-radius': 'var(--radius)', 'text-decoration': 'none', 'font-weight': '600' };
const btnGhost = { ...btnStyle, background: 'transparent', color: 'var(--c-primary)', border: '2px solid var(--c-primary)' };
const muted = { color: 'var(--c-muted)' };

const heading = (text, level = 2, s = {}) => node('heading', { text, level }, [], s);
const text = (t, s = {}) => node('text', { text: t }, [], s);
const button = (t, href = '#', s = btnStyle) => node('button', { text: t, href }, [], s);
const container = (children, s = {}, props = {}) => node('container', props, children, s);
const stack = (children, gap = '16px', s = {}) => container(children, { display: 'flex', 'flex-direction': 'column', gap, ...s });

function columns(n, make = () => []) {
  const cols = node('columns', { count: n }, Array.from({ length: n }, (_, i) => stack(make(i))), {
    display: 'grid', 'grid-template-columns': `repeat(${n}, 1fr)`, gap: '24px',
  });
  cols.styles.phone = { 'grid-template-columns': '1fr' };
  if (n > 2) cols.styles.tablet = { 'grid-template-columns': 'repeat(2, 1fr)' };
  return cols;
}

function section(children, s = {}) {
  return node('section', {}, [container(children, { ...wrapStyle, display: 'flex', 'flex-direction': 'column', gap: '24px' })], { ...sectionStyle, ...s });
}

const card = (children) => stack(children, '12px', { padding: '28px', background: 'var(--c-surface)', 'border-radius': 'var(--radius)' });

// ---------- secciones prehechas ----------

const SECTIONS = {
  hero: () => {
    const s = section([
      heading('Un título claro que explica lo que ofreces', 1, { 'font-size': '52px', 'max-width': '760px' }),
      text('Una frase que cuenta a quién ayudas y cómo. Corta, concreta y con un beneficio.', { ...muted, 'font-size': '20px', 'max-width': '640px' }),
      container([button('Empezar ahora'), button('Saber más', '#', btnGhost)], { display: 'flex', gap: '12px', 'flex-wrap': 'wrap' }),
    ], { padding: '120px 24px', background: 'var(--c-surface)' });
    s.children[0].children[0].styles.phone = { 'font-size': '36px' };
    return s;
  },
  features: () => section([
    heading('Por qué elegirnos', 2, { 'text-align': 'center' }),
    columns(3, (i) => [
      node('icon', { icon: ['zap', 'shield', 'heart'][i], size: 36 }, [], { color: 'var(--c-primary)' }),
      heading(['Rápido', 'Seguro', 'Hecho con cariño'][i], 3),
      text('Describe aquí la ventaja en una o dos frases.', muted),
    ]),
  ]),
  testimonials: () => section([
    heading('Lo que dicen nuestros clientes', 2, { 'text-align': 'center' }),
    columns(3, (i) => [card([
      text('«Un testimonio real y concreto de un cliente satisfecho.»', { 'font-style': 'italic' }),
      text(['Ana García', 'Luis Pérez', 'Marta Ruiz'][i] + ' — Cliente', { ...muted, 'font-weight': '600' }),
    ])]),
  ], { background: 'var(--c-surface)' }),
  pricing: () => section([
    heading('Precios', 2, { 'text-align': 'center' }),
    columns(3, (i) => [card([
      heading(['Básico', 'Pro', 'Empresa'][i], 3),
      heading(['19 €', '49 €', '99 €'][i], 2, { 'font-size': '40px', color: 'var(--c-primary)' }),
      node('list', { items: ['Ventaja uno', 'Ventaja dos', 'Ventaja tres'] }, [], { 'padding-left': '20px', ...muted }),
      button('Elegir plan'),
    ])]),
  ]),
  faq: () => section([
    heading('Preguntas frecuentes', 2),
    node('faq', { items: [
      { q: '¿Cómo funciona?', a: 'Explica el proceso en pocas palabras.' },
      { q: '¿Cuánto cuesta?', a: 'Indica precios o cómo pedir presupuesto.' },
      { q: '¿Puedo cancelar?', a: 'Sí, cuando quieras.' },
    ] }),
  ]),
  cta: () => section([
    heading('¿Listo para empezar?', 2, { color: '#ffffff' }),
    text('Escríbenos y te respondemos en menos de 24 horas.', { color: '#ffffffcc', 'font-size': '18px' }),
    container([button('Contactar', '/contacto', { ...btnStyle, background: '#ffffff', color: 'var(--c-primary)' })]),
  ], { background: 'var(--c-primary)', 'text-align': 'center' }),
  contact: () => section([
    heading('Contacto', 2),
    columns(2, (i) => (i === 0
      ? [node('form', { provider: 'formspree', action: 'https://formspree.io/f/TU_ID', submit: 'Enviar', fields: [
          { label: 'Nombre', name: 'nombre', type: 'text', required: true },
          { label: 'Email', name: 'email', type: 'email', required: true },
          { label: 'Mensaje', name: 'mensaje', type: 'textarea', required: true },
        ] })]
      : [node('map', { query: 'Puerta del Sol, Madrid' }, [], { 'min-height': '320px', height: '100%', 'border-radius': 'var(--radius)', overflow: 'hidden' })])),
  ]),
  navbar: () => header(),
  footer: () => footer(),
};

// ---------- cabecera y pie globales ----------

export function header() {
  const bar = container([
    node('link', { text: 'Mi sitio', href: '/' }, [], { 'font-weight': '700', 'font-size': '20px', color: 'var(--c-text)', 'text-decoration': 'none' }),
    node('menu', { auto: true, items: [] }, [], { display: 'flex', gap: '24px', 'flex-wrap': 'wrap' }),
  ], { ...wrapStyle, display: 'flex', 'align-items': 'center', 'justify-content': 'space-between', gap: '16px', 'flex-wrap': 'wrap' });
  return node('container', { tag: 'header' }, [bar], { padding: '18px 24px', 'border-bottom': '1px solid #e5e7eb', background: 'var(--c-background)' }, { name: 'Cabecera' });
}

export function footer() {
  const inner = container([
    text(`© ${new Date().getFullYear()} Mi sitio. Todos los derechos reservados.`, muted),
    node('menu', { auto: true, items: [], collapse: 'never', flat: true }, [], { display: 'flex', gap: '18px', 'flex-wrap': 'wrap' }),
  ], { ...wrapStyle, display: 'flex', 'justify-content': 'space-between', gap: '16px', 'flex-wrap': 'wrap' });
  return node('container', { tag: 'footer' }, [inner], { padding: '40px 24px', background: 'var(--c-surface)' }, { name: 'Pie' });
}

// ---------- catálogo ----------

export const CATALOG = [
  { id: 'section', group: 'Estructura', label: 'Sección', icon: '▭', make: () => node('section', {}, [], { ...sectionStyle, 'min-height': '120px' }) },
  { id: 'container', group: 'Estructura', label: 'Contenedor', icon: '▢', make: () => container([], { display: 'flex', 'flex-direction': 'column', gap: '16px', 'min-height': '60px' }) },
  { id: 'columns2', group: 'Estructura', label: '2 columnas', icon: '◫', make: () => columns(2) },
  { id: 'columns3', group: 'Estructura', label: '3 columnas', icon: '▥', make: () => columns(3) },
  { id: 'columns4', group: 'Estructura', label: '4 columnas', icon: '▦', make: () => columns(4) },
  { id: 'heading', group: 'Básicos', label: 'Título', icon: 'H', make: () => heading('Escribe un título', 2) },
  { id: 'text', group: 'Básicos', label: 'Texto', icon: '¶', make: () => text('Escribe aquí tu texto. Haz doble clic para editarlo.') },
  { id: 'image', group: 'Básicos', label: 'Imagen', icon: '🖼', make: () => node('image', { src: 'https://placehold.co/800x500/png?text=Imagen', alt: '' }, [], { 'border-radius': 'var(--radius)' }) },
  { id: 'button', group: 'Básicos', label: 'Botón', icon: '⏺', make: () => button('Botón') },
  { id: 'link', group: 'Básicos', label: 'Enlace', icon: '🔗', make: () => node('link', { text: 'Enlace', href: '#' }) },
  { id: 'list', group: 'Básicos', label: 'Lista', icon: '☰', make: () => node('list', { items: ['Primer punto', 'Segundo punto', 'Tercer punto'] }, [], { 'padding-left': '20px' }) },
  { id: 'divider', group: 'Básicos', label: 'Separador', icon: '—', make: () => node('divider', {}, [], { border: '0', 'border-top': '1px solid #e5e7eb', margin: '16px 0' }) },
  { id: 'spacer', group: 'Básicos', label: 'Espacio', icon: '↕', make: () => node('spacer', {}, [], { height: '48px' }) },
  { id: 'icon', group: 'Básicos', label: 'Icono', icon: '★', make: () => node('icon', { icon: 'star', size: 32 }, [], { color: 'var(--c-primary)' }) },
  { id: 'form', group: 'Formularios y medios', label: 'Formulario', icon: '✉', make: () => SECTIONS.contact().children[0].children[1].children[0].children[0] },
  { id: 'video', group: 'Formularios y medios', label: 'Vídeo', icon: '▶', make: () => node('video', { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Vídeo' }, [], { 'border-radius': 'var(--radius)', overflow: 'hidden' }) },
  { id: 'search', group: 'Formularios y medios', label: 'Buscador', icon: '🔍', make: () => node('search', { placeholder: 'Buscar en el sitio…' }, [], { 'max-width': '560px' }) },
  { id: 'map', group: 'Formularios y medios', label: 'Mapa', icon: '⌖', make: () => node('map', { query: 'Puerta del Sol, Madrid' }, [], { height: '320px', 'min-height': '320px', 'border-radius': 'var(--radius)', overflow: 'hidden' }) },
  { id: 'gallery', group: 'Formularios y medios', label: 'Galería', icon: '▤', make: () => node('gallery', { images: [1, 2, 3, 4, 5, 6].map((i) => ({ src: `https://placehold.co/600x400/png?text=${i}`, alt: '' })) }, [], { display: 'grid', 'grid-template-columns': 'repeat(3, 1fr)', gap: '12px' }) },
  { id: 'faq', group: 'Formularios y medios', label: 'Preguntas (FAQ)', icon: '?', make: () => SECTIONS.faq().children[0].children[1] },
  { id: 'menu', group: 'Formularios y medios', label: 'Menú', icon: '≡', make: () => node('menu', { auto: true, items: [] }, [], { display: 'flex', gap: '20px', 'flex-wrap': 'wrap' }) },
  { id: 'hero', group: 'Secciones', label: 'Portada (hero)', icon: '◩', make: SECTIONS.hero },
  { id: 'features', group: 'Secciones', label: 'Características', icon: '◨', make: SECTIONS.features },
  { id: 'testimonials', group: 'Secciones', label: 'Testimonios', icon: '❝', make: SECTIONS.testimonials },
  { id: 'pricing', group: 'Secciones', label: 'Precios', icon: '€', make: SECTIONS.pricing },
  { id: 'faqSection', group: 'Secciones', label: 'FAQ', icon: '?', make: SECTIONS.faq },
  { id: 'cta', group: 'Secciones', label: 'Llamada a la acción', icon: '➜', make: SECTIONS.cta },
  { id: 'contact', group: 'Secciones', label: 'Contacto + mapa', icon: '✉', make: SECTIONS.contact },
  { id: 'navbar', group: 'Secciones', label: 'Barra de menú', icon: '≡', make: SECTIONS.navbar },
  { id: 'footerSection', group: 'Secciones', label: 'Pie de página', icon: '▁', make: SECTIONS.footer },
];

export const makeBlock = (id) => {
  if (String(id).startsWith('global:')) return node('global', { ref: id.slice(7) });
  const b = CATALOG.find((x) => x.id === id);
  if (!b) throw new Error(`Bloque desconocido: ${id}`);
  return b.make();
};

// ---------- diseños de página ----------

export const PAGE_TEMPLATES = [
  { id: 'blank', label: 'En blanco', make: () => [] },
  { id: 'landing', label: 'Landing', make: () => [SECTIONS.hero(), SECTIONS.features(), SECTIONS.testimonials(), SECTIONS.cta()] },
  { id: 'about', label: 'Sobre nosotros', make: () => [section([heading('Sobre nosotros', 1), text('Cuenta tu historia: quién eres, qué haces y por qué.', { ...muted, 'font-size': '18px' })]), SECTIONS.features(), SECTIONS.cta()] },
  { id: 'services', label: 'Servicios', make: () => [section([heading('Servicios', 1), text('Lo que ofrecemos.', muted)]), SECTIONS.features(), SECTIONS.pricing(), SECTIONS.faq()] },
  { id: 'contact', label: 'Contacto', make: () => [SECTIONS.contact()] },
];

// ---------- plantillas de sitio completas ----------

// Cambia, por orden, los textos (títulos, textos y botones) de un árbol. Un elemento puede ser texto o { text, href }; null lo deja.
function say(tree, texts) {
  let i = 0;
  const walkT = (n) => {
    if (['heading', 'text', 'button'].includes(n.type) && i < texts.length) {
      const t = texts[i++];
      if (t != null) { if (typeof t === 'string') n.props.text = t; else Object.assign(n.props, t); }
    }
    (n.children || []).forEach(walkT);
  };
  walkT(tree);
  return tree;
}
// Cambia, por orden, los elementos de los bloques Lista.
function sayLists(tree, lists) {
  let i = 0;
  const walkL = (n) => { if (n.type === 'list' && i < lists.length) n.props.items = lists[i++]; (n.children || []).forEach(walkL); };
  walkL(tree);
  return tree;
}
const pageHead = (title, sub) => section([heading(title, 1, { 'font-size': '44px' }), text(sub, { ...muted, 'font-size': '19px', 'max-width': '680px' })], { 'padding-bottom': '24px' });
const withFaq = (items, title) => { const s = SECTIONS.faq(); say(s, [title]); s.children[0].children[1].props.items = items; return s; };
const withMap = (query, title) => { const s = say(SECTIONS.contact(), [title]); let m; const w = (n) => { if (n.type === 'map') m = n; (n.children || []).forEach(w); }; w(s); m.props.query = query; return s; };

export const SITE_TEMPLATES = [
  {
    id: 'restaurante', label: 'Restaurante',
    theme: { colors: { primary: '#b45309', secondary: '#65a30d', text: '#292524', muted: '#78716c', background: '#fffbf5', surface: '#f5efe6' }, fonts: { heading: 'Playfair Display', body: 'Inter' } },
    pages: [
      { route: '/', title: 'Inicio', make: () => [
        say(SECTIONS.hero(), ['Cocina de mercado, cada día', 'Producto de temporada, recetas de siempre y una mesa esperándote en el centro.', { text: 'Reservar mesa', href: '/reservas' }, { text: 'Ver la carta', href: '/carta' }]),
        say(SECTIONS.features(), ['Nuestra casa', 'Producto local', 'Compramos cada mañana a productores de la zona.', 'Cocina a la vista', 'Nada de secretos: verás cómo preparamos cada plato.', 'Vinos de la tierra', 'Una bodega pequeña y escogida, con vinos por copas.']),
        say(SECTIONS.testimonials(), ['Lo que dicen de nosotros', '«El mejor arroz que he probado en años. Volveremos.»', 'Carmen — Google', '«Trato cercano y una carta que cambia con la temporada.»', 'Javier — TripAdvisor', '«Perfecto para cenas de grupo. Muy recomendable.»', 'Lucía — Google']),
        say(SECTIONS.cta(), ['¿Mesa para esta noche?', 'Reserva en un minuto o llámanos al 900 000 000.', { text: 'Reservar', href: '/reservas' }]),
      ] },
      { route: '/carta', title: 'Carta', make: () => [
        pageHead('Carta', 'Cambia con la temporada. Pregúntanos por los platos del día y por alérgenos.'),
        sayLists(say(SECTIONS.pricing(), ['', 'Entrantes', 'desde 7 €', { text: 'Reservar', href: '/reservas' }, 'Principales', 'desde 16 €', { text: 'Reservar', href: '/reservas' }, 'Postres', 'desde 6 €', { text: 'Reservar', href: '/reservas' }]), [
          ['Croquetas caseras · 9 €', 'Ensalada de tomate de huerta · 8 €', 'Alcachofas a la brasa · 11 €'],
          ['Arroz del señorito · 18 €', 'Pescado del día · 22 €', 'Carrillera al vino tinto · 19 €'],
          ['Tarta de queso · 6 €', 'Torrija con helado · 7 €', 'Fruta de temporada · 5 €'],
        ]),
      ] },
      { route: '/reservas', title: 'Reservas', make: () => [
        pageHead('Reservas', 'Abrimos de martes a domingo, de 13:00 a 16:00 y de 20:00 a 23:30.'),
        withMap('Plaza Mayor, Madrid', 'Reserva o escríbenos'),
        withFaq([{ q: '¿Tenéis opciones vegetarianas?', a: 'Sí, y la mayoría de platos se pueden adaptar.' }, { q: '¿Aceptáis grupos?', a: 'Hasta 20 personas, con menú cerrado.' }, { q: '¿Se puede aparcar cerca?', a: 'Hay un aparcamiento público a 200 metros.' }], 'Antes de venir'),
      ] },
    ],
  },
  {
    id: 'portfolio', label: 'Portfolio',
    theme: { colors: { primary: '#7c3aed', secondary: '#ec4899', text: '#111827', muted: '#6b7280', background: '#ffffff', surface: '#f5f3ff' }, fonts: { heading: 'Space Grotesk', body: 'DM Sans' } },
    pages: [
      { route: '/', title: 'Inicio', make: () => [
        say(SECTIONS.hero(), ['Hola, soy Laura. Diseño marcas y webs que se recuerdan.', 'Ayudo a estudios y pequeñas empresas a contar lo que hacen con claridad.', { text: 'Ver proyectos', href: '/proyectos' }, { text: 'Hablemos', href: '/contacto' }]),
        say(SECTIONS.features(), ['Qué hago', 'Identidad de marca', 'Logotipo, colores y tipografía con criterio.', 'Diseño web', 'Sitios rápidos, claros y fáciles de mantener.', 'Ilustración', 'Piezas a medida para redes, packaging y editorial.']),
        say(SECTIONS.cta(), ['¿Tienes un proyecto en mente?', 'Cuéntamelo y te respondo en 24 horas.', { text: 'Escríbeme', href: '/contacto' }]),
      ] },
      { route: '/proyectos', title: 'Proyectos', make: () => [
        pageHead('Proyectos', 'Una selección de trabajos recientes. Cambia las imágenes desde el panel Contenido.'),
        section([CATALOG.find((b) => b.id === 'gallery').make()]),
      ] },
      { route: '/sobre-mi', title: 'Sobre mí', make: () => [
        pageHead('Sobre mí', 'Diez años diseñando para marcas pequeñas con grandes ideas. Trabajo en remoto desde Valencia.'),
        say(SECTIONS.testimonials(), ['Con quién he trabajado', '«Entendió la marca mejor que nosotros mismos.»', 'Estudio Norte', '«Rápida, clara y con muy buen gusto.»', 'Café Brío', '«La web nos trajo clientes desde el primer mes.»', 'Taller Ocre']),
      ] },
      { route: '/contacto', title: 'Contacto', make: () => [withMap('Valencia', 'Hablemos')] },
    ],
  },
  {
    id: 'negocio', label: 'Negocio local',
    theme: { colors: { primary: '#0f766e', secondary: '#f59e0b', text: '#1f2937', muted: '#6b7280', background: '#ffffff', surface: '#f0fdfa' }, fonts: { heading: 'Montserrat', body: 'Open Sans' } },
    pages: [
      { route: '/', title: 'Inicio', make: () => [
        say(SECTIONS.hero(), ['Reformas sin sorpresas, en plazo y con garantía', 'Más de 15 años reformando cocinas, baños y viviendas completas en tu ciudad.', { text: 'Pedir presupuesto', href: '/contacto' }, { text: 'Ver servicios', href: '/servicios' }]),
        say(SECTIONS.features(), ['Por qué elegirnos', 'Presupuesto cerrado', 'El precio que firmas es el que pagas.', 'Equipo propio', 'Sin subcontratas: siempre las mismas caras.', 'Dos años de garantía', 'Si algo falla, volvemos sin coste.']),
        say(SECTIONS.testimonials(), ['Clientes satisfechos', '«Reformaron el baño en una semana, impecable.»', 'Rosa M.', '«Serios, limpios y puntuales. Repetiremos.»', 'Andrés L.', '«Nos asesoraron en todo, de principio a fin.»', 'Familia Ortega']),
        say(SECTIONS.cta(), ['Pide tu presupuesto sin compromiso', 'Te visitamos y te damos precio cerrado en 48 horas.', { text: 'Pedir presupuesto', href: '/contacto' }]),
      ] },
      { route: '/servicios', title: 'Servicios', make: () => [
        pageHead('Servicios', 'Nos encargamos de todo: proyecto, permisos, obra y limpieza final.'),
        say(SECTIONS.features(), ['Lo que hacemos', 'Cocinas', 'Diseño y montaje con muebles a medida.', 'Baños', 'Cambio de bañera por plato de ducha en 3 días.', 'Reformas integrales', 'Viviendas completas llave en mano.']),
        sayLists(say(SECTIONS.pricing(), ['Precios orientativos', 'Baño', 'desde 4.900 €', { text: 'Pedir presupuesto', href: '/contacto' }, 'Cocina', 'desde 7.500 €', { text: 'Pedir presupuesto', href: '/contacto' }, 'Integral', 'desde 450 €/m²', { text: 'Pedir presupuesto', href: '/contacto' }]), [
          ['Plato de ducha y mampara', 'Alicatado completo', 'Sanitarios incluidos'],
          ['Muebles a medida', 'Encimera y electrodomésticos', 'Instalación eléctrica'],
          ['Proyecto y licencias', 'Todas las estancias', 'Limpieza final'],
        ]),
        withFaq([{ q: '¿Cuánto tarda una reforma?', a: 'Un baño, una semana; una cocina, dos; una vivienda, de 6 a 10.' }, { q: '¿Gestionáis los permisos?', a: 'Sí, nos ocupamos de la licencia de obra.' }, { q: '¿Cómo se paga?', a: 'Por fases: al empezar, a mitad de obra y al terminar.' }], 'Preguntas frecuentes'),
      ] },
      { route: '/contacto', title: 'Contacto', make: () => [withMap('Gran Vía, Madrid', 'Pide tu presupuesto')] },
    ],
  },
];

// Diseño de inicio de una plantilla de entradas: título, fecha, imagen y contenido enlazados a la entrada.
export function makeEntryTemplate(f = {}) {
  const bind = (n, field) => { n.props.bind = field; return n; };
  const kids = [bind(heading('Título de la entrada', 1, { 'font-size': '44px' }), f.title || 'title')];
  if (f.date) kids.push(bind(text('Fecha', muted), f.date));
  if (f.excerpt) kids.push(bind(text('Resumen', { ...muted, 'font-size': '20px' }), f.excerpt));
  if (f.image) kids.push(bind(node('image', { src: '', alt: '' }, [], { width: '100%', 'border-radius': 'var(--radius)', 'aspect-ratio': '16/9', 'object-fit': 'cover' }), f.image));
  kids.push(node('entrycontent', {}, [], { width: '100%' }));
  return [node('section', {}, [stack(kids, '20px', { 'max-width': '760px', 'margin-left': 'auto', 'margin-right': 'auto', width: '100%' })], { padding: '64px 24px' })];
}

export const makeTemplate = (id) => (PAGE_TEMPLATES.find((t) => t.id === id) || PAGE_TEMPLATES[0]).make();
