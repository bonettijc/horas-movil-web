'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const almacen = require('./lib/almacen');
const sesion = require('./lib/sesion');

const RAIZ = __dirname;
const PUBLICO = path.join(RAIZ, 'public');
const PUERTO = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const LIMITE_CUERPO = 30 * 1024 * 1024;

const CORREO_PARA = process.env.CORREO_PARA || 'JuanJesus.Gonzalez@amspecgroup.com';
const CORREO_CC = (process.env.CORREO_CC ||
  'HR.Iberia@amspecgroup.com,Javier.Moreno@amspecgroup.com,Gelson.Godoy@amspecgroup.com')
  .split(',').map(item => item.trim()).filter(Boolean);
const SMTP = {
  host: process.env.SMTP_HOST || '',
  port: Number(process.env.SMTP_PORT) || 587,
  secure: String(process.env.SMTP_SECURE || '') === '1' || Number(process.env.SMTP_PORT) === 465,
  user: process.env.SMTP_USER || '',
  pass: process.env.SMTP_PASS || '',
  from: process.env.SMTP_FROM || process.env.SMTP_USER || ''
};

const intentos = new Map();
const VENTANA_INTENTOS = 15 * 60 * 1000;
const MAX_INTENTOS = 10;

function ipDe(req) {
  if (process.env.TRUST_PROXY === '1') {
    const reenviada = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (reenviada) return reenviada;
  }
  return req.socket.remoteAddress || 'desconocida';
}

function limitarIntentos(req) {
  const clave = ipDe(req);
  const ahora = Date.now();
  let registro = intentos.get(clave);
  if (!registro || registro.expira < ahora) {
    registro = { cuenta: 0, expira: ahora + VENTANA_INTENTOS };
    intentos.set(clave, registro);
  }
  registro.cuenta += 1;
  return registro.cuenta <= MAX_INTENTOS;
}

function limpiarIntentos() {
  const ahora = Date.now();
  for (const [clave, registro] of intentos.entries()) {
    if (registro.expira < ahora) intentos.delete(clave);
  }
}

setInterval(limpiarIntentos, 5 * 60 * 1000).unref();

function cabecerasSeguridad(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
    "script-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'");
}

function enviar(res, estado, tipo, cuerpo, extra = {}) {
  cabecerasSeguridad(res);
  res.writeHead(estado, { 'Content-Type': tipo, 'Cache-Control': 'no-store', ...extra });
  res.end(cuerpo);
}

function enviarJSON(res, estado, datos) {
  enviar(res, estado, 'application/json; charset=utf-8', JSON.stringify(datos));
}

function enviarHTML(res, html) {
  enviar(res, 200, 'text/html; charset=utf-8', html);
}

function redirigir(res, destino) {
  cabecerasSeguridad(res);
  res.writeHead(302, { Location: destino, 'Cache-Control': 'no-store' });
  res.end();
}

function leerCuerpo(req) {
  return new Promise((resolver, rechazar) => {
    const trozos = [];
    let total = 0;
    req.on('data', trozo => {
      total += trozo.length;
      if (total > LIMITE_CUERPO) {
        rechazar(Object.assign(new Error('El contenido enviado es demasiado grande.'), { estado: 413 }));
        req.destroy();
        return;
      }
      trozos.push(trozo);
    });
    req.on('end', () => resolver(Buffer.concat(trozos)));
    req.on('error', rechazar);
  });
}

async function leerJSON(req) {
  const cuerpo = await leerCuerpo(req);
  if (!cuerpo.length) return {};
  try {
    return JSON.parse(cuerpo.toString('utf8'));
  } catch (error) {
    throw Object.assign(new Error('El cuerpo de la petición no es JSON válido.'), { estado: 400 });
  }
}

function usuarioDePeticion(req) {
  const token = sesion.tokenDePeticion(req);
  if (!token) return null;
  const datos = sesion.leerToken(token);
  if (!datos) return null;
  const usuario = almacen.buscarPorId(datos.usuarioId);
  return usuario ? almacen.listarUsuarios().find(item => item.id === usuario.id) : null;
}

function usuarioCompleto(req) {
  const token = sesion.tokenDePeticion(req);
  if (!token) return null;
  const datos = sesion.leerToken(token);
  if (!datos) return null;
  return almacen.buscarPorId(datos.usuarioId);
}

