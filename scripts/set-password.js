// Genera el hash de la clave compartida y lo guarda en .env (nunca en texto plano).
// Uso: npm run set-password -- "la-clave-nueva"

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const nuevaClave = process.argv[2];
const envPath = path.join(__dirname, '..', '.env');

if (!nuevaClave) {
  console.error('Uso: npm run set-password -- "la-clave-nueva"');
  process.exit(1);
}

const hash = bcrypt.hashSync(nuevaClave, 10);

let contenido = '';
if (fs.existsSync(envPath)) {
  contenido = fs.readFileSync(envPath, 'utf8');
} else {
  const ejemploPath = path.join(__dirname, '..', '.env.example');
  contenido = fs.existsSync(ejemploPath) ? fs.readFileSync(ejemploPath, 'utf8') : '';
}

if (/^APP_PASSWORD_HASH=.*$/m.test(contenido)) {
  contenido = contenido.replace(/^APP_PASSWORD_HASH=.*$/m, `APP_PASSWORD_HASH=${hash}`);
} else {
  contenido += `\nAPP_PASSWORD_HASH=${hash}\n`;
}

fs.writeFileSync(envPath, contenido, 'utf8');
console.log('Clave actualizada correctamente en .env');
