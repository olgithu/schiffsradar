// Baut aus src/ und den Bibliotheken eine einzelne, eigenständige HTML-Datei.
import { readFileSync as r, writeFileSync, copyFileSync } from 'node:fs';
import { feature } from 'topojson-client';
const n = p => r('node_modules/' + p, 'utf8'), s = p => r('src/' + p, 'utf8');
const topo = JSON.parse(n('world-atlas/land-50m.json'));
const land = JSON.stringify(feature(topo, topo.objects.land), (k, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v);
const zwei = v => Math.round(v * 100) / 100;
const netz = JSON.stringify(JSON.parse(n('searoute-js/data/marnet_densified.json')).features.map(f => f.geometry.coordinates.map(c => c.map(zwei))));
const schrift = [400, 600].map(w => `@font-face{font-family:"Barlow Semi Condensed";font-weight:${w};src:url(data:font/woff2;base64,${r(`node_modules/@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-${w}-normal.woff2`).toString('base64')})}`).join('');
const js = t => t.replace(/<\/script/gi, '<\\/script').replace(/^\/\/# sourceMappingURL.*$/gm, '');
const css = n('leaflet/dist/leaflet.css').replace(/url\(images[^)]*\)/g, 'none');
writeFileSync('schiffsradar.html', s('index.html')
  .replace('/*CSS*/', () => schrift + css + n('maplibre-gl/dist/maplibre-gl.css') + s('style.css'))
  .replace('/*LIBS*/', () => js(n('leaflet/dist/leaflet.js') + '\n;' + n('maplibre-gl/dist/maplibre-gl.js') + '\n;' + n('@maplibre/maplibre-gl-leaflet/leaflet-maplibre-gl.js') + '\n;' + n('mqtt/dist/mqtt.min.js') + `\n;const LAND=${land},NETZ=${netz},HAEFEN=${JSON.stringify(s('haefen.txt'))};\n` + s('route.js') + s('hafenliste.js')))
  .replace('/*APP*/', () => js(s('app.js'))));
copyFileSync('schiffsradar.html', 'index.html');   // Startseite für GitHub Pages
