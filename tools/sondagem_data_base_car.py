import subprocess, sys; subprocess.run([sys.executable, "-m", "pip", "install", "-q", "gdown"])
import gdown, zipfile
for nome, fid in [('USO_RESTRITO', '1Zu0pA1pEJ5kYXh2NtzByu-oO6VTqInNx'), ('SERVIDAO_ADMINISTRATIVA', '1PBd6qQyca2fyi1kVAMTNlXk3tVg5RAXg')]:
    z = f'/tmp/{nome}.zip'; gdown.download(id=fid, output=z, quiet=True)
    for i in zipfile.ZipFile(z).infolist()[:6]: print(nome, i.filename, i.date_time, i.file_size)
