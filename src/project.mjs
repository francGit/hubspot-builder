// Operaciones sobre proyectos (carpetas con .builder/ y el tema en theme/). Las usan el servidor web y el MCP.
import { readFile, writeFile, mkdir, readdir, stat, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, relative, sep, basename, dirname, extname } from 'node:path';
import { homedir } from 'node:os';
import { spawn } from 'node:child_process';
import YAML from 'yaml';
import { initBuilder } from './store.mjs';

export const CONFIG_DIR = process.env.HUBSPOT_BUILDER_HOME || join(homedir(), '.hubspot-builder');
const REGISTRY = join(CONFIG_DIR, 'projects.json');
const STATE = join(CONFIG_DIR, 'state.json');

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}
async function writeJson(file, data) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data, null, 2) + '\n');
}

// ---------- registro de proyectos ----------

export async function listProjects() {
  const reg = await readJson(REGISTRY, { projects: [], current: null });
  reg.projects = reg.projects.filter((p) => existsSync(p.path));
  return reg;
}

export async function openProject(path) {
  const root = resolve(path);
  if (!existsSync(root) || !(await stat(root)).isDirectory()) throw new Error(`No existe la carpeta ${root}`);
  const reg = await listProjects();
  reg.projects = [{ path: root, name: basename(root), openedAt: new Date().toISOString() }, ...reg.projects.filter((p) => p.path !== root)];
  reg.current = root;
  await writeJson(REGISTRY, reg);
  return root;
}

export async function forgetProject(path) {
  const reg = await listProjects();
  reg.projects = reg.projects.filter((p) => p.path !== resolve(path));
  if (reg.current === resolve(path)) reg.current = null;
  await writeJson(REGISTRY, reg);
}

export async function currentProject(explicit) {
  if (explicit) return resolve(explicit);
  const reg = await listProjects();
  if (!reg.current) throw new Error('No hay proyecto abierto. Abre uno en el constructor o pasa "project".');
  return reg.current;
}

export const readState = () => readJson(STATE, {});
export async function writeState(patch) {
  await writeJson(STATE, { ...(await readState()), ...patch });
}

// ---------- procesos ----------

export function run(cmd, args, cwd, { timeout = 10 * 60_000, env = process.env } = {}) {
  return new Promise((res) => {
    // Sin entrada: un programa que pregunte algo falla en vez de quedarse esperando.
    const child = spawn(cmd, args, { cwd, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), timeout);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', (e) => { clearTimeout(timer); res({ code: -1, out: out + String(e) }); });
    child.on('close', (code) => { clearTimeout(timer); res({ code, out: out.replace(/\x1b\[[0-9;]*m/g, '') }); });
  });
}

const NAME = /^[a-z0-9][a-z0-9._-]*$/i;

// Sitio nuevo: una carpeta con git, el modelo (.builder) y el tema (theme/). template: «blank» o «blank-<plantilla de sitio>».
export async function createProject({ parent, name, template = 'blank' }) {
  if (!NAME.test(name || '')) throw new Error('Nombre no válido (letras, números, . _ -)');
  if (!/^blank(-[a-z]+)?$/.test(template)) throw new Error('Plantilla no válida');
  const dir = resolve(parent, name);
  if (existsSync(dir)) throw new Error(`Ya existe ${dir}`);
  await mkdir(dir, { recursive: true });
  await run('git', ['init', '-q'], dir);
  await initBuilder(dir, { siteTemplate: template.slice(6) || null });
  await openProject(dir);
  return { path: dir };
}

export async function cloneProject({ url, parent }) {
  if (!/^(https:\/\/|git@)[\w.@:/~-]+$/.test(url || '')) throw new Error('URL de git no válida');
  const name = basename(url).replace(/\.git$/, '');
  const dir = resolve(parent, name);
  if (existsSync(dir)) throw new Error(`Ya existe ${dir}`);
  await mkdir(resolve(parent), { recursive: true });
  let r = await run('git', ['clone', '--', url, dir], resolve(parent));
  if (r.code !== 0) throw new Error('git clone falló:\n' + r.out.slice(-2000));
  await openProject(dir);
  return { path: dir };
}

// ---------- archivos (siempre dentro del proyecto) ----------

export function inside(root, path) {
  const abs = resolve(root, path);
  const rel = relative(root, abs);
  if (rel.startsWith('..') || rel.split(sep).includes('node_modules') || rel.split(sep)[0] === '.git') {
    throw new Error(`Ruta fuera del proyecto: ${path}`);
  }
  return abs;
}

export const readProjectFile = (root, path) => readFile(inside(root, path), 'utf8');
export async function writeProjectFile(root, path, content) {
  const abs = inside(root, path);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, content);
  return relative(root, abs);
}

async function walk(dir, exts, out = []) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p, exts, out);
    else if (exts.includes(extname(e.name))) out.push(p);
  }
  return out;
}

export async function listFiles(root, sub = 'theme') {
  const files = await walk(inside(root, sub), ['.css', '.js', '.json', '.html', '.svg']);
  return files.map((f) => relative(root, f)).sort();
}

// ---------- contenido / colecciones ----------

const CONTENT_DIRS = ['src/content', 'src/data'];

export async function listContent(root) {
  const collections = {};
  for (const base of CONTENT_DIRS) {
    const files = await walk(join(root, base), ['.md', '.mdx', '.json', '.yaml', '.yml']);
    for (const f of files) {
      const rel = relative(join(root, base), f);
      const parts = rel.split(sep);
      if (parts.length < 2) continue; // archivos sueltos (p. ej. config.ts) no son entradas
      const name = parts[0];
      (collections[name] ||= { name, dir: join(base, name), entries: [] }).entries.push(relative(root, f));
    }
  }
  return Object.values(collections);
}

