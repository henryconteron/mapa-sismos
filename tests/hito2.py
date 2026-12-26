"""Controles de navegador en contexto aislado. Ejecutar desde la raíz del proyecto."""
import functools
import http.server
import os
import threading
from playwright.sync_api import sync_playwright
from regresion import ASSETS, ROOT, Handler

class Servidor(Handler):
    fallo = False

    def do_GET(self):
        if self.fallo and self.path.endswith('data/fallas_gem_ecuador.geojson'):
            return self.send_error(503)
        return super().do_GET()


def ejecutar(pw, url):
    errores = []
    sin_red = False
    def ruta(r):
        destino = r.request.url
        if sin_red or destino.startswith(url):
            return r.continue_()
        if destino.endswith(('/leaflet.js', '/leaflet.css')):
            return r.fulfill(path=ASSETS / destino.split('/')[-1],
                             headers={'access-control-allow-origin': '*'})
        if '/fdsnws/' in destino:
            return r.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        return r.abort()

    browser = pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL', 'msedge') or None)
    c = browser.new_context(bypass_csp=True, timezone_id='Asia/Tokyo', viewport={'width':1366,'height':768})
    c.route('**/*', ruta)
    p = c.new_page()
    p.on('pageerror', lambda e: errores.append(str(e)))
    p.goto(url)
    p.wait_for_function("!$('reload').disabled && Estado.indice.fallas.length > 0 && !!navigator.serviceWorker.controller")
    if p.locator('#tz').is_visible() or p.locator('#custom-dates').is_visible():
        errores.append('Controles de fecha visibles en período móvil')
    print('Edge',browser.version,'Asia/Tokyo')
    casos = p.evaluate((ROOT / 'tests/hito2.js').read_text('utf8'))
    for nombre, ok, detalle in casos:
        print('OK' if ok else 'FALLO', nombre, detalle)
    p.evaluate("cargarSlab().then(() => true)")
    p.wait_for_load_state('networkidle')
    Servidor.fallo = True
    if not p.evaluate("fetch('data/fallas_gem_ecuador.geojson').then(r=>r.ok)"):
        errores.append('503 local no recuperado')
    Servidor.fallo = False
    sin_red = True
    c.set_offline(True)
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function("!$('reload').disabled && Estado.indice.fallas.length > 0")
    p.wait_for_load_state('networkidle')
    if not p.evaluate("!$('fila-slab').hidden && !$('lyr-slab').disabled && !!Slab.datos"):
        errores.append('Slab2 ausente sin red')
    print('Control sin red',p.evaluate("[Estado.indice.fallas.length,!!Slab.datos]"))
    c.close()
    sin_red = False
    c = browser.new_context(bypass_csp=True)
    c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    p = c.new_page()
    p.goto(url + '#p=custom&d=2026-12-10,2026-12-10')
    if not p.evaluate("typeof L !== 'undefined' && typeof Estado !== 'undefined'"):
        errores.append('Arranque inicial sin CDN')
    else:
        p.wait_for_function("!!navigator.serviceWorker.controller && Estado.indice.fallas.length===196")
        if not p.evaluate("leerFiltros().inicio.toISOString() === '2026-12-10T00:00:00.000Z'"):
            errores.append('Enlace antiguo debe mantener UTC')
        p.evaluate("abrirPanel('mapa-sismos')")
        if not p.locator('#tz').is_visible():
            errores.append('Selector de hora ausente en rango personalizado')
    p.wait_for_load_state('networkidle')
    c.close()
    browser.close()
    fallos = sum(not valido for _,valido,_ in casos) + len(errores)
    print('Casos JS',len(casos),'Incidencias adicionales',errores,'Total fallos',fallos)
    return int(fallos > 0)


if __name__ == '__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Servidor,directory=str(ROOT))) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                raise SystemExit(ejecutar(pw, f'http://127.0.0.1:{server.server_port}/'))
        finally:
            server.shutdown()
