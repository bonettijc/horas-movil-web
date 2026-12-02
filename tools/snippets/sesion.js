    (function mostrarSesion() {
      const usuario = window.__HORAS_USUARIO__;
      if (!usuario) return;
      const nombre = document.getElementById('usuarioSesion');
      if (nombre) nombre.textContent = usuario.nombre || usuario.usuario;
      const enlace = document.getElementById('enlaceAdmin');
      if (enlace && usuario.admin) enlace.hidden = false;
    })();
