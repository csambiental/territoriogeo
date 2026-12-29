# SEEG – perfil de emissões dos municípios da Região Geográfica Imediata de Londrina (IBGE) pela API pública da plataforma
import sys, os, json, urllib.request, unicodedata
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
U = 'https://api.plataforma.seeg.eco.br/graphql'
H = {'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', 'Origin': 'https://plataforma.seeg.eco.br', 'Referer': 'https://plataforma.seeg.eco.br/'}
def q(query, var=None):
    b = json.dumps({'query': query, 'variables': var or {}}).encode()
    j = json.loads(urllib.request.urlopen(urllib.request.Request(U, data=b, headers=H), timeout=240).read())
    if j.get('errors'): print('ERRO', json.dumps(j['errors'])[:300])
    return j.get('data') or {}
def ibge(p): return json.loads(urllib.request.urlopen(urllib.request.Request('https://servicodados.ibge.gov.br/api/v1/localidades/' + p, headers={'User-Agent': 'Mozilla/5.0'}), timeout=120).read())
sem = lambda s: unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
rgi = next(r for r in ibge('estados/41/regioes-imediatas') if sem(r['nome']) == 'londrina')
munis = ibge(f"regioes-imediatas/{rgi['id']}/municipios")
GAS = 9
def resumo(tid, tipo):
    d = q('query($t:[Int!],$g:[Int!],$e:[Int!]){ emissionsSummary(territoriesIds:$t, gasId:$g, emissionTypeId:$e, grouping:Sector, language:pt_BR){ data } }', {'t': [tid], 'g': [GAS], 'e': [tipo]})
    return {s['name']: {str(p['year']): round(p['value'], 1) for p in s['data'] if p['value']} for s in (d.get('emissionsSummary') or {}).get('data') or []}
res = {'fonte': 'SEEG (Observatório do Clima), plataforma.seeg.eco.br; recorte: Região Geográfica Imediata de Londrina (IBGE)', 'colecao': q('{ collectionVersion }').get('collectionVersion'),
       'unidade': 't CO2e (GWP-AR6)', 'regiao': rgi['nome'], 'municipios': {}}
for m in munis:
    cod = str(m['id']); nome = m['nome']
    a = next((x for x in q('query($n:String){ areas(nameCont:$n){ id name slug code territoryType } }', {'n': nome}).get('areas', []) if x['code'] == cod), None)
    if not a: print('sem SEEG:', nome); continue
    tid = int(a['id'])
    try: st = q('query($s:String!){ territoryStatistics(slug:$s, gas:"co2e-t-gwp-ar6") }', {'s': a['slug']}).get('territoryStatistics') or {}
    except Exception: st = {}
    res['municipios'][nome] = {'codigo': cod, 'populacao': st.get('population'), 'area_km2': st.get('area_ha'), 'emissao_por_setor': resumo(tid, 1), 'remocao_por_setor': resumo(tid, 300)}
    print(nome, 'ok', flush=True)
json.dump(res, open(f'{OUT}/seeg_regiao.json', 'w'), ensure_ascii=False, indent=1); print('ok', len(res['municipios']))
