import test, { before, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BUILD_DIR = path.join(ROOT, '.demo-build');
const BUILD_LIMIT_MS = 5 * 60_000;

const BUILDS = {
  demo: 'production,demo',
  normal: 'production',
  web: 'production,web',
};
const REAL_BUILDS = ['normal', 'web'];

const POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; media-src 'self'; connect-src 'self'; " +
  "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/** Todos los valores que captura el patrón. Sin ninguno falla: buscar nada pasaría siempre. */
function extract(files, pattern) {
  const values = files.flatMap((file) => {
    const found = [...read(file).matchAll(pattern)].map((match) => match[1]);
    assert.ok(found.length > 0, `No se pudo leer ${pattern} en ${file}`);
    return found;
  });
  return [...new Set(values)];
}

function supabaseTexts() {
  const files = fs
    .readdirSync(path.join(ROOT, 'src/environments'))
    .filter((name) => name.endsWith('.ts'))
    .map((name) => `src/environments/${name}`);
  assert.ok(files.length >= 2, 'Faltan los entornos de la app');
  const hosts = extract(files, /supabaseUrl:\s*'([^']+)'/g).map((url) => new URL(url).host);
  const keys = extract(files, /supabasePublishableKey:\s*'([^']+)'/g);
  return [...new Set([...hosts, ...hosts.map((host) => host.split('.')[0]), ...keys])];
}

function demoTexts() {
  const seeds = ['src/demo/demo-seed-baby-shower.ts', 'src/demo/demo-seed-birthday.ts'];
  return [
    ...extract(['src/demo/identity.ts'], /DEMO_ORIGIN = 'https:\/\/([^']+)'/g),
    ...extract(['src/demo/identity.ts'], /(?:email|password): '([^']+)'/g),
    ...extract(['src/demo/store.ts'], /STORAGE_KEY = '([^']+)'/g),
    ...extract(['src/demo/server.ts'], /code: '(DEMO_[A-Z_]+)'/g),
    ...extract(seeds, /events: \[\s*\{[^}]*?\bname: '([^']+)'/g),
    ...extract(seeds, /venue_name: '([^']+)'/g),
    ...extract(['src/demo/web/index.html'], /<title>([^<]+)<\/title>/g),
    ...extract(['src/demo/app/app.component.html'], /class="demo-strip__text">([^<]+)</g),
    ...extract(['src/demo/app/login.page.html'], /^\s*(Entrar como organizador)$/gm),
    ...extract(['src/demo/app/environment.demo.ts'], /guestLinkNote: '([^']+)'/g),
    ...extract(['src/demo/app/message-share.service.ts'], /subHeader: `([^`$]+?) \$/g),
  ];
}

