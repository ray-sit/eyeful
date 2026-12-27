// Builds the Windows app into dist/. With --zip, also writes the files for a release into release/.
import { packager } from '@electron/packager';
import { $ } from 'bun';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
process.chdir(root);
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

let electronExe;
const [folder] = await packager({
  dir: root,
  out: 'dist',
  platform: 'win32',
  arch: 'x64',
  overwrite: true,
  asar: true,
  // The app has no runtime dependencies, so only its own source goes in.
  ignore: (path) => path !== '' && !/^\/(package\.json|src)(\/|$)/.test(path),
  afterExtract: [({ buildPath }) => { electronExe = readFileSync(join(buildPath, 'electron.exe')); }],
});

// The packager stamps our name and icon into the exe. That makes every build a program Windows has
// never seen, which Smart App Control blocks, so put Electron's own file back.
writeFileSync(join(folder, 'Eyeful.exe'), electronExe);
copyFileSync('LICENSE', join(folder, 'LICENSE.eyeful.txt'));
console.log(`Built ${folder}`);

if (process.argv.includes('--zip')) {
  const section = readFileSync('CHANGELOG.md', 'utf8').split(/^## /m).find((part) => part.startsWith(`${version} `));
  if (!section) throw new Error(`CHANGELOG.md has no section for ${version}.`);
  rmSync('release', { recursive: true, force: true });
  mkdirSync('release');
  const app = `Eyeful-${version}-windows-x64.zip`;
  const extension = `Eyeful-${version}-extension.zip`;
  // Windows' own tar can write zip files; the one that comes with Git cannot.
  const tar = join(process.env.SystemRoot, 'System32', 'tar.exe');
  await $`${tar} -a -c -f release/${app} -C dist Eyeful-win32-x64`;
  // Name each file: with '.' they are stored as ./manifest.json, which the Chrome Web Store does not find.
  await $`${tar} -a -c -f release/${extension} -C extension ${readdirSync('extension')} -C .. LICENSE`;
  const sums = [app, extension].map((name) => (
    `${new Bun.CryptoHasher('sha256').update(readFileSync(join('release', name))).digest('hex')}  ${name}\n`
  ));
  writeFileSync(join('release', 'SHA256SUMS.txt'), sums.join(''));
  writeFileSync(join('release', 'NOTES.md'), section.slice(section.indexOf('\n')).trim());
  console.log(sums.join(''));
}
