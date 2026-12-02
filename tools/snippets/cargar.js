    function datosServidor() {
      const datos = window.__HORAS_DATOS__ || {};
      return {
        registros: Array.isArray(datos.registros) ? datos.registros : [],
        listas: datos.listas && typeof datos.listas === 'object' ? datos.listas : {},
        rev: Number(datos.rev) || 0
      };
    }

    function cargar() {
      return JSON.parse(JSON.stringify(datosServidor().registros));
    }
