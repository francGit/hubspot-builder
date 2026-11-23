// Comprobar el tema y subirlo a HubSpot con la CLI oficial (@hubspot/cli, comando «hs»).
// La sesión se inicia una vez en Terminal (hs account auth): aquí nunca se escriben claves.
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { homedir } from 'node:os';
import { run } from './project.mjs';
import { THEME_DIR, themeName } from './hubspot.mjs';
import { loadSite, writeTheme } from './store.mjs';

export const LOGIN = 'npx --package=@hubspot/cli hs account auth';

// Revisión local del tema: JSON válido, campos que existen, plantillas con su anotación y etiquetas HubL equilibradas.
export function validate(files) {
  const errors = [];
  const fieldsOf = {};
  for (const [f, c] of Object.entries(files)) {
    if (!f.endsWith('.json')) continue;
    try { const v = JSON.parse(c); if (f.endsWith('.module/fields.json')) fieldsOf[f.slice(0, -'fields.json'.length)] = new Set(v.map((x) => x.name)); } catch (e) { errors.push(`${f}: JSON no válido (${e.message})`); }
  }
  for (let [f, c] of Object.entries(files)) {
    if (!f.endsWith('.html')) continue;
    c = c.replace(/\{%\s*raw\s*%\}[\s\S]*?\{%\s*endraw\s*%\}/g, '');
    const opens = (c.match(/\{%/g) || []).length, closes = (c.match(/%\}/g) || []).length;
    if (opens !== closes) errors.push(`${f}: etiquetas {% %} sin cerrar`);
    if ((c.match(/\{\{/g) || []).length !== (c.match(/\}\}/g) || []).length) errors.push(`${f}: expresiones {{ }} sin cerrar`);
    for (const [a, b] of [['dnd_area', 'end_dnd_area'], ['dnd_section', 'end_dnd_section'], ['dnd_module', 'end_dnd_module'], ['block', 'endblock'], ['for', 'endfor'], ['if', 'endif']]) {
      const n = (c.match(new RegExp(`\\{%-?\\s*${a}\\b`, 'g')) || []).length, m = (c.match(new RegExp(`\\{%-?\\s*${b}\\b`, 'g')) || []).length;
      if (n !== m) errors.push(`${f}: ${a} y ${b} no coinciden (${n}/${m})`);
    }
    if (f.startsWith('templates/') && !/^<!--\s*\n\s*templateType:/.test(c)) errors.push(`${f}: falta la anotación templateType`);
    if (f.endsWith('.module/module.html')) {
      const known = fieldsOf[f.slice(0, -'module.html'.length)] || new Set();
      for (const m of c.matchAll(/\bmodule\.(\w+)/g)) if (!known.has(m[1])) errors.push(`${f}: usa module.${m[1]}, que no es un campo`);
    }
  }
  return errors;
}

async function readTree(dir) {
  const out = {};
  const walk = async (d) => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      const f = join(d, e.name);
      if (e.isDirectory()) await walk(f);
      else if (/\.(json|html|css)$/.test(e.name)) out[relative(dir, f)] = await readFile(f, 'utf8');
    }
  };
  if (existsSync(dir)) await walk(dir);
  return out;
}

// Regenera el tema y lo revisa. Es el «comprobar que compila» de este constructor.
export async function checkTheme(root) {
  await writeTheme(root);
  const errors = validate(await readTree(join(root, THEME_DIR)));
  return { ok: !errors.length, errors, log: errors.length ? errors.join('\n') : 'El tema no tiene errores.' };
}

// ¿Hay una cuenta de HubSpot configurada para la CLI? (configuración global o la del proyecto)
export const hasAccount = (root) => [join(homedir(), '.hscli/config.yml'), join(homedir(), 'hubspot.config.yml'), join(root, 'hubspot.config.yml')].some(existsSync);

export async function upload(root) {
  if (!hasAccount(root)) return { ok: false, needsLogin: true, login: LOGIN, log: '' };
  const check = await checkTheme(root);
  if (!check.ok) return { ok: false, log: check.log, note: 'El tema tiene errores: revisa el registro' };
  const site = await loadSite(root);
  const dest = themeName(site);
  // Cuenta de la CLI (nombre o id); vacía, la predeterminada.
  const account = String(site.hubspot?.account || '').trim();
  if (account && !/^[\w.-]+$/.test(account)) throw new Error('Nombre de cuenta no válido');
  const r = await run('npx', ['--yes', '--package=@hubspot/cli', 'hs', 'cms', 'upload', THEME_DIR, dest, ...(account ? [`--account=${account}`] : [])], root, { timeout: 10 * 60_000 });
  return { ok: r.code === 0, dest, account, log: r.out.slice(-6000) };
}
