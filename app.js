import * as L from './logik.js';

const $ = (id) => document.getElementById(id);
const OVERPASS = ['https://ovp.dresel.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const ANSICHTEN = {
  '': ['Mochi SOS', 'In der Nähe', 'alle'],
  notfall: ['Akuter Notfall', 'Notdienste zuerst', 'notfall'],
  kliniken: ['Tierkliniken', 'Tierkliniken', 'kliniken'],
  aerzte: ['Tierärzte', 'Tierarztpraxen', 'aerzte'],
  notrufe: ['Tiernotrufe', 'Notdienste und Tierrettung', 'notrufe'],
  eigene: ['Eigene Kontakte', 'Gespeichert', 'eigene'],
};

// --- Speicher ------------------------------------------------------------
const lesen = (k, sonst) => { try { return JSON.parse(localStorage.getItem(`mochi.${k}`)) ?? sonst; } catch { return sonst; } };
const schreiben = (k, v) => { try { localStorage.setItem(`mochi.${k}`, JSON.stringify(v)); return true; } catch { return false; } };

const z = {
  geprueft: [], osm: lesen('osm', []), eigene: lesen('eigene', []), ort: lesen('ort', null),
  radius: lesen('radius', 25), anzahl: 20, laedt: false, fehler: '', ortung: '', lauf: 0,
};
// Beim Start gilt ein gespeicherter Ort nur als "letzter bekannter" Ort.
if (z.ort) z.ort.alt = true;

// --- Anzeige -------------------------------------------------------------
function el(tag, eig = {}, ...kinder) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(eig)) if (v != null) k in n ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kinder.filter((k) => k != null && k !== ''));
  return n;
}
const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
const KATEGORIE = { klinik: 'Tierklinik', praxis: 'Tierarztpraxis', rettung: 'Mobile Tierrettung', eigen: 'Eigener Kontakt' };

function status(e) {
  const jetzt = L.notdienstJetzt(e), n = e.notdienst;
  if (n?.art === '24h') return ['Notdienst täglich 24 Stunden', 'ja'];
  if (jetzt) return [`Notdienst täglich ${n.von} bis ${n.bis} Uhr`, 'ja'];
  if (n) return [`Gerade kein Notdienst (täglich ${n.von} bis ${n.bis} Uhr)`, ''];
  if (e.andereTiere) return ['Dem Namen nach nicht für Hunde', ''];
  if (e.notdienstHinweis) return ['Notdienst laut OpenStreetMap möglich, nicht bestätigt', ''];
  if (e.kategorie === 'eigen') return null;
  return ['Notdienst unbekannt', ''];
}

