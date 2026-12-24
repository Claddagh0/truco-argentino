/* Motor de truco argentino. Estado = JSON puro; toda jugada pasa por legal() y act(). */
(function (root) {
  const META = 30, TOPE_PUNTA = 20;
  const PALOS = { e: 'espadas', b: 'bastos', o: 'oros', c: 'copas' };
  const NUMS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
  const num = c => parseInt(c, 10), palo = c => c.slice(-1);
  const FUERZA = { 3: 10, 2: 9, 1: 8, 12: 7, 11: 6, 10: 5, 7: 4, 6: 3, 5: 2, 4: 1 };
  const fuerza = c => ({ '1e': 14, '1b': 13, '7e': 12, '7o': 11 }[c] || FUERZA[num(c)]);
  const tanto = c => num(c) >= 10 ? 0 : num(c);
  const nombre = c => ({ 1: 'Ancho', 10: 'Sota', 11: 'Caballo', 12: 'Rey' }[num(c)] || num(c)) + ' de ' + PALOS[palo(c)];
  const eq = s => s % 2;
  // Azar con semilla guardada en la partida: la misma semilla y las mismas jugadas dan siempre el mismo estado.
  function rnd(G) {
    G.rs = (G.rs + 0x6D2B79F5) | 0;
    let t = Math.imul(G.rs ^ (G.rs >>> 15), 1 | G.rs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const azar = (G, n) => Math.floor(rnd(G) * n);

  const VERSOS = [
    ['Por el río Paraná', 'venía navegando un piojo,', 'con un hachazo en el ojo', '¡y una flor en el ojal!'],
    ['Aquí me pongo a cantar', 'al compás de la vigüela,', 'que el que liga tres iguales', '¡canta flor y se consuela!'],
    ['Ni clavel ni margarita,', 'ni jazmín de buen olor:', 'la que crece en esta mesa', 'es de baraja, ¡y es flor!'],
    ['De la pampa traigo el viento,', 'del monte traigo el olor,', 'y en la mano, compañero,', '¡traigo pintada una flor!'],
    ['El gaucho cuida el caballo,', 'la guitarra el payador,', 'y yo cuido estas tres cartas', '¡porque juntas hacen flor!'],
    ['Anoche soñé con ella', 'y hoy me trajo su color:', 'tres cartas del mismo palo,', '¡señores, les canto flor!'],
    ['Entre mate y mate amargo', 'se me endulzó el corazón:', 'miré despacio las cartas', '¡y me había salido flor!'],
    ['Dicen que en invierno crudo', 'no florece ni el amor;', 'será que no vieron nunca', '¡lo que traigo acá: una flor!']
  ];

  function envidoDe(m) {
    let best = Math.max(...m.map(tanto));
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++)
      if (palo(m[i]) === palo(m[j])) best = Math.max(best, 20 + tanto(m[i]) + tanto(m[j]));
    return best;
  }
  const esFlor = m => m.every(c => palo(c) === palo(m[0]));
  const florDe = m => 20 + m.reduce((a, c) => a + tanto(c), 0);

  function nuevo(n, jug, semilla) {
    return {
      v: 2, rs: (semilla ?? Math.random() * 4294967296) | 0, n, nom: jug.map(j => j.nom), tipo: jug.map(j => j.tipo), who: jug.map(j => j.who || ''),
      fase: 'voto', votos: {}, flor: null, empate: false, moneda: null, pts: [0, 0], mano: 0, dealer: 0,
      modo: 'redondo', duelo: 0, deal: {}, r: null, ev: [], evId: 0, seq: 0, voto0: 0, gana: null
    };
  }
  function ev(G, s, txt, k, extra) {
    G.ev.push(Object.assign({ id: ++G.evId, s, txt, k: k || 'voz' }, extra));
    if (G.ev.length > 30) G.ev.shift();
  }
  function repartir(G) {
    const m = [];
    for (const p in PALOS) for (const x of NUMS) m.push(x + p);
    for (let i = m.length - 1; i > 0; i--) { const j = azar(G, i + 1);[m[i], m[j]] = [m[j], m[i]]; }
    G.deal = {};
    for (let s = 0; s < G.n; s++) G.deal[s] = m.splice(0, 3);
    G.modo = G.n === 6 && G.mano % 2 === 1 && Math.max(...G.pts) < TOPE_PUNTA ? 'punta' : 'redondo';
    G.duelo = 0;
    ronda(G);
  }
  function ronda(G) {
    const m = (G.dealer + 1 + (G.modo === 'punta' ? G.duelo : 0)) % G.n;
    const seats = G.modo === 'punta' ? [m, (m + 3) % 6] : Array.from({ length: G.n }, (_, i) => (m + i) % G.n);
    G.r = {
      seats, mano: m, turno: m, bazas: [[]], res: [], nivel: 0, dueño: null, tp: null, ep: null, fp: null,
      envDone: false, ev0: G.evId, fl: [], done: null, gano: null, tantos: []
    };
    G.fase = 'juego';
  }
  const jugo = (G, s) => G.r.bazas.some(b => b.some(x => x.s === s));
  function mano(G, s) {
    const usadas = !G.r ? [] : G.r.bazas.flat().filter(x => x.s === s).map(x => x.c);
    return (G.deal[s] || []).filter(c => !usadas.includes(c));
  }
  const conFlor = (G, s) => G.flor && !G.r.envDone && G.r.nivel === 0 && !jugo(G, s) && esFlor(G.deal[s]);
  const puedeEnvido = (G, s) => !G.r.envDone && G.r.nivel === 0 && !jugo(G, s) && !conFlor(G, s);

  function legalCrudo(G, s) {
    const hum = G.tipo[s] === 'human';
    if (G.fase === 'voto') return hum && !(s in G.votos) ? ['con', 'sin'] : [];
    if (G.fase === 'moneda') return hum ? ['moneda'] : [];
    if (G.fase === 'salio' || G.fase === 'finMano') return hum ? ['seguir'] : [];
    if (G.fase === 'fin') return hum ? ['revancha'] : [];
    const r = G.r;
    if (!r.seats.includes(s)) return [];
    if (r.fp) {
      if (eq(r.fp.by) === eq(s) || !r.fl.includes(s)) return [];
      return { flor: ['contra', 'resto', 'achico'], contra: ['quiero', 'no', 'resto'], resto: ['quiero', 'no'] }[r.fp.st];
    }
    if (r.ep) {
      // La flor anula el envido: quien la tiene está obligado a cantarla antes de que se responda.
      const fl = r.seats.filter(x => conFlor(G, x));
      if (fl.length) { const p = fl.find(x => eq(x) !== eq(r.ep.by)); return s === (p === undefined ? fl[0] : p) ? ['flor'] : []; }
      if (eq(r.ep.by) === eq(s)) return [];
      return ['quiero', 'no', ...subirEnvido(r.ep.ch)];
    }
    if (r.tp) {
      if (eq(r.tp.by) === eq(s)) return [];
      const a = ['quiero', 'no'];
      if (r.tp.lvl < 3) a.push('truco');
      if (r.tp.lvl === 1) { if (conFlor(G, s)) a.push('flor'); else if (puedeEnvido(G, s)) a.push(...subirEnvido([])); }
      return a;
    }
    if (s !== r.turno) return [];
    const a = mano(G, s).map(c => 'c:' + c);
    if (conFlor(G, s)) a.push('flor'); else if (puedeEnvido(G, s)) a.push(...subirEnvido([]));
    if (r.nivel < 3 && (r.dueño === null || r.dueño === eq(s))) a.push('truco');
    a.push('mazo');
    return a;
  }
  const legal = legalCrudo;
  function subirEnvido(ch) {
    const a = [];
    if (ch.includes('falta')) return a;
    if (!ch.includes('real')) { if (ch.length < 2) a.push('envido'); a.push('real'); }
    a.push('falta');
    return a;
  }
  const falta = G => G.modo === 'punta' ? 6 : META - Math.max(...G.pts);
  const suma = ch => ch.reduce((a, x) => a + (x === 'envido' ? 2 : x === 'real' ? 3 : 0), 0);
  const envQ = (G, ch) => ch.includes('falta') ? (G.modo === 'punta' ? Math.max(6, suma(ch)) : falta(G)) : suma(ch);
  const envNo = ch => Math.max(1, suma(ch.slice(0, -1)));

  function sumar(G, t, p, por) {
    p = Math.min(p, META - G.pts[t]);
    G.pts[t] += p;
    G.r.tantos.push({ t, p, por });
    if (G.pts[t] >= META) { G.gana = t; G.fase = 'fin'; }
  }
  function cerrar(G, t, p, por) {
    G.r.done = { t, p, por };
    sumar(G, t, p, por);
    if (G.fase !== 'fin') G.fase = 'finMano';
  }
  function mejor(G, seats, f) { // empate: gana el más cercano al mano (seats ya viene en ese orden)
    let b = null;
    for (const s of seats) if (b === null || f(G.deal[s]) > f(G.deal[b])) b = s;
    return b;
  }
  function contarEnvido(G, ch) {
    const r = G.r; let b = null;
    for (const s of r.seats) {
      const v = envidoDe(G.deal[s]);
      if (b === null || (v > envidoDe(G.deal[b]))) {
        if (b === null || eq(b) !== eq(s)) ev(G, s, b === null ? '' + v : v + ' son mejores'); else ev(G, s, 'Tengo ' + v);
        b = s;
      } else if (eq(b) !== eq(s)) ev(G, s, 'Son buenas');
    }
    r.gano = { s: b, v: envidoDe(G.deal[b]), k: 'envido' };
    sumar(G, eq(b), envQ(G, ch), ch.includes('falta') ? 'falta envido' : 'envido');
  }
  function cerrarBaza(G) {
    const r = G.r, b = r.bazas[r.bazas.length - 1];
    const mx = Math.max(...b.map(x => fuerza(x.c))), top = b.filter(x => fuerza(x.c) === mx);
    const parda = top.some(x => eq(x.s) !== eq(top[0].s));
    r.res.push(parda ? -1 : eq(top[0].s));
    const w = ganador(r.res, eq(r.mano));
    if (w !== null) return cerrar(G, w, 1 + r.nivel, ['mano', 'truco', 'retruco', 'vale cuatro'][r.nivel]);
    r.turno = parda ? r.mano : top[0].s;
    r.bazas.push([]);
  }
  function ganador(res, em) {
    const [a, b, c] = res;
    if (res.length < 2) return null;
    if (a === -1) { if (b !== -1) return b; if (res.length < 3) return null; return c !== -1 ? c : em; }
    if (b === -1 || b === a) return a;
    if (res.length < 3) return null;
    return c === -1 ? a : c;
  }

  const DICE = {
    envido: '¡Envido!', real: '¡Real envido!', falta: '¡Falta envido!', quiero: '¡Quiero!', no: 'No quiero',
    mazo: 'Me voy al mazo', achico: 'Con flor me achico', contra: '¡Contraflor!', resto: '¡Contraflor al resto!'
  };
  const TRUCO = ['', '¡Truco!', '¡Quiero retruco!', '¡Quiero vale cuatro!'];

  function act(G, s, a) {
    if (!legal(G, s).includes(a)) return false;
    G.seq++;
    const r = G.r, t = eq(s);
    if (G.fase === 'voto') { G.votos[s] = a; cerrarVoto(G); return true; }
    if (a === 'moneda') {
      G.moneda = azar(G, 2); // 0 cara, 1 ceca
      G.dealer = (G.moneda - 1 + G.n) % G.n;
      G.fase = 'salio';
      return true;
    }
    if (a === 'seguir') { seguir(G); return true; }
    if (a === 'revancha') {
      Object.assign(G, nuevo(G.n, G.nom.map((nom, i) => ({ nom, tipo: G.tipo[i], who: G.who[i] }))), { seq: G.seq, voto0: G.seq, evId: G.evId, rs: G.rs });
      return true;
    }
    if (a.startsWith('c:')) {
      const c = a.slice(2), b = r.bazas[r.bazas.length - 1];
      b.push({ s, c });
      if (b.length === r.seats.length) cerrarBaza(G);
      else r.turno = r.seats[(r.seats.indexOf(s) + 1) % r.seats.length];
      return true;
    }
    if (a === 'truco') {
      const lvl = r.tp ? r.tp.lvl + 1 : r.nivel + 1;
      if (r.tp) r.nivel = r.tp.lvl;
      r.tp = { by: s, lvl };
      ev(G, s, TRUCO[lvl], 'canto');
      return true;
    }
    if (a === 'flor') {
      r.ep = null;
      r.fl = r.seats.filter(x => conFlor(G, x));
      r.envDone = true;
      ev(G, s, '¡Flor!', 'flor', { verso: azar(G, VERSOS.length) });
      if (r.fl.every(x => eq(x) === t)) {
        r.fl.filter(x => x !== s).forEach(x => ev(G, x, '¡Yo también tengo flor!'));
        r.gano = { s: mejor(G, r.fl, florDe), k: 'flor' }; r.gano.v = florDe(G.deal[r.gano.s]);
        sumar(G, t, 3 * r.fl.length, 'flor');
      } else r.fp = { by: s, st: 'flor', prev: 4 };
      return true;
    }
    ev(G, s, DICE[a], ['envido', 'real', 'falta', 'contra', 'resto'].includes(a) ? 'canto' : 'voz');
    if (a === 'mazo') { cerrar(G, 1 - t, 1 + r.nivel, 'se fueron al mazo'); return true; }
    if (a === 'envido' || a === 'real' || a === 'falta') {
      r.ep = { by: s, ch: (r.ep ? r.ep.ch : []).concat(a) };
      return true;
    }
    if (a === 'contra') { r.fp = { by: s, st: 'contra', prev: 4 }; return true; }
    if (a === 'resto') { r.fp = { by: s, st: 'resto', prev: r.fp.st === 'contra' ? 6 : 4 }; return true; }
    if (r.fp) {
      const o = 1 - t, suyas = r.fl.filter(x => eq(x) === o).length, tot = r.fl.length, st = r.fp.st;
      const prev = r.fp.prev; r.fp = null;
      if (a === 'quiero') {
        const b = mejor(G, r.seats.filter(x => r.fl.includes(x)), florDe);
        r.gano = { s: b, v: florDe(G.deal[b]), k: 'flor' };
        ev(G, b, 'Flor de ' + r.gano.v);
        sumar(G, eq(b), st === 'resto' ? (G.modo === 'punta' ? 6 : falta(G) + 3 * tot) : 6 + 3 * (tot - 2), st === 'resto' ? 'contraflor al resto' : 'contraflor');
      } else sumar(G, o, prev + 3 * (suyas - 1), a === 'achico' ? 'flor' : 'contraflor no querida');
      return true;
    }
    if (r.ep) {
      const { ch, by } = r.ep; r.ep = null; r.envDone = true;
      if (a === 'quiero') contarEnvido(G, ch); else sumar(G, eq(by), envNo(ch), 'envido no querido');
      return true;
    }
    const { by, lvl } = r.tp; r.tp = null;
    if (a === 'quiero') { r.nivel = lvl; r.dueño = t; } else cerrar(G, eq(by), lvl, ['', 'truco', 'retruco', 'vale cuatro'][lvl] + ' no querido');
    return true;
  }
  // Todo lo que cambia una partida en línea pasa por acá, para que cada dispositivo la reproduzca igual.
  function aplicar(G, s, a) {
    if (a === 'bot' || a === 'humano') {
      const t = a === 'bot' ? 'bot' : 'human';
      if (!(s in G.tipo) || G.tipo[s] === t) return false;
      G.tipo[s] = t; G.seq++;
      if (G.fase === 'voto') cerrarVoto(G);
      return true;
    }
    if (s === -1 && a === 'seguir') { if (G.fase !== 'finMano') return false; seguir(G); G.seq++; return true; }
    return act(G, s, a);
  }
  function cerrarVoto(G) {
    if (G.tipo.some((t, i) => t === 'human' && !(i in G.votos))) return;
    G.tipo.forEach((t, i) => { if (!(i in G.votos)) G.votos[i] = rnd(G) < .55 ? 'con' : 'sin'; });
    const c = Object.values(G.votos).filter(x => x === 'con').length;
    G.empate = c * 2 === G.n;
    G.flor = G.empate ? azar(G, 2) === 0 : c * 2 > G.n;
    G.fase = 'moneda';
  }
  function seguir(G) {
    if (G.fase === 'salio') { G.mano = 0; return repartir(G); }
    if (G.modo === 'punta' && G.duelo < 2) { G.duelo++; return ronda(G); }
    G.dealer = (G.dealer + 1) % G.n; G.mano++;
    repartir(G);
  }

  /* ---------- Máquina: sólo mira sus cartas y lo que está sobre la mesa ---------- */
  function enMesa(G) { // carta que va ganando la baza
    const b = G.r.bazas[G.r.bazas.length - 1];
    return b.reduce((m, x) => !m || fuerza(x.c) > fuerza(m.c) ? x : m, null);
  }
  function poder(G, s) {
    const r = G.r, m = mano(G, s).map(fuerza).sort((a, b) => b - a), t = eq(s);
    const b = r.bazas[r.bazas.length - 1], mia = b.find(x => x.s === s), top = enMesa(G);
    if (mia) { m.push(fuerza(mia.c)); m.sort((a, b) => b - a); }
    if (!m.length) return .4;
    const g = r.res.filter(x => x === t).length, p = r.res.filter(x => x === 1 - t).length, pd = r.res.includes(-1);
    let v = (g || pd || r.res.length === 2 || m.length < 2) ? m[0] / 14 : (.5 * m[0] + .5 * m[1]) / 14;
    if (g && !p) v += .2;
    if (p && !g) v -= .15;
    if (top && eq(top.s) !== t && (p || pd) && (mia || fuerza(top.c) > m[0])) v = r.seats.length === 2 ? 0 : v * .5;
    if (top && eq(top.s) === t && (g || pd) && fuerza(top.c) >= 11) v = Math.max(v, .92);
    return v;
  }
  function elegir(G, s) {
    const r = G.r, t = eq(s), m = mano(G, s).sort((a, b) => fuerza(a) - fuerza(b)), top = enMesa(G), b = r.bazas[r.bazas.length - 1];
    if (!top) {
      if (r.res.includes(-1) || m.length === 1) return m[m.length - 1];
      if (r.res.length === 1) return m[0];
      return fuerza(m[1]) >= 8 ? m[1] : m[2];
    }
    const ult = b.length === r.seats.length - 1;
    if (eq(top.s) === t && (ult || fuerza(top.c) >= 10)) return m[0];
    const sirveParda = r.res[0] === t;
    const gana = m.find(c => sirveParda ? fuerza(c) >= fuerza(top.c) : fuerza(c) > fuerza(top.c));
    if (eq(top.s) === t) return gana && fuerza(gana) < 12 ? gana : m[0];
    return gana || m.find(c => fuerza(c) === fuerza(top.c) && fuerza(m[m.length - 1]) >= 10) || m[0];
  }
  function bot(G, s) {
    const L = legal(G, s), R = Math.random(), r = G.r;
    if (!L.length) return null;
    if (L.includes('flor')) return 'flor';
    if (r.fp) {
      const f = florDe(G.deal[s]) + R * 2;
      if (r.fp.st === 'flor') return f > 36 ? 'resto' : f > 29 ? 'contra' : 'achico';
      if (r.fp.st === 'contra') return f > 36 ? 'resto' : f > 30 ? 'quiero' : 'no';
      return f > 34 ? 'quiero' : 'no';
    }
    const e = envidoDe(G.deal[s]) + (r.mano === s ? .8 : 0), jug = r.seats.length > 2 ? 1 : 0;
    if (r.ep) {
      const u = r.ep.ch.includes('falta') ? 30 : r.ep.ch.includes('real') ? 28 : r.ep.ch.length > 1 ? 27.5 : 25;
      const ap = 30 - G.pts[1 - eq(s)] <= envNo(r.ep.ch) ? 9 : 0; // si no quiere, pierde igual
      if (e >= 32 && R < .5 && L.includes('falta')) return 'falta';
      if (e >= 30 && R < .6 && L.includes('real')) return 'real';
      if (e >= 28 && R < .4 && L.includes('envido')) return 'envido';
      return e + ap + (R * 2.5 - 1) >= u + jug ? 'quiero' : 'no';
    }
    if (L.includes('envido')) {
      if (e >= 31 && R < .3) return 'real';
      if (e >= 27 + jug && R < .8 || e >= 25 && R < .3 || R < .04) return 'envido';
    }
    const p = poder(G, s), q = p + (Math.random() - .5) * .18;
    if (r.tp) {
      const u = [0, .5, .66, .8][r.tp.lvl];
      if (L.includes('truco') && q > [0, .84, .94][r.tp.lvl] && R < .6) return 'truco';
      if (p > 0 && 30 - G.pts[1 - eq(s)] <= r.tp.lvl) return 'quiero';
      return q > u ? 'quiero' : 'no';
    }
    if (L.includes('truco') && (q > [.74, .86, .95][r.nivel] && R < .55 || r.nivel === 0 && r.res.length && R < .07)) return 'truco';
    return 'c:' + elegir(G, s);
  }
  const actores = G => G.nom.map((_, s) => s).filter(s => legal(G, s).length);
  function seña(G, s) {
    const c = [...(G.deal[s] || [])].sort((a, b) => fuerza(b) - fuerza(a))[0];
    return c && fuerza(c) >= 9 ? (fuerza(c) >= 11 ? nombre(c).toLowerCase() : 'un ' + num(c)) : 'nada';
  }

  const T = { META, TOPE_PUNTA, PALOS, VERSOS, num, palo, fuerza, nombre, eq, nuevo, legal, act, aplicar, bot, actores, mano, seguir, seña, envidoDe, florDe, esFlor, ganador, envQ, envNo, falta, jugo };
  if (typeof module !== 'undefined') module.exports = T; else root.Truco = T;
})(this);
