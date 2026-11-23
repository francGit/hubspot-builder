# hubspot-builder

Constructor visual local que genera **temas de HubSpot** (HubL). Diseñas arrastrando bloques y cada sección llega a HubSpot como un **módulo arrastrable** con sus textos, imágenes y enlaces como campos. Incluye servidor MCP para Claude. Uso personal.

## Uso

```bash
npm install
npm start                 # abre el editor en http://127.0.0.1:4329
npm run app:build         # app de Mac (hubspot-builder.app) en dist/
```

Para subir el tema, conecta una vez tu cuenta en Terminal: `npx @hubspot/cli account auth`. Después, *Sitio → Subir el tema*.

## Qué genera

`theme/` con `theme.json`, campos del tema (colores, fuentes, redondeo, ancho), `css/main.css`, layout base, cabecera y pie como parciales globales, una plantilla con `dnd_area` por página, plantillas de blog, 404 y resultados de búsqueda, y un módulo por cada sección distinta. Formularios, menús y buscador usan los de HubSpot.

## Documentación

- [Manual de uso](docs/manual.md) (también en la app: Ayuda → Manual de uso).
- [Documentación técnica](docs/tecnica.md).

## MCP para Claude

```bash
claude mcp add -s user hubspot-builder -- node /ruta/a/hubspot-builder/bin/cli.mjs mcp
```

## Pruebas

```bash
npm test
```
