// Condiciones generales de venta de Ansulais, usadas en los correos automaticos.
// Editar aqui cuando cambien las politicas de la empresa (no requiere tocar el resto del codigo).
//
// IMPORTANTE: este texto viene del documento "Ansulais_Condiciones_Generales.pdf", el cual
// esta marcado como borrador de trabajo pendiente de revision por un abogado. Confirmar que
// ya fue aprobado antes de enviarlo de forma automatica a clientes reales.

const textoCompleto = `CONDICIONES GENERALES DE VENTA - ANSULAIS

1. Garantia del producto
El mueble cuenta con garantia de un (1) año a partir de la fecha de entrega, la cual cubre defectos derivados de la calidad del material o de la fabricacion. Esta garantia no cubre: rayones, quemaduras, rasgaduras, daños por exposicion a temperaturas extremas (objetos calientes o frios), ni daños en la pintura o el material causados por el uso, manipulacion o negligencia del cliente.

2. Accesorios de cortesia
Los accesorios entregados como cortesia junto con el mueble (ej. felpas protectoras) no hacen parte del valor comercial del producto ni de su garantia. Su desgaste por uso normal y su eventual reposicion corren por cuenta del cliente.

3. Forma de pago
Se requiere un anticipo del 50% del valor total del mueble para dar inicio al pedido. El 50% restante se cancela contraentrega.

4. Cancelacion del pedido por parte del cliente
El cliente cuenta con un maximo de 24 horas despues de realizado el anticipo para cancelar el pedido y recibir el reembolso del 100% del valor abonado. Pasado este plazo, no se realizaran reembolsos, dado que el almacen da inicio al proceso de fabricacion y compra de materiales.

5. No recepcion del producto por parte del cliente
Si una vez fabricado el mueble el cliente no desea recibirlo, el anticipo no sera reembolsado, y el almacen podra disponer libremente del producto (incluyendo su venta a un tercero). Si transcurridos ocho (8) dias calendario desde la notificacion de que el pedido esta listo el cliente no lo recibe y no es posible contactarlo por los medios registrados (WhatsApp, telefono o correo electronico), el almacen queda en libertad de disponer del producto sin obligacion de reembolso del anticipo.

6. Tiempo estimado de fabricacion
El tiempo estimado de fabricacion es de 20 dias calendario, contados a partir de la confirmacion del anticipo.

7. Retrasos por parte del almacen
El almacen podra tener retrasos de maximo 10 dias habiles contados a partir de la fecha de entrega acordada con el cliente. De no cumplirse este plazo, se aplicara un descuento del 2% sobre el precio del mueble (salvo que el retraso se deba a demoras de terceros en el suministro de materiales, o si el mueble ya estaba listo y el cliente no lo recibio en la fecha pactada).

8. Retrasos por parte del cliente
Si el cliente retrasa mas de 5 dias habiles la fecha de entrega pactada: si la compra fue igual o superior a $2.600.000 COP dentro de Bogota (transporte incluido sin costo), el cliente debera asumir el costo del traslado; si la compra correspondia a un envio nacional (transporte ya asumido por el cliente), se cobrara un 2% adicional sobre el valor total del pedido.

9. Costos de transporte
Entregas fuera de Bogota: el costo de traslado corre por cuenta del cliente. Entregas dentro de Bogota: el costo de traslado es asumido por el almacen unicamente en compras a partir de $2.600.000 COP; para compras inferiores, el costo de traslado corre por cuenta del cliente.

10. Responsabilidad por daños posteriores a la entrega
El almacen no se hace responsable por daños al mueble ocasionados por el cliente despues de la entrega, incluyendo mal uso, negligencia o modificaciones no autorizadas.

11. Cambios y devoluciones
Al tratarse de productos fabricados bajo pedido y a medida, no aplica cambio ni devolucion una vez el cliente ha aprobado el diseño y las especificaciones, salvo en los casos cubiertos por la garantia (clausula 1).

Ansulais - Cra 51 #76-32, Bogota D.C.`;

// Nota corta para el recordatorio de un dia antes de la entrega (basada en la clausula 5 y 8).
const notaRetrasoCliente =
  'Recuerda que, segun nuestras condiciones generales de venta, si retrasas la recepcion del pedido ' +
  'mas de 5 dias habiles despues de la fecha acordada podrian aplicar cargos adicionales de transporte ' +
  '(o un 2% adicional sobre el valor del pedido en envios nacionales), y si pasan 8 dias calendario sin ' +
  'que sea posible contactarte, el anticipo no sera reembolsable.';

module.exports = { textoCompleto, notaRetrasoCliente };
