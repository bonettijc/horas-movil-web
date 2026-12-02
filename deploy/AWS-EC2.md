# Despliegue en AWS EC2

Guía para publicar `horas-movil-web` en una instancia **EC2 Ubuntu**. Funciona
igual en el Free Tier de AWS (cuando aplica) que en una instancia de pago.

## 0. Qué vas a necesitar

- Cuenta de AWS.
- Un par de claves SSH (`.pem`) para acceder a la instancia.
- Un dominio/subdominio apuntando a la IP pública de la EC2 si quieres HTTPS
  automático con Caddy. Sin dominio, solo podrás probar por IP/HTTP.

## 1. Crear la instancia EC2

En la consola AWS: **EC2 > Instances > Launch instance**.

Configuración recomendada:

- **Name**: `horas-movil`
- **AMI**: Ubuntu Server 22.04 LTS o 24.04 LTS (64-bit, x86)
- **Instance type**: `t2.micro` o `t3.micro` (Free Tier elegible según tu cuenta)
- **Key pair**: crea o selecciona uno; descarga el `.pem`
- **Network settings / Security Group**: crea uno nuevo y permite:
  - SSH (22) desde **tu IP** (no desde `0.0.0.0/0` si puedes evitarlo)
  - HTTP (80) desde `0.0.0.0/0`
  - HTTPS (443) desde `0.0.0.0/0`
- **Storage**: 8–20 GB gp3 es suficiente para empezar. Los datos de la app van
  en `data/` dentro de ese disco.

Lanza la instancia y anota la **IP pública** (o asigna una Elastic IP si
quieres que no cambie al reiniciar).

## 2. Conectarte por SSH

En PowerShell (ajusta ruta e IP):

```powershell
ssh -i C:\ruta\horas.pem ubuntu@IP_PUBLICA_EC2
```

Si Windows se queja de permisos del `.pem`, en Propiedades > Seguridad deja
solo tu usuario con lectura.

## 3. Subir la aplicación

Desde tu PC, en la carpeta donde está el proyecto:

```powershell
scp -i C:\ruta\horas.pem -r "C:\Users\Jean\Documents\Proyecto predeterminado\horas-movil-web" ubuntu@IP_PUBLICA_EC2:~/horas-movil-web
```

Luego en la EC2, elimina `node_modules` si se copió (Docker lo reconstruye):

```bash
rm -rf ~/horas-movil-web/node_modules
```

## 4. Instalar y arrancar

En la EC2:

```bash
cd ~/horas-movil-web
bash deploy/instalar-aws.sh horas.tudominio.com
```

Sin dominio (solo prueba interna):

```bash
bash deploy/instalar-aws.sh
```

El script instala Docker, configura UFW, crea `.env`, levanta la app con Docker
Compose y, si le pasas dominio, instala Caddy con HTTPS automático.

## 5. Primera entrada

- Con dominio: abre `https://horas.tudominio.com`
- Sin dominio (si abriste el 3000 temporalmente en el Security Group): `http://IP_PUBLICA_EC2:3000`

La primera vez verás `/setup` para crear el usuario administrador.

## 6. Correo automático (opcional)

```bash
cd ~/horas-movil-web
nano .env
# rellena SMTP_* y CORREO_*
docker compose up -d --build
```

## 7. Copias de seguridad

Los datos están en `~/horas-movil-web/data/`.

```bash
bash deploy/backup-data.sh ~/backups-horas
```

Cron diario (2:30):

```bash
crontab -e
# añade:
30 2 * * * cd /home/ubuntu/horas-movil-web && bash deploy/backup-data.sh /home/ubuntu/backups-horas >> /home/ubuntu/backups-horas/backup.log 2>&1
```

Descarga periódicamente una copia fuera de AWS.

## 8. Actualizar

Copia el código nuevo (sin `data/` ni `.env`) y en la EC2:

```bash
cd ~/horas-movil-web
docker compose up -d --build
```

## Comandos útiles

```bash
docker compose ps
docker compose logs -f --tail=100
docker compose restart
docker compose down
docker compose up -d --build
```

## Problemas frecuentes

- **No carga desde Internet**: revisa el Security Group de EC2 (80/443), UFW
  (`sudo ufw status`) y que el dominio apunte a la IP pública.
- **La IP cambia al reiniciar**: asigna una **Elastic IP** en EC2 y asóciala a
  la instancia.
- **Caddy no obtiene certificado**: el dominio debe apuntar a la IP pública y
  los puertos 80/443 deben estar abiertos antes de ejecutar el script.
- **Perdí la clave SSH**: usa EC2 Instance Connect / SSM si está configurado,
  o recupera desde snapshot del volumen; evita depender de un solo acceso.
- **El disco se llena**: revisa `data/backups` y el tamaño de `data/`; puedes
  ampliar el volumen EBS desde AWS y luego extender el filesystem en Ubuntu.
