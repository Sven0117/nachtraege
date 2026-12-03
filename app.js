// Nachträge mobil – Vordruck + Fotos + Material-Notiz unterwegs erfassen, per Dropbox an das PC-Programm „Nachträge“ schicken.
// Daten auf dem Handy: IndexedDB „nachtraege_mobil“ (Fotos sind groß), Einstellungen in localStorage „ntm_lokal“.
// Dropbox: gleiche Dropbox-App wie Fremdfirmen/Stundenzettel (App-Ordner), aber eigener Unterordner /nachtraege und eigene Anmeldung.
'use strict';
const APP_VERSION = 2;
const $ = (id) => document.getElementById(id);
function dbxArg(o){return JSON.stringify(o).replace(/[\u007f-\uffff]/g,c=>'\\u'+('000'+c.charCodeAt(0).toString(16)).slice(-4));}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const heute = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const dDE = (s) => s ? s.split('-').reverse().join('.') : '';

// Seite und Programm passen nicht zusammen (alte index.html aus dem Cache) -> einmal neu laden
(function () { const m = document.querySelector('meta[name="app-version"]'); if (m && +m.content !== APP_VERSION && !sessionStorage.getItem('ntm_reload')) { sessionStorage.setItem('ntm_reload', '1'); location.reload(); } })();

