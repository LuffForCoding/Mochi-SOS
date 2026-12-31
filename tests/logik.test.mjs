import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../logik.js';

const { kontakte } = JSON.parse(readFileSync(new URL('../kontakte.json', import.meta.url)));
const M = { lat: 48.1374, lon: 11.5755 };
const osm = (id, lat, lon, tags) => L.ausOsm({ type: 'node', id, lat, lon, tags, timestamp: '2024-05-01T00:00:00Z' }, '2026-12-31');

test('jeder geprüfte Kontakt hat Nummer, Quelle, Prüfdatum und Ort', () => {
  for (const k of kontakte) {
    assert.ok(L.telLink(k.notfallnummer) && k.quelle && k.geprueftAm && k.notdienst, k.id);
    assert.ok(k.einsatzgebiet || L.entfernungKm(M, k) < 30, k.id);
  }
});
test('Telefonnummern', () => {
  assert.equal(L.telLink('+49 (0)89 / 21-80'), 'tel:+49892180');
  assert.equal(L.telLink(' 089 12'), 'tel:08912');
  assert.equal(L.telLink('keine'), null);
  assert.equal(L.telSchluessel('0049 89 123'), L.telSchluessel('089/123'));
  assert.equal(L.telSchluessel('+49 89 123'), L.telSchluessel('089/123'));
});
test('Notdienstzeiten, auch über Mitternacht', () => {
  const r = { notdienst: { art: 'zeiten', von: '07:00', bis: '01:00' } };
  assert.equal(L.notdienstJetzt(r, 30), true);
  assert.equal(L.notdienstJetzt(r, 60), false);
  assert.equal(L.notdienstJetzt(r, 420), true);
  assert.equal(L.notdienstJetzt({}), null);
  assert.equal(L.minutenInBerlin(new Date('2026-12-31T23:05:00Z')), 5);
});
test('Notfall: Belegtes zuerst, Duplikate weg, geschlossener Notdienst hinten', () => {
  const daten = [osm(1, 48.138, 11.576, { name: 'Praxis nebenan' }), osm(2, 48.5, 11.5, { name: 'zu weit' }),
    osm(3, 48.12, 11.7, { name: 'Haar doppelt', phone: '+49 89 461 48 510' })];
  const { liste, entfernt } = L.zusammenstellen({ geprueft: kontakte, osm: daten, ort: M, radiusKm: 25, filter: 'notfall', minuten: 180 });
  const ids = liste.map((e) => e.id);
  assert.equal(ids[0], 'lmu');
  assert.ok(!ids.includes('node/2') && !ids.includes('node/3'));
  assert.ok(ids.indexOf('node/1') < ids.indexOf('germering'));
  assert.equal(entfernt, null);
});
test('unterwegs: nächster belegter Notdienst separat, keine Münchner Tierrettung', () => {
  const { liste, entfernt } = L.zusammenstellen({ geprueft: kontakte, osm: [], ort: { lat: 53.55, lon: 10 }, radiusKm: 25, filter: 'notfall', minuten: 700 });
  assert.equal(liste.length, 0);
  assert.ok(entfernt.km > 400);
});
test('ohne Standort nur geprüfte Kontakte', () => {
  const { liste } = L.zusammenstellen({ geprueft: kontakte, osm: [osm(1, 48, 11, {})], ort: null, radiusKm: 25, filter: 'alle' });
  assert.equal(liste.length, kontakte.length);
});
test('OSM: Klassifizierung und unsichere Links', () => {
  const e = osm(1, 1, 1, { name: 'Tierklinik X', opening_hours: '24/7', website: 'javascript:alert(1)' });
  assert.equal(e.kategorie, 'klinik');
  assert.equal(e.notdienstHinweis, true);
  assert.ok(!e.website || /^https?:/.test(e.website));
});
test('Cache ersetzt nur das abgefragte Gebiet', () => {
  const alt = [osm(1, 48.13, 11.57, {}), osm(2, 53.55, 10, {})];
  assert.deepEqual(L.cacheAktualisieren(alt, [osm(3, 48.14, 11.57, {})], M, 25).map((e) => e.id), ['node/3', 'node/2']);
});
test('Öffnungszeiten auf Deutsch, Abfrage gerundet', () => {
  assert.equal(L.zeitenDeutsch('Mo-Tu 08:00-12:00; We,PH off'), 'Mo-Di 08:00-12:00\nMi, Feiertag geschlossen');
  assert.match(L.overpassAbfrage({ lat: 48.13743, lon: 11.57549 }, 25), /around:26000,48\.14,11\.58/);
});
test('Pferdekliniken stehen im Notfall hinten, Kleintierkliniken nicht', () => {
  const daten = [osm(1, 48.138, 11.576, { name: 'Pferdeklinik X', opening_hours: '24/7' }), osm(2, 48.2, 11.6, { name: 'Praxis Y' }), osm(3, 48.2, 11.61, { name: 'Klinik für Kleintiere und Pferde' })];
  const { liste } = L.zusammenstellen({ geprueft: [], osm: daten, ort: M, radiusKm: 25, filter: 'notfall', minuten: 700 });
  assert.deepEqual(liste.map((e) => e.id), ['node/3', 'node/2', 'node/1']);
});
