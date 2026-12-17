# Mapa de sismos recientes · Ecuador

Mapa web que muestra los sismos recientes e históricos de Ecuador sobre las fallas activas conocidas, con perfiles de profundidad, mecanismos focales, gráficos y un modo para usar en campo sin conexión. Es una página estática (HTML + JavaScript con [Leaflet](https://leafletjs.com/)), sin servidor propio, y funciona en el celular.

**Ver el mapa:** https://henryconteron.github.io/mapa-sismos/

## Qué hace

- Al abrirse, consulta los sismos de los últimos 30 días en Ecuador (incluida la zona costa afuera) en USGS, EMSC y la copia del IG-EPN.
- Filtros por fecha (24 h, 7, 30, 90 o 365 días, o un rango propio), magnitud mínima, profundidad y zona (Ecuador completo, zona subandina norte o lo que se ve en el mapa).
- Color según la profundidad del hipocentro y tamaño según la magnitud.
- Ventana con magnitud, hora local de Ecuador y UTC, profundidad, coordenadas y enlace a la ficha del evento en la fuente.
- Une los eventos que aparecen en varias fuentes (≤ 30 s y ≤ 60 km de diferencia) y guarda el enlace a todas. Si el IG-EPN tiene el evento, se muestra su localización; si no, la de USGS y luego la de EMSC.
- Capa de fallas activas con su tipo, buzamiento, tasa de deslizamiento y referencia cuando la base las trae.
- Capa para trazas propias: se lee del archivo `data/falla_porotoyacu.geojson` o se carga cualquier GeoJSON desde el panel (se dibuja solo en el navegador).

### Gráficos, exportación y enlace

- **Gráficos** de magnitud contra tiempo, número acumulado de sismos y distribución frecuencia-magnitud, siempre con los sismos que pasan los filtros. Al pasar el cursor o tocar un punto se ve el sismo.
- **Mc y valor b**: Mc por máxima curvatura (+0.2, Woessner y Wiemer 2005) y b por máxima verosimilitud (Aki 1965; Utsu). Son una estimación rápida: si mezclan tipos de magnitud (mb, ML, Mw…) el mapa lo avisa, porque el resultado pierde sentido.
- **Exportar** los sismos visibles a CSV (se abre bien en Excel, con tildes) o GeoJSON (para QGIS o ArcGIS).
- **Copiar enlace**: la dirección guarda la vista, el mapa base, los filtros, el perfil y las capas activas, así que otra persona abre el mismo mapa.

### Perfil de profundidad y cercanía a fallas

- **Perfil**: se marcan dos puntos A y B en el mapa (se pueden arrastrar) y un ancho de franja; el perfil muestra la profundidad de los sismos de esa franja a lo largo de A–B, y dónde la línea cruza trazas de falla.
- **Cercanía a fallas**: la ventana de cada sismo indica la traza más cercana y su distancia, y la de cada falla cuenta los sismos dentro de un radio elegido. Hay una tabla de fallas ordenada por número de sismos cercanos.
- Es cercanía en superficie, no atribución: una falla buzante puede estar lejos de su traza en profundidad, y los epicentros de catálogos globales pueden tener errores de varios kilómetros.

### Mecanismos focales

- Muestra como "pelotas de playa" los tensores de momento de USGS (por defecto M ≥ 5 desde 1976, hasta 150 eventos), con los dos planos nodales y el tipo de mecanismo. Uno de los dos planos es auxiliar; los datos solos no dicen cuál es la falla.
- Se puede cargar un CSV propio con mecanismos (separado por comas o punto y coma, decimales con punto o coma). Columnas reconocidas: `lat`, `lon`, `prof`, `mag`, `rumbo`/`strike`, `buz`/`dip`, `desliz`/`rake` y opcionalmente `fecha` e `id` (también acepta los nombres de columna de Vaca et al., 2019, como `la_i`, `lo_i`, `az1`, `dp1`, `rk1`). El archivo se lee solo en el navegador.

### Sismicidad histórica y línea de tiempo

- Capa con el catálogo **ISC-GEM** (sismos instrumentales desde 1904, M ≥ 5.5 por defecto), dibujada con borde punteado para no confundirla con la reciente. Se puede usar en los gráficos, el perfil y la exportación.
- **Línea de tiempo**: un deslizador recorta los sismos hasta una fecha y un botón la reproduce, para ver cómo avanza una secuencia.

### Modo campo (sin conexión)

- La página se puede instalar como app en el celular ("Agregar a pantalla de inicio") y abre sin internet.
- Guarda los últimos sismos consultados; si no hay conexión, muestra esos y la fecha en que se guardaron.
- Guarda las zonas del mapa base que ya se vieron (hasta unas 800 teselas). No descarga zonas por adelantado: para tener una zona en campo, recórrela antes con conexión a los niveles de acercamiento que vayas a usar. Si un servidor de mapas no lo permite, esa capa no queda guardada.
- **Mi ubicación** usa el GPS del celular y muestra las trazas de falla más cercanas y los sismos cargados a ≤ 25 km.

## Fuentes de datos

| Dato | Fuente | Acceso |
|---|---|---|
| Sismos | [USGS, servicio FDSN de eventos](https://earthquake.usgs.gov/fdsnws/event/1/) | Consulta en vivo, GeoJSON, sin clave |
| Sismos | [EMSC, Seismic Portal FDSN](https://www.seismicportal.eu/fdsn-wsevent.html) | Consulta en vivo, GeoJSON, sin clave |
| Sismos | [IG-EPN, últimos sismos](https://www.igepn.edu.ec/portal/sismos/index2.html) | Copia automática cada 30 minutos (ver abajo) |
| Fallas activas | [GEM Global Active Faults Database (GAF-DB)](https://github.com/GEMScienceTools/gem-global-active-faults) | Recorte para Ecuador en `data/fallas_gem_ecuador.geojson` |
| Sismos históricos | [ISC-GEM](https://www.isc.ac.uk/iscgem/), consultado a través del servicio FDSN de USGS (`catalog=iscgem`) | Consulta en vivo |
| Mecanismos focales | Tensores de momento de USGS (`producttype=moment-tensor`) | Consulta en vivo |
| Mapas base | OpenStreetMap, OpenTopoMap, Esri World Imagery | Teselas públicas |

### Sismos del IG-EPN

El catálogo oficial de Ecuador es el del [Instituto Geofísico de la EPN](https://www.igepn.edu.ec/portal/sismos/index2.html), pero no tiene un servicio de datos que otra página pueda leer. Por eso el sitio se publica con GitHub Actions (`.github/workflows/pages.yml`): cada 30 minutos, y en cada cambio del código, `scripts/igepn.mjs` lee la tabla pública de últimos sismos del IG-EPN, la une con la copia ya publicada y deja el resultado en `data/igepn.json` dentro del sitio. Esa copia no se guarda en el repositorio.

- La tabla del IG-EPN muestra sus 50 sismos más recientes. La copia empieza a acumular desde que se activa y guarda hasta 400 días.
- Si el IG-EPN cambia el formato de su página, la lectura falla, el mapa sigue mostrando la última copia buena y lo indica en la barra de estado.
- GitHub apaga los flujos programados de un repositorio público tras 60 días sin actividad; se reactivan desde la pestaña Actions.
- Los horarios de GitHub Actions pueden retrasarse varios minutos en momentos de mucha carga.
- Los datos son del IG-EPN, que no publica una licencia para ellos. Para usos formales, consulta su catálogo oficial.

Para que funcione, en *Settings > Pages* la opción *Source* debe estar en **GitHub Actions**.

Las localizaciones y magnitudes de USGS y EMSC pueden diferir de las del IG-EPN, sobre todo para sismos pequeños. El IG-EPN usa sobre todo magnitud local (MLv), así que mezclar fuentes en el gráfico frecuencia-magnitud mezcla tipos de magnitud.

### Fallas (GEM GAF-DB)

El archivo `data/fallas_gem_ecuador.geojson` contiene las fallas de la GEM GAF-DB cuya traza cae entre 6° S y 3° N, y entre 82.5° O y 74.5° O (196 trazas, coordenadas redondeadas a 4 decimales). Para Ecuador, la base reúne los catálogos *Active Tectonics of the Andes* y *SARA*.

Cita: Styron, R., y Pagani, M. (2020). The GEM Global Active Faults Database. *Earthquake Spectra*, 36(1_suppl), 160–180. https://doi.org/10.1177/8755293020944182

Ese archivo se distribuye bajo la licencia de la base original, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), no bajo la licencia MIT del código.

### Mecanismos focales de Ecuador (Vaca et al., 2019)

El catálogo de mecanismos focales de Vaca et al. (2019) en [Mendeley Data](https://doi.org/10.17632/js6dd6skfp.1) no indica una licencia que permita volver a publicarlo, así que no se incluye en este repositorio. Quien lo tenga puede cargarlo desde el panel como CSV propio.

Cita: Vaca, S., Vallée, M., Nocquet, J.-M., y Alvarado, A. (2019). Active deformation in Ecuador enlightened by a new waveform-based catalog of earthquake focal mechanisms. *Journal of South American Earth Sciences*, 93. Datos: https://doi.org/10.17632/js6dd6skfp.1

## Estructura del código

| Archivo | Qué hace |
|---|---|
| `index.html`, `style.css` | Página y estilos |
| `js/util.js` | Funciones comunes (colores, fechas, distancias, descargas) |
| `js/fuentes.js` | Consultas a USGS, EMSC, ISC-GEM y la copia del IG-EPN, y unión de eventos repetidos |
| `js/analisis.js` | Proyección, índice de fallas, distancias a trazas, perfil, Mc y valor b |
| `js/beachball.js` | Cálculo y dibujo de mecanismos focales |
| `js/graficos.js` | Gráficos en canvas |
| `js/app.js` | Mapa, filtros, ventanas, exportación y enlace |
| `js/perfil.js`, `js/mecanismos.js`, `js/historico.js`, `js/campo.js` | Cada mejora por separado |
| `sw.js`, `manifest.webmanifest` | Funcionamiento sin conexión e instalación como app |
| `scripts/igepn.mjs`, `.github/workflows/pages.yml` | Copia automática de los sismos del IG-EPN y publicación del sitio |

## Traza de la Falla Porotoyacu

La Falla Porotoyacu no está en la GEM GAF-DB. Para mostrarla, reemplaza el contenido de `data/falla_porotoyacu.geojson` con la traza en GeoJSON:

- Geometría `LineString` o `MultiLineString` (un `Feature` por segmento si hay varios).
- Coordenadas en WGS84 (EPSG:4326), en orden longitud, latitud.
- Propiedades opcionales que el mapa muestra: `name`, `slip_type`, `average_dip`, `dip_dir`, `net_slip_rate`, `reference`.

Ejemplo de estructura:

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": { "name": "Falla Porotoyacu", "slip_type": "Reverse", "reference": "..." },
      "geometry": { "type": "LineString", "coordinates": [[-77.80, -0.90], [-77.75, -0.85]] }
    }
  ]
}
```

(Las coordenadas del ejemplo son solo de forma, no la traza real.)

## Uso local

Abre una terminal en la carpeta del proyecto y sirve los archivos, por ejemplo:

```bash
python3 -m http.server 8000
```

Luego entra a http://localhost:8000. En local no hay copia del IG-EPN; para generarla, ejecuta `node scripts/igepn.mjs .` (necesita Node 18 o más reciente). Abrir `index.html` directamente con doble clic no carga las capas de `data/` ni el modo sin conexión, por las restricciones del navegador.

## Licencia

Código bajo licencia [MIT](LICENSE). Los datos de fallas en `data/fallas_gem_ecuador.geojson` siguen la licencia CC BY-SA 4.0 de la GEM GAF-DB.
