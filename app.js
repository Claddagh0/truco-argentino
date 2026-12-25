{
  const T = Truco, $ = i => document.getElementById(i), app = $('app'), capa = $('capa');
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  $('simbolos').innerHTML = SIMBOLOS;
  const lee = (k, d) => { try { return JSON.parse(localStorage['truco_' + k]) ?? d; } catch { return d; } };
  const guarda = (k, v) => { try { v === null ? delete localStorage['truco_' + k] : localStorage['truco_' + k] = JSON.stringify(v); } catch { } };

  const BOTS = ['Cacho', 'Beba', 'Tito', 'Chola', 'Rulo', 'Nelly'];
  const cfg = Object.assign({ n: 2, nom: ['', '', '', '', '', ''], hum: [1, 0, 0, 0, 0, 0], canta: 'todo',  vel: 1, tab: 'local' }, lee('cfg', {}));
  // rol: null | 'local' | 'host' | 'guest'
  let G = null, rol = null, cod = '', sala = null, me = 0, tapado = false, visto = 0, timer = 0, tVerso = 0, verso = null, aviso = '', mandada = -1, yaJugadas = new Set();
  let cid = '', k = 0, espera = {}, red = true, girada = -1, hora = {}, reparto = null, claveMano = '';

  /* ---------- voz y sonido ---------- */
  let tts = null, ac = null;
  window.claude?.use?.('tts').then(t => tts = t).catch(() => { });
  const voces = () => { try { return speechSynthesis.getVoices(); } catch { return []; } };
  voces(); try { speechSynthesis.onvoiceschanged = voces; } catch { }
  // Los cantos salen de a uno, en orden; la máquina espera a que termine la voz.
  let cola = Promise.resolve(), pend = 0, tanda = 0;
  function hablar(t, flor, s = 0) {
    if (cfg.canta === 'no' || (cfg.canta === 'flor' && !flor)) return;
    const mi = tanda; pend++;
    cola = cola.then(() => mi === tanda && cfg.canta !== 'no' ? decir(t, s) : 0).catch(() => { }).then(() => { pend--; });
  }
  function callar() { tanda++; try { speechSynthesis.cancel(); } catch { } try { tts?.stop(); } catch { } }
  function decir(t, s) {
    const vs = voces(), ar = vs.find(v => /^es[-_]AR/i.test(v.lang)), es = ar || vs.find(v => /^es[-_](419|MX|US|UY|CL)/i.test(v.lang)) || vs.find(v => /^es/i.test(v.lang));
    const propia = () => new Promise(ok => {
      const u = new SpeechSynthesisUtterance(t); u.lang = es ? es.lang : 'es-AR'; if (es) u.voice = es;
      u.rate = .95; u.pitch = [1, .8, 1.2, .9, 1.1, .7][s % 6]; u.onend = u.onerror = ok; decir.u = u; speechSynthesis.speak(u);
    });
    const voz = ar || !tts ? propia() : tts.speak(t, { language: 'es', voice: ['rounded', 'glassy', 'buttery', 'airy'][s % 4] }).catch(e => ['not_granted', 'viewer_stopped'].includes(e?.code) ? 0 : propia());
    return Promise.race([voz, new Promise(ok => setTimeout(ok, 1800 + t.length * 95))]); // si el navegador no avisa que terminó, sigue igual
  }
  addEventListener('pointerdown', () => { try { ac = ac || new AudioContext(); ac.resume(); } catch { } }, true);
  function rasguido() { // acorde de guitarra
    if (!ac || cfg.canta === 'no') return;
    [110, 164.8, 220, 277.2, 329.6, 440].forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .035;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.09, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + 1.1);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 1.2);
    });
  }

  /* ---------- quién soy, a quién le toca ---------- */
  const mio = s => G.tipo[s] === 'human' && (rol === 'local' ? true : G.who[s] === cid);
  const mias = () => G.nom.map((_, s) => s).filter(mio);
  const equipo = t => {
    if (G.n === 2) return G.nom[t];
    const ts = new Set(mias().map(T.eq));
    return ts.size === 1 ? (ts.has(t) ? 'Nosotros' : 'Ellos') : ['Celestes', 'Colorados'][t];
  };

  function jugar(a, s = me) {
    if (rol === 'guest') {
      if (mandada === G.seq) return;
      const q = mandada = G.seq;
      Net.enviar(1, { t: 'j', id: cid, q, s, a });
      setTimeout(() => { if (G && mandada === q) { mandada = -1; pintar(); } }, 6000);
      pintar(); return;
    }
    hacer(s, a);
  }
  // Única puerta de cambios en quien maneja la partida: aplica, avisa a la mesa y repinta.
  function hacer(s, a) {
    if (!T.aplicar(G, s, a)) return false;
    if (rol === 'host') Net.enviar(0, { t: 'x', k: k++, s, a });
    if (rol === 'local') guarda('partida', G);
    novedades(); pintar(); programar();
    return true;
  }
  function programar() {
    clearTimeout(timer);
    if (!G || rol === 'guest') return;
    const esperaVerso = Math.max(0, tVerso - Date.now(), (reparto?.hasta || 0) - Date.now());
    if (G.fase === 'finMano' && G.modo === 'punta' && !G.r.seats.some(s => G.tipo[s] === 'human')) { timer = setTimeout(() => { hacer(-1, 'seguir'); }, 3200 / cfg.vel + esperaVerso); return; }
    if (G.fase !== 'juego') return;
    const as = T.actores(G);
    if (!as.length || as.some(s => G.tipo[s] === 'human')) return;
    const s = as[0], a = T.bot(G, s), r = G.r;
    const pausa = r.bazas[r.bazas.length - 1].length === 0 && r.res.length ? 700 : 0;
    const g0 = G, q0 = G.seq, tirar = () => { if (G !== g0 || G.seq !== q0) return; if (pend) { timer = setTimeout(tirar, 120); return; } hacer(s, a); };
    timer = setTimeout(tirar, (900 + pausa + Math.random() * 500) / cfg.vel + esperaVerso);
  }
  function novedades() {
    for (const e of G.ev) if (e.id > visto) {
      visto = e.id;
      if (e.k === 'flor') {
        const v = T.VERSOS[e.verso] || T.VERSOS[0];
        verso = { v, s: e.s }; tVerso = Date.now() + 6500; rasguido();
        hablar('¡Flor! ' + v.join(' '), true, e.s);
        setTimeout(() => { if (verso && Date.now() >= tVerso - 50) { verso = null; pintar(); } }, 6500);
      } else hablar(e.txt, /flor/i.test(e.txt), e.s);
    }
  }

  /* ---------- inicio ---------- */
  let invitado = (new URLSearchParams(location.search).get('sala') || '').toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 5);
  if (invitado) cfg.tab = 'linea';
  const olvidarInvitacion = () => { invitado = ''; try { history.replaceState(null, '', location.pathname); } catch { } };
  function inicio() {
    capa.innerHTML = '';
    const g = lee('partida', null), on = lee('mesa', null);
    const linea = `${invitado ? `<p>Te invitaron a la mesa <b>${esc(invitado)}</b>. Poné tu nombre y sentate.</p>` : '<button class="p" data-do="crear">Abrir una mesa</button><p class="nota">¿Te pasaron un código?</p>'}
      <div class="fila"><input id="codigo" maxlength="5" placeholder="Código de la mesa" aria-label="Código de la mesa" autocapitalize="characters" autocomplete="off" value="${esc(invitado)}" style="flex:1 1 160px;width:auto"><button class="${invitado ? 'p' : ''}" data-do="unirse">Sentarme</button></div>
      <p class="nota">Cada quien juega desde su teléfono o computadora, con cualquier conexión. Las sillas libres las ocupa la máquina.</p>`;
    app.innerHTML = `<div class="inicio"><div class="poster"><div class="abanico">${['7o', '7e', '1b', '1e'].map((c, i) => carta(c).replace('<svg ', `<svg style="transform:rotate(${-33 + i * 22}deg)" `)).join('')}</div></div>
    <div class="panel"><h1>Truco argentino</h1><p>A 30 puntos. Se vota la flor, se tira la moneda y a jugar.</p>
    ${g && g.v === 2 && g.fase !== 'fin' ? `<button class="p" data-do="retomar">Seguir la partida guardada (${g.pts.join(' a ')})</button>` : ''}
    ${on ? `<button class="p" data-do="volver">Volver a la mesa ${esc(on.cod)}</button>` : ''}
    <div class="seg" role="group" aria-label="Modalidad">${[2, 4, 6].map(n => `<button data-n="${n}" aria-pressed="${cfg.n === n}">${n / 2} vs ${n / 2}</button>`).join('')}</div>
    <div class="seg" role="group" aria-label="Dónde se juega"><button data-tab="local" aria-pressed="${cfg.tab === 'local'}">En este dispositivo</button><button data-tab="linea" aria-pressed="${cfg.tab === 'linea'}">En línea</button></div>
    ${cfg.tab === 'local' ? `<div class="asientos">${Array.from({ length: cfg.n }, (_, i) => `<div class="asiento"><i class="dot t${i % 2}"></i><input id="nom${i}" data-nom="${i}" maxlength="14" autocomplete="off" aria-label="Nombre del jugador ${i + 1}" placeholder="${cfg.hum[i] ? 'Jugador ' + (i + 1) : BOTS[i]}" value="${esc(cfg.nom[i])}"><button class="${cfg.hum[i] ? 'p' : 'g'}" data-hum="${i}" ${i ? '' : 'disabled'} style="width:104px">${cfg.hum[i] ? 'Persona' : 'Máquina'}</button></div>`).join('')}</div>
    <div class="fila"><button class="p" data-do="empezar">Empezar</button><button class="g" data-do="reglas">Reglamento</button></div>`
      : `<input id="nom0" data-nom="0" maxlength="14" autocomplete="off" placeholder="Tu nombre" aria-label="Tu nombre" value="${esc(cfg.nom[0])}">${linea}<div class="fila"><button class="g" data-do="reglas">Reglamento</button></div>`}
    ${aviso ? `<p role="alert"><b>${esc(aviso)}</b></p>` : ''}</div></div>`;
  }
  function arrancar(g, r) { quitarReparto(); claveMano = ''; G = g; rol = r; visto = G.evId; verso = null; tVerso = 0; mandada = -1; me = mias()[0] ?? 0; tapado = false; yaJugadas = new Set(); girada = -1; aviso = ''; pintar(); programar(); }
  function quitarReparto() { if (reparto) { clearTimeout(reparto.t); reparto.el?.remove(); reparto = null; } }
  function salir() {
    clearTimeout(timer); quitarReparto();
    if (rol === 'guest') { const c = cod; Net.enviar(1, { t: 'chau', id: cid }).then(() => { if (!rol && Net.cod === c) Net.cortar(); }); }
    if (rol === 'host') { Net.cortar(); Net.borrar(cod); }
    if (rol !== 'local') guarda('mesa', null);
    G = null; rol = null; sala = null; verso = null; aviso = ''; callar();
    inicio();
  }

  /* ---------- en línea ----------
     Quien abre la mesa ordena todo y publica: sala (sillas), ini (semilla), x (jugadas). Los invitados
     mandan hola, j (jugada) y chau. Cada dispositivo reproduce la partida; recargar la reconstruye. */
  const limpio = s => String(s || '').replace(/["\\\u0000-\u001f]/g, '').trim().slice(0, 14) || 'Jugador';
  const miNom = () => limpio(cfg.nom[0]);
  Net.onRed = ok => { if (red !== ok) { red = ok; if (rol && rol !== 'local') { G ? pintar() : sala && lobby(); } } };
  const avisarSala = () => Net.enviar(0, { t: 'sala', k: k++, n: sala.n, si: sala.sillas.map(x => x ? [x.id, x.nom] : 0) });
  function volverConAviso(t) { clearTimeout(timer); quitarReparto(); Net.cortar(); guarda('mesa', null); rol = null; sala = null; G = null; verso = null; callar(); aviso = t; inicio(); }
  async function crear() {
    aviso = ''; const n = cfg.n; app.innerHTML = '<div class="panel" style="margin:auto"><h1>Abriendo la mesa…</h1></div>';
    try { cod = await Net.crear(n); } catch { aviso = 'No se pudo abrir la mesa. Revisá la conexión y probá de nuevo.'; return inicio(); }
    cid = Net.id(); rol = 'host'; k = 0; sala = { n, sillas: Array(n).fill(null) }; sala.sillas[0] = { id: cid, nom: miNom() };
    guarda('mesa', { cod, cid, host: true });
    conectar(); avisarSala(); lobby();
  }
  async function entrar(id) {
    const c = cod; app.innerHTML = `<div class="panel" style="margin:auto"><h1>Mesa ${esc(c)}</h1><p>Buscando la mesa…</p></div>`;
    try { if (!await Net.existe(c)) return volverConAviso('No hay ninguna mesa con ese código, o ya se cerró.'); }
    catch { aviso = 'No se pudo entrar. Revisá la conexión y probá de nuevo.'; return inicio(); }
    cid = id || Net.id(); rol = 'guest'; k = 0; sala = null; olvidarInvitacion();
    guarda('mesa', { cod: c, cid });
    conectar(); Net.enviar(1, { t: 'hola', id: cid, nom: miNom(), silla: -1 });
  }
  async function volver() {
    const m = lee('mesa', null); if (!m?.cid) { guarda('mesa', null); return inicio(); }
    cod = m.cod; aviso = '';
    if (!m.host) return entrar(m.cid);
    try { if (!await Net.existe(cod)) return volverConAviso('Esa mesa ya se cerró.'); } catch { aviso = 'No se pudo volver a la mesa. Revisá la conexión y probá de nuevo.'; return inicio(); }
    cid = m.cid; rol = 'host'; k = 0; sala = null; conectar();
  }
  function conectar() {
    red = true; espera = {}; G = null; const mio0 = rol, c = cod;
    Net.escuchar(c, (ms, inicial) => { if (rol === mio0 && cod === c) recibir(ms, inicial); },
      () => { if (rol === mio0 && cod === c) volverConAviso(mio0 === 'host' ? 'La mesa se cerró.' : 'Quien abrió la mesa la cerró.'); });
  }
  const arrancaDe = m => T.nuevo(sala.n, sala.sillas.map((x, i) => x ? { nom: x.nom, tipo: 'human', who: x.id } : { nom: BOTS[i], tipo: 'bot' }), m.sem);
  function recibir(ms, inicial) {
    const propios = rol === 'host' && !(inicial && !sala); // el eco de lo que ya apliqué
    if (!propios) {
      const antes = G; let cambio = false, g = G;
      for (const m of ms) if (m.f === 0 && Number.isInteger(m.k) && m.k >= k) espera[m.k] = espera[m.k] || m;
      for (; espera[k]; delete espera[k++]) {
        const m = espera[k];
        if (m.t === 'sala' && [2, 4, 6].includes(m.n) && Array.isArray(m.si)) { sala = { n: m.n, sillas: Array.from({ length: m.n }, (_, i) => m.si[i] ? { id: String(m.si[i][0]), nom: limpio(m.si[i][1]) } : null) }; cambio = true; }
        else if (m.t === 'ini' && sala) { G = arrancaDe(m); cambio = true; }
        else if (m.t === 'x' && G && T.aplicar(G, m.s, String(m.a))) { cambio = true; if (antes === G && !inicial) novedades(); }
      }
      if (G && G !== antes) {
        if (rol === 'guest' && !G.who.includes(cid)) return volverConAviso('La partida ya empezó y no quedó lugar.');
        arrancar(G, rol);
      } else if (cambio) G ? pintar() : lobby();
      if (rol === 'host' && !sala) { sala = { n: cfg.n, sillas: Array(cfg.n).fill(null) }; sala.sillas[0] = { id: cid, nom: miNom() }; avisarSala(); lobby(); }
    }
    if (rol !== 'host') return;
    let pedidos = ms.filter(m => m.f === 1 && m.id);
    if (inicial) { const u = {}; pedidos.forEach(m => { u[m.id + (m.t === 'j')] = m; }); pedidos = Object.values(u); } // al recargar vale lo último de cada quien
    pedidos.forEach(m => pedido(m, inicial));
  }
  function pedido(m, inicial) {
    const id = String(m.id).slice(0, 6), i = sala.sillas.findIndex(x => x && x.id === id);
    if (id === cid) return;
    if (G) {
      if (i < 0) return;
      if (m.t === 'chau') hacer(i, 'bot');
      else if (m.t === 'hola') { if (!inicial) hacer(i, 'humano'); }
      else if (m.t === 'j' && m.s === i && G.tipo[i] === 'human' && (m.q === G.seq || G.fase === 'voto' && m.q >= G.voto0 && ['con', 'sin'].includes(m.a)) && T.legal(G, i).includes(m.a)) hacer(i, m.a);
      return;
    }
    if (m.t === 'chau') { if (i < 0) return; sala.sillas[i] = null; }
    else if (m.t === 'hola') {
      const q = Number.isInteger(m.silla) && m.silla >= 0 && sala.sillas[m.silla] === null ? m.silla : -1;
      if (i >= 0 && q < 0) return;
      const l = q >= 0 ? q : sala.sillas.indexOf(null);
      if (l < 0) return;
      if (i >= 0) sala.sillas[i] = null;
      sala.sillas[l] = { id, nom: limpio(m.nom) };
    } else return;
    avisarSala(); lobby();
  }
  function lobby() {
    capa.innerHTML = '';
    const yo = sala.sillas.findIndex(x => x && x.id === cid);
    app.innerHTML = `<div class="panel" style="margin:auto"><h1>Mesa de ${sala.n / 2} vs ${sala.n / 2}</h1><p>Código para sentarse</p><div class="codigo">${esc(cod)}</div>
    <div class="asientos">${sala.sillas.map((x, i) => `<div class="asiento"><i class="dot t${i % 2}"></i><b>${x ? esc(x.nom) + (i === yo ? ' (vos)' : '') : 'Libre'}</b>${!x && rol === 'guest' ? `<button data-silla="${i}">Acá</button>` : '<span></span>'}</div>`).join('')}</div>
    <p class="nota">Los de un mismo color son compañeros. ${rol === 'host' ? 'Las sillas libres las ocupa la máquina. La partida se maneja desde acá: dejá esta página abierta.' : yo < 0 ? sala.sillas.includes(null) ? 'Pidiendo lugar…' : 'La mesa está completa.' : 'Esperando que empiece quien abrió la mesa.'}</p>
    <div class="fila"><button data-do="copiar">Copiar invitación</button>${navigator.share ? '<button data-do="compartir">Compartir</button>' : ''}</div>
    <div class="fila">${rol === 'host' ? '<button class="p" data-do="largar">Empezar</button>' : ''}<button class="g" data-do="salir">Salir</button></div>${red ? '' : '<p role="alert"><b>Sin conexión. Reintentando…</b></p>'}</div>`;
  }
  const invitacion = () => `${location.origin}${location.pathname}?sala=${cod}`;
  function largar() {
    const sem = (Math.random() * 4294967296) | 0;
    Net.enviar(0, { t: 'ini', k: k++, sem });
    arrancar(arrancaDe({ sem }), 'host');
  }

  /* ---------- partido ---------- */
  function fosforos(p) { // tanteo de a cinco: cuadrado y diagonal; raya a los 15
    let o = '';
    for (let k = 0; k < 6; k++) {
      const x = 4 + k * 32 + (k > 2 ? 12 : 0), q = Math.max(0, Math.min(5, p - k * 5));
      [[x, 22, x, 4], [x, 3, x + 20, 3], [x + 21, 4, x + 21, 22], [x + 20, 23, x, 23], [x + 1, 21, x + 20, 4]].forEach(([a, b, c, d], i) => {
        o += i < q ? `<path d="M${a} ${b}L${c} ${d}" stroke="#ffe3a8" stroke-width="2.6"/><circle cx="${c}" cy="${d}" r="2.2" fill="#f0442e"/>` : i < 4 ? `<path d="M${a} ${b}L${c} ${d}" stroke="#fff4dc" stroke-opacity=".16" stroke-width="1.5"/>` : '';
      });
    }
    return `<svg class="fosforos" viewBox="0 0 208 26" preserveAspectRatio="xMinYMid meet" aria-hidden="true">${o}<path d="M100 1V25" stroke="#fff4dc" stroke-opacity=".7" stroke-width="2"/></svg>`;
  }
  const lado = t => `<div class="lado t${t}"><b>${G.pts[t]}</b><span>${esc(equipo(t))}</span>${fosforos(G.pts[t])}</div>`;
  const AREAS = { 2: { 0: '3/1', 1: '1/1' }, 4: { 0: '3/2', 1: '2/3', 2: '1/2', 3: '2/1' }, 6: { 0: '3/2', 1: '2/3', 2: '1/3', 3: '1/2', 4: '1/1', 5: '2/1' } };
  function silla(s) {
    const r = G.r, d = (s - me + G.n) % G.n, on = r.seats.includes(s);
    const turno = G.fase === 'juego' && T.legal(G, s).length;
    const js = r.bazas.map((b, i) => {
      const x = b.find(y => y.s === s); if (!x) return '';
      const mx = Math.max(...b.map(y => T.fuerza(y.c))), k = G.mano + '.' + G.duelo + x.c, nueva = !yaJugadas.has(k); yaJugadas.add(k);
      return carta(x.c, (T.fuerza(x.c) === mx ? 'gana ' : '') + (nueva ? 'nueva' : ''));
    }).join('');
    const quedan = T.mano(G, s).length;
    const e = G.ev.filter(x => x.id > (G.r.ev0 ?? 0)).slice(-5).reverse().find(x => x.s === s);
    if (e && !hora[e.id]) hora[e.id] = Date.now();
    const hace = e ? Date.now() - hora[e.id] : 0, reciente = e && hace < 4000;
    const mostrar = G.fase !== 'juego' && r.gano && r.gano.s === s && r.gano.v !== undefined;
    const señas = s !== me && G.tipo[s] === 'bot' && T.eq(s) === T.eq(me) && mio(me) && !tapado && on && G.fase === 'juego' && r.seats.includes(me);
    return `<div class="silla ${turno ? 'turno' : ''} ${on ? '' : 'off'}" data-silla-de="${s}" style="grid-area:${AREAS[G.n][d]}">
      <div class="chapa"><i class="dot t${s % 2}"></i><span>${esc(G.nom[s])}</span>${r.mano === s ? '<small>mano</small>' : ''}</div>
      ${d ? `<div class="dorsos">${dorso().repeat(quedan)}</div>` : ''}
      <div class="jugadas">${mostrar && !js ? G.deal[s].map(c => carta(c)).join('') : js || (señas ? `<span class="senia">Seña: ${T.seña(G, s)}</span>` : '')}</div>
      ${reciente ? `<div class="globo ${e.k}" style="animation-delay:-${hace}ms">${esc(e.txt)}</div>` : ''}</div>`;
  }
  const ROT = { envido: 'Envido', real: 'Real envido', falta: 'Falta envido', flor: '¡Flor!', quiero: 'Quiero', no: 'No quiero', mazo: 'Irse al mazo', contra: 'Contraflor', resto: 'Contraflor al resto', achico: 'Con flor me achico' };
  const rotTruco = () => ['', 'Truco', 'Quiero retruco', 'Quiero vale cuatro'][G.r.tp ? G.r.tp.lvl + 1 : G.r.nivel + 1];
  function pintar() {
    if (!G) return;
    const clave = G.fase === 'juego' ? G.mano + '.' + G.duelo : G.fase === 'voto' ? '' : claveMano;
    const empieza = clave && clave !== claveMano && !G.r.bazas[0].length && !G.r.tp && !G.r.ep && !G.r.fp;
    claveMano = clave;
    if (empieza || G.fase !== 'juego') quitarReparto();
    if (empieza) reparto = { nuevo: true };
    if (rol === 'local') {
      const as = T.actores(G).filter(mio);
      if (as.length && !as.includes(me) && G.fase === 'juego') { me = as[0]; tapado = mias().length > 1; }
    }
    const foco = document.activeElement?.dataset?.a;
    if (G.r && G.fase !== 'voto' && G.fase !== 'moneda' && G.fase !== 'salio') pintarMesa();
    else app.innerHTML = '<div class="juego"></div>';
    if (foco) app.querySelector(`[data-a="${foco}"]`)?.focus();
    if (empieza) repartir();
    pintarCapa();
  }
  /* Reparto al empezar cada mano. Va en una capa propia, encima de la mesa, así no se corta si la mesa se
     repinta. Mientras dura no se ven cartas ni se puede jugar; tocando la pantalla se saltea. */
  function golpecito(cuando) {
    if (!ac || cfg.canta === 'no') return;
    const n = ac.createBufferSource(), b = ac.createBuffer(1, 900, ac.sampleRate), d = b.getChannelData(0), g = ac.createGain();
    for (let i = 0; i < 900; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / 900) ** 3;
    n.buffer = b; g.gain.value = .12; n.connect(g).connect(ac.destination); n.start(ac.currentTime + cuando / 1000);
  }
  function finReparto() {
    if (!reparto) return;
    clearTimeout(reparto.t); reparto.el.remove(); reparto = null;
    if (G) { pintar(); programar(); }
  }
  function repartir() {
    const r = G.r, el = document.createElement('div'), quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const nuevoDuelo = G.modo === 'punta' && G.duelo > 0, rit = rol === 'local' ? Math.max(1, cfg.vel) : 1;
    const duelo = `${esc(G.nom[r.seats[0]])} contra ${esc(G.nom[r.seats[1]])}`;
    el.className = 'reparto';
    el.innerHTML = `<div class="cartel"><b>${nuevoDuelo ? 'Duelo ' + (G.duelo + 1) + ' de 3' : 'Mano ' + (G.mano + 1)}</b><span>${G.modo === 'punta' ? (nuevoDuelo ? '' : 'Punta y hacha: ') + duelo : `${G.n === 6 ? 'Redondo. ' : ''}Da ${esc(G.nom[G.dealer])}, sale ${esc(G.nom[r.mano])}`}</span></div>`;
    document.body.append(el);
    el.firstChild.style.top = app.querySelector(`[data-silla-de="${me}"] .chapa`).getBoundingClientRect().top - el.firstChild.offsetHeight / 2 - 8 + 'px'; // justo arriba de mi lugar, sin tapar las sillas
    let dura = 1500 / rit;
    if (!nuevoDuelo) {
      const lugar = s => { const q = app.querySelector(`[data-silla-de="${s}"] .chapa`).getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.bottom + 20 }; };
      const dock = app.querySelector('.mano').getBoundingClientRect(), desde = lugar(G.dealer), paso = Math.min(120, 1500 / (3 * G.n)) / rit, vuelo = 340 / rit;
      const veoMano = mio(me);
      for (let i = 0; i < 3 * G.n; i++) {
        const s = (G.dealer + 1 + i) % G.n, v = Math.floor(i / G.n), aMi = s === me && veoMano;
        const a = aMi ? { x: dock.left + dock.width / 2 + (v - 1) * 62, y: dock.top + dock.height / 2 } : lugar(s);
        if (!aMi) a.x += (v - 1) * 11;
        const c = document.createElement('div'); c.className = 'vuela'; c.innerHTML = dorso(); el.append(c);
        const fin = `translate(${a.x}px,${a.y}px) rotate(${(v - 1) * 7}deg) scale(${aMi ? 1.5 : .62})`;
        if (quieto) c.style.transform = fin;
        else c.animate([{ transform: `translate(${desde.x}px,${desde.y}px) rotate(-150deg) scale(.7)`, opacity: 0 }, { opacity: 1, offset: .15 }, { transform: fin, opacity: 1 }], { duration: vuelo, delay: i * paso, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' });
        golpecito(i * paso);
      }
      dura = 3 * G.n * paso + vuelo + 550 / rit;
    }
    el.addEventListener('click', finReparto);
    reparto = { el, hasta: Date.now() + dura, t: setTimeout(finReparto, dura) };
  }
  function pregunta() {
    const r = G.r, rival = s => esc(G.nom[s]);
    if (r.fp) return `${rival(r.fp.by)} cantó ${{ flor: 'flor y vos también tenés', contra: 'contraflor', resto: 'contraflor al resto' }[r.fp.st]}. Tu flor: ${T.florDe(G.deal[me])}`;
    if (r.ep) return T.legal(G, me).includes('flor') ? 'Hay envido y tenés flor: cantala' : `${rival(r.ep.by)} cantó ${{ envido: 'envido', real: 'real envido', falta: 'falta envido' }[r.ep.ch.at(-1)]}: si querés, ${T.envQ(G, r.ep.ch)} puntos. Tenés ${T.envidoDe(G.deal[me])}`;
    if (r.tp) return `${rival(r.tp.by)} cantó ${['', 'truco', 'retruco', 'vale cuatro'][r.tp.lvl]}. ¿Querés?`;
    return `Te toca. Tenés ${G.flor && T.esFlor(G.deal[me]) ? 'flor de ' + T.florDe(G.deal[me]) : T.envidoDe(G.deal[me]) + ' de envido'}`;
  }
  function pintarMesa() {
    const r = G.r, L = mio(me) && !tapado && !reparto && mandada !== G.seq ? T.legal(G, me) : [];
    const vale = ['', 'Truco querido', 'Retruco querido', 'Vale cuatro querido'][r.nivel];
    const acc = L.filter(a => !a.startsWith('c:') && a !== 'seguir' && a !== 'revancha');
    let texto = acc.length || L.length && G.fase === 'juego' ? pregunta() : '';
    if (!texto && G.fase === 'juego') {
      const q = T.actores(G);
      texto = mandada === G.seq ? 'Enviando…' : q.length ? (r.tp || r.ep || r.fp ? 'Espera respuesta de ' : 'Juega ') + esc(G.nom[q[0]]) : '';
    }
    let fin = '';
    if (G.fase === 'finMano' || G.fase === 'fin') {
      const por = { mano: 'la mano' };
      texto = r.tantos.map(x => `${esc(equipo(x.t))} +${x.p} por ${por[x.por] || x.por}${r.gano && (x.por.includes('envido') || x.por.includes('flor')) && !x.por.includes('no querid') ? ` (${esc(G.nom[r.gano.s])}: ${r.gano.v})` : ''}`).join('<br>');
      const sig = G.modo === 'punta' && G.duelo < 2 ? 'Siguiente duelo' : 'Repartir';
      if (G.fase === 'finMano' && mias().length) fin = `<button class="p" data-a="seguir">${sig}</button>`;
    }
    const verMano = mio(me) && !tapado && !reparto ? T.mano(G, me) : [];
    if (reparto) texto = G.duelo ? 'Empieza otro duelo' : 'Repartiendo…';
    app.innerHTML = `<div class="juego ${reparto ? 'repartiendo' : ''}"><div class="tanteador">${lado(0)}<div class="medio"><strong>${G.n === 6 ? (G.modo === 'punta' ? `Punta y hacha ${G.duelo + 1}/3` : 'Redondo') : 'A 30'}</strong>${red || rol === 'local' ? G.flor ? 'Con flor' : 'Sin flor' : 'Reconectando…'}</div>${lado(1)}<button class="g" data-do="menu">Menú</button></div>
    <div class="mesa n${G.n}">${G.nom.map((_, s) => silla(s)).join('')}<div class="centro" ${G.n === 2 ? '' : 'style="grid-area:2/2"'}><div class="bazas" aria-label="Bazas">${[0, 1, 2].map(i => `<i class="${r.res[i] === undefined ? '' : r.res[i] === -1 ? 'rp' : 'r' + r.res[i]}"></i>`).join('')}</div>${vale}</div></div>
    <div class="dock"><div class="mano">${verMano.map(c => `<button data-a="c:${c}" ${L.includes('c:' + c) ? '' : 'disabled'} aria-label="Jugar ${T.nombre(c)}">${carta(c)}</button>`).join('')}</div>
    <div class="acciones"><p aria-live="polite">${texto}</p>${acc.map(a => `<button class="${a === 'flor' ? 'f' : a === 'quiero' || a === 'truco' ? 'p' : ['no', 'mazo', 'achico'].includes(a) ? 'g' : ''}" data-a="${a}">${a === 'truco' ? rotTruco() : ROT[a]}</button>`).join('')}${fin}${aviso ? `<p role="alert">${esc(aviso)}</p>` : ''}</div></div></div>`;
  }
  const FLOR = `<svg viewBox="0 0 120 120" aria-hidden="true"><g fill="#fff" stroke="#2b0514" stroke-width="2.5">${[0, 1, 2, 3, 4, 5].map(i => `<ellipse cx="60" cy="30" rx="17" ry="27" transform="rotate(${i * 60} 60 60)"/>`).join('')}</g><circle cx="60" cy="60" r="16" fill="#ffd23f" stroke="#2b0514" stroke-width="2.5"/></svg>`;
  const SOL = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" fill="#e8b32c" stroke="#8a5a0a" stroke-width="2"/><circle cx="50" cy="50" r="42" fill="#d9dde0" stroke="#8a5a0a"/>${Array.from({ length: 16 }, (_, i) => `<path d="M47 27L50 11L53 27Z" fill="#a5710f" transform="rotate(${i * 22.5} 50 50)"/>`).join('')}<circle cx="50" cy="50" r="21" fill="#e8b32c" stroke="#8a5a0a" stroke-width="1.5"/><path d="M41 46h6M53 46h6M50 47v7M43 59q7 5 14 0" stroke="#6b4206" stroke-width="2" fill="none"/></svg>`;
  const CECA = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" fill="#e8b32c" stroke="#8a5a0a" stroke-width="2"/><circle cx="50" cy="50" r="42" fill="#d9dde0" stroke="#8a5a0a"/><text x="50" y="65" text-anchor="middle" font-size="46" font-weight="800" fill="#6b4206" font-family="Asap,sans-serif">1</text><text x="50" y="81" text-anchor="middle" font-size="12" font-weight="700" fill="#6b4206" font-family="Asap,sans-serif">PESO</text></svg>`;
  function pintarCapa() {
    let h = '';
    if (G.fase === 'voto') h = `<div><h2>¿Jugamos con flor?</h2><p>Vota cada jugador y gana la mayoría. Si hay empate, decide la moneda.</p><div class="voto">${G.nom.map((n, i) => `<div class="r"><b>${esc(n)}</b>${G.tipo[i] === 'bot' ? '<span>vota al final</span>' : i in G.votos ? '<span>Ya votó</span>' : mio(i) && mandada !== G.seq ? `<span class="fila"><button class="f" data-a="con" data-s="${i}">Con flor</button><button data-a="sin" data-s="${i}">Sin flor</button></span>` : '<span>Pensando…</span>'}</div>`).join('')}</div></div>`;
    else if (G.fase === 'moneda' || G.fase === 'salio') {
      const v = Object.values(G.votos).filter(x => x === 'con').length, sal = G.fase === 'salio';
      if (sal && girada === G.seq && capa.querySelector('.moneda')) return;
      if (sal) girada = G.seq;
      h = `<div><p><b>${G.empate ? 'Votación empatada: el azar decidió que se juega ' : `${Math.max(v, G.n - v)} votos contra ${Math.min(v, G.n - v)}: se juega `}${G.flor ? 'con' : 'sin'} flor.</b></p><div class="moneda"><div class="${sal ? 'm' + G.moneda : ''}">${SOL}${CECA}</div></div>
      ${sal ? `<div class="tras" style="display:grid;gap:14px;justify-items:center"><h2>${G.moneda ? 'Ceca' : 'Cara'}: es mano ${esc(G.nom[(G.dealer + 1) % G.n])}</h2><button class="p" data-a="seguir">Repartir</button></div>`
        : `<h2>¿Quién empieza?</h2><p>Cara (el sol), sale ${esc(equipo(0))}. Ceca (el número), sale ${esc(equipo(1))}.</p><button class="p" data-a="moneda">Tirar la moneda</button>`}</div>`;
    } else if (verso) h = `<div><div>${FLOR}</div><p><b>${esc(G.nom[verso.s])} canta flor</b></p><div class="copla">${verso.v.map(esc).join('<br>')}</div><button data-do="cerrarverso">Seguir</button></div>`;
    else if (G.fase === 'fin') h = `<div><h2>${G.n === 2 ? 'Ganó ' + esc(equipo(G.gana)) : esc({ Nosotros: 'Ganamos', Ellos: 'Ganaron ellos' }[equipo(G.gana)] || 'Ganaron los ' + equipo(G.gana))}</h2><p style="font-size:22px"><b>${G.pts[G.gana]} a ${G.pts[1 - G.gana]}</b></p><div class="fila" style="justify-content:center"><button class="p" data-a="revancha">Revancha</button><button class="g" data-do="salir">Volver al inicio</button></div></div>`;
    else if (tapado && !reparto) h = `<div><h2>Le toca a ${esc(G.nom[me])}</h2><p>Pasale el dispositivo, sin mirar.</p><button class="p" data-do="destapar">Soy ${esc(G.nom[me])}, ver mis cartas</button></div>`;
    capa.innerHTML = h ? `<div class="capa ${verso && !['voto', 'moneda', 'salio'].includes(G.fase) ? 'verso' : ''}">${h}</div>` : '';
  }

  /* ---------- diálogos ---------- */
  function reglas() {
    const O = [['1e'], ['1b'], ['7e'], ['7o'], ['3e', '3b', '3o', '3c'], ['2e', '2b', '2o', '2c'], ['1o', '1c'], ['12e', '12b', '12o', '12c'], ['11e', '11b', '11o', '11c'], ['10e', '10b', '10o', '10c'], ['7b', '7c'], ['6e', '6b', '6o', '6c'], ['5e', '5b', '5o', '5c'], ['4e', '4b', '4o', '4c']];
    const N = ['Ancho de espadas', 'Ancho de bastos', 'Siete de espadas', 'Siete de oros', 'Los tres', 'Los dos', 'Anchos falsos', 'Los reyes', 'Los caballos', 'Las sotas', 'Sietes falsos', 'Los seis', 'Los cinco', 'Los cuatro'];
    const tab = (a, b, c, f) => `<table><tr><th>${a}</th><th>${b}</th><th>${c}</th></tr>${f.map(x => `<tr>${x.map(y => `<td>${y}</td>`).join('')}</tr>`).join('')}</table>`;
    $('reglas').innerHTML = `<h2>Reglamento</h2><h3>Valor de las cartas, de mayor a menor</h3><div class="orden">${O.map((g, i) => `<div><span>${g.map(c => carta(c)).join('')}</span>${N[i]}</div>`).join('')}</div>
    <h3>La mano</h3><p>Tres cartas por jugador; gana quien se lleva dos de las tres bazas. Si la primera es parda, define la segunda; si también es parda, la tercera; con tres pardas gana el mano. Si se emparda la segunda o la tercera, gana quien hizo la primera.</p>
    <h3>Truco</h3>${tab('Canto', 'Querido', 'No querido', [['Sin cantar', 1, ''], ['Truco', 2, 1], ['Retruco', 3, 2], ['Vale cuatro', 4, 3]])}<p>Sólo puede subir el equipo que aceptó el canto anterior.</p>
    <h3>Envido</h3><p>Dos cartas del mismo palo suman 20 más sus números; figuras valen 0. Se canta en la primera baza, antes de jugar tu carta, y va primero que el truco. En empate gana el mano.</p>${tab('Canto', 'Querido', 'No querido', [['Envido', 2, 1], ['Real envido', 3, 1], ['Envido, envido', 4, 2], ['Envido, real envido', 5, 2], ['Envido, envido, real envido', 7, 4], ['Falta envido', 'Lo que le falta al que va ganando', 'Lo cantado antes, mínimo 1']])}
    <h3>Flor</h3><p>Tres cartas del mismo palo: 20 más los tres números. Anula el envido. Si hay envido cantado y tenés flor, hay que cantarla; si jugás tu primera carta sin cantarla, la perdés.</p>${tab('Canto', 'Querido', 'No querido', [['Flor', '3 por cada flor', ''], ['Con flor me achico', '', 4], ['Contraflor', 6, 4], ['Contraflor al resto', 'La falta más 3 por flor', '4 o 6']])}
    <h3>Tres contra tres</h3><p>Se alterna una mano de redondo, todos juntos, con una de punta y hacha: tres duelos, cada uno contra quien tiene enfrente. Cuando un equipo llega a ${T.TOPE_PUNTA} puntos se juega sólo redondo hasta los 30. En punta y hacha la falta envido y la contraflor al resto valen 6.</p>
    <p class="nota">Los puntajes de la flor cambian según la mesa. Estos son los que usa este juego.</p><button class="p" data-cerrar="reglas">Cerrar</button>`;
    $('reglas').showModal(); $('reglas').scrollTop = 0;
  }
  function menu() {
    const rem = rol === 'host' ? G.nom.map((n, i) => i).filter(i => G.tipo[i] === 'human' && !mio(i)) : [];
    $('menu').innerHTML = `<div class="menu"><h2>Menú</h2>${rol !== 'local' ? `<p>Mesa <b>${esc(cod)}</b></p>` : ''}
    <label for="voz">Voz del dispositivo</label><select id="voz"><option value="todo">Todos los cantos</option><option value="flor">Sólo la flor</option><option value="no">Silencio</option></select>
    ${rol === 'guest' ? '' : '<label for="vel">Ritmo de la máquina</label><select id="vel"><option value="0.6">Tranquilo</option><option value="1">Normal</option><option value="2">Rápido</option></select>'}
    ${rem.map(i => `<button class="g" data-bot="${i}">Que la máquina siga por ${esc(G.nom[i])}</button>`).join('')}
    <button data-do="reglas">Reglamento</button><button class="g" data-do="salir">${rol === 'host' ? 'Cerrar la mesa' : 'Volver al inicio'}</button><button class="p" data-cerrar="menu">Seguir jugando</button></div>`;
    $('voz').value = cfg.canta; if ($('vel')) $('vel').value = String(cfg.vel);
    $('menu').showModal();
  }

  /* ---------- eventos ---------- */
  const HACE = {
    empezar() {
      const g = T.nuevo(cfg.n, Array.from({ length: cfg.n }, (_, i) => ({ nom: cfg.nom[i].trim() || (cfg.hum[i] ? 'Jugador ' + (i + 1) : BOTS[i]), tipo: cfg.hum[i] ? 'human' : 'bot' })));
      guarda('partida', g); arrancar(g, 'local');
    },
    retomar() { arrancar(lee('partida', null), 'local'); if (mias().length > 1 && G.fase === 'juego') { tapado = true; pintar(); } },
    crear, volver, largar, reglas, menu,
    unirse() { cod = $('codigo').value.trim().toUpperCase(); aviso = ''; if (/^[A-Z2-9]{5}$/.test(cod)) lee('mesa', null)?.cod === cod ? volver() : entrar(); else { aviso = 'El código tiene cinco letras o números.'; inicio(); } },
    copiar() { const b = document.querySelector('[data-do=copiar]'); navigator.clipboard?.writeText(invitacion()).then(() => { b.textContent = 'Copiada'; }, () => { b.textContent = invitacion(); }); },
    compartir() { navigator.share({ text: `¡Truco! Sentate a la mesa ${cod}: ${invitacion()}` }).catch(() => { }); },
    salir() { $('menu').close(); salir(); },
    destapar() { tapado = false; pintar(); },
    cerrarverso() { callar(); verso = null; tVerso = 0; pintar(); programar(); }
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.a) { aviso = ''; jugar(d.a, d.s !== undefined ? +d.s : mio(me) ? me : mias()[0]); }
    else if (d.do) HACE[d.do]();
    else if (d.cerrar) $(d.cerrar).close();
    else if (d.n) { cfg.n = +d.n; guarda('cfg', cfg); inicio(); }
    else if (d.tab) { cfg.tab = d.tab; aviso = ''; guarda('cfg', cfg); inicio(); }
    else if (d.hum) { cfg.hum[d.hum] = cfg.hum[d.hum] ? 0 : 1; guarda('cfg', cfg); inicio(); }
    else if (d.silla) { Net.enviar(1, { t: 'hola', id: cid, nom: miNom(), silla: +d.silla }); }
    else if (d.bot) { $('menu').close(); hacer(+d.bot, 'bot'); }
  });
  document.addEventListener('input', e => {
    const d = e.target.dataset;
    if (d.nom !== undefined) { cfg.nom[d.nom] = e.target.value; guarda('cfg', cfg); }
    if (e.target.id === 'voz') { cfg.canta = e.target.value; if (cfg.canta !== 'todo') callar(); guarda('cfg', cfg); }
    if (e.target.id === 'vel') { cfg.vel = +e.target.value; guarda('cfg', cfg); programar(); }
  });
  inicio();
}
