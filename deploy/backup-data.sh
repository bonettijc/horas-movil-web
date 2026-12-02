#!/usr/bin/env bash
set -euo pipefail

# Copia de seguridad de la carpeta data/ (usuarios, registros, backups).
# Uso:
#   bash deploy/backup-data.sh /ruta/destino

DESTINO="${1:-$HOME/backups-horas}"
ORIGEN="$(cd "$(dirname "$0")/.." && pwd)/data"
FECHA="$(date +%Y%m%d-%H%M%S)"
ARCHIVO="${DESTINO}/horas-data-${FECHA}.tar.gz"

mkdir -p "$DESTINO"
tar -czf "$ARCHIVO" -C "$(dirname "$ORIGEN")" "$(basename "$ORIGEN")"

# Conservar las últimas 30 copias
ls -1t "$DESTINO"/horas-data-*.tar.gz 2>/dev/null | tail -n +31 | xargs -r rm -f

echo "Copia creada: $ARCHIVO"
