# Sonda: percorre a pasta de vegetação do geoftp do IBGE (3 níveis) e lista arquivos/pastas
import sys, os, re, json, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0'}
B = 'https://geoftp.ibge.gov.br'
def ls(p):
    try: h = urllib.request.urlopen(urllib.request.Request(B + p, headers=UA), timeout=90).read().decode('utf-8', 'ignore')
    except Exception as e: return None
    out = []
    for m in re.finditer(r'href="([^"?#][^"]*)"[^>]*>[^<]*</a>\s*([0-9-]+ [0-9:]+)?\s*([0-9.KMG-]+)?', h):
        n = m.group(1)
        if n.startswith('http') or n.startswith('/'): continue
        out.append((n, m.group(2) or '', m.group(3) or ''))
    return out
res = {}
def walk(p, d):
    it = ls(p); res[p] = it
    if not it or d == 0: return
    for n, *_ in it:
        if n.endswith('/'): walk(p + n, d - 1)
walk('/informacoes_ambientais/vegetacao/', 3)
json.dump(res, open(f'{OUT}/sonda_lma.json', 'w'), ensure_ascii=False, indent=1); print('ok', len(res))
