const form = document.getElementById('settings');

browser.getSettings().then(({ homepage, startup, iconsOnly, resizeInMedia }) => {
  form.homepage.value = homepage;
  form.startup.value = startup;
  form.iconsOnly.checked = iconsOnly;
  form.resizeInMedia.checked = resizeInMedia;
  form.homepage.select();
});

form.onsubmit = async (e) => {
  e.preventDefault();
  const error = await browser.saveSettings({
    homepage: form.homepage.value,
    startup: form.startup.value,
    iconsOnly: form.iconsOnly.checked,
    resizeInMedia: form.resizeInMedia.checked,
  });
  if (error) {
    document.getElementById('error').textContent = error;
    form.homepage.focus();
  } else {
    window.close();
  }
};
document.getElementById('cancel').onclick = () => window.close();
window.onkeydown = (e) => { if (e.key === 'Escape') window.close(); };
