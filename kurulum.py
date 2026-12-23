#!/usr/bin/env python3
"""Bağımlılıkları lib/ klasörüne indirir (yaklaşık 2 MB). Bir kez, İNTERNETLİ ortamda çalıştırın:
    python3 kurulum.py
NCZ okuyucu artık saf JavaScript (ncz.js): Python / Pyodide / PyPI gerekmez.
"""
import json, os, sys, urllib.request

CDN = {
 "lib/leaflet/leaflet.js":  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js",
 "lib/leaflet/leaflet.css": "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css",
 "lib/geoman/leaflet-geoman.min.js": "https://cdn.jsdelivr.net/npm/@geoman-io/leaflet-geoman-free@2.17.0/dist/leaflet-geoman.min.js",
 "lib/geoman/leaflet-geoman.css":    "https://cdn.jsdelivr.net/npm/@geoman-io/leaflet-geoman-free@2.17.0/dist/leaflet-geoman.css",
 "lib/proj4/proj4.js": "https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.9.2/proj4.js",
 "lib/sqljs/sql-wasm.js":   "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.8.0/sql-wasm.js",
 "lib/sqljs/sql-wasm.wasm": "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.8.0/sql-wasm.wasm",
}
LEAFLET_IMGS = ["layers.png", "layers-2x.png", "marker-icon.png", "marker-icon-2x.png", "marker-shadow.png"]

def get(url, dest, optional=False):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        data = urllib.request.urlopen(req, timeout=120).read()
    except Exception as e:
        if optional:
            print("  (atlandı)", url); return
        sys.exit(f"HATA: {url}\n  {e}\nİnternet bağlantınızı kontrol edin.")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    open(dest, "wb").write(data)
    print("  ok", dest)

def main():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    import shutil
    for eski in ("lib/pyodide", "lib/wheels"):      # eski sürümden kalanları temizle
        shutil.rmtree(eski, ignore_errors=True)
    if os.path.exists("lib/wheels.json"): os.remove("lib/wheels.json")
    for d, u in CDN.items():
        get(u, d)
    for im in LEAFLET_IMGS:
        get(f"https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/{im}", f"lib/leaflet/images/{im}", optional=True)

    files = ["./", "index.html", "ncz.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"]
    for root, _, fs in os.walk("lib"):
        for f in fs:
            files.append(os.path.join(root, f).replace(os.sep, "/"))
    json.dump(sorted(files), open("filelist.json", "w"))
    size = sum(os.path.getsize(f) for f in files if os.path.isfile(f)) / 1e6
    print(f"\nTamam. {len(files)} dosya, {size:.1f} MB. filelist.json yazıldı.")

main()
