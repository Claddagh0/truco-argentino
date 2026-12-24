/* Mesas en línea: Firebase Realtime Database por REST y EventSource, sin librerías.
   Es la misma base que Batalla de Misiles y respeta sus reglas: rooms/CODIGO/msgs sólo admite
   agregar {f: número, m: texto de menos de 300 caracteres}; nada se modifica después.
   f = 0: mensajes de quien abrió la mesa, numerados con k. f = 1: pedidos de los invitados.
   Las salas de truco llevan host "truco:N" para no mezclarse con las de misiles. */
const Net = {
  url: (window.TRUCO_ONLINE_URL || 'https://batalla-de-misiles-default-rtdb.firebaseio.com').replace(/\/+$/, ''),
  es: null, cod: null, cadena: Promise.resolve(), onRed: null,
  azar(n, abc) { const a = new Uint32Array(n); crypto.getRandomValues(a); return [...a].map(x => abc[x % abc.length]).join(''); },
  id() { return this.azar(6, 'abcdefghijkmnpqrstuvwxyz23456789'); },
  async pedir(ruta, metodo = 'GET', datos) {
    const r = await fetch(`${this.url}/${ruta}.json`, { method: metodo, body: datos === undefined ? undefined : JSON.stringify(datos) });
    if (!r.ok) throw Object.assign(new Error('http ' + r.status), { status: r.status });
    return r.json();
  },
  async crear(n) {
    for (let i = 0; i < 6; i++) {
      const c = this.azar(5, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
      if (await this.pedir('rooms/' + c)) continue;
      await this.pedir('rooms/' + c, 'PUT', { host: 'truco:' + n, created: { '.sv': 'timestamp' } });
      return c;
    }
    throw new Error('sin código');
  },
  async existe(c) { const h = await this.pedir('rooms/' + c + '/host'); return typeof h === 'string' && h.startsWith('truco:'); },
  // fn(mensajes, inicial) recibe cada mensaje una sola vez, en orden; fin() si la sala desapareció.
  escuchar(cod, fn, fin, vistos = new Set()) {
    this.cortar(); this.cod = cod;
    const es = this.es = new EventSource(`${this.url}/rooms/${cod}.json`);
    let inicial = !vistos.size;
    const pasar = o => {
      const ms = [];
      for (const k of Object.keys(o || {}).sort()) {
        if (vistos.has(k)) continue; vistos.add(k);
        try { const m = JSON.parse(o[k].m); if (m && typeof m === 'object') ms.push({ ...m, f: o[k].f }); } catch { }
      }
      const i = inicial; inicial = false;
      if (ms.length || i) fn(ms, i);
    };
    const ev = e => {
      if (es !== this.es) return;
      let d; try { d = JSON.parse(e.data); } catch { return; }
      if (!d) return;
      if (d.path === '/') { if (d.data === null) return fin(); pasar(d.data.msgs); }
      else if (d.path === '/msgs') pasar(d.data);
      else { const k = /^\/msgs\/([^/]+)$/.exec(d.path); if (k) pasar({ [k[1]]: d.data }); }
    };
    es.addEventListener('put', ev); es.addEventListener('patch', ev);
    es.addEventListener('cancel', () => es === this.es && fin());
    es.onopen = () => es === this.es && this.onRed?.(true);
    es.onerror = () => {
      if (es !== this.es) return;
      this.onRed?.(false);
      if (es.readyState === 2) setTimeout(() => { if (es === this.es) this.escuchar(cod, fn, fin, vistos); }, 2500);
    };
  },
  // En cadena, para que salgan en orden; reintenta hasta que entra (los repetidos se descartan al recibir).
  enviar(f, msg) {
    const cod = this.cod, datos = { f, m: JSON.stringify(msg) };
    this.cadena = this.cadena.then(async () => {
      while (this.cod === cod) {
        try { await this.pedir(`rooms/${cod}/msgs`, 'POST', datos); return this.onRed?.(true); }
        catch (e) { this.onRed?.(false); if (e.status && e.status < 500 && e.status !== 429) return; await new Promise(r => setTimeout(r, 1500)); }
      }
    });
    return this.cadena;
  },
  cortar() { this.es?.close(); this.es = null; this.cod = null; },
  borrar(c) { return fetch(`${this.url}/rooms/${c}.json`, { method: 'DELETE', keepalive: true }).catch(() => { }); }
};