function karte(e) {
  const nummer = e.notfallnummer || e.telefon, tel = L.telLink(nummer), s = status(e);
  const zeile = [KATEGORIE[e.kategorie], e.km != null ? `${L.formatKm(e.km)} Luftlinie` : e.einsatzgebiet && `Einsatzgebiet: ${e.einsatzgebiet.name}`];
  const zweite = e.notfallnummer && e.telefon && L.telSchluessel(e.telefon) !== L.telSchluessel(e.notfallnummer);
  const knoepfe = el('div', { className: 'knoepfe' },
    tel ? el('a', { className: 'anruf', href: tel, 'aria-label': `${e.name} anrufen` }, 'Anrufen', el('small', {}, nummer)) : el('span', {}, 'Keine Nummer bekannt'));
  if (!e.einsatzgebiet && (e.adresse || e.lat != null)) {
    knoepfe.append(el('a', { className: 'route', href: L.routeLink(e), target: '_blank', rel: 'noopener', 'aria-label': `Route zu ${e.name}` }, 'Route'));
  }
  const a = el('article', {}, el('h3', {}, e.name), el('p', { className: 'zeile' }, zeile.filter(Boolean).join(' · ')),
    s && el('p', { className: `status ${s[1]}` }, s[0]),
    e.adresse && el('p', {}, e.adresse), e.beschreibung && el('p', {}, e.beschreibung), e.hinweise && el('p', {}, e.hinweise), knoepfe);
  if (e.kategorie === 'eigen') {
    // Löschen nur in der Verwaltung, nicht in der Notfallansicht.
    if (location.hash === '#eigene') a.append(el('button', { type: 'button', style: 'margin-top:10px', onclick() {
      if (this.dataset.sicher) { z.eigene = z.eigene.filter((x) => x.id !== e.id); schreiben('eigene', z.eigene); zeigen(); }
      else { this.dataset.sicher = 1; this.textContent = 'Wirklich löschen?'; }
    } }, 'Löschen'));
    return a;
  }
  const d = el('details', { className: 'klein' }, el('summary', {}, e.geprueftAm ? `Geprüft am ${L.datumDe(e.geprueftAm)}` : 'Nicht geprüft · Details'));
  if (zweite) d.append(el('p', {}, 'Normaler Anschluss: ', el('a', { href: L.telLink(e.telefon) }, e.telefon)));
  if (e.oeffnungszeiten) d.append(el('p', {}, `Öffnungszeiten laut Eintrag:\n${L.zeitenDeutsch(e.oeffnungszeiten)}`));
  if (e.website) d.append(el('p', {}, link(e.website, 'Website öffnen')));
  if (e.geprueftAm) {
    d.append(el('p', {}, 'Quelle: ', link(e.quelle, e.quelleName)));
    if (L.istVeraltet(e.geprueftAm, 180)) a.querySelector('.status').append(' (Prüfung über 6 Monate alt)');
  } else {
    d.append(el('p', {}, 'Quelle: ', link(`https://www.openstreetmap.org/${e.id}`, 'OpenStreetMap'),
      `, Eintrag zuletzt bearbeitet ${e.stand ? L.datumDe(e.stand) : 'unbekannt'}, abgerufen ${L.datumDe(e.abgerufen)}`));
  }
  a.append(d);
  return a;
}

function vorZeit(ms) {
  const min = Math.round((Date.now() - ms) / 6e4);
  return min < 2 ? 'gerade eben' : min < 60 ? `vor ${min} Minuten` : min < 2880 ? `vor ${Math.round(min / 60)} Std.` : `vor ${Math.round(min / 1440)} Tagen`;
}

function ortText() {
  if (z.ortung === 'laeuft') return z.ort ? `Standort wird ermittelt … Bis dahin: ${z.ort.name || 'letzter Standort'} (${vorZeit(z.ort.zeit)})` : 'Standort wird ermittelt …';
  if (!z.ort) return 'Kein Standort';
  if (z.ort.name) return `Gewählter Ort: ${z.ort.name}`;
  return z.ort.alt ? `Letzter bekannter Standort, ${vorZeit(z.ort.zeit)}` : `Aktueller Standort, ${vorZeit(z.ort.zeit)}`;
}

