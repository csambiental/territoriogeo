# Sonda: tipos de retorno e consultas básicas da API pública do SEEG
import sys, os, json, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
U = 'https://api.plataforma.seeg.eco.br/graphql'
def q(query, var=None):
    b = json.dumps({'query': query, 'variables': var or {}}).encode()
    try: return json.loads(urllib.request.urlopen(urllib.request.Request(U, data=b, headers={'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', 'Origin': 'https://plataforma.seeg.eco.br', 'Referer': 'https://plataforma.seeg.eco.br/'}), timeout=120).read())
    except Exception as e:
        try: return {'erro': str(e), 'corpo': e.read().decode()[:800]}
        except Exception: return {'erro': str(e)}
def unwrap(t):
    while t and t.get('ofType'): t = t['ofType']
    return t.get('name') if t else None
r = {}
s = q('{ __schema { queryType { fields { name args { name type { name kind ofType { name kind ofType { name kind ofType { name kind } } } } } type { name kind ofType { name kind ofType { name kind ofType { name kind } } } } } } } }')
campos = {f['name']: f for f in s['data']['__schema']['queryType']['fields']}
r['args'] = {n: {a['name']: unwrap(a['type']) or str(a['type']) for a in campos[n]['args']} for n in ['areas', 'emissionsSummary', 'emissions', 'territory', 'territoryStatistics']}
tipos = {}
for n in ['areas', 'sectors', 'gases', 'emissionsSummary', 'emissions', 'collectionVersion', 'territory', 'territoryStatistics']:
    tn = unwrap(campos[n]['type']); tipos[n] = tn
    t = q('query($n:String!){ __type(name:$n){ name kind fields { name type { name kind ofType { name kind ofType { name kind } } } } enumValues { name } } }', {'n': tn})
    r['tipo_' + n] = t.get('data', t)
for en in ['EmissionGroupEnum', 'LanguageEnum', 'UnitEnum', 'EmissionTerritorialGroupEnum']:
    r['enum_' + en] = q('query($n:String!){ __type(name:$n){ enumValues { name } } }', {'n': en}).get('data')
r['tipos'] = tipos
json.dump(r, open(f'{OUT}/sonda_seeg.json', 'w'), ensure_ascii=False, indent=1); print('ok')
