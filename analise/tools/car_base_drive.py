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
        if not nome.endswith('.ZIP'): continue
        for t, rx in CHAVE.items():
            if t not in out and re.search(rx, nome): out[t] = f.id; print('  pasta:', t, '←', nome, flush=True); break
    falta = [t for t in TEMAS if t not in out]
    if falta: print('  ATENÇÃO – sem arquivo na pasta para', falta, '(usando o anterior)', flush=True)
    return {t: out.get(t, padrao[t]) for t in TEMAS}
