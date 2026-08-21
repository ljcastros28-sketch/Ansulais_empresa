const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function inicioSemana(fecha) {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  const dia = d.getDay(); // 0 = domingo
  const diff = dia === 0 ? -6 : 1 - dia; // retrocede hasta el lunes
  d.setDate(d.getDate() + diff);
  return d;
}

function formatoFechaCorta(d) {
  return `${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)}`;
}

function capitalizar(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// Agrupa pedidos (cada uno con { fecha_creacion, total }) por semana o mes,
// segun la fecha en que se creo el pedido. Devuelve los grupos ordenados del mas reciente al mas antiguo.
function agruparVentas(pedidos, periodo) {
  const grupos = new Map();

  for (const p of pedidos) {
    const fecha = new Date(p.fecha_creacion.replace(' ', 'T'));
    let clave;
    let etiqueta;

    let etiquetaCorta;

    if (periodo === 'semanal') {
      const lunes = inicioSemana(fecha);
      const domingo = new Date(lunes);
      domingo.setDate(domingo.getDate() + 6);
      clave = lunes.toISOString().slice(0, 10);
      etiqueta = `${formatoFechaCorta(lunes)} - ${formatoFechaCorta(domingo)} ${domingo.getFullYear()}`;
      etiquetaCorta = formatoFechaCorta(lunes);
    } else if (periodo === 'anual') {
      clave = `${fecha.getFullYear()}`;
      etiqueta = `${fecha.getFullYear()}`;
      etiquetaCorta = etiqueta;
    } else {
      clave = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`;
      etiqueta = `${capitalizar(MESES[fecha.getMonth()])} ${fecha.getFullYear()}`;
      etiquetaCorta = capitalizar(MESES[fecha.getMonth()].slice(0, 3));
    }

    if (!grupos.has(clave)) {
      grupos.set(clave, { clave, etiqueta, etiquetaCorta, total: 0, cantidad: 0 });
    }
    const grupo = grupos.get(clave);
    grupo.total += p.total;
    grupo.cantidad += 1;
  }

  return Array.from(grupos.values()).sort((a, b) => b.clave.localeCompare(a.clave));
}

module.exports = { agruparVentas };
