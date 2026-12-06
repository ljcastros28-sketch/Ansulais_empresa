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

// Ventanas que se abren sobre la pagina (notas en pantallas angostas, galeria de fotos).
// Al abrir, el foco pasa adentro; se cierran con la X, tocando afuera o con Escape.
function ventanaFlotante(ids) {
  const panel = document.getElementById(ids.panel);
  const overlay = document.getElementById(ids.overlay);
  const abrir = document.getElementById(ids.abrir);
  const cerrar = document.getElementById(ids.cerrar);
  if (!panel) return;

  function cambiar(abierto) {
    panel.classList.toggle('abierto', abierto);
    overlay.classList.toggle('abierto', abierto);
    (abierto ? cerrar : abrir).focus();
  }

  abrir.addEventListener('click', () => cambiar(true));
  cerrar.addEventListener('click', () => cambiar(false));
  overlay.addEventListener('click', () => cambiar(false));
  document.addEventListener('keydown', (e) => {
    if (!panel.classList.contains('abierto')) return;
    if (e.key === 'Escape') cambiar(false);
    if (e.key !== 'Tab') return;
    // El tabulador da la vuelta dentro de la ventana, sin irse a la pagina tapada.
    const campos = [...panel.querySelectorAll('a[href], button, input:not([type="hidden"]), textarea')];
    const [primero, ultimo] = [campos[0], campos[campos.length - 1]];
    if (document.activeElement === (e.shiftKey ? primero : ultimo)) {
      e.preventDefault();
      (e.shiftKey ? ultimo : primero).focus();
    }
  });
}

ventanaFlotante({ panel: 'panel-notas', overlay: 'notas-overlay', abrir: 'btn-notas-flotante', cerrar: 'btn-cerrar-notas' });
ventanaFlotante({ panel: 'fotos-modal', overlay: 'fotos-overlay', abrir: 'btn-abrir-fotos', cerrar: 'btn-cerrar-fotos' });

// Buscador y filtro por estado de las listas (Pedidos e Historial), sin recargar la pagina.
(function () {
  const buscador = document.getElementById('buscador');
  if (!buscador) return;

  const campo = document.getElementById('buscar');
  const sinResultados = document.getElementById('sin-resultados');
  const tarjetas = [...document.querySelectorAll('.tarjeta[data-buscar]')];
  const botones = [...buscador.querySelectorAll('[data-filtro]')];
  let estado = '';

  // Sin tildes ni mayusculas: "jose" encuentra "José".
  const simple = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  function filtrar() {
    const palabras = simple(campo.value).split(/\s+/).filter(Boolean);
    let visibles = 0;
    tarjetas.forEach((t) => {
      const textoTarjeta = simple(t.dataset.buscar);
      const coincide = (!estado || t.dataset.estado === estado) && palabras.every((p) => textoTarjeta.includes(p));
      t.hidden = !coincide;
      if (coincide) visibles++;
    });
    sinResultados.textContent = visibles ? '' : 'No se encontraron pedidos.';
  }

  campo.addEventListener('input', filtrar);
  botones.forEach((boton) => boton.addEventListener('click', () => {
    estado = boton.dataset.filtro;
    botones.forEach((b) => {
      b.classList.toggle('activo', b === boton);
      b.setAttribute('aria-pressed', String(b === boton));
    });
    filtrar();
  }));

  // Al volver con "atras" el navegador puede conservar lo escrito en el buscador.
  window.addEventListener('pageshow', filtrar);
})();

// Boton "Volver atras" de las paginas de error.
document.addEventListener('click', function (e) {
  if (!e.target.closest('[data-volver]')) return;
  if (history.length > 1) history.back();
  else location.href = '/pedidos';
});

// Boton "Mostrar clave" del inicio de sesion.
document.addEventListener('click', function (e) {
  const boton = e.target.closest('[data-mostrar-clave]');
  if (!boton) return;
  const campo = document.getElementById(boton.dataset.mostrarClave);
  const mostrar = campo.type === 'password';
  campo.type = mostrar ? 'text' : 'password';
  boton.textContent = mostrar ? 'Ocultar clave' : 'Mostrar clave';
});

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
  if (!e.target.matches('[data-autoenviar]') || !e.target.form) return;
  // requestSubmit (y no submit) para que se muestre el indicador de "cargando".
  if (e.target.form.requestSubmit) e.target.form.requestSubmit();
  else e.target.form.submit();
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
      window.alert('Para instalar la app: toca el botón Compartir de Safari (el cuadrito con la flecha hacia arriba) y luego "Agregar a inicio".');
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
  aviso.textContent = 'Sin conexión: estás viendo la última copia guardada. Los cambios no se pueden guardar hasta que vuelva el internet.';
  aviso.hidden = navigator.onLine;
  document.body.prepend(aviso);

  window.addEventListener('online', function () { aviso.hidden = true; });
  window.addEventListener('offline', function () { aviso.hidden = false; });

  document.addEventListener('submit', function (e) {
    const metodo = (e.target.getAttribute('method') || 'GET').toUpperCase();
    if (metodo === 'POST' && !navigator.onLine) {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.alert('No hay conexión a internet. Intenta de nuevo cuando vuelva la señal.');
    }
  }, true);
})();

