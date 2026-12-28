// Connects to a TV, and says why a page could not be opened there.
import { connectTv, PROBLEMS, readTv, sendToTv, toTvAddress } from './tv.js';

const byId = (id) => document.getElementById(id);
const [address, code] = [byId('address'), byId('code')];
let { tvWaiting: waiting } = await chrome.storage.session.get('tvWaiting'); // { url, problem }
await chrome.storage.session.remove('tvWaiting');

/** Shows the number's field only when it is needed. */
function draw(tv, problem) {
  byId('codePart').hidden = Boolean(tv) && !['key', 'code'].includes(problem);
  byId('how').hidden = byId('codePart').hidden;
  byId('forget').hidden = !tv;
  byId('go').textContent = waiting ? (byId('codePart').hidden ? 'Try again' : 'Connect and open') : tv ? 'Check the connection' : 'Connect';
  byId('error').textContent = PROBLEMS[problem] ?? '';
}

byId('tv').onsubmit = async (e) => {
  e.preventDefault();
  byId('done').textContent = '';
  const to = toTvAddress(address.value);
  if (!to) {
    byId('error').textContent = 'Enter the address as the TV shows it, such as 192.168.1.20:8765.';
    return address.focus();
  }
  byId('error').textContent = '';
  byId('go').disabled = true;
  try {
    await connectTv(to, byId('codePart').hidden ? '' : code.value.trim());
    if (waiting) await sendToTv(waiting.url);
    byId('done').textContent = waiting ? 'It is open on your TV.' : 'Connected. Right-click a page, link or video, then choose Open in Eyeful and On your TV.';
    waiting = null;
    code.value = '';
    draw(await readTv());
  } catch (err) {
    draw(await readTv(), err.message);
    byId('error').textContent = PROBLEMS[err.message] ?? 'Something went wrong. Try again.';
    if (!byId('codePart').hidden) code.focus();
  }
  byId('go').disabled = false;
};
byId('forget').onclick = async () => {
  await chrome.storage.local.remove('tv');
  draw();
  byId('done').textContent = 'This browser is disconnected.';
};

const tv = await readTv();
address.value = tv?.address ?? '';
draw(tv, waiting?.problem);
(tv && !byId('codePart').hidden ? code : address).focus();
