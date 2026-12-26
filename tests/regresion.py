"""Ejecutar con Playwright y Leaflet 1.9.4 locales. No consulta servicios externos."""
import functools
import http.server
import math
import os
import re
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ASSETS = Path(os.environ.get('LEAFLET_DIR', ROOT.parent)).resolve()


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def recursos():
    html = (ROOT / 'index.html').read_text('utf8')
    sw = (ROOT / 'sw.js').read_text('utf8')
    refs = re.findall(r'"([^"]+)\?v=([^"]+)"', html)
    assert refs and len({v for _, v in refs}) == 1
    for ruta, _ in refs:
        assert (ROOT / ruta).is_file() and f"'{ruta}'" in sw, ruta
    assert re.search(r"const VERSION = 'mapa-sismos-v\d+'", sw)
    for nombre in ('leaflet.css', 'leaflet.js'):
        if 'vendor/leaflet/' in html:
            assert (ROOT / 'vendor/leaflet' / nombre).is_file(), nombre
            assert f"'vendor/leaflet/{nombre}'" in sw
        else:
            assert (ASSETS / nombre).is_file(), nombre
    print('OK recursos', len(refs), refs[0][1])


def ejecutar(pw, url):
    sin_red = False

    def interceptar(ruta):
        destino = ruta.request.url
        if sin_red:
            return ruta.continue_()
        if destino.startswith(url):
            return ruta.continue_()
        if destino.endswith(('/leaflet.js', '/leaflet.css')):
            return ruta.fulfill(path=ASSETS / destino.split('/')[-1],
                                headers={'access-control-allow-origin': '*'})
        if '/fdsnws/' in destino:
            return ruta.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        return ruta.abort()

    navegador = pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL', 'msedge') or None)
    print('Navegador', navegador.version)
    contexto = navegador.new_context(bypass_csp=True, viewport={'width': 1366, 'height': 768})
    contexto.route('**/*', interceptar)
    p = contexto.new_page()
    errores = []
    p.on('pageerror', lambda e: errores.append(str(e)))
    p.set_default_timeout(30000)
    # El origen es exclusivo de este ensayo. Sembrar antes de instalar el SW.
    p.goto(url + 'manifest.webmanifest')
    p.evaluate("Promise.all(['otra-app','mapa-sismos-v3','mapa-sismos-teselas-v1'].map(k => caches.open(k)))")
    p.goto(url)
    p.wait_for_function("!$('reload').disabled && Estado.indice.fallas.length > 0")
    p.wait_for_function('!!navigator.serviceWorker.controller')
    claves = p.evaluate('caches.keys()')
    print('Cachés tras activación', claves)
    if not {'otra-app', 'mapa-sismos-teselas-v1'}.issubset(claves) or 'mapa-sismos-v3' in claves:
        errores.append('Limpieza de cachés')
    # Cuantiles de la distribución de Omori para p=1, c=0.1, T=10.
    tiempos = [0.1 * math.expm1(math.log(101) * (i + .5) / 300) for i in range(300)]
    casos = p.evaluate((ROOT / 'tests/casos.js').read_text('utf8'), tiempos)
    for nombre, ok, detalle in casos:
        print('OK' if ok else 'FALLO', nombre, detalle)
    p.wait_for_load_state('networkidle')
    sin_red = True
    contexto.set_offline(True)
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function("!$('reload').disabled && Estado.indice.fallas.length > 0")
    copia = p.evaluate("[Estado.recientes.length, Estado.indice.fallas.length, $('status').textContent]")
    print('Recarga sin red', copia)
    if copia[:2] != [2, 196] or not re.search('copia|guardados', copia[2], re.I):
        errores.append('Recarga sin red')
    sin_red = False
    contexto.set_offline(False)
    p.evaluate('cargarSismos()')
    if p.evaluate("Estado.recientes.length !== 0 || !$('status').textContent.includes('0 sismos')"):
        errores.append('Actualización tras volver a la red')
    print('Reconexión 204', p.evaluate("$('status').textContent"))
    for w in (320, 390, 1366):
        p.set_viewport_size({'width': w, 'height': 768})
        p.evaluate("abrirPanel('mapa-sismos')")
        if p.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"):
            errores.append(f'Desborde a {w}')
    p.wait_for_load_state('networkidle')
    contexto.close()
    navegador.close()
    fallos = sum(not ok for _, ok, _ in casos) + len(errores)
    print('Casos JS', len(casos), 'Incidencias adicionales', errores, 'Total fallos', fallos)
    return int(fallos > 0)


if __name__ == '__main__':
    recursos()
    handler = functools.partial(Handler, directory=str(ROOT))
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            try:
                resultado = ejecutar(pw, f'http://127.0.0.1:{server.server_port}/')
            finally:
                server.shutdown()
        raise SystemExit(resultado)
