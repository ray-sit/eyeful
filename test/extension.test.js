import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

// The extension can only load files from its own folder, so these are copies.
test('shared files match the desktop app', () => {
  for (const file of ['layout.js', 'address.js', 'popups.js', 'groups.js']) {
    const body = (path) => readFileSync(path, 'utf8')
      .replace(/^(?:const|import) \{ isWebUrl \}.*$/m, 'IMPORT')
      .replace(/^(module\.exports =|export) \{/m, 'EXPORT {');
    expect(body(`extension/${file}`)).toBe(body(`src/${file}`));
  }
  // The app loads this one as a plain script, which has no export.
  const form = readFileSync('src/ui/groups-form.js', 'utf8').replace('/* exported wireGroups */\n', '');
  expect(readFileSync('extension/groups-form.js', 'utf8')).toBe(`${form}\nexport { wireGroups };\n`);
});

test('the app and the extension have the same version', () => {
  const version = (path) => JSON.parse(readFileSync(path, 'utf8')).version;
  expect(version('extension/manifest.json')).toBe(version('package.json'));
});
