# Rifas Vibras

App (PWA) de rifas de 2 o 3 cifras con la lotería — **Vibras Positivas HM**.

- Los clientes eligen uno o varios números, los separan con nombre, WhatsApp y ciudad, y ven cómo pagar (Nequi, Bre-B) y el botón para mandar el comprobante por WhatsApp.
- Todo se guarda en **Netlify Blobs**: cuando alguien separa un número, sale ocupado en todos los celulares. Si dos personas cogen el mismo número al tiempo, solo queda el primero.
- Panel de administrador en `/admin.html`: ventas, marcar pagado, liberar, venta directa, configuración de la rifa, foto del premio, resultado de la lotería con ganadores, CSV, imprimir y nueva rifa.
- Español e inglés. Hora real de Colombia.

## Publicar en Netlify
1. Netlify > Add new project > Import from GitHub > `haroldco45/rifas-vibras`.
2. No hay que cambiar nada: `netlify.toml` ya dice la carpeta `public` y las funciones.
3. Nombre del sitio: `rifas-vibras` (así la vista previa al compartir queda bien).
4. Entra a `/admin.html` y crea la clave la primera vez. (Opcional: variable de entorno `ADMIN_KEY` para fijarla desde Netlify.)
