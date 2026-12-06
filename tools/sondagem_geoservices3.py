import json, urllib.request, urllib.parse, time
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Referer': 'https://consulta.car.gov.br/geoservices'}
B = 'https://consulta.car.gov.br/api/downloadBase/get-url-file-s3?'
for nome in ['PR_USO_RESTRITO.gpkg', 'PR_RESERVA_LEGAL.gpkg', 'PR_APP.gpkg', 'PR_AREA_IMOVEL.gpkg', 'PR_4124707_RESERVA_LEGAL.gpkg', 'PR_São Jerônimo da Serra_RESERVA_LEGAL.gpkg']:
    try:
        r = urllib.request.urlopen(urllib.request.Request(B + urllib.parse.urlencode({'fileName': nome, 'typeFile': 'gpkg'}), headers=UA), timeout=60); t = r.read().decode()
        print(nome, r.status, t[:300])
        u = t.strip().strip('"')
        if u.startswith('http'):
            h = urllib.request.urlopen(urllib.request.Request(u, method='HEAD', headers={'User-Agent': UA['User-Agent']}), timeout=60)
            print('   S3', h.status, h.headers.get('Content-Length'), h.headers.get('Last-Modified'))
    except Exception as e: print(nome, 'ERRO', e, getattr(e, 'read', lambda: b'')()[:300])
