/* Para More — navegación, sonido, rompecabezas y lluvia final */
(() => {
  'use strict';

  /* ==========================================================
     CONFIGURACIÓN
     El mensaje que aparece al terminar el rompecabezas está en
     index.html (dentro de .sorpresa__mensaje).
     ========================================================== */
  const N = 3;                 // tablero de 3 x 3 (8 piezas + hueco)
  const TOTAL = N * N;
  const MEZCLAS = 300;         // movimientos aleatorios para mezclar

  const movimientoReducido = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Sonido ----------
     Todo se genera con Web Audio, sin archivos.
     Arranca apagado y solo suena con el botón. */
  const Sonido = (() => {
    let ctx = null;
    let activo = false;

    function contexto() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }

    function nota(frecuencia, inicio, duracion, volumen) {
      const t = ctx.currentTime + inicio;
      const osc = ctx.createOscillator();
      const ganancia = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frecuencia, t);
      ganancia.gain.setValueAtTime(0.0001, t);
      ganancia.gain.exponentialRampToValueAtTime(volumen, t + 0.03);
      ganancia.gain.exponentialRampToValueAtTime(0.0001, t + duracion);
      osc.connect(ganancia).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + duracion + 0.05);
    }

    return {
      alternar() {
        activo = !activo;
        if (activo && contexto()) nota(660, 0, 0.5, 0.05);
        return activo;
      },
      carpeta() {
        if (activo && contexto()) nota(587.33, 0, 0.6, 0.03);
      },
      pieza() {
        if (activo && contexto()) nota(392, 0, 0.09, 0.035);
      },
      final() {
        if (!activo || !contexto()) return;
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => nota(f, i * 0.16, 1.6, 0.05));
      }
    };
  })();

  /* ---------- Navegación entre pantallas ---------- */
  const pantallas = document.querySelectorAll('.pantalla');
  const btnVolver = document.getElementById('btnVolver');

  function irA(id) {
    const destino = document.getElementById(id);
    if (!destino) return;

    pantallas.forEach((p) => p.classList.toggle('is-active', p === destino));
    destino.scrollTop = 0;
    btnVolver.classList.toggle('is-visible', id !== 'portada' && id !== 'menu');

    const titulo = destino.querySelector('h1, h2');
    if (titulo) {
      titulo.setAttribute('tabindex', '-1');
      titulo.focus({ preventScroll: true });
    }
  }

  document.getElementById('btnRamo').addEventListener('click', () => irA('menu'));
  btnVolver.addEventListener('click', () => irA('menu'));

  document.querySelectorAll('.flor-carpeta').forEach((flor) => {
    flor.addEventListener('click', () => {
      Sonido.carpeta();
      flor.classList.add('is-pulsada');
      const retraso = movimientoReducido.matches ? 0 : 380;
      setTimeout(() => {
        flor.classList.remove('is-pulsada');
        irA(flor.dataset.destino);
      }, retraso);
    });
  });

  /* ---------- Botón de sonido ---------- */
  const btnSonido = document.getElementById('btnSonido');
  const textoSonido = document.getElementById('textoSonido');

  btnSonido.addEventListener('click', () => {
    const encendido = Sonido.alternar();
    btnSonido.setAttribute('aria-pressed', String(encendido));
    textoSonido.textContent = encendido ? 'Sonido activado' : 'Sonido apagado';
  });

  /* ==========================================================
     ROMPECABEZAS
     estado[pos] = valor de la pieza en esa posición (0 = hueco).
     La pieza con valor v pertenece en la posición v - 1.
     ========================================================== */
  const tableroEl = document.getElementById('tablero');
  const contadorEl = document.getElementById('movimientos');
  const finalEl = document.getElementById('final');

  const fichas = {};   // valor -> botón
  let hueco = null;    // elemento que se revela al resolver
  let estado = [];
  let movimientos = 0;
  let resuelto = false;

  function coordenadas(pos) {
    return { fila: Math.floor(pos / N), col: pos % N };
  }

  function sonAdyacentes(a, b) {
    const A = coordenadas(a);
    const B = coordenadas(b);
    return Math.abs(A.fila - B.fila) + Math.abs(A.col - B.col) === 1;
  }

  function ubicar(elemento, pos) {
    const { fila, col } = coordenadas(pos);
    // translate en % se mide sobre el tamaño de la pieza
    elemento.style.transform = `translate(${col * 100}%, ${fila * 100}%)`;
    elemento.dataset.pos = pos;
  }

  function crearTablero() {
    for (let v = 1; v < TOTAL; v++) {
      const correcta = coordenadas(v - 1);
      const ficha = document.createElement('button');
      ficha.type = 'button';
      ficha.className = 'ficha';
      ficha.dataset.valor = v;
      ficha.setAttribute('aria-label', `Pieza ${v}`);
      // Cada pieza muestra su región correcta de la imagen
      ficha.style.backgroundPosition =
        `${(correcta.col * 100) / (N - 1)}% ${(correcta.fila * 100) / (N - 1)}%`;
      ficha.addEventListener('click', () => mover(v));
      tableroEl.appendChild(ficha);
      fichas[v] = ficha;
    }

    // El hueco ocupa la última posición (abajo a la derecha) y se muestra al resolver
    hueco = document.createElement('div');
    hueco.className = 'hueco';
    hueco.style.backgroundPosition = '100% 100%';
    hueco.style.transform = `translate(${(N - 1) * 100}%, ${(N - 1) * 100}%)`;
    tableroEl.appendChild(hueco);
  }

  // Mezcla partiendo de la posición resuelta con movimientos válidos:
  // así el rompecabezas siempre tiene solución.
  function mezclar() {
    estado = [];
    for (let i = 1; i < TOTAL; i++) estado.push(i);
    estado.push(0);

    let pos = TOTAL - 1;
    let anterior = -1;
    for (let k = 0; k < MEZCLAS; k++) {
      const { fila, col } = coordenadas(pos);
      const vecinos = [];
      if (fila > 0) vecinos.push(pos - N);
      if (fila < N - 1) vecinos.push(pos + N);
      if (col > 0) vecinos.push(pos - 1);
      if (col < N - 1) vecinos.push(pos + 1);

      const opciones = vecinos.filter((p) => p !== anterior);
      const elegida = opciones[Math.floor(Math.random() * opciones.length)];
      [estado[pos], estado[elegida]] = [estado[elegida], estado[pos]];
      anterior = pos;
      pos = elegida;
    }

    if (estaResuelto()) return mezclar(); // caso muy improbable

    estado.forEach((valor, pos) => {
      if (valor !== 0) ubicar(fichas[valor], pos);
    });
    actualizarMovibles();
  }

  function estaResuelto() {
    return estado.every((valor, pos) => valor === (pos + 1) % TOTAL);
  }

  // Resalta las piezas que pueden moverse (las que están al lado del hueco)
  function actualizarMovibles() {
    const vacio = estado.indexOf(0);
    Object.values(fichas).forEach((ficha) => {
      const pos = estado.indexOf(Number(ficha.dataset.valor));
      ficha.classList.toggle('is-movible', !resuelto && sonAdyacentes(pos, vacio));
    });
  }

  function sacudir(ficha) {
    ficha.classList.remove('is-error');
    void ficha.offsetWidth; // reinicia la animación
    ficha.classList.add('is-error');
  }

  function mover(valor) {
    if (resuelto) return;

    const pos = estado.indexOf(valor);
    const vacio = estado.indexOf(0);

    if (!sonAdyacentes(pos, vacio)) {
      sacudir(fichas[valor]);
      return;
    }

    [estado[pos], estado[vacio]] = [estado[vacio], estado[pos]];
    ubicar(fichas[valor], vacio);

    movimientos += 1;
    contadorEl.textContent = String(movimientos);
    Sonido.pieza();

    if (estaResuelto()) {
      resolver();
    } else {
      actualizarMovibles();
    }
  }

  function resolver() {
    resuelto = true;
    actualizarMovibles();
    hueco.classList.add('is-visible');

    setTimeout(() => {
      finalEl.classList.add('is-visible');
      finalEl.scrollIntoView({
        behavior: movimientoReducido.matches ? 'auto' : 'smooth',
        block: 'center'
      });
      Sonido.final();
      lanzarLluvia();
    }, movimientoReducido.matches ? 400 : 1200);
  }

  crearTablero();
  mezclar();

  /* ---------- Lluvia final: pétalos de tulipán ---------- */
  const PETALO = '<svg viewBox="0 0 24 24"><path d="M12 2C7 7.5 5 12.5 7 17c1.6 3.2 5 5 5 5s3.4-1.8 5-5c2-4.5 0-9.5-5-15z"/></svg>';
  const COLORES = ['#E8A7B2', '#F2C6CC', '#7F9466', '#B5D3B3', '#D26A7A'];

  function lanzarLluvia() {
    if (movimientoReducido.matches) return;

    const capa = document.getElementById('lluvia');
    for (let i = 0; i < 44; i++) {
      const pieza = document.createElement('span');
      pieza.className = 'pieza';
      pieza.innerHTML = PETALO;
      pieza.style.setProperty('--x', `${(Math.random() * 100).toFixed(1)}vw`);
      pieza.style.setProperty('--tam', `${(16 + Math.random() * 14).toFixed(0)}px`);
      pieza.style.setProperty('--dur', `${(3.8 + Math.random() * 3.2).toFixed(2)}s`);
      pieza.style.setProperty('--retraso', `${(Math.random() * 1.6).toFixed(2)}s`);
      pieza.style.setProperty('--deriva', `${(Math.random() * 120 - 60).toFixed(0)}px`);
      pieza.style.setProperty('--giro', `${(Math.random() * 540 - 270).toFixed(0)}deg`);
      pieza.style.setProperty('--color', COLORES[Math.floor(Math.random() * COLORES.length)]);
      pieza.addEventListener('animationend', () => pieza.remove());
      capa.appendChild(pieza);
    }
  }
})();
