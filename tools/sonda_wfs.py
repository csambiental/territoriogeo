# Sonda de camada WFS: lista só o esquema (nomes e tipos dos campos) e a contagem – sem registros
import sys, os, json, urllib.request, urllib.parse
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
B = 'https://geoserver.pr.gov.br/geoserver/sema_iap/ows'
L = 'sema_iap:sia_infracao_ambiental_publico_pto_p4674'
def get(p):
    return urllib.request.urlopen(urllib.request.Request(B + '?' + urllib.parse.urlencode(p), headers={'User-Agent': 'Mozilla/5.0'}), timeout=120).read()
r = {}
try: r['esquema'] = get({'service': 'WFS', 'version': '2.0.0', 'request': 'DescribeFeatureType', 'typeNames': L}).decode()[:6000]
except Exception as e: r['esquema'] = 'ERRO ' + str(e)
try: r['contagem'] = get({'service': 'WFS', 'version': '2.0.0', 'request': 'GetFeature', 'typeNames': L, 'resultType': 'hits'}).decode()[:600]
except Exception as e: r['contagem'] = 'ERRO ' + str(e)
try:
    g = json.loads(get({'service': 'WFS', 'version': '2.0.0', 'request': 'GetFeature', 'typeNames': L, 'count': 300, 'outputFormat': 'application/json'}))
    fs = g['features']; ks = list(fs[0]['properties']) if fs else []
    # só preenchimento e exemplos de campos não pessoais (datas, tipos, municípios)
    r['campos'] = {k: {'preenchidos': sum(1 for f in fs if f['properties'].get(k) not in (None, '')),
                       'valores_distintos': len({str(f['properties'].get(k)) for f in fs})} for k in ks}
    r['amostra_campos_seguros'] = {k: sorted({str(f['properties'].get(k))[:40] for f in fs})[:8] for k in ks if any(t in k.lower() for t in ('data', 'dt_', 'tipo', 'munic', 'situa', 'status', 'ano', 'enquad', 'artigo', 'infra', 'gravid', 'valor', 'origem'))}
    r['geometria'] = fs[0]['geometry']['type'] if fs else None
except Exception as e: r['json'] = 'ERRO ' + str(e)
json.dump(r, open(f'{OUT}/sonda.json', 'w'), ensure_ascii=False, indent=1)
print('ok')