function exigirSesion(req, usuario) {
  if (!usuario) {
    throw Object.assign(new Error('Debes iniciar sesión.'), { estado: 401 });
  }
  return usuario;
}

function exigirAdmin(usuario) {
  if (!usuario || !usuario.admin) {
    throw Object.assign(new Error('No tienes permisos de administrador.'), { estado: 403 });
  }
}

function comprobarOrigen(req) {
  const origen = req.headers.origin;
  if (!origen) return;
  try {
    const permitido = new URL(origen).host;
    const propio = String(req.headers.host || '');
    if (permitido !== propio) {
      throw Object.assign(new Error('Origen no permitido.'), { estado: 403 });
    }
  } catch (error) {
    if (error.estado) throw error;
    throw Object.assign(new Error('Origen no válido.'), { estado: 403 });
  }
}

function leerPagina(nombre) {
  return fs.readFileSync(path.join(PUBLICO, nombre), 'utf8');
}

function escaparJSONParaHTML(valor) {
  return JSON.stringify(valor).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

function renderizarApp(usuario) {
  const datos = almacen.leerDatos(usuario.id);
  let html = leerPagina('app.html');
  html = html.replace('/*__DATOS__*/null', escaparJSONParaHTML(datos));
  html = html.replace('/*__USUARIO__*/null', escaparJSONParaHTML({
    usuario: usuario.usuario,
    nombre: usuario.nombre,
    admin: Boolean(usuario.admin)
  }));
  return html;
}

function servirPlantilla(res) {
  const archivo = path.join(PUBLICO, 'Control de horas - 2026.xlsx');
  if (!fs.existsSync(archivo)) {
    return enviarJSON(res, 404, { error: 'No se encontró la plantilla de Excel.' });
  }
  const datos = fs.readFileSync(archivo);
  return enviar(res, 200,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    datos,
    { 'Content-Disposition': "inline; filename=\"Control de horas - 2026.xlsx\"" });
}

function escaparHtml(texto) {
  return String(texto || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function correoConfigurado() {
  return Boolean(SMTP.host && SMTP.from);
}

async function enviarCorreo({ asunto, cuerpo, adjuntos }) {
  if (!correoConfigurado()) {
    throw Object.assign(new Error('El envío automático de correo no está configurado en el servidor.'), { estado: 501 });
  }
  let nodemailer;
  try {
    nodemailer = require('nodemailer');
  } catch (error) {
    throw Object.assign(new Error('Falta el módulo nodemailer en el servidor. Ejecuta npm install.'), { estado: 501 });
  }

  const transporte = nodemailer.createTransport({
    host: SMTP.host,
    port: SMTP.port,
    secure: SMTP.secure,
    auth: SMTP.user ? { user: SMTP.user, pass: SMTP.pass } : undefined
  });

  const listaAdjuntos = (Array.isArray(adjuntos) ? adjuntos : []).slice(0, 3).map(adjunto => {
    const nombre = String(adjunto.nombre || 'adjunto').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
    const base64 = String(adjunto.base64 || '');
    if (!base64 || base64.length > 20 * 1024 * 1024) {
      throw Object.assign(new Error('El adjunto ' + nombre + ' no es válido o es demasiado grande.'), { estado: 400 });
    }
    return {
      filename: nombre,
      content: Buffer.from(base64, 'base64'),
      contentType: String(adjunto.tipo || 'application/octet-stream')
    };
  });

  const asuntoLimpio = String(asunto || '').replace(/[\r\n]+/g, ' ').slice(0, 200) || 'Control de horas';
  const texto = String(cuerpo || '').slice(0, 20000);

  await transporte.sendMail({
    from: SMTP.from,
    to: CORREO_PARA,
    cc: CORREO_CC.join(','),
    subject: asuntoLimpio,
    text: texto,
    html: escaparHtml(texto).replace(/\n/g, '<br>'),
    attachments: listaAdjuntos
  });

  return { destinatarios: CORREO_PARA };
}

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    const ruta = url.pathname;

    if (req.method === 'GET' && ruta === '/favicon.ico') {
      res.writeHead(204);
      return res.end();
    }

    if (req.method === 'GET' && (ruta === '/' || ruta === '/index.html')) {
      if (!almacen.hayUsuarios()) return redirigir(res, '/setup');
      const usuario = usuarioDePeticion(req);
      if (!usuario) return redirigir(res, '/login');
      return enviarHTML(res, renderizarApp(usuario));
    }

    if (req.method === 'GET' && ruta === '/login') {
      if (!almacen.hayUsuarios()) return redirigir(res, '/setup');
      if (usuarioDePeticion(req)) return redirigir(res, '/');
      return enviarHTML(res, leerPagina('login.html'));
    }

    if (req.method === 'GET' && ruta === '/setup') {
      if (almacen.hayUsuarios()) return redirigir(res, '/login');
      return enviarHTML(res, leerPagina('setup.html'));
    }

    if (req.method === 'GET' && ruta === '/admin') {
      const usuario = usuarioDePeticion(req);
      if (!usuario) return redirigir(res, '/login');
      if (!usuario.admin) return redirigir(res, '/');
      return enviarHTML(res, leerPagina('admin.html'));
    }

    if (req.method === 'GET' && ruta === '/logout') {
      res.setHeader('Set-Cookie', sesion.cookieBorrar(sesion.esSeguro(req)));
      return redirigir(res, '/login');
    }

    if (req.method === 'GET' && ruta === '/plantilla.xlsx') {
      if (!usuarioDePeticion(req)) return redirigir(res, '/login');
      return servirPlantilla(res);
    }

    if (ruta.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        comprobarOrigen(req);
        const conCuerpo = Number(req.headers['content-length'] || 0) > 0;
        const tipo = String(req.headers['content-type'] || '');
        if (conCuerpo && !tipo.includes('application/json')) {
          return enviarJSON(res, 415, { error: 'El contenido debe enviarse como JSON.' });
        }
      }
    }

    if (req.method === 'POST' && ruta === '/api/setup') {
      if (almacen.hayUsuarios()) {
        return enviarJSON(res, 409, { error: 'Ya existe un usuario administrador.' });
      }
      if (!limitarIntentos(req)) {
        return enviarJSON(res, 429, { error: 'Demasiados intentos. Espera unos minutos.' });
      }
      const cuerpo = await leerJSON(req);
      const usuario = almacen.crearUsuario({
        usuario: cuerpo.usuario,
        nombre: cuerpo.nombre,
        contrasena: cuerpo.contrasena,
        admin: true
      });
      const token = sesion.crearToken(usuario.id);
      res.setHeader('Set-Cookie', sesion.cookieSesion(token, sesion.esSeguro(req)));
      return enviarJSON(res, 201, { ok: true, usuario });
    }

    if (req.method === 'POST' && ruta === '/api/login') {
      if (!limitarIntentos(req)) {
        return enviarJSON(res, 429, { error: 'Demasiados intentos. Espera unos minutos.' });
      }
      const cuerpo = await leerJSON(req);
      const usuario = almacen.verificarCredenciales(cuerpo.usuario, cuerpo.contrasena);
      if (!usuario) {
        return enviarJSON(res, 401, { error: 'Usuario o contraseña incorrectos.' });
      }
      const token = sesion.crearToken(usuario.id);
      res.setHeader('Set-Cookie', sesion.cookieSesion(token, sesion.esSeguro(req)));
      return enviarJSON(res, 200, { ok: true, usuario });
    }

    if (req.method === 'POST' && ruta === '/api/logout') {
      res.setHeader('Set-Cookie', sesion.cookieBorrar(sesion.esSeguro(req)));
      return enviarJSON(res, 200, { ok: true });
    }

    if (req.method === 'GET' && ruta === '/api/sesion') {
      const usuario = usuarioDePeticion(req);
      if (!usuario) return enviarJSON(res, 401, { error: 'Sin sesión.' });
      return enviarJSON(res, 200, { usuario });
    }

    if (req.method === 'PUT' && ruta === '/api/datos') {
      const usuario = exigirSesion(req, usuarioDePeticion(req));
      const cuerpo = await leerJSON(req);
      const resultado = almacen.guardarDatos(usuario.id, {
        registros: cuerpo.registros,
        listas: cuerpo.listas,
        rev: cuerpo.rev
      });
      if (resultado.conflicto) {
        return enviarJSON(res, 409, {
          error: 'Los datos se han modificado desde otro dispositivo.',
          rev: resultado.rev,
          actualizado: resultado.actualizado
        });
      }
      return enviarJSON(res, 200, { ok: true, rev: resultado.rev, actualizado: resultado.actualizado });
    }

    if (req.method === 'POST' && ruta === '/api/backup') {
      const usuario = exigirSesion(req, usuarioDePeticion(req));
      const cuerpo = await leerJSON(req);
      const resultado = almacen.guardarBackup(usuario.id, cuerpo.contenido);
      return enviarJSON(res, 200, { ok: true, ...resultado });
    }

    if (req.method === 'GET' && ruta === '/api/backup/ultima') {
      const usuario = exigirSesion(req, usuarioDePeticion(req));
      const backup = almacen.ultimoBackup(usuario.id);
      if (!backup) return enviarJSON(res, 404, { error: 'No hay copias guardadas en el servidor.' });
      return enviar(res, 200, 'application/json; charset=utf-8', backup.contenido,
        { 'Content-Disposition': `attachment; filename="${backup.archivo}"` });
    }

    if (req.method === 'POST' && ruta === '/api/correo') {
      exigirSesion(req, usuarioDePeticion(req));
      const cuerpo = await leerJSON(req);
      const resultado = await enviarCorreo({
        asunto: cuerpo.asunto,
        cuerpo: cuerpo.cuerpo,
        adjuntos: cuerpo.adjuntos
      });
      return enviarJSON(res, 200, { ok: true, ...resultado });
    }

    if (ruta === '/api/usuarios' && req.method === 'GET') {
      exigirAdmin(usuarioDePeticion(req));
      return enviarJSON(res, 200, { usuarios: almacen.listarUsuarios() });
    }

    if (ruta === '/api/usuarios' && req.method === 'POST') {
      exigirAdmin(usuarioDePeticion(req));
      const cuerpo = await leerJSON(req);
      const usuario = almacen.crearUsuario({
        usuario: cuerpo.usuario,
        nombre: cuerpo.nombre,
        contrasena: cuerpo.contrasena,
        admin: Boolean(cuerpo.admin)
      });
      return enviarJSON(res, 201, { ok: true, usuario });
    }

    const coincidenciaClave = ruta.match(/^\/api\/usuarios\/([a-f0-9]+)\/clave$/);
    if (coincidenciaClave && req.method === 'POST') {
      exigirAdmin(usuarioDePeticion(req));
      const cuerpo = await leerJSON(req);
      almacen.cambiarClave(coincidenciaClave[1], cuerpo.contrasena);
      return enviarJSON(res, 200, { ok: true });
    }

    const coincidenciaUsuario = ruta.match(/^\/api\/usuarios\/([a-f0-9]+)$/);
    if (coincidenciaUsuario && req.method === 'DELETE') {
      const administrador = usuarioDePeticion(req);
      exigirAdmin(administrador);
      if (administrador.id === coincidenciaUsuario[1]) {
        return enviarJSON(res, 400, { error: 'No puedes eliminar tu propio usuario.' });
      }
      const objetivo = almacen.listarUsuarios().find(item => item.id === coincidenciaUsuario[1]);
      if (!objetivo) {
        return enviarJSON(res, 404, { error: 'Usuario no encontrado.' });
      }
      const administradores = almacen.listarUsuarios().filter(item => item.admin);
      if (objetivo.admin && administradores.length <= 1) {
        return enviarJSON(res, 400, { error: 'No se puede eliminar el último administrador.' });
      }
      almacen.eliminarUsuario(coincidenciaUsuario[1]);
      return enviarJSON(res, 200, { ok: true });
    }

    if (ruta.startsWith('/api/')) {
      return enviarJSON(res, 404, { error: 'Ruta no encontrada.' });
    }

    return enviarJSON(res, 404, { error: 'No encontrado.' });
  } catch (error) {
    const estado = error.estado || 500;
    if (estado >= 500) {
      console.error(new Date().toISOString(), error);
      return enviarJSON(res, 500, { error: 'Error interno del servidor.' });
    }
    return enviarJSON(res, estado, { error: error.message || 'Error en la petición.' });
  }
});

servidor.listen(PUERTO, HOST, () => {
  console.log('');
  console.log('  Registro de horas online');
  console.log(`  Servidor escuchando en http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PUERTO}`);
  console.log(`  Datos en: ${almacen.DIR_DATOS}`);
  console.log(`  Correo automatico: ${correoConfigurado() ? 'configurado (' + SMTP.host + ')' : 'no configurado'}`);
  console.log('');
});
