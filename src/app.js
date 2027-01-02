(() => {
'use strict';
const $ = id => document.getElementById(id);
const REST = 'https://meri.digitraffic.fi/api/ais/v1';
const MQTT_URL = 'wss://meri.digitraffic.fi:443/mqtt';
const MAX_ALTER = 30 * 60e3;          // ältere Positionen verschwinden von der Karte
const OW_URL = 'wss://ais.openwaters.io/v1/stream';
const OW_FLAECHE = 95;                 // ohne Schlüssel sind 100 Quadratgrad je Abo erlaubt
const KANAREN = { mitte: [28.3, -15.8], zoom: 8 }, LANZAROTE = { mitte: [28.85, -13.75], zoom: 9 }, OSTSEE = { mitte: [59.7, 22.5], zoom: 7 };
const ARTEN = {
  fracht: ['Fracht', '#1f8a4c'], tanker: ['Tanker', '#d23b2f'], passagier: ['Passagier', '#2467c9'],
  fischer: ['Fischerei', '#c77700'], arbeit: ['Arbeitsschiffe', '#0f8f9c'],
  sport: ['Segel- und Sportboot', '#a3349f'], sonst: ['Sonstige', '#6c7780']
};
const STATUS = ['In Fahrt mit Motor', 'Vor Anker', 'Manövrierunfähig', 'Manövrierbehindert', 'Tiefgangbehindert',
  'Festgemacht', 'Auf Grund', 'Beim Fischen', 'In Fahrt unter Segel'];
// Die ersten drei MMSI-Ziffern nennen das Flaggenland.
const MID = {};
`AL201 AD202 AT203 PT204,255,263 BE205 BY206 BG207 VA208 CY209,210,212 DE211,218 GE213 MD214 MT215,229,248,249,256 AM216 DK219,220 ES224,225 FR226,227,228 FI230 FO231 GB232,233,234,235 GI236 GR237,239,240,241 HR238 MA242 HU243 NL244,245,246 IT247 IE250 IS251 LI252 LU253 MC254 NO257,258,259 PL261 ME262 RO264 SE265,266 SK267 SM268 CH269 CZ270 TR271 UA272 RU273 MK274 LV275 EE276 LT277 SI278 RS279 AG304,305 BB314 BM310 BS308,309,311 BZ312 CA316 US338,366,367,368,369,303 KY319 CU323 DO327 GL331 HN334 JM339 MX345 PA351,352,353,354,355,356,357,370,371,372,373,374 VC375,376,377 VG378 SA403 BD405 CN412,413,414 TW416 LK417 IN419 IR422 AZ423 IQ425 IL428 JP431,432 KZ436 KR440,441 KP445 KW447 LB450 QA466 SY468 AE470,471 YE473 HK477 AU503 PH548 MY533 NZ512 ID525 SG563,564,565,566 TH567 VN574 MH538 VU576,577 TV572 PW511 CK518 KH514,515 ZA601 DZ605 EG622 LR636,637 LY642 NG657 KM616,620 TG671 TN672 TZ674,677 SL667 CM613 GA626 GN632 AR701 BR710 CL725 CO730 PE760 UY770 VE775 GY750 EC735`
  .split(/\s+/).forEach(t => t.slice(2).split(',').forEach(m => MID[m] = t.slice(0, 2)));
const laender = new Intl.DisplayNames(['de'], { type: 'region' });
const flagge = m => { const c = MID[String(m).slice(0, 3)]; return c ? laender.of(c) : ''; };
const zahl = (n, d = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const sauber = t => String(t ?? '').replace(/(@|\?{2,}).*$/, '').replace(/\s+/g, ' ').trim();
const merke = (k, v) => { try { localStorage.setItem('radar.' + k, JSON.stringify(v)); } catch {} };
const hole = (k, d) => { try { return JSON.parse(localStorage.getItem('radar.' + k)) ?? d; } catch { return d; } };

function artVon(t) {
  if (t >= 70 && t < 80) return 'fracht';
  if (t >= 80 && t < 90) return 'tanker';
  if (t >= 60 && t < 70 || t >= 40 && t < 50) return 'passagier';
  if (t === 30) return 'fischer';
  if (t === 36 || t === 37) return 'sport';
  if (t >= 31 && t <= 35 || t >= 50 && t < 60) return 'arbeit';
  return 'sonst';
}

/* ---------- Schiffsbestand ---------- */
const schiffe = new Map(), stamm = new Map();
let gewaehlt = null, folgen = false, neuZeichnen = true;

function position(mmsi, p) {
  if (!(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180) || !(p.zeit > Date.now() - MAX_ALTER)) return;
  // 9-stellige MMSI mit Länderziffer 2–7: nur Schiffe, keine Tonnen oder Küstenstationen
  if (!/^[2-7]\d{8}$/.test(mmsi)) return;
  let s = schiffe.get(mmsi);
  if (s && p.zeit <= s.zeit) return;
  if (!s) schiffe.set(mmsi, s = { mmsi, spur: [] });
  s.lat = p.lat; s.lon = p.lon; s.zeit = Math.min(p.zeit, Date.now());
  s.sog = p.sog >= 0 && p.sog < 102.3 ? p.sog : null;
  s.cog = p.cog >= 0 && p.cog < 360 ? p.cog : null;
  s.hdg = p.hdg >= 0 && p.hdg < 360 ? p.hdg : null;
  if (p.nav != null) s.nav = p.nav;
  const l = s.spur.at(-1);
  if (!l || Math.abs(l[0] - s.lat) + Math.abs(l[1] - s.lon) > 0.0003) {
    s.spur.push([s.lat, s.lon, s.zeit]); if (s.spur.length > 300) s.spur.shift();
  }
  neuZeichnen = true;
}
function stammdaten(mmsi, d) {
  const alt = stamm.get(mmsi) || {};
  for (const k in d) if (d[k] !== undefined && d[k] !== '') alt[k] = d[k];
  alt.art = artVon(alt.typ);
  stamm.set(mmsi, alt);
}
const info = s => stamm.get(s.mmsi) || {};
const art = s => info(s).art || 'sonst';
const name = s => info(s).name || 'MMSI ' + s.mmsi;
const faehrt = s => s.sog != null && s.sog >= 0.5;
const frisch = s => s.hafen ? !s.fort : s.zeit > Date.now() - MAX_ALTER;

// Zwischen zwei Meldungen wird die Position höchstens 3 Minuten mitgekoppelt.
function koppeln(s, jetzt) {
  if (!faehrt(s) || s.cog == null) return [s.lat, s.lon];
  const sm = s.sog * Math.min(Math.max(jetzt - s.zeit, 0), 180e3) / 3600e3, w = s.cog * Math.PI / 180;
  return [s.lat + sm * Math.cos(w) / 60, s.lon + sm * Math.sin(w) / 60 / Math.max(Math.cos(s.lat * Math.PI / 180), .01)];
}

/* ---------- Quelle 1: Digitraffic (Ostsee, ohne Schlüssel) ---------- */
let mqttLive = false, abrufOk = false, fehler = false;
const digiStamm = v => ({ name: sauber(v.name), ruf: sauber(v.callSign), imo: v.imo || undefined, typ: v.shipType ?? v.type,
  ziel: sauber(v.destination), tief: v.draught > 0 ? v.draught / 10 : undefined, eta: etaBits(v.eta),
  masse: masse(v.referencePointA ?? v.refA, v.referencePointB ?? v.refB, v.referencePointC ?? v.refC, v.referencePointD ?? v.refD) });
const masse = (a, b, c, d) => a + b > 0 ? [a + b, c + d] : undefined;
const etaBits = e => e > 0 ? eta(e >> 16 & 15, e >> 11 & 31, e >> 6 & 31, e & 63) : undefined;
const eta = (mo, t, h, mi) => mo >= 1 && mo <= 12 && t ? [mo, t, h, mi] : undefined;

async function json(url) {
  const r = await fetch(url); if (!r.ok) throw Error('HTTP ' + r.status); return r.json();
}
async function schnappschuss() {
  try {
    const g = await json(`${REST}/locations?from=${Date.now() - MAX_ALTER}`);
    for (const f of g.features) {
      const p = f.properties, [lon, lat] = f.geometry.coordinates;
      position(String(f.mmsi ?? p.mmsi), { lat, lon, sog: p.sog, cog: p.cog, hdg: p.heading, nav: p.navStat, zeit: p.timestampExternal });
    }
    abrufOk = true; fehler = false;
  } catch { abrufOk = false; fehler = true; }
  anzeigen();
}
let stammGeladen = false;
async function stammLaden() {
  try { for (const v of await json(REST + '/vessels')) stammdaten(String(v.mmsi), digiStamm(v)); stammGeladen = true; neuZeichnen = true; anzeigen(); } catch {}
}
function mqttStart() {
  const c = mqtt.connect(MQTT_URL, { clientId: 'schiffsradar-' + Math.random().toString(36).slice(2, 12), reconnectPeriod: 8000, connectTimeout: 15000 });
  let erstes = true;
  c.on('connect', () => {
    mqttLive = true; c.subscribe(['vessels-v2/+/location', 'vessels-v2/+/metadata']);
    if (!erstes) schnappschuss(); erstes = false; anzeigen();
  });
  c.on('close', () => { mqttLive = false; anzeigen(); });
  c.on('error', () => {});
  c.on('message', (thema, roh) => {
    const [, mmsi, was] = thema.split('/');
    let d; try { d = JSON.parse(roh.toString()); } catch { return; }
    if (was === 'location') position(mmsi, { lat: d.lat, lon: d.lon, sog: d.sog, cog: d.cog, hdg: d.heading, nav: d.navStat, zeit: d.time * 1000 });
    else if (was === 'metadata') stammdaten(mmsi, digiStamm(d));
  });
}

/* ---------- Quelle 2: Open Waters AIS (Kanaren und weltweit, ohne Schlüssel) ---------- */
let ow = null, owLive = false, owKasten = null, owTakt = 0, owPause = 8000, weitweg = false;
const flaeche = k => (k[2] - k[0]) * (k[3] - k[1]);
// Kartenausschnitt als [Süd, West, Nord, Ost]; zu große Ausschnitte schrumpfen um die Kartenmitte.
function kasten(rand) {
  const b = karte.getBounds().pad(rand), m = karte.getCenter();
  const c = (n, g) => Math.max(-g, Math.min(g, n));
  let k = [c(b.getSouth(), 85), c(b.getWest(), 180), c(b.getNorth(), 85), c(b.getEast(), 180)];
  const f = Math.sqrt(OW_FLAECHE / flaeche(k));
  if (f < 1) k = [m.lat + (k[0] - m.lat) * f, m.lng + (k[1] - m.lng) * f, m.lat + (k[2] - m.lat) * f, m.lng + (k[3] - m.lng) * f];
  return k.map(n => +n.toFixed(3));
}
function owAbo() {
  const b = karte.getBounds();
  weitweg = flaeche([b.getSouth(), b.getWest(), b.getNorth(), b.getEast()]) > OW_FLAECHE * 3;
  clearTimeout(owTakt);
  owTakt = setTimeout(() => {
    if (ow?.readyState !== 1) return;
    const s = kasten(0), a = owKasten;
    if (a && s[0] >= a[0] && s[1] >= a[1] && s[2] <= a[2] && s[3] <= a[3]) return;   // schon abonniert
    owKasten = kasten(.3);
    if (!(flaeche(owKasten) > 0)) { owKasten = null; return; }
    ow.send(JSON.stringify({ type: 'subscribe', bbox: [owKasten], snapshot: true }));
  }, 1000);
}
function owStart() {
  ow = new WebSocket(OW_URL);
  ow.onopen = () => { owLive = true; owKasten = null; owAbo(); anzeigen(); };
  ow.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.type === 'event') { owPause = 8000; owMeldung(m); }
    else if (m.type === 'error') console.warn('Open Waters:', m);
  };
  ow.onclose = () => { owLive = false; anzeigen(); setTimeout(owStart, owPause); owPause = Math.min(owPause * 2, 120e3); };
}
function owMeldung(m) {
  const d = m.message; if (!d) return;
  const mmsi = String(m.mmsi);
  if (/PositionReport$|^LongRange/.test(m.msg_type))
    position(mmsi, { lat: d.Latitude, lon: d.Longitude, sog: d.Sog, cog: d.Cog, hdg: d.TrueHeading, nav: d.NavigationalStatus, zeit: Date.parse(m.time) });
  const x = d.Dimension || {}, e = d.Eta || {}, B = d.ReportB || {};
  if (m.msg_type === 'ShipStaticData')
    stammdaten(mmsi, { name: sauber(d.Name), ruf: sauber(d.CallSign), imo: d.ImoNumber || undefined, typ: d.Type || undefined, ziel: sauber(d.Destination),
      tief: d.MaximumStaticDraught || undefined, eta: eta(e.Month, e.Day, e.Hour, e.Minute), masse: masse(x.A, x.B, x.C, x.D) });
  else if (m.msg_type === 'ExtendedClassBPositionReport')
    stammdaten(mmsi, { name: sauber(d.Name), typ: d.Type || undefined, masse: masse(x.A, x.B, x.C, x.D) });
  else if (m.msg_type === 'StaticDataReport') {
    if (d.ReportA?.Valid) stammdaten(mmsi, { name: sauber(d.ReportA.Name) });
    if (B.Valid) { const y = B.Dimension || {}; stammdaten(mmsi, { typ: B.ShipType || undefined, ruf: sauber(B.CallSign), masse: masse(y.A, y.B, y.C, y.D) }); }
  }
  nennen(m.attribution); neuZeichnen = true;
}
// Open Waters verlangt, die Herkunft der gezeigten Meldungen zu nennen.
const genannt = new Set();
function nennen(t) {
  t = String(t || '').replace(/^Open Waters AIS \([^)]*\)\.?\s*/, '');
  if (!t || genannt.has(t) || genannt.size > 12) return;
  genannt.add(t);
  const e = document.createElement('i'); e.textContent = t;
  karte.attributionControl.addAttribution(e.innerHTML);
}

