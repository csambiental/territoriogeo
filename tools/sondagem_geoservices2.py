import re, json, urllib.request
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'}
B = 'https://consulta.car.gov.br'
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90).read().decode('utf-8', 'ignore')
    except Exception as e: return f'ERRO {e}'
for a in ['/config/env.json', '/api/geoServices/getRegions', '/api/environmental-theme/findAll', '/api/geoServices/getGeoServerLayerNames', '/api/accessManager/privateAccess']:
    print('==', a, get(B + a)[:1200])
h = get(B + '/geoservices')
js = re.findall(r'src="([^"]+\.js)"', h); print('JS', js)
for s in js:
    t = get(B + '/' + s.lstrip('/'))
    for m in sorted(set(re.findall(r'.{0,140}(?:gpkg|GPKG|downloadCsv|download[A-Z]\w+|geoServices/\w+|/api/[\w/-]+).{0,140}', t)))[:60]: print('  ', m.replace('\n', ' '))
