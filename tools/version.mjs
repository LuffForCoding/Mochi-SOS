// Setzt VERSION in sw.js auf eine Prüfsumme aller App-Dateien. Mit --pruefen nur vergleichen.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const wurzel = new URL('../', import.meta.url);
const sw = readFileSync(new URL('sw.js', wurzel), 'utf8');
const dateien = JSON.parse(sw.match(/DATEIEN = (\[.*?\])/s)[1].replace(/'/g, '"'));
const h = createHash('sha256').update(sw.replace(/VERSION = '.*?'/, ''));
for (const d of dateien) h.update(readFileSync(new URL(d === './' ? 'index.html' : d, wurzel)));
const neu = sw.replace(/VERSION = '.*?'/, `VERSION = 'mochi-sos-${h.digest('hex').slice(0, 10)}'`);
if (process.argv.includes('--pruefen')) {
  if (neu !== sw) { console.error('sw.js ist veraltet: node tools/version.mjs ausführen'); process.exit(1); }
} else writeFileSync(new URL('sw.js', wurzel), neu);
