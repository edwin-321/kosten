'use strict';
const $ = id => document.getElementById(id);
$('f').onsubmit = async ev => {
  ev.preventDefault();
  const auth = {token: $('token').value.trim(), repo: 'edwin-321/kosten-daten'}, pw = $('p1').value;
  $('m').textContent = ''; $('done').hidden = true; $('go').disabled = true;
  try {
    if (!auth.token.startsWith('github_pat_')) throw Error('Das ist kein passender Schlüssel, er beginnt mit github_pat_');
    if (pw.trim().length < 14) throw Error('Das Passwort braucht mindestens 14 Zeichen');
    if (pw !== $('p2').value) throw Error('Die Passwörter sind nicht gleich');
    const r = await gh(auth, '/contents/ausgaben.json');
    if (!r.ok) throw Error(r.status === 401 ? 'GitHub erkennt den Schlüssel nicht' : 'Der Schlüssel hat keinen Zugriff auf kosten-daten');
    const f = await r.json();
    // Unverändert zurückschreiben, um das Schreibrecht zu prüfen
    const w = await gh(auth, '/contents/ausgaben.json', {method: 'PUT', body: JSON.stringify({message: 'Einrichtung geprüft', content: f.content.replace(/\s/g, ''), sha: f.sha})});
    if (!w.ok) throw Error('Der Schlüssel darf nicht schreiben. Bitte Contents auf „Read and write“ stellen');
    const box = JSON.stringify(await lock(auth, pw));
    $('link').href = 'https://github.com/edwin-321/kosten/new/main?filename=access.json&value=' + encodeURIComponent(box);
    $('done').hidden = false;
    $('f').reset();
  } catch (e) { $('m').textContent = e.message; }
  $('go').disabled = false;
};
