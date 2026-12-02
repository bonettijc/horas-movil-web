'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const RAIZ = path.resolve(__dirname, '..');
const DIR_DATOS = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(RAIZ, 'data');
const ARCHIVO_USUARIOS = path.join(DIR_DATOS, 'usuarios.json');
const DIR_USUARIOS = path.join(DIR_DATOS, 'usuarios');
const DIR_BACKUPS = path.join(DIR_DATOS, 'backups');

const MAX_REGISTROS = 50000;
const MAX_BACKUPS_POR_USUARIO = 50;

function preparar() {
  fs.mkdirSync(DIR_DATOS, { recursive: true });
  fs.mkdirSync(DIR_USUARIOS, { recursive: true });
  fs.mkdirSync(DIR_BACKUPS, { recursive: true });
  if (!fs.existsSync(ARCHIVO_USUARIOS)) {
    escribirAtomico(ARCHIVO_USUARIOS, JSON.stringify({ usuarios: [] }, null, 2));
  }
}

function leerJSON(archivo, porDefecto) {
  try {
    const texto = fs.readFileSync(archivo, 'utf8');
    if (!texto.trim()) return porDefecto;
    return JSON.parse(texto);
  } catch (error) {
    if (error.code === 'ENOENT') return porDefecto;
    throw error;
  }
}

function escribirAtomico(archivo, contenido) {
  const temporal = archivo + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  fs.writeFileSync(temporal, contenido, 'utf8');
  fs.renameSync(temporal, archivo);
}

function escribirJSON(archivo, valor) {
  escribirAtomico(archivo, JSON.stringify(valor, null, 2));
}

function normalizarUsuario(usuario) {
  return String(usuario || '').trim().toLowerCase();
}

function validarUsuario(usuario) {
  const limpio = normalizarUsuario(usuario);
  if (!/^[a-z0-9._-]{3,40}$/.test(limpio)) {
    throw new Error('El usuario debe tener entre 3 y 40 caracteres: letras sin tilde, números, punto, guion o guion bajo.');
  }
  return limpio;
}

function validarClave(clave) {
  const texto = String(clave || '');
  if (texto.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
  if (texto.length > 200) throw new Error('La contraseña es demasiado larga.');
  return texto;
}

function hashClave(clave) {
  const sal = crypto.randomBytes(16);
  const derivada = crypto.scryptSync(clave, sal, 64, { N: 16384, r: 8, p: 1 });
  return ['scrypt', 16384, 8, 1, sal.toString('base64'), derivada.toString('base64')].join('$');
}

function verificarClave(clave, guardado) {
  try {
    const partes = String(guardado || '').split('$');
    if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
    const n = Number(partes[1]);
    const r = Number(partes[2]);
    const p = Number(partes[3]);
    const sal = Buffer.from(partes[4], 'base64');
    const esperada = Buffer.from(partes[5], 'base64');
    const derivada = crypto.scryptSync(clave, sal, esperada.length, { N: n, r, p });
    return derivada.length === esperada.length && crypto.timingSafeEqual(derivada, esperada);
  } catch (error) {
    return false;
  }
}

function leerUsuarios() {
  const datos = leerJSON(ARCHIVO_USUARIOS, { usuarios: [] });
  if (!datos || !Array.isArray(datos.usuarios)) return { usuarios: [] };
  return datos;
}

function guardarUsuarios(datos) {
  escribirJSON(ARCHIVO_USUARIOS, datos);
}

function listarUsuarios() {
  return leerUsuarios().usuarios.map(publico);
}

function publico(usuario) {
  return {
    id: usuario.id,
    usuario: usuario.usuario,
    nombre: usuario.nombre,
    admin: Boolean(usuario.admin),
    creado: usuario.creado
  };
}

function hayUsuarios() {
  return leerUsuarios().usuarios.length > 0;
}

function buscarPorUsuario(usuario) {
  const buscado = normalizarUsuario(usuario);
  return leerUsuarios().usuarios.find(item => item.usuario === buscado) || null;
}

function buscarPorId(id) {
  return leerUsuarios().usuarios.find(item => item.id === id) || null;
}

function crearUsuario({ usuario, nombre, contrasena, admin = false }) {
  const limpio = validarUsuario(usuario);
  const clave = validarClave(contrasena);
  const nombreLimpio = String(nombre || '').trim().slice(0, 80) || limpio;
  const datos = leerUsuarios();

  if (datos.usuarios.some(item => item.usuario === limpio)) {
    throw new Error('Ya existe un usuario con ese nombre.');
  }

  const nuevo = {
    id: crypto.randomBytes(8).toString('hex'),
    usuario: limpio,
    nombre: nombreLimpio,
    admin: Boolean(admin),
    hash: hashClave(clave),
    creado: new Date().toISOString()
  };

  datos.usuarios.push(nuevo);
  guardarUsuarios(datos);
  return publico(nuevo);
}

function verificarCredenciales(usuario, contrasena) {
  const encontrado = buscarPorUsuario(usuario);
  if (!encontrado) return null;
  if (!verificarClave(String(contrasena || ''), encontrado.hash)) return null;
  return publico(encontrado);
}

function cambiarClave(id, contrasena) {
  const clave = validarClave(contrasena);
  const datos = leerUsuarios();
  const encontrado = datos.usuarios.find(item => item.id === id);
  if (!encontrado) throw new Error('Usuario no encontrado.');
  encontrado.hash = hashClave(clave);
  guardarUsuarios(datos);
}

function eliminarUsuario(id) {
  const datos = leerUsuarios();
  const indice = datos.usuarios.findIndex(item => item.id === id);
  if (indice === -1) throw new Error('Usuario no encontrado.');
  datos.usuarios.splice(indice, 1);
  guardarUsuarios(datos);

  try { fs.unlinkSync(rutaDatos(id)); } catch (error) { /* sin datos */ }
  try { fs.rmSync(path.join(DIR_BACKUPS, id), { recursive: true, force: true }); } catch (error) { /* sin backups */ }
}

function rutaDatos(id) {
  return path.join(DIR_USUARIOS, id + '.json');
}

function leerDatos(id) {
  const datos = leerJSON(rutaDatos(id), { registros: [], listas: {}, rev: 0 });
  return {
    registros: Array.isArray(datos.registros) ? datos.registros : [],
    listas: datos.listas && typeof datos.listas === 'object' && !Array.isArray(datos.listas) ? datos.listas : {},
    rev: Number(datos.rev) || 0,
    actualizado: datos.actualizado || null
  };
}

function validarListas(listas) {
  const resultado = {};
  if (!listas || typeof listas !== 'object' || Array.isArray(listas)) return resultado;
  for (const [clave, valores] of Object.entries(listas)) {
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(clave)) continue;
    if (!Array.isArray(valores)) continue;
    resultado[clave] = [...new Set(valores
      .filter(valor => typeof valor === 'string')
      .map(valor => valor.trim().slice(0, 200))
      .filter(Boolean))]
      .slice(0, 5000);
  }
  return resultado;
}

