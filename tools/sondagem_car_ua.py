import urllib.request, urllib.parse
B='https://geoserver.car.gov.br/geoserver/sicar/wfs?'+urllib.parse.urlencode({'service':'WFS','version':'1.0.0','request':'GetFeature','typeName':'sicar:sicar_imoveis_pr','outputFormat':'application/json','srsName':'EPSG:4326','CQL_FILTER':"cod_imovel='PR-4124707-3AE6A3E0A3924DB3AC26B3CD20D11AE2'"})
H0={'Origin':'https://csambiental.github.io'}
for nome,h in [('python',{}),('chrome',{'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'}),
               ('headless',{'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36'}),
               ('chrome+sec',{'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36','Sec-Fetch-Mode':'cors','Sec-Fetch-Site':'cross-site','Sec-Fetch-Dest':'empty','Accept':'*/*','Accept-Encoding':'gzip, deflate, br','Referer':'https://csambiental.github.io/','Accept-Language':'pt-BR'})]:
    try:
        r=urllib.request.urlopen(urllib.request.Request(B,headers={**H0,**h}),timeout=60); print(nome,r.status,r.headers.get('Access-Control-Allow-Origin'))
    except Exception as e: print(nome,'ERRO',e, getattr(e,'headers',{}) and dict(e.headers).get('Access-Control-Allow-Origin'))
