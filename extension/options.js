// The settings page that the browser shows for the extension.
import { DEFAULT_SETTINGS, wireSettings } from './settings-form.js';

const form = document.getElementById('settings');
const saved = document.getElementById('saved');
form.querySelector('#cancel').remove(); // there is nothing to close here

const read = async () => ({ ...DEFAULT_SETTINGS, ...(await chrome.storage.local.get('settings')).settings });
const fill = wireSettings(form, async (settings) => {
  await chrome.storage.local.set({ settings }); // the open Eyeful tabs follow this
  saved.textContent = 'Saved.';
});
form.oninput = () => { saved.textContent = ''; };
await fill(await read());
chrome.storage.local.onChanged.addListener(async ({ settings }) => {
  if (settings && !form.contains(document.activeElement)) fill(await read()); // changed in an Eyeful tab
});
