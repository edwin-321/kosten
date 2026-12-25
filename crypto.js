// Zugang (Token + Daten-Repo) mit dem Passwort ver- und entschlüsseln.
const b64 = u => btoa(Array.from(new Uint8Array(u), c => String.fromCharCode(c)).join(''));
const unb64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
async function pwKey(pw, salt, iter) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC').trim()), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter}, raw, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
}
async function lock(obj, pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iter = 1000000;
  const data = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await pwKey(pw, salt, iter), new TextEncoder().encode(JSON.stringify(obj)));
  return {iter, salt: b64(salt), iv: b64(iv), data: b64(data)};
}
async function unlock(box, pw) {
  const k = await pwKey(pw, unb64(box.salt), box.iter);
  const d = await crypto.subtle.decrypt({name: 'AES-GCM', iv: unb64(box.iv)}, k, unb64(box.data));
  return JSON.parse(new TextDecoder().decode(d));
}
function gh(auth, path, opt = {}) {
  return fetch('https://api.github.com/repos/' + auth.repo + path, {
    ...opt, cache: 'no-store', signal: AbortSignal.timeout(15000),   // bei schlechtem Netz nicht ewig hängen
    headers: {Authorization: 'Bearer ' + auth.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'}
  });
}
