# Documentación técnica

Cómo está hecho hubspot-builder, para mantenerlo o ampliarlo. El manual de uso está en [manual.md](manual.md). Parte de una copia de astro-builder: el editor es el mismo y cambia la salida.

## Visión general

```
navegador / app Electron ──HTTP──▶ src/server.mjs ──▶ src/store.mjs ──▶ .builder/*.json  (modelo)
         (ui/*.js)                       │                   │
Claude ──MCP stdio──▶ src/mcp.mjs ───────┘                   └──▶ src/hubspot.mjs ──▶ theme/ (tema HubSpot generado)
                                                      src/hubspot-cli.mjs ──▶ npx @hubspot/cli upload theme <carpeta>
```

- El constructor es dueño de un **modelo JSON** por página y **genera** un tema de HubSpot (HubL) a partir de él.
- La UI es Preact con htm, sin compilar. `model.mjs`, `render.mjs` y `blocks.mjs` se comparten con el navegador, así que el lienzo pinta con el mismo código que genera los módulos.

## Arranque

| Comando | Qué hace |
|---|---|
| `node bin/cli.mjs [carpeta] [--port=N] [--no-open]` | Servidor del editor en `127.0.0.1:4329`. |
| `node bin/cli.mjs mcp` | Servidor MCP por stdio, para Claude. |
| `npm test` | Pruebas (`node --test`). |
| `npm run app` | App Electron sin empaquetar. |
| `npm run app:build` / `npm run app:build:intel` | Empaqueta la app para Apple Silicon o para Intel en `dist/`. |

La app Electron (`electron/main.cjs`):
- Busca el Node del sistema leyendo el PATH de una shell de inicio de sesión.
- Arranca `bin/cli.mjs --port=0` y abre la URL que imprime.
- Ejecuta el código de la carpeta anotada en `electron/source.json`, así que basta con reiniciarla (⇧⌘R) para aplicar cambios.

## Archivos

| Archivo | Responsabilidad |
|---|---|
| `src/model.mjs` | Nodos (`{id, type, props, attrs, styles:{desktop,tablet,phone,hover}, anim, children}`) y operaciones de árbol. |
| `src/blocks.mjs` | Catálogo, secciones prehechas, diseños de página y sitios completos (`SITE_TEMPLATES`). |
| `src/render.mjs` | Nodo → HTML (`canvas`), CSS por bloque y tamaño, tema. `ctx.hook` deja que otro generador pinte los bloques que quiera. |
| `src/hubspot.mjs` | Modelo → tema: `themeFiles(site, pages)` devuelve `{ruta: contenido}`. `moduleOf` convierte una sección en módulo (campos, valores, nombre por huella). |
| `src/hubspot-cli.mjs` | `validate` (JSON, campos usados, anotaciones, etiquetas HubL), `checkTheme`, `hasAccount` y `upload` con la CLI de HubSpot. |
| `src/store.mjs` | Lee y escribe `.builder/`, `writeTheme` (escribe `theme/`, copia imágenes y borra lo que ya no se genera), medios, historial e `initBuilder`. |
| `src/project.mjs` | Registro de proyectos, crear (carpeta + git + `.builder`) y clonar, git y secciones guardadas. |
| `src/audit.mjs` | Revisión de accesibilidad (contraste WCAG, alt, títulos, enlaces, imágenes). |
| `src/server.mjs` / `src/mcp.mjs` | API HTTP para la UI y herramientas MCP. |

## Datos de un proyecto

```
.builder/
  site.json            tema, header, footer, globals, hubspot.name
  pages/<id>.json      { id, route, title, header, footer, tree }
  theme-files.json     lo que se generó la última vez (para borrar sobrantes)
  history/<id>/        versiones automáticas (fuera de git)
theme/
  theme.json, fields.json, css/main.css
  templates/layouts/base.html, partials/{header,footer}.html
  templates/<página>.html, blog-listing.html, blog-post.html, system/404.html, system/search-results.html
  modules/<nombre>.module/{meta.json, fields.json, module.html, module.css}
  images/              imágenes subidas que usa el tema
```

