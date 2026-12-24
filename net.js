/* Mesas en línea sobre la base compartida del artefacto.
   mesas/CODIGO           -> lo escribe sólo quien creó la mesa: {j: JSON de la sala}
   mesas/CODIGO/gente/ID  -> lo escribe cada invitado: {nom, silla, act:{seq,a,s}, fuera} */
const Net = {
  db: undefined, off: [], cola: {}, cid: '',
  async init() {
    try { this.cid = localStorage.truco_cid || (localStorage.truco_cid = Math.random().toString(36).slice(2, 12)); } catch { this.cid = Math.random().toString(36).slice(2, 12); }
    try { this.db = window.claude?.use ? await claude.use('db') : null; } catch { this.db = null; }
    return this.db;
  },
  codigo: () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join(''),
  // Una escritura por documento a la vez; si llegan varias, sale sólo la última.
  poner(ruta, datos, falla) {
    const q = this.cola[ruta] || (this.cola[ruta] = { n: 0 });
    q.sig = datos;
    if (q.va) return q.va;
    q.va = (async () => {
      while (q.sig) {
        const d = q.sig; q.sig = null;
        try { await this.db.doc(ruta).set(d); q.n = 0; }
        catch (e) {
          if (++q.n > 4) { q.n = 0; falla?.(e); break; }
          if (!q.sig) q.sig = d;
          await new Promise(r => setTimeout(r, 500 * q.n));
        }
      }
      q.va = null;
    })();
    return q.va;
  },
  mesa(cod, fn, err) { this.off.push(this.db.doc('mesas/' + cod).onSnapshot(s => { if (s.exists) { try { fn(JSON.parse(s.data().j)); } catch (e) { err?.(e); } } else if (!s.metadata?.fromCache) fn(null); }, err)); },
  gente(cod, fn, err) { this.off.push(this.db.collection('mesas/' + cod + '/gente').onSnapshot(q => fn(q.docs.map(d => ({ id: d.id, ...d.data() }))), err)); },
  cortar() { this.off.forEach(f => { try { f(); } catch { } }); this.off = []; }
};
