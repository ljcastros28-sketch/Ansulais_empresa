(function () {
  const formulario = document.getElementById('form-pedido');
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
  const enviarCorreoInput = document.getElementById('enviar_correo');
  const campoEnviarCorreo = document.getElementById('campo-enviar-correo');
  const textoEnviarCorreo = document.getElementById('texto-enviar-correo');
  const ayudaEnviarCorreo = document.getElementById('ayuda-enviar-correo');

  // ---------- Dinero: se escriben solo numeros y los puntos de miles salen solos ----------
  const soloDigitos = (t) => t.replace(/\D/g, '');
  const conPuntos = (digitos) => digitos.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+$)/g, '.');
  const valorDinero = (campo) => Number(soloDigitos(campo.value)) || 0;
  const formatoMoneda = (valor) => (valor < 0 ? '-$' : '$') + conPuntos(String(Math.abs(Math.round(valor))));

  function formatearDinero(campo, tipoCambio) {
    // El cursor se deja junto al mismo digito, para poder corregir en la mitad del numero.
    const digitosDespues = soloDigitos(campo.value.slice(campo.selectionStart)).length;
    campo.value = conPuntos(soloDigitos(campo.value).slice(0, 10));
    let pos = campo.value.length;
    for (let faltan = digitosDespues; faltan > 0 && pos > 0; pos--) {
      if (campo.value[pos - 1] !== '.') faltan--;
    }
    // Nunca justo despues de un punto: ahi la tecla de borrar solo quitaria el punto.
    // (Con "Suprimir" es al reves: se salta el punto para poder seguir borrando.)
    if (campo.value[pos - 1] === '.' && tipoCambio !== 'deleteContentForward') pos--;
    campo.setSelectionRange(pos, pos);
  }

  function recalcular() {
    let total = 0;
    lista.querySelectorAll('.fila-producto').forEach((fila) => {
      const cantidad = parseInt(fila.querySelector('[name="cantidad"]').value, 10) || 0;
      const subtotal = cantidad * valorDinero(fila.querySelector('[name="costo"]'));
      fila.querySelector('.subtotal').textContent = formatoMoneda(subtotal);
      total += subtotal;
    });
    totalPedidoEl.textContent = formatoMoneda(total);
    saldoPendienteEl.textContent = formatoMoneda(total - valorDinero(anticipoInput));
  }

  // ---------- Casilla del correo: siempre visible; sin correo del cliente no se puede marcar ----------
  function actualizarOpcionCorreo() {
    if (!enviarCorreoInput) return; // al editar no se envian correos
    const correo = correoInput.value.trim();
    enviarCorreoInput.disabled = !correo;
    if (!correo) enviarCorreoInput.checked = false;
    campoEnviarCorreo.classList.toggle('casilla-inactiva', !correo);

    if (!correo) ayudaEnviarCorreo.textContent = 'Para poder marcarla, escribe el correo del cliente en la parte 1.';
    else if (enviarCorreoInput.checked) ayudaEnviarCorreo.textContent = `Al guardar, se enviará a ${correo}.`;
    else ayudaEnviarCorreo.textContent = 'Sin marcar: no se envía ningún correo.';
  }

  function actualizarVentaInmediata() {
    const esInmediata = ventaInmediataInput.checked;
    campoAnticipo.hidden = esInmediata;
    cajaSaldo.hidden = esInmediata;
    campoFechaEntrega.hidden = esInmediata;
    if (!enviarCorreoInput) return; // al editar, el boton ya dice "Guardar cambios"
    btnGuardar.textContent = esInmediata ? 'Registrar venta' : 'Guardar pedido';
    textoEnviarCorreo.textContent = esInmediata
      ? 'Enviar al cliente el correo con el recibo de la venta'
      : 'Enviar al cliente el correo de confirmación del pedido';
  }

  function refrescar() {
    recalcular();
    actualizarVentaInmediata();
    actualizarOpcionCorreo();
  }

  // Con un solo producto no hay nada que quitar.
  function actualizarBotonesQuitar() {
    lista.classList.toggle('un-solo-producto', lista.children.length === 1);
  }

  function agregarFila(datos) {
    const fila = plantilla.content.cloneNode(true).querySelector('.fila-producto');
    if (datos) {
      fila.querySelector('[name="producto_id"]').value = datos.id;
      fila.querySelector('[name="descripcion"]').value = datos.descripcion;
      fila.querySelector('[name="cantidad"]').value = datos.cantidad;
      fila.querySelector('[name="costo"]').value = conPuntos(soloDigitos(datos.costo));
    }
    lista.appendChild(fila);
    actualizarBotonesQuitar();
    return fila;
  }

  formulario.addEventListener('input', (e) => {
    if (e.target.matches('[data-dinero]')) formatearDinero(e.target, e.inputType);
    refrescar();
  });

  lista.addEventListener('click', (e) => {
    const btnQuitar = e.target.closest('.btn-quitar-producto');
    if (!btnQuitar) return;
    btnQuitar.closest('.fila-producto').remove();
    actualizarBotonesQuitar();
    recalcular();
    btnAgregar.focus();
  });

  btnAgregar.addEventListener('click', () => agregarFila().querySelector('input').focus());

  // Productos del pedido que se edita, o los ya escritos si el servidor devolvio un error.
  const previos = JSON.parse(lista.dataset.productos);
  if (previos.length) previos.forEach((p) => agregarFila(p));
  else agregarFila();
  anticipoInput.value = conPuntos(soloDigitos(anticipoInput.value));

  refrescar();
  // Al volver con "atras" el navegador repone los campos despues de correr este script.
  window.addEventListener('pageshow', refrescar);
})();
