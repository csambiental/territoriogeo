# SEEG – perfil de emissões de todos os municípios do Paraná (API pública da plataforma) + região imediata e população (IBGE)
import sys, os, json, urllib.request, time
from concurrent.futures import ThreadPoolExecutor
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
U = 'https://api.plataforma.seeg.eco.br/graphql'
H = {'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', 'Origin': 'https://plataforma.seeg.eco.br', 'Referer': 'https://plataforma.seeg.eco.br/'}
def q(query, var=None):
    b = json.dumps({'query': query, 'variables': var or {}}).encode()
    for t in range(4):
        try:
            j = json.loads(urllib.request.urlopen(urllib.request.Request(U, data=b, headers=H), timeout=240).read())
            return j.get('data') or {}
        except Exception as e: time.sleep(5 * (t + 1))
    return {}
def ibge(p): return json.loads(urllib.request.urlopen(urllib.request.Request('https://servicodados.ibge.gov.br/api/' + p, headers={'User-Agent': 'Mozilla/5.0'}), timeout=180).read())
munis = ibge('v1/localidades/estados/41/municipios')
rgi = {str(m['id']): m['regiao-imediata']['nome'] for m in munis}
cods = ','.join(str(m['id']) for m in munis)
try:
    j = ibge(f'v3/agregados/4709/periodos/2022/variaveis/93?localidades=N6[{cods}]')
    pop = {x['localidade']['id']: int(list(x['serie'].values())[0]) for x in j[0]['resultados'][0]['series']}
except Exception as e: print('pop falhou', e); pop = {}
# ids do SEEG por código IBGE
areas = q('{ areas(nameCont:"(PR)") { id name slug code territoryType } }').get('areas', [])
porcod = {a['code']: a for a in areas if a.get('territoryType', '').endswith('city')}
print('SEEG municípios PR:', len(porcod), flush=True)
GAS = 9
def serie(tid, tipo, grupo='Sector', extra=None):
    v = {'t': [tid], 'g': [GAS], 'e': [tipo]}; dec = ''; arg = ''
    if extra: v['s'] = [extra]; dec = ',$s:[Int!]'; arg = ', sectorId:$s'
    d = q(f'query($t:[Int!],$g:[Int!],$e:[Int!]{dec}){{ emissionsSummary(territoriesIds:$t, gasId:$g, emissionTypeId:$e, grouping:{grupo}{arg}, language:pt_BR){{ data }} }}', v)
    return {s['name']: {str(p['year']): round(p['value']) for p in s['data'] if p['value'] and p['year'] >= 2005} for s in (d.get('emissionsSummary') or {}).get('data') or []}
def um(m):
    cod = str(m['id']); a = porcod.get(cod)
    if not a: a = next((x for x in q('query($n:String){ areas(nameCont:$n){ id name slug code territoryType } }', {'n': m['nome']}).get('areas', []) if x['code'] == cod), None)
    if not a: print('sem SEEG:', m['nome'], flush=True); return m['nome'], None
    tid = int(a['id'])
    e = serie(tid, 1); r = serie(tid, 300)
    anos = sorted({y for v in e.values() for y in v}); ult = anos[-1] if anos else None
    cat = {}
    if ult:
        d = q('query($t:[Int!],$g:[Int!],$e:[Int!],$y:[Int!]){ emissionsSummary(territoriesIds:$t, gasId:$g, emissionTypeId:$e, years:$y, grouping:Category, language:pt_BR){ data } }', {'t': [tid], 'g': [GAS], 'e': [1], 'y': [int(ult)]})
        for s in (d.get('emissionsSummary') or {}).get('data') or []:
            v = sum(p['value'] for p in s['data'] if str(p['year']) == ult)
            if v: cat[s['name']] = round(v)
    return m['nome'], {'codigo': cod, 'regiao_imediata': rgi[cod], 'populacao': pop.get(cod), 'emissao_por_setor': e, 'remocao_por_setor': r, 'categorias_ultimo_ano': cat}
res = {'fonte': 'SEEG (Observatório do Clima), plataforma.seeg.eco.br; população: IBGE, Censo 2022; regiões imediatas: IBGE', 'colecao': q('{ collectionVersion }').get('collectionVersion'), 'unidade': 't CO2e (GWP-AR6)', 'municipios': {}}
with ThreadPoolExecutor(6) as ex:
    for i, (n, d) in enumerate(ex.map(um, munis)):
        if d: res['municipios'][n] = d
        if i % 50 == 0: print(i, n, flush=True)
# categorias: nomes podem repetir entre setores; o SEEG agrupa por categoria – mantém como veio
json.dump(res, open(f'{OUT}/seeg_pr.json', 'w'), ensure_ascii=False, separators=(',', ':')); print('ok', len(res['municipios']))
