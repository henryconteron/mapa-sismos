# Mapa de sismos recientes · Ecuador

Mapa web que muestra los sismos recientes e históricos de Ecuador sobre las fallas activas conocidas, con perfiles de profundidad, mecanismos focales, gráficos y un modo para usar en campo sin conexión. Es una página estática (HTML + JavaScript con [Leaflet](https://leafletjs.com/)), sin servidor propio, y funciona en el celular.

**Ver el mapa:** https://henryconteron.github.io/mapa-sismos/

## Fichas e informe

El inicio tiene cinco fichas: los sismos, la falla cercana, la hondura, el ritmo y las réplicas. Cada una hace una pregunta y responde al momento, con un dibujo que sale de los sismos consultados. El mapa con fondo externo se carga solo al abrir una sección completa. **Más detalle** abre la misma parte en las secciones completas, que siguen el mismo orden y colores, y **Menos detalle** regresa.

El informe se arma con lo que haya, incluso un solo dato, y sale en PDF o como texto. El nombre del estudio, el sitio, el autor y las notas se guardan en el navegador y no van en los enlaces.

## Qué hace

- Al abrirse, consulta en vivo los sismos de los últimos 30 días en Ecuador (incluida la zona costa afuera).
- Filtros por fecha (24 h, 7, 30, 90 o 365 días, o un rango propio), magnitud mínima, profundidad y zona (Ecuador continental y alrededores, un rectángulo entre 6° S y 2.5° N y entre 82.5° O y 74.5° O que también toma parte del norte de Perú y del sur de Colombia y deja fuera Galápagos; la zona subandina norte; o lo que se ve en el mapa).
- Color según la profundidad del hipocentro y tamaño según la magnitud.
- Leyenda abajo a la derecha que cambia sola: muestra solo las capas que están activas y tienen algo dibujado (sismos, históricos, mecanismos, volcanes, placa, réplicas, fallas, perfil, medición, ubicación).
- Ventana con magnitud, hora local de Ecuador y UTC, profundidad, coordenadas y enlace a la ficha del evento en la fuente.
- Los rangos personalizados incluyen ambos días hasta 23:59:59.999. La hora inicial es Ecuador continental (UTC−5), con opción UTC. Los enlaces anteriores sin zona conservan UTC. Las ventanas móviles se calculan por duración y se actualizan al abrir el enlace. Las horas de las fichas se muestran en hora continental y UTC.
- El mapa comprueba la fecha, el rectángulo, la magnitud y la profundidad de los sismos recientes. Indica los descartes y marca la consulta como parcial. Para EMSC usa la profundidad declarada y, si falta, el opuesto de la coordenada Z finita. Una profundidad negativa requiere ajustar el mínimo. Los rangos invertidos se rechazan antes de consultar.
- Para unir USGS y EMSC se usan diferencias de hasta 30 segundos y 60 km en superficie, inclusive. Es una regla de asociación propia. Solo se unen dos registros si cada uno tiene un único candidato y ambos se corresponden. Se retiene la solución USGS y se conserva el ID de EMSC. Si hay alternativas se muestran por separado y se marca la ambigüedad. Los recuentos pueden incluir soluciones distintas del mismo evento.
- Capa de fallas activas con su tipo, buzamiento, tasa de deslizamiento y referencia cuando la base las trae.
- Capa para trazas propias: se lee del archivo `data/falla_porotoyacu.geojson` o se carga cualquier GeoJSON desde el panel (se dibuja solo en el navegador).

### Gráficos, exportación y enlace

- **Gráficos** de magnitud contra tiempo, número acumulado de sismos y distribución frecuencia-magnitud, siempre con los sismos que pasan los filtros. Al pasar el cursor o tocar un punto se ve el sismo.
- **Mc y valor b**: Mc por máxima curvatura (+0.2, Woessner y Wiemer 2005), b por máxima verosimilitud con corrección por intervalo de magnitud (Aki 1965; Utsu 1965) y error estándar de Shi y Bolt (1982). Son una estimación rápida: si mezclan tipos de magnitud (mb, ML, Mw…) el mapa lo avisa, porque el resultado pierde sentido.
- **Exportar** genera CSV o GeoJSON de las capas sísmicas visibles hasta el corte temporal. Un ID de ComCat repetido entre capas se cuenta una vez. Los IDs EMSC tienen su propio espacio. No se fusionan por proximidad los eventos de catálogos históricos y recientes con identificadores diferentes. El perfil admite excluir históricos y la tabla de fallas trabaja con recientes visibles.
- Los campos adicionales contienen la consulta efectiva, procedencia, asociaciones, diferencias absolutas en milisegundos y kilómetros y marcas de ambigüedad. CSV conserva las estructuras como JSON en celdas. Al seleccionar la zona visible, el rectángulo de consulta en la exportación puede revelar el área de trabajo.
- **Copiar enlace** guarda filtros y vista. Tras localizarte con GPS, el centro desaparece del enlace salvo que lo incluyas expresamente para una sola copia. La casilla muestra las coordenadas que se compartirán. El enlace conserva las coordenadas completas de los extremos A y B para reproducir el corte. Borra el perfil antes de compartir si las coordenadas son sensibles. La zona visible depende de la pantalla y del centro de destino. Los servidores de teselas reciben solicitudes del área explorada.

### Perfil de profundidad y cercanía a fallas

- **Perfil**: se marcan dos puntos A y B en el mapa (se pueden arrastrar) y un ancho de franja; el perfil muestra la profundidad de los sismos de esa franja a lo largo de A–B, y dónde la línea cruza trazas de falla. Encima va el relieve a lo largo de la misma línea (SRTM y GMTED2010), y cada panel indica su exageración vertical (con exageración distinta de 1, los buzamientos aparentes no son los reales).
- **Cercanía a fallas**: la ventana de cada sismo indica la traza más cercana y su distancia, y la de cada falla cuenta los sismos dentro de un radio elegido. Hay una tabla de fallas ordenada por número de sismos cercanos.
- Es cercanía en superficie, no atribución: una falla buzante puede estar lejos de su traza en profundidad, y los epicentros de catálogos globales pueden tener errores de varios kilómetros.

### Mecanismos focales

- Muestra como "pelotas de playa" (proyección de igual área, hemisferio inferior; cuadrantes de compresión rellenos) los tensores de momento de USGS (por defecto M ≥ 5 desde 1976, hasta 150 eventos), con los dos planos nodales, los ejes P y T y el tipo de mecanismo. El tipo se asigna con el criterio de Frohlich (1992) según la inmersión de los ejes: inversa si T > 50°, rumbo si B > 60°, normal si P > 60°; el mapa denomina oblicuo al grupo residual y usa un criterio local para distinguir la componente según cuál de los ejes T y P tenga mayor inmersión. Uno de los dos planos es auxiliar; los datos solos no dicen cuál es la falla.
- El marcador se coloca en el epicentro del catálogo. Su tamaño usa la magnitud del evento y el color usa la profundidad del tensor si está disponible. La ventana distingue ambos conjuntos de valores. La comparación con Slab2 y la selección del sismo principal usan los datos del evento. En un plano auxiliar horizontal se adopta el norte como rumbo convencional.
- Se puede cargar un CSV propio con mecanismos (separado por comas o punto y coma, decimales con punto o coma). Columnas reconocidas: `lat`, `lon`, `prof`, `mag`, `rumbo`/`strike`, `buz`/`dip`, `desliz`/`rake` y opcionalmente `fecha` e `id` (también acepta los nombres de columna de Vaca et al., 2019, como `la_i`, `lo_i`, `az1`, `dp1`, `rk1`). El archivo se lee solo en el navegador. Cuando dos columnas del mismo campo contienen valores distintos, se descarta esa fila con un aviso. Hace falta una fecha para consultar réplicas. La profundidad se expresa en km y los ángulos en grados. Usa fechas AAAA-MM-DD o fecha y hora ISO (UTC si falta la zona). Con coma decimal usa punto y coma como separador o encierra el número entre comillas. No uses separadores de millares. Se indican los primeros motivos de descarte.

### Sismicidad histórica y línea de tiempo

- Capa con el catálogo **ISC-GEM** (sismos instrumentales desde 1904; el mapa pide M ≥ 5 por defecto), dibujada con borde punteado para no confundirla con la reciente. Predominan las magnitudes Mw, medidas directamente o estimadas a partir de Ms y mb (Di Giacomo et al., 2015). ComCat también devuelve otros tipos como mB en el catálogo suplementario. El catálogo principal y el suplementario tienen umbrales de magnitud más altos en las primeras décadas, así que no es completo para M 5 en todo el periodo. La versión que sirve el USGS puede ir algunos años detrás de la última del ISC. Se puede usar en los gráficos, el perfil y la exportación.
- **Línea de tiempo**: un deslizador recorta los sismos hasta una fecha y un botón la reproduce, para ver cómo avanza una secuencia.

### Modo campo (sin conexión)

- La página se puede instalar como app en el celular ("Agregar a pantalla de inicio") y abre sin internet.
- Conserva la última consulta de sismos recientes en la que respondieron todas las fuentes seleccionadas sin alcanzar el límite de resultados. Si falla una fuente, el resultado parcial queda identificado y no reemplaza la copia. Si fallan todas, solo se recupera una copia con los mismos filtros, fuentes y opción de unión. Para períodos móviles se muestra el intervalo original de la copia. Si dos pestañas consultan a la vez, una respuesta tardía de la búsqueda anterior se muestra en su pestaña y conserva la copia de la búsqueda más reciente. La escritura se coordina entre pestañas cuando el navegador permite usar Web Locks.
- La copia incluye hasta 4000 eventos. Si se supera esa cantidad o el dispositivo no permite guardarla, el mapa lo indica y conserva la anterior. Las copias antiguas sin filtros no se reutilizan. Antes de salir a campo, actualiza con conexión y verifica la recarga sin red.
- La instalación local incluye Leaflet 1.9.4, Slab2, GEM y volcanes. El navegador conserva la versión anterior si falla la instalación. Con el trabajador activo, los archivos guardados pueden suplir una caída de red o un error HTTP 5xx. Comprueba los avisos del panel.
- Las teselas guardadas se revisan por sus cabeceras de vigencia o por un período de siete días si faltan. Una copia vencida puede mostrarse con aviso si no se puede renovar. El almacenamiento disponible y los permisos del proveedor condicionan la cobertura.
- Guarda las zonas del mapa base que ya se vieron (hasta unas 800 teselas). No descarga zonas por adelantado: para tener una zona en campo, recórrela antes con conexión a los niveles de acercamiento que vayas a usar. Si un servidor de mapas no lo permite, esa capa no queda guardada.
- **Mi ubicación** usa el GPS del celular. El resumen se recalcula con las capas de sismos recientes e históricos visibles y el corte de tiempo. Indica las trazas más cercanas y los sismos a ≤ 25 km. Las trazas con el mismo nombre se cuentan por separado. Un sismo puede quedar cerca de varias.
- **Borrar datos** limpia la consulta, la copia local, los datos del estudio, la ubicación, las mediciones y las capas importadas en esta pestaña. Conserva los archivos originales, la aplicación y las teselas guardadas para campo. Si hay otras pestañas abiertas, sus datos siguen visibles en ellas. Una nueva consulta puede volver a guardar datos.

### Volcanes, placa subducida y geología

- **Volcanes del Holoceno** (Smithsonian GVP) de Ecuador continental, el sur de Colombia y Galápagos, con su tipo, altura y última erupción conocida. El color separa los que erupcionaron desde 1900, los que lo hicieron antes y los que no tienen fecha. La ventana de cada volcán cuenta los sismos recientes a ≤ 15 km. En el perfil, los volcanes de la franja aparecen sobre el relieve.
- **Placa de Nazca subducida (Slab2)**: curvas de profundidad del techo de la placa en el mapa y su trazo en el perfil. La ventana compara la profundidad del evento con el techo modelado en su epicentro. La franja de ±15 km es orientativa y la separación vertical por sí sola no identifica la placa ni la falla que rompió. Las curvas vienen de `sam_slab2_dep_02.23.18_contours` (cada 20 km, entre 7° S y 3° N y entre 85° O y 72° O); la profundidad en cada punto se interpola entre curvas en una grilla de 0.1°, así que es aproximada.
- **Mapa geológico** (Macrostrat): al tocar el mapa con la capa activa se ve la unidad, su litología, edad y fuente. Para Ecuador la fuente es el mapa geológico de Sudamérica a escala 1:5 000 000 (CGMW), así que sirve como contexto regional, no para trabajo de detalle.
- **Relieve sombreado** (Esri World Hillshade) que se mezcla con el mapa base para resaltar la morfología.

### Herramientas de medición

- **Medir distancia**: se tocan puntos en el mapa y se ve la distancia de cada tramo (sobre la esfera), su rumbo y el total.
- **Coordenadas**: al tocar un punto se ven sus coordenadas en decimal, grados-minutos-segundos y UTM (WGS84, con zona y hemisferio), y la altura del terreno según SRTM (±10–20 m).
- **PNG**: el perfil y los gráficos se descargan como imagen, con título, fecha y fuentes.

### Réplicas y ley de Omori

- En la ventana de un sismo de M ≥ 4.5 hay un botón «Analizar réplicas»; también se puede elegir uno de la lista en Las réplicas.
- La ventana de búsqueda por defecto es la de Gardner y Knopoff (1974) para esa magnitud, y se puede cambiar. Las réplicas se piden al USGS y se dibujan en el mapa.
- Ajusta la **ley de Omori modificada**, n(t) = K / (t + c)^p, por máxima verosimilitud (Ogata, 1983), con errores estándar a partir de la matriz de información. Solo usa réplicas sobre la magnitud de completitud.
- Muestra la réplica mayor y su diferencia con el principal (ley de Båth, típica ≈ 1.2) y el valor b de la secuencia.
- El análisis es exploratorio. La selección por tiempo y distancia puede incluir eventos independientes. El ajuste usa parámetros de esta secuencia y depende de la cobertura del catálogo. Si se alcanza el límite de 20 000 eventos, acorta la consulta. En ese caso se omiten el ajuste de Omori y las estimaciones de Mc y b de las réplicas.
- No se muestran probabilidades de réplicas a siete días. Sigue pendiente evaluar su calibración regional.

## Fuentes de datos

| Dato | Fuente | Acceso |
|---|---|---|
| Sismos | [USGS, servicio FDSN de eventos](https://earthquake.usgs.gov/fdsnws/event/1/) | Consulta en vivo, GeoJSON, sin clave |
| Sismos | [EMSC, Seismic Portal FDSN](https://www.seismicportal.eu/fdsn-wsevent.html) | Consulta en vivo, GeoJSON, sin clave |
| Fallas activas | [GEM Global Active Faults Database (GAF-DB)](https://github.com/GEMScienceTools/gem-global-active-faults) | Recorte para Ecuador en `data/fallas_gem_ecuador.geojson` |
| Sismos históricos | [ISC-GEM](https://www.isc.ac.uk/iscgem/), consultado a través del servicio FDSN de USGS (`catalog=iscgem` y `catalog=iscgemsup`) | Consulta en vivo |
| Mecanismos focales | Tensores de momento de USGS (`producttype=moment-tensor`) | Consulta en vivo |
| Mapas base | OpenStreetMap, OpenTopoMap, Esri World Imagery | Teselas públicas |
| Relieve del perfil | SRTM y GMTED2010 (USGS), servidos como [Terrain Tiles en AWS](https://registry.opendata.aws/terrain-tiles/) (formato Terrarium) | Teselas públicas, leídas en el navegador |
| Volcanes | [Smithsonian Global Volcanism Program, Volcanoes of the World](https://volcano.si.edu/) | Recorte en `data/volcanes_gvp.geojson` |
| Placa subducida | [Slab2](https://www.sciencebase.gov/catalog/item/5aa1b00ee4b0b1c392e86467) (USGS) | Recorte en `data/slab2_ecuador.json` |
| Geología | [Macrostrat](https://macrostrat.org/) (mapa geológico de Sudamérica 1:5M, CGMW) | Teselas y consulta en vivo |
| Relieve sombreado | Esri World Hillshade | Teselas públicas |
| Réplicas | USGS, servicio FDSN de eventos | Consulta en vivo |

**IG-EPN:** el catálogo oficial de Ecuador es el del [Instituto Geofísico de la EPN](https://www.igepn.edu.ec/portal/sismos/index2.html). Por ahora no se encontró un servicio público de datos (JSON o FDSN) que el navegador pueda leer directamente desde otra página, así que no se consulta aquí. Si el IG-EPN publica uno, se puede sumar como una tercera fuente en `js/fuentes.js` siguiendo el mismo patrón de `cargarUSGS` y `cargarEMSC`.

Las localizaciones y magnitudes de USGS y EMSC pueden diferir de las del IG-EPN, sobre todo para sismos pequeños.

### Fallas (GEM GAF-DB)

El archivo `data/fallas_gem_ecuador.geojson` contiene las fallas de la GEM GAF-DB cuya traza cae entre 6° S y 3° N, y entre 82.5° O y 74.5° O (196 trazas, coordenadas redondeadas a 4 decimales). Para Ecuador, la base reúne los catálogos *Active Tectonics of the Andes* y *SARA*.

Cita: Styron, R., y Pagani, M. (2020). The GEM Global Active Faults Database. *Earthquake Spectra*, 36(1_suppl), 160–180. https://doi.org/10.1177/8755293020944182

Ese archivo se distribuye bajo la licencia de la base original, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), no bajo la licencia MIT del código.

### Mecanismos focales de Ecuador (Vaca et al., 2019)

El catálogo de mecanismos focales de Vaca et al. (2019) en [Mendeley Data](https://doi.org/10.17632/js6dd6skfp.1) no indica una licencia que permita volver a publicarlo, así que no se incluye en este repositorio. Quien lo tenga puede cargarlo desde el panel como CSV propio.

Cita: Vaca, S., Vallée, M., Nocquet, J.-M., y Alvarado, A. (2019). Active deformation in Ecuador enlightened by a new waveform-based catalog of earthquake focal mechanisms. *Journal of South American Earth Sciences*, 93. Datos: https://doi.org/10.17632/js6dd6skfp.1

### Volcanes (Smithsonian GVP)

`data/volcanes_gvp.geojson` tiene 43 volcanes del Holoceno con número, nombre, país, tipo, última erupción (años negativos: antes de Cristo) y altura. Los datos del GVP son de dominio público (CC0); se pide citarlos:

Global Volcanism Program, 2026. Volcanoes of the World (v. 5.4.1; 15 Nov 2026). Distributed by Smithsonian Institution. https://doi.org/10.5479/si.GVP.VOTW5-2026.5.4

### Slab2

Hayes, G. P., Moore, G. L., Portner, D. E., Hearne, M., Flamme, H., Furtney, M., y Smoczyk, G. M. (2018). Slab2, a comprehensive subduction zone geometry model. *Science*, 362(6410), 58–61. https://doi.org/10.1126/science.aat4723 (datos del USGS, dominio público).

### Geología (Macrostrat)

Las teselas y la consulta de unidades son de Macrostrat, bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Peters, S. E., Husson, J. M., y Czaplewski, J. (2018). Macrostrat: a platform for geological data integration and deep-time Earth crust research. *Geochemistry, Geophysics, Geosystems*, 19, 1393–1409. https://doi.org/10.1029/2018GC007467

### Métodos de réplicas

- Gardner, J. K., y Knopoff, L. (1974). Is the sequence of earthquakes in Southern California, with aftershocks removed, Poissonian? *Bulletin of the Seismological Society of America*, 64(5), 1363–1367.
- Ogata, Y. (1983). Estimation of the parameters in the modified Omori formula for aftershock frequencies by the maximum likelihood procedure. *Journal of Physics of the Earth*, 31, 115–124.
- Reasenberg, P. A., y Jones, L. M. (1989). Earthquake hazard after a mainshock in California. *Science*, 243, 1173–1176.
- Båth, M. (1965). Lateral inhomogeneities of the upper mantle. *Tectonophysics*, 2, 483–514.

### Otras referencias de los métodos

- Aki, K. (1965). Maximum likelihood estimate of b in the formula log N = a − bM and its confidence limits. *Bulletin of the Earthquake Research Institute*, 43, 237–239.
- Utsu, T. (1965). A method for determining the value of b in a formula log n = a − bM showing the magnitude-frequency relation for earthquakes. *Geophysical Bulletin of Hokkaido University*, 13, 99–103.
- Shi, Y., y Bolt, B. A. (1982). The standard error of the magnitude-frequency b value. *Bulletin of the Seismological Society of America*, 72(5), 1677–1687.
- Woessner, J., y Wiemer, S. (2005). Assessing the quality of earthquake catalogues: estimating the magnitude of completeness and its uncertainty. *Bulletin of the Seismological Society of America*, 95(2), 684–698.
- Aki, K., y Richards, P. G. (2002). *Quantitative Seismology* (2.ª ed.). University Science Books. (Tensor de momento a partir de rumbo, buzamiento y deslizamiento.)
- Frohlich, C. (1992). Triangle diagrams: ternary graphs to display similarity and diversity of earthquake focal mechanisms. *Physics of the Earth and Planetary Interiors*, 75, 193–198.
- International Seismological Centre (2026). ISC-GEM Earthquake Catalogue. https://doi.org/10.31905/d808b825
- Storchak, D. A., Di Giacomo, D., Bondár, I., Engdahl, E. R., Harris, J., Lee, W. H. K., Villaseñor, A., y Bormann, P. (2013). Public release of the ISC-GEM Global Instrumental Earthquake Catalogue (1900–2009). *Seismological Research Letters*, 84(5), 810–815. https://doi.org/10.1785/0220130034
- Storchak, D. A., et al. (2015). The ISC-GEM Global Instrumental Earthquake Catalogue (1900–2009): Introduction. *Physics of the Earth and Planetary Interiors*, 239, 48–63. https://doi.org/10.1016/j.pepi.2014.06.009
- Di Giacomo, D., Engdahl, E. R., y Storchak, D. A. (2018). The ISC-GEM Earthquake Catalogue (1904–2014): status after the Extension Project. *Earth System Science Data*, 10, 1877–1899. https://doi.org/10.5194/essd-10-1877-2018
- Di Giacomo, D., Bondár, I., Storchak, D. A., Engdahl, E. R., Bormann, P., y Harris, J. (2015). ISC-GEM: Global Instrumental Earthquake Catalogue (1900–2009), III. Re-computed MS and mb, proxy MW, final magnitude composition and completeness assessment. *Physics of the Earth and Planetary Interiors*, 239, 33–47. https://doi.org/10.1016/j.pepi.2014.06.005

## Estructura del código

| Archivo | Qué hace |
|---|---|
| `index.html`, `css/estilo.css` | Página y estilos |
| `js/util.js` | Funciones comunes (colores, fechas, distancias, descargas) |
| `js/fuentes.js` | Consultas a USGS, EMSC e ISC-GEM, y unión de eventos repetidos |
| `js/analisis.js` | Proyección, índice de fallas, distancias a trazas, perfil, Mc y valor b |
| `js/beachball.js` | Cálculo y dibujo de mecanismos focales |
| `js/graficos.js` | Gráficos en canvas |
| `js/app.js` | Mapa, filtros, ventanas, exportación y enlace |
| `js/topografia.js` | Relieve a lo largo del perfil a partir de las teselas de elevación |
| `js/perfil.js`, `js/mecanismos.js`, `js/historico.js`, `js/campo.js` | Cada mejora por separado |
| `js/volcanes.js`, `js/slab.js`, `js/geologia.js` | Volcanes, placa subducida, mapa geológico y relieve sombreado |
| `js/medicion.js` | Distancias, rumbos, coordenadas UTM y descarga en PNG |
| `js/replicas.js` | Ventana de réplicas, ajuste de Omori y diferencia de magnitudes de Båth |
| `js/leyenda.js` | Leyenda automática del mapa |
| `js/contorno.js` | Contorno de Ecuador y sus vecinos (Natural Earth, dominio público) para los dibujos |
| `js/fichas.js` | Preguntas, dibujos e informe |
| `js/marco.js` | Inicio, fichas e informe: piezas comunes con mis otras herramientas |
| `js/metodologia.js` | Texto y referencias de Cómo se calcula |
| `vendor/letras/` | Fredoka y Nunito Sans (SIL OFL 1.1) |
| `sw.js`, `manifest.webmanifest` | Funcionamiento sin conexión e instalación como app |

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

## Actualizar la versión publicada

Los archivos de `index.html` llevan `?v=` y una huella de su contenido. Al cambiar el código, corre `node tests/version.cjs --poner` y sube la constante `VERSION` de `sw.js`, para que los celulares con la app instalada bajen la versión nueva.

## Uso local

Abre una terminal en la carpeta del proyecto y sirve los archivos, por ejemplo:

```bash
python3 -m http.server 8000
```

Luego entra a http://localhost:8000. Abrir `index.html` directamente con doble clic no carga las capas de `data/` ni el modo sin conexión, por las restricciones del navegador.

## Pruebas de regresión locales

Se probaron Python 3.13, Playwright 1.66.1, Edge y Node 24. La variable BROWSER_CHANNEL permite elegir otro canal de Chromium. Los ensayos usan un servidor de bucle local, un perfil temporal y consultas interceptadas sin credenciales. Desde la raíz ejecuta los tres comandos por separado. Cada programa devuelve un código distinto de cero si hay fallos.

```sh
python -B -X utf8 tests/regresion.py
python -B -X utf8 tests/hito2.py
node tests/teselas.cjs
node tests/reales.cjs
```

La primera batería comprueba estados, recuperación sin conexión, perfiles y ajuste de Omori con datos conocidos. La segunda prueba filtros desde un navegador en Tokio, asociaciones, exportación, visibilidad, GPS simulado y recursos sin CDN. La tercera simula el almacenamiento y la red del trabajador para comprobar caducidad y errores. La cuarta calcula Mc, b y Omori con catálogos reales del USGS y los compara con SeismoStats.

## Licencia

Leaflet 1.9.4 se incluye sin modificar en vendor/leaflet con su [licencia BSD de dos cláusulas](vendor/leaflet/LICENSE). Se mantienen las comprobaciones de integridad de las hojas de estilo y del JavaScript.

Código bajo licencia [MIT](LICENSE). Los datos de fallas en `data/fallas_gem_ecuador.geojson` siguen la licencia CC BY-SA 4.0 de la GEM GAF-DB. Los volcanes en `data/volcanes_gvp.geojson` vienen del Smithsonian GVP (CC0).

Las letras Fredoka y Nunito Sans van en `vendor/letras/` con su licencia SIL OFL 1.1.

## Citar y cambios

Los datos para citar están en [CITATION.cff](CITATION.cff) (GitHub los muestra en «Cite this repository») y los cambios, en [CHANGELOG.md](CHANGELOG.md). Cada cambio corre las pruebas de cálculo y `node tests/pagina.mjs`, que abre la página en Chrome y recorre pestañas, fichas e informe. Los `.js` y `.css` se piden con `?v=` y una huella de su contenido: después de cambiarlos, `node tests/version.cjs --poner` (necesita Node 22, sin instalar nada más).

Para avisar de un error o proponer un cambio, mira [CONTRIBUTING.md](CONTRIBUTING.md).