/* ---------- Quelle 3: Hafenliste Teneriffa und Westinseln (Liegeplatz statt Position) ---------- */
let liste = null, listeZeit = 0, listeLaeuft = false;
async function hafenLaden() {
  if (listeLaeuft || Date.now() - listeZeit < 15 * 60e3 || !karte.getBounds().intersects(Hafenliste.GEBIET)) return;
  listeLaeuft = true; listeZeit = Date.now();
  try { liste = await Hafenliste.holen(); hafenSetzen(); } catch { listeZeit = Date.now() - 13 * 60e3; }   // in 2 min noch einmal
  listeLaeuft = false;
}
function hafenSetzen() {
  if (!liste) return;
  // Wer live funkt, steht schon mit echter Position auf der Karte
  const live = new Set();
  for (const s of schiffe.values()) if (!s.hafen && frisch(s)) { const i = info(s); if (i.imo) live.add(i.imo); if (i.name) live.add(Hafenliste.schlicht(i.name)); }
  const da = new Set();
  if (Date.now() - liste.stand < 36 * 3600e3) for (const h of Hafenliste.auswerten(liste.text, liste.stand)) {
    if (live.has(h.imo) || live.has(h.schluessel)) continue;
    const id = 'hafen:' + h.schluessel; da.add(id);
    const s = schiffe.get(id) || { mmsi: id, spur: [] };
    Object.assign(s, { lat: h.lat, lon: h.lon, zeit: liste.stand, sog: null, cog: null, hdg: null, hafen: h, fort: false });
    schiffe.set(id, s);
    stamm.set(id, { name: h.name, ruf: h.ruf, imo: h.imo, art: h.art, masse: h.masse, tief: h.tief, ziel: h.nach });
  }
  for (const s of schiffe.values()) if (s.hafen && !da.has(s.mmsi)) s.fort = true;
  neuZeichnen = true; anzeigen();
}

