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

// Confirmacion antes de enviar formularios delicados (eliminar, entregar). Va aqui y no
// en un onsubmit="" dentro del HTML porque la politica de seguridad (CSP) bloquea el
// JavaScript escrito directamente en las vistas.
document.addEventListener('submit', function (e) {
  const mensaje = e.target.dataset && e.target.dataset.confirmar;
  if (mensaje && !window.confirm(mensaje)) e.preventDefault();
});

// Campos que envian su formulario apenas cambian (ej. elegir fotos para subir).
document.addEventListener('change', function (e) {
  if (e.target.matches('[data-autoenviar]') && e.target.form) e.target.form.submit();
});

// ---------- App instalable (celular / tablet) ----------
// Se registra de inmediato (este script va al final de la pagina) y no en el evento
// "load": con conexion lenta, "load" espera a las fuentes de Google y puede no llegar nunca.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(function () {});
}

// Boton "Instalar app": Android/Chrome avisa cuando se puede instalar; en iPhone/iPad
// no existe ese aviso, asi que el boton explica como agregarla desde Safari.
(function () {
  const boton = document.getElementById('btn-instalar');
  if (!boton) return;

  const yaInstalada = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  if (yaInstalada) return;

  const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let avisoInstalacion = null;

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    avisoInstalacion = e;
    boton.hidden = false;
  });

  window.addEventListener('appinstalled', function () {
    boton.hidden = true;
  });

  if (esIOS) boton.hidden = false;

  boton.addEventListener('click', function () {
    if (avisoInstalacion) {
      avisoInstalacion.prompt();
      avisoInstalacion.userChoice.finally(function () {
        avisoInstalacion = null;
        boton.hidden = true;
      });
    } else if (esIOS) {
      window.alert('Para instalar la app: toca el boton Compartir de Safari (el cuadrito con la flecha hacia arriba) y luego "Agregar a inicio".');
    }
  });
})();

// Al salir se borran las pantallas guardadas en el equipo (tienen datos de clientes).
document.addEventListener('submit', function (e) {
  if (e.target.getAttribute('action') !== '/logout') return;
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage('borrar-paginas');
  }
});

// ---------- Aviso de "sin conexion" ----------
// Sin internet se pueden consultar las pantallas ya abiertas, pero no guardar cambios:
// se muestra un aviso arriba y se frenan los formularios con un mensaje claro.
(function () {
  const aviso = document.createElement('div');
  aviso.className = 'aviso-offline';
  aviso.setAttribute('role', 'status');
  aviso.textContent = 'Sin conexion: estas viendo la ultima copia guardada. Los cambios no se pueden guardar hasta que vuelva el internet.';
  aviso.hidden = navigator.onLine;
  document.body.prepend(aviso);

  window.addEventListener('online', function () { aviso.hidden = true; });
  window.addEventListener('offline', function () { aviso.hidden = false; });

  document.addEventListener('submit', function (e) {
    const metodo = (e.target.getAttribute('method') || 'GET').toUpperCase();
    if (metodo === 'POST' && !navigator.onLine) {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.alert('No hay conexion a internet. Intenta de nuevo cuando vuelva la señal.');
    }
  }, true);
})();
