// Starts the packaged app with an empty profile and checks that it opens a page.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const opened = Promise.withResolvers();
const server = Bun.serve({
  port: 0,
  fetch() {
    opened.resolve('opened a page');
    return new Response('<title>It works</title>', { headers: { 'content-type': 'text/html' } });
  },
});

const profile = mkdtempSync(join(tmpdir(), 'eyeful-smoke-'));
writeFileSync(join(profile, 'state.json'), JSON.stringify({
  settings: { homepage: server.url.href, startup: 'new' }, panes: [],
}));

const exe = join(import.meta.dir, '..', 'dist', 'Eyeful-win32-x64', 'Eyeful.exe');
const app = Bun.spawn([exe, `--user-data-dir=${profile}`], { stdout: 'inherit', stderr: 'inherit' });
const result = await Promise.race([
  opened.promise,
  app.exited.then((code) => `exited early with code ${code}`),
  Bun.sleep(45_000).then(() => 'did not open a page within 45 seconds'),
]);

if (app.exitCode === null) Bun.spawnSync(['taskkill', '/PID', String(app.pid), '/T', '/F']);
console.log(`Eyeful ${result}`);
process.exit(result === 'opened a page' ? 0 : 1);
