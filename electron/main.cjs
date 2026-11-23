// App de escritorio (macOS): arranca el servidor de hubspot-builder con el Node del sistema y lo abre en una ventana.
const { app, BrowserWindow, shell, dialog, Menu } = require('electron');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');

// La app usa el código de la carpeta del proyecto (anotada al empaquetarla): los cambios se aplican al reiniciarla,
// sin volver a empaquetar. Si esa carpeta ya no existe, usa la copia incluida.
function sourceRoot() {
  try {
    const src = JSON.parse(require('node:fs').readFileSync(path.join(__dirname, 'source.json'), 'utf8')).path;
    if (src && require('node:fs').existsSync(path.join(src, 'bin/cli.mjs')) && require('node:fs').existsSync(path.join(src, 'node_modules'))) return src;
  } catch {}
  return path.join(__dirname, '..');
}
const ROOT = sourceRoot();
let server = null;
let base = null;

// Las apps de macOS no heredan el PATH de la terminal (fnm, nvm, Homebrew…): se lee de una shell de inicio de sesión.
function findNode() {
  const sh = process.env.SHELL || '/bin/zsh';
  try {
    const out = execFileSync(sh, ['-ilc', `echo "__P__$PATH__P__"; node -p '"__N__" + process.execPath + "__N__" + process.versions.node + "__N__"'`], { encoding: 'utf8', timeout: 20000 });
    const p = /__P__(.*)__P__/.exec(out)?.[1];
    const n = /__N__(.*)__N__(.*)__N__/.exec(out);
    if (n) return { node: n[1], version: n[2], env: { ...process.env, PATH: `${path.dirname(n[1])}:${p || process.env.PATH}` } };
  } catch {}
  return null;
}

const older = (a, b) => {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
};

function startServer({ node, env }) {
  return new Promise((resolve, reject) => {
    server = spawn(node, [path.join(ROOT, 'bin/cli.mjs'), '--no-open', '--port=0'], { cwd: ROOT, env });
    let out = '';
    const timer = setTimeout(() => reject(new Error('El servidor no arrancó a tiempo:\n' + out.slice(-1500))), 30000);
    const onData = (d) => {
      out += d;
      const m = /(http:\/\/127\.0\.0\.1:\d+\/)/.exec(out);
      if (m && !base) { clearTimeout(timer); resolve(m[1]); }
    };
    server.stdout.on('data', onData);
    server.stderr.on('data', onData);
    server.on('exit', (code) => {
      clearTimeout(timer);
      if (!base) reject(new Error(`El servidor se cerró (código ${code}):\n${out.slice(-1500)}`));
      else if (!app.isQuitting) { dialog.showErrorBox('hubspot-builder', `El servidor se cerró inesperadamente:\n${out.slice(-1500)}`); app.quit(); }
    });
  });
}

function createWindow() {
  const win = new BrowserWindow({ width: 1440, height: 900, minWidth: 1000, minHeight: 640, title: 'hubspot-builder', backgroundColor: '#111214', show: false });
  // La vista previa y los enlaces externos se abren en el navegador.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(base)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL(base);
}

function openDoc(name) {
  if (!base) return;
  const win = new BrowserWindow({ width: 900, height: 820, title: 'Manual de hubspot-builder' });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.loadURL(base + name);
}

function setMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'hubspot-builder', submenu: [
      { role: 'about', label: 'Acerca de hubspot-builder' },
      { type: 'separator' },
      { label: 'Reiniciar (aplica cambios del código)', accelerator: 'CmdOrCtrl+Shift+R', click: () => { app.relaunch(); app.quit(); } },
      { type: 'separator' },
      { role: 'hide', label: 'Ocultar' }, { role: 'hideOthers', label: 'Ocultar otras' }, { type: 'separator' },
      { role: 'quit', label: 'Salir' },
    ] },
    { role: 'editMenu', label: 'Edición' },
    { role: 'viewMenu', label: 'Ver' },
    { role: 'windowMenu', label: 'Ventana' },
    { role: 'help', label: 'Ayuda', submenu: [
      { label: 'Manual de uso', accelerator: 'CmdOrCtrl+?', click: () => openDoc('manual') },
      { label: 'Documentación técnica', click: () => openDoc('tecnica') },
    ] },
  ]));
}

app.setName('hubspot-builder');
app.whenReady().then(async () => {
  setMenu();
  const found = findNode();
  if (!found) {
    dialog.showErrorBox('hubspot-builder', 'No se encontró Node.js. Instala Node 22.23.4 o superior (por ejemplo con fnm) y vuelve a abrir la app.');
    return app.quit();
  }
  if (older(found.version, '22.23.4')) {
    dialog.showMessageBoxSync({ type: 'warning', message: `Tienes Node ${found.version}`, detail: 'Se recomienda Node 22 o superior.' });
  }
  try {
    base = await startServer(found);
  } catch (e) {
    dialog.showErrorBox('hubspot-builder', e.message);
    return app.quit();
  }
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { app.isQuitting = true; server?.kill('SIGTERM'); });
