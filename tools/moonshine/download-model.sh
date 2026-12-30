#!/usr/bin/env bash
# 下载 Moonshine English tiny-streaming + spelling 模型到 tools/moonshine/models/（不提交）。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ARCH="${MOONSHINE_MODEL_ARCH:-small-streaming}"
case "${ARCH}" in
  tiny-streaming) MODEL_NAME="tiny-streaming-en"; DEFAULT_BASE="https://download.moonshine.ai/model/tiny-streaming-en/quantized_26_11_02" ;;
  small-streaming) MODEL_NAME="small-streaming-en"; DEFAULT_BASE="https://download.moonshine.ai/model/small-streaming-en/quantized_26_11_02" ;;
  medium-streaming) MODEL_NAME="medium-streaming-en"; DEFAULT_BASE="https://download.moonshine.ai/model/medium-streaming-en/quantized_26_11_02" ;;
  *) echo "不支持的 MOONSHINE_MODEL_ARCH: ${ARCH}" >&2; exit 1 ;;
esac
BASE_URL="${MOONSHINE_MODEL_URL:-${DEFAULT_BASE}}"
OUT="${ROOT}/models/${MODEL_NAME}"

mkdir -p "${OUT}"
files=(
  adapter.ort
  cross_kv.ort
  decoder_kv.ort
  encoder.ort
  frontend.model.ort
  frontend.weights.ort
  streaming_config.json
  tokenizer.bin
)
for name in "${files[@]}"; do
  if [ -s "${OUT}/${name}" ]; then
    echo "已存在：${name}"
    continue
  fi
  echo "下载 ${name} ..."
  curl -fSL --retry 3 --retry-delay 2 -A "Mozilla/5.0" -o "${OUT}/${name}" "${BASE_URL}/${name}"
done

SPELLING_URL="${MOONSHINE_SPELLING_URL:-https://download.moonshine.ai/model/spelling-en}"
for name in spelling_cnn.ort spelling_cnn_meta.json; do
  if [ -s "${OUT}/${name}" ]; then
    echo "已存在：${name}"
    continue
  fi
  echo "下载 ${name} ..."
  curl -fSL --retry 3 --retry-delay 2 -A "Mozilla/5.0" -o "${OUT}/${name}" "${SPELLING_URL}/${name}"
done

echo "模型已下载：${OUT}"
