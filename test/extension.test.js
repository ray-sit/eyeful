import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

// The extension can only load files from its own folder, so these are copies.
test('shared files match the desktop app', () => {
  for (const file of ['layout.js', 'address.js', 'popups.js', 'groups.js', 'tree.js', 'suggest.js']) {
    const body = (path) => readFileSync(path, 'utf8')
      .replace(/^(?:const|import) (\{ [\w, ]+ \}) .*'\.\/(\w+)(?:\.js)?'\)?;$/gm, 'IMPORT $1 $2')
      .replace(/^(module\.exports =|export) \{/m, 'EXPORT {');
    expect(body(`extension/${file}`)).toBe(body(`src/${file}`));
  }
  // The app loads these as plain scripts, which have no export.
  for (const [file, name] of [['groups-form.js', 'wireGroups'], ['dividers.js', 'wireDividers'], ['panel.js', 'wirePanel'], ['tools.js', 'wireTools'], ['drag.js', 'wireDrag'],
    ['suggestions.js', 'wireSuggestions'], ['suggestion-rows.js', 'drawRows'], ['layout-menu.js', 'wireLayoutMenu'], ['more-button.js', 'drawMore'],
    ['peek.js', 'drawPeek'], ['badge.js', 'drawBadge'], ['tabs.js', 'wireTabs']]) {
    const script = readFileSync(`src/ui/${file}`, 'utf8').replace(`/* exported ${name} */\n`, '');
    expect(readFileSync(`extension/${file}`, 'utf8')).toBe(`${script}\nexport { ${name} };\n`);
  }
});

test('the TV remote reads addresses like the extension', () => {
  const read = (path) => readFileSync(path, 'utf8');
  expect(read('tv/app/src/main/assets/remote/address.js')).toBe(read('extension/address.js'));
});

test('panes scroll together in the same way in both', () => {
  const body = (path) => readFileSync(path, 'utf8').match(/^( *)function syncScrolling[\s\S]*?^\1\}$/m)[0].replace(/^ +/gm, '');
  expect(body('extension/pane-shim.js')).toBe(body('src/pane-preload.js'));
});

test('the app and the extension have the same version', () => {
  const version = (path) => JSON.parse(readFileSync(path, 'utf8')).version;
  expect(version('extension/manifest.json')).toBe(version('package.json'));
});
