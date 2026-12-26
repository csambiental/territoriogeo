# Mapa da Área de Aplicação da Lei da Mata Atlântica (IBGE 2026): baixa, lê e recorta PR, MS e SP em blocos de 0,25° para o Raio-X
import sys, os, re, json, io, zipfile, subprocess, urllib.request
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'pyogrio', 'shapely>=2', 'pyproj'], check=True)
import pyogrio, shapely
from shapely.geometry import box, mapping
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0'}
B = 'https://geoftp.ibge.gov.br/informacoes_ambientais/estudos_ambientais/biomas/area_aplicacao_lei_mata_atlantica/'
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=600).read()
def ls(u): return [n for n in re.findall(r'href="([^"?#][^"]*)"', get(u).decode('utf-8', 'ignore')) if not n.startswith(('http', '/'))]
rel = {'pasta': {}}
fila = [B]
arqs = []
while fila:
    u = fila.pop()
    it = ls(u); rel['pasta'][u.replace(B, '') or '/'] = it
    for n in it: (fila if n.endswith('/') else arqs).append(u + n)
zips = [a for a in arqs if a.lower().endswith('.zip')]
rel['zips'] = zips
os.makedirs('/tmp/lma', exist_ok=True)
camadas = []
for z in zips:
    try:
        zf = zipfile.ZipFile(io.BytesIO(get(z))); zf.extractall('/tmp/lma')
    except Exception as e: rel.setdefault('erros', []).append(f'{z}: {e}')
for raiz, _, fs in os.walk('/tmp/lma'):
    for f in fs:
        if f.lower().endswith(('.shp', '.gpkg', '.geojson')): camadas.append(os.path.join(raiz, f))
rel['camadas'] = camadas
UFS = {'PR': (-54.7, -26.8, -48.0, -22.4), 'MS': (-58.2, -24.1, -50.9, -17.1), 'SP': (-53.2, -25.4, -44.1, -19.7)}
blocos = {}
for c in camadas:
    try:
        info = pyogrio.read_info(c); rel.setdefault('info', {})[c] = {'campos': list(info['fields']), 'crs': str(info['crs']), 'n': int(info['features']), 'tipo': info['geometry_type']}
        if 'Polygon' not in str(info['geometry_type']): continue
        df = pyogrio.read_dataframe(c)
        if df.crs and df.crs.to_epsg() != 4326: df = df.to_crs(4326)
        rel['info'][c]['amostra'] = {k: sorted({str(v) for v in df[k].head(400)})[:12] for k in df.columns if k != 'geometry'}
        for uf, bb in UFS.items():
            sub = df[df.intersects(box(*bb))]
            for _, row in sub.iterrows():
                g = row.geometry
                if g is None or g.is_empty: continue
                g = shapely.make_valid(g).intersection(box(*bb)).simplify(0.0004, preserve_topology=True)
                if g.is_empty: continue
                props = {k: (None if str(row[k]) in ('nan', 'None') else str(row[k])) for k in df.columns if k != 'geometry'}
                props['_camada'] = os.path.basename(c)
                x0, y0, x1, y1 = g.bounds
                for i in range(int((x0 + 60) * 4), int((x1 + 60) * 4) + 1):
                    for j in range(int((y0 + 30) * 4), int((y1 + 30) * 4) + 1):
                        cel = box(i / 4 - 60, j / 4 - 30, (i + 1) / 4 - 60, (j + 1) / 4 - 30)
                        if not g.intersects(cel): continue
                        gi = g.intersection(cel)
                        if gi.is_empty or gi.area < 1e-9: continue
                        blocos.setdefault(f'{i}_{j}', []).append({'type': 'Feature', 'properties': props, 'geometry': mapping(shapely.set_precision(gi, 1e-5))})
    except Exception as e: rel.setdefault('erros', []).append(f'{c}: {e}')
os.makedirs(f'{OUT}/lma', exist_ok=True)
for k, fs in blocos.items(): json.dump({'type': 'FeatureCollection', 'features': fs}, open(f'{OUT}/lma/{k}.geojson', 'w'), ensure_ascii=False, separators=(',', ':'))
rel['blocos'] = len(blocos)
json.dump(rel, open(f'{OUT}/lma_relatorio.json', 'w'), ensure_ascii=False, indent=1, default=str); print('ok', len(blocos))
