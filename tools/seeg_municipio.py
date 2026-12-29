# SEEG (Observatório do Clima) – perfil de emissões de um município pela API pública da plataforma
# uso: tools/seeg_municipio.py <saida>   (município e UF fixos abaixo; CO2e GWP-AR6, emissões brutas, remoções e líquidas)
import sys, os, json, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
U = 'https://api.plataforma.seeg.eco.br/graphql'
H = {'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', 'Origin': 'https://plataforma.seeg.eco.br', 'Referer': 'https://plataforma.seeg.eco.br/'}
def q(query, var=None):
    b = json.dumps({'query': query, 'variables': var or {}}).encode()
    j = json.loads(urllib.request.urlopen(urllib.request.Request(U, data=b, headers=H), timeout=240).read())
    if j.get('errors'): print('ERRO', json.dumps(j['errors'])[:500])
    return j.get('data') or {}
GAS = 9   # CO2e (t) GWP-AR6
def resumo(tid, grupo, **f):
    v = {'t': [tid], 'g': GAS}; v.update(f)
    args = ', '.join(f'{k}:${k}' for k in f)
    decl = ''.join(f', ${k}:[Int!]' for k in f)
    d = q(f'query($t:[Int!], $g:[Int!]{decl}){{ emissionsSummary(territoriesIds:$t, gasId:$g, grouping:{grupo}, language:pt_BR{", " + args if args else ""}) {{ data }} }}', v)
    out = {}
    for s in (d.get('emissionsSummary') or {}).get('data') or []:
        out[s['name']] = {str(p['year']): round(p['value'], 1) for p in s['data'] if p['value']}
    return out
alvos = [('Londrina (PR)', '4113700'), ('Paraná', None)]
res = {'fonte': 'SEEG – Sistema de Estimativas de Emissões e Remoções de Gases de Efeito Estufa (Observatório do Clima), plataforma.seeg.eco.br',
       'colecao': q('{ collectionVersion }').get('collectionVersion'), 'unidade': 't CO2e (GWP-AR6)', 'territorios': {}}
areas = q('{ a: areas(nameCont:"Londrina") { id name slug code territoryType } b: areas(nameCont:"Paran") { id name slug code territoryType } }')
cands = (areas.get('a') or []) + (areas.get('b') or [])
for nome, cod in alvos:
    a = next((x for x in cands if (cod and x['code'] == cod) or (not cod and x['name'] == nome)), None)
    if not a: print('não achei', nome); continue
    tid = int(a['id'])
    t = {'id': tid, 'slug': a['slug'], 'codigo': a['code']}
    t['emissao_por_setor'] = resumo(tid, 'Sector', emissionTypeId=[1])
    t['remocao_por_setor'] = resumo(tid, 'Sector', emissionTypeId=[300])
    t['por_categoria'] = {}
    for sid, sn in [(1, 'Agropecuária'), (477, 'Energia'), (241, 'Mudança de Uso da Terra e Floresta'), (449, 'Processos Industriais'), (586, 'Resíduos')]:
        t['por_categoria'][sn] = resumo(tid, 'Category', sectorId=[sid], emissionTypeId=[1])
    try: t['estatisticas'] = q('query($s:String!){ territoryStatistics(slug:$s, gas:"co2e-t-gwp-ar6") }', {'s': a['slug']}).get('territoryStatistics')
    except Exception as e: t['estatisticas'] = str(e)
    res['territorios'][nome] = t
json.dump(res, open(f'{OUT}/seeg_londrina.json', 'w'), ensure_ascii=False, indent=1); print('ok')
