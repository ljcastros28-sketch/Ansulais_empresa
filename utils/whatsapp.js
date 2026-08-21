const DEFAULT_COUNTRY_CODE = process.env.DEFAULT_COUNTRY_CODE || '57';

// Normaliza un numero de telefono colombiano/generico a formato wa.me (solo digitos, con codigo de pais)
function normalizarTelefono(telefono) {
  let digitos = String(telefono || '').replace(/\D/g, '');
  if (!digitos) return '';

  if (digitos.startsWith('00')) digitos = digitos.slice(2);

  if (!digitos.startsWith(DEFAULT_COUNTRY_CODE) && digitos.length <= 10) {
    digitos = DEFAULT_COUNTRY_CODE + digitos;
  }
  return digitos;
}

function buildWhatsAppLink(telefono, texto) {
  const numero = normalizarTelefono(telefono);
  const params = new URLSearchParams({ text: texto });
  return `https://wa.me/${numero}?${params.toString()}`;
}

module.exports = { normalizarTelefono, buildWhatsAppLink };