// Entradas de una colección para el lienzo: id (como el de Astro: ruta sin extensión), datos y comienzo del texto.
export async function collectionEntries(root, name) {
  const col = (await listContent(root)).find((c) => c.name === name);
  if (!col) return [];
  const out = [];
  for (const file of col.entries) {
    try {
      const e = await readEntry(root, file);
      const id = relative(col.dir, file).replace(/\.[^.]+$/, '').split(sep).join('/').toLowerCase().replace(/\/index$/, '');
      out.push({ id, file, data: e.data, body: (e.body || '').slice(0, 3000) });
    } catch {}
  }
  return out;
}

const FM = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export async function readEntry(root, file) {
  const src = await readProjectFile(root, file);
  const ext = extname(file);
  if (ext === '.json') return { file, data: JSON.parse(src), body: null };
  if (ext === '.yaml' || ext === '.yml') return { file, data: YAML.parse(src) ?? {}, body: null };
  const m = FM.exec(src);
  return { file, data: m ? YAML.parse(m[1]) ?? {} : {}, body: m ? src.slice(m[0].length) : src };
}

export async function saveEntry(root, { file, data, body }) {
  if (!CONTENT_DIRS.some((d) => file.startsWith(d + '/'))) throw new Error('Las entradas viven en src/content o src/data');
  const ext = extname(file);
  let out;
  if (ext === '.json') out = JSON.stringify(data ?? {}, null, 2) + '\n';
  else if (ext === '.yaml' || ext === '.yml') out = YAML.stringify(data ?? {});
  else if (ext === '.md' || ext === '.mdx') out = `---\n${YAML.stringify(data ?? {})}---\n\n${String(body ?? '').replace(/^\n+/, '')}`;
  else throw new Error('Tipo de entrada no admitido');
  await writeProjectFile(root, file, out);
  return { file };
}

export async function newEntry(root, { collection, slug }) {
  if (!NAME.test(slug || '') || !NAME.test(collection || '')) throw new Error('Nombre no válido');
  const cols = await listContent(root);
  const col = cols.find((c) => c.name === collection);
  const dir = col ? col.dir : `src/content/${collection}`;
  const sample = col?.entries.find((e) => /\.mdx?$/.test(e));
  const file = `${dir}/${slug}.md`;
  if (existsSync(join(root, file))) throw new Error('Ya existe esa entrada');
  // Copia las claves de una entrada existente para respetar el esquema de la colección.
  let data = { title: slug };
  if (sample) {
    const s = await readEntry(root, sample);
    const today = new Date().toISOString().slice(0, 10);
    const blank = (v) => (typeof v === 'string' ? (/^\d{4}-\d{2}-\d{2}/.test(v) ? today : '') : Array.isArray(v) ? [] : v);
    data = Object.fromEntries(Object.entries(s.data).map(([k, v]) => [k, blank(v)]));
    if ('title' in data) data.title = slug;
  }
  await saveEntry(root, { file, data, body: 'Escribe aquí.\n' });
  return { file };
}

// ---------- git / publicación ----------

export async function gitStatus(root) {
  if (!existsSync(join(root, '.git'))) return { repo: false };
  const [branch, status, remote] = await Promise.all([
    run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], root),
    run('git', ['status', '--porcelain'], root),
    run('git', ['remote', 'get-url', 'origin'], root),
  ]);
  return {
    repo: true,
    branch: branch.out.trim(),
    changes: status.out.split('\n').filter(Boolean),
    remote: remote.code === 0 ? remote.out.trim() : null,
  };
}

export async function publish(root, { message }) {
  const st = await gitStatus(root);
  if (!st.repo) {
    const r = await run('git', ['init', '-b', 'main'], root);
    if (r.code !== 0) throw new Error(r.out);
  }
  let r = await run('git', ['add', '-A'], root);
  if (r.code !== 0) throw new Error(r.out);
  r = await run('git', ['commit', '-m', message || 'Actualización desde hubspot-builder'], root);
  const committed = r.code === 0;
  const after = await gitStatus(root);
  if (!after.remote) return { committed, pushed: false, note: 'Sin remoto "origin": crea un repositorio en GitHub para publicar.', log: r.out };
  const p = await run('git', ['push', '-u', 'origin', after.branch], root);
  if (p.code !== 0) throw new Error('git push falló:\n' + p.out);
  return { committed, pushed: true, log: (r.out + p.out).slice(-2000) };
}

export async function createGithubRepo(root, { name, isPrivate = true }) {
  if (!NAME.test(name || '')) throw new Error('Nombre no válido');
  const st = await gitStatus(root);
  if (!st.repo) await publish(root, { message: 'Primer commit' });
  else await publish(root, { message: 'Actualización desde hubspot-builder' }).catch(() => {});
  const r = await run('gh', ['repo', 'create', name, isPrivate ? '--private' : '--public', '--source', root, '--remote', 'origin', '--push'], root);
  if (r.code !== 0) throw new Error('gh repo create falló (¿ejecutaste "gh auth login"?):\n' + r.out);
  return { log: r.out.slice(-1500) };
}

// Secciones guardadas: biblioteca personal, compartida entre todos los proyectos.
const SECTIONS_FILE = join(CONFIG_DIR, 'sections.json');
export const listSections = () => readJson(SECTIONS_FILE, []);
export async function saveSection({ name, node }) {
  if (!name || !node?.type) throw new Error('Falta el nombre o el bloque');
  const list = await listSections();
  const item = { id: Date.now().toString(36), name: String(name).slice(0, 80), node };
  list.unshift(item);
  await writeJson(SECTIONS_FILE, list);
  return item;
}
export async function deleteSection({ id }) {
  await writeJson(SECTIONS_FILE, (await listSections()).filter((x) => x.id !== id));
  return { id };
}