/* ---------- Karte ---------- */
const blick = hole('blick', KANAREN);
const karte = L.map('karte', { zoomControl: false, minZoom: 2, maxZoom: 18, worldCopyJump: true }).setView(blick.mitte, blick.zoom);
karte.attributionControl.setPrefix('');
karte.attributionControl.addAttribution('Schiffe: <a href="https://openwaters.io/ais/">Open Waters AIS</a>, Fintraffic / digitraffic.fi (CC BY 4.0), <a href="https://ckan.puertosdetenerife.org/dataset/">Autoridad Portuaria de Santa Cruz de Tenerife</a> · Häfen: NGA World Port Index, UN/LOCODE · Seegang: Open-Meteo · Karte: <a href="https://openfreemap.org">OpenFreeMap</a>, © OpenMapTiles, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>');
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(karte);
// Eingebaute Küstenlinie: bleibt sichtbar, falls die Grundkarte nicht lädt.
karte.createPane('kueste').style.zIndex = 150;
const kueste = L.geoJSON(LAND, { pane: 'kueste', interactive: false, renderer: L.canvas({ pane: 'kueste', padding: .3 }) }).addTo(karte);
// OpenFreeMap: Vektorkarte ohne Schlüssel, in den Farben der App eingefärbt
let grund = null;
function grundkarte(land, wasser) {
  grund?.remove(); grund = null;
  try {
    grund = L.maplibreGL({ style: `https://tiles.openfreemap.org/styles/${nacht ? 'dark' : 'positron'}`, interactive: false }).addTo(karte);
    const m = grund.getMaplibreMap();
    m.on('error', () => {});
    m.on('style.load', () => {
      for (const l of m.getStyle().layers) {
        if (l.type === 'background') m.setPaintProperty(l.id, 'background-color', land);
        else if (l.type === 'fill' && l['source-layer'] === 'water') m.setPaintProperty(l.id, 'fill-color', wasser);
        else if (l.type === 'symbol' && l['source-layer'] === 'place') m.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:de'], ['get', 'name']]);
      }
    });
  } catch { grund = null; }   // ohne WebGL bleibt die eingebaute Küstenlinie
}
const seezeichen = L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenSeaMap' });

let nacht = hole('nacht', false);
function ansicht() {
  document.documentElement.classList.toggle('nacht', nacht);
  $('nacht').setAttribute('aria-pressed', nacht);
  const st = getComputedStyle(document.documentElement);
  kueste.setStyle({ color: st.getPropertyValue('--kueste'), fillColor: st.getPropertyValue('--land'), fillOpacity: 1, weight: 1 });
  grundkarte(st.getPropertyValue('--land').trim(), st.getPropertyValue('--wasser').trim());
  neuZeichnen = true;
}

const leinwand = document.createElement('canvas'); leinwand.id = 'schiffe';
karte.getContainer().appendChild(leinwand);
const stift = leinwand.getContext('2d');
let gezeichnet = [], zoomt = false;
const aus = new Set(hole('aus', []));
let nurFahrend = hole('fahrend', false);

const sichtbar = s => frisch(s) && !aus.has(art(s)) && (!nurFahrend || faehrt(s));