function build(name) {
  const output = path.join(BUILD_DIR, name);
  fs.rmSync(output, { recursive: true, force: true });
  const result = spawnSync(
    process.execPath,
    [
      'node_modules/@angular/cli/bin/ng.js',
      'build',
      '--configuration',
      BUILDS[name],
      '--output-path',
      output,
      '--stats-json',
      '--progress',
      'false',
    ],
    {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: BUILD_LIMIT_MS,
      env: { ...process.env, NG_CLI_ANALYTICS: 'false' },
    },
  );
  assert.equal(
    result.status,
    0,
    `Falló la compilación ${BUILDS[name]}: ${result.error ?? ''}\n${result.stdout}\n${result.stderr}`,
  );
  const files = fs
    .readdirSync(output, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .map((file) => ({
      name: path.relative(output, file).replaceAll('\\', '/'),
      content: fs.readFileSync(file),
    }));
  const stats = files.find((file) => file.name === 'browser-stats.json');
  assert.ok(stats, `La compilación ${name} no dejó la lista de archivos de entrada`);
  assert.ok(
    files.some((file) => /^browser\/main-.+\.js$/.test(file.name)),
    `La compilación ${name} no dejó el código de la app`,
  );
  const inputs = Object.entries(JSON.parse(stats.content.toString('utf8')).inputs).map(
    ([file, { imports }]) => ({
      file: file.replaceAll('\\', '/'),
      imports: imports.map((item) => item.path.replaceAll('\\', '/')),
    }),
  );
  assert.ok(
    inputs.some(({ file }) => file === 'src/main.ts'),
    `La lista de entradas de ${name} no tiene src/main.ts`,
  );
  return { files, inputs };
}

const filesWith = ({ files }, text) =>
  files.filter(({ content }) => content.includes(text)).map(({ name }) => name);

const generated = ({ files }, name) => {
  const file = files.find((item) => item.name === `browser/${name}`);
  assert.ok(file, `No se generó ${name}`);
  return file.content.toString('utf8');
};

const isDemoFile = (file) => file.includes('src/demo/');

describe('La demo y la app real no se mezclan', () => {
  const builds = {};

  before(() => {
    for (const name of Object.keys(BUILDS)) {
      builds[name] = build(name);
    }
  });

  test('la demo no tiene la dirección ni la clave de Supabase', () => {
    for (const text of supabaseTexts()) {
      assert.deepEqual(filesWith(builds.demo, text), [], `La demo tiene "${text}"`);
      // Si la app real tampoco lo tuviera, esta búsqueda no probaría nada.
      for (const name of REAL_BUILDS) {
        assert.notDeepEqual(filesWith(builds[name], text), [], `${name} no tiene "${text}"`);
      }
    }
  });

  test('la demo no compila los entornos ni el cliente de la app real', () => {
    // Angular deja el nombre del archivo reemplazado en la lista: lo que cambia es su contenido, y
    // solo los reemplazos importan algo de `src/demo`.
    const suspects = ({ inputs }) =>
      inputs.filter(({ file }) =>
        /src\/environments\/|src\/app\/core\/supabase\/supabase\.service\.ts/.test(file),
      );
    const real = suspects(builds.demo).filter(({ imports }) => !imports.some(isDemoFile));
    assert.deepEqual(real, []);
    for (const name of REAL_BUILDS) {
      assert.equal(suspects(builds[name]).length, 2, `${name} no usa los archivos de siempre`);
    }
  });

  test('la app real no compila ningún archivo de la demo', () => {
    assert.ok(builds.demo.inputs.some(({ file }) => isDemoFile(file)));
    for (const name of REAL_BUILDS) {
      const mixed = builds[name].inputs.filter(
        ({ file, imports }) => isDemoFile(file) || imports.some(isDemoFile),
      );
      assert.deepEqual(mixed, [], `${name} compila archivos de la demo`);
    }
  });

  test('la app real no tiene textos de la demo', () => {
    for (const text of demoTexts()) {
      assert.notDeepEqual(filesWith(builds.demo, text), [], `La demo no tiene "${text}"`);
      for (const name of REAL_BUILDS) {
        assert.deepEqual(filesWith(builds[name], text), [], `${name} tiene "${text}"`);
      }
    }
  });

  test('la página de la demo cumple su propia política de contenido', () => {
    const html = generated(builds.demo, 'index.html');
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
    assert.ok(scripts.length > 0);
    for (const [tag, code] of scripts) {
      assert.match(tag, /^<script\b[^>]*\ssrc="[^":]+"/i);
      assert.equal(code.trim(), '');
    }
    assert.doesNotMatch(html, /<[^>]+\son\w+\s*=/i);
  });

  test('la demo no nombra el sitio real', () => {
    const [url] = extract(['src/environments/environment.prod.ts'], /guestBaseUrl:\s*'([^']+)'/g);
    const { host } = new URL(url);
    assert.deepEqual(filesWith(builds.demo, host), []);
    assert.notDeepEqual(filesWith(builds.web, host), []);
    assert.doesNotMatch(generated(builds.demo, 'index.html'), /og:(url|image)/);
  });

  test('la demo se publica con sus encabezados y sin los archivos del sitio real', () => {
    const general = generated(builds.demo, '_headers').split(/\r?\n\r?\n/)[0].split(/\r?\n/);
    assert.equal(general[0], '/*');
    assert.deepEqual(
      general.filter((line) => /Content-Security-Policy/i.test(line)),
      [`  Content-Security-Policy: ${POLICY}`],
    );
    assert.ok(general.includes('  X-Robots-Tag: noindex, nofollow'));
    assert.equal(generated(builds.demo, 'robots.txt'), read('src/web/robots.txt'));
    const names = builds.demo.files.map(({ name }) => name);
    assert.ok(names.some((name) => name.startsWith('browser/assets/video/')));
    assert.deepEqual(names.filter((name) => /_routes\.json|assets\/og\//.test(name)), []);
    assert.ok(builds.web.files.some(({ name }) => name === 'browser/_routes.json'));
  });
});

test('la demo no se escribe en www, de donde sale el APK', () => {
  const { options, configurations } = JSON.parse(read('angular.json')).projects.app.architect.build;
  assert.deepEqual(configurations.demo.outputPath, { base: 'www-demo', browser: '' });
  assert.deepEqual(options.outputPath, { base: 'www', browser: '' });
});
