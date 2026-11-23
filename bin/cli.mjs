#!/usr/bin/env node
// hubspot-builder            → abre el constructor en el navegador
// hubspot-builder <ruta>     → lo abre con ese proyecto
// hubspot-builder mcp        → servidor MCP por stdio (para Claude Code)
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);

if (args[0] === 'mcp') {
  const { startMcp } = await import('../src/mcp.mjs');
  await startMcp();
} else {
  const { startServer } = await import('../src/server.mjs');
  const { openProject } = await import('../src/project.mjs');
  const portArg = args.find((a) => a.startsWith('--port='));
  const path = args.find((a) => !a.startsWith('--'));
  if (path) await openProject(path);
  const { url } = await startServer({ port: portArg ? Number(portArg.slice(7)) : 4329 });
  console.log(`hubspot-builder en ${url}  (Ctrl+C para salir)`);
  // Al cerrar, que se ejecuten los avisos de salida.
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(0));
  if (!args.includes('--no-open')) spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
}
