# Sonda: camadas de faces de quadra / entorno nos geoserviços do IBGE (WFS/WMS) e endpoints da PGI
import sys, os, re, json, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0'}
def get(u, t=120):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t).read().decode('utf-8', 'ignore')
    except Exception as e: return 'ERRO ' + str(e)
r = {}
for base in ['https://geoservicos.ibge.gov.br/geoserver/ows?service=WFS&version=2.0.0&request=GetCapabilities',
             'https://geoservicos.ibge.gov.br/geoserver/ows?service=WMS&version=1.3.0&request=GetCapabilities']:
    h = get(base, 300)
    nomes = re.findall(r'<(?:wfs:)?Name>([^<]+)</(?:wfs:)?Name>', h)
    r[base.split('service=')[1][:3]] = {'total': len(nomes), 'erro': h[:150] if h.startswith('ERRO') else None,
        'casam': [n for n in nomes if re.search(r'face|entorno|quadra|logradouro|urbanist', n, re.I)][:80]}
for u in ['https://www.ibge.gov.br/geociencias/pgi', 'https://pgi.ibge.gov.br/', 'https://geo.ibge.gov.br/pgi/', 'https://www.ibge.gov.br/geociencias/plataforma-geografica-interativa.html']:
    h = get(u, 60)
    r[u] = h[:150] if h.startswith('ERRO') else {'urls': sorted(set(re.findall(r'https?://[a-z0-9.-]+\.ibge\.gov\.br/[A-Za-z0-9_/.-]*', h)))[:60]}
json.dump(r, open(f'{OUT}/sonda_lma.json', 'w'), ensure_ascii=False, indent=1); print('ok')
