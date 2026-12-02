    let revisionDatos = datosServidor().rev;
    let colaGuardado = Promise.resolve();

    function persistir() {
      colaGuardado = colaGuardado.then(async () => {
        try {
          const respuesta = await fetch('/api/datos', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ registros, listas: opciones, rev: revisionDatos })
          });
          const resultado = await respuesta.json().catch(() => ({}));
          if (respuesta.status === 409) {
            mostrarMensajePrincipal('Los datos se han modificado desde otro dispositivo o pestaña. Recarga la página para no perder cambios.', 'error');
            return false;
          }
          if (!respuesta.ok) {
            mostrarMensajePrincipal('No se pudieron guardar los datos en el servidor. ' + (resultado.error || ''), 'error');
            return false;
          }
          revisionDatos = Number(resultado.rev) || revisionDatos;
          return true;
        } catch (error) {
          mostrarMensajePrincipal('Sin conexión con el servidor. Los cambios no se han guardado.', 'error');
          return false;
        }
      });
      return colaGuardado;
    }