function validarRegistros(registros) {
  if (!Array.isArray(registros)) throw new Error('Los registros deben ser una lista.');
  if (registros.length > MAX_REGISTROS) throw new Error('Hay demasiados registros en el fichero.');
  return registros.map(registro => {
    if (!registro || typeof registro !== 'object' || Array.isArray(registro)) {
      throw new Error('Hay un registro con formato no válido.');
    }
    const copia = {};
    for (const [clave, valor] of Object.entries(registro)) {
      if (!/^[a-zA-Z0-9_-]{1,40}$/.test(clave)) continue;
      copia[clave] = typeof valor === 'number' ? valor : String(valor ?? '').slice(0, 2000);
    }
    return copia;
  });
}

function guardarDatos(id, { registros, listas, rev }) {
  const actual = leerDatos(id);
  const revisionCliente = Number(rev);
  if (Number.isFinite(revisionCliente) && revisionCliente !== actual.rev) {
    return { conflicto: true, rev: actual.rev, actualizado: actual.actualizado };
  }

  const nuevosRegistros = validarRegistros(registros);
  const nuevasListas = validarListas(listas);
  const nuevo = {
    registros: nuevosRegistros,
    listas: nuevasListas,
    rev: actual.rev + 1,
    actualizado: new Date().toISOString()
  };
  escribirJSON(rutaDatos(id), nuevo);
  return { conflicto: false, rev: nuevo.rev, actualizado: nuevo.actualizado };
}

function carpetaBackups(id) {
  return path.join(DIR_BACKUPS, id);
}

function guardarBackup(id, contenido) {
  const texto = String(contenido || '').trim();
  if (!texto) throw new Error('El backup está vacío.');
  let datos;
  try { datos = JSON.parse(texto); } catch (error) { throw new Error('El backup no es un JSON válido.'); }
  if (!datos || !Array.isArray(datos.registros)) throw new Error('El backup no contiene registros válidos.');

  const carpeta = carpetaBackups(id);
  fs.mkdirSync(carpeta, { recursive: true });

  const ahora = new Date();
  const dos = numero => String(numero).padStart(2, '0');
  const nombre = [
    ahora.getFullYear(), dos(ahora.getMonth() + 1), dos(ahora.getDate()),
    '-', dos(ahora.getHours()), dos(ahora.getMinutes()), dos(ahora.getSeconds())
  ].join('') + '.bkp';

  escribirAtomico(path.join(carpeta, nombre), texto);

  const archivos = fs.readdirSync(carpeta).filter(item => item.endsWith('.bkp')).sort();
  while (archivos.length > MAX_BACKUPS_POR_USUARIO) {
    const viejo = archivos.shift();
    try { fs.unlinkSync(path.join(carpeta, viejo)); } catch (error) { /* nada */ }
  }

  return { archivo: nombre, registros: datos.registros.length };
}

function listarBackups(id) {
  const carpeta = carpetaBackups(id);
  try {
    return fs.readdirSync(carpeta)
      .filter(item => item.endsWith('.bkp'))
      .sort()
      .reverse()
      .map(nombre => {
        const info = fs.statSync(path.join(carpeta, nombre));
        return { archivo: nombre, tamano: info.size, fecha: info.mtime.toISOString() };
      });
  } catch (error) {
    return [];
  }
}

function leerBackup(id, archivo) {
  if (!/^[0-9-]+\.bkp$/.test(archivo)) throw new Error('Nombre de backup no válido.');
  return fs.readFileSync(path.join(carpetaBackups(id), archivo), 'utf8');
}

function ultimoBackup(id) {
  const lista = listarBackups(id);
  if (!lista.length) return null;
  return { archivo: lista[0].archivo, contenido: leerBackup(id, lista[0].archivo) };
}

preparar();

module.exports = {
  DIR_DATOS,
  hayUsuarios,
  listarUsuarios,
  buscarPorId,
  buscarPorUsuario,
  crearUsuario,
  verificarCredenciales,
  cambiarClave,
  eliminarUsuario,
  leerDatos,
  guardarDatos,
  guardarBackup,
  listarBackups,
  leerBackup,
  ultimoBackup
};
