{
  const T = Truco, $ = i => document.getElementById(i), app = $('app'), capa = $('capa');
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  $('simbolos').innerHTML = SIMBOLOS;
  const lee = (k, d) => { try { return JSON.parse(localStorage['truco_' + k]) ?? d; } catch { return d; } };
  const guarda = (k, v) => { try { v === null ? delete localStorage['truco_' + k] : localStorage['truco_' + k] = JSON.stringify(v); } catch { } };

  const BOTS = ['Cacho', 'Beba', 'Tito', 'Chola', 'Rulo', 'Nelly'];
  const cfg = Object.assign({ n: 2, nom: ['', '', '', '', '', ''], hum: [1, 0, 0, 0, 0, 0], canta: 'todo', vel: 1, tab: 'local' }, lee('cfg', {}));
  // rol: null | 'local' | 'host' | 'guest'
  let G = null, rol = null, cod = '', sala = null, me = 0, tapado = false, visto = 0, timer = 0, tVerso = 0, verso = null, aviso = '', mandada = -1, yaJugadas = new Set();
  let ultimoAct = {}, miDoc = null, girada = -1, hora = {};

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
  const mio = s => G.tipo[s] === 'human' && (rol === 'local' ? true : G.who[s] === Net.cid);
  const mias = () => G.nom.map((_, s) => s).filter(mio);
  const equipo = t => {
    if (G.n === 2) return G.nom[t];
    const ts = new Set(mias().map(T.eq));
    return ts.size === 1 ? (ts.has(t) ? 'Nosotros' : 'Ellos') : ['Celestes', 'Colorados'][t];
  };

  function jugar(a, s = me) {
    if (rol === 'guest') {
      if (mandada === G.seq) return;
      mandada = G.seq; miDoc = { ...miDoc, act: { seq: G.seq, a, s } };
      Net.poner('mesas/' + cod + '/gente/' + Net.cid, miDoc, fallo).then(() => setTimeout(() => { if (G && mandada === G.seq) { mandada = -1; pintar(); } }, 6000));
      pintar(); return;
    }
    if (T.act(G, s, a)) cambio();
  }
  function cambio() {
    if (rol === 'local') guarda('partida', G);
    if (rol === 'host') { sala.G = G; publicar(); }
    novedades(); pintar(); programar();
  }
  const publicar = () => Net.poner('mesas/' + cod, { j: JSON.stringify(sala) }, fallo);
  function fallo(e) {
    aviso = /denied|permission|forbid|not_allowed/i.test((e?.code || '') + (e?.message || '')) ? 'No tenés permiso para escribir en esta mesa. Pedile a quien la compartió acceso de colaborador.' : 'No se pudo guardar la jugada. Revisá la conexión y probá de nuevo.';
    mandada = -1; G ? pintar() : rol ? sala && lobby() : inicio();
  }
  function programar() {
    clearTimeout(timer);
    if (!G || rol === 'guest') return;
    const esperaVerso = Math.max(0, tVerso - Date.now());
    if (G.fase === 'finMano' && G.modo === 'punta' && !G.r.seats.some(s => G.tipo[s] === 'human')) { timer = setTimeout(() => { T.seguir(G); G.seq++; cambio(); }, 3200 / cfg.vel + esperaVerso); return; }
    if (G.fase !== 'juego') return;
    const as = T.actores(G);
    if (!as.length || as.some(s => G.tipo[s] === 'human')) return;
    const s = as[0], a = T.bot(G, s), r = G.r;
    const pausa = r.bazas[r.bazas.length - 1].length === 0 && r.res.length ? 700 : 0;
    const g0 = G, q0 = G.seq, tirar = () => { if (G !== g0 || G.seq !== q0) return; if (pend) { timer = setTimeout(tirar, 120); return; } if (T.act(G, s, a)) cambio(); };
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
  function inicio() {
    capa.innerHTML = '';
    const g = lee('partida', null), on = lee('mesa', null);
    const linea = Net.db ? `<div class="fila"><button class="p" data-do="crear">Abrir una mesa</button></div>
      <div class="fila"><input id="codigo" maxlength="4" placeholder="Código de la mesa" aria-label="Código de la mesa" autocapitalize="characters" autocomplete="off" style="flex:1 1 160px;width:auto"><button data-do="unirse">Sentarme</button></div>
      <p class="nota">Cada quien juega desde su dispositivo con esta misma página. Compartila y pasá el código.</p>`
      : `<p>${Net.db === undefined ? 'Conectando…' : 'Las mesas en línea funcionan abriendo esta página en claude.ai con la sesión iniciada. Acá podés jugar en este dispositivo.'}</p>`;
    app.innerHTML = `<div class="inicio"><div class="poster"><div class="abanico">${['7o', '7e', '1b', '1e'].map((c, i) => carta(c).replace('<svg ', `<svg style="transform:rotate(${-33 + i * 22}deg)" `)).join('')}</div></div>
    <div class="panel"><h1>Truco argentino</h1><p>A 30 puntos. Se vota la flor, se tira la moneda y a jugar.</p>
    ${g && g.fase !== 'fin' ? `<button class="p" data-do="retomar">Seguir la partida guardada (${g.pts.join(' a ')})</button>` : ''}
    ${on && Net.db ? `<button class="p" data-do="volver">Volver a la mesa ${esc(on.cod)}</button>` : ''}
    <div class="seg" role="group" aria-label="Modalidad">${[2, 4, 6].map(n => `<button data-n="${n}" aria-pressed="${cfg.n === n}">${n / 2} vs ${n / 2}</button>`).join('')}</div>
    <div class="seg" role="group" aria-label="Dónde se juega"><button data-tab="local" aria-pressed="${cfg.tab === 'local'}">En este dispositivo</button><button data-tab="linea" aria-pressed="${cfg.tab === 'linea'}">En línea</button></div>
    ${cfg.tab === 'local' ? `<div class="asientos">${Array.from({ length: cfg.n }, (_, i) => `<div class="asiento"><i class="dot t${i % 2}"></i><input id="nom${i}" data-nom="${i}" maxlength="14" autocomplete="off" aria-label="Nombre del jugador ${i + 1}" placeholder="${cfg.hum[i] ? 'Jugador ' + (i + 1) : BOTS[i]}" value="${esc(cfg.nom[i])}"><button class="${cfg.hum[i] ? 'p' : 'g'}" data-hum="${i}" ${i ? '' : 'disabled'} style="width:104px">${cfg.hum[i] ? 'Persona' : 'Máquina'}</button></div>`).join('')}</div>
    <div class="fila"><button class="p" data-do="empezar">Empezar</button><button class="g" data-do="reglas">Reglamento</button></div>`
      : `<input id="nom0" data-nom="0" maxlength="14" autocomplete="off" placeholder="Tu nombre" aria-label="Tu nombre" value="${esc(cfg.nom[0])}">${linea}<div class="fila"><button class="g" data-do="reglas">Reglamento</button></div>`}
    ${aviso ? `<p role="alert"><b>${esc(aviso)}</b></p>` : ''}</div></div>`;
  }
  function arrancar(g, r) { G = g; rol = r; visto = G.evId; verso = null; tVerso = 0; mandada = -1; me = mias()[0] ?? 0; tapado = false; yaJugadas = new Set(); girada = -1; aviso = ''; pintar(); programar(); }
  function salir() {
    clearTimeout(timer);
    if (rol === 'guest' && miDoc) Net.poner('mesas/' + cod + '/gente/' + Net.cid, { ...miDoc, fuera: true });
    if (rol === 'host') { sala.cerrada = true; publicar(); }
    if (rol !== 'local') guarda('mesa', null);
    Net.cortar(); G = null; rol = null; sala = null; verso = null; aviso = ''; callar();
    inicio();
  }

  /* ---------- en línea ---------- */
  const miNom = () => cfg.nom[0].trim() || 'Jugador';
  async function crear() {
    aviso = ''; cod = Net.codigo(); rol = 'host';
    sala = { n: cfg.n, sillas: Array(cfg.n).fill(null), G: null };
    sala.sillas[0] = { id: Net.cid, nom: miNom() };
    guarda('mesa', { cod, host: true });
    publicar(); ultimoAct = {}; escucharHost(); lobby();
  }
  function escucharHost() {
    Net.gente(cod, ps => {
      if (rol !== 'host') return;
      let camb = false;
      for (const p of ps) {
        const id = String(p.id), nom = String(p.nom || 'Jugador').slice(0, 14);
        let i = sala.sillas.findIndex(x => x && x.id === id);
        if (p.fuera) { if (i > 0) { if (G) { if (G.tipo[i] === 'human') { G.tipo[i] = 'bot'; if (G.fase === 'voto') revisarVoto(); } } sala.sillas[i] = null; camb = true; } continue; }
        if (!G) {
          const q = Number.isInteger(p.silla) ? p.silla : -1;
          if (i < 0) { const l = sala.sillas[q] === null ? q : sala.sillas.indexOf(null); if (l > 0) { sala.sillas[l] = { id, nom }; camb = true; } }
          else if (q > 0 && q !== i && sala.sillas[q] === null) { sala.sillas[q] = sala.sillas[i]; sala.sillas[i] = null; camb = true; }
          else if (sala.sillas[i].nom !== nom) { sala.sillas[i].nom = nom; camb = true; }
        } else if (p.act && (p.act.seq === G.seq || G.fase === 'voto' && p.act.seq >= G.voto0 && ['con', 'sin'].includes(p.act.a))) {
          const s = p.act.s | 0;
          if (G.who[s] === id && G.tipo[s] === 'human' && T.act(G, s, String(p.act.a))) camb = true;
        }
      }
      if (camb) { if (G) cambio(); else { publicar(); lobby(); } }
    }, fallo);
  }
  function revisarVoto() { // alguien se fue sin votar: vota cualquiera de los que quedan otra vez
    const s = G.tipo.findIndex((t, i) => t === 'human' && i in G.votos);
    if (s >= 0 && !G.tipo.some((t, i) => t === 'human' && !(i in G.votos))) { const v = G.votos[s]; delete G.votos[s]; T.act(G, s, v); }
  }
  async function volver() {
    const m = lee('mesa', null); if (!m) return;
    cod = m.cod;
    if (!m.host) return entrar();
    try {
      const s = await Net.db.doc('mesas/' + cod).get();
      if (!s.exists) throw 0;
      sala = JSON.parse(s.data().j); rol = 'host'; escucharHost();
      sala.G ? arrancar(sala.G, 'host') : lobby();
    } catch { guarda('mesa', null); aviso = 'Esa mesa ya no está.'; inicio(); }
  }
  function entrar() {
    rol = 'guest'; miDoc = { nom: miNom(), silla: -1, act: null, fuera: false }; let visto1 = false;
    const lim = setTimeout(() => { if (!sala && rol === 'guest') noHay(); }, 10000);
    const noHay = () => { clearTimeout(lim); guarda('mesa', null); Net.cortar(); rol = null; sala = null; G = null; aviso = 'No encontré esa mesa, o ya se cerró.'; inicio(); };
    sala = null; app.innerHTML = `<div class="panel" style="margin:auto"><h1>Mesa ${esc(cod)}</h1><p>Buscando la mesa…</p></div>`;
    Net.mesa(cod, x => {
      if (rol !== 'guest') return;
      if (!x || x.cerrada) return noHay();
      clearTimeout(lim); sala = x;
      if (!visto1) { visto1 = true; guarda('mesa', { cod }); Net.poner('mesas/' + cod + '/gente/' + Net.cid, miDoc, fallo); }
      if (!x.G) { G = null; return lobby(); }
      if (!x.sillas.some(q => q && q.id === Net.cid)) { G = null; aviso = 'La partida ya empezó y no quedó lugar.'; return lobby(); }
      if (!G) arrancar(x.G, 'guest'); else if (x.G.seq !== G.seq || x.G.evId !== G.evId || x.G.tipo.join() !== G.tipo.join()) { G = x.G; novedades(); pintar(); }
    }, fallo);
  }
  function lobby() {
    const yo = sala.sillas.findIndex(x => x && x.id === Net.cid);
    app.innerHTML = `<div class="panel" style="margin:auto"><h1>Mesa de ${sala.n / 2} vs ${sala.n / 2}</h1><p>Código para sentarse</p><div class="codigo">${esc(cod)}</div>
    <div class="asientos">${sala.sillas.map((x, i) => `<div class="asiento"><i class="dot t${i % 2}"></i><b>${x ? esc(x.nom) + (i === yo ? ' (vos)' : '') : 'Libre'}</b>${!x && rol === 'guest' ? `<button data-silla="${i}">Acá</button>` : '<span></span>'}</div>`).join('')}</div>
    <p class="nota">Los de un mismo color son compañeros. ${rol === 'host' ? 'Las sillas libres las ocupa la máquina. No cierres esta página: la partida se maneja desde acá.' : 'Esperando que empiece quien abrió la mesa.'}</p>
    <div class="fila">${rol === 'host' ? '<button class="p" data-do="largar">Empezar</button>' : ''}<button class="g" data-do="salir">Salir</button><claude-share></claude-share></div>${aviso ? `<p role="alert"><b>${esc(aviso)}</b></p>` : ''}</div>`;
  }
  function largar() {
    arrancar(T.nuevo(sala.n, sala.sillas.map((x, i) => x ? { nom: x.nom, tipo: 'human', who: x.id } : { nom: BOTS[i], tipo: 'bot' })), 'host');
    sala.G = G; publicar();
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
    return `<div class="silla ${turno ? 'turno' : ''} ${on ? '' : 'off'}" style="grid-area:${AREAS[G.n][d]}">
      <div class="chapa"><i class="dot t${s % 2}"></i><span>${esc(G.nom[s])}</span>${r.mano === s ? '<small>mano</small>' : ''}</div>
      ${d ? `<div class="dorsos">${dorso().repeat(quedan)}</div>` : ''}
      <div class="jugadas">${mostrar && !js ? G.deal[s].map(c => carta(c)).join('') : js || (señas ? `<span class="senia">Seña: ${T.seña(G, s)}</span>` : '')}</div>
      ${reciente ? `<div class="globo ${e.k}" style="animation-delay:-${hace}ms">${esc(e.txt)}</div>` : ''}</div>`;
  }
  const ROT = { envido: 'Envido', real: 'Real envido', falta: 'Falta envido', flor: '¡Flor!', quiero: 'Quiero', no: 'No quiero', mazo: 'Irse al mazo', contra: 'Contraflor', resto: 'Contraflor al resto', achico: 'Con flor me achico' };
  const rotTruco = () => ['', 'Truco', 'Quiero retruco', 'Quiero vale cuatro'][G.r.tp ? G.r.tp.lvl + 1 : G.r.nivel + 1];
  function pintar() {
    if (!G) return;
    if (rol === 'local') {
      const as = T.actores(G).filter(mio);
      if (as.length && !as.includes(me) && G.fase === 'juego') { me = as[0]; tapado = mias().length > 1; }
    }
    const foco = document.activeElement?.dataset?.a;
    if (G.r && G.fase !== 'voto' && G.fase !== 'moneda' && G.fase !== 'salio') pintarMesa();
    else app.innerHTML = '<div class="juego"></div>';
    if (foco) app.querySelector(`[data-a="${foco}"]`)?.focus();
    pintarCapa();
  }
  function pregunta() {
    const r = G.r, rival = s => esc(G.nom[s]);
    if (r.fp) return `${rival(r.fp.by)} cantó ${{ flor: 'flor y vos también tenés', contra: 'contraflor', resto: 'contraflor al resto' }[r.fp.st]}. Tu flor: ${T.florDe(G.deal[me])}`;
    if (r.ep) return T.legal(G, me).includes('flor') ? 'Hay envido y tenés flor: cantala' : `${rival(r.ep.by)} cantó ${{ envido: 'envido', real: 'real envido', falta: 'falta envido' }[r.ep.ch.at(-1)]}: si querés, ${T.envQ(G, r.ep.ch)} puntos. Tenés ${T.envidoDe(G.deal[me])}`;
    if (r.tp) return `${rival(r.tp.by)} cantó ${['', 'truco', 'retruco', 'vale cuatro'][r.tp.lvl]}. ¿Querés?`;
    return `Te toca. Tenés ${G.flor && T.esFlor(G.deal[me]) ? 'flor de ' + T.florDe(G.deal[me]) : T.envidoDe(G.deal[me]) + ' de envido'}`;
  }
  function pintarMesa() {
    const r = G.r, L = mio(me) && !tapado && mandada !== G.seq ? T.legal(G, me) : [];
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
    const verMano = mio(me) && !tapado ? T.mano(G, me) : [];
    app.innerHTML = `<div class="juego"><div class="tanteador">${lado(0)}<div class="medio"><strong>${G.n === 6 ? (G.modo === 'punta' ? `Punta y hacha ${G.duelo + 1}/3` : 'Redondo') : 'A 30'}</strong>${G.flor ? 'Con flor' : 'Sin flor'}</div>${lado(1)}<button class="g" data-do="menu">Menú</button></div>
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
    else if (tapado) h = `<div><h2>Le toca a ${esc(G.nom[me])}</h2><p>Pasale el dispositivo, sin mirar.</p><button class="p" data-do="destapar">Soy ${esc(G.nom[me])}, ver mis cartas</button></div>`;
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
    unirse() { cod = $('codigo').value.trim().toUpperCase(); aviso = ''; if (/^[A-Z]{4}$/.test(cod)) entrar(); else { aviso = 'El código son cuatro letras.'; inicio(); } },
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
    else if (d.silla) { miDoc = { ...miDoc, silla: +d.silla }; Net.poner('mesas/' + cod + '/gente/' + Net.cid, miDoc, fallo); }
    else if (d.bot) { G.tipo[d.bot] = 'bot'; if (G.fase === 'voto') revisarVoto(); $('menu').close(); G.seq++; cambio(); }
  });
  document.addEventListener('input', e => {
    const d = e.target.dataset;
    if (d.nom !== undefined) { cfg.nom[d.nom] = e.target.value; guarda('cfg', cfg); }
    if (e.target.id === 'voz') { cfg.canta = e.target.value; if (cfg.canta !== 'todo') callar(); guarda('cfg', cfg); }
    if (e.target.id === 'vel') { cfg.vel = +e.target.value; guarda('cfg', cfg); programar(); }
  });
  const boot = d => {
    inicio();
    if (d?.rol === 'local' && lee('partida', null)) HACE.retomar();
    Net.init().then(() => { if (rol) return; if (d?.rol && d.rol !== 'local' && Net.db && lee('mesa', null)) return volver(); const f = document.activeElement?.id, v = $('codigo')?.value; inicio(); if (f) $(f)?.focus(); if (v && $('codigo')) $('codigo').value = v; });
  };
  window.claude?.hot?.snapshot?.(() => ({ rol }));
  window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
}
