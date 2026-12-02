/* ============================================================
 * GeoPWA — build.mjs
 * Build sin bundler (app vanilla):
 *  1) Genera iconos PNG desde los SVG (sharp) en icons/.
 *  2) Valida manifest.json y archivos referenciados.
 *  3) Copia el app shell + icons/ a dist/ listo para host estático.
 * ============================================================ */
import { readFile, mkdir, copyFile, access, rm, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, 'dist');
const ICONS_DIR = join(ROOT, 'icons');
const SCREENSHOTS_DIR = join(ROOT, 'screenshots');

const APP_SHELL = [
  'index.html',
  'styles.css',
  'app.js',
  'manifest.json',
  'sw.js',
  'README.md',
];

/* Iconos PNG a generar desde los SVG base */
const ICONS = [
  { from: 'icon.svg', to: 'icon-96.png', size: 96, maskable: false },
  { from: 'icon.svg', to: 'icon-192.png', size: 192, maskable: false },
  { from: 'icon.svg', to: 'icon-512.png', size: 512, maskable: false },
  { from: 'icon-maskable.svg', to: 'icon-maskable-512.png', size: 512, maskable: true },
  { from: 'icon.svg', to: 'apple-touch-icon.png', size: 180, maskable: false },
];

const log = (m) => console.log(`\x1b[36m[build]\x1b[0m ${m}`);
const ok = (m) => console.log(`\x1b[32m  ✓\x1b[0m ${m}`);
const fail = (m) => { console.error(`\x1b[31m  ✗ ${m}\x1b[0m`); process.exitCode = 1; };

async function exists(p) {
  try { await access(join(ROOT, p)); return true; } catch { return false; }
}

async function generateIcons() {
  log('Generando iconos PNG en icons/…');
  await mkdir(ICONS_DIR, { recursive: true });
  for (const ic of ICONS) {
    let img = sharp(join(ICONS_DIR, ic.from)).resize(ic.size, ic.size);
    if (ic.maskable) img = img.flatten({ background: '#1a1b26' });
    await img.png().toFile(join(ICONS_DIR, ic.to));
    ok(`${ic.to} (${ic.size}x${ic.size}${ic.maskable ? ', maskable' : ''})`);
  }
}

async function validateManifest() {
  log('Validando manifest.json…');
  const raw = await readFile(join(ROOT, 'manifest.json'), 'utf8');
  let m;
  try { m = JSON.parse(raw); } catch (e) { fail(`JSON inválido: ${e.message}`); return; }

  for (const k of ['name', 'short_name', 'start_url', 'display', 'icons']) {
    if (!m[k]) fail(`Falta el campo requerido "${k}"`);
  }
  if (m.display !== 'standalone') fail('display debería ser "standalone"');
  if (!Array.isArray(m.icons) || m.icons.length === 0) fail('icons vacío');

  for (const icon of m.icons || []) {
    const p = icon.src.replace(/^\.?\//, '');
    if (await exists(p)) ok(`icono ${icon.src} (${icon.sizes}, ${icon.purpose || 'any'})`);
    else fail(`icono no existe: ${icon.src}`);
  }
  for (const shortcut of m.shortcuts || []) {
    for (const icon of shortcut.icons || []) {
      const p = icon.src.replace(/^\.?\//, '');
      if (await exists(p)) ok(`icono de acceso directo ${icon.src} (${icon.sizes})`);
      else fail(`icono de acceso directo no existe: ${icon.src}`);
    }
  }
  for (const screenshot of m.screenshots || []) {
    const p = screenshot.src.replace(/^\.?\//, '');
    if (await exists(p)) ok(`captura ${screenshot.src} (${screenshot.sizes}${screenshot.form_factor ? `, ${screenshot.form_factor}` : ''})`);
    else fail(`captura no existe: ${screenshot.src}`);
  }
  if (!m.screenshots || !m.screenshots.some((screenshot) => screenshot.form_factor === 'wide')) {
    fail('Añade al menos una captura con form_factor "wide"');
  }
  if (!m.screenshots || !m.screenshots.some((screenshot) => screenshot.form_factor !== 'wide')) {
    fail('Añade al menos una captura sin form_factor wide');
  }
  if (!process.exitCode) ok('manifest.json válido');
}

async function checkShell() {
  log('Verificando app shell…');
  for (const f of APP_SHELL) {
    if (await exists(f)) ok(f); else fail(`falta ${f}`);
  }
}

async function copyShell() {
  log('Copiando a dist/…');
  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  for (const f of APP_SHELL) {
    if (await exists(f)) await copyFile(join(ROOT, f), join(DIST, f));
  }
  if (existsSync(ICONS_DIR)) await cp(ICONS_DIR, join(DIST, 'icons'), { recursive: true });
  if (existsSync(SCREENSHOTS_DIR)) await cp(SCREENSHOTS_DIR, join(DIST, 'screenshots'), { recursive: true });
  ok('dist/ listo');
}

async function main() {
  console.log('\n\x1b[1mGeoPWA build\x1b[0m\n');
  await generateIcons();
  await validateManifest();
  await checkShell();
  if (process.exitCode) { fail('Build fallido. Corrige los errores anteriores.'); return; }
  await copyShell();
  console.log('\n\x1b[32m✓ Build completado en dist/\x1b[0m\n');
}

main();