// ---------- Speicher ----------
const LS = 'ntm_lokal';
let lokal = {};
try { lokal = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { lokal = {}; }
const saveLokal = () => { try { localStorage.setItem(LS, JSON.stringify(lokal)); } catch (e) {} };

let dbP = null;
function db() {
  if (!dbP) dbP = new Promise((res, rej) => { const r = indexedDB.open('nachtraege_mobil', 1); r.onupgradeneeded = () => r.result.createObjectStore('nt', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return dbP;
}
async function alleLaden() { const d = await db(); return new Promise((res) => { const q = d.transaction('nt').objectStore('nt').getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); }); }
async function speichereNT(n) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('nt', 'readwrite'); t.objectStore('nt').put(n); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
async function loescheNT(id) { const d = await db(); return new Promise((res) => { const t = d.transaction('nt', 'readwrite'); t.objectStore('nt').delete(id); t.oncomplete = () => res(); }); }

let liste = [];          // alle Nachträge auf diesem Handy
let cur = null;          // gerade geöffneter Nachtrag
let projekte = [];       // Projektliste vom PC (Dropbox /nachtraege/projekte.json)
try { projekte = JSON.parse(localStorage.getItem('ntm_projekte') || '[]'); } catch (e) { projekte = []; }

function neuerNT() {
  return { id: uid(), projekt: lokal.letztesProjekt || '', projKey: lokal.letzterProjKey || '', titel: '', datum: heute(), iso: '', blatt: '', bearbeiter: lokal.bearbeiter || '', bereich: '',
    art: 'mehrung', text: '', material: '', fotos: [], created: Date.now(), updated: Date.now(), sent: null };
}
function zustand(n) {
  if (n.uebernommen) return ['uebernommen', 'Am Laptop übernommen'];
  if (!n.sent) return ['entwurf', 'Noch nicht gesendet'];
  if ((n.updated || 0) > (n.sent.t || 0)) return ['geaendert', 'Geändert – erneut senden'];
  return ['gesendet', 'Gesendet ✓'];
}

// ---------- Toast ----------
let toastT = null;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('an'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('an'), 2600); }

// ---------- Ansichten (Hash: #nt=<id>, #einst) ----------
function zeige() {
  const h = location.hash;
  const v = $('ansicht'); v.classList.add('rein'); requestAnimationFrame(() => requestAnimationFrame(() => v.classList.remove('rein')));
  if (h.startsWith('#nt=')) { const n = liste.find((x) => x.id === h.slice(4)); if (n) return zeigeNT(n); }
  if (h === '#einst') return zeigeEinst();
  zeigeListe();
}
window.addEventListener('hashchange', () => { speichernJetzt(); zeige(); });
function kopf(t, sub, zurueck) {
  $('titel').innerHTML = t + (sub ? `<small>${esc(sub)}</small>` : '');
  $('zurueck').hidden = !zurueck; $('logo').hidden = !!zurueck;
}

function zeigeListe() {
  cur = null; kopf('Nach<b>träge</b>', 'unterwegs erfassen', false); $('leiste').hidden = true;
  const offen = liste.filter((n) => !n.uebernommen).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const fertig = liste.filter((n) => n.uebernommen).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const karte = (n) => { const [k, t] = zustand(n); return `<button class="nt" data-id="${n.id}"><div class="t">${esc(n.titel || 'Ohne Kurzbezeichnung')}</div>
    <div class="s">${esc([n.projekt || 'Projekt noch offen', dDE(n.datum)].join(' · '))}</div>
    <div class="z"><span class="chip ${k}">${t}</span><span class="chip art">${n.art === 'aenderung' ? 'Änderung' : 'Mehrung'}</span><span>📷 ${n.fotos.length}</span>${n.material ? '<span>📝 Material</span>' : ''}</div></button>`; };
  $('ansicht').innerHTML = `<button class="add" id="neu">＋ Neuer Nachtrag</button>
    ${offen.length ? offen.map(karte).join('') : '<p class="leer">Noch nichts erfasst.<br>„Neuer Nachtrag“ antippen, Fotos machen, beschreiben – und an den Laptop senden.</p>'}
    ${!lokal.dbx ? `<div class="status warn" style="margin-top:14px">Dropbox ist noch nicht verbunden. Oben rechts ⚙ antippen und einmal einrichten – dann kommen die Nachträge am Laptop an.</div>` : ''}
    ${fertig.length ? `<details class="alt"><summary>Am Laptop übernommen (${fertig.length})</summary>${fertig.map(karte).join('')}</details>` : ''}`;
  $('neu').onclick = async () => { const n = neuerNT(); liste.push(n); await speichereNT(n); location.hash = '#nt=' + n.id; };
  document.querySelectorAll('.nt').forEach((b) => { b.onclick = () => { location.hash = '#nt=' + b.dataset.id; }; });
  if (lokal.dbx) pruefeUebernommen();
}

function zeigeNT(n) {
  cur = n; kopf('Nachtrag', n.titel || 'neu', true); $('leiste').hidden = !!n.uebernommen;
  const [k, t] = zustand(n);
  const f = (id, lbl, val, attr = '', voll = false) => `<label${voll ? ' class="voll"' : ''}>${lbl}<input data-f="${id}" value="${esc(val)}" ${attr}></label>`;
  $('ansicht').innerHTML = `
    ${n.uebernommen ? '<div class="status info">Dieser Nachtrag ist schon am Laptop übernommen. Änderungen bitte dort machen.</div>' : k === 'geaendert' ? '<div class="status warn">Seit dem Senden geändert – unten noch einmal senden.</div>' : k === 'gesendet' ? `<div class="status ok">Gesendet am ${new Date(n.sent.t).toLocaleString('de-DE').slice(0, -3)}.</div>` : ''}
    <section class="card"><h2>Nachtrag / Änderung</h2><div class="frm">
      ${f('projekt', 'Projekt', n.projekt, 'list="projListe" placeholder="z. B. B800, Klarwasserbecken" autocomplete="off"', true)}
      ${f('titel', 'Kurzbezeichnung', n.titel, 'placeholder="z. B. Ablauf abdichten"', true)}
      ${f('datum', 'Datum', n.datum, 'type="date"')}
      ${f('bereich', 'System / Bereich', n.bereich, 'placeholder="z. B. Keller"')}
      ${f('iso', 'Isometrie-Nr.', n.iso, 'placeholder="optional"')}
      ${f('blatt', 'Blatt-Nr.', n.blatt, 'placeholder="01" inputmode="numeric"')}
      ${f('bearbeiter', 'Bearbeiter', n.bearbeiter, 'autocomplete="name"', true)}
    </div><datalist id="projListe">${[...new Set(projekte.map((p) => p.label).concat(liste.map((x) => x.projekt)).filter(Boolean))].map((p) => `<option value="${esc(p)}">`).join('')}</datalist></section>
    <section class="card"><h2>Art der Abweichung</h2><div class="art"><button data-art="mehrung" class="${n.art !== 'aenderung' ? 'an' : ''}">Mehrung</button><button data-art="aenderung" class="${n.art === 'aenderung' ? 'an' : ''}">Änderung</button></div></section>
    <section class="card"><h2>Problembeschreibung / Begründung</h2><textarea data-f="text" placeholder="Was ist passiert, warum mehr Aufwand? (Tipp: Mikrofon auf der Tastatur zum Diktieren)">${esc(n.text)}</textarea></section>
    <section class="card"><h2>Material / Notizen <small>wird am Laptop sauber übertragen</small></h2><textarea class="mat" data-f="material" placeholder="z. B. 6 m Rohr DN 50, 4 Schellen, 2 Bögen 90° …">${esc(n.material)}</textarea></section>
    <section class="card"><h2>Fotos <small>${n.fotos.length ? n.fotos.length + ' Foto' + (n.fotos.length > 1 ? 's' : '') : ''}</small></h2>
      <div class="fotoknoepfe"><button class="haupt" id="fotoKamera">📷 Foto machen</button><button id="fotoGalerie">🖼 Aus Galerie</button></div>
      <div class="fotos">${n.fotos.map((p, i) => `<div class="foto"><img src="${p.src}" alt=""><div class="fz"><b>${i + 1}</b><input data-cap="${p.id}" value="${esc(p.cap)}" placeholder="Bildunterschrift"><button class="x" data-weg="${p.id}" aria-label="Foto entfernen">✕</button></div></div>`).join('')}</div>
    </section>
    <button class="loeschen" id="ntLoeschen">Nachtrag auf dem Handy löschen</button>`;
  const v = $('ansicht');
  v.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('input', () => { n[el.dataset.f] = el.value; aenderung(); if (el.dataset.f === 'titel') kopf('Nachtrag', el.value || 'neu', true); }));
  v.querySelectorAll('[data-cap]').forEach((el) => el.addEventListener('input', () => { const p = n.fotos.find((x) => x.id === el.dataset.cap); if (p) { p.cap = el.value; aenderung(); } }));
  v.querySelectorAll('[data-art]').forEach((b) => { b.onclick = () => { n.art = b.dataset.art; v.querySelectorAll('[data-art]').forEach((x) => x.classList.toggle('an', x === b)); aenderung(); }; });
  v.querySelectorAll('[data-weg]').forEach((b) => { b.onclick = () => { if (!confirm('Dieses Foto entfernen?')) return; n.fotos = n.fotos.filter((x) => x.id !== b.dataset.weg); aenderung(true); zeigeNT(n); }; });
  $('fotoKamera').onclick = () => $('kamera').click();
  $('fotoGalerie').onclick = () => $('galerie').click();
  $('ntLoeschen').onclick = async () => { if (!confirm('Diesen Nachtrag auf dem Handy löschen?' + (n.sent && !n.uebernommen ? '\n\nEr ist schon gesendet und kommt trotzdem am Laptop an.' : ''))) return;
    await loescheNT(n.id); liste = liste.filter((x) => x.id !== n.id); history.back(); };
  zeigeSendenKnopf();
}

let saveT = null;
function aenderung(sofort) {
  if (!cur) return; cur.updated = Date.now();
  if (cur.bearbeiter) lokal.bearbeiter = cur.bearbeiter;
  if (cur.projekt) { lokal.letztesProjekt = cur.projekt; const p = projekte.find((x) => x.label === cur.projekt); cur.projKey = p ? p.key : ''; lokal.letzterProjKey = cur.projKey; }
  saveLokal(); clearTimeout(saveT); saveT = setTimeout(speichernJetzt, sofort ? 0 : 400); zeigeSendenKnopf();
}
function speichernJetzt() { clearTimeout(saveT); if (cur) speichereNT(cur).catch((e) => toast('Speichern auf dem Handy fehlgeschlagen: ' + e.message)); }
function zeigeSendenKnopf() {
  const b = $('senden'); if (!cur) return; const [k] = zustand(cur);
  b.disabled = sendet; b.textContent = sendet ? 'Wird gesendet …' : k === 'gesendet' ? '✓ Gesendet – erneut senden' : '📤 An Laptop senden';
}

// ---------- Fotos ----------
async function fotoAusDatei(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) { bmp = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Bild nicht lesbar')); i.src = URL.createObjectURL(file); }); }
  const MX = 1800, w0 = bmp.width, h0 = bmp.height, s = Math.min(1, MX / Math.max(w0, h0)), w = Math.round(w0 * s), h = Math.round(h0 * s);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.drawImage(bmp, 0, 0, w, h);
  return { id: uid(), src: cv.toDataURL('image/jpeg', 0.82), w, h, cap: '' };
}
async function fotosDazu(files) {
  if (!cur) return; const n = cur; const L = [...files].filter((f) => /^image\//.test(f.type)); if (!L.length) return;
  toast(L.length > 1 ? L.length + ' Fotos werden eingefügt …' : 'Foto wird eingefügt …');
  for (const f of L) { try { n.fotos.push(await fotoAusDatei(f)); } catch (e) { toast(e.message); } }
  aenderung(true); if (cur === n) zeigeNT(n); toast(L.length > 1 ? L.length + ' Fotos eingefügt' : 'Foto eingefügt');
}
$('kamera').onchange = (e) => { fotosDazu(e.target.files); e.target.value = ''; };
$('galerie').onchange = (e) => { fotosDazu(e.target.files); e.target.value = ''; };

// ---------- Dropbox ----------
const DROPBOX_APP_KEY = '4i9ocbg02anqwyj';   // Dropbox-App (App-Ordner) – nur die Kennung, kein Geheimnis
const ORDNER = '/nachtraege';
function zufall(n) { const z = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'; const r = new Uint8Array(n); crypto.getRandomValues(r); return Array.from(r, (v) => z[v % z.length]).join(''); }
async function bereitePkce(neu) {
  if (lokal.pkce && lokal.pkceCh && !neu) return;
  const v = zufall(64); let ch = v, m = 'plain';
  try { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))); ch = btoa(String.fromCharCode.apply(null, h)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); m = 'S256'; } catch (e) {}
  lokal.pkce = v; lokal.pkceCh = ch; lokal.pkceM = m; saveLokal();
}
function dbxAnmelden() {
  const oeffne = () => { const url = 'https://www.dropbox.com/oauth2/authorize?response_type=code&token_access_type=offline' + `&client_id=${DROPBOX_APP_KEY}&code_challenge=${lokal.pkceCh}&code_challenge_method=${lokal.pkceM}`;
    if (!window.open(url, '_blank')) location.href = url; };
  if (lokal.pkce && lokal.pkceCh) oeffne(); else bereitePkce().then(oeffne);
}
async function dbxTokenAnfrage(params) {
  const res = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(Object.assign({ client_id: DROPBOX_APP_KEY }, params)).toString() });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(j.error_description || j.error || 'Anmeldung fehlgeschlagen'); e.auth = true; throw e; }
  return j;
}
async function dbxVerbinden() {
  const code = $('dbxCode').value.replace(/\s+/g, ''); if (!code) return toast('Bitte den Code von Dropbox einfügen');
  if (!lokal.pkce) return toast('Bitte zuerst „1. Bei Dropbox anmelden“ antippen');
  const b = $('dbxVerbinden'); if (b.disabled) return; b.disabled = true; b.textContent = 'Verbinde …';
  try { const j = await dbxTokenAnfrage({ grant_type: 'authorization_code', code, code_verifier: lokal.pkce });
    lokal.dbx = { refresh: j.refresh_token, access: j.access_token, exp: Date.now() + (j.expires_in || 0) * 1000 }; lokal.pkce = ''; lokal.pkceCh = ''; saveLokal();
    toast('Mit Dropbox verbunden'); dot(); ladeProjekte(); zeigeEinst(); }
  catch (e) { bereitePkce(true); alert('Verbinden hat nicht geklappt: ' + e.message + '\n\nDer Code gilt nur einmal und nur wenige Minuten. Bitte noch einmal „1. Bei Dropbox anmelden“ antippen.'); }
  finally { b.disabled = false; b.textContent = '3. Verbinden'; }
}
async function dbxToken() {
  if (lokal.dbx.access && lokal.dbx.exp > Date.now() + 60000) return lokal.dbx.access;
  const j = await dbxTokenAnfrage({ grant_type: 'refresh_token', refresh_token: lokal.dbx.refresh });
  lokal.dbx.access = j.access_token; lokal.dbx.exp = Date.now() + (j.expires_in || 0) * 1000; saveLokal(); return lokal.dbx.access;
}
async function dbxAufruf(url, headers, body) {
  for (let i = 0; i < 2; i++) {
    const token = await dbxToken();
    const res = await fetch(url, { method: 'POST', headers: Object.assign({ Authorization: 'Bearer ' + token }, headers), body });
    if (res.status === 401 && i === 0) { lokal.dbx.access = ''; continue; }
    const text = await res.text();
    if (!res.ok && res.status !== 409) throw new Error(`Dropbox-Fehler ${res.status}: ${text.slice(0, 120)}`);
    return { ok: res.ok, status: res.status, text };
  }
}
const dbxJson = (url, arg) => dbxAufruf(url, { 'Content-Type': 'application/json' }, JSON.stringify(arg));
function dot(s) { const d = $('dbxDot'); d.className = 'dot' + (s ? ' ' + s : lokal.dbx ? ' an' : ''); d.title = lokal.dbx ? 'Dropbox verbunden' : 'Dropbox nicht verbunden'; }
const dateiName = (n) => (n.datum + ' ' + (n.titel || 'Nachtrag')).replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) + ' (' + n.id.slice(-4) + ').json';

