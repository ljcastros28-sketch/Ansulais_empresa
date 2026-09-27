// Genera los iconos de la app instalable (pantalla de inicio del celular/tablet).
// Uso: node scripts/generar-iconos.js
// Para cambiar el diseno, edita el SVG de abajo y vuelve a correrlo.

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const carpeta = path.join(__dirname, '..', 'public', 'iconos');
fs.mkdirSync(carpeta, { recursive: true });

// Una "A" blanca sobre negro, dentro de la zona segura del 80% central: Android recorta
// los iconos en circulo, gota, etc., y asi la letra nunca queda cortada.
const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#000000"/>
  <path fill="#ffffff" fill-rule="evenodd"
    d="M226 112 H286 L396 400 H330 L308 338 H204 L182 400 H116 Z M224 282 H288 L256 190 Z"/>
  <rect x="146" y="424" width="220" height="14" rx="7" fill="#ffffff" opacity="0.55"/>
</svg>`;

const salidas = [
  { archivo: 'icon-192.png', lado: 192 },
  { archivo: 'icon-512.png', lado: 512 },
  { archivo: 'icon-maskable-512.png', lado: 512 },
  { archivo: 'apple-touch-icon.png', lado: 180 },
  { archivo: 'favicon-32.png', lado: 32 },
];

(async () => {
  for (const { archivo, lado } of salidas) {
    await sharp(Buffer.from(svg)).resize(lado, lado).png().toFile(path.join(carpeta, archivo));
    console.log(`Generado public/iconos/${archivo}`);
  }
})();
