"""Áreas em recuperação ambiental no Paraná (PRAD, Termos de Compromisso e TAC do IAT; Recooperar do Ibama)
-> analise/data/recuperacao/ (blocos de 0,5°). Só campos técnicos: sem nome, CPF/CNPJ ou endereço do responsável."""
import json, urllib.request, urllib.parse, time, re, datetime
UA = {'User-Agent': 'Mozilla/5.0 CS-Consultoria'}
def get(u, **q):
    u = urllib.parse.quote(u, safe=':/?&=%')
    if q: u += ('&' if '?' in u else '?') + urllib.parse.urlencode(q)
    for t in range(4):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=180).read())
        except Exception as e: print('ERRO', u[:140], e, flush=True); time.sleep(10)
    return None
G = 'https://geopr.iat.pr.gov.br/server/rest/services/Hosted/'
LOCAL = __import__('sys').argv[1] if len(__import__('sys').argv) > 1 else None
ARQ = {'Monitora_PRAD_visualização': 'monitora_prad_0', 'PRAD_Area': 'prad_area_1', 'Projeto_Recuperacao_Areas_Degradada': 'prad_projetos_0', 'Termo_Compromisso': 'tc_0', 'Termo_Ajustamento_Conduta_TAC': 'tac_0', 'recooperar_dash_publico': 'ibama_recooperar_pr'}
def camada(url, where='1=1'):
    if LOCAL: return json.load(open(f"{LOCAL}/{ARQ[url.split('/')[-3]]}.geojson"))['features']
    info = get(url, f='json') or {}
    dom = {f['name']: {str(c['code']): c['name'] for c in (f.get('domain') or {}).get('codedValues', [])} for f in info.get('fields', []) if (f.get('domain') or {}).get('codedValues')}
    feats, off = [], 0
    while True:
        j = get(url + '/query', where=where, outFields='*', outSR=4326, f='geojson', resultOffset=off, resultRecordCount=1000) or {}
        fs = j.get('features', []); feats += fs; off += len(fs)
        if len(fs) < 1000: break
    for f in feats:
        p = f['properties']
        for k, d in dom.items():
            v = p.get(k)
            if v is not None: p[k] = ', '.join(d.get(x.strip(), x.strip()) for x in str(v).split(','))
    print(url.split('/')[-3], len(feats), flush=True)
    return feats
def vazio(v): return v is None or str(v).strip().lower() in ('', 'none', 'nan', '-', 'n/a', 'sem informação', 'não se enquadra', 'null')
def txt(v): return '' if vazio(v) or re.fullmatch(r'[\d.,]+', str(v).strip()) else re.sub(r'\s+', ' ', str(v).replace('_', ' ')).strip()
def data(v):
    if vazio(v): return ''
    s = str(v).strip()
    try:
        x = float(s)
        if x > 1e11: return datetime.datetime.fromtimestamp(x / 1000, datetime.timezone.utc).strftime('%d/%m/%Y')
        if 20000 < x < 60000: return (datetime.date(1899, 12, 30) + datetime.timedelta(days=x)).strftime('%d/%m/%Y')
    except ValueError: pass
    m = re.search(r'(\d{1,2})/(\d{1,2})/(\d{4})', s)
    if m: return f'{int(m[1]):02d}/{int(m[2]):02d}/{m[3]}'
    return ''
def num(v):
    try: return round(float(str(v).replace(',', '.')), 2)
    except Exception: return None
def r6(g):
    if isinstance(g, list): return [r6(x) for x in g] if g and isinstance(g[0], list) else [round(x, 5) for x in g]
    return g
saida = []
MET = {'plantio_area_total': 'Plantio em área total', 'com_manejo': 'Regeneração natural com manejo', 'sem_manejo': 'Regeneração natural sem manejo', 'enriquecimento': 'Enriquecimento', 'nucleacao': 'Nucleação'}
def add(f, props):
    g = f.get('geometry')
    if not g or not g.get('coordinates'): return
    if g['type'] == 'Point':
        x, y = g['coordinates'][:2]
        if not (-54.7 < x < -48 and -26.8 < y < -22.4): return
    props = {k: v for k, v in props.items() if v not in ('', None)}
    saida.append({'type': 'Feature', 'geometry': {'type': g['type'], 'coordinates': r6(g['coordinates'])}, 'properties': props})
# 1) Monitora PRAD (painel público lançado em dez/2026)
for f in camada(G + 'Monitora_PRAD_visualização/FeatureServer/0'):
    p = f['properties']
    add(f, {'fonte': 'IAT – Monitora PRAD', 'tipo': txt(p.get('categoria')) or 'PRAD', 'motivo': txt(p.get('atividade_degradadora')),
            'local': txt(p.get('localizacao_prad')).replace('Não encontra-se', 'Fora de APP/RL'), 'metodo': ', '.join(MET.get(x.strip(), txt(x)) for x in str(p.get('restauracao_biotico') or '').split(',') if not vazio(x)),
            'ha': num(p.get('area_recuperacao')), 'data': data(p.get('data_assinatura')) or data(p.get('data_recebimento')),
            'situacao': 'Aprovado' if not vazio(p.get('data_aprovacao')) else 'Cadastrado no IAT', 'car': txt(p.get('num_recibo_car'))})
