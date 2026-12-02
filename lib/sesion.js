'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DIR_DATOS } = require('./almacen');

const ARCHIVO_SECRETO = path.join(DIR_DATOS, 'sesion.secreto');
const DURACION_SEGUNDOS = 30 * 24 * 60 * 60;
const NOMBRE_COOKIE = 'horas_sesion';

function cargarSecreto() {
  try {
    const existente = fs.readFileSync(ARCHIVO_SECRETO, 'utf8').trim();
    if (existente.length >= 32) return existente;
  } catch (error) { /* se crea */ }
  const nuevo = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(ARCHIVO_SECRETO, nuevo, { encoding: 'utf8', mode: 0o600 });
  return nuevo;
}

const SECRETO = cargarSecreto();

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function firmar(payload) {
  return crypto.createHmac('sha256', SECRETO).update(payload).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function crearToken(usuarioId) {
  const payload = base64url(JSON.stringify({
    u: usuarioId,
    exp: Math.floor(Date.now() / 1000) + DURACION_SEGUNDOS
  }));
  return payload + '.' + firmar(payload);
}

function leerToken(token) {
  try {
    const partes = String(token || '').split('.');
    if (partes.length !== 2) return null;
    const [payload, firma] = partes;
    const esperada = firmar(payload);
    const a = Buffer.from(firma);
    const b = Buffer.from(esperada);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const datos = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    if (!datos || typeof datos.u !== 'string') return null;
    if (!Number.isFinite(datos.exp) || datos.exp < Math.floor(Date.now() / 1000)) return null;
    return { usuarioId: datos.u };
  } catch (error) {
    return null;
  }
}

function leerCookies(cabecera) {
  const resultado = {};
  String(cabecera || '').split(';').forEach(parte => {
    const indice = parte.indexOf('=');
    if (indice === -1) return;
    const clave = parte.slice(0, indice).trim();
    const valor = parte.slice(indice + 1).trim();
    if (clave) resultado[clave] = decodeURIComponent(valor);
  });
  return resultado;
}

function tokenDePeticion(req) {
  const cookies = leerCookies(req.headers.cookie);
  return cookies[NOMBRE_COOKIE] || null;
}

function cookieSesion(token, seguro) {
  return `${NOMBRE_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DURACION_SEGUNDOS}` +
    (seguro ? '; Secure' : '');
}

function cookieBorrar(seguro) {
  return `${NOMBRE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` + (seguro ? '; Secure' : '');
}

function esSeguro(req) {
  if (process.env.COOKIE_SECURE === '1') return true;
  if (process.env.COOKIE_SECURE === '0') return false;
  return String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

module.exports = {
  crearToken,
  leerToken,
  tokenDePeticion,
  cookieSesion,
  cookieBorrar,
  esSeguro,
  leerCookies
};
