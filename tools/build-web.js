'use strict';

/*
 * Genera public/app.html a partir de horas-movil-corregido.html.
 *
 * La idea es mantener una sola fuente de la interfaz: el HTML del APK.
 * Este script sustituye únicamente las funciones que en la versión web
 * hablan con el servidor (almacenamiento, backup y correo).
 */

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const ORIGEN = path.resolve(RAIZ, '..', 'horas-movil-corregido.html');
const DESTINO = path.join(RAIZ, 'public', 'app.html');
const SNIPPETS = path.join(__dirname, 'snippets');

function leerSnippet(nombre) {
  return fs.readFileSync(path.join(SNIPPETS, nombre), 'utf8').replace(/\r\n/g, '\n').trimEnd();
}

function reemplazar(texto, buscar, nuevo, etiqueta) {
  const partes = texto.split(buscar);
  if (partes.length !== 2) {
    throw new Error(`No se pudo aplicar "${etiqueta}": ${partes.length - 1} coincidencia(s).`);
  }
  return partes.join(nuevo);
}

function reemplazarFuncion(texto, nombre, cuerpo, etiqueta) {
  const regex = new RegExp('^    function ' + nombre + '\\([^)]*\\) \\{\\n[\\s\\S]*?^    \\}\\n', 'm');
  if (!regex.test(texto)) {
    throw new Error(`No se encontró la función ${nombre} (${etiqueta}).`);
  }
  return texto.replace(regex, leerSnippet(cuerpo) + '\n');
}

let html = fs.readFileSync(ORIGEN, 'utf8').replace(/\r\n/g, '\n');

if (!fs.existsSync(ORIGEN)) {
  throw new Error('No existe el HTML de origen: ' + ORIGEN);
}

// 1. Marcadores que el servidor rellena con los datos y el usuario de la sesión.
html = reemplazar(
  html,
  '  <script>\n    const CLAVE',
  '  <script>\n' +
    '    window.__HORAS_DATOS__ = /*__DATOS__*/null;\n' +
    '    window.__HORAS_USUARIO__ = /*__USUARIO__*/null;\n' +
    '    const CLAVE',
  'marcadores de datos'
);

// 2. Almacenamiento: de localStorage a la API del servidor.
html = reemplazarFuncion(html, 'cargar', 'cargar.js', 'cargar');
html = reemplazarFuncion(html, 'persistir', 'persistir.js', 'persistir');
html = reemplazarFuncion(html, 'cargarLista', 'cargar-lista.js', 'cargarLista');
html = reemplazarFuncion(html, 'persistirListas', 'persistir-listas.js', 'persistirListas');

html = reemplazar(
  html,
  `      registros = [];

      try {
        localStorage.removeItem(CLAVE);
      } catch (error) {
        mostrarMensajePrincipal('No se pudieron borrar los registros del navegador.', 'error');
        return;
      }`,
  `      registros = [];
      persistir();`,
  'borrar registros'
);

// 3. Backup: además del fichero local, se guarda una copia en el servidor.
html = reemplazarFuncion(html, 'hacerBackup', 'hacer-backup.js', 'hacerBackup');

// 4. Correo: se envía desde el servidor si está configurado; si no, mailto.
html = reemplazarFuncion(html, 'prepararCorreoNavegador', 'correo.js', 'correo');

html = reemplazar(
  html,
  `    archivoPdfCorreo.addEventListener('change', () => {
      const pdf = archivoPdfCorreo.files && archivoPdfCorreo.files[0];
      if (!pdf) return;
      if (!/\\.pdf$/i.test(pdf.name)) {
        archivoPdfCorreo.value = '';
        mostrarMensajePrincipal('Selecciona un fichero PDF.', 'error');
        return;
      }
      archivoExcelCorreo.click();
    });
    archivoExcelCorreo.addEventListener('change', () => {
      const excel = archivoExcelCorreo.files && archivoExcelCorreo.files[0];
      archivoPdfCorreo.value = '';
      archivoExcelCorreo.value = '';
      if (!excel) return;
      if (!/\\.xlsx$/i.test(excel.name)) {
        mostrarMensajePrincipal('Selecciona un fichero Excel .xlsx.', 'error');
        return;
      }
      prepararCorreoNavegador();
    });`,
  `    archivoPdfCorreo.addEventListener('change', () => {
      const pdf = archivoPdfCorreo.files && archivoPdfCorreo.files[0];
      if (!pdf) return;
      if (!/\\.pdf$/i.test(pdf.name)) {
        archivoPdfCorreo.value = '';
        mostrarMensajePrincipal('Selecciona un fichero PDF.', 'error');
        return;
      }
      archivoExcelCorreo.click();
    });
    archivoExcelCorreo.addEventListener('change', () => {
      const excel = archivoExcelCorreo.files && archivoExcelCorreo.files[0];
      const pdf = archivoPdfCorreo.files && archivoPdfCorreo.files[0];
      archivoPdfCorreo.value = '';
      archivoExcelCorreo.value = '';
      if (!excel) return;
      if (!/\\.xlsx$/i.test(excel.name)) {
        mostrarMensajePrincipal('Selecciona un fichero Excel .xlsx.', 'error');
        return;
      }
      if (!pdf) {
        mostrarMensajePrincipal('Selecciona primero el PDF y despu&eacute;s el Excel.', 'error');
        return;
      }
      enviarCorreoConAdjuntos(pdf, excel);
    });`,
  'listeners de correo'
);

