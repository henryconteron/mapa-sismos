# Cambios

Lo más reciente va primero. En negrita, lo que puede cambiar un resultado anterior.

## Sin publicar

- Mc, el valor b y la ley de Omori se comprobaron con catálogos reales: Ecuador 1990–2026, las réplicas de Pedernales de 2016 y las de Miyagi de 2003. Coinciden con SeismoStats y con el ejemplo de SAPP. Los cálculos no cambian. Detalles en «Cómo se calcula».

## 2026-12-29

- **«Sin sismos» ya no aparece cuando falla la consulta.** La página distingue entre una zona sin sismos, un catálogo que respondió a medias y uno que no respondió.
- **Tocar un enlace con el mapa ya abierto ahora lo aplica.** Antes no pasaba nada, tampoco en la versión instalada.
- **El ritmo se calcula solo con el tiempo consultado.** Si mueves la línea de tiempo, el intervalo entre sismos se ajusta.
- El sismo mayor y la tabla de mayores salen de los sismos recientes que se ven, sin mezclar los históricos.
- Cada traza de falla se cuenta por separado y lleva su código del catálogo. Antes se sumaban las que tenían el mismo nombre.
- La comparación con Slab2 da solo la distancia al techo modelado de la placa. Ya no dice en qué placa ocurrió el sismo.
- La ventana del mecanismo distingue la magnitud y la profundidad del sismo de las del tensor. Corregido el plano auxiliar casi horizontal.
- Un CSV de mecanismos con unidades desconocidas, columnas repetidas o fechas ilegibles se rechaza y dice en qué fila.
- El sismo principal de las réplicas se conserva al compartir, y una ventana con valores fuera de rango no se calcula.
- «Borrar datos» quita también la ubicación, las mediciones y las capas importadas.
- Si consultas en dos pestañas a la vez, se guarda la búsqueda más reciente.
- Los CSV protegen los textos que una hoja de cálculo leería como fórmula.
- Las pestañas se recorren con las flechas del teclado.
- Con el mismo catálogo, Mc, b y el ajuste de Omori dan lo mismo que antes.

## 2026-12-25

- Inicio con cinco fichas (los sismos, la falla cercana, la hondura, el ritmo y las réplicas), cada una con un dibujo que sale de los datos. Las secciones completas siguen el mismo orden y color.
- El mapa deja de ocupar toda la pantalla: está en las secciones completas, junto a los filtros, el corte o las réplicas.
- Informe con lo que se esté mostrando, en PDF o texto.
- Cómo se calcula: los métodos y las referencias, que antes solo estaban en este archivo, ahora también se leen en la página.
- Los filtros se guardan en el navegador. Antes quedaban en la dirección; esos enlaces siguen abriendo.
- **Corregido:** al abrir un enlace con un perfil, los volcanes podían no aparecer y la página daba un error.
- Las consultas, la unión de fuentes, Mc, b y Omori no cambian.

## 2026-12-21

- Distingue el fallo de un servicio de la ausencia de sismos.
- Las consultas parciales se avisan y no alimentan ajustes estadísticos.
- Se retira la probabilidad de réplicas a 7 días.
- El enlace no incluye tu ubicación salvo que lo pidas.
- Al actualizarse ya no borra la copia sin conexión de otras aplicaciones del mismo sitio.
- Leaflet incluido en el repositorio.
- Política de seguridad de contenido en la página y pruebas automáticas en cada cambio.
