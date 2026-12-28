/* global wireTabs */
const form = document.getElementById('settings');
const showTabOf = wireTabs(form);

browser.getSettings().then(({ homepage, workHomepage, startup, iconsOnly, resizeInMedia, stretchLast, pauseHidden, perPage, hideTopbar, hideHeaders, rememberVisits }) => {
  form.homepage.value = homepage;
  form.workHomepage.value = workHomepage;
  form.startup.value = startup;
  form.iconsOnly.checked = iconsOnly;
  form.resizeInMedia.checked = resizeInMedia;
  form.stretchLast.checked = stretchLast;
  form.pauseHidden.checked = pauseHidden;
  form.perPage.value = perPage;
  form.hideTopbar.checked = hideTopbar;
  form.hideHeaders.checked = hideHeaders;
  form.rememberVisits.checked = rememberVisits;
  form.homepage.select();
});

form.onsubmit = async (e) => {
  e.preventDefault();
  const error = await browser.saveSettings({
    homepage: form.homepage.value,
    workHomepage: form.workHomepage.value,
    startup: form.startup.value,
    iconsOnly: form.iconsOnly.checked,
    resizeInMedia: form.resizeInMedia.checked,
    stretchLast: form.stretchLast.checked,
    pauseHidden: form.pauseHidden.checked,
    perPage: Number(form.perPage.value),
    hideTopbar: form.hideTopbar.checked,
    hideHeaders: form.hideHeaders.checked,
    rememberVisits: form.rememberVisits.checked,
  });
  if (error) {
    document.getElementById('error').textContent = error.message;
    showTabOf(form[error.field]);
    form[error.field].focus();
  } else {
    window.close();
  }
};
// These work at once, without Save.
for (const button of document.querySelectorAll('[data-sites]')) {
  button.onclick = async () => {
    document.getElementById('sitesMessage').textContent = await browser.sites(button.dataset.sites) ?? '';
  };
}
document.getElementById('privateWindow').onclick = () => {
  browser.run('privateWindow');
  window.close();
};
document.getElementById('cancel').onclick = () => window.close();
window.onkeydown = (e) => { if (e.key === 'Escape') window.close(); };