function zeichnen() {
  const g = karte.getSize(), d = window.devicePixelRatio || 1, jetzt = Date.now();
  if (leinwand.width !== Math.round(g.x * d) || leinwand.height !== Math.round(g.y * d)) {
    leinwand.width = Math.round(g.x * d); leinwand.height = Math.round(g.y * d);
    leinwand.style.width = g.x + 'px'; leinwand.style.height = g.y + 'px';
  }
  stift.setTransform(d, 0, 0, d, 0, 0); stift.clearRect(0, 0, g.x, g.y);
  gezeichnet = [];
  if (zoomt) return;
  const z = karte.getZoom(), k = z < 5 ? .5 : z < 7 ? .65 : z < 9 ? .85 : z < 12 ? 1.05 : 1.3;
  const rand = nacht ? '#05090b' : '#ffffff', schrift = nacht ? '#e3dccb' : '#17303f';
  const wahl = gewaehlt && schiffe.get(gewaehlt);
  if (wahl) {
    reiseZeichnen(wahl, jetzt);
  }
  for (const s of schiffe.values()) {
    if (s !== wahl && !sichtbar(s)) continue;
    const p = karte.latLngToContainerPoint(koppeln(s, jetzt));
    if (p.x < -30 || p.y < -30 || p.x > g.x + 30 || p.y > g.y + 30) continue;
    gezeichnet.push([s, p.x, p.y]);
    stift.save(); stift.translate(p.x, p.y);
    if (s === wahl) { stift.beginPath(); stift.arc(0, 0, 17, 0, 7); stift.strokeStyle = nacht ? '#e8799f' : '#a3195b'; stift.lineWidth = 2.5; stift.stroke(); }
    stift.fillStyle = ARTEN[art(s)][1]; stift.strokeStyle = rand; stift.lineWidth = z < 7 ? .8 : 1.2;
    const w = s.hdg ?? s.cog;
    stift.beginPath();
    if (faehrt(s) && w != null) {
      stift.rotate(w * Math.PI / 180); stift.scale(k, k);
      stift.moveTo(0, -11); stift.quadraticCurveTo(5, -5, 5, 1); stift.lineTo(4.2, 9); stift.lineTo(-4.2, 9); stift.lineTo(-5, 1); stift.quadraticCurveTo(-5, -5, 0, -11);
    } else stift.arc(0, 0, 4.2 * k, 0, 7);
    stift.closePath();
    if (s.hafen) { stift.fillStyle = rand; stift.fill(); stift.strokeStyle = ARTEN[art(s)][1]; stift.lineWidth = 2.4; stift.stroke(); }   // Ring: nur laut Hafenliste
    else { stift.fill(); stift.stroke(); }
    stift.restore();
  }
  if (wahl) reiseMarken(wahl);
  if (z >= 10) {
    stift.font = '600 13px "Barlow Semi Condensed",sans-serif'; stift.lineWidth = 3; stift.strokeStyle = rand; stift.fillStyle = schrift; stift.lineJoin = 'round';
    const belegt = [];
    for (const [s, x, y] of gezeichnet) {
      const n = info(s).name; if (!n) continue;
      const b = stift.measureText(n).width, r = [x + 13, y - 8, x + 13 + b, y + 8];
      if (belegt.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) continue;
      belegt.push(r); stift.strokeText(n, x + 13, y + 4); stift.fillText(n, x + 13, y + 4);
    }
  }
  ortZeichnen();
}
// Nur für das angeklickte Schiff: gefahrene Strecke durchgezogen, geschätzter Weg gestrichelt
function reiseZeichnen(s, jetzt) {
  const farbe = nacht ? '#e8799f' : '#a3195b', hier = koppeln(s, jetzt), r = reise?.mmsi === s.mmsi ? reise : null;
  const linie = (punkte, strich) => {
    if (punkte.length < 2) return;
    stift.beginPath(); stift.setLineDash(strich);
    punkte.forEach((p, i) => { const q = karte.latLngToContainerPoint([p[0], p[1]]); i ? stift.lineTo(q.x, q.y) : stift.moveTo(q.x, q.y); });
    stift.strokeStyle = nacht ? '#05090bcc' : '#ffffffcc'; stift.lineWidth = 5; stift.stroke();
    stift.strokeStyle = farbe; stift.lineWidth = 2.5; stift.stroke(); stift.setLineDash([]);
  };
  stift.lineJoin = 'round';
  const alt = r?.stuecke || [], ende = alt.at(-1)?.at(-1)?.[2] || 0;
  alt.forEach((t, i) => { if (i) linie([alt[i - 1].at(-1), t[0]], [2, 6]); linie(t, []); });
  if (r?.her) linie([...r.her.punkte.slice(0, -1), hier], [9, 7]);
  const neu = s.spur.filter(p => p[2] > ende);
  if (r?.fertig || !alt.length) linie([...(alt.length && !r.liegt ? [alt.at(-1).at(-1)] : []), ...neu, hier], []);
  if (r?.weg) linie([hier, ...r.weg.punkte.slice(1)], [9, 7]);
}
function reiseMarken(s) {
  const farbe = nacht ? '#e8799f' : '#a3195b', r = reise?.mmsi === s.mmsi ? reise : null, alt = r?.stuecke || [];
  const marke = (p, text, dy) => {
    const q = karte.latLngToContainerPoint(p);
    stift.beginPath(); stift.arc(q.x, q.y, 6, 0, 7); stift.fillStyle = nacht ? '#131c22' : '#fff'; stift.fill(); stift.strokeStyle = farbe; stift.lineWidth = 3; stift.stroke();
    stift.font = '600 14px "Barlow Semi Condensed",sans-serif'; stift.lineWidth = 4; stift.strokeStyle = nacht ? '#05090b' : '#fff'; stift.fillStyle = farbe;
    stift.strokeText(text, q.x + 11, q.y + dy); stift.fillText(text, q.x + 11, q.y + dy);
  };
  if (r?.von && alt.length) marke(alt[0][0].slice(0, 2), 'Von ' + kurz(r.von), -9);
  if (r?.her) marke(r.her.punkte[0], 'Von ' + kurz(r.von), -9);
  if (r?.weg) marke(r.weg.punkte.at(-1), 'Nach ' + kurz(r.nach), 19);
}
let letzte = 0;
(function takt(t) {
  if (neuZeichnen && t - letzte > 200 || t - letzte > 1000) { letzte = t; neuZeichnen = false; zeichnen(); }
  requestAnimationFrame(takt);
})(0);
karte.on('move zoom resize viewreset', zeichnen);
karte.on('zoomanim', () => { zoomt = true; zeichnen(); });
karte.on('zoomend', () => { zoomt = false; zeichnen(); });
karte.on('moveend', () => { const c = karte.getCenter(); merke('blick', { mitte: [c.lat, c.lng], zoom: karte.getZoom() }); owAbo(); hafenLaden(); anzeigen(); });
karte.on('dragstart', () => { if (folgen) { folgen = false; $('folgen').setAttribute('aria-pressed', false); } });

