#!/usr/bin/env bash
set -euo pipefail

# 下载到 tools/vosk/models/（目录已在 .gitignore 中忽略）。
# 默认官方源；网络慢时可用 VOSK_MODEL_URL 指向可信镜像。
ROOT="$(cd "$(dirname "$0")" && pwd)"
MODELS="$ROOT/models"
NAME="vosk-model-small-en-us-0.15"
URL="${VOSK_MODEL_URL:-https://alphacephei.com/vosk/models/${NAME}.zip}"

mkdir -p "$MODELS"
if [ -d "$MODELS/$NAME" ]; then
  echo "model already exists: $MODELS/$NAME"
  exit 0
fi
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -fSL --retry 3 -o "$TMP/model.zip" "$URL"
unzip -q "$TMP/model.zip" -d "$MODELS"
echo "model ready: $MODELS/$NAME"