function zeigen() {
  const h = location.hash.slice(1), v = ANSICHTEN[h] ? h : '';
  const [titel, untertitel, filter] = ANSICHTEN[v];
  const eigen = v === 'eigene';
  $('titel').textContent = titel;
  $('listentitel').textContent = untertitel;
  $('start').hidden = v !== '';
  $('zurueck').hidden = v === '';
  $('ortbereich').hidden = $('meldung').hidden = eigen;
  $('eigenbereich').hidden = !eigen;
  $('ort').textContent = ortText();
  $('radius').value = z.radius;

  // Aufgeklappte Details beim Aktualisieren offen lassen.
  const offen = new Set([...document.querySelectorAll('#liste article')].filter((a) => a.querySelector('details[open]')).map((a) => a.dataset.id));
  const fertig = (e) => { const k = karte(e); k.dataset.id = e.id; if (offen.has(e.id)) k.querySelector('details').open = true; return k; };
  const liste = $('liste');
  if (eigen) {
    liste.replaceChildren(...(z.eigene.length ? z.eigene.map(fertig) : [el('p', {}, 'Noch nichts gespeichert. Trage zum Beispiel euren Haustierarzt ein.')]));
    $('mehr').hidden = true;
    return;
  }

  const { liste: alle, entfernt } = L.zusammenstellen({ geprueft: z.geprueft, osm: z.osm, ort: z.ort, radiusKm: z.radius, filter });
  const teile = [];
  if (v === 'notfall') teile.push(...z.eigene.map(fertig));
  if (entfernt) teile.push(el('p', {}, `Kein bestätigter Notdienst im Umkreis von ${z.radius} km. Der nächste bestätigte:`), fertig(entfernt));
  teile.push(...alle.slice(0, z.anzahl).map(fertig));
  if (!alle.length && !z.laedt) {
    teile.push(el('p', {}, z.ort ? 'Hier ist nichts eingetragen. Vergrößere den Umkreis oder suche einen anderen Ort.' : 'Ohne Standort keine Treffer. Tippe auf „Orten“ oder gib einen Ort ein.'));
  }
  if (z.ort && !z.laedt) {
    const lat = z.ort.lat.toFixed(4), lon = z.ort.lon.toFixed(4);
    teile.push(el('p', {}, link(`https://www.google.com/maps/search/tier%C3%A4rztlicher+notdienst/@${lat},${lon},11z`, 'In Google Maps weitersuchen')));
  }
  liste.replaceChildren(...teile);
  $('mehr').hidden = alle.length <= z.anzahl;

  const m = [];
  if (z.ortung && z.ortung !== 'laeuft') m.push(z.ortung);
  if (!z.ort && z.geprueft.length && z.ortung !== 'laeuft') m.push('Ohne Standort zeigt die App nur die geprüften Kontakte im Raum München.');
  if (z.fehler) m.push(z.fehler);
  if (z.laedt) m.push('Weitere Tierärzte in der Umgebung werden gesucht …');
  $('meldung').textContent = m.join(' ');
  $('meldung').hidden = !m.length;
}

