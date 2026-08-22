const sharp = require('sharp');
const mensajes = require('./mensajes');

const ANCHO = 900;
const MARGEN = 48;
const ANCHO_CONTENIDO = ANCHO - MARGEN * 2;

function escaparXml(texto) {
  return String(texto || '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]
  ));
}

// No hay medicion real de texto disponible (no hay canvas/DOM en el servidor), asi que
// se estima cuantos caracteres caben por linea segun el tamano de fuente y se envuelve
// por palabras. Con margen de sobra para no cortar texto en un tipo de letra sans-serif.
function envolverTexto(texto, tamanoFuente, anchoDisponible = ANCHO_CONTENIDO) {
  const maxCaracteres = Math.max(10, Math.floor(anchoDisponible / (tamanoFuente * 0.55)));
  const lineas = [];
  for (const lineaOriginal of String(texto || '').split('\n')) {
    const palabras = lineaOriginal.split(/\s+/).filter(Boolean);
    if (palabras.length === 0) {
      lineas.push('');
      continue;
    }
    let actual = '';
    for (const palabra of palabras) {
      const candidato = actual ? `${actual} ${palabra}` : palabra;
      if (candidato.length > maxCaracteres && actual) {
        lineas.push(actual);
        actual = palabra;
      } else {
        actual = candidato;
      }
    }
    if (actual) lineas.push(actual);
  }
  return lineas;
}

// Genera el tiquete de trabajo (imagen PNG) para enviar al taller: solo lo que necesita
// produccion (que se pidio, cuanto, y las indicaciones de las notas). Sin precios.
async function generarTiquetePedidoPng({ pedido, productos }) {
  const elementos = [];
  let y = MARGEN;

  function agregarTexto(texto, { tamano, negrita = false, color = '#111', espacioAntes = 0 }) {
    y += espacioAntes;
    y += tamano;
    elementos.push(
      `<text x="${MARGEN}" y="${y}" font-family="'DejaVu Sans', Arial, sans-serif" ` +
      `font-size="${tamano}" font-weight="${negrita ? 'bold' : 'normal'}" fill="${color}">${escaparXml(texto)}</text>`
    );
  }

  function agregarLinea(espacioAntes = 14) {
    y += espacioAntes;
    elementos.push(`<line x1="${MARGEN}" y1="${y}" x2="${ANCHO - MARGEN}" y2="${y}" stroke="#ccc" stroke-width="1" />`);
  }

  agregarTexto('ANSULAIS', { tamano: 34, negrita: true });
  agregarTexto('Orden de trabajo — taller', { tamano: 18, color: '#555', espacioAntes: 2 });
  agregarLinea(18);

  agregarTexto(`Pedido N.° ${pedido.id} — ${pedido.nombre}`, { tamano: 24, negrita: true, espacioAntes: 4 });
  agregarTexto(`Fecha del pedido: ${mensajes.formatoFecha(pedido.fecha_creacion)}`, { tamano: 18, espacioAntes: 10 });
  agregarTexto(
    `Entrega aproximada: ${mensajes.formatoFecha(pedido.fecha_entrega_aproximada) || 'Sin definir'}`,
    { tamano: 18, espacioAntes: 4 }
  );

  agregarLinea(18);
  agregarTexto('Productos:', { tamano: 20, negrita: true });
  for (const producto of productos) {
    const lineas = envolverTexto(`${producto.descripcion}  (x${producto.cantidad})`, 20);
    lineas.forEach((linea, i) => {
      agregarTexto(i === 0 ? `- ${linea}` : `  ${linea}`, { tamano: 20, espacioAntes: i === 0 ? 8 : 2 });
    });
  }

  if (pedido.notas) {
    agregarLinea(18);
    agregarTexto('Indicaciones / notas:', { tamano: 20, negrita: true });
    const lineasNotas = envolverTexto(pedido.notas, 19);
    lineasNotas.forEach((linea, i) => {
      agregarTexto(linea, { tamano: 19, color: '#333', espacioAntes: i === 0 ? 8 : 4 });
    });
  }

  const alto = y + MARGEN;
  const svg = (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${alto}">` +
    `<rect x="0" y="0" width="${ANCHO}" height="${alto}" fill="#fff" />` +
    elementos.join('') +
    `</svg>`
  );

  return sharp(Buffer.from(svg)).png().toBuffer();
}

module.exports = { generarTiquetePedidoPng };
