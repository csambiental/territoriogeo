"""Sondagem: consulta de UM imóvel no WFS do SICAR (situação e perímetro atuais) e se o navegador pode chamar direto (CORS)."""
import json, sys, time, urllib.request, urllib.parse
B = 'https://geoserver.car.gov.br/geoserver/sicar/wfs'
for cod in ['PR-4124707-3AE6A3E0A3924DB3AC26B3CD20D11AE2', 'PR-4126009-950975FD4C98483D8147792940690205']:
    q = {'service': 'WFS', 'version': '1.0.0', 'request': 'GetFeature', 'typeName': 'sicar:sicar_imoveis_pr', 'outputFormat': 'application/json', 'srsName': 'EPSG:4326', 'CQL_FILTER': f"cod_imovel='{cod}'"}
    t0 = time.time()
    r = urllib.request.urlopen(urllib.request.Request(B + '?' + urllib.parse.urlencode(q), headers={'Origin': 'https://csambiental.github.io', 'User-Agent': 'Mozilla/5.0'}), timeout=120)
    d = json.loads(r.read()); print(cod, 'status', r.status, f'{time.time()-t0:.1f}s', 'CORS:', r.headers.get('Access-Control-Allow-Origin'))
    for f in d.get('features', []): print('  ', {k: v for k, v in f['properties'].items()})
# ordem dos imóveis mais recentes no PR: existe campo de data de atualização?
q = {'service': 'WFS', 'version': '2.0.0', 'request': 'DescribeFeatureType', 'typeNames': 'sicar:sicar_imoveis_pr'}
print(urllib.request.urlopen(B + '?' + urllib.parse.urlencode(q), timeout=120).read().decode()[:3000])
