// Genera el hash de la clave compartida y lo guarda en .env (nunca en texto plano).
// Uso recomendado (la clave no queda en el historial de la terminal):
//   npm run set-password
// Tambien funciona pasandola directo: npm run set-password -- "la-clave-nueva"

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const bcrypt = require('bcryptjs');

const envPath = path.join(__dirname, '..', '.env');
const LARGO_MINIMO = 12;

function pedirClave() {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('Escribe la nueva clave de acceso: ', (respuesta) => {
      rl.close();
      resolve(respuesta);
    });
  });
}

function problemasDeClave(clave) {
  const problemas = [];
  if (clave.length < LARGO_MINIMO) problemas.push(`debe tener al menos ${LARGO_MINIMO} caracteres`);
  if (!/[a-zA-Z]/.test(clave) || !/\d/.test(clave)) problemas.push('debe combinar letras y numeros');
  if (/^(.)\1+$/.test(clave)) problemas.push('no puede ser un solo caracter repetido');
  return problemas;
}

async function main() {
  const nuevaClave = process.argv[2] || (await pedirClave());

  if (!nuevaClave) {
    console.error('No se escribio ninguna clave.');
    process.exit(1);
  }

  const problemas = problemasDeClave(nuevaClave);
  if (problemas.length > 0) {
    console.error(`Clave muy debil: ${problemas.join(', ')}.`);
    process.exit(1);
  }

  const hash = bcrypt.hashSync(nuevaClave, 12);

  let contenido = '';
  if (fs.existsSync(envPath)) {
    contenido = fs.readFileSync(envPath, 'utf8');
  } else {
    const ejemploPath = path.join(__dirname, '..', '.env.example');
    contenido = fs.existsSync(ejemploPath) ? fs.readFileSync(ejemploPath, 'utf8') : '';
  }

  if (/^APP_PASSWORD_HASH=.*$/m.test(contenido)) {
    contenido = contenido.replace(/^APP_PASSWORD_HASH=.*$/m, () => `APP_PASSWORD_HASH=${hash}`);
  } else {
    contenido += `\nAPP_PASSWORD_HASH=${hash}\n`;
  }

  fs.writeFileSync(envPath, contenido, 'utf8');
  console.log('Clave actualizada correctamente en .env');
  console.log('Si la app corre en Render, copia tambien el nuevo APP_PASSWORD_HASH en sus variables de entorno.');
}

main();
