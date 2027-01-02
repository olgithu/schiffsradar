// Schiffe in den Häfen von Teneriffa, La Palma, La Gomera und El Hierro: offene Daten der Hafenbehörde.
// Die Liste nennt nur den Liegeplatz. Die Linien unten (von, bis) sind aus der Karte abgelesen, also ungefähr.
const Hafenliste = (() => {
  // Die erste Liste sagt, wer da ist (auch Kreuzfahrtschiffe). Die zweite ergänzt Schiffsart und Maße.
  const BASIS = 'https://storage.googleapis.com/storage/v1/b/apsct_ckan_pro/o/', LISTEN = ['Buques%20En%20Puerto%2FBUQUES_EN_PUERTO.csv', 'Escalas%20Situacion%20Dia%2FEscalas_Situacion_Dia.csv'];
  const STD = 3600e3, GEBIET = [[27.6, -18.2], [28.9, -16]];
  const PLATZ = {
    1100: [28.4605, -16.2470], 1160: [28.4644, -16.2446, 28.4638, -16.2440], 1210: [28.4630, -16.2461], 1500: [28.4622, -16.2451, 28.4610, -16.2453],
    1600: [28.4605, -16.2456, 28.4600, -16.2457], 1700: [28.4636, -16.2456, 28.4632, -16.2452], 1800: [28.4590, -16.2459, 28.4565, -16.2472],
    2100: [28.4745, -16.2400, 28.4785, -16.2369], 2250: [28.4706, -16.2426], 2257: [28.4698, -16.2431], 2260: [28.4702, -16.2450], 2270: [28.4702, -16.2437],
    2300: [28.4741, -16.2442], 2510: [28.4706, -16.2458, 28.4735, -16.2446], 2520: [28.4750, -16.2439, 28.4762, -16.2430], 2600: [28.4766, -16.2426, 28.4774, -16.2418], 2700: [28.4781, -16.2411],
    3100: [28.4868, -16.2284, 28.4885, -16.2270], 3110: [28.4857, -16.2291, 28.4854, -16.2287], 3150: [28.4850, -16.2312], 3200: [28.4886, -16.2260, 28.4890, -16.2205],
    3400: [28.4889, -16.2202, 28.4880, -16.2203], 3500: [28.4870, -16.2212, 28.4846, -16.2247], 3600: [28.4843, -16.2258, 28.4836, -16.2280],
    4100: [28.4961, -16.2078, 28.4984, -16.2033], 4200: [28.4985, -16.2026, 28.4980, -16.2023], 4300: [28.4976, -16.2030, 28.4957, -16.2064],
    5100: [28.4490, -16.2642], 5200: [28.4497, -16.2622], 7000: [28.462, -16.228, 28.440, -16.245],
    8100: [28.0755, -16.4967, 28.0730, -16.4957], 8200: [28.0768, -16.4905, 28.0780, -16.4889], 8300: [28.0773, -16.4876], 8400: [28.0760, -16.4870, 28.0720, -16.4879], 8500: [28.0715, -16.4881, 28.0702, -16.4892],
    9100: [28.6789, -17.7669], 9101: [28.6768, -17.7682, 28.6755, -17.7680], 9102: [28.6752, -17.7679, 28.6740, -17.7677], 9103: [28.6775, -17.7670, 28.6784, -17.7670],
    9113: [28.6770, -17.7664, 28.6752, -17.7659], 9114: [28.6746, -17.7658, 28.6735, -17.7655], 9140: [28.6734, -17.7688, 28.6724, -17.7686],
    9201: [28.0874, -17.1081], 9202: [28.0861, -17.1085], 9203: [28.0848, -17.1087], 9204: [28.0883, -17.1081], 9270: [28.0845, -17.1115],
    9301: [28.0474, -16.7181], 9302: [28.0467, -16.7172], 9303: [28.0481, -16.7180, 28.0484, -16.7178], 9304: [28.0482, -16.7190, 28.0486, -16.7186],
    9305: [28.0489, -16.7194, 28.0492, -16.7188], 9330: [28.0487, -16.7190], 9340: [28.0489, -16.7194, 28.0492, -16.7188], 9370: [28.0470, -16.7140, 28.0455, -16.7125],
    9401: [27.7833, -17.9015], 9402: [27.7818, -17.9014], 9440: [27.7850, -17.9020]
  };
  const ORT = { T: ['Santa Cruz de Tenerife', 28.476, -16.240], C: ['Los Cristianos, Teneriffa', 28.0467, -16.7165], P: ['Santa Cruz de La Palma', 28.676, -17.767],
    G: ['San Sebastián de La Gomera', 28.087, -17.1085], H: ['La Estaca, El Hierro', 27.783, -17.902] };
  const schlicht = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  function tabelle(text) {
    const z = []; let zeile = [], feld = '', zitat = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (zitat) { if (c !== '"') feld += c; else if (text[i + 1] === '"') { feld += c; i++; } else zitat = false; }
      else if (c === '"') zitat = true;
      else if (c === ',') { zeile.push(feld); feld = ''; }
      else if (c === '\n') { zeile.push(feld.replace(/\r$/, '')); z.push(zeile); zeile = []; feld = ''; }
      else feld += c;
    }
    if (feld || zeile.length) { zeile.push(feld); z.push(zeile); }
    const kopf = z.shift() || [];
    return z.filter(r => r.length === kopf.length).map(r => Object.fromEntries(kopf.map((k, i) => [k.trim(), r[i].trim()])));
  }
  // Uhrzeiten der Liste sind Ortszeit der Kanaren
  const uhr = new Intl.DateTimeFormat('en-GB', { timeZone: 'Atlantic/Canary', hour: '2-digit', hourCycle: 'h23' });
  function zeit(t) {
    const m = String(t).match(/^(\d\d)[-/](\d\d)[-/](\d{4}) (\d\d):(\d\d)/); if (!m) return null;
    const u = Date.UTC(+m[3], m[2] - 1, +m[1], +m[4], +m[5]);
    return u - ((+uhr.format(u) - new Date(u).getUTCHours() + 24) % 24) * STD;
  }
  const komma = t => parseFloat(String(t).replace(/\./g, '').replace(',', '.')) || undefined;
  const imo = t => /^\d{7}$/.test(t) && [...t].slice(0, 6).reduce((s, c, i) => s + c * (7 - i), 0) % 10 === +t[6] ? +t : undefined;
  function artVon(t) {
    if (/^(GA|XP|M[A-Z])-|PASAJ|EXCURSION|CRUCERO/i.test(t) && !/^GO/.test(t)) return 'passagier';
    if (/^T[A-Z]-|CISTERNA|TANQUE/i.test(t)) return 'tanker';
    if (/^F[A-Z]-|PESQUERO/i.test(t)) return 'fischer';
    if (/^[GB][A-Z]-|PORTACONTENEDOR|CARGA|GRANEL/i.test(t)) return 'fracht';
    if (/^X[RT]-|^O[A-Z]-|SERVICIO|GUERRA|REMOLCADOR/i.test(t)) return 'arbeit';
    if (/DEPORTIV|RECREO|VELERO|YATE/i.test(t)) return 'sport';
    return 'sonst';
  }
  // Schreibweisen der Hafenbehörde, die die Zielerkennung sonst nicht oder falsch deutet
  const HAFEN = [[/LAS PALMAS/i, 'LAS PALMAS'], [/PUERTO DEL ROSARIO/i, 'PUERTO DEL ROSARIO'], [/ARRECIFE/i, 'ARRECIFE'], [/FUNCHAL/i, 'FUNCHAL'], [/LA ESTACA/i, 'LA ESTACA'],
    [/DESCONOCID|RDENES|^ALTA MAR/i, '']];
  const hafenName = t => { const h = HAFEN.find(x => x[0].test(t)); return h ? h[1] : t.replace(/\s*\(.*$/, '').replace(/\s+/g, ' ').trim(); };
  let landNamen = null;
  function land(t) {
    if (!landNamen) {
      landNamen = new Map(); const es = new Intl.DisplayNames(['es'], { type: 'region', fallback: 'none' }), de = new Intl.DisplayNames(['de'], { type: 'region' });
      for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b); let n; try { n = es.of(c); } catch {} if (n && !landNamen.has(schlicht(n))) landNamen.set(schlicht(n), de.of(c)); }
    }
    return landNamen.get(schlicht(t)) || '';
  }

  // Nur Schiffe, die nach dem Stand der Liste jetzt wirklich am Liegeplatz sein dürften
  function auswerten(text, stand, jetzt = Date.now()) {
    const je = new Map(), mehr = new Map(tabelle(text[1]).map(r => [r.ESCALA_SEC, r]));
    for (const a of tabelle(text[0])) {
      const e = mehr.get(a.ESCALA), r = { ...a, ...e, ESCALA_SEC: a.ESCALA, SUBPUERTO_DESCRIPCION: a.SUBP, ENTRADA: a.ENTRADA, SALIDA: a.SALIDA };
      // Kreuzfahrtschiffe fehlen in der zweiten Liste
      if (!e && !r.TIPO_BUQUE) r.TIPO_BUQUE = a.TIPO || (komma(a.GT) > 1000 ? 'CRUCERO' : '');
      if (!/Iniciado/i.test(r.ESCALA_SEC)) continue;
      const an = zeit(r.ENTRADA), ab = zeit(r.SALIDA), name = r.BUQUE.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim(), lang = komma(r.ESLORA);
      if (!an || !name || an > stand + STD) continue;
      if (ab && ab < stand - 24 * STD) continue;                                // nie ausgetragen
      if (ab && ab > stand - STD / 2 && jetzt > ab + STD / 2) continue;         // seit dem Stand der Liste planmäßig weg
      if (lang < 15) continue;                                                  // Boote mit Dauerplatz
      const k = schlicht(name), alt = je.get(k);
      if (alt && alt.an >= an) continue;                                        // steht mehrfach: die letzte Ankunft gilt
      const o = ORT[r.SUBPUERTO_ID] || ORT[{ 'S/S': 'G', 'LA ': 'H', LOS: 'C' }[r.SUBPUERTO_DESCRIPCION.slice(0, 3)]] || (/PALMA/.test(r.SUBPUERTO_DESCRIPCION) ? ORT.P : ORT.T);
      const code = (r.MUELLE.match(/^\[(\d+)\]/) || [])[1];
      je.set(k, { schluessel: k, name, an, ab, code, ort: /^8/.test(code) && o === ORT.T ? 'Granadilla, Teneriffa' : o[0], linie: PLATZ[code] || o.slice(1), poller: parseInt(r.NORAYINI) || 0,
        anker: /FONDEO/.test(r.MUELLE), platz: r.MUELLE.replace(/^\[\d+\]\s*/, '').replace(/\s*\([^)]*\)$/, '').trim(), von: hafenName(r.ORIGEN), nach: hafenName(r.DESTINO), dauernd: ab - an > 300 * 24 * STD,
        ruf: r.CALLSIGN, imo: imo(r.LLOYDS), art: artVon(r.TIPO_BUQUE), flagge: land(r.BANDERA), masse: lang ? [Math.round(lang), Math.round(komma(r.MANGA) || 0)] : undefined, tief: komma(r.CALADOENTRADA) });
    }
    // Schiffe am selben Anleger gleichmäßig verteilen
    const anleger = new Map();
    for (const s of je.values()) { const k = s.linie.join(); anleger.has(k) ? anleger.get(k).push(s) : anleger.set(k, [s]); }
    for (const l of anleger.values()) {
      l.sort((a, b) => a.poller - b.poller || a.name.localeCompare(b.name));
      l.forEach((s, i) => { const [a, b, c = a - .0003, d = b + .0002] = s.linie, f = s.linie.length > 2 ? (i + 1) / (l.length + 1) : i / l.length; s.lat = a + (c - a) * f; s.lon = b + (d - b) * f; });
    }
    return [...je.values()];
  }
  async function holen() {
    const teile = await Promise.all(LISTEN.map(async (u, i) => {
      try {
        const r = await fetch(BASIS + u + '?alt=media', { cache: 'no-cache' }); if (!r.ok) throw Error('HTTP ' + r.status);
        return [new TextDecoder('windows-1252').decode(await r.arrayBuffer()), Date.parse(r.headers.get('last-modified'))];
      } catch (e) { if (!i) throw e; return ['']; }        // ohne Zusatzangaben geht es auch
    }));
    if (!teile[0][1]) throw Error('Stand unbekannt');
    return { stand: teile[0][1], text: teile.map(t => t[0]) };
  }
  return { holen, auswerten, schlicht, GEBIET };
})();