# 2) PRAD (base anterior do IAT, polígonos)
for f in camada(G + 'PRAD_Area/FeatureServer/1'):
    p = f['properties']
    add(f, {'fonte': 'IAT – PRAD', 'tipo': 'PRAD – ' + (txt(p.get('exigencia_prad')) or 's/ exigência'), 'motivo': txt(p.get('atividade_degradadora')),
            'metodo': txt(p.get('metodo_restauracao')), 'ha': num(p.get('area_prad')), 'data': data(p.get('data_aprovacao')),
            'situacao': txt(p.get('parecer')).capitalize(), 'prazo': txt(p.get('prazo')), 'protocolo': txt(p.get('num_protocolo')), 'car': txt(p.get('num_car'))})
# 3) Projetos de PRAD (pontos)
for f in camada(G + 'Projeto_Recuperacao_Areas_Degradada/FeatureServer/0'):
    p = f['properties']; par = txt(p.get('parecer')).lower()
    add(f, {'fonte': 'IAT – PRAD', 'tipo': 'PRAD', 'motivo': txt(p.get('tipo_empreendimento')), 'ha': num(p.get('area_recuperacao_ha')),
            'data': data(p.get('data_aprovacao')), 'situacao': 'Aprovado' if 'posit' in par else 'Em análise' if 'anál' in par or 'anal' in par else par.capitalize(),
            'prazo': txt(p.get('prazo')), 'protocolo': txt(p.get('num_protocolo'))})
# 4) Termos de Compromisso e TAC (pontos)
for nome, url in [('Termo de Compromisso', 'Termo_Compromisso'), ('TAC', 'Termo_Ajustamento_Conduta_TAC')]:
    for f in camada(G + url + '/FeatureServer/0'):
        p = f['properties']; link = str(p.get('link_site') or '').strip().replace(' ', '%20')
        add(f, {'fonte': f'IAT – {nome}', 'tipo': nome, 'motivo': ' – '.join(x for x in [txt(p.get('relativo_motivo')).capitalize(), txt(p.get('tipo_atividade')).capitalize()] if x),
                'data': data(p.get('data_aprovacao')), 'situacao': 'Assinado', 'prazo': txt(p.get('prazo_cumprimento')).lower(),
                'protocolo': txt(p.get('num_protocolo'))})   # links do site do IAT para os termos estão fora do ar (404 em dez/2026)
# 5) Ibama – Recooperar (áreas de recuperação no PR)
for f in camada('https://pamgia.ibama.gov.br/server/rest/services/01_Publicacoes/recooperar_dash_publico/FeatureServer/38', "sg_uf='PR'"):
    p = f['properties']
    add(f, {'fonte': 'Ibama – Recooperar', 'tipo': txt(p.get('tipo_origem')) or 'Recuperação ambiental', 'motivo': txt(p.get('classe_uso')),
            'metodo': txt(p.get('tecnica_recuperacao')), 'ha': num(p.get('area_total')), 'data': data(p.get('dt_autuacao')),
            'situacao': ' – '.join(x for x in [txt(p.get('status_area_recuperacao')), txt(p.get('descricao_situacao'))] if x), 'protocolo': txt(p.get('processo'))})
import os, shutil
for i, f in enumerate(saida): f['properties']['id'] = i + 1
# grade de 0,5° (o Raio-X baixa só os blocos que cruzam o imóvel)
def caixa(g):
    xs, ys = [], []
    def w(c):
        if isinstance(c[0], list): [w(x) for x in c]
        else: xs.append(c[0]); ys.append(c[1])
    w(g['coordinates']); return min(xs), min(ys), max(xs), max(ys)
D = 'analise/data/recuperacao'; shutil.rmtree(D, ignore_errors=True); os.makedirs(D)
blocos = {}
for f in saida:
    x0, y0, x1, y1 = caixa(f['geometry'])
    for i in range(int((x0 + 60) * 2), int((x1 + 60) * 2) + 1):
        for j in range(int((y0 + 30) * 2), int((y1 + 30) * 2) + 1): blocos.setdefault(f'{i}_{j}', []).append(f)
hoje = datetime.date.today().strftime('%d/%m/%Y')
for k, fs in blocos.items(): json.dump({'type': 'FeatureCollection', 'features': fs}, open(f'{D}/{k}.geojson', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump({'atualizado_em': hoje, 'blocos': sorted(blocos), 'grade': 'i=floor((lon+60)*2), j=floor((lat+30)*2)'}, open(f'{D}/indice.json', 'w'))
from collections import Counter
print(len(saida), Counter(f['properties']['fonte'] for f in saida))
