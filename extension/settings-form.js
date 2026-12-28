import { toAddress } from './address.js';
import { openPrivate } from './private.js';
import { wireTabs } from './tabs.js';

const DEFAULT_SETTINGS = {
  homepage: 'https://www.youtube.com/',
  workHomepage: 'https://www.google.com/',
  startup: 'last', // or 'new'
  iconsOnly: false,
  resizeInMedia: false,
  stretchLast: false, // the last row of Auto, if it has fewer panes
  pauseHidden: true, // only in the Media mode
  perPage: 0, // panes on each page of the Focus panel; 0 is as many as fit
  hideTopbar: false, // until the mouse is at the top edge; full screen always does
  hideHeaders: false, // the same for the address bars of the panes
};
const OPTIONAL = { suggestHistory: 'history', shareCookies: 'cookies' }; // settings that are a permission

/** The form is written once, in the options page, and also used in the Eyeful tab. */
async function loadSettingsForm() {
  const page = await (await fetch('options.html')).text();
  return document.adoptNode(new DOMParser().parseFromString(page, 'text/html').getElementById('settings'));
}

/** Makes the form work. `save(settings)` is called with what the user chose. Returns a function that fills it in. */
function wireSettings(form, save) {
  const error = form.querySelector('#error');
  const showTabOf = wireTabs(form);
  const drawOptional = async () => {
    for (const [field, name] of Object.entries(OPTIONAL)) {
      form[field].checked = await chrome.permissions.contains({ permissions: [name] });
    }
  };

  form.querySelector('#privateWindow').onclick = openPrivate;
  form.querySelector('#connectTv').onclick = () => chrome.tabs.create({ url: 'tv.html' });

  form.onsubmit = async (e) => {
    e.preventDefault();
    error.textContent = '';
    const [homepage, workHomepage] = [form.homepage, form.workHomepage].map((field) => toAddress(field.value));
    if (!homepage || !workHomepage) {
      error.textContent = 'Enter a web address, such as youtube.com.';
      const field = form[homepage ? 'workHomepage' : 'homepage'];
      showTabOf(field);
      field.focus();
      return;
    }
    // First, because the browser only shows its question in direct response to a click.
    const names = (on) => Object.keys(OPTIONAL).filter((field) => form[field].checked === on).map((field) => OPTIONAL[field]);
    const [wanted, unwanted] = [names(true), names(false)];
    if (wanted.length && !await chrome.permissions.request({ permissions: wanted })) {
      await drawOptional();
      error.textContent = 'Your browser did not give Eyeful that permission.';
      return;
    }
    if (unwanted.length) await chrome.permissions.remove({ permissions: unwanted });
    await save({
      homepage,
      workHomepage,
      startup: form.startup.value,
      iconsOnly: form.iconsOnly.checked,
      resizeInMedia: form.resizeInMedia.checked,
      stretchLast: form.stretchLast.checked,
      pauseHidden: form.pauseHidden.checked,
      perPage: Number(form.perPage.value),
      hideTopbar: form.hideTopbar.checked,
      hideHeaders: form.hideHeaders.checked,
    });
  };

  return async (settings) => {
    await drawOptional();
    for (const field of ['homepage', 'workHomepage', 'startup', 'perPage']) form[field].value = settings[field];
    for (const field of ['iconsOnly', 'resizeInMedia', 'stretchLast', 'pauseHidden', 'hideTopbar', 'hideHeaders']) form[field].checked = settings[field];
    error.textContent = '';
  };
}

export { DEFAULT_SETTINGS, loadSettingsForm, wireSettings };
