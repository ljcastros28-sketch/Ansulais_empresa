const PDFDocument = require('pdfkit');
const mensajes = require('./mensajes');
const almacenFotos = require('./almacenFotos');

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function etiquetaMes(mes) {
  const [anio, m] = mes.split('-');
  const nombre = MESES[Number(m) - 1] || m;
  return `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${anio}`;
}

// Descarga cada foto (ya convertida a JPEG por Cloudinary) para poder incrustarla en el
// PDF. Se hace en paralelo para no sumar el tiempo de descarga de cada una una por una.
async function descargarFoto(url) {
  try {
    const respuesta = await fetch(almacenFotos.urlParaPdf(url));
    if (!respuesta.ok) return null;
    return Buffer.from(await respuesta.arrayBuffer());
  } catch (err) {
    console.error('No se pudo descargar una foto para el PDF:', err.message);
    return null;
  }
}

async function prepararPedidos(pedidosBase, obtenerDetalle) {
  return Promise.all(
    pedidosBase.map(async (pedido) => {
      const { productos, fotos } = await obtenerDetalle(pedido.id);
      const buffersFotos = (await Promise.all(fotos.map((f) => descargarFoto(f.url)))).filter(Boolean);
      return { pedido, productos, fotos: buffersFotos };
    })
  );
}

const ANCHO_FOTO = 150;
const ALTO_FOTO = 150;
const FOTOS_POR_FILA = 3;
const MARGEN = 40;

function agregarFotos(doc, fotos) {
  let columna = 0;
  let x = MARGEN;
  let y = doc.y + 6;

  for (const buffer of fotos) {
    if (y + ALTO_FOTO > doc.page.height - MARGEN) {
      doc.addPage();
      y = MARGEN;
    }
    try {
      doc.image(buffer, x, y, { fit: [ANCHO_FOTO, ALTO_FOTO] });
    } catch (err) {
      // Una foto corrupta o en un formato raro no debe tumbar todo el PDF.
    }
    columna += 1;
    if (columna >= FOTOS_POR_FILA) {
      columna = 0;
      x = MARGEN;
      y += ALTO_FOTO + 10;
    } else {
      x += ANCHO_FOTO + 10;
    }
  }

  doc.y = y + (columna > 0 ? ALTO_FOTO + 10 : 0);
}

function agregarPedido(doc, { pedido, productos, fotos }) {
  const total = mensajes.calcularTotalPedido(productos);

  doc.fontSize(16).fillColor('#000').text(`Pedido N.° ${pedido.id} — ${pedido.nombre}`);
  doc.moveDown(0.3);
  doc.fontSize(10).fillColor('#333');
  doc.text(`Cedula: ${pedido.cedula}`);
  doc.text(`Direccion: ${pedido.direccion || '—'}`);
  doc.text(`Correo: ${pedido.correo || '—'}`);
  doc.text(`Telefono: ${pedido.telefono}`);
  doc.text(`Fecha del pedido: ${mensajes.formatoFecha(pedido.fecha_creacion)}`);
  doc.text(`Fecha de entrega: ${mensajes.formatoFecha(pedido.fecha_entregado) || '—'}`);
  doc.text(`Metodo de pago: ${mensajes.etiquetaMetodoPago(pedido.metodo_pago)}`);
  doc.moveDown(0.5);

  doc.fontSize(11).fillColor('#000').text('Productos:');
  doc.fontSize(10).fillColor('#333');
  for (const p of productos) {
    doc.text(`- ${p.descripcion}  x${p.cantidad}  ${mensajes.formatoMoneda(mensajes.calcularTotalProducto(p))}`);
  }
  doc.moveDown(0.3);
  doc.fontSize(11).fillColor('#000').text(`Total: ${mensajes.formatoMoneda(total)}`);

  if (pedido.notas) {
    doc.moveDown(0.4);
    doc.fontSize(10).fillColor('#000').text('Notas:', { continued: false });
    doc.fillColor('#333').text(pedido.notas);
  }

  if (fotos.length > 0) {
    doc.moveDown(0.5);
    doc.fontSize(11).fillColor('#000').text('Fotos:');
    agregarFotos(doc, fotos);
  }
}

// Genera el PDF completo y lo escribe directo en la respuesta HTTP (res debe tener
// pipe() disponible, como cualquier Writable de Node).
async function generarPdfHistorial({ mes, pedidosBase, obtenerDetalle, salida }) {
  const pedidos = await prepararPedidos(pedidosBase, obtenerDetalle);
  const totalGeneral = pedidos.reduce((suma, p) => suma + mensajes.calcularTotalPedido(p.productos), 0);

  const doc = new PDFDocument({ margin: MARGEN, autoFirstPage: true });
  doc.pipe(salida);

  doc.fontSize(22).fillColor('#000').text('Ansulais', { align: 'center' });
  doc.fontSize(16).text(`Historial de pedidos — ${etiquetaMes(mes)}`, { align: 'center' });
  doc.moveDown(0.5);
  doc.fontSize(11).fillColor('#333').text(
    `${pedidos.length} pedido${pedidos.length === 1 ? '' : 's'} — Total: ${mensajes.formatoMoneda(totalGeneral)}`,
    { align: 'center' }
  );

  if (pedidos.length === 0) {
    doc.moveDown(2);
    doc.fontSize(12).text('No hay pedidos entregados registrados en este mes.', { align: 'center' });
  }

  for (const item of pedidos) {
    doc.addPage();
    agregarPedido(doc, item);
  }

  doc.end();
}

module.exports = { generarPdfHistorial, etiquetaMes };
