# Registro de horas online

Versión cliente-servidor de la aplicación de registro de entradas y salidas.
La interfaz es la misma que la del APK; los datos se guardan en el servidor y
cada usuario ve únicamente los suyos.

## Cómo funciona

```
Navegador (móvil o PC)
        │  HTTPS
        ▼
Servidor Node.js  ──►  data/usuarios/<id>.json   (registros y listas)
        │          ──►  data/backups/<id>/*.bkp  (copias del botón Backup)
        │          ──►  correo SMTP (opcional)
        ▼
public/app.html (interfaz)
```

- El Excel y el PDF se siguen generando en el navegador, con el mismo código
  que el APK. El servidor solo entrega la plantilla y guarda los datos.
- La sesión se guarda en una cookie `HttpOnly` firmada. La contraseña se
  almacena con `scrypt`.
- Cada usuario tiene su propio fichero de registros y sus propias listas.

## Requisitos

- Node.js 20 o superior (probado con Node 26).
- No hace falta base de datos ni instalar nada más aparte de las dependencias
  de `package.json`.

## Puesta en marcha en este PC

```powershell
cd horas-movil-web
npm install
npm start
```

Abre <http://127.0.0.1:3000>. La primera vez te pedirá crear la cuenta de
administrador. Después, en **Usuarios** (abajo en la pantalla principal) puedes
crear una cuenta para cada persona.

Para parar el servidor: `Ctrl+C` en la ventana donde está arrancado.

### Configuración con fichero .env

```powershell
Copy-Item .env.example .env
notepad .env
npm run start:env
```

Opciones principales:

| Variable | Para qué sirve |
| --- | --- |
| `HOST` | `127.0.0.1` solo este PC; `0.0.0.0` para aceptar conexiones de la red |
| `PORT` | Puerto HTTP (por defecto 3000) |
| `COOKIE_SECURE` | `1` obliga a HTTPS; `0` permite HTTP local |
| `TRUST_PROXY` | `1` si hay un proxy delante (Caddy, Nginx) |
| `DATA_DIR` | Carpeta de datos fuera del proyecto |
| `SMTP_*` | Envío automático de correo |
| `CORREO_PARA` / `CORREO_CC` | Destinatarios del informe |

## Uso diario

- **Ingresar valores**: alta de registros.
- **Modificar desplegables**: listas de puertos, terminales, barcos, etc.
- **Borrar registros**: vacía los registros del usuario (conserva las listas).
- **Hacer backup**: descarga `horas.bkp` y guarda además una copia en el
  servidor (`data/backups/<usuario>/`).
- **Restaurar backup**: carga un `horas.bkp` desde el dispositivo.
- **Exportación y reporte**: CSV, Excel rellenado, PDF y correo.

Cada usuario debe restaurar su propio `horas.bkp` la primera vez si viene del
APK. Los datos del APK y los de la web son independientes.

## Correo automático

Sin configurar SMTP, al pulsar **Reporta via mail** la app descarga los
adjuntos y abre el correo del dispositivo para que los añadas a mano.

Para que el servidor envíe el correo con los dos adjuntos:

1. Rellena `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` y `SMTP_FROM`
   en `.env`.
2. Arranca con `npm run start:env`.
3. Comprueba en la consola de arranque que aparece
   `Correo automático: configurado`.

Nota: algunas cuentas de Microsoft 365 tienen desactivado el envío SMTP con
contraseña. En ese caso hay que pedir a informática una contraseña de
aplicación o usar Microsoft Graph. Mientras tanto, la app sigue funcionando
con el correo manual.

## Publicarlo en Internet

El servidor no implementa HTTPS por sí mismo. Lo habitual es ponerlo detrás de
un proxy con certificado (Caddy es el más sencillo):

```
horas.tudominio.com {
    reverse_proxy 127.0.0.1:3000
}
```

En `.env`:

```
HOST=127.0.0.1
COOKIE_SECURE=1
TRUST_PROXY=1
```

Para un servidor Linux, un servicio `systemd` o `pm2` que ejecute
`npm start` y se reinicie solo. En Windows, el Programador de tareas o NSSM.

Aspectos importantes antes de publicar:

- Cambia la contraseña inicial desde **Usuarios**.
- Sirve siempre por HTTPS.
- Copia periódicamente la carpeta `data/` (registros, usuarios y backups).
- La carpeta `data/` contiene datos personales: limita quién puede leerla.
- Si vas a usar varios administradores, crea más de uno para no quedarte
  bloqueado.

## Actualizar la interfaz

La fuente de la interfaz sigue siendo
`..\horas-movil-corregido.html` (el mismo fichero del APK). Después de
cambiarlo:

```powershell
npm run build:web
```

Eso regenera `public/app.html` sustituyendo solo el almacenamiento, el backup y
el correo. El servidor lee `app.html` en cada petición, así que no hace falta
reiniciarlo para ver cambios de HTML/CSS/JS.

## Estructura

```
horas-movil-web/
  server.js              servidor HTTP y API
  lib/almacen.js         usuarios, datos y backups en disco
  lib/sesion.js          cookies firmadas
  public/app.html        interfaz web (generada)
  public/login.html      acceso
  public/setup.html      primera configuración
  public/admin.html      gestión de usuarios
  public/Control de horas - 2026.xlsx
  tools/build-web.js     genera app.html desde el HTML original
  tools/snippets/        funciones web que se injertan en app.html
  data/                  datos (no se versiona)
```

## Limitaciones conocidas

- No hay modo sin conexión: si no hay red, no se pueden guardar cambios.
- No hay recuperación de contraseña por correo; un administrador la cambia
  desde **Usuarios**.
- El backup del servidor se guarda al pulsar **Hacer backup**; no hay copia
  automática programada (se puede añadir con una tarea del sistema que copie
  `data/`).
- La restauración desde la copia del servidor se hace descargando
  `/api/backup/ultima` o copiando el fichero de `data/backups/`.
