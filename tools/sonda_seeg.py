# Sonda: esquema da API GraphQL pública da plataforma SEEG (só nomes de consultas e campos)
import sys, os, json, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
U = 'https://api.plataforma.seeg.eco.br/graphql'
def q(query, var=None):
    b = json.dumps({'query': query, 'variables': var or {}}).encode()
    try: return json.loads(urllib.request.urlopen(urllib.request.Request(U, data=b, headers={'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', 'Origin': 'https://plataforma.seeg.eco.br', 'Referer': 'https://plataforma.seeg.eco.br/'}), timeout=120).read())
    except Exception as e:
        try: return {'erro': str(e), 'corpo': e.read().decode()[:800]}
        except Exception: return {'erro': str(e)}
r = {}
r['queries'] = q('{ __schema { queryType { fields { name description args { name type { name kind ofType { name kind } } } type { name kind ofType { name kind } } } } } }')
json.dump(r, open(f'{OUT}/sonda_seeg.json', 'w'), ensure_ascii=False, indent=1); print('ok')
