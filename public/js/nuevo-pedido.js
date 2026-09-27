(function () {
  const lista = document.getElementById('lista-productos');
  const plantilla = document.getElementById('plantilla-producto');
  const btnAgregar = document.getElementById('btn-agregar-producto');
  const totalPedidoEl = document.getElementById('total-pedido');
  const saldoPendienteEl = document.getElementById('saldo-pendiente');
  const anticipoInput = document.getElementById('anticipo');
  const ventaInmediataInput = document.getElementById('venta_inmediata');
  const campoAnticipo = document.getElementById('campo-anticipo');
  const cajaSaldo = document.getElementById('caja-saldo');
  const campoFechaEntrega = document.getElementById('campo-fecha-entrega');
  const btnGuardar = document.getElementById('btn-guardar-pedido');
  const correoInput = document.getElementById('correo');
  const campoEnviarCorreo = document.getElementById('campo-enviar-correo');
  const textoEnviarCorreo = document.getElementById('texto-enviar-correo');

  function formatoMoneda(valor) {
    return '$' + Math.round(valor || 0).toLocaleString('es-CO');
  }

  function recalcularFila(fila) {
    const cantidad = parseFloat(fila.querySelector('[name="cantidad"]').value) || 0;
    const costo = parseFloat(fila.querySelector('[name="costo"]').value) || 0;
    fila.querySelector('.subtotal').textContent = formatoMoneda(cantidad * costo);
  }

  function recalcularTotal() {
    let total = 0;
    lista.querySelectorAll('.fila-producto').forEach((fila) => {
      const cantidad = parseFloat(fila.querySelector('[name="cantidad"]').value) || 0;
      const costo = parseFloat(fila.querySelector('[name="costo"]').value) || 0;
      total += cantidad * costo;
    });
    totalPedidoEl.textContent = formatoMoneda(total);

    const anticipo = parseFloat(anticipoInput.value) || 0;
    saldoPendienteEl.textContent = formatoMoneda(total - anticipo);
  }

  function actualizarVentaInmediata() {
    const esInmediata = ventaInmediataInput.checked;
    campoAnticipo.style.display = esInmediata ? 'none' : '';
    cajaSaldo.style.display = esInmediata ? 'none' : '';
    campoFechaEntrega.style.display = esInmediata ? 'none' : '';
    btnGuardar.textContent = esInmediata ? 'Registrar venta' : 'Guardar pedido';
    textoEnviarCorreo.textContent = esInmediata ? '(agradecimiento y recibo de la venta)' : '(confirmacion del pedido)';
  }

  // La opcion de enviar correo solo tiene sentido si el cliente dejo un correo.
  function actualizarOpcionCorreo() {
    campoEnviarCorreo.hidden = !correoInput.value.trim();
  }

  function agregarFila() {
    const nodo = plantilla.content.cloneNode(true);
    const fila = nodo.querySelector('.fila-producto');
    lista.appendChild(fila);
    recalcularFila(fila);
  }

  lista.addEventListener('input', (e) => {
    const fila = e.target.closest('.fila-producto');
    if (!fila) return;
    recalcularFila(fila);
    recalcularTotal();
  });

  lista.addEventListener('click', (e) => {
    const btnQuitar = e.target.closest('.btn-quitar');
    if (!btnQuitar) return;
    btnQuitar.closest('.fila-producto').remove();
    recalcularTotal();
  });

  btnAgregar.addEventListener('click', agregarFila);
  anticipoInput.addEventListener('input', recalcularTotal);
  ventaInmediataInput.addEventListener('change', actualizarVentaInmediata);
  correoInput.addEventListener('input', actualizarOpcionCorreo);

  agregarFila();
  actualizarVentaInmediata();
  actualizarOpcionCorreo();
})();
