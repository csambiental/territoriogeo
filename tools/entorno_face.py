# Entorno dos domicílios por face de quadra (IBGE, Censo 2022) – Londrina: arborização, bueiro, ponto de ônibus, calçada, pavimentação
import sys, os, json, urllib.request, urllib.parse
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0'}
G = 'https://geoservicos.ibge.gov.br/geoserver/ows'
MUN = '4113700'
CAMADAS = {'4001': 'arv', '2003': 'bueiro', '2005': 'onibus', '3001': 'calcada', '2002': 'pav', '2004': 'luz'}
def wfs(n, ini):
    p = {'service': 'WFS', 'version': '2.0.0', 'request': 'GetFeature', 'typeNames': f'CGEO:entorno_face_cd22_pr_{n}', 'outputFormat': 'application/json',
         'srsName': 'EPSG:4326', 'CQL_FILTER': f"cod_mun='{MUN}'", 'count': 10000, 'startIndex': ini, 'sortBy': 'id'}
    for t in range(4):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(G + '?' + urllib.parse.urlencode(p), headers=UA), timeout=600).read())
        except Exception as e: print('erro', n, ini, e, flush=True)
    return {'features': []}
faces = {}
for n, k in CAMADAS.items():
    ini = 0
    while True:
        j = wfs(n, ini); fs = j.get('features', [])
        for f in fs:
            p = f['properties']; i = p['id_face']
            d = faces.setdefault(i, {'g': f['geometry'], 'log': ' '.join(x for x in [p.get('nm_tipo_lo'), p.get('nm_titulo_'), p.get('nm_nome_lo')] if x), 'setor': p.get('cod_setor'), 'bairro': p.get('dsc_locali'), 'pes': int(p.get('total_pess') or 0)})
            d[k] = p.get('v' + n)
        ini += len(fs); print(n, ini, flush=True)
        if len(fs) < 10000: break
from collections import Counter
cont = {k: dict(Counter(d.get(k) for d in faces.values())) for k in CAMADAS.values()}
def r5(c): return [round(c[0], 5), round(c[1], 5)] if isinstance(c[0], (int, float)) else [r5(x) for x in c]
fc = {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'geometry': {'type': d['g']['type'], 'coordinates': r5(d['g']['coordinates'])}, 'properties': {k: v for k, v in d.items() if k != 'g'}} for d in faces.values()]}
json.dump(fc, open(f'{OUT}/entorno_londrina.geojson', 'w'), ensure_ascii=False, separators=(',', ':'))
# SIDRA 9586 para conferir a ordem das categorias de arborização em Londrina
try: sid = urllib.request.urlopen(urllib.request.Request(f'https://apisidra.ibge.gov.br/values/t/9586/n6/{MUN}/v/all/p/all/c2/all?formato=json', headers=UA), timeout=120).read().decode()[:20000]
except Exception as e: sid = str(e)
json.dump({'faces': len(faces), 'contagens': cont, 'sidra9586': sid}, open(f'{OUT}/entorno_resumo.json', 'w'), ensure_ascii=False, indent=1); print('ok', len(faces))
