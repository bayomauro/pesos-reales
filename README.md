# Pesos Reales

Aplicación web estática con dos herramientas sobre datos públicos de Argentina:

1. **Poder de compra**: convierte un monto del pasado a pesos de hoy según inflación (IPC), UVA o dólar (oficial, blue, MEP y CCL), con serie histórica y comparación entre patrones. El monto se puede ingresar en pesos o en dólares: si es en USD, se convierte a pesos con la venta del dólar de referencia (blue por defecto) en la fecha "Desde" y muestra el equivalente en dólares a la fecha "Hasta".
2. **Dónde guardar pesos**: ranking de rendimientos entre plazo fijo, FCI money market, criptopesos y cauciones, con tasa real contra la inflación esperada del REM. Incluye apartado de cuentas remuneradas en dólares.

Los datos salen de la API pública [ArgentinaDatos](https://argentinadatos.com) sin autenticación. No hay backend ni build: HTML, CSS y módulos ES nativos.

## Correr localmente

Los módulos ES necesitan un servidor HTTP (no abrir con `file://`):

```bash
cd pesos-reales
python3 -m http.server 8000
```

Abrir <http://localhost:8000>.

## Publicar

Cualquier hosting estático sirve (GitHub Pages, Cloudflare Pages, Netlify). Subir esta carpeta como raíz del sitio. No requiere variables de entorno.

## Estructura

```
pesos-reales/
├── index.html        # Marcado, íconos SVG y estructura de las dos secciones
├── styles.css        # Tokens de color claros/oscuros y componentes
├── app.js            # Tema, pestañas, estado en URL e inicio diferido por sección
├── api.js            # Cliente HTTP con caché en memoria y localStorage
├── datos.js          # Series (IPC, UVA, dólares), conversiones y datos del gráfico
├── chart.js          # Gráfico de línea en SVG puro con tooltip
├── format.js         # Formato es-AR, fechas y parseo de montos
├── urlstate.js       # Lectura/escritura del hash (#seccion?param=valor)
├── poder-compra.js   # Lógica de la sección 1
├── tasas.js          # Lógica de la sección 2
└── favicon.svg
```

## Endpoints usados

| Uso | Endpoint |
| --- | --- |
| Inflación mensual | `/v1/finanzas/indices/inflacion` |
| Índice UVA | `/v1/finanzas/indices/uva` |
| Dólar por casa (oficial, blue, bolsa, contadoconliqui) | `/v1/cotizaciones/dolares/{casa}` |
| Dólar por casa y fecha (alternativa puntual) | `/v1/cotizaciones/dolares/{casa}/{fecha}` |
| Plazo fijo por banco y tramo | `/v1/finanzas/tasas/plazoFijo` |
| FCI money market en pesos | `/v1/finanzas/fci/comparatasas` |
| Criptopesos | `/v1/finanzas/criptopesos` |
| Cauciones ARS | `/v1/finanzas/cauciones/ars` |
| Expectativas de inflación (REM 12 meses) | `/v1/finanzas/rem/ultimo` |
| Cuentas remuneradas USD | `/v1/finanzas/cuentas-remuneradas-usd` |

## Decisiones técnicas

- **Sin librerías externas**: no se carga Tailwind, iconos ni Chart.js por CDN. El gráfico es SVG generado a mano y los íconos son símbolos SVG inline. El único recurso externo es la API.
- **Caché**: memoria + `localStorage` con TTL por endpoint (30 min para tasas, 5 min para cauciones, 3-6 h para series históricas y REM). Si la red falla se usa el último dato cacheado.
- **Estado en URL**: monto, moneda, dólar de referencia, fechas, patrón, plazo y filtros quedan en el hash para poder compartir o recargar sin perder el contexto. Cambiar de pestaña no pisa lo cargado en la otra.
- **Dólares**: se cargan bajo demanda según el patrón o el dólar de referencia elegido (las series por casa pesan entre 300 y 550 KB). El gráfico muestrea a lo sumo 280 puntos. Para montos en USD se usa la venta del dólar de referencia en la fecha "Desde" (último dato hábil disponible) y se reutiliza la misma serie cacheada para el equivalente en USD de la fecha "Hasta".
- **Fuentes de dólar histórico relevadas**: la API de ArgentinaDatos ya cubre oficial, blue, MEP y CCL diarios desde 2011 (MEP desde 2018), sin token y con CORS abierto. La API v4 del BCRA (`api.bcra.gob.ar/estadisticas/v4.0/monetarias/4`) es abierta y trae el tipo de cambio minorista oficial desde 2010, pero solo oficial y sin cabeceras CORS para navegador. Bluelytics (`api.bluelytics.com.ar/v2/evolution.json`) trae oficial y blue desde 2011 con CORS pero pesa ~700 KB y es redundante. DolarAPI.com solo publica cotizaciones actuales, sin histórico.
- **Cálculos**: la TNA se anualiza a TEA con `(1 + tna/365)^365 - 1`; la proyección al plazo es lineal (`monto × tna × días/365`) para comparar todas las opciones con la misma vara. La tasa real usa la mediana del REM a 12 meses. Los FCI usan la `tnaEstimada` publicada y son rendimientos históricos, no garantizados.
- **Accesibilidad**: foco visible, controles de 44 px, etiquetas asociadas, `aria-pressed` en filtros y tarjetas, estados por texto además de color, `prefers-reduced-motion` y tabla que se convierte en tarjetas en mobile.

## Límites conocidos

- El IPC es mensual: si el mes de destino todavía no tiene dato publicado, el resultado se expresa en pesos del último mes disponible (se avisa en pantalla).
- El plazo fijo sin tramo vigente para el plazo elegido se muestra con la tasa general del banco del BCRA, aclarado en la tabla.
- Los datos de tasas son relevamientos; pueden tener algunos minutos de atraso respecto del homebanking.
- No es asesoramiento financiero ni incluye impuestos, comisiones o liquidez de cada instrumento.
