// Reine Such-, Filter- und Sortierlogik ohne Browser-Abhängigkeiten (testbar mit Node).

export function entfernungKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatKm(km) {
  if (km < 1) return `${Math.max(50, Math.round(km * 20) * 50)} m`;
  return `${km.toLocaleString('de-DE', { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

// Nur wählbare Zeichen; "+49 (0)89 …" wird zu "+4989…".
export function telLink(nummer) {
  const n = String(nummer || '').trim().replace(/\(0\)/g, '').replace(/(?!^\+)\D/g, '');
  return n.replace(/\D/g, '').length >= 3 ? `tel:${n}` : null;
}

// Vergleichsform zum Erkennen von Duplikaten (deutsche Nummern mit und ohne Vorwahl +49).
export function telSchluessel(nummer) {
  const link = telLink(nummer);
  if (!link) return null;
  return link.slice(4).replace(/^00/, '+').replace(/^\+49/, '0').replace(/^00/, '0');
}

export function routeLink(e) {
  const ziel = e.lat != null && !e.geprueftAm ? `${e.lat},${e.lon}` : e.adresse || `${e.lat},${e.lon}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ziel)}`;
}

export function overpassAbfrage(ort, radiusKm) {
  // Standort auf rund 1 km gerundet, damit der genaue Standort das Handy nicht verlässt.
  const lat = ort.lat.toFixed(2), lon = ort.lon.toFixed(2);
  return `[out:json][timeout:20];nwr["amenity"="veterinary"](around:${Math.round((radiusKm + 1) * 1000)},${lat},${lon});out center meta;`;
}

const sicherWeb = (u) => {
  if (!u) return undefined;
  try {
    const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    return url.href;
  } catch { return undefined; }
};

export function ausOsm(el, abgerufen) {
  const t = el.tags || {};
  const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
  if (lat == null || lon == null) return null;
  const name = t.name || t.operator || 'Tierarzt (ohne Namen)';
  const erste = (...keys) => keys.map((k) => t[k]).find(Boolean)?.split(/[;,]/)[0].trim();
  const strasse = [t['addr:street'] || t['addr:place'], t['addr:housenumber']].filter(Boolean).join(' ');
  const ort = [t['addr:postcode'], t['addr:city']].filter(Boolean).join(' ');
  const klinik = /klinik|clinic|hospital|clinique|clinica|clínica/i.test(name);
  // Nur aus dem Namen geschlossen, deshalb werden solche Einträge nach hinten sortiert statt ausgeblendet.
  const andereTiere = /pferd|equine|equin|rinder|schwein|wiederkäuer|geflügel|vögel|vogel|reptil/i.test(name) && !/kleintier|hund/i.test(name);
  const notfallnummer = erste('emergency:phone', 'phone:emergency', 'contact:emergency_phone');
  const notdienstHinweis = t.emergency === 'yes' || Boolean(notfallnummer) ||
    /^\s*24\/7/.test(t.opening_hours || '') || /notdienst|notfall|emergency/i.test(name);
  return {
    id: `${el.type}/${el.id}`, name, kategorie: klinik ? 'klinik' : 'praxis',
    adresse: [strasse, ort].filter(Boolean).join(', ') || undefined, lat, lon,
    telefon: erste('phone', 'contact:phone', 'contact:mobile', 'mobile'), notfallnummer,
    oeffnungszeiten: t.opening_hours, notdienstHinweis, andereTiere,
    website: sicherWeb(erste('website', 'contact:website', 'url')),
    stand: (t.check_date || el.timestamp || '').slice(0, 10) || undefined, abgerufen,
  };
}

const MIN = (s) => { const [h, m] = s.split(':'); return h * 60 + +m; };

export function minutenInBerlin(d = new Date()) {
  return MIN(d.toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hour12: false }));
}

// true/false nur bei belegten Notdienstzeiten, sonst null (= unbekannt).
export function notdienstJetzt(e, minuten = minutenInBerlin()) {
  const n = e.notdienst;
  if (!n) return null;
  if (n.art === '24h') return true;
  const von = MIN(n.von), bis = MIN(n.bis);
  return von < bis ? minuten >= von && minuten < bis : minuten >= von || minuten < bis;
}

function rang(e, minuten) {
  if (e.andereTiere) return 5;
  const jetzt = notdienstJetzt(e, minuten);
  if (jetzt) return 0;
  if (e.notdienstHinweis) return 1;
  if (jetzt === null && e.kategorie === 'klinik') return 2;
  if (jetzt === null) return 3;
  return 4; // belegter Notdienst, aber gerade nicht im Dienst
}

export function passtZuFilter(e, filter) {
  if (filter === 'kliniken') return e.kategorie === 'klinik';
  if (filter === 'aerzte') return e.kategorie === 'praxis';
  if (filter === 'notrufe') return e.kategorie === 'rettung' || Boolean(e.notdienst) || Boolean(e.notdienstHinweis);
  return true;
}

/** Führt geprüfte Kontakte und OSM-Treffer zusammen. Geprüftes wird nie überschrieben. */
export function zusammenstellen({ geprueft, osm, ort, radiusKm, filter = 'alle', minuten = minutenInBerlin() }) {
  const kandidaten = [];
  for (const e of geprueft) {
    if (e.einsatzgebiet) {
      if (!ort || entfernungKm(ort, e.einsatzgebiet) <= e.einsatzgebiet.radiusKm) kandidaten.push({ ...e, km: null });
    } else {
      kandidaten.push({ ...e, km: ort ? entfernungKm(ort, e) : null });
    }
  }
  const nummern = new Set(geprueft.map((e) => telSchluessel(e.notfallnummer)).filter(Boolean));
  if (ort) {
    for (const e of osm) {
      const km = entfernungKm(ort, e);
      if (km > radiusKm) continue;
      const doppelt = nummern.has(telSchluessel(e.telefon)) || nummern.has(telSchluessel(e.notfallnummer)) ||
        geprueft.some((g) => g.lat != null && g.kategorie === e.kategorie && entfernungKm(g, e) < 0.15);
      if (!doppelt) kandidaten.push({ ...e, km });
    }
  }
  const passend = kandidaten.filter((e) => passtZuFilter(e, filter));
  const nah = passend.filter((e) => e.km == null || e.km <= radiusKm);
  // Mobile Dienste haben keine Entfernung. Sie stehen hinter Kliniken im 5-km-Umkreis, aber vor weiter entfernten.
  const weg = (e) => e.km ?? 5;
  const vergleich = filter === 'notfall' || filter === 'notrufe'
    ? (a, b) => rang(a, minuten) - rang(b, minuten) || weg(a) - weg(b)
    : (a, b) => Boolean(a.andereTiere) - Boolean(b.andereTiere) || weg(a) - weg(b);
  nah.sort(vergleich);
  // Liegt kein belegter Notdienst im Umkreis, den nächsten bekannten getrennt anbieten.
  let entfernt = null;
  if (ort && (filter === 'notfall' || filter === 'notrufe') && !nah.some((e) => notdienstJetzt(e, minuten))) {
    entfernt = passend.filter((e) => e.km > radiusKm && notdienstJetzt(e, minuten)).sort((a, b) => a.km - b.km)[0] || null;
  }
  return { liste: nah, entfernt };
}

/** Frische Treffer ersetzen im abgefragten Gebiet die alten; andere Gebiete bleiben offline erhalten. */
export function cacheAktualisieren(alt, neu, ort, radiusKm, max = 3000) {
  const ids = new Set(neu.map((e) => e.id));
  const behalten = alt.filter((e) => !ids.has(e.id) && entfernungKm(ort, e) > radiusKm);
  return [...neu, ...behalten].slice(0, max);
}

const TAGE = { Mo: 'Mo', Tu: 'Di', We: 'Mi', Th: 'Do', Fr: 'Fr', Sa: 'Sa', Su: 'So', PH: 'Feiertag', SH: 'Schulferien' };
export function zeitenDeutsch(s) {
  if (!s) return '';
  if (/^\s*24\/7\s*$/.test(s)) return 'laut Eintrag rund um die Uhr';
  return s.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)\b/g, (t) => TAGE[t]).replace(/\b(off|closed)\b/g, 'geschlossen')
    .replace(/"([^"]*)"/g, '($1)').replace(/;\s*/g, '\n').replace(/,(?=\S)/g, ', ');
}

export const istVeraltet = (datum, tage, jetzt = Date.now()) => jetzt - Date.parse(datum) > tage * 864e5;
export const datumDe = (d) => new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