let sendet = false;
async function senden() {
  const n = cur; if (!n || sendet) return;
  if (!lokal.dbx) { if (confirm('Dropbox ist noch nicht verbunden. Jetzt einrichten?')) location.hash = '#einst'; return; }
  if (!n.titel.trim()) { toast('Bitte zuerst eine Kurzbezeichnung eintragen'); const el = document.querySelector('[data-f="titel"]'); if (el) el.focus(); return; }
  speichernJetzt(); sendet = true; zeigeSendenKnopf(); dot('laeuft');
  try {
    const name = (n.sent && n.sent.name) || dateiName(n), t = Date.now();
    const daten = { app: 'NachtraegeMobil', version: 1, gesendet: new Date(t).toISOString(), nachtrag: Object.assign({}, n, { sent: undefined, uebernommen: undefined }) };
    const r = await dbxAufruf('https://content.dropboxapi.com/2/files/upload', { 'Dropbox-API-Arg': dbxArg({ path: ORDNER + '/' + name, mode: 'overwrite', mute: true }), 'Content-Type': 'application/octet-stream' }, new TextEncoder().encode(JSON.stringify(daten)));
    if (!r.ok) throw new Error('Hochladen nicht möglich');
    n.sent = { t, name }; if (n.updated > t) n.updated = t; await speichereNT(n);
    if (navigator.vibrate) navigator.vibrate(15);
    toast('Gesendet ✓ – am Laptop unter „📲 Vom Handy“'); dot();
    if (cur === n) zeigeNT(n);
  } catch (e) { dot('fehler'); alert('Senden hat nicht geklappt: ' + e.message + '\n\nDer Nachtrag bleibt auf dem Handy gespeichert. Später noch einmal senden.'); }
  finally { sendet = false; zeigeSendenKnopf(); }
}
$('senden').onclick = senden;

