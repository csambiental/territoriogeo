# Sonda: procura no geoftp do IBGE os dados de entorno dos domicílios (Censo 2022) por face de quadra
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
    if vis > 1500: return
    for n in ls(p):
        if re.search(r'entorno|face|quadra|pgi', n, re.I): achados.append(p + n)
        if n.endswith('/') and d > 0: walk(p + n, d - 1)
for raiz in ['/recortes_para_fins_estatisticos/malha_de_setores_censitarios/', '/organizacao_do_territorio/malhas_territoriais/', '/recortes_para_fins_estatisticos/', '/informacoes_ambientais/']:
    walk(raiz, 4)
r = {'achados': achados, 'visitadas': vis}
# também o FTP de dados do censo
def ls2(u):
    try: h = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read().decode('utf-8', 'ignore')
    except Exception as e: return ['ERRO ' + str(e)]
    return re.findall(r'href="([^"?#][^"]*)"', h)
r['censo2022_ftp'] = ls2('https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/')
for sub in ['Agregados_por_Setores_Censitarios/', 'Agregados_por_Faces_de_Logradouros/', 'Entorno_dos_Domicilios/']:
    r['censo_' + sub] = ls2('https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/' + sub)[:60]
json.dump(r, open(f'{OUT}/sonda_lma.json', 'w'), ensure_ascii=False, indent=1); print('ok', vis, len(achados))
