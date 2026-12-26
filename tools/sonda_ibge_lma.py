# Sonda: links de download do Mapa da Área de Aplicação da Lei da Mata Atlântica (IBGE 2026)
import sys, os, re, json, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0'}
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90).read().decode('utf-8', 'ignore')
    except Exception as e: return 'ERRO ' + str(e)
r = {}
p = get('https://www.ibge.gov.br/geociencias/informacoes-ambientais/vegetacao/49097-area-de-aplicacao-da-lei-n-11-428-de-2006-lei-da-mata-atlantica.html')
r['pagina_links'] = sorted(set(re.findall(r'https?://[^"\'\s<>]+?\.(?:zip|shp|gpkg|kml|kmz|pdf|json)', p)))[:60]
r['pagina_ftp'] = sorted(set(re.findall(r'https?://(?:geo)?ftp\.ibge\.gov\.br/[^"\'\s<>]+', p)))[:60]
for d in ['https://geoftp.ibge.gov.br/informacoes_ambientais/vegetacao/', 'https://geoftp.ibge.gov.br/informacoes_ambientais/', 'https://geoftp.ibge.gov.br/informacoes_ambientais/vegetacao/vetores/']:
    h = get(d); r[d] = re.findall(r'href="([^"?][^"]*)"', h)[:80] if not h.startswith('ERRO') else h
json.dump(r, open(f'{OUT}/sonda_lma.json', 'w'), ensure_ascii=False, indent=1); print('ok')
