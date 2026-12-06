"""Sondagem: consulta.car.gov.br/geoservices – como a página monta os links CSV/GPKG (dá para baixar sem captcha?)."""
import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(user_agent='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', accept_downloads=True)
    pg = ctx.new_page(); reqs = []
    pg.on('request', lambda r: reqs.append((r.method, r.url)) if r.resource_type in ('xhr', 'fetch', 'document') else None)
    pg.goto('https://consulta.car.gov.br/geoservices', wait_until='networkidle', timeout=120000)
    print('título:', pg.title())
    for m, u in reqs: print('REQ', m, u[:220])
    # escolhe Paraná, se houver botão
    try: pg.get_by_text('Paraná', exact=True).first.click(); pg.wait_for_timeout(4000)
    except Exception as e: print('sem botão PR', e)
    links = pg.evaluate("() => [...document.querySelectorAll('a,button')].filter(a => /gpkg|csv/i.test(a.textContent)).slice(0, 30).map(a => ({t: a.textContent.trim(), href: a.href || '', html: a.outerHTML.slice(0, 250)}))")
    for l in links: print('LINK', l)
    reqs.clear()
    try:
        with pg.expect_download(timeout=60000) as dl:
            pg.locator('text=GPKG').nth(7).click()   # Uso Restrito (o menor)
        d = dl.value; print('DOWNLOAD url:', d.url[:300], 'nome:', d.suggested_filename)
        d.cancel()
    except Exception as e: print('download?', e)
    for m, u in reqs: print('REQ2', m, u[:300])
    print(pg.content()[:1500].replace('\n', ' ') if not links else '')
    b.close()