function trefferBei(p, r) {
  let best = null, dist = r * r;
  for (const [s, x, y] of gezeichnet) { const q = (x - p.x) ** 2 + (y - p.y) ** 2; if (q < dist) { dist = q; best = s; } }
  return best;
}
const grob = matchMedia('(pointer:coarse)').matches;
karte.on('click', e => { const s = trefferBei(e.containerPoint, grob ? 24 : 14); s ? waehlen(s.mmsi) : tafelZu(); });
karte.on('mousemove', e => {
  const s = trefferBei(e.containerPoint, 14), c = karte.getContainer();
  c.classList.toggle('treffer', !!s); c.title = s ? name(s) : '';
});

/* ---------- Reise des gewählten Schiffs ---------- */
let reise = null;
const STD = 3600e3;
async function reiseLaden(s) {
  const r = reise = { mmsi: s.mmsi, fertig: false }; zielPlanen(s); reiseTafel();
  if (s.hafen) {          // Hafenliste: kein Funkverlauf, nur Herkunft und Ziel
    r.fertig = true; r.von = Route.ziel(s.hafen.von, [s.lat, s.lon]);
    if (r.von && Route.sm([r.von.lat, r.von.lon], [s.lat, s.lon]) >= 3) r.her = Route.weg([r.von.lat, r.von.lon], [s.lat, s.lon]);
    reiseTafel(); neuZeichnen = true; return;
  }
  if (!info(s).ziel) await angabenLaden(s);
  try {
    if (!await verlauf(r, 7) && r === reise) await verlauf(r, 30);     // lange Überfahrt
  } catch (e) { r.fehler = true; }
  r.fertig = true;
  if (r === reise) { reiseTafel(); neuZeichnen = true; }
}
// Ziel und Maße funkt ein Schiff nur alle paar Minuten: fehlen sie, den letzten bekannten Stand holen
async function angabenLaden(s) {
  try {
    const v = (await json('https://ais.openwaters.io/v1/vessels/' + s.mmsi)).properties, e = String(v.eta || '').match(/^(\d+)-(\d+) (\d+):(\d+)/);
    stammdaten(s.mmsi, { name: sauber(v.name), ruf: sauber(v.callsign), imo: v.imo || undefined, typ: v.type || undefined, ziel: sauber(v.destination),
      tief: v.draught || undefined, eta: e ? eta(+e[1], +e[2], +e[3], +e[4]) : undefined, masse: v.length ? [v.length, v.beam || 0] : undefined });
    if (reise?.mmsi === s.mmsi) { zielPlanen(s); tafel(); reiseTafel(); }
  } catch {}
}
async function verlauf(r, tage) {
  const j = await json(`https://ais.openwaters.io/v1/vessels/${r.mmsi}/track?from=${new Date(Date.now() - tage * 24 * STD).toISOString().slice(0, 19)}Z`);
  if (r !== reise || j.geometry?.type !== 'LineString') return r !== reise;
  Object.values(j.attribution || {}).forEach(nennen);
  const p = j.geometry.coordinates.map((c, i) => [c[1], c[0], Date.parse(j.properties.times[i])]);
  const luecke = new Set(j.properties.breaks || []);
  // Hafenaufenthalte: mindestens 15 min im Umkreis von 0,5 sm, höchstens 8 sm vom Hafen
  const halte = [];
  for (let i = p.length - 1; i > 0; i--) {
    let k = i; while (k > 0 && Route.sm(p[k - 1], p[i]) < .5) k--;
    if (p[i][2] - p[k][2] >= 15 * 60e3) { const h = Route.hafenBei(p[i]); if (h) halte.push([k, i, h]); i = k; }
    if (halte.length > 1) break;
  }
  let bis = p.length, start = 0; r.von = null; r.liegt = null; r.abLuecke = false;
  const s = schiffe.get(r.mmsi);
  if (halte[0] && halte[0][1] >= p.length - 2 && s && Route.sm(p[halte[0][1]], [s.lat, s.lon]) < .5) { r.liegt = halte.shift()[2]; r.seit = p[0][2]; bis = null; }
  const jetzigerHalt = bis === null ? (() => { let k = p.length - 1; while (k > 0 && Route.sm(p[k - 1], p.at(-1)) < .5) k--; return k; })() : p.length - 1;
  if (r.liegt) r.seit = p[jetzigerHalt][2];
  if (halte[0]) { start = halte[0][1]; r.von = halte[0][2]; }
  // Lange Funkstille bei kaum Weg: dort lag das Schiff wohl unbemerkt in einem Hafen
  for (let i = jetzigerHalt; i > start; i--) {
    const h = (p[i][2] - p[i - 1][2]) / STD;
    if (h > 6 && Route.sm(p[i], p[i - 1]) / h < 4) { start = i; r.von = null; r.abLuecke = true; break; }
  }
  r.ab = p[start][2]; r.stuecke = [];
  for (let i = start; i <= jetzigerHalt; i++) { if (i === start || luecke.has(i)) r.stuecke.push([]); r.stuecke.at(-1).push(p[i]); }
  return !!r.von || r.abLuecke;
}
function zielPlanen(s) {
  const r = reise; if (r?.mmsi !== s.mmsi) return;
  const hier = [s.lat, s.lon], text = info(s).ziel;
  if (text !== r.text) { r.text = text; r.nach = Route.ziel(text, hier); r.weg = null; r.geplant = null; }
  if (!r.nach || r.geplant && Route.sm(r.geplant, hier) < 2) return;
  const z = [r.nach.lat, r.nach.lon]; r.geplant = hier;
  r.weg = Route.sm(hier, z) < 3 ? null : Route.weg(hier, z); r.da = !r.weg && Route.sm(hier, z) < 3;
  neuZeichnen = true;
}
const utc = t => new Date(t).toLocaleString('de-DE', { timeZone: 'UTC', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const ortszeit = t => new Date(t).toLocaleString('de-DE', { timeZone: 'Atlantic/Canary', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const REISEHINWEIS = $('reisehinweis').textContent;
const kurz = h => h.name.replace(/ De /g, ' de ').replace(/ Del /g, ' del ');
const hafen = h => kurz(h) + (h.code ? ', ' + laender.of(h.code.slice(0, 2)) : '');
function dauer(h) { return h < 1 ? Math.round(h * 60) + ' min' : h < 48 ? `${Math.floor(h)} h ${Math.round(h % 1 * 60)} min` : zahl(h / 24, 1) + ' Tage'; }
function reiseTafel() {
  const r = reise, s = r && schiffe.get(r.mmsi); if (!s) return;
  if (s.hafen) {
    const h = s.hafen, roh = t => t.toLowerCase().replace(/(^|[\s(-])\p{L}/gu, c => c.toUpperCase());
    const ohne = t => t ? roh(t) : 'Nicht angegeben';
    zeilen($('reise'), [
      ['Von', r.von ? hafen(r.von) : ohne(h.von)], [h.anker ? 'Ankert vor' : 'Liegt in', h.ort], ['Ankunft (Ortszeit)', !h.dauernd && ortszeit(h.an)],
      ['Abfahrt geplant', h.dauernd ? 'Dauerliegeplatz' : h.ab && ortszeit(h.ab)], ['Nach', r.nach ? hafen(r.nach) : ohne(h.nach)], ['Bis zum Ziel', r.weg && zahl(r.weg.sm) + ' sm']]);
    $('reisehinweis').textContent = 'Gestrichelt: geschätzter Weg von der Herkunft und zum Ziel, nicht die echte Fahrt.';
    $('reisehinweis').hidden = $('ganz').hidden = !(r.weg || r.her); return;
  }
  $('reisehinweis').textContent = REISEHINWEIS;
  zeilen($('reise'), [
    ['Von', r.von ? hafen(r.von) : !r.fertig ? 'Wird geladen …' : r.fehler ? 'Verlauf nicht erreichbar' : 'Starthafen nicht erfasst'],
    [r.von ? 'Abfahrt (UTC)' : 'Aufgezeichnet ab (UTC)', r.fertig && r.stuecke && utc(r.ab)],
    ['Liegt jetzt in', r.liegt && hafen(r.liegt)], ['Dort seit (UTC)', r.liegt && utc(r.seit)],
    ['Nach', r.nach ? hafen(r.nach) : r.text ? 'Zielangabe nicht erkannt' : 'Kein Ziel gemeldet'],
    ['Noch etwa', r.weg ? zahl(r.weg.sm) + ' sm' + (s.sog > 2 ? ', ' + dauer(r.weg.sm / s.sog) : '') : r.da && !r.liegt && 'Am Ziel']]);
  $('reisehinweis').hidden = !(r.weg || r.stuecke); $('ganz').hidden = !(r.weg || r.stuecke);
}
$('ganz').onclick = () => {
  const s = schiffe.get(gewaehlt); if (!s || !reise) return;
  folgen = false; $('folgen').setAttribute('aria-pressed', false);
  const handy = innerWidth <= 760; if (handy) tafelZu();      // auf dem Handy Platz für die Karte machen
  const p = [[s.lat, s.lon], ...(reise.stuecke || []).flat(), ...(reise.her?.punkte || []), ...(reise.weg?.punkte || [])].map(q => [q[0], q[1]]);
  karte.fitBounds(L.latLngBounds(p), { paddingTopLeft: handy ? [30, 70] : [380, 50], paddingBottomRight: handy ? [70, 60] : [90, 50], maxZoom: 13 });
};

/* ---------- Schiffstafel ---------- */
let seeNr = 0;
// Nur das Fenster schließen: Schiff und Route bleiben markiert, bis ein anderes gewählt wird
function tafelZu() { $('schiff').hidden = true; if (!$('hinweis').hidden) duennOk = true; anzeigen(); }
function waehlen(mmsi, hin) {
  gewaehlt = mmsi; folgen = false; $('folgen').setAttribute('aria-pressed', false);
  $('schiff').hidden = !mmsi; neuZeichnen = true; seeNr++;
  if (reise?.mmsi !== mmsi || reise.fehler) reise = null;
  const s = mmsi && schiffe.get(mmsi); if (!s) return;
  $('schiff').scrollTop = 0; tafel(); seegang(s, seeNr); if (!reise) reiseLaden(s);
  menue(null);
  if (hin) zeige(s, Math.max(karte.getZoom(), s.hafen ? 14 : 11));
}
// Schiff in den freien Kartenteil rücken, auf dem Handy über die Tafel
function zeige(s, z = karte.getZoom()) {
  const versatz = $('schiff').hidden ? [0, 0] : innerWidth <= 760 ? [0, innerHeight * .2] : [-170, 0];
  karte.setView(karte.unproject(karte.project(koppeln(s, Date.now()), z).add(versatz), z), z);
}
function zeilen(ziel, paare) {
  ziel.replaceChildren(...paare.filter(p => p[1]).map(([a, b, einheit]) => {
    const z = document.createElement('div'), t = document.createElement('dt'), d = document.createElement('dd');
    t.textContent = a; d.textContent = b;
    if (einheit) { const k = document.createElement('small'); k.textContent = ' ' + einheit; d.append(k); }
    z.append(t, d); return z;
  }));
}
const grad = (v, p, n) => { const a = Math.abs(v), g = Math.floor(a), m = (a - g) * 60; return `${g}° ${zahl(m, 2)}′ ${v < 0 ? n : p}`; };
function vor(ms) { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `vor ${s} s` : `vor ${Math.round(s / 60)} min`; }
function tafel() {
  const s = gewaehlt && schiffe.get(gewaehlt); if (!s) return;
  const i = info(s), a = ARTEN[art(s)], t = $('schiff');
  t.querySelector('h2').textContent = name(s);
  $('art').firstChild.style.background = a[1];
  $('art').lastChild.textContent = [i.typ || s.hafen && art(s) !== 'sonst' ? a[0] : 'Schiffsart unbekannt', s.hafen ? s.hafen.flagge : flagge(s.mmsi)].filter(Boolean).join(', ');
  $('fotos').href = 'https://duckduckgo.com/?ia=images&iax=images&q=' + encodeURIComponent(`${i.name || s.mmsi} ${i.imo ? 'IMO ' + i.imo : ''} Schiff`);
  if (s.hafen) {
    zeilen($('werte'), [['Länge', i.masse ? String(i.masse[0]) : '–', i.masse ? 'm' : ''], ['Breite', i.masse?.[1] ? String(i.masse[1]) : '–', i.masse?.[1] ? 'm' : ''], ['Tiefgang', i.tief ? zahl(i.tief, 1) : '–', i.tief ? 'm' : '']]);
    zeilen($('daten'), [['Status', s.fort ? 'Nicht mehr in der Hafenliste' : s.hafen.anker ? 'Vor Anker laut Hafenliste' : 'Im Hafen laut Hafenliste'], ['Liegeplatz', s.hafen.platz], ['Position', 'Ungefähr, kein Funkempfang'],
      ['Rufzeichen', i.ruf], ['IMO', i.imo && String(i.imo)], ['Stand der Liste (Ortszeit)', ortszeit(s.zeit)]]);
    return;
  }
  zeilen($('werte'), [
    ['Fahrt', s.sog == null ? '–' : zahl(s.sog, 1), s.sog == null ? '' : 'kn'],
    ['Kurs', s.cog == null || !faehrt(s) ? '–' : String(Math.round(s.cog) % 360).padStart(3, '0') + '°'],
    ['Tiefgang', i.tief ? zahl(i.tief, 1) : '–', i.tief ? 'm' : '']]);
  zeilen($('daten'), [
    ['Status', STATUS[s.nav] || (faehrt(s) ? 'In Fahrt' : 'Liegt still')], ['Ziel laut Schiff', i.ziel],
    ['Ankunft (UTC)', i.eta && `${i.eta[1]}.${i.eta[0]}.` + (i.eta[2] < 24 && i.eta[3] < 60 ? ` ${String(i.eta[2]).padStart(2, 0)}:${String(i.eta[3]).padStart(2, 0)}` : '')],
    ['Länge × Breite', i.masse && `${i.masse[0]} × ${i.masse[1]} m`], ['Position', `${grad(s.lat, 'N', 'S')}, ${grad(s.lon, 'O', 'W')}`],
    ['Rufzeichen', i.ruf], ['IMO', i.imo && String(i.imo)], ['MMSI', s.mmsi], ['Letzte Meldung', vor(Date.now() - s.zeit)]]);
}
async function seegang(s, nr) {
  const ziel = $('see'); zeilen(ziel, [['Wird geladen …', ' ']]);
  let p;
  try {
    const c = (await json(`https://marine-api.open-meteo.com/v1/marine?latitude=${s.lat.toFixed(2)}&longitude=${s.lon.toFixed(2)}&current=wave_height,wave_direction,wave_period,sea_surface_temperature&cell_selection=sea`)).current;
    const w = c.wave_direction == null ? '' : 'aus ' + ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'][Math.round(c.wave_direction / 45) % 8];
    p = [['Wellenhöhe', c.wave_height != null && `${zahl(c.wave_height, 1)} m ${w}`], ['Wellenperiode', c.wave_period != null && zahl(c.wave_period, 1) + ' s'],
      ['Wassertemperatur', c.sea_surface_temperature != null && zahl(c.sea_surface_temperature, 1) + ' °C']];
    if (!p.some(x => x[1])) p = [['Für diese Position gibt es keine Werte.', ' ']];
  } catch { p = [['Seegang konnte nicht geladen werden.', ' ']]; }
  if (nr === seeNr) zeilen(ziel, p);
}
$('zu').onclick = tafelZu;
$('folgen').onclick = () => { folgen = !folgen; $('folgen').setAttribute('aria-pressed', folgen); const s = schiffe.get(gewaehlt); if (folgen && s) zeige(s); };

/* ---------- Suche ---------- */
function suchen() {
  const q = $('suche').value.trim().toLowerCase(), t = $('treffer');
  t.hidden = q.length < 2; if (t.hidden) return;
  const n = [];
  for (const s of schiffe.values()) {
    if (!frisch(s)) continue;
    const i = info(s), nm = (i.name || '').toLowerCase();
    const r = nm.startsWith(q) ? 0 : nm.includes(q) ? 1 : [s.mmsi, i.ruf, i.imo, i.ziel].some(x => String(x ?? '').toLowerCase().includes(q)) ? 2 : 9;
    if (r < 9) n.push([r, s]);
  }
  n.sort((a, b) => a[0] - b[0] || name(a[1]).localeCompare(name(b[1])));
  t.replaceChildren(...n.slice(0, 20).map(([, s]) => {
    const b = document.createElement('button'), z = document.createElement('span');
    z.textContent = ARTEN[art(s)][0]; b.append(name(s), z);
    b.onclick = () => { $('suche').value = ''; suchen(); $('suche').blur(); waehlen(s.mmsi, true); };
    return b;
  }));
  if (!n.length) { const p = document.createElement('p'); p.textContent = 'Kein Schiff mit aktueller Position gefunden.'; t.append(p); }
}
$('suche').oninput = suchen;
$('suche').onkeydown = e => { if (e.key === 'Enter') $('treffer').querySelector('button')?.click(); if (e.key === 'Escape') { $('suche').value = ''; suchen(); } };

/* ---------- Filter, Knöpfe, Anzeige ---------- */
const zaehler = {};
for (const [k, [titel, farbe]] of Object.entries(ARTEN)) {
  const b = document.createElement('button'), i = document.createElement('i');
  i.style.setProperty('--f', farbe); b.append(i, titel, zaehler[k] = document.createElement('b'));
  b.setAttribute('aria-pressed', !aus.has(k));
  b.onclick = () => { aus.has(k) ? aus.delete(k) : aus.add(k); b.setAttribute('aria-pressed', !aus.has(k)); merke('aus', [...aus]); neuZeichnen = true; };
  $('filter').append(b);
}
{ const b = document.createElement('button'), i = document.createElement('i'); b.className = 'fahrend';
  i.style.setProperty('--f', 'var(--akzent)'); b.append(i, 'Nur fahrende Schiffe'); b.setAttribute('aria-pressed', nurFahrend);
  b.onclick = () => { nurFahrend = !nurFahrend; b.setAttribute('aria-pressed', nurFahrend); merke('fahrend', nurFahrend); neuZeichnen = true; };
  $('filter').append(b); }
{ const p = document.createElement('p'); p.textContent = 'Ring: liegt laut Hafenliste im Hafen, Position ungefähr'; $('filter').append(p); }
$('plus').onclick = () => karte.zoomIn(); $('minus').onclick = () => karte.zoomOut();
$('nacht').onclick = () => { nacht = !nacht; merke('nacht', nacht); ansicht(); };
const zeichenAn = an => { an ? seezeichen.addTo(karte) : seezeichen.remove(); $('zeichen').setAttribute('aria-pressed', an); merke('zeichen', an); };
$('zeichen').onclick = () => zeichenAn(!karte.hasLayer(seezeichen));
/* ---------- Eigener Standort (bleibt im Browser, wird nirgends hingeschickt) ---------- */
let standort = null, wache = null, ortHin = false, ortFehler = null;
function ortStart(hin) {
  if (!navigator.geolocation) { ortFehler = 'Dieser Browser gibt keinen Standort weiter.'; return anzeigen(); }
  ortHin = hin; ortFehler = null;
  if (hin && standort) { ortHin = false; karte.setView([standort.lat, standort.lon], Math.max(karte.getZoom(), 11)); }
  if (wache !== null) return;
  wache = navigator.geolocation.watchPosition(p => {
    standort = { lat: p.coords.latitude, lon: p.coords.longitude, genau: p.coords.accuracy };
    ortFehler = null; neuZeichnen = true; $('ort').setAttribute('aria-pressed', true);
    if (ortHin) { ortHin = false; karte.setView([standort.lat, standort.lon], Math.max(karte.getZoom(), 11)); }
  }, e => {
    if (e.code === 1 || !standort) { navigator.geolocation.clearWatch(wache); wache = null; }
    if (e.code === 1) { standort = null; neuZeichnen = true; $('ort').setAttribute('aria-pressed', false); }
    if (ortHin) { ortFehler = e.code === 1 ? 'Der Standort ist gesperrt. Erlaube ihn in den Browser-Einstellungen für diese Seite.' : 'Dein Standort wurde nicht gefunden. Versuche es noch einmal.'; anzeigen(); }
    ortHin = false;
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 });
}
function ortZeichnen() {
  if (!standort) return;
  const q = karte.latLngToContainerPoint([standort.lat, standort.lon]), blau = '#0b62e0';
  const r = q.y - karte.latLngToContainerPoint([standort.lat + standort.genau / 111320, standort.lon]).y;
  stift.beginPath(); stift.arc(q.x, q.y, Math.max(14, Math.min(r, 3000)), 0, 7); stift.fillStyle = blau + '2e'; stift.fill();
  stift.beginPath(); stift.arc(q.x, q.y, 8, 0, 7); stift.fillStyle = blau; stift.fill(); stift.strokeStyle = '#fff'; stift.lineWidth = 3; stift.stroke();
  stift.font = '600 14px "Barlow Semi Condensed",sans-serif'; stift.lineWidth = 4; stift.lineJoin = 'round';
  stift.strokeStyle = nacht ? '#05090b' : '#fff'; stift.fillStyle = nacht ? '#8dbaff' : blau;
  stift.strokeText('Mein Standort', q.x + 14, q.y + 5); stift.fillText('Mein Standort', q.x + 14, q.y + 5);
}
$('ort').onclick = () => ortStart(true);
// Schon erlaubt? Dann gleich markieren, ohne die Karte zu verschieben
navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted') ortStart(false); }).catch(() => {});

let hinweisTat = null, weitOk = false, duennOk = false, bewegt = Date.now();
karte.on('moveend', () => { bewegt = Date.now(); });
const zu = o => { tafelZu(); folgen = false; $('folgen').setAttribute('aria-pressed', false); karte.setView(o.mitte, o.zoom); };
// Ausklappmenüs der Seitenleiste: höchstens eines offen, ein Klick daneben fährt es ein
const MENUES = { lupe: 'suchmenue', gebiet: 'orte', filterauf: 'filter' };
function menue(auf) {
  for (const k in MENUES) { $(MENUES[k]).hidden = k !== auf; $(k).setAttribute('aria-expanded', k === auf); }
}
for (const k in MENUES) $(k).onclick = () => {
  menue($(MENUES[k]).hidden ? k : null);
  if (k === 'lupe' && !$('suchmenue').hidden) $('suche').focus();
};
$('kanaren').onclick = () => { menue(null); zu(KANAREN); };
$('ostsee').onclick = () => { menue(null); zu(OSTSEE); };
addEventListener('pointerdown', e => { if (!e.target.closest('#suchmenue,#orte,#filter,#lupe,#gebiet,#filterauf')) menue(null); });
addEventListener('keydown', e => { if (e.key === 'Escape') menue(null); });
$('hinweis').querySelector('button').onclick = () => hinweisTat?.();
function anzeigen() {
  const b = karte.getBounds(), n = {}; let alle = 0, imBild = 0;
  for (const [m, s] of schiffe) {
    if (!frisch(s)) { if (m !== gewaehlt) schiffe.delete(m); continue; }
    alle++; n[art(s)] = (n[art(s)] || 0) + 1; if (b.contains([s.lat, s.lon])) imBild++;
  }
  for (const k in zaehler) zaehler[k].textContent = zahl(n[k] || 0);
  const live = mqttLive || abrufOk || owLive;
  $('stand').className = live ? 'live' : fehler ? 'fehler' : '';
  $('stand').lastChild.textContent = alle ? `${zahl(alle)} ${alle === 1 ? 'Schiff' : 'Schiffe'}, ${zahl(imBild)} im Bild${live ? '' : ' (Verbindung verloren)'}` : fehler && !live ? 'Keine Verbindung' : live ? 'Warte auf Meldungen …' : 'Verbinde …';
  let h = null;
  const m = karte.getCenter(), duenn = owLive && owKasten && Date.now() - bewegt > 4000 && m.lat > 27 && m.lat < 29.6 && m.lng > -18.6 && m.lng < -14.7
    && [...schiffe.values()].filter(s => !s.hafen && frisch(s) && s.lat > 27 && s.lat < 29.6 && s.lon > -18.6 && s.lon < -16).length < 5;   // bei Teneriffa kaum Funkempfang
  if (ortFehler) h = [ortFehler, 'OK', () => { ortFehler = null; anzeigen(); }];
  else if (fehler && !live) h = ['Die Schiffsdaten sind gerade nicht erreichbar.', 'Neu laden', laden];
  else if (weitweg && !weitOk && !gewaehlt) h = ['Neue Schiffe werden nur rund um die Kartenmitte geladen. Zoome für alle näher heran.', 'OK', () => { weitOk = true; anzeigen(); }];
  else if (duenn && !duennOk && !gewaehlt) h = [liste ? 'Um Teneriffa und Gran Canaria fehlt zurzeit der Live-Empfang. Ringe zeigen Schiffe, die laut Hafenliste im Hafen liegen.' : 'Um Teneriffa und Gran Canaria fehlt zurzeit der Live-Empfang.', 'Zu Lanzarote', () => { duennOk = true; zu(LANZAROTE); }];
  else if (alle && !imBild && Date.now() - bewegt > 6000) h = ['Hier sind gerade keine Schiffe gemeldet.', 'Zu den Kanaren', () => zu(KANAREN)];
  $('hinweis').hidden = !h || !$('schiff').hidden && innerWidth <= 760;
  if (h) { $('hinweis').firstChild.textContent = h[0]; $('hinweis').lastChild.textContent = h[1]; hinweisTat = h[2]; }
}
function laden() { schnappschuss(); if (!stammGeladen) stammLaden(); }

setInterval(() => { tafel(); if (reise) { const g = schiffe.get(reise.mmsi); if (g) { zielPlanen(g); reiseTafel(); } } const s = folgen && schiffe.get(gewaehlt); if (s) zeige(s); }, 1000);
setInterval(anzeigen, 3000);
setInterval(() => { hafenLaden(); hafenSetzen(); }, 30000);
setInterval(() => { if (!mqttLive || !stammGeladen) laden(); }, 60000);
ansicht(); if (hole('zeichen', false)) zeichenAn(true);
laden(); mqttStart(); owStart(); hafenLaden();
})();
