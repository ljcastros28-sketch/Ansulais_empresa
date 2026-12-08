# Ansulais · Sistema interno de pedidos

Panel interno (no publico) para gestionar pedidos: registrar clientes y productos, dar
seguimiento a fabricacion, coordinar entregas, archivar el historial y ver estadisticas
de ventas. Es un proyecto separado de la pagina publica del catalogo.

## Servicios que usa

Todo corre en planes gratuitos, pensado para 2 usuarios:

- **Turso** — base de datos (SQLite en la nube)
- **Cloudinary** — almacenamiento de fotos
- **Brevo** — envio de correos automaticos (requiere un dominio propio autenticado; ver
  abajo)
- **Render** (o cualquier hosting de Node) — donde corre la app

## Requisitos

- Node.js 22.5 o superior
- Cuentas creadas en Turso, Cloudinary y Brevo, con sus credenciales a mano

## Instalacion

```bash
cd ansulais-pedidos
npm install
cp .env.example .env
```

Completa `.env` con las credenciales de cada servicio (ver comentarios dentro del
archivo). Nunca subas `.env` a git — ya esta en `.gitignore`.

## Configurar la clave de acceso

La clave compartida nunca se guarda en texto plano ni en el codigo fuente: se guarda
como hash dentro de `.env`.

```bash
npm run set-password
```

El comando pide la clave (minimo 12 caracteres, con letras y numeros) sin que quede en
el historial de la terminal.

Pueden volver a correr este comando cuando quieran cambiar la clave.

## Arrancar el sistema

```bash
npm start
```

Por defecto queda disponible en `http://localhost:3000`.

## Como funciona

- **Nuevo pedido**: fecha del pedido (hoy por defecto; se puede poner una fecha pasada
  para registrar pedidos de dias atras), cedula, nombre, direccion, correo, telefono,
  metodo de pago, anticipo y productos (descripcion, cantidad, costo). El total y el
  saldo pendiente se calculan solos. La casilla "Correo al cliente" (sin marcar por
  defecto) decide si se manda el correo de confirmacion (o el recibo, en ventas
  inmediatas).
- **Pedidos**: lista de pedidos activos. Al entrar a uno se ve cada producto con su
  estado (En fabricacion / Finalizado), notas internas, y una galeria de fotos.
- **Editar pedido**: boton en el detalle (tambien en el historial) para corregir datos del
  cliente, productos, fechas y pago. No envia correos. Si cambia el correo del cliente, los
  correos ya enviados vuelven a aparecer como "no enviados".
- Correos al cliente (solo si tiene correo registrado):
  1. Confirmacion: opcional, con la casilla al crear el pedido o despues con un boton.
  2. "Tu pedido esta listo": manual. El boton aparece solo cuando TODOS los productos
     estan listos. Marcar productos como listos nunca envia correos.
  3. Recordatorio de entrega: manual, con un boton.
  4. "En ruta": manual, con un boton (tambien se puede marcar en ruta sin correo).
  5. Recibo final: manual, con un boton en el detalle del historial. Marcar como entregado
     nunca envia correos. En ventas inmediatas tambien se puede pedir con la casilla del
     formulario.
- **Marcar como entregado**: mueve el pedido de "Pedidos" a "Historial" (no se borra,
  queda archivado).
- **Ventas**: totales por semana, mes o año, con un grafico comparativo.
- **WhatsApp**: los mensajes que se envian manualmente incluyen un boton `wa.me/...`
  con el texto ya listo (no usa la API oficial de WhatsApp).
- **Eliminar pedido**: borra un pedido de forma permanente (incluyendo sus fotos en
  Cloudinary) desde la opcion "Eliminar este pedido", al final de su detalle.

## App en el celular o la tablet

El sistema se puede instalar como app (icono en la pantalla de inicio, pantalla
completa, menu inferior con iconos). Sigue funcionando sobre el mismo servidor en Render.

- **Android (Chrome)**: abrir la pagina, iniciar sesion y tocar "Instalar app" arriba
  (o menu ⋮ → "Instalar aplicacion").
- **iPhone / iPad (Safari)**: boton Compartir → "Agregar a inicio".

Sin internet se pueden consultar las pantallas que ya se abrieron en ese equipo, pero no
guardar cambios. Al cerrar sesion se borran esas copias. Si cambian los iconos, se
regeneran con `node scripts/generar-iconos.js`.

## Correo (Brevo)

`utils/email.js` envia por la API HTTP de Brevo (`BREVO_API_KEY` en `.env`). Para que
funcione, el remitente (`EMAIL_FROM`) debe estar:

1. Agregado y verificado como "Sender" en Brevo.
2. Con su dominio autenticado (registros DKIM/DMARC en el DNS del dominio) — un correo
   `@gmail.com` o similar **no puede autenticarse** y Brevo rechazara el envio. Se
   necesita un dominio propio.

Si el correo no esta configurado o falla, el sistema no se rompe: siempre se puede ver
el texto en pantalla para copiar y enviar a mano, ademas del boton de WhatsApp.

## Fotos (Cloudinary)

`utils/almacenFotos.js` sube cada foto directo a Cloudinary (no se guardan en el disco
del servidor, ya que en la mayoria de hostings gratuitos el disco no es persistente).

## Base de datos (Turso)

`db/database.js` se conecta a una base de datos Turso (SQLite en la nube) usando
`TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`. El esquema y las migraciones se crean solos
al arrancar el servidor.

## Estructura

```
server.js              arranque del servidor
db/database.js         conexion y esquema (Turso)
middleware/auth.js      proteccion de rutas por sesion
routes/                 auth, pedidos, historial, ventas
utils/mensajes.js       generacion de los textos (avisos, recordatorio, recibo)
utils/whatsapp.js       construccion del link wa.me
utils/email.js          envio de correo via Brevo
utils/almacenFotos.js   subida/borrado de fotos en Cloudinary
utils/ventas.js         agrupacion de ventas por periodo
views/                  paginas EJS
public/                 CSS y JS del navegador
scripts/migrar-a-turso.js  migracion unica desde un SQLite local viejo (si aplica)
```