## De sección a módulo

- Cada nodo de primer nivel de una página es un módulo; la cabecera y el pie son `site-header` y `site-footer`, usados desde parciales globales.
- `fieldOf` da el campo de cada bloque editable: heading → `text`; text → `richtext`; image → `image`; button y link → `group` con `text` y `link`; list → `text` repetible; gallery → `image` repetible; faq → `group` repetible; video y map → `text`; form → `form`; menu → `menu`.
- El nombre del módulo es `seccion-<hash>` de la huella del diseño (tipos, estilos y props que no son contenido). Dos secciones iguales comparten módulo; los ids se renumeran (`<módulo>-<k>`) para que las clases CSS sean estables.
- La plantilla de página lleva un `dnd_area` con un `dnd_section` + `dnd_module` por sección, y los textos de esa página como parámetros (`hubl()` los escribe como literales y pasa comillas y llaves a entidades).
- `css/main.css` define `--c-*`, fuentes, `--radius` y `--max-width` con los campos del tema (`{{ theme.colors.primary.color }}`…).

## Flujo de guardado

1. La UI edita `S.page` y `S.site` con `edit()`, que guarda una instantánea para deshacer.
2. `save()` llama a `bpage/save` o a `site/save`.
3. `savePage` guarda el historial y el JSON y llama a `writeTheme`, que reescribe solo los archivos que cambian.

## Añadir un tipo de bloque

1. **Catálogo:** en `CATALOG` de `blocks.mjs`.
2. **Render:** su `case` en `renderNode` (`render.mjs`).
3. **HubSpot:** si tiene contenido editable, su campo en `fieldOf` y su HubL en `hook()` de `hubspot.mjs`.
4. **Panel:** su `case` en `ui/right.js`.
5. **Prueba:** el test «todos los bloques y plantillas se generan» valida el tema con todos los bloques.

## Subida

`upload` comprueba que hay cuenta de la CLI (`~/.hscli/config.yml`, `~/hubspot.config.yml` o `hubspot.config.yml` del proyecto), revisa el tema y ejecuta `npx @hubspot/cli upload theme <carpeta>`. La sesión la inicia el usuario en Terminal; el constructor nunca maneja claves.

## API HTTP

Las rutas `/api/*` exigen la cabecera `x-astro-builder: 1` y solo responden en `127.0.0.1`. Además de proyectos, páginas, medios y git: `build` (revisar el tema), `hubspot` (cuenta y comando de login), `hubspot/upload` y `audit`.

## MCP

```bash
claude mcp add -s user hubspot-builder -- node /ruta/a/hubspot-builder/bin/cli.mjs mcp
```

Herramientas:
- **Proyecto:** `list_projects`, `open_project`, `project_info`, `init_builder`.
- **Páginas y bloques:** `list_blocks`, `list_pages`, `get_page`, `get_node`, `create_page`, `reorder_pages`, `delete_page`, `update_page_settings`, `add_block`, `update_node`, `move_node`, `make_global`, `duplicate_node`, `delete_node`.
- **Tema:** `get_theme`, `set_theme`, `set_site_settings` (carpeta del tema en HubSpot).
- **Archivos:** `list_files`, `read_file`, `write_file` (no en `theme/`).
- **Revisión y subida:** `audit_site`, `page_history`, `check_theme`, `upload_theme`, `git_status`, `publish`.

Todas aceptan `project` (ruta) o usan el proyecto abierto.

## Pruebas

- `test/model.test.mjs`: árbol, CSS, escapado y que todos los bloques y diseños den un tema válido.
- `test/features.test.mjs`: archivos del tema, módulos compartidos, escapado de HubL, validador, revisión, plantillas de sitio, historial y borrado.
