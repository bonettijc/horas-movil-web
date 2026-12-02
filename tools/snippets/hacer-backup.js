    async function hacerBackup() {
      const totalValores = CAMPOS_LISTA.reduce((suma, clave) => suma + opciones[clave].length, 0);
      const datos = {
        aplicacion: 'Registro de entradas y salidas',
        version: 1,
        fecha: new Date().toISOString(),
        registros: JSON.parse(JSON.stringify(registros)),
        listas: JSON.parse(JSON.stringify(opciones))
      };

      const contenido = JSON.stringify(datos, null, 2);
      const nombre = 'horas.bkp';

      let enServidor = false;
      try {
        const respuesta = await fetch('/api/backup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contenido })
        });
        enServidor = respuesta.ok;
      } catch (error) {
        enServidor = false;
      }
      const copiaServidor = enServidor ? ' Copia guardada en el servidor.' : '';

      if (window.AndroidDescarga && typeof window.AndroidDescarga.guardarComo === 'function') {
        window.AndroidDescarga.guardarComo(nombre, contenido);
        mostrarMensajePrincipal(`Backup guardado correctamente. (${registros.length} registro(s))${copiaServidor}`, 'ok');
        return;
      }

      const blob = new Blob([contenido], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombre;
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      mostrarMensajePrincipal(`Backup guardado con ${registros.length} registro(s) y ${totalValores} valor(es) de listas.${copiaServidor}`, 'ok');
    }
