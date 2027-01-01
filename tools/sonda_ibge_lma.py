# Sonda: tabela SIDRA 9586 (faces de quadra por característica do entorno) – Londrina, para validar códigos
import sys, os, json, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0'}
def get(u): 
    try: return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=180).read())
    except Exception as e: return {'erro': str(e)}
r = {'meta': get('https://servicodados.ibge.gov.br/api/v3/agregados/9586/metadados')}
cls = r['meta'].get('classificacoes', []) if isinstance(r['meta'], dict) else []
vals = []
for c in cls:
    ids = ','.join(str(x['id']) for x in c['categorias'])
    vals.append({'classif': c['nome'], 'dados': get(f"https://servicodados.ibge.gov.br/api/v3/agregados/9586/periodos/2022/variaveis/all?localidades=N6[4113700]&classificacao={c['id']}[{ids}]")})
r['valores'] = vals
json.dump(r, open(f'{OUT}/sonda_lma.json', 'w'), ensure_ascii=False, indent=1); print('ok')
