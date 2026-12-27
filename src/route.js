// Zielhafen aus dem AIS-Freitext deuten und einen Seeweg dorthin schätzen.
// Braucht LAND (GeoJSON), HAEFEN (Textliste) und NETZ (Linien [[lon,lat],…]).
const Route = (() => {
  'use strict';
  const RAD = Math.PI / 180;
  // Entfernung in Seemeilen, Punkte als [lat, lon]
  const sm = (a, b) => {
    const x = Math.sin((b[0] - a[0]) * RAD / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin((b[1] - a[1]) * RAD / 2) ** 2;
    return 6880.13 * Math.asin(Math.min(1, Math.sqrt(x)));
  };
  const laenge = w => w.reduce((s, p, i) => i ? s + sm(w[i - 1], p) : 0, 0);
  const schlicht = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

  /* ---------- Häfen ---------- */
  const haefen = HAEFEN.split('\n').map(z => {
    const [code, name, lat, lon, alias, gross] = z.split('|');
    return { code, name, lat: +lat, lon: +lon, gross: gross === '1', schluessel: [schlicht(name), schlicht(alias)].filter(Boolean) };
  });
  const nachCode = new Map(), nachName = new Map();
  for (const h of haefen) {
    if (h.code && !nachCode.has(h.code)) nachCode.set(h.code, h);
    for (const s of h.schluessel) nachName.has(s) ? nachName.get(s).push(h) : nachName.set(s, [h]);
  }
  // Mehrere Häfen gleichen Namens: nur entscheiden, wenn einer klar am nächsten liegt.
  function eindeutig(liste, ort) {
    const g = liste.filter(h => h.gross); if (g.length) liste = g;
    const n = liste.map(h => [sm(ort, [h.lat, h.lon]), h]).sort((a, b) => a[0] - b[0]);
    return n.length && (n.length === 1 || sm([n[0][1].lat, n[0][1].lon], [n[1][1].lat, n[1][1].lon]) < 8 || n[0][0] * 2 < n[1][0]) ? n[0][1] : null;
  }
  const englisch = new Intl.DisplayNames(['en'], { type: 'region' });
  function deuten(t, ort) {
    t = schlicht(t).replace(/^(PORT OF|PORT|PUERTO DE|PUERTO|PTO DE|PTO|TO) (?=.{4})/, '');
    if (!t) return null;
    // „SANTA CRUZ“ kann auch Santa Cruz de Tenerife sein: längere Namen zählen mit
    const l = t.length > 3 ? [...(nachName.get(t) || [])] : [];
    if (t.length > 5) for (const [n, hs] of nachName) if (n.startsWith(t + ' ')) l.push(...hs);
    if (l.length) return eindeutig(l, ort);
    const c = t.match(/^([A-Z]{2}) ?([A-Z0-9]{3})$/);
    if (c && nachCode.has(c[1] + c[2])) return nachCode.get(c[1] + c[2]);
    if (/^[A-Z]{3}$/.test(t)) {                      // nur der Ortsteil des Codes: höchstens in der Nähe
      const n = haefen.filter(h => h.gross && h.code.slice(2) === t && sm(ort, [h.lat, h.lon]) < 150);
      return n.length === 1 ? n[0] : null;
    }
    const w = t.split(' ');
    for (let i = 1; i < w.length; i++) {            // „DONGES FRANCE“
      const rest = w.slice(0, i).join(' '), land = w.slice(i).join(' ');
      const l = (nachName.get(rest) || []).filter(h => h.code && (h.code.slice(0, 2) === land || schlicht(englisch.of(h.code.slice(0, 2))) === land));
      if (l.length) return eindeutig(l, ort);
    }
    return null;
  }
  function ziel(text, ort) {
    text = String(text || '').replace(/@.*$/, '');
    const teile = text.split(/>|<|=|\/|\.|,|;|\s-|-\s?|\bTO\b/i).filter(x => x.trim());
    // „A>B“ nennt Start und Ziel, darum zählt der letzte Teil
    return (!/[><=]/.test(text) && deuten(text, ort)) || (teile.length ? deuten(teile.at(-1), ort) : null);
  }
  function hafenBei(ort, max = 8) {
    let best = null, d = Infinity;
    for (const h of haefen) {
      if (Math.abs(h.lat - ort[0]) > .4) continue;
      const e = sm(ort, [h.lat, h.lon]) * (h.gross ? 1 : 1.8);
      if (e < d && e <= max) { d = e; best = h; }
    }
    return best;
  }

  /* ---------- Land ---------- */
  const ringe = [];
  for (const f of LAND.features || [LAND]) {
    const g = f.geometry; for (const p of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) for (const r of p) {
      let a = 180, b = 90, c = -180, d = -90;
      for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
      ringe.push({ r, a, b, c, d });
    }
  }
  function imLand(p) {
    let drin = false;
    for (const k of ringe) {
      if (k.a > p[1] || k.c < p[1] || k.b > p[0] || k.d < p[0]) continue;
      for (let i = 1; i < k.r.length; i++) { const [x1, y1] = k.r[i - 1], [x2, y2] = k.r[i]; if (y1 > p[0] !== y2 > p[0] && p[1] < x1 + (p[0] - y1) / (y2 - y1) * (x2 - x1)) drin = !drin; }
    }
    return drin;
  }
  function kreuztLand(p, q) {
    if (imLand([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])) return true;
    const x1 = p[1], y1 = p[0], x2 = q[1], y2 = q[0], a = Math.min(x1, x2), c = Math.max(x1, x2), b = Math.min(y1, y2), d = Math.max(y1, y2);
    for (const k of ringe) {
      if (k.c < a || k.a > c || k.d < b || k.b > d) continue;
      for (let i = 1; i < k.r.length; i++) {
        const [x3, y3] = k.r[i - 1], [x4, y4] = k.r[i];
        if (Math.max(x3, x4) < a || Math.min(x3, x4) > c || Math.max(y3, y4) < b || Math.min(y3, y4) > d) continue;
        const s = (u, v, m, n, o, w) => (m - u) * (w - v) - (n - v) * (o - u);
        if (s(x1, y1, x2, y2, x3, y3) * s(x1, y1, x2, y2, x4, y4) < 0 && s(x3, y3, x4, y4, x1, y1) * s(x3, y3, x4, y4, x2, y2) < 0) return true;
      }
    }
    return false;
  }

  /* ---------- Kürzester Weg (Dijkstra/A* mit Halde) ---------- */
  function suche(n, start, ende, nachbarn, schaetzung) {
    const g = new Float64Array(n).fill(Infinity), von = new Int32Array(n).fill(-1), fertig = new Uint8Array(n), h = [];
    const rein = (k, v) => { let i = h.push([k, v]) - 1; while (i) { const p = i - 1 >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
    const raus = () => {
      const o = h[0], l = h.pop(); if (h.length) { h[0] = l; for (let i = 0; ;) { let m = i, a = 2 * i + 1; for (const c of [a, a + 1]) if (c < h.length && h[c][0] < h[m][0]) m = c; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } }
      return o[1];
    };
    g[start] = 0; rein(0, start);
    while (h.length) {
      const u = raus(); if (fertig[u]) continue; if (u === ende) break; fertig[u] = 1;
      nachbarn(u, (v, k) => { const d = g[u] + k; if (d < g[v]) { g[v] = d; von[v] = u; rein(d + schaetzung(v), v); } });
    }
    if (g[ende] === Infinity) return null;
    const w = []; for (let u = ende; u >= 0; u = von[u]) w.push(u); return w.reverse();
  }

  // Kurze Strecken: Raster, auf dem Land sehr teuer ist (Flusshäfen bleiben erreichbar)
  function nah(A, B) {
    const cos = Math.cos((A[0] + B[0]) / 2 * RAD), hoch = Math.abs(A[0] - B[0]), breit = Math.abs(A[1] - B[1]) * cos;
    const rand = Math.min(4, Math.max(.4, Math.max(hoch, breit) * .5));
    const s = Math.min(A[0], B[0]) - rand, w = Math.min(A[1], B[1]) - rand / cos, dy = Math.max(hoch, breit, .1) + 2 * rand;
    const z = dy / 180, zx = z / cos, ny = Math.ceil((hoch + 2 * rand) / z) + 1, nx = Math.ceil((breit + 2 * rand) / z) + 1;
    const land = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      const y = s + j * z + 1e-7, x = [];
      for (const k of ringe) {
        if (k.b > y || k.d < y || k.a > w + nx * zx) continue;
        for (let i = 1; i < k.r.length; i++) { const [x1, y1] = k.r[i - 1], [x2, y2] = k.r[i]; if (y1 > y !== y2 > y) x.push(x1 + (y - y1) / (y2 - y1) * (x2 - x1)); }
      }
      x.sort((a, b) => a - b);
      for (let i = 0; i + 1 < x.length; i += 2) for (let c = Math.max(0, Math.ceil((x[i] - w) / zx)); c < nx && w + c * zx <= x[i + 1]; c++) land[j * nx + c] = 1;
    }
    const ufer = new Uint8Array(nx * ny);
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const u = j * nx + i; if (land[u - 1] | land[u + 1] | land[u - nx] | land[u + nx]) ufer[u] = 1; }
    const zelle = p => Math.round((p[0] - s) / z) * nx + Math.round((p[1] - w) / zx), ort = u => [s + Math.floor(u / nx) * z, w + (u % nx) * zx];
    const a = zelle(A), e = zelle(B), ex = e % nx, ey = Math.floor(e / nx);
    const weg = suche(nx * ny, a, e, (u, f) => {
      const x = u % nx, y = Math.floor(u / nx);
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
        if (!i && !j || x + i < 0 || x + i >= nx || y + j < 0 || y + j >= ny) continue;
        const v = u + j * nx + i; f(v, (i && j ? Math.SQRT2 : 1) * (land[v] ? 30 : ufer[v] ? 2 : 1));
      }
    }, u => Math.hypot(u % nx - ex, Math.floor(u / nx) - ey));
    if (!weg) return [A, B];
    // Treppen glätten: Abkürzen, solange die Linie im Wasser bleibt
    const frei = (p, q) => { const n = Math.ceil(Math.max(Math.abs(p[0] - q[0]) / z, Math.abs(p[1] - q[1]) / zx) * 2); for (let i = 1; i < n; i++) if (land[zelle([p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n])]) return false; return true; };
    const p = weg.map(ort); p[0] = A; p[p.length - 1] = B;
    const r = [A]; for (let i = 0; i < p.length - 1;) { let j = p.length - 1; while (j > i + 1 && !frei(p[i], p[j])) j--; r.push(p[j]); i = j; }
    return r;
  }

  // Lange Strecken: weltweites Seewegenetz
  const knoten = [], kanten = [], nr = new Map();
  const knotenNr = ([lon, lat]) => {
    if (lon >= 180) lon -= 360;
    const k = lon.toFixed(2) + ',' + lat.toFixed(2); let i = nr.get(k);
    if (i === undefined) { nr.set(k, i = knoten.push([lat, lon]) - 1); kanten.push([]); } return i;
  };
  for (const l of NETZ) for (let i = 1; i < l.length; i++) { const a = knotenNr(l[i - 1]), b = knotenNr(l[i]), d = sm(knoten[a], knoten[b]); kanten[a].push([b, d]); kanten[b].push([a, d]); }
  function fern(A, B) {
    const N = knoten.length, anschluss = (P, k) => knoten.map((q, i) => [sm(P, q), i]).sort((a, b) => a[0] - b[0]).slice(0, k)
      .map(([d, i]) => [i, kreuztLand(P, knoten[i]) ? d * 3 + 60 : d]);
    const vonA = anschluss(A, 25), zuB = new Map(anschluss(B, 12));
    const w = suche(N + 2, N, N + 1, (u, f) => {
      if (u === N) return vonA.forEach(([v, d]) => f(v, d));
      for (const [v, d] of kanten[u]) f(v, d);
      if (zuB.has(u)) f(N + 1, zuB.get(u));
    }, () => 0);
    if (!w || w.length < 3) return null;
    const m = w.slice(1, -1).map(i => knoten[i]);
    const stueck = (p, q) => kreuztLand(p, q) && sm(p, q) < 500 ? nah(p, q) : [p, q];
    return [...stueck(A, m[0]).slice(0, -1), ...m, ...stueck(m.at(-1), B).slice(1)];
  }
  // Großkreis zwischen zwei Punkten, etwa alle 120 sm ein Zwischenpunkt
  function grosskreis(p, q) {
    const d = sm(p, q) / 3440.065, n = Math.ceil(sm(p, q) / 120), v = ([a, o]) => [Math.cos(a * RAD) * Math.cos(o * RAD), Math.cos(a * RAD) * Math.sin(o * RAD), Math.sin(a * RAD)];
    if (n < 2) return [p, q];
    const a = v(p), b = v(q), w = [p];
    for (let i = 1; i < n; i++) {
      const f = Math.sin((1 - i / n) * d) / Math.sin(d), g = Math.sin(i / n * d) / Math.sin(d), [x, y, z] = a.map((c, k) => f * c + g * b[k]);
      w.push([Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD]);
    }
    return [...w, q];
  }
  // Knicke des Netzes glätten, solange der direkte Bogen frei von Land bleibt und nicht ins Polareis ausweicht
  function glaetten(w) {
    const frei = (p, q) => {
      const g = grosskreis(p, q), max = Math.max(62, Math.abs(p[0]), Math.abs(q[0]));
      return g.every((x, i) => Math.abs(x[0]) <= max && (!i || Math.abs(x[1] - g[i - 1][1]) > 180 || !kreuztLand(g[i - 1], x)));
    };
    const r = [w[0]];
    for (let i = 0; i < w.length - 1;) {
      let j = i + 1; while (j + 1 < w.length && frei(w[i], w[j + 1])) j++;
      r.push(...grosskreis(w[i], w[j]).slice(1)); i = j;
    }
    return r;
  }
  function weg(A, B) {
    const d = sm(A, B); let w;
    if (d < 1200 && Math.abs(A[1] - B[1]) < 180 && !kreuztLand(A, B)) w = [A, B];
    else { w = d < 400 ? nah(A, B) : fern(A, B); if (w && d >= 400) w = glaetten(w); }
    if (!w) return null;
    // Datumsgrenze: Längengrade fortlaufend halten
    const r = [w[0]]; for (let i = 1; i < w.length; i++) { let x = w[i][1]; const v = r[i - 1][1]; while (x - v > 180) x -= 360; while (x - v < -180) x += 360; r.push([w[i][0], x]); }
    return { punkte: r, sm: laenge(r) };
  }
  return { sm, ziel, hafenBei, weg, kreuztLand };
})();
