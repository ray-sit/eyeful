/* global wireGroups */
wireGroups(document.getElementById('groupsForm'), browser.groups, () => window.close())();
window.onkeydown = (e) => { if (e.key === 'Escape') window.close(); };
