#!/usr/bin/env bash
set -euo pipefail

# Instalación inicial en Ubuntu (AWS EC2).
# Ejecutar como usuario con sudo:
#   bash deploy/instalar-aws.sh
#   bash deploy/instalar-aws.sh horas.tudominio.com

DOMINIO="${1:-}"

echo "==> Actualizando paquetes"
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg ufw git

echo "==> Instalando Docker"
if ! command -v docker >/dev/null 2>&1; then
  sudo install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  sudo chmod a+r /etc/apt/keyrings/docker.gpg
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

sudo systemctl enable --now docker
sudo usermod -aG docker "$USER" || true

echo "==> Firewall del sistema (UFW)"
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

echo "==> Preparando .env"
if [ ! -f .env ]; then
  cp .env.example .env
  sed -i 's/^HOST=.*/HOST=0.0.0.0/' .env
  sed -i 's/^COOKIE_SECURE=.*/COOKIE_SECURE=1/' .env
  sed -i 's/^TRUST_PROXY=.*/TRUST_PROXY=1/' .env
  echo "   Se ha creado .env. Revísalo antes de publicar."
fi

mkdir -p data

echo "==> Arrancando la aplicación"
sudo docker compose up -d --build

if [ -n "$DOMINIO" ]; then
  echo "==> Instalando Caddy para HTTPS"
  sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y caddy

  sudo tee /etc/caddy/Caddyfile >/dev/null <<CADDY
${DOMINIO} {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
CADDY
  sudo systemctl reload caddy
  echo "==> Listo. Abre https://${DOMINIO}"
else
  echo "==> App arrancada en http://IP_PUBLICA_EC2:3000 (solo para prueba interna)."
  echo "   Para HTTPS, vuelve a ejecutar: bash deploy/instalar-aws.sh horas.tudominio.com"
fi

echo "==> IMPORTANTE: abre también los puertos 80/443 en el Security Group de EC2."