// --- Daten ---------------------------------------------------------------
async function holen(url, optionen = {}, ms = 22000) {
  const r = await fetch(url, { ...optionen, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// Antwortet der erste Server nicht binnen 7 Sekunden oder mit Fehler, läuft der zweite parallel an. Die schnellste Antwort zählt.
function umgebungLaden(abfrage) {
  const laden = async (url) => {
    const j = await holen(url, { method: 'POST', body: new URLSearchParams({ data: abfrage }) }, 40000);
    // Overpass meldet Zeitüberschreitungen mit Status 200 und "remark".
    if (!Array.isArray(j.elements) || /error|timed out/i.test(j.remark || '')) throw new Error('unvollständig');
    return j.elements;
  };
  const erster = laden(OVERPASS[0]);
  const warten = new Promise((weiter) => { setTimeout(weiter, 7000); erster.catch(weiter); });
  let fertig = false;
  erster.then(() => { fertig = true; }, () => {});
  const zweiter = warten.then(() => fertig ? erster : laden(OVERPASS[1]));
  return Promise.any([erster, zweiter]);
}

async function suchen() {
  if (!z.ort) return;
  const lauf = ++z.lauf, ort = z.ort, radius = z.radius;
  z.laedt = true; z.fehler = ''; zeigen();
  const elemente = await umgebungLaden(L.overpassAbfrage(ort, radius)).catch(() => null);
  if (lauf !== z.lauf) return; // Ort oder Umkreis wurde inzwischen geändert
  z.laedt = false;
  if (elemente) {
    const heute = new Date().toISOString();
    z.osm = L.cacheAktualisieren(z.osm, elemente.map((e) => L.ausOsm(e, heute)).filter(Boolean), ort, radius);
    schreiben('osm', z.osm);
  } else {
    const da = z.osm.some((e) => L.entfernungKm(ort, e) <= radius);
    z.fehler = `${navigator.onLine ? 'Der Suchdienst antwortet nicht.' : 'Kein Internet.'} ${da ? 'Du siehst gespeicherte Daten, sie können veraltet sein.' : 'Du siehst nur die in der App gespeicherten Kontakte.'}`;
  }
  zeigen();
}

function ortSetzen(ort) {
  z.ort = { ...ort, zeit: Date.now() };
  z.anzahl = 20;
  schreiben('ort', z.ort);
  zeigen();
  suchen();
}

function orten() {
  if (!navigator.geolocation) { z.ortung = 'Dieser Browser kann keinen Standort bestimmen. Gib einen Ort ein.'; $('ortsuche').open = true; zeigen(); return; }
  z.ortung = 'laeuft'; zeigen();
  const fertig = (p) => { z.ortung = ''; ortSetzen({ lat: p.coords.latitude, lon: p.coords.longitude }); };
  const fehler = (f) => {
    z.ortung = f.code === 1
      ? 'Der Standort ist nicht freigegeben. Erlaube ihn in den Browser-Einstellungen für diese Seite oder gib einen Ort ein.'
      : 'Der Standort ließ sich nicht bestimmen. Prüfe, ob GPS an ist, oder gib einen Ort ein.';
    $('ortsuche').open = true;
    zeigen();
    if (z.ort) suchen();
  };
  // Erst genau per GPS, bei Zeitüberschreitung (drinnen) grob per WLAN und Mobilfunk.
  navigator.geolocation.getCurrentPosition(fertig, (f) => f.code === 1 ? fehler(f)
    : navigator.geolocation.getCurrentPosition(fertig, fehler, { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }),
  { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
}

// --- Bedienung -----------------------------------------------------------
$('orten').onclick = orten;
$('radius').onchange = (e) => { z.radius = +e.target.value; z.anzahl = 20; schreiben('radius', z.radius); suchen(); zeigen(); };
$('mehr').onclick = () => { z.anzahl += 20; zeigen(); };
$('suchform').onsubmit = async (ev) => {
  ev.preventDefault();
  const feld = $('treffer');
  feld.replaceChildren(el('p', {}, 'Suche …'));
  try {
    const t = await holen(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: $('suchtext').value, format: 'jsonv2', limit: 5, 'accept-language': 'de' })}`, {}, 10000);
    feld.replaceChildren(...(t.length ? t.map((o) => el('button', { type: 'button', onclick() {
      feld.replaceChildren(); $('ortsuche').open = false; z.ortung = '';
      ortSetzen({ lat: +o.lat, lon: +o.lon, name: o.display_name.split(', ').slice(0, 2).join(', ') });
    } }, o.display_name)) : [el('p', {}, 'Kein Ort gefunden.')]));
  } catch { feld.replaceChildren(el('p', {}, 'Die Ortssuche ist gerade nicht erreichbar.')); }
};
$('eigenform').onsubmit = (ev) => {
  ev.preventDefault();
  const tel = $('etel').value.trim();
  if (!L.telLink(tel)) { $('efehler').textContent = 'Bitte eine gültige Telefonnummer eingeben.'; return; }
  const neu = [...z.eigene, { id: `eigen-${Date.now()}`, kategorie: 'eigen', name: $('ename').value.trim(), telefon: tel, adresse: $('eadr').value.trim() || undefined }];
  if (!schreiben('eigene', neu)) { $('efehler').textContent = 'Speichern fehlgeschlagen: Der Browser erlaubt keinen Speicher.'; return; }
  $('efehler').textContent = '';
  z.eigene = neu; ev.target.reset();
  navigator.storage?.persist?.();
  zeigen();
};
addEventListener('hashchange', () => { z.anzahl = 20; zeigen(); scrollTo(0, 0); });
addEventListener('online', () => { if (z.fehler) suchen(); });
// Nach längerer Pause neu orten, außer ein Ort wurde von Hand gewählt.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && z.ortung !== 'laeuft' && z.ort && !z.ort.name && Date.now() - z.ort.zeit > 5 * 6e4) orten();
});

// --- Start ---------------------------------------------------------------
zeigen();
orten();
fetch('kontakte.json').then((r) => r.json()).then((j) => { z.geprueft = j.kontakte; zeigen(); })
  .catch(() => { z.fehler = 'Die geprüften Kontakte konnten nicht geladen werden. Bitte die App neu laden.'; zeigen(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
