document.addEventListener('click', function (e) {
  const boton = e.target.closest('[data-copiar]');
  if (!boton) return;

  const campo = document.getElementById(boton.dataset.copiar);
  if (!campo) return;

  const copiar = () => {
    const original = boton.textContent;
    boton.textContent = 'Copiado ✓';
    setTimeout(() => (boton.textContent = original), 1500);
  };

  if (navigator.clipboard) {
    navigator.clipboard.writeText(campo.value).then(copiar).catch(() => {
      campo.select();
      document.execCommand('copy');
      copiar();
    });
  } else {
    campo.select();
    document.execCommand('copy');
    copiar();
  }
});

// Panel de notas: en pantallas angostas se abre como panel flotante.
(function () {
  const panel = document.getElementById('panel-notas');
  const overlay = document.getElementById('notas-overlay');
  const abrir = document.getElementById('btn-notas-flotante');
  const cerrar = document.getElementById('btn-cerrar-notas');
  if (!panel) return;

  const abrirPanel = () => {
    panel.classList.add('abierto');
    if (overlay) overlay.classList.add('abierto');
  };
  const cerrarPanel = () => {
    panel.classList.remove('abierto');
    if (overlay) overlay.classList.remove('abierto');
  };

  if (abrir) abrir.addEventListener('click', abrirPanel);
  if (cerrar) cerrar.addEventListener('click', cerrarPanel);
  if (overlay) overlay.addEventListener('click', cerrarPanel);
})();

// Galeria de fotos: la cajita abre un modal con todas las fotos del pedido.
(function () {
  const modal = document.getElementById('fotos-modal');
  const overlay = document.getElementById('fotos-overlay');
  const abrir = document.getElementById('btn-abrir-fotos');
  const cerrar = document.getElementById('btn-cerrar-fotos');
  if (!modal) return;

  const abrirModal = () => {
    modal.classList.add('abierto');
    if (overlay) overlay.classList.add('abierto');
  };
  const cerrarModal = () => {
    modal.classList.remove('abierto');
    if (overlay) overlay.classList.remove('abierto');
  };

  if (abrir) abrir.addEventListener('click', abrirModal);
  if (cerrar) cerrar.addEventListener('click', cerrarModal);
  if (overlay) overlay.addEventListener('click', cerrarModal);
})();

// Grafico de ventas: tooltip al pasar el mouse o enfocar una barra.
(function () {
  const grafico = document.querySelector('.grafico-ventas');
  const tooltip = document.getElementById('grafico-tooltip');
  if (!grafico || !tooltip) return;

  const wrap = grafico.closest('.grafico-ventas-wrap');

  function mostrar(grupo) {
    tooltip.textContent = '';
    const valor = document.createElement('strong');
    valor.textContent = grupo.dataset.valor;
    const etiqueta = document.createElement('span');
    etiqueta.textContent = grupo.dataset.etiqueta;
    tooltip.appendChild(valor);
    tooltip.appendChild(etiqueta);
    tooltip.classList.add('visible');
    posicionar(grupo);
  }

  function posicionar(grupo) {
    const rectWrap = wrap.getBoundingClientRect();
    const rectGrupo = grupo.getBoundingClientRect();
    tooltip.style.left = rectGrupo.left + rectGrupo.width / 2 - rectWrap.left + 'px';
    tooltip.style.top = rectGrupo.top - rectWrap.top + 'px';
  }

  function ocultar() {
    tooltip.classList.remove('visible');
  }

  grafico.querySelectorAll('.grafico-barra-grupo').forEach((grupo) => {
    grupo.addEventListener('pointerenter', () => mostrar(grupo));
    grupo.addEventListener('pointermove', () => posicionar(grupo));
    grupo.addEventListener('pointerleave', ocultar);
    grupo.addEventListener('focus', () => mostrar(grupo));
    grupo.addEventListener('blur', ocultar);
  });
})();
