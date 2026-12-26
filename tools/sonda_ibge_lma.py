# Sonda: procura no geoftp do IBGE pastas/arquivos da Lei da Mata Atlântica (11.428)
import sys, os, re, json, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0'}
B = 'https://geoftp.ibge.gov.br'
def ls(p):
    try: h = urllib.request.urlopen(urllib.request.Request(B + p, headers=UA), timeout=60).read().decode('utf-8', 'ignore')
    except Exception: return []
    return [n for n in re.findall(r'href="([^"?#][^"]*)"', h) if not n.startswith('http') and not n.startswith('/')]
achados, vis = [], 0
def walk(p, d):
    global vis
    vis += 1
    if vis > 900: return
    for n in ls(p):
        if re.search(r'mata|atl[aâ]ntic|11428|11_428|lei', n, re.I): achados.append(p + n)
        if n.endswith('/') and d > 0: walk(p + n, d - 1)
for raiz in ['/informacoes_ambientais/', '/organizacao_do_territorio/', '/cartas_e_mapas/']:
    walk(raiz, 3)
json.dump({'achados': achados, 'visitadas': vis}, open(f'{OUT}/sonda_lma.json', 'w'), ensure_ascii=False, indent=1); print('ok', vis, len(achados))
