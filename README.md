# Mapa de sismos recientes · Ecuador

Mapa web que muestra los sismos recientes de Ecuador sobre las fallas activas conocidas. Es una página estática (HTML + JavaScript con [Leaflet](https://leafletjs.com/)), sin servidor propio, y funciona en el celular.

**Ver el mapa:** https://henryconteron.github.io/mapa-sismos/

## Qué hace

- Al abrirse, consulta en vivo los sismos de los últimos 30 días en Ecuador (incluida la zona costa afuera).
- Filtros por fecha (24 h, 7, 30, 90 o 365 días, o un rango propio), magnitud mínima, profundidad y zona (Ecuador completo, zona subandina norte o lo que se ve en el mapa).
- Color según la profundidad del hipocentro y tamaño según la magnitud.
- Ventana con magnitud, hora local de Ecuador y UTC, profundidad, coordenadas y enlace a la ficha del evento en la fuente.
- Une los eventos que aparecen en las dos fuentes (≤ 30 s y ≤ 60 km de diferencia) y guarda el enlace a ambas.
- Capa de fallas activas con su tipo, buzamiento, tasa de deslizamiento y referencia cuando la base las trae.
- Capa para trazas propias: se lee del archivo `data/falla_porotoyacu.geojson` o se carga cualquier GeoJSON desde el panel (se dibuja solo en el navegador).

## Fuentes de datos

| Dato | Fuente | Acceso |
|---|---|---|
| Sismos | [USGS, servicio FDSN de eventos](https://earthquake.usgs.gov/fdsnws/event/1/) | Consulta en vivo, GeoJSON, sin clave |
| Sismos | [EMSC, Seismic Portal FDSN](https://www.seismicportal.eu/fdsn-wsevent.html) | Consulta en vivo, GeoJSON, sin clave |
| Fallas activas | [GEM Global Active Faults Database (GAF-DB)](https://github.com/GEMScienceTools/gem-global-active-faults) | Recorte para Ecuador en `data/fallas_gem_ecuador.geojson` |
| Mapas base | OpenStreetMap, OpenTopoMap, Esri World Imagery | Teselas públicas |

**IG-EPN:** el catálogo oficial de Ecuador es el del [Instituto Geofísico de la EPN](https://www.igepn.edu.ec/portal/sismos/index2.html). Por ahora no se encontró un servicio público de datos (JSON o FDSN) que el navegador pueda leer directamente desde otra página, así que no se consulta aquí. Si el IG-EPN publica uno, se puede sumar como una tercera fuente en `app.js` siguiendo el mismo patrón de `cargarUSGS` y `cargarEMSC`.

Las localizaciones y magnitudes de USGS y EMSC pueden diferir de las del IG-EPN, sobre todo para sismos pequeños.

### Fallas (GEM GAF-DB)

El archivo `data/fallas_gem_ecuador.geojson` contiene las fallas de la GEM GAF-DB cuya traza cae entre 6° S y 3° N, y entre 82.5° O y 74.5° O (196 trazas, coordenadas redondeadas a 4 decimales). Para Ecuador, la base reúne los catálogos *Active Tectonics of the Andes* y *SARA*.

Cita: Styron, R., y Pagani, M. (2020). The GEM Global Active Faults Database. *Earthquake Spectra*, 36(1_suppl), 160–180. https://doi.org/10.1177/8755293020944182

Ese archivo se distribuye bajo la licencia de la base original, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), no bajo la licencia MIT del código.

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

Luego entra a http://localhost:8000. Abrir `index.html` directamente con doble clic no carga las capas de `data/` por las restricciones del navegador.

## Licencia

Código bajo licencia [MIT](LICENSE). Los datos de fallas en `data/fallas_gem_ecuador.geojson` siguen la licencia CC BY-SA 4.0 de la GEM GAF-DB.
