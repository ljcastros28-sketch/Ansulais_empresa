// Envio real de correo via la API HTTP de Brevo. El texto tambien se sigue mostrando
// siempre en pantalla para copiar/enviar a mano, por si esto falla o mientras no este
// configurado: nada del sistema depende de que este envio funcione.

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

function remitente() {
  const emailFrom = process.env.EMAIL_FROM || '';
  const match = /^(.*)<(.+)>$/.exec(emailFrom);
  if (match) {
    return { name: match[1].trim().replace(/^"|"$/g, ''), email: match[2].trim() };
  }
  return { name: 'Ansulais', email: emailFrom };
}

async function enviarCorreo({ to, subject, body }) {
  const apiKey = process.env.BREVO_API_KEY;

  if (!apiKey) {
    console.log(`[correo no configurado] Para: ${to} | Asunto: ${subject}`);
    return { enviado: false, motivo: 'correo_no_configurado' };
  }

  const respuesta = await fetch(BREVO_API_URL, {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: remitente(),
      to: [{ email: to }],
      subject,
      textContent: body,
    }),
  });

  if (!respuesta.ok) {
    const detalle = await respuesta.text();
    throw new Error(`Brevo respondio ${respuesta.status}: ${detalle}`);
  }

  return { enviado: true };
}

module.exports = { enviarCorreo };
