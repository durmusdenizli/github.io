/* NCZ okuyucu (Netcad 8.x) — saf JavaScript, bağımlılık yok, tamamen çevrimdışı.
 * netcad-ncz (Python) okuyucusunun portu + eksik geometri tipleri:
 *   tip 1 nokta · tip 2 ÇİZGİ PARÇASI · tip 3 DAİRE · tip 5 yazı · tip 7 çoklu çizgi/alan
 * Koordinatlar (Y doğu, X kuzey) sırasında döner.
 *
 * Blok düzeni: [kind u8][len u32 LE][payload], blok toplamı = len + 5.
 * Kayıt içi (kind 21; kind 22 için +28 kayma): tip +6, katman kodu +7, başlık noktası +8 (X kuzey) / +16 (Y doğu)
 *  tip 2: başlangıç = başlık noktası (+8), bitiş = (+86 X, +94 Y); +50/+66 yalnızca kenar kutusudur (çizgi ucu DEĞİL)
 *  tip 3: merkez = başlık noktası, yarıçap f64 @ +86 (kenar kutusu +50/+66 ile aynı)
 *  tip 7: köşeler +113'ten, 24 bayt (X,Y,Z)
 */
(function (g) {
  'use strict';
  const KNOWN = new Set([1, 2, 3, 4, 5, 6, 8, 10, 11, 12, 13, 14, 15, 16, 21, 22, 23, 25, 26, 27, 28, 29, 30, 31, 33]);
  const TR = {0xD0: 'Ğ', 0xDD: 'İ', 0xDE: 'Ş', 0xF0: 'ğ', 0xFD: 'ı', 0xFE: 'ş'};
  let dec = null;
  try { dec = new TextDecoder('windows-1254'); } catch (_) {}

  function text(u8, s, e) {
    const sl = u8.subarray(s, e);
    if (dec) return dec.decode(sl);
    let o = '';
    for (const c of sl) o += TR[c] || String.fromCharCode(c);
    return o;
  }

  function blocks(dv, u8) {
    const len = u8.length, out = [];
    const u32 = o => dv.getUint32(o, true);
    const okNext = q => q === len || (q + 5 <= len && KNOWN.has(u8[q]) && q + u32(q + 1) + 5 <= len);
    let p = 0, broken = 0;
    while (p + 5 <= len) {
      let n = u32(p + 1) + 5;
      if ((u8[p] === 21 || u8[p] === 22) && p + 7 <= len && u8[p + 6] === 15 && !okNext(p + n) && okNext(p + n + 81)) n += 81;
      if (n < 5 || p + n > len) { broken++; break; }
      out.push([p, u8[p], n]);
      p += n;
    }
    return {list: out, broken};
  }

  function str(u8, o) {                       // uzunluk-önekli dize
    if (o >= u8.length) return null;
    const L = u8[o];
    if (o + 1 + L > u8.length) return null;
    return text(u8, o + 1, o + 1 + L);
  }

  function layerNames(dv, u8, bl) {
    for (const [o, k] of bl) {
      if (k !== 6) continue;
      const cnt = dv.getUint16(o + 16, true), names = [];
      for (let i = 0; i < cnt; i++) {
        const r = o + 18 + i * 29;
        if (r + 29 > u8.length) break;
        names.push(text(u8, r + 5, r + 5 + u8[r + 4]));
      }
      return names;
    }
    return [];
  }

  const sane = v => Number.isFinite(v) && Math.abs(v) > 1 && Math.abs(v) < 1e8;

  function read(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const {list: bl, broken} = blocks(dv, u8);
    const names = layerNames(dv, u8, bl);
    const feats = [], kinds = {};
    let ext = null;
    const f64 = o => (o + 8 <= u8.length ? dv.getFloat64(o, true) : NaN);
    const f32 = o => (o + 4 <= u8.length ? dv.getFloat32(o, true) : NaN);

    for (const [o, k, n] of bl) {
      kinds[k] = (kinds[k] || 0) + 1;
      if (k === 33) { ext = str(u8, o + 11); continue; }
      if ((k !== 21 && k !== 22) || n < 30) { if (k !== 21 && k !== 22) ext = null; continue; }
      const sh = k === 21 ? 0 : 28;
      const t = u8[o + 6], lc = u8[o + 7];
      const f = {off: o, kind: k, type: t, lcode: lc, layer: lc < names.length ? names[lc] : '#' + lc};
      const hx = f64(o + 8), hy = f64(o + 16);          // başlık noktası (X kuzey, Y doğu)
      const head = sane(hx) && sane(hy) ? [hy, hx] : null;
      try {
        if (t === 7) {
          const cnt = Math.floor((n - 113 - sh) / 24), pts = [];
          for (let i = 0; i < cnt; i++) {
            const q = o + 113 + sh + 24 * i;
            pts.push([f64(q + 8), f64(q)]);
          }
          f.pts = pts;
          f.label = str(u8, o + 86 + sh);
        } else if (t === 2) {                            // çizgi parçası: başlangıç = başlık noktası, bitiş = +86/+94
          const ex = f64(o + 86 + sh), ey = f64(o + 94 + sh);
          if (head && sane(ex) && sane(ey)) f.pts = [head, [ey, ex]];
          else if (head) f.pts = [head];                 // çözülemezse eski davranış (nokta)
          else throw 0;
        } else if (t === 3) {                            // daire
          const c = head;
          let r = f64(o + 86 + sh);
          if (!(r > 0 && r < 1e6)) {                     // yedek: kenar kutusundan
            const ax = f64(o + 50 + sh), bx = f64(o + 66 + sh);
            r = Math.abs(bx - ax) / 2;
          }
          if (!c || !(r > 0 && r < 1e6)) throw 0;
          f.pts = [c]; f.radius = r;
        } else if (t === 1) {
          if (!head) throw 0;
          f.pts = [head];
          f.label = str(u8, o + 86 + sh);
        } else if (t === 5) {
          if (!head) throw 0;
          f.pts = [head];
          f.h = f32(o + 86 + sh); f.rot = f32(o + 90 + sh);
          f.text = str(u8, o + 97 + sh);
        } else {
          if (!head) throw 0;
          f.pts = [head];
        }
      } catch (_) { f.err = true; }
      if (ext) {
        if ((t === 1 || t === 7) && f.label && ext.startsWith(f.label)) f.label = ext;   // kayıt içi ad 10 karakterde kesilir
        else if (t === 5 && f.text !== null && f.text !== undefined) f.text = f.text + ext; // yazı devamı
        ext = null;
      }
      feats.push(f);
    }
    return {bytes: u8.length, blocks: bl.length, broken, kinds, layers: names, feats};
  }

  function circle(c, r, n) {
    const ring = [];
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n;
      ring.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
    }
    ring.push(ring[0].slice());
    return ring;
  }

  function toGeoJSON(r) {
    const feats = [];
    for (const f of r.feats) {
      const pts = f.pts;
      if (!pts || !pts.length || f.err) continue;
      const props = {katman: f.layer, tip: f.type};
      if (f.label) props.ad = f.label;
      if (f.text !== null && f.text !== undefined) {
        props.yazi = f.text; props.yukseklik = f.h; props.donukluk = f.rot;
      }
      let geom;
      if (f.type === 7 && pts.length >= 2) {
        const a = pts[0], b = pts[pts.length - 1];
        geom = pts.length >= 4 && a[0] === b[0] && a[1] === b[1]
          ? {type: 'Polygon', coordinates: [pts.map(q => q.slice())]}
          : {type: 'LineString', coordinates: pts.map(q => q.slice())};
      } else if (f.type === 2 && pts.length === 2) {
        geom = {type: 'LineString', coordinates: pts.map(q => q.slice())};
      } else if (f.type === 3 && f.radius) {
        geom = {type: 'Polygon', coordinates: [circle(pts[0], f.radius, 72)]};
        props.yaricap = +f.radius.toFixed(3);
      } else {
        geom = {type: 'Point', coordinates: pts[0].slice()};
      }
      feats.push({type: 'Feature', geometry: geom, properties: props});
    }
    return {type: 'FeatureCollection', features: feats};
  }

  g.NCZ = {read, toGeoJSON};
  if (typeof module !== 'undefined') module.exports = g.NCZ;
})(typeof window !== 'undefined' ? window : globalThis);
