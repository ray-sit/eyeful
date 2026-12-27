const form = document.getElementById('settings');

browser.getSettings().then(({ homepage, workHomepage, startup, iconsOnly, resizeInMedia, pauseHidden, perPage, hideTopbar, hideHeaders }) => {
  form.homepage.value = homepage;
  form.workHomepage.value = workHomepage;
  form.startup.value = startup;
  form.iconsOnly.checked = iconsOnly;
  form.resizeInMedia.checked = resizeInMedia;
  form.pauseHidden.checked = pauseHidden;
  form.perPage.value = perPage;
  form.hideTopbar.checked = hideTopbar;
  form.hideHeaders.checked = hideHeaders;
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
    pauseHidden: form.pauseHidden.checked,
    perPage: Number(form.perPage.value),
    hideTopbar: form.hideTopbar.checked,
    hideHeaders: form.hideHeaders.checked,
  });
  if (error) {
    document.getElementById('error').textContent = error.message;
    form[error.field].focus();
  } else {
    window.close();
  }
};
document.getElementById('cancel').onclick = () => window.close();
window.onkeydown = (e) => { if (e.key === 'Escape') window.close(); };
