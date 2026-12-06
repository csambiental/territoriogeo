"""Base temática do CAR (SICAR, PR) → áreas DECLARADAS por imóvel, separadas por município.
Lê só os atributos (cod_imovel, nom_tema, num_area) de cada shapefile, sem geometria.
Saída: data/car_declarado/<cod_ibge>.json  = {"temas": [...], "imoveis": {"PR-...": [[i_tema, area_ha, n], ...]}}
Uso: python3 tools/car_declarado.py   (arquivos no Drive compartilhados por link)"""
import os, sys, json, re, zipfile, subprocess, collections, time
import gdown, pyogrio.raw as raw

ARQ = {  # tema do SICAR → id do arquivo no Drive (pasta "TESTE - BASE CAR 24-11-2026")
    'USO_RESTRITO': '1Zu0pA1pEJ5kYXh2NtzByu-oO6VTqInNx',
    'AREA_POUSIO': '1buJTgY4FJJ_j9tZg6TDVcnMLns5aJ227',
    'SERVIDAO_ADMINISTRATIVA': '1PBd6qQyca2fyi1kVAMTNlXk3tVg5RAXg',
    'RESERVA_LEGAL': '1YfEji6UmXtckXwqnfn_fDu1XeNGK_VUr',
    'AREA_CONSOLIDADA': '1jQwCFkPbGFqr6Uq7-RRGfRCF6G_qD_sb',
    'VEGETACAO_NATIVA': '1syGmyebGKw3drJRz-fEAxlOUNhCGupPP',
    'HIDROGRAFIA': '1j_9y2iGqkdElmxX4aAU7avHCUI5jfGxn',
    'APPS': '18KF8eLSKrc7aN7TMyCgCodDG-o6D4o30',
}
import sys as _s; _s.path.insert(0, 'tools'); from car_base_drive import ids as _ids, valido as _valido, fontes as _fontes, sem_acento as _sa, apagar as _apagar, com_complemento as _compl, DERIVADOS as _DERIV
ARQ = _compl(_ids(ARQ))   # pasta nova do Drive (PASTA_CAR) substitui os ids padrão; temas calculados da base anterior
OUT = 'data/car_declarado'; os.makedirs(OUT, exist_ok=True)
temas = []; ti = {}
# acumulado[mun][cod_imovel][i_tema] = [area, n]
acum = collections.defaultdict(lambda: collections.defaultdict(dict))
resumo = {}
for nome, fid in ARQ.items():
    t0 = time.time(); z = f'/tmp/{nome}.zip'
    for tent in range(3):
        try:
            gdown.download(id=fid, output=z, quiet=True)
            if _valido(z): break
        except Exception as e: print('  download', nome, tent, e, flush=True)
        time.sleep(30)
    else:
        print('FALHOU download', nome, flush=True); continue
    cont = collections.Counter()
    for shp, kw in _fontes(z):
        meta, _, _, campos = raw.read(shp, read_geometry=False, **kw)
        nomes = [str(n).lower() for n in meta['fields']]
        col = {n: campos[i] for i, n in enumerate(nomes)}
        print(f'  {shp}: campos {nomes}, {len(campos[0]) if campos else 0} registros; exemplo',
              {n: (str(col[n][0])[:60] if len(col[n]) else None) for n in nomes}, flush=True)
        cod = col.get('cod_imovel'); tem = col.get('nom_tema'); area = col.get('num_area')
        if cod is None: continue
        if tem is None: tem = [None] * len(cod)
        tem = [_sa(t) for t in tem]
        if area is None: area = [0] * len(cod)
        for c, t, a in zip(cod, tem, area):
            m = re.match(r'^\s*PR-?(\d{7})', str(c or ''), re.I)
            if not m: continue
            c = str(c).strip().upper()
            t = (str(t).strip() if t is not None and str(t).strip() else nome)
            if (nome == 'APPS_ANTERIOR') != bool(re.match(_DERIV, t)): continue   # da base anterior só os temas calculados; da nova, tudo menos eles
            if t not in ti: ti[t] = len(temas); temas.append(t)
            i = ti[t]; d = acum[m.group(1)][c]
            v = d.get(i)
            try: a = float(a or 0)
            except Exception: a = 0.0
            if v: v[0] += a; v[1] += 1
            else: d[i] = [a, 1]
            cont[t] += 1
    _apagar(z)
    resumo[nome] = dict(cont)
    print(f'{nome}: {sum(cont.values())} feições, {time.time() - t0:.0f}s', dict(cont), flush=True)
for mun, imv in acum.items():
    json.dump({'temas': temas, 'imoveis': {c: [[i, round(v[0], 4), v[1]] for i, v in sorted(d.items())] for c, d in imv.items()}},
              open(f'{OUT}/{mun}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump({'fonte': 'SICAR – base de downloads (temas declarados), PR', 'complemento': 'APP total e APP em área antropizada/consolidada/vegetação: base de 01/11/2026' if 'APPS_ANTERIOR' in ARQ else '', 'baixado_em': os.environ.get('DATA_BASE') or time.strftime('%Y-%m-%d'), 'temas': temas, 'feicoes': resumo,
           'municipios': len(acum)}, open(f'{OUT}/_info.json', 'w'), ensure_ascii=False, indent=1)
print('municípios', len(acum), 'temas', temas)
