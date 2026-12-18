# Baixa mosaicos de imagem de satélite (Esri World Imagery) para janelas em EPSG:3857 – uso: tools/imagem_janelas.py <saida>
import sys, os, io, json, math, subprocess, urllib.request
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'pillow'], check=True)
from PIL import Image
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
JAN = {"Mapa_Ponto1.png": [-5677947.170539738, -2688245.453085844, -5677129.58293875, -2687427.8654848565], "Mapa_Ponto2.png": [-5677375.64155864, -2689087.138425404, -5674050.38921928, -2685761.886086045], "Mapa_Pontos3e4.png": [-5676946.540454807, -2686010.8005132186, -5676183.564555028, -2685247.8246134403], "Mapa_Ponto5.png": [-5678924.127421688, -2685046.1270743995, -5676900.9275494125, -2683022.9272021246], "Mapa_Ponto6.png": [-5688822.9195304215, -2679172.7734650145, -5688060.261324156, -2678410.11525875]}
R = 20037508.342789244
def tile(z, x, y):
    u = f'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
    for _ in range(4):
        try: return Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30).read())).convert('RGB')
        except Exception as e: err = e
    print('falhou', u, err); return Image.new('RGB', (256, 256), (40, 40, 40))
meta = {}
for nome, (x0, y0, x1, y1) in JAN.items():
    z = 18
    while z > 12 and (x1 - x0) / (2 * R / 2 ** z / 256) > 2400: z -= 1
    n = 2 ** z; t = 2 * R / n
    tx0, tx1 = int((x0 + R) // t), int((x1 + R) // t); ty0, ty1 = int((R - y1) // t), int((R - y0) // t)
    im = Image.new('RGB', ((tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256))
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1): im.paste(tile(z, tx, ty), ((tx - tx0) * 256, (ty - ty0) * 256))
    arq = nome.replace('.png', '.jpg'); im.save(f'{OUT}/{arq}', quality=90)
    meta[nome] = {'arquivo': arq, 'z': z, 'extent': [tx0 * t - R, (tx1 + 1) * t - R, R - (ty1 + 1) * t, R - ty0 * t]}
    print(nome, z, im.size)
json.dump(meta, open(f'{OUT}/meta.json', 'w'), indent=1)
