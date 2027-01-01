# Sonda: camadas entorno_face_cd22_pr_* (título, campos e amostra em Londrina)
import sys, os, re, json, urllib.request, urllib.parse
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0'}
G = 'https://geoservicos.ibge.gov.br/geoserver/ows'
def get(p, t=300):
    try: return urllib.request.urlopen(urllib.request.Request(G + '?' + urllib.parse.urlencode(p), headers=UA), timeout=t).read().decode('utf-8', 'ignore')
    except Exception as e: return 'ERRO ' + str(e)
cap = get({'service': 'WFS', 'version': '2.0.0', 'request': 'GetCapabilities'})
r = {'camadas': {}}
for m in re.finditer(r'<FeatureType[^>]*>(.*?)</FeatureType>', cap, re.S):
    b = m.group(1); n = re.search(r'<Name>([^<]+)</Name>', b)
    if n and re.search(r'entorno_face_cd22_pr_', n.group(1)):
        t = re.search(r'<Title>([^<]*)</Title>', b); a = re.search(r'<Abstract>([^<]*)</Abstract>', b)
        r['camadas'][n.group(1)] = {'titulo': t.group(1) if t else '', 'resumo': (a.group(1) if a else '')[:300]}
bb = '-51.20,-23.36,-51.17,-23.33,EPSG:4326'   # centro de Londrina
for n in list(r['camadas'])[:20]:
    d = get({'service': 'WFS', 'version': '2.0.0', 'request': 'DescribeFeatureType', 'typeNames': n})
    r['camadas'][n]['campos'] = re.findall(r'name="([^"]+)"[^>]*type="([^"]+)"', d)[:40]
    s = get({'service': 'WFS', 'version': '2.0.0', 'request': 'GetFeature', 'typeNames': n, 'count': 3, 'outputFormat': 'application/json', 'bbox': bb})
    try:
        j = json.loads(s); r['camadas'][n]['n_amostra'] = len(j['features']); r['camadas'][n]['amostra'] = [f['properties'] for f in j['features'][:2]]; r['camadas'][n]['geom'] = j['features'][0]['geometry']['type'] if j['features'] else None
    except Exception: r['camadas'][n]['amostra_erro'] = s[:200]
json.dump(r, open(f'{OUT}/sonda_lma.json', 'w'), ensure_ascii=False, indent=1); print('ok', len(r['camadas']))
