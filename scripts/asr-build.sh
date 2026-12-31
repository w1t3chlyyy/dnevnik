#!/bin/bash
set -eu
[ "$(uname -sm)" = "Linux x86_64" ] || exit 0
mkdir -p asr-runtime
cd asr-runtime
archive() {
  curl -fsSL --retry 2 --max-time 90 "$1" -o download.zip
  echo "$2  download.zip" | sha256sum -c -
  unzip -oq download.zip "$3"
  unlink download.zip
}
archive "https://files.pythonhosted.org/packages/fc/ca/83398cfcd557360a3d7b2d732aee1c5f6999f68618d1645f38d53e14c9ff/vosk-0.3.45-py3-none-manylinux_2_12_x86_64.manylinux2010_x86_64.whl" 25e025093c4399d7278f543568ed8cc5460ac3a4bf48c23673ace1e25d26619f vosk/libvosk.so
archive https://alphacephei.com/vosk/models/vosk-model-small-ru-0.22.zip 961d5ff98a17f4aa6de69864d0aa71fa5bac682301d2b5d17a3f24c5c99a46d4 'vosk-model-small-ru-0.22/*'
gcc ../scripts/asr.c -Lvosk -lvosk -Wl,-rpath,'$ORIGIN/vosk' -o recognize
./recognize </dev/null
