"""Sondagem: a página publicada consegue consultar o SICAR direto do navegador?"""
import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page()
    pg.on('console', lambda m: print('console:', m.type, m.text[:300]))
    pg.on('requestfailed', lambda r: print('falhou:', r.url[:120], r.failure))
    pg.goto('https://csambiental.github.io/territoriogeo/analise/verificar.html', wait_until='load')
    for modo in ['cors', 'no-cors']:
        r = pg.evaluate("""async (modo) => { const q = new URLSearchParams({service:'WFS',version:'1.0.0',request:'GetFeature',typeName:'sicar:sicar_imoveis_pr',outputFormat:'application/json',srsName:'EPSG:4326',CQL_FILTER:"cod_imovel='PR-4124707-3AE6A3E0A3924DB3AC26B3CD20D11AE2'"});
            try { const t0 = performance.now(); const r = await fetch('https://geoserver.car.gov.br/geoserver/sicar/wfs?' + q, {mode: modo}); const tx = modo === 'cors' ? (await r.text()).slice(0, 200) : ''; return {ok: r.ok, st: r.status, tipo: r.type, ms: Math.round(performance.now() - t0), tx}; } catch (e) { return {erro: String(e)}; } }""", modo)
        print(modo, r)
    b.close()