// Am Laptop übernommen? (Der PC verschiebt die Datei nach /nachtraege/uebernommen)
let pruefLaeuft = false;
async function pruefeUebernommen() {
  if (pruefLaeuft || !navigator.onLine) return; pruefLaeuft = true;
  try {
    const offen = liste.filter((n) => n.sent && !n.uebernommen); if (!offen.length) return;
    const r = await dbxJson('https://api.dropboxapi.com/2/files/list_folder', { path: ORDNER + '/uebernommen' });
    if (!r.ok) return;
    let j = JSON.parse(r.text), namen = new Set(j.entries.map((e) => e.name));
    while (j.has_more) { const r2 = await dbxJson('https://api.dropboxapi.com/2/files/list_folder/continue', { cursor: j.cursor }); j = JSON.parse(r2.text); j.entries.forEach((e) => namen.add(e.name)); }
    let neu = 0; for (const n of offen) if (namen.has(n.sent.name)) { n.uebernommen = Date.now(); await speichereNT(n); neu++; }
    if (neu && !cur) zeigeListe();
  } catch (e) { /* still – beim nächsten Öffnen wieder */ } finally { pruefLaeuft = false; }
}
async function ladeProjekte() {
  try { const r = await dbxAufruf('https://content.dropboxapi.com/2/files/download', { 'Dropbox-API-Arg': dbxArg({ path: ORDNER + '/projekte.json' }) });
    if (!r.ok) return; const j = JSON.parse(r.text); if (Array.isArray(j.projekte)) { projekte = j.projekte; localStorage.setItem('ntm_projekte', JSON.stringify(projekte)); } } catch (e) {}
}

