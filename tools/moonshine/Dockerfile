# SpellWell Moonshine 字母口述实验 sidecar。
# 镜像只装 Python 依赖；server.py 与模型由 compose 只读挂载，改代码无需重建。
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# 镜像只装依赖：wheel 由宿主 download-deps.sh 预下载到 tools/moonshine/wheels/，
# 构建不依赖容器网络和 pip 解析。
COPY wheels/ /tmp/wheels/
RUN python - <<'PY'
import glob
import os
import sysconfig
import zipfile

site = sysconfig.get_paths()["purelib"]
for path in sorted(glob.glob("/tmp/wheels/*.whl")):
    print("install", os.path.basename(path), flush=True)
    with zipfile.ZipFile(path) as archive:
        archive.extractall(site)
PY
RUN rm -rf /tmp/wheels

WORKDIR /app
EXPOSE 8768

RUN useradd --uid 10001 --create-home --shell /usr/sbin/nologin app
USER app

CMD ["python", "/app/src/server.py"]
