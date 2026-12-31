#!/bin/sh
# Descarga la última versión de YGJSON y comprueba las huellas.
set -e
mkdir -p "$1"; cd "$1"
for f in AllCards.json AllPrintings.json SHA256SUMS; do
  curl -fsSL -o "$f" "https://github.com/ArthurG-data/ygjson/releases/latest/download/$f"
done
sha256sum -c SHA256SUMS --ignore-missing