// ---------- Einstellungen ----------
function zeigeEinst() {
  cur = null; kopf('Einstellungen', '', true); $('leiste').hidden = true;
  $('ansicht').innerHTML = `<section class="card einst"><h2>Dropbox</h2>
    ${lokal.dbx ? `<p class="schritt">✓ Verbunden. Gesendete Nachträge liegen in der Dropbox unter <b>Apps › Fremdfirmen › nachtraege</b>, getrennt von Stundenzettel und Fremdfirmen.</p>
      <div class="btnrow"><button id="dbxProj">Projektliste vom Laptop holen</button><button id="dbxTrennen">Trennen</button></div>`
    : `<p class="schritt">Einmal einrichten, dann kommen die Nachträge am Laptop an.</p>
      <div class="btnrow"><button class="primary" id="dbxStart">1. Bei Dropbox anmelden</button></div>
      <label>2. Code von Dropbox hier einfügen<input id="dbxCode" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <div class="btnrow"><button class="primary" id="dbxVerbinden">3. Verbinden</button></div>`}
  </section>
  <section class="card einst"><h2>Vorgaben</h2><label>Bearbeiter (wird bei neuen Nachträgen eingetragen)<input id="einstBearb" value="${esc(lokal.bearbeiter || '')}" autocomplete="name"></label></section>
  <p class="hint" style="text-align:center">Nachträge mobil · Version ${APP_VERSION}</p>`;
  bereitePkce();
  if ($('dbxStart')) $('dbxStart').onclick = dbxAnmelden;
  if ($('dbxVerbinden')) $('dbxVerbinden').onclick = dbxVerbinden;
  if ($('dbxTrennen')) $('dbxTrennen').onclick = () => { if (!confirm('Dropbox auf diesem Handy trennen? Die Nachträge bleiben auf dem Handy.')) return; lokal.dbx = null; saveLokal(); dot(); zeigeEinst(); };
  if ($('dbxProj')) $('dbxProj').onclick = async () => { await ladeProjekte(); toast(projekte.length ? projekte.length + ' Projekte geladen' : 'Noch keine Projektliste – am Laptop einmal „📲 Vom Handy“ öffnen'); };
  $('einstBearb').oninput = (e) => { lokal.bearbeiter = e.target.value; saveLokal(); };
}
$('einstKnopf').onclick = () => { if (location.hash !== '#einst') location.hash = '#einst'; };
$('zurueck').onclick = () => { if (history.length > 1) history.back(); else location.hash = ''; };

// ---------- Start ----------
$('logo').src = window.LOGO_BREIT || '';
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') speichernJetzt(); else if (lokal.dbx && !cur) pruefeUebernommen(); });
(async () => {
  try { liste = await alleLaden(); } catch (e) { liste = []; toast('Speicher auf dem Handy nicht verfügbar'); }
  dot(); zeige();
  if (lokal.dbx && navigator.onLine) ladeProjekte();
})();
