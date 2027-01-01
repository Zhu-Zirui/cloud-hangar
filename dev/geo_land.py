# -*- coding: utf-8 -*-
"""
geo_land.py — 生成 data/geo/land-110m.json:世界陆地轮廓(机场分布地图用,P17)
数据源:Natural Earth 110m land(公有领域,https://www.naturalearthdata.com/,只含海岸线、不含国界)。
用法:
  python dev/geo_land.py fetch     下载 GeoJSON → ../_cache/geo/ne_110m_land.geojson
  python dev/geo_land.py build     由下载的 GeoJSON 生成 data/geo/land-110m.json(坐标取 0.1° 整数格,去掉碎小岛屿)
产物格式:{"note":…, "source":…, "polys":[[x0,y0,x1,y1,…],[…]…]}
  polys 每项是一个多边形,值为经度 / 纬度交替的整数(单位 0.1°);一个多边形若带内环(里海等湖泊),用 holes 另给。
"""
import json
import os
import sys
import urllib.request

URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson'
REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
RAW = os.path.join(os.path.dirname(REPO), '_cache', 'geo', 'ne_110m_land.geojson')
OUT = os.path.join(REPO, 'data', 'geo', 'land-110m.json')


def cmd_fetch():
    os.makedirs(os.path.dirname(RAW), exist_ok=True)
    req = urllib.request.Request(URL, headers={'User-Agent': 'AeroAtlas-atlas-fetch/1.0 (non-commercial hobby project; github Zhu-Zirui/cloud-hangar)'})
    with urllib.request.urlopen(req, timeout=120) as r:
        blob = r.read()
    open(RAW, 'wb').write(blob)
    print('已下载 %d KB → %s' % (len(blob) // 1024, RAW))


def ring_pts(ring):
    """一圈坐标 → 0.1° 整数格的扁平数组(去掉重复点)"""
    out = []
    for lon, lat in ring:
        x, y = round(lon * 10), round(lat * 10)
        if not out or out[-2:] != [x, y]:
            out += [x, y]
    while len(out) >= 8 and out[:2] == out[-2:]:
        out = out[:-2]
    return out if len(out) >= 8 else []


def cmd_build():
    data = json.load(open(RAW, encoding='utf-8'))
    polys, holes = [], []
    for f in data['features']:
        g = f['geometry']
        shapes = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        for poly in shapes:
            rings = [ring_pts(r) for r in poly]
            outer = rings[0]
            if not outer:
                continue
            xs, ys = outer[0::2], outer[1::2]
            if (max(xs) - min(xs)) + (max(ys) - min(ys)) < 6:   # 跨度不到 0.6° 的碎小岛屿不画
                continue
            polys.append(outer)
            holes.append([r for r in rings[1:] if r])
    out = {
        'note': '世界陆地轮廓,Natural Earth 110m land(公有领域),坐标为经纬度 ×10 的整数;只画海岸线、不画国界。由 dev/geo_land.py 生成。',
        'source': URL, 'polys': polys, 'holes': holes,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    text = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    open(OUT, 'w', encoding='utf-8', newline='').write(text)
    print('多边形 %d 个(含内环 %d 个),%d KB → %s' % (len(polys), sum(len(h) for h in holes), len(text.encode('utf-8')) // 1024, OUT))


def main():
    {'fetch': cmd_fetch, 'build': cmd_build}[sys.argv[1]]()


if __name__ == '__main__':
    main()
