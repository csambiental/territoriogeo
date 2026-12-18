"""Autos de infração ambiental do IAT (camada pública sia_infracao_ambiental_publico) -> analise/data/infracoes/ (blocos de 0,25°).
A camada não traz nome nem CPF/CNPJ do autuado; a descrição é publicada como está no IAT.
Pontos cujas coordenadas se repetem em muitos autos (sede do município ou do escritório regional) são marcados como localização genérica
e ficam fora do cruzamento com o imóvel."""
import json, urllib.request, urllib.parse, time, re, datetime, os, shutil
from collections import Counter
UA = {'User-Agent': 'Mozilla/5.0 CS-Consultoria'}
B = 'https://geoserver.pr.gov.br/geoserver/sema_iap/ows'
L = 'sema_iap:sia_infracao_ambiental_publico_pto_p4674'
def get(**q):
    u = B + '?' + urllib.parse.urlencode(q)
    for t in range(5):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=300).read())
        except Exception as e: print('ERRO', e, flush=True); time.sleep(15 * (t + 1))
    raise RuntimeError('camada do IAT indisponível')
feats, ini, N = [], 0, 5000
while True:
    j = get(service='WFS', version='2.0.0', request='GetFeature', typeNames=L, outputFormat='application/json', srsName='EPSG:4326', sortBy='gid', startIndex=ini, count=N)
    fs = j.get('features', []); feats += fs; ini += len(fs); print('lidos', ini, flush=True)
    if len(fs) < N: break
SIT = {'Divida Ativa': 'Dívida ativa (multa não paga)', 'T': 'Em tramitação', 'C': 'Cancelado', 'Lavrado': 'Lavrado (em andamento)', 'Subsistente': 'Subsistente (mantido)', 'Insubsistente': 'Insubsistente (anulado)', 'Liquidado': 'Liquidado (pago)'}
def txt(v): return re.sub(r'\s+', ' ', str(v or '')).strip()
def r5(c): return [round(c[0], 5), round(c[1], 5)]
pts = [(f, tuple(r5(f['geometry']['coordinates'][:2]))) for f in feats if f.get('geometry') and f['geometry'].get('coordinates')]
rep = Counter(c for _, c in pts)
saida = []
for f, c in pts:
    x, y = c
    if not (-54.7 < x < -48 and -26.8 < y < -22.4): continue
    p = f['properties']
    try: multa = round(float(p.get('valor_multa') or 0), 2)
    except Exception: multa = None
    q = {'fonte': 'IAT – Auto de Infração Ambiental', 'auto': txt(p.get('num_aia')), 'protocolo': txt(p.get('protocolo')), 'data': txt(p.get('data')), 'ano': txt(p.get('ano')),
         'municipio': txt(p.get('municipio')), 'motivo': txt(p.get('motivo')), 'enquadramento': txt(p.get('grupo_enquadramento')).capitalize(),
         'descricao': re.sub(r'\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2}', '[documento omitido]', txt(p.get('descricao')))[:300], 'multa': multa, 'area': txt(p.get('areaaia')), 'volume': txt(p.get('volumeaia')), 'termo': txt(p.get('termo')),
         'situacao': SIT.get(txt(p.get('situacao')), txt(p.get('situacao')))}
    if rep[c] >= 5: q['loc_generica'] = True   # muitos autos no mesmo ponto: coordenada de referência, não do local da infração
    saida.append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': list(c)}, 'properties': {k: v for k, v in q.items() if v not in ('', None)}})
for i, f in enumerate(saida): f['properties']['id'] = i + 1
D = 'analise/data/infracoes'; shutil.rmtree(D, ignore_errors=True); os.makedirs(D)
blocos = {}
for f in saida:
    if f['properties'].get('loc_generica'): continue
    x, y = f['geometry']['coordinates']; blocos.setdefault(f'{int((x + 60) * 4)}_{int((y + 30) * 4)}', []).append(f)
hoje = datetime.date.today().strftime('%d/%m/%Y')
for k, fs in blocos.items(): json.dump({'type': 'FeatureCollection', 'features': fs}, open(f'{D}/{k}.geojson', 'w'), ensure_ascii=False, separators=(',', ':'))
anos = Counter(f['properties'].get('ano', '?') for f in saida)
json.dump({'atualizado_em': hoje, 'blocos': sorted(blocos), 'grade': 'i=floor((lon+60)*4), j=floor((lat+30)*4)', 'total': len(saida),
           'genericos': sum(1 for f in saida if f['properties'].get('loc_generica')), 'anos': dict(sorted(anos.items()))}, open(f'{D}/indice.json', 'w'), ensure_ascii=False)
print(len(saida), 'autos;', sum(1 for f in saida if f['properties'].get('loc_generica')), 'com localização genérica;', Counter(f['properties'].get('situacao') for f in saida))
