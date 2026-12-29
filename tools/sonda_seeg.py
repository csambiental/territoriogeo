# Sonda: dados de Londrina na API pública do SEEG
import sys, os, json, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
U = 'https://api.plataforma.seeg.eco.br/graphql'
def q(query, var=None):
    b = json.dumps({'query': query, 'variables': var or {}}).encode()
    try: return json.loads(urllib.request.urlopen(urllib.request.Request(U, data=b, headers={'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', 'Origin': 'https://plataforma.seeg.eco.br', 'Referer': 'https://plataforma.seeg.eco.br/'}), timeout=180).read())
    except Exception as e:
        try: return {'erro': str(e), 'corpo': e.read().decode()[:1500]}
        except Exception: return {'erro': str(e)}
r = {}
r['versao'] = q('{ collectionVersion }')
r['areas'] = q('{ areas(nameCont:"Londrina") { id name slug code territoryType acronym } }')
r['gases'] = q('{ gases(language:pt_BR) { id name slug } }')
r['setores'] = q('{ sectors(language:pt_BR) { id name slug } }')
r['tipos'] = q('{ emissionTypes(language:pt_BR) { id name slug } }')
ar = [a for a in (r['areas'].get('data') or {}).get('areas', []) if a.get('territoryType', '').lower().startswith('cit') or a.get('code') == '4113700']
if ar:
    a = ar[0]; r['alvo'] = a
    r['stats'] = q('query($s:String){ territoryStatistics(slug:$s) }', {'s': a['slug']})
    r['territory'] = q('query($s:String){ territory(slug:$s) }', {'s': a['slug']})
    r['resumo_setor'] = q('query($t:[Int!]){ emissionsSummary(territoriesIds:$t, grouping:Sector, language:pt_BR) { data territorial } }', {'t': [int(a['id'])]})
for k in list(r):
    s = json.dumps(r[k], ensure_ascii=False)
    if len(s) > 15000: r[k] = s[:15000]
json.dump(r, open(f'{OUT}/sonda_seeg.json', 'w'), ensure_ascii=False, indent=1); print('ok')
