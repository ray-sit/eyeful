browser.onState((state) => document.documentElement.classList.toggle('work', state.mode === 'work'));
