    function cargarLista(clave) {
      const datos = datosServidor().listas[clave];
      if (!Array.isArray(datos)) return [];
      return [...new Set(datos
        .filter(valor => typeof valor === 'string' && valor.trim())
        .map(valor => valor.trim()))]
        .sort(comparar);
    }
