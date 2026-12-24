# Truco argentino

Juego de truco a 30 puntos para el navegador: 1 vs 1, 2 vs 2 y 3 vs 3, contra la máquina, pasando el dispositivo o en línea.

**Jugar:** https://claddagh0.github.io/truco-argentino/

- Antes de empezar se vota si se juega con flor y se tira una moneda para ver quién es mano.
- El dispositivo dice los cantos en voz alta: truco, retruco, vale cuatro, envido, real envido, falta envido, quiero, no quiero. La flor va con copla.
- En 3 vs 3 se alternan redondo y punta y hacha hasta que un equipo llega a 20; después, sólo redondo.
- El reglamento completo está dentro del juego.

No necesita instalación ni compilación: abrí `index.html`.

## En línea

Uno toca *Abrir una mesa* y manda la invitación (un link con un código de 5 caracteres). Los demás se sientan desde su dispositivo y las sillas libres las ocupa la máquina. Las jugadas viajan por la misma Firebase Realtime Database que [Batalla de Misiles](https://github.com/Claddagh0/batalla-de-misiles), con las mismas reglas.

Quien abre la mesa maneja la partida y tiene que dejar la página abierta. Si alguien recarga, vuelve con *Volver a la mesa*. No hay servidor que oculte las cartas: alguien con conocimientos técnicos podría verlas.

| Archivo | Qué tiene |
| --- | --- |
| `engine.js` | Reglas, puntajes y máquina |
| `cards.js` | Dibujo de la baraja |
| `net.js` | Mesas en línea |
| `app.js`, `style.css` | Interfaz y voz |
