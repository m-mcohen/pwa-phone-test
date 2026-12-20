// Throwaway phone test: alerts (web push), where links open, storage separation, passkeys.
const VERSION = '2026-12-20.1';
const VAPID_PUBLIC = 'BFDQqZRGg1JnL7pJH6E0imPtN_X0n6IsUC0hDMOkHcX4W3P2rpKU_hE290M_v8oxVkbRdia2svhF3mJq9A5pFr4';
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (ms) => new Date(ms).toLocaleString([], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });

function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
const MODE = isInstalled() ? 'Home Screen app' : 'web browser';

// 1. Mode and storage marker
function showMode() {
  const via = new URLSearchParams(location.search).get('via');
  $('mode').innerHTML = `Open in: <strong>${MODE}</strong>` + (via ? ` (reached from a ${esc(via)})` : '');
  let marker = null;
  try { marker = JSON.parse(localStorage.getItem('pt-marker')); } catch (e) {}
  if (!marker) {
    marker = { setAt: Date.now(), mode: MODE };
    localStorage.setItem('pt-marker', JSON.stringify(marker));
    $('marker').textContent = `First visit in this ${MODE}. A test "signed in" marker was just saved here.`;
  } else {
    const days = ((Date.now() - marker.setAt) / 86400000).toFixed(1);
    $('marker').textContent = `Test "signed in" marker found: saved ${fmt(marker.setAt)} in the ${marker.mode} (${days} days ago). Still signed in.`;
  }
}

// 2. Push
function urlB64ToUint8Array(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}
let subPayload = '';
async function enablePush() {
  const status = $('pushStatus');
  const label = $('label').value.trim();
  if (!label) { status.innerHTML = '<span class="bad">Type a name for this phone first.</span>'; return; }
  localStorage.setItem('pt-label', label);
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    status.innerHTML = '<span class="bad">Alerts are not available here.</span> On iPhone: tap Share, then "Add to Home Screen", then open the page from the new icon and try again.';
    return;
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { status.innerHTML = `<span class="bad">Alerts were not allowed (${esc(perm)}).</span>`; return; }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC) });
    subPayload = JSON.stringify({ label, mode: MODE, ua: navigator.userAgent, subscription: sub.toJSON() });
    $('subJson').textContent = subPayload;
    $('subBox').hidden = false;
    status.innerHTML = '<span class="ok">Alerts are on.</span> Now send the code below to Michael.';
  } catch (e) {
    status.innerHTML = `<span class="bad">Could not turn on alerts:</span> ${esc(e.name)}: ${esc(e.message)}`;
  }
}
async function shareText(title, text) {
  if (navigator.share) {
    try { await navigator.share({ title, text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  await navigator.clipboard.writeText(text);
  alertBox('Copied. Paste it into a message to Michael.');
}
function alertBox(msg) { $('pushStatus').textContent = msg; }

// 3. Log (written by the service worker into IndexedDB)
function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('pt', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('log', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function readLog() {
  const db = await openDb();
  return new Promise((res) => {
    const out = [];
    const c = db.transaction('log').objectStore('log').openCursor();
    c.onsuccess = () => { const cur = c.result; if (cur) { out.push(cur.value); cur.continue(); } else res(out.sort((a, b) => b.sentAt - a.sentAt)); };
  });
}
async function showLog() {
  const rows = await readLog();
  $('logEmpty').hidden = rows.length > 0;
  $('log').innerHTML = rows.map((r) => {
    const late = Math.round((r.receivedAt - r.sentAt) / 1000);
    const lateTxt = late < 120 ? `${late} s` : `${Math.round(late / 60)} min`;
    return `<tr><td>${fmt(r.sentAt)}</td><td>${fmt(r.receivedAt)}</td><td>${lateTxt}</td><td>${r.clickedAt ? fmt(r.clickedAt) : ''}</td></tr>`;
  }).join('');
  return rows;
}
async function shareLog() {
  const rows = await readLog();
  const label = localStorage.getItem('pt-label') || '(unnamed phone)';
  const lines = rows.map((r) => `${r.id} sent ${new Date(r.sentAt).toISOString()} arrived ${new Date(r.receivedAt).toISOString()} late ${Math.round((r.receivedAt - r.sentAt) / 1000)}s${r.clickedAt ? ' tapped ' + new Date(r.clickedAt).toISOString() : ''}`);
  shareText('Phone test results', `Phone test results: ${label} (${MODE})\n${lines.join('\n') || 'none received'}`);
}

// 4. Passkeys (local check only: does the phone create and use one in this mode?)
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function pkCreate() {
  const st = $('pkStatus');
  if (!window.PublicKeyCredential) { st.innerHTML = '<span class="bad">Passkeys are not available here.</span>'; return; }
  try {
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: rand(32), rp: { name: 'Phone test' },
      user: { id: rand(16), name: 'test-aide', displayName: 'Test aide' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, timeout: 60000 } });
    localStorage.setItem('pt-pk', b64(cred.rawId));
    st.innerHTML = `<span class="ok">Passkey created in the ${MODE}.</span> Now tap "Sign in with it".`;
  } catch (e) { st.innerHTML = `<span class="bad">Could not create a passkey:</span> ${esc(e.name)}: ${esc(e.message)}`; }
}
async function pkUse() {
  const st = $('pkStatus');
  const id = localStorage.getItem('pt-pk');
  try {
    const opts = { challenge: rand(32), userVerification: 'required', timeout: 60000 };
    if (id) opts.allowCredentials = [{ type: 'public-key', id: unb64(id) }];
    await navigator.credentials.get({ publicKey: opts });
    st.innerHTML = `<span class="ok">Signed in with the passkey in the ${MODE}.</span>`;
  } catch (e) { st.innerHTML = `<span class="bad">Passkey sign-in failed:</span> ${esc(e.name)}: ${esc(e.message)}`; }
}

// Start
showMode();
$('label').value = localStorage.getItem('pt-label') || '';
$('version').textContent = `Test version ${VERSION}`;
$('enable').onclick = enablePush;
$('shareSub').onclick = () => shareText('Phone test code', subPayload);
$('copySub').onclick = async () => { await navigator.clipboard.writeText(subPayload); alertBox('Copied.'); };
$('shareLog').onclick = shareLog;
$('pkCreate').onclick = pkCreate;
$('pkUse').onclick = pkUse;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
  navigator.serviceWorker.addEventListener('message', showLog);
}
showLog();
document.addEventListener('visibilitychange', () => { if (!document.hidden) showLog(); });
