# Despliegue en Oracle Cloud Always Free

Esta guía deja la app funcionando en una VM gratuita de Oracle Cloud, con HTTPS
y datos persistentes en `data/`.

## 0. Qué vas a necesitar

- Una cuenta de Oracle Cloud.
- Un dominio o subdominio (ej. `horas.tudominio.com`) apuntando a la IP pública
  de la VM. **Sin dominio no hay HTTPS automático con Caddy**. Para una prueba
  interna puedes usar solo la IP, pero no es recomendable para Internet.
- Acceso SSH a la VM.

## 1. Crear la VM (Always Free)

En la consola de Oracle Cloud:

1. **Compute > Instances > Create instance**.
2. Imagen: **Ubuntu 22.04** o **24.04** (recomendado).
3. Shape: **VM.Standard.E2.1.Micro** (Always Free) o Ampere A1 si hay
   disponibilidad gratuita en tu cuenta.
4. Red: asigna IP pública.
5. Sube tu clave SSH pública.
6. Crea la instancia y anota la IP pública.

## 2. Abrir puertos en Oracle Cloud (VCN)

Además del firewall de Ubuntu, Oracle bloquea por defecto. En la VCN/subred de
la instancia, edita la **Security List** o NSG y permite entrada:

| Puerto | Origen | Uso |
|---:|---|---|
| 22 | Tu IP / 0.0.0.0/0 | SSH |
| 80 | 0.0.0.0/0 | HTTP (validación Let's Encrypt) |
| 443 | 0.0.0.0/0 | HTTPS |

## 3. Subir la aplicación a la VM

Desde tu PC (PowerShell), en la carpeta del proyecto:

```powershell
# Opción A: copiar por SCP (ajusta usuario, IP y ruta de la clave)
scp -i C:\ruta\clave.key -r "C:\Users\Jean\Documents\Proyecto predeterminado\horas-movil-web" ubuntu@IP_PUBLICA:~/horas-movil-web
```

También puedes subirlo a un repositorio Git privado y hacer `git clone` en la
VM. No subas la carpeta `data/` ni `.env` a repositorios públicos.

## 4. Instalar y arrancar

Conéctate por SSH:

```bash
ssh -i /ruta/clave.key ubuntu@IP_PUBLICA
cd ~/horas-movil-web
bash deploy/instalar-oracle.sh horas.tudominio.com
```

El script instala Docker, Caddy, abre UFW, crea `.env` si no existe, levanta la
app y configura HTTPS.

Si aún no tienes dominio, ejecuta sin el dominio:

```bash
bash deploy/instalar-oracle.sh
```

La app quedará en `http://IP_PUBLICA:3000` (tendrás que abrir también el 3000
en la Security List solo para esa prueba; ciérralo después).

## 5. Primera entrada

Abre `https://horas.tudominio.com`. La primera vez verás la pantalla de
configuración inicial: crea el usuario administrador.

Después, desde **Usuarios** (en la pantalla principal), crea las cuentas del
resto de personas. Cada una verá solo sus propios registros.

## 6. Configurar correo (opcional)

Edita `.env` en la VM:

```bash
nano .env
```

Rellena `SMTP_*` y `CORREO_*`. Luego reinicia:

```bash
docker compose up -d --build
```

## 7. Copias de seguridad

Los datos importantes están en `data/`. Haz copia periódica:

```bash
bash deploy/backup-data.sh ~/backups-horas
```

Para automatizarlo cada día a las 2:30:

```bash
crontab -e
# añade:
30 2 * * * cd /home/ubuntu/horas-movil-web && bash deploy/backup-data.sh /home/ubuntu/backups-horas >> /home/ubuntu/backups-horas/backup.log 2>&1
```

Guarda también alguna copia fuera del servidor (tu PC, otro disco, etc.).

## 8. Actualizar la aplicación

Cuando cambies el código en tu PC, vuelve a copiar la carpeta (sin `data/`) y
ejecuta:

```bash
cd ~/horas-movil-web
docker compose up -d --build
```

La carpeta `data/` está montada como volumen: no se borra al reconstruir.

## Comandos útiles

```bash
docker compose ps                  # estado
docker compose logs -f --tail=100  # logs
docker compose restart             # reiniciar
docker compose down                # parar
docker compose up -d --build       # reconstruir y arrancar
```

## Problemas frecuentes

- **No carga desde Internet**: revisa Security List de Oracle (80/443), UFW
  (`sudo ufw status`) y que el dominio apunte a la IP pública.
- **Caddy no saca certificado**: el dominio debe resolver a la IP pública y el
  puerto 80 debe estar abierto antes de arrancar Caddy.
- **He perdido la contraseña**: un administrador puede cambiarla desde
  **Usuarios**. Si se perdió el único administrador, hay que intervenir en
  `data/usuarios.json` desde el servidor (puedo prepararte un script si pasa).
- **Quiero mover el servidor**: copia toda la carpeta `data/` y el `.env`.
