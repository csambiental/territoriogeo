import subprocess, sys; subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'gdown', 'pyogrio'])
import gdown, pyogrio
z = '/tmp/ur.gpkg'; gdown.download(id='1tKqUlH81nxMtRF0uWCELqQ7Av_rzjVkS', output=z, quiet=True)
print(pyogrio.list_layers(z)); inf = pyogrio.read_info(z); print(inf['fields'], inf['features'], inf['crs'], inf['geometry_type'], inf.get('encoding'))
df = pyogrio.read_dataframe(z, max_features=3); print(df.drop(columns='geometry').to_dict('records'))
sys.path.insert(0, 'analise/tools'); import os; os.environ['PASTA_CAR'] = '1jnBYo6LpjOzOxmVms84Km1W9l-MBUOqN'
from car_base_drive import ids; print(ids({t: 'x' for t in ['USO_RESTRITO','AREA_POUSIO','SERVIDAO_ADMINISTRATIVA','RESERVA_LEGAL','AREA_CONSOLIDADA','VEGETACAO_NATIVA','HIDROGRAFIA','APPS']}))
