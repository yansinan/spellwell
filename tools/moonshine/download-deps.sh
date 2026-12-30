#!/usr/bin/env bash
# 下载 Moonshine sidecar 的固定 Python wheel 到 tools/moonshine/wheels/（不提交）。
# 这样 Docker 构建不从容器网络下载大文件，镜像构建可离线、可重复。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="${ROOT}/wheels"
BASE="https://mirrors.aliyun.com/pypi"
mkdir -p "${OUT}"

files=(
  "packages/54/47/20993e0676642cf05273b6b2fed13076a5b4028156c938dd86136bb71797/moonshine_voice-0.1.6-py3-none-manylinux_2_34_x86_64.whl"
  "packages/75/a6/a0a304dc33b49145b21f4808d763822111e67d1c3a32b524a1baf947b6e1/platformdirs-4.9.6-py3-none-any.whl"
  "packages/eb/27/9db924cb0dbf22eade78d98fbae77790f9bf6bc729e6ab29aef9d68e4156/websockets-17.4-py3-none-any.whl"
)

for rel in "${files[@]}"; do
  name="$(basename "${rel}")"
  if [ -s "${OUT}/${name}" ]; then
    echo "已存在：${name}"
    continue
  fi
  echo "下载 ${name} ..."
  curl -fSL --retry 3 --retry-delay 2 -o "${OUT}/${name}" "${BASE}/${rel}"
done

echo "依赖已下载：${OUT}"