// ---------- Indicador de "cargando" ----------
// Al tocar un enlace o enviar un formulario se muestra de inmediato una barra arriba y el
// boton pasa a "Guardando…" con una ruedita. Ademas evita el doble toque (que podia crear
// pedidos duplicados). Si tarda mucho, se avisa que el servidor puede estar despertando.
(function () {
  const barra = document.createElement('div');
  barra.className = 'barra-carga';
  barra.setAttribute('aria-hidden', 'true');

  const aviso = document.createElement('div');
  aviso.className = 'aviso-carga';
  aviso.setAttribute('role', 'status');
  aviso.hidden = true;

  document.body.append(barra, aviso);

  let temporizadorLento = null;
  let botonesCargando = [];

  function ruedita() {
    const s = document.createElement('span');
    s.className = 'ruedita';
    s.setAttribute('aria-hidden', 'true');
    return s;
  }

  function mostrarAviso(texto) {
    aviso.textContent = '';
    aviso.append(ruedita(), document.createTextNode(texto));
    aviso.hidden = false;
  }

  function iniciarCarga(textoAviso) {
    barra.classList.add('activa');
    if (textoAviso) mostrarAviso(textoAviso);
    clearTimeout(temporizadorLento);
    temporizadorLento = setTimeout(function () {
      mostrarAviso('Está tardando más de lo normal… Si la app estuvo un rato sin usarse, el servidor puede tardar hasta un minuto en despertar.');
    }, 6000);
  }

  function terminarCarga() {
    barra.classList.remove('activa');
    aviso.hidden = true;
    clearTimeout(temporizadorLento);
    botonesCargando.forEach(function (b) {
      b.disabled = false;
      b.classList.remove('cargando');
      if (b.dataset.htmlOriginal) b.innerHTML = b.dataset.htmlOriginal;
    });
    botonesCargando = [];
    document.querySelectorAll('form[data-enviando]').forEach(function (f) { delete f.dataset.enviando; });
  }

  // Al volver con "atras" el navegador puede mostrar la pagina tal como quedo: se limpia.
  window.addEventListener('pageshow', terminarCarga);

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const enlace = e.target.closest('a[href]');
    if (!enlace || enlace.target || enlace.hasAttribute('download')) return;

    const url = new URL(enlace.href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;

    iniciarCarga();

    // En el menu inferior, el boton tocado se marca al instante.
    if (enlace.classList.contains('nav-inferior-item')) {
      document.querySelectorAll('.nav-inferior-item.activo').forEach(function (a) { a.classList.remove('activo'); });
      enlace.classList.add('activo');
    }
  });

  document.addEventListener('submit', function (e) {
    if (e.defaultPrevented) return; // cancelado (confirmacion "No" o sin conexion)
    const form = e.target;
    if (form.hasAttribute('data-descarga')) return; // descarga un archivo, no cambia de pantalla

    if (form.dataset.enviando) {
      e.preventDefault(); // doble toque: ya se esta enviando
      return;
    }
    form.dataset.enviando = '1';

    const textoCarga = form.dataset.textoCargando || 'Guardando…';
    const boton = e.submitter || form.querySelector('[type="submit"]');
    if (boton) {
      boton.dataset.htmlOriginal = boton.innerHTML;
      boton.classList.add('cargando');
      boton.textContent = '';
      boton.append(ruedita(), document.createTextNode(textoCarga));
      // Se deshabilita justo despues del envio, para no interferir con el.
      setTimeout(function () { boton.disabled = true; }, 0);
      botonesCargando.push(boton);
    }

    // Formularios sin boton visible (ej. subir fotos): el aviso muestra que esta pasando.
    iniciarCarga(boton && boton.offsetParent !== null ? null : textoCarga);
  });
})();
