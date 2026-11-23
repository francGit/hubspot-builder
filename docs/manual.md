# Manual de hubspot-builder

hubspot-builder sirve para diseñar un **tema de HubSpot** arrastrando bloques, sin escribir HubL. Todo se guarda en tu ordenador. Cuando lo subes, cada página es una plantilla de HubSpot y cada sección es un **módulo** que el equipo de marketing puede editar, mover, quitar y añadir en el editor de páginas de HubSpot.

## 1. Crear o abrir un tema

Al abrir la app aparece la pantalla de proyectos.

- **Nuevo tema:** escribe un nombre, elige la carpeta y en *Empezar con* elige:
  - *Tema en blanco*: cabecera, pie y una portada vacía.
  - *Tema completo: restaurante, portfolio o negocio local*: trae colores, fuentes, textos de ejemplo y sus páginas. La miniatura muestra la portada.
- **Abrir un proyecto:** elige una carpeta hecha con hubspot-builder.
- **Clonar de git:** descarga un proyecto desde GitHub u otro repositorio.

## 2. La pantalla del editor

- **Arriba:** la página que editas, deshacer y rehacer, el tamaño de pantalla (escritorio, tablet, móvil) y *Subir a HubSpot*.
- **Izquierda:** pestañas *Añadir*, *Capas*, *Páginas*, *Medios*, *Tema* y *Sitio*.
- **Centro:** el lienzo, que es la página tal como se verá en HubSpot.
- **Derecha:** los ajustes del bloque seleccionado (*Estilo* y *Contenido*) o, si no hay ninguno, los de la página.

Los cambios se guardan solos, y el tema (carpeta `theme/`) se regenera a la vez.

## 3. Añadir y editar bloques

1. En **Añadir**, arrastra un bloque al lienzo o haz clic en él para ponerlo al final.
   - *Básicos*: sección, columnas, título, texto, imagen, botón…
   - *Formularios y medios*: formulario, vídeo, mapa, galería, preguntas frecuentes, buscador, menú.
   - *Secciones prehechas*: portada, características, testimonios, precios, contacto…
2. **Haz clic** en un bloque para seleccionarlo y **doble clic** para escribir.
3. **Arrastra** un bloque para moverlo, o usa **Capas**.
4. **Clic derecho** abre copiar, pegar, duplicar, envolver, hacer global, guardar como sección y borrar.

Atajos: ⌘Z / ⇧⌘Z deshacer y rehacer, ⌘D duplicar, ⌘C / ⌘V copiar y pegar, ⌫ borrar, ⌥↑ / ⌥↓ mover.

## 4. Cómo llega a HubSpot

- **Cada bloque de primer nivel de una página es un módulo.** Sus títulos, textos, imágenes, botones, listas, galerías, preguntas, vídeos y mapas pasan a ser **campos** del módulo, editables en HubSpot sin tocar el diseño.
- **Secciones con el mismo diseño comparten módulo**, aunque tengan textos distintos. Así la lista de módulos de HubSpot no se llena de copias.
- **Formulario:** en HubSpot se elige uno de tus formularios de HubSpot en el campo *Formulario*. Los campos que ves en el lienzo son solo una muestra.
- **Menú:** usa los menús de HubSpot (Ajustes → Contenido → Menús). Vacío, muestra el menú principal.
- **Buscador:** envía a la página de resultados de búsqueda de HubSpot.
- **Cabecera y pie** son parciales globales: se editan una vez y cambian en todas las páginas.
- El tema incluye además plantillas de **blog** (lista y artículo), **404** y **resultados de búsqueda**.
- SEO, idiomas, aviso de cookies y redirecciones se configuran en HubSpot, no aquí.

## 5. Cambiar el aspecto

- **Estilo** (a la derecha): diseño, espacios, tamaño, tipografía, colores, fondo, borde, sombra y animaciones al aparecer.
- **Tamaños de pantalla:** lo que cambies en *Tablet* o *Móvil* solo afecta a ese tamaño.
- **Tema:** colores, fuentes, redondeo y ancho máximo. En HubSpot se pueden seguir ajustando en *Editar tema*.

## 6. Páginas e imágenes

- En **Páginas**, *+ Nueva página* crea otra plantilla, en blanco o con un diseño de inicio.
- Sin bloque seleccionado, el panel derecho muestra el título (nombre de la plantilla en HubSpot) y el **historial de versiones**.
- En **Medios**, las imágenes subidas se optimizan y viajan con el tema (carpeta `images/`). Escribe su texto alternativo.

## 7. Revisar y subir

En **Sitio**:
1. *Revisar el sitio* busca imágenes sin texto alternativo, títulos desordenados y poco contraste. Cada aviso tiene **Ir**.
2. *Revisar el tema* comprueba que el tema es válido para HubSpot.
3. *Subir el tema* lo sube con la CLI oficial de HubSpot a la carpeta indicada del Administrador de diseño.
   - La primera vez hay que conectar la cuenta: abre Terminal, pega `npx @hubspot/cli account auth` y sigue los pasos. Te pedirá una **clave de acceso personal**, que se crea en HubSpot.
4. En HubSpot: *Contenido → Páginas web → Crear* y elige una plantilla del tema.

*Guardar versión* guarda el proyecto en git.

## 8. Preguntas frecuentes

- **¿Puedo editar el tema a mano?** No en `theme/`, porque se regenera. Si necesitas algo propio, créalo en otra carpeta del Administrador de diseño.
- **Cambié una sección en el constructor y en HubSpot no se ve en páginas ya creadas.** Los cambios de diseño sí llegan. Los textos de las páginas ya creadas son de marketing y no se pisan.
- **¿Dónde se guarda mi trabajo?** En `.builder/` (el diseño) y `theme/` (el tema generado).
- **He borrado algo por error.** ⌘Z o el *Historial de versiones* de la página.
