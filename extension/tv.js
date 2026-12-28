// Eyeful on an Android TV in the same network. It is asked in the same way as by its own web page, which is for phones.

/** The connected TV: { address, key }. */
const readTv = async () => (await chrome.storage.local.get('tv')).tv;

/** The address as the TV shows it, with or without http:// and the port. Null if it is not one. */
function toTvAddress(text) {
  const [, ip, port = '8765'] = /^(?:http:\/\/)?((?:\d{1,3}\.){3}\d{1,3})(?::(\d{1,5}))?(?:\/.*)?$/i.exec(text.trim()) ?? [];
  return ip && URL.canParse(`http://${ip}:${port}`) ? `${ip}:${port}` : null;
}

/** Returns the answer, or throws an error whose message is a key of PROBLEMS. */
async function ask({ address, key }, path, body) {
  let answer;
  try {
    answer = await fetch(`http://${address}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      body: body && JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(path.includes('since') ? 25_000 : 8000),
    });
  } catch {
    throw new Error('away');
  }
  if (!answer.ok) throw new Error(answer.status === 401 ? 'key' : answer.status === 403 ? 'code' : 'away');
  return answer.json().catch(() => { throw new Error('away'); }); // something else has this address now
}

const PROBLEMS = {
  away: 'The TV did not answer. Check that Eyeful is open on the TV, that the address is right, and that both are on the same network. A VPN on this computer can also block it.',
  key: 'Enter the number that the TV shows.',
  code: 'The TV did not accept that. Check the number, and keep it on the TV’s screen while you connect.',
  full: 'The TV has no room for another pane. Close one there, then try again.',
};

/** Connects with the number on the TV, or without one if the TV knows this browser already. */
async function connectTv(address, code) {
  const known = await readTv();
  const key = code ? (await ask({ address }, 'pair', { code })).key : known?.key;
  if (!key) throw new Error('key');
  await ask({ address, key }, 'state');
  await chrome.storage.local.set({ tv: { address, key } });
}

/** Opens a page in a new pane on the TV, which gets the sound. Waits until the pane is there, as a slow TV can be busy. */
async function sendToTv(url) {
  const tv = await readTv();
  if (!tv) throw new Error('key');
  const { max, ...before } = await ask(tv, 'state');
  let { panes, version } = before;
  if (panes.length >= max) throw new Error('full');
  const newest = Math.max(0, ...panes.map(({ id }) => id));
  await ask(tv, 'command', { do: 'add', url, hear: true });
  const end = Date.now() + 15_000;
  while (!panes.some(({ id }) => id > newest)) {
    if (Date.now() > end) throw new Error(panes.length >= max ? 'full' : 'away');
    ({ panes, version } = await ask(tv, `state?since=${version}`)); // answers when something changes
  }
}

export { connectTv, PROBLEMS, readTv, sendToTv, toTvAddress };
