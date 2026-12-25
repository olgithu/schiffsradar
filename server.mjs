// Optional: weltweite Schiffe über aisstream.io. Start: node server.mjs  (ab Node 22, keine Installation nötig)
// Der Schlüssel steht in aisstream-key.txt oder in AISSTREAM_API_KEY und verlässt diesen Rechner nur Richtung aisstream.io.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const PORT = process.env.PORT || 8080, ZIEL = process.env.AISSTREAM_URL || 'wss://stream.aisstream.io/v0/stream';
const datei = n => new URL(n, import.meta.url);
let key = process.env.AISSTREAM_API_KEY || '';
if (!key) try { key = readFileSync(datei('aisstream-key.txt'), 'utf8').trim(); } catch {}
const TYPEN = ['PositionReport', 'StandardClassBPositionReport', 'ExtendedClassBPositionReport', 'ShipStaticData', 'StaticDataReport'];

createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(datei('schiffsradar.html')));
  if (u.pathname === '/api/status') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ weltweit: !!key }));
  if (u.pathname !== '/api/strom') return res.writeHead(404).end();
  const b = (u.searchParams.get('box') || '').split(',').map(Number);
  if (!key || b.length !== 4 || b.some(Number.isNaN)) return res.writeHead(400).end();
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); res.write(':\n\n');
  let stapel = [];
  const ws = new WebSocket(ZIEL); ws.binaryType = 'arraybuffer';
  ws.onopen = () => ws.send(JSON.stringify({ APIKey: key, BoundingBoxes: [[[b[0], b[1]], [b[2], b[3]]]], FilterMessageTypes: TYPEN }));
  ws.onmessage = e => {
    try {
      const m = JSON.parse(typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString());
      if (m.error) console.error('aisstream.io meldet:', m.error); else if (stapel.length < 5000) stapel.push(m);
    } catch {}
  };
  ws.onerror = () => console.error('Verbindung zu aisstream.io fehlgeschlagen');
  ws.onclose = () => res.end();           // der Browser verbindet sich von selbst neu
  const takt = setInterval(() => { res.write(stapel.length ? `data: ${JSON.stringify(stapel)}\n\n` : ':\n\n'); stapel = []; }, 1000);
  res.on('close', () => { clearInterval(takt); ws.close(); });
}).listen(PORT, '127.0.0.1', () => console.log(`Schiffsradar: http://localhost:${PORT}  (${key ? 'weltweit' : 'nur Ostsee, kein aisstream-Schlüssel gefunden'})`));
