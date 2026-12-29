# Sonda: onde o SEEG publica a base de municípios (links de download e API da plataforma)
import sys, os, re, json, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0'}
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90).read().decode('utf-8', 'ignore')
    except Exception as e: return 'ERRO ' + str(e)
r = {}
for u in ['https://seeg.eco.br/dados/', 'https://seeg.eco.br/download/', 'https://seeg.eco.br/?p=3882', 'https://seeg.eco.br/dados-municipios/', 'https://seeg.eco.br/municipios/']:
    h = get(u); r[u] = {'erro': h[:120]} if h.startswith('ERRO') else {'links': sorted(set(re.findall(r'https?://[^"\'\s<>]+?\.(?:xlsx|zip|csv|xls)', h)))[:40]}
h = get('https://plataforma.seeg.eco.br/')
js = re.findall(r'src="([^"]+\.js)"', h); r['plataforma_js'] = js[:10]
apis = set()
for j in js[:6]:
    u = j if j.startswith('http') else 'https://plataforma.seeg.eco.br' + ('' if j.startswith('/') else '/') + j
    t = get(u); apis |= set(re.findall(r'https?://[a-z0-9.-]*seeg[a-z0-9.-]*\.[a-z.]+/[A-Za-z0-9_/.-]*', t)); apis |= set(re.findall(r'["\'](/api/[A-Za-z0-9_/.-]+)', t))
r['apis'] = sorted(apis)[:80]
json.dump(r, open(f'{OUT}/sonda_seeg.json', 'w'), ensure_ascii=False, indent=1); print('ok')
