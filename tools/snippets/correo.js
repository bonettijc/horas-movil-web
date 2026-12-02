    function archivoABase64(archivo) {
      return new Promise((resolver, rechazar) => {
        const lector = new FileReader();
        lector.onload = () => {
          const resultado = String(lector.result || '');
          resolver(resultado.slice(resultado.indexOf(',') + 1));
        };
        lector.onerror = () => rechazar(lector.error || new Error('No se pudo leer el fichero.'));
        lector.readAsDataURL(archivo);
      });
    }

    async function enviarCorreoConAdjuntos(pdf, excel) {
      const datos = datosCorreo();
      if (!datos) return;
      mostrarMensajePrincipal('Enviando correo...', 'info');
      try {
        const [pdfBase64, excelBase64] = await Promise.all([archivoABase64(pdf), archivoABase64(excel)]);
        const respuesta = await fetch('/api/correo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            asunto: datos.asunto,
            cuerpo: datos.cuerpo,
            adjuntos: [
              { nombre: pdf.name, tipo: 'application/pdf', base64: pdfBase64 },
              {
                nombre: excel.name,
                tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                base64: excelBase64
              }
            ]
          })
        });
        const resultado = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok) throw new Error(resultado.error || 'El servidor no pudo enviar el correo.');
        mostrarMensajePrincipal('Correo enviado a ' + (resultado.destinatarios || 'los destinatarios configurados') + '.', 'ok');
      } catch (error) {
        prepararCorreoNavegador();
        mostrarMensajePrincipal('No se pudo enviar automáticamente (' + (error.message || 'error') + '). Se ha preparado el correo en tu aplicación. Añade los adjuntos manualmente.', 'info');
      }
    }

    function prepararCorreoNavegador() {
      const datos = datosCorreo();
      if (!datos) return;
      const enlace = `mailto:${DESTINATARIO_CORREO}?cc=${encodeURIComponent(CC_CORREO.join(','))}` +
        `&subject=${encodeURIComponent(datos.asunto)}&body=${encodeURIComponent(datos.cuerpo)}`;
      window.location.href = enlace;
    }
