"""Localiza os 8 temas do SICAR (PR) numa pasta compartilhada do Drive (env PASTA_CAR = link ou id da pasta).
Sem pasta, usa os ids padrão de cada script."""
import os, re
TEMAS = ['USO_RESTRITO', 'AREA_POUSIO', 'SERVIDAO_ADMINISTRATIVA', 'RESERVA_LEGAL', 'AREA_CONSOLIDADA', 'VEGETACAO_NATIVA', 'HIDROGRAFIA', 'APPS']
CHAVE = {'USO_RESTRITO': r'USO.?RESTRITO', 'AREA_POUSIO': r'POUSIO', 'SERVIDAO_ADMINISTRATIVA': r'SERVID', 'RESERVA_LEGAL': r'RESERVA.?LEGAL',
         'AREA_CONSOLIDADA': r'CONSOLIDADA', 'VEGETACAO_NATIVA': r'VEGETA', 'HIDROGRAFIA': r'HIDROGRAF', 'APPS': r'\bAPPS?\b|_APPS?|APP\.ZIP|PRESERVACAO'}
def ids(padrao):
    p = os.environ.get('PASTA_CAR', '').strip()
    if not p: return padrao
    m = re.search(r'folders/([\w-]+)', p); pid = m.group(1) if m else p
    import gdown
    lst = gdown.download_folder(id=pid, skip_download=True, quiet=True) or []
    out = {}
    for f in lst:
        nome = os.path.basename(getattr(f, 'path', '') or getattr(f, 'local_path', '')).upper()
        if not (nome.endswith('.ZIP') or nome.endswith('.GPKG')): continue   # ignora cópias incompletas (ex.: .gpkg-2)
        for t, rx in CHAVE.items():
            if t not in out and re.search(rx, nome): out[t] = f.id; print('  pasta:', t, '←', nome, flush=True); break
    falta = [t for t in TEMAS if t not in out]
    if falta: print('  ATENÇÃO – sem arquivo na pasta para', falta, '(usando o anterior)', flush=True)
    return {t: out.get(t, padrao[t]) for t in TEMAS}

def valido(z):
    """Arquivo baixado é um .zip de shapefiles (base antiga) ou um GeoPackage (geoservices do CAR)."""
    import zipfile
    if not os.path.exists(z): return False
    if zipfile.is_zipfile(z): return True
    with open(z, 'rb') as f: return f.read(16).startswith(b'SQLite format 3')
def fontes(z):
    """Caminhos que o pyogrio lê: o GeoPackage (renomeado para .gpkg, exigência do GDAL) ou cada .shp dentro do zip. Devolve [(caminho, opções do pyogrio)]."""
    import zipfile
    with open(z, 'rb') as f: sqlite = f.read(16).startswith(b'SQLite format 3')
    if sqlite:
        g = os.path.splitext(z)[0] + '.gpkg'
        if g != z: os.replace(z, g)
        import pyogrio
        cam = [str(n) for n, t in pyogrio.list_layers(g) if t]   # camada com geometria (ignora DICIONARIO)
        return [(g, {'layer': cam[0]} if cam else {})]
    with zipfile.ZipFile(z) as zf: return [(f'/vsizip/{z}/{i.filename}', {'encoding': 'ISO-8859-1'}) for i in zf.infolist() if i.filename.lower().endswith('.shp')]

# nomes de tema que mudaram no geoservices (dez/2026) → nome da base antiga (o Raio-X usa os nomes antigos)
ALIAS = {'Area com Declividade entre 25 e 45': 'Area de Uso Restrito para declividade de 25 a 45 graus',
         'Area Pantaneira': 'Area de Uso Restrito para regioes pantaneiras',
         'Area de Infraestrutura Publica': 'Infraestrutura Publica', 'Area de Utilidade Publica': 'Utilidade Publica',
         'Area do Entorno de Reservatorio de Energia': 'Entorno de Reservatorio para Abastecimento ou Geracao de Energia',
         'Reservatorio de Energia': 'Reservatorio para Abastecimento ou Geracao de Energia'}
# temas calculados pelo SICAR que o geoservices não publica: vêm da base anterior (zip antigo), só eles
DERIVADOS = r'^(APP Total|APP segundo art|Area de Preservacao Permanente em area (antropizada|consolidada|de Vegetacao))'
APPS_ANTERIOR = '18KF8eLSKrc7aN7TMyCgCodDG-o6D4o30'   # APPS.zip da base de 01/11/2026
def sem_acento(t):
    """Temas do GeoPackage vêm acentuados (UTF-8); a base antiga vinha sem acento – padroniza para a forma antiga."""
    import unicodedata
    if t is None: return None
    t = unicodedata.normalize('NFD', str(t)).encode('ascii', 'ignore').decode().strip()
    return ALIAS.get(t, t)
def com_complemento(arq):
    """Se a base nova é do geoservices (pasta nova), acrescenta a fonte APPS_ANTERIOR (só os temas DERIVADOS)."""
    if os.environ.get('PASTA_CAR', '').strip() and arq.get('APPS') != APPS_ANTERIOR: arq = {**arq, 'APPS_ANTERIOR': APPS_ANTERIOR}
    return arq

def apagar(z):
    for c in (z, os.path.splitext(z)[0] + '.gpkg'):
        if os.path.exists(c): os.remove(c)