// 5. La plantilla de Excel se descarga del servidor (no se pide al usuario).
html = reemplazar(
  html,
  `    async function exportarExcelHoras(evento) {
      const archivo = evento.target.files && evento.target.files[0];
      evento.target.value = '';
      if (!archivo) return;`,
  `    async function exportarExcelHoras(evento) {
      let archivo = evento && evento.target && evento.target.files ? evento.target.files[0] : null;
      if (evento && evento.target) evento.target.value = '';
      if (!archivo) {
        try {
          const respuesta = await fetch('/plantilla.xlsx');
          if (!respuesta.ok) throw new Error('No se pudo descargar la plantilla.');
          const blob = await respuesta.blob();
          archivo = new File([blob], 'Control de horas - 2026.xlsx', {
            type: blob.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          });
        } catch (error) {
          mostrarMensajePrincipal('No se pudo cargar la plantilla del servidor: ' + (error.message || 'error'), 'error');
          return;
        }
      }`,
  'plantilla desde el servidor'
);

html = reemplazar(
  html,
  `      accionExportacion = 'excel';
      archivoExcel.click();`,
  `      accionExportacion = 'excel';
      exportarExcelHoras(null);`,
  'crear Excel'
);

html = reemplazar(
  html,
  `      accionExportacion = 'pdf';
      archivoExcel.click();`,
  `      accionExportacion = 'pdf';
      exportarExcelHoras(null);`,
  'crear PDF'
);

// 6. Pie de página: usuario de la sesión y enlace de administración.
html = reemplazar(
  html,
  `    .version {
      margin: 18px 0 0;
      text-align: right;
      color: #000000;
      font-size: 0.78rem;
      font-weight: 700;
    }`,
  `    .version {
      margin: 18px 0 0;
      text-align: right;
      color: #000000;
      font-size: 0.78rem;
      font-weight: 700;
    }

    .sesion {
      margin: 6px 0 0;
      text-align: right;
      color: #34445f;
      font-size: 0.78rem;
    }

    .sesion a { color: #1f5fbf; }`,
  'estilos de sesión'
);

html = reemplazar(
  html,
  '      <p class="version">Ver: 1.1 - By BJC</p>',
  `      <p class="version">Ver: 1.1 - By BJC</p>
      <p class="sesion">
        Sesi&oacute;n: <strong id="usuarioSesion"></strong>
        &middot; <a href="/logout">Cerrar sesi&oacute;n</a>
        <span id="enlaceAdmin" hidden> &middot; <a href="/admin">Usuarios</a></span>
      </p>`,
  'pie de sesión'
);

// 7. Mostrar el usuario al cargar la página.
html = html.replace(/<\/script>\s*<\/body>/, leerSnippet('sesion.js') + '\n  </script>\n</body>');

// 8. Comprobaciones finales.
if (html.includes('localStorage')) {
  throw new Error('Todavía quedan referencias a localStorage en el HTML generado.');
}
if (!html.includes('window.__HORAS_DATOS__ = /*__DATOS__*/null')) {
  throw new Error('No se insertaron los marcadores de datos.');
}
if (!html.includes('enviarCorreoConAdjuntos')) {
  throw new Error('No se insertó el envío de correo por el servidor.');
}

fs.mkdirSync(path.dirname(DESTINO), { recursive: true });
fs.writeFileSync(DESTINO, html, 'utf8');

console.log('Generado: ' + DESTINO);
console.log('Tamaño: ' + Buffer.byteLength(html, 'utf8') + ' bytes');
