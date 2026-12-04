/* Mi Mesa Bíblica — Edición completa. Vanilla JS, sin backend: todo se guarda en localStorage. */
'use strict';
(function () {
  const CFG = window.MMB_CFG || { voz: false };
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const hoy = () => iso(new Date());
  const fecha = (s, opt) => parse(s).toLocaleDateString('es', opt || { weekday: 'long', day: 'numeric', month: 'long' });
  const num = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
  const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* ---------------- almacenamiento ---------------- */
  const S = {
    get(k, d) { try { const v = localStorage.getItem('mmb.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('mmb.' + k, JSON.stringify(v)); } catch (e) { toast('No se pudo guardar'); } },
  };
  let D = null;                 // datos (data.json)
  let R = {};                   // recetas por número
  let diaVista = null;          // día que se está mirando en "Hoy"
  let fechaSeg = null;          // noche que se está registrando
  let semanaVista = null;
  let filtroRec = { q: '', cap: 'todas' };
  let deferredPrompt = null;

  function toast(t) {
    const el = $('#toast'); el.textContent = t; el.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 1800);
  }

  /* ---------------- plan ---------------- */
  const inicio = () => S.get('inicio', null);
  const diaDe = (f) => diff(inicio(), f) + 1;           // día del plan para una fecha
  const fechaDe = (d) => addDays(inicio(), d - 1);
  const comidas = () => S.get('comidas', {});
  const cumplido = (d) => { const c = comidas()['d' + d] || {}; return !!(c.des && c.alm && c.cen); };
  const registros = () => S.get('seguimiento', {});

  /* ---------------- voz (solo edición completa) ---------------- */
  let vozBtn = () => '';
  let vozAjustes = () => '';
  const SAY = {}; let sayN = 0;
  const ICO_VOZ = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z M16 8.5a5 5 0 0 1 0 7 M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  
  const Voz = {
    ok: 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window,
    voz: null, btn: null,
    elegir() {
      if (!this.ok) return null;
      const vs = speechSynthesis.getVoices();
      const pref = ['es-MX', 'es-US', 'es-419', 'es-CO', 'es-ES'];
      const mujer = /sabina|paulina|m[oó]nica|helena|laura|dalia|elvira|paloma|marisol|camila|francisca|female|mujer/i;
      for (const p of pref) {
        const del = vs.filter((x) => x.lang && x.lang.replace('_', '-').toLowerCase() === p.toLowerCase());
        const v = del.find((x) => mujer.test(x.name)) || del[0];
        if (v) return (this.voz = v);
      }
      return (this.voz = vs.find((x) => x.lang && x.lang.toLowerCase().startsWith('es')) || null);
    },
    partes(t) {
      const out = []; let cur = '';
      String(t).split(/(?<=[.!?;:»])\s+/).forEach((f) => {
        if ((cur + ' ' + f).length > 180 && cur) { out.push(cur); cur = f; } else cur = cur ? cur + ' ' + f : f;
      });
      if (cur) out.push(cur);
      return out;
    },
    hablar(t, btn) {
      if (!this.ok) { toast('Tu teléfono no permite leer en voz alta'); return; }
      const mismo = this.btn === btn && speechSynthesis.speaking;
      this.parar();
      if (mismo) return;
      this.elegir();
      this.btn = btn; if (btn) { btn.classList.add('on'); btn.querySelector('span').textContent = 'Detener'; }
      const ps = this.partes(t);
      ps.forEach((p, i) => {
        const u = new SpeechSynthesisUtterance(p);
        if (this.voz) u.voice = this.voz;
        u.lang = this.voz ? this.voz.lang : 'es-MX';
        u.rate = S.get('vel', 0.9);
        u.onerror = (e) => { if (e.error !== 'interrupted' && e.error !== 'canceled') toast('No se pudo leer en voz alta en este navegador'); this.fin(); };
        if (i === ps.length - 1) u.onend = () => this.fin();
        speechSynthesis.speak(u);
      });
    },
    fin() { if (this.btn) { this.btn.classList.remove('on'); const s = this.btn.querySelector('span'); if (s) s.textContent = this.btn.dataset.lbl; } this.btn = null; },
    parar() { if (this.ok) speechSynthesis.cancel(); this.fin(); },
  };
  if (Voz.ok) { Voz.elegir(); speechSynthesis.onvoiceschanged = () => Voz.elegir(); }
  vozBtn = (texto, lbl) => {
    if (!Voz.ok) return '';
    const id = 's' + (++sayN); SAY[id] = texto; lbl = lbl || 'Leer en voz alta';
    return `<button class="leer" data-act="leer" data-say="${id}" data-lbl="${esc(lbl)}">${ICO_VOZ}<span>${esc(lbl)}</span></button>`;
  };
  vozAjustes = () => {
    if (!Voz.ok) return '<div class="card"><h3>Leer en voz alta</h3><p>Este navegador no permite leer en voz alta. Prueba con Safari o Chrome actualizados.</p></div>';
    const v = Voz.elegir();
    return `<div class="card"><h3>Leer en voz alta</h3>
      <p class="sub" style="margin:0">Voz: ${v ? esc(v.name + ' (' + v.lang + ')') : 'la voz en español de tu teléfono'}</p>
      <label class="campo" for="vel">Velocidad: <span id="vel-v">${num(S.get('vel', 0.9))}</span>×</label>
      <input type="range" id="vel" min="0.6" max="1.3" step="0.05" value="${S.get('vel', 0.9)}">
      <div class="fila" style="justify-content:space-between;font-family:var(--sans);font-size:14px;color:#6d5a45"><span>Más lenta</span><span>Más rápida</span></div>
      ${vozBtn('Este es el día que hizo Jehová; nos gozaremos y alegraremos en él. Salmos ciento dieciocho, veinticuatro.', 'Probar la voz')}</div>`;
  };
  
  const parar = () => {  Voz.parar();  };
  const leerRef = (ref) => ref.replace(/(\d+):(\d+)-(\d+)/, '$1, versículos $2 al $3').replace(/(\d+):(\d+)/, '$1, versículo $2');

  /* ---------------- detección de navegador ---------------- */
  const UA = navigator.userAgent || '';
  const esIOS = /iPhone|iPad|iPod/i.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const esAndroid = /Android/i.test(UA);
  const instalada = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  function appInterna() {
    const pruebas = [[/FBAN|FBAV|FB_IAB|FBIOS|FB4A|MessengerForiOS/i, 'Facebook'], [/Instagram/i, 'Instagram'], [/WhatsApp/i, 'WhatsApp'],
      [/GSA\/|Gmail|com\.google\.android\.gm/i, 'Gmail / Google'], [/Line\/|TikTok|musical_ly|BytedanceWebview|Snapchat|Twitter|Pinterest/i, 'otra app']];
    for (const [re, n] of pruebas) if (re.test(UA)) return n;
    if (esAndroid && /; wv\)/.test(UA)) return 'otra app';
    if (esIOS && !/Safari\//.test(UA) && !/CriOS|FxiOS|EdgiOS/.test(UA)) return 'otra app';
    return null;
  }
  const INAPP = appInterna();
  const NAV = esIOS ? 'Safari' : 'Chrome';

  function copiarEnlace() {
    const url = location.href.split('#')[0];
    const ok = () => toast('Enlace copiado ✓');
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(ok, () => copiaVieja(url, ok));
    else copiaVieja(url, ok);
  }
  function copiaVieja(url, ok) {
    const ta = document.createElement('textarea'); ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '-100px';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, 9999);
    let r = false; try { r = document.execCommand('copy'); } catch (e) { /* nada */ }
    document.body.removeChild(ta);
    if (r) ok(); else window.prompt('Copia este enlace:', url);
  }
  function abrirEnChrome() {
    const u = new URL(location.href);
    location.href = 'intent://' + u.host + u.pathname + u.search + '#Intent;scheme=' + u.protocol.replace(':', '') + ';package=com.android.chrome;end';
  }
  function avisoInterno() {
    const el = $('#aviso-inapp');
    if (!INAPP || instalada()) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<div class="in"><h2>Abre este enlace en ${NAV} para instalarla</h2>
      <p>Lo abriste dentro de <b>${esc(INAPP)}</b>. Desde aquí la app <b>no se puede instalar</b>.</p>
      <ol><li>Toca los tres puntitos <b>${esIOS ? '•••' : '⋮'}</b> (arriba o abajo).</li>
      <li>Elige <b>«Abrir en ${esIOS ? 'Safari' : 'Chrome'}»</b> o <b>«Abrir en el navegador»</b>.</li>
      <li>Si no aparece, copia el enlace y pégalo en ${NAV}.</li></ol>
      <div class="fila"><button class="btn oro" data-act="copiar">Copiar enlace</button>
      ${esAndroid ? '<button class="btn sec" data-act="chrome">Abrir en Chrome</button>' : ''}
      <a class="btn sec" href="#/instalar">Ver cómo</a></div></div>`;
  }
  function botonInstalar() { $('#btn-instalar').hidden = instalada(); }

  /* ---------------- vistas ---------------- */
  const V = {};

  function recLink(n, extra) {
    const r = R[n]; if (!r) return '';
    return `<a class="rec" href="#/receta/${n}"><span class="rn">${n}</span><span>${esc(r.t)}<small>${esc(extra || r.tiempo)}</small></span></a>`;
  }
  const linkRecetas = (t) => esc(t).replace(/receta (\d+)/g, (m, n) => `<a href="#/receta/${n}">receta ${n}</a>`)
    .replace(/recetas (\d+) y (\d+)/g, (m, a, b) => `recetas <a href="#/receta/${a}">${a}</a> y <a href="#/receta/${b}">${b}</a>`)
    .replace(/\((\d+)\)/g, (m, n) => `(<a href="#/receta/${n}">${n}</a>)`);
  const avisoMed = '<p class="aviso-med">Mi Mesa Bíblica es una guía de cocina y de fe. No reemplaza a tu médico ni a tus medicamentos; ante cualquier síntoma consulta a un profesional.</p>';

  /* ----- Hoy ----- */
  V.hoy = function () {
    if (!inicio()) {
      return `<h1 class="t">Bienvenida a tu mesa</h1>
      <p class="sub">El Plan Bíblico de 30 Días, en tu celular. Comida, no pastillas.</p>
      <blockquote class="vs">«Los ojos de todos esperan en ti, y tú les das su comida a su tiempo.»<cite>Salmos 145:15</cite></blockquote>
      <div class="card"><h3>¿Qué día empiezas?</h3>
        <p>Elige la fecha de tu Día 1. Puedes cambiarla después en Ajustes.</p>
        <label class="campo" for="f-ini">Fecha de inicio</label>
        <input type="date" id="f-ini" value="${hoy()}">
        <div style="margin-top:14px"><button class="btn full" data-act="empezar">Empezar mi plan</button></div></div>
      <div class="card"><h3>Qué vas a encontrar</h3>
        <p>Cada día: desayuno, almuerzo y cena con su receta, la hierba amarga del día (Éxodo 12:8) y un versículo. Cada noche, marca cómo te sentiste y mira tu avance.</p></div>
      ${avisoMed}`;
    }
    const dHoy = diaDe(hoy());
    if (diaVista == null) diaVista = Math.min(30, Math.max(1, dHoy));
    const d = diaVista, P = D.plan[d - 1], c = comidas()['d' + d] || {};
    const f = fechaDe(d);
    let banner = '';
    if (dHoy < 1) banner = `<div class="banner">Tu plan empieza el <b>${esc(fecha(inicio()))}</b> (faltan ${1 - dHoy} ${1 - dHoy === 1 ? 'día' : 'días'}). Mientras, puedes mirar el menú y hacer las compras.</div>`;
    else if (dHoy > 30) banner = `<div class="banner"><b>¡Completaste los 30 días!</b> Puedes repasar cualquier día o empezar otra vuelta desde Ajustes.</div>`;
    const etiqueta = d === dHoy ? 'Hoy · ' + fecha(f) : fecha(f);
    const tipo = P.tipo === 'daniel' ? '<span class="badge">Día de Daniel: legumbres, verduras y agua</span>' : P.tipo === 'mesa' ? '<span class="badge oro">Día de mesa larga: comparte la mesa</span>' : '';
    const H = D.hierbas[P.h];
    const fila = (k, lbl, ns) => `<div class="card"><div class="comida">
        <button class="chk ${c[k] ? 'on' : ''}" data-act="comida" data-k="${k}" aria-label="Marcar ${lbl} como hecho">${CHECK}</button>
        <div class="info"><div class="lbl">${lbl}</div>${ns.map((n) => recLink(n)).join('')}</div></div></div>`;
    const hechas = ['des', 'alm', 'cen'].filter((k) => c[k]).length;
    return `${banner}
      <div class="dia-cab"><button class="nav" data-act="dia" data-d="-1" ${d <= 1 ? 'disabled' : ''} aria-label="Día anterior">‹</button>
        <div class="dia-num"><b>Día ${d} de 30</b><small>${esc(etiqueta)}</small></div>
        <button class="nav" data-act="dia" data-d="1" ${d >= 30 ? 'disabled' : ''} aria-label="Día siguiente">›</button></div>
      <div class="prog"><i style="width:${(d / 30) * 100}%"></i></div>
      ${tipo}
      <blockquote class="vs" style="margin-top:10px">«${esc(P.v)}»<cite>${esc(P.ref)}</cite></blockquote>
      ${vozBtn(P.v + ' ' + leerRef(P.ref), 'Leer el versículo')}
      <h2 class="t">Tu mesa de hoy</h2>
      ${fila('des', 'Desayuno', P.des)}${fila('alm', 'Almuerzo', P.alm)}${fila('cen', 'Cena', P.cen)}
      <div class="card hierba"><div class="comida">
        <button class="chk ${c.h ? 'on' : ''}" data-act="comida" data-k="h" aria-label="Marcar hierba amarga">${CHECK}</button>
        <div class="info"><div class="lbl">Hierba amarga del día</div>
          <h3 style="margin:4px 0">${esc(H.n)}</h3><p style="margin:0 0 6px">${esc(H.como)}</p>
          <p style="margin:0;font-style:italic;color:var(--marron2)">«Con hierbas amargas lo comerán» (Éxodo 12:8)</p>
          ${recLink(H.rec, 'Receta para hoy')}</div></div></div>
      ${hechas === 3 ? '<div class="hecho">¡Día cumplido! Gracias a Dios por esta mesa.</div>' : `<p class="sub" style="text-align:center">Marca cada comida cuando la hagas (${hechas} de 3).</p>`}
      <div style="margin-top:14px"><a class="btn oro full" href="#/seguimiento">Esta noche: registrar cómo me sentí</a></div>
      ${avisoMed}`;
  };

  /* ----- Seguimiento ----- */
  const METRICAS = [
    { k: 'h', q: 'Hinchazón en la cena', a: 'Nada', b: 'Mucha', menos: true },
    { k: 'n', q: 'Despertar a las 3 a. m. o picazón nocturna', a: 'Nada', b: 'Mucho', menos: true },
    { k: 's', q: 'Cómo dormiste', a: 'Muy mal', b: 'Muy bien', menos: false },
    { k: 'e', q: 'Energía de la tarde', a: 'Muy poca', b: 'Mucha', menos: false },
  ];
  const COL_BIEN = ['#2f6b2a', '#6a8f2b', '#b08a1e', '#c66a1e', '#a8361f'];   // 1 = mejor si "menos"
  const colorDe = (m, v) => (m.menos ? COL_BIEN[v - 1] : COL_BIEN[5 - v]);

  function racha() {
    // noches seguidas registradas, terminando hoy (o ayer si hoy aún no registraste)
    const reg = registros(); let f = hoy(); let n = 0;
    if (!reg[f]) f = addDays(f, -1);
    while (reg[f] && Object.keys(reg[f]).length) { n++; f = addDays(f, -1); }
    return n;
  }

  function grafico(m) {
    const reg = registros();
    const W = 320, H = 150, L = 26, Rr = 8, T = 10, B = 24;
    const x = (d) => L + ((d - 1) / 29) * (W - L - Rr);
    const y = (v) => T + ((5 - v) / 4) * (H - T - B);
    const pts = [];
    for (let d = 1; d <= 30; d++) { const r = reg[fechaDe(d)]; if (r && r[m.k]) pts.push([d, r[m.k]]); }
    const color = m.menos ? '#9a2f22' : '#2f6b2a';
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de ${esc(m.q)}"><defs><linearGradient id="g${m.k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4b06a" stop-opacity=".55"/><stop offset="1" stop-color="#d4b06a" stop-opacity="0"/></linearGradient></defs>`;
    for (let v = 1; v <= 5; v++) s += `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="#ead9b6" stroke-width="1"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#7d6a55" font-family="sans-serif">${v}</text>`;
    [1, 7, 14, 21, 30].forEach((d) => { s += `<text x="${x(d)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#7d6a55" font-family="sans-serif">${d === 1 ? 'Día 1' : d}</text>`; });
    const dh = diaDe(hoy()); if (dh >= 1 && dh <= 30) s += `<line x1="${x(dh)}" x2="${x(dh)}" y1="${T}" y2="${H - B}" stroke="#b0863a" stroke-dasharray="3 3"/>`;
    if (pts.length) {
      const line = pts.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join(' ');
      if (pts.length > 1) s += `<path d="${line} L${x(pts[pts.length - 1][0]).toFixed(1)} ${H - B} L${x(pts[0][0]).toFixed(1)} ${H - B} Z" fill="url(#g${m.k})"/>`;
      s += `<path d="${line}" fill="none" stroke="#7a5230" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
      pts.forEach((p, i) => { s += `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="${i === pts.length - 1 ? 6 : 4}" fill="${colorDe(m, p[1])}" stroke="#fff" stroke-width="2"/>`; });
    } else s += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="13" fill="#7d6a55" font-family="sans-serif">Tus marcas aparecerán aquí</text>`;
    s += '</svg>';
    let tend = '<p class="tend neutro">Registra unas noches más para ver tu tendencia.</p>';
    if (pts.length >= 2) {
      const k = Math.max(1, Math.min(3, Math.floor(pts.length / 2)));
      const a = pts.slice(0, k).reduce((t, p) => t + p[1], 0) / k, b = pts.slice(-k).reduce((t, p) => t + p[1], 0) / k;
      const mejora = m.menos ? b < a - 0.2 : b > a + 0.2;
      if (mejora) tend = `<p class="tend bien">${m.menos ? 'Va bajando' : 'Va subiendo'}: de ${num(a)} a ${num(b)} en promedio. ¡Sigue así!</p>`;
      else tend = `<p class="tend neutro">Promedio de tus primeras noches: ${num(a)} · últimas: ${num(b)}. Los cambios se ven con constancia.</p>`;
    }
    return `<div class="card graf"><h3 style="font-size:18px">${esc(m.q)}</h3>${s}${tend}</div>`;
  }

  V.seguimiento = function () {
    if (!inicio()) return V.hoy();
    if (!fechaSeg) fechaSeg = hoy();
    const reg = registros(), r = reg[fechaSeg] || {};
    const d = diaDe(fechaSeg);
    const nombre = fechaSeg === hoy() ? 'Esta noche' : fecha(fechaSeg);
    const metr = METRICAS.map((m) => `<div class="metric"><div class="q">${esc(m.q)}</div>
      <div class="escala" role="group" aria-label="${esc(m.q)}">${[1, 2, 3, 4, 5].map((v) => `<button data-act="marca" data-k="${m.k}" data-v="${v}" class="${r[m.k] === v ? 'on' : ''}" style="${r[m.k] === v ? 'background:' + colorDe(m, v) : ''}">${v}</button>`).join('')}</div>
      <div class="h"><span>1 = ${esc(m.a)}</span><span>5 = ${esc(m.b)}</span></div></div>`).join('');
    const dh = diaDe(hoy());
    let cal = '';
    let cumplidos = 0;
    for (let i = 1; i <= 30; i++) {
      const ok = cumplido(i); if (ok) cumplidos++;
      const cls = [ok ? 'ok' : '', reg[fechaDe(i)] ? 'reg' : '', i === dh ? 'hoy' : '', i > dh ? 'fut' : ''].join(' ');
      cal += `<div class="${cls}">${ok ? '✓' : i}</div>`;
    }
    const noches = Object.keys(reg).filter((k) => Object.keys(reg[k]).length).length;
    return `<h1 class="t">Mi seguimiento</h1><p class="sub">Cada noche, 30 segundos: marca de 1 a 5 cómo te sentiste hoy.</p>
      <div class="stats"><div class="stat fuego"><b>${racha()}</b><span>noches seguidas</span></div>
        <div class="stat"><b>${cumplidos}<small style="font-size:17px">/30</small></b><span>días cumplidos</span></div>
        <div class="stat"><b>${noches}</b><span>noches registradas</span></div></div>
      <div class="card">
        <div class="dia-cab"><button class="nav" data-act="noche" data-d="-1" aria-label="Noche anterior">‹</button>
          <div class="dia-num"><b style="font-size:24px">${esc(nombre)}</b><small>${d >= 1 && d <= 30 ? 'Día ' + d + ' del plan' : 'Fuera del plan de 30 días'}</small></div>
          <button class="nav" data-act="noche" data-d="1" ${fechaSeg >= hoy() ? 'disabled' : ''} aria-label="Noche siguiente">›</button></div>
        ${metr}
        <p class="sub" style="margin:12px 0 0;font-size:15px">Se guarda solo, en tu teléfono.</p></div>
      <h2 class="t">Tus 30 días</h2>
      <div class="cal">${cal}</div>
      <div class="leyenda"><span>✓ dorado: día cumplido (3 comidas)</span><span>• punto: noche registrada</span></div>
      <h2 class="t">Tu evolución</h2>
      ${METRICAS.map(grafico).join('')}
      <p class="aviso-med">Este registro es solo para ti y para animarte; no es un diagnóstico. No reemplaza a tu médico ni a tus medicamentos; ante cualquier síntoma consulta a un profesional.</p>`;
  };

  /* ----- Recetas ----- */
  const favs = () => S.get('favoritas', []);
  function listaRecetas() {
    const q = norm(filtroRec.q); const fv = favs();
    let rs = D.recs;
    if (filtroRec.cap === 'fav') rs = rs.filter((r) => fv.includes(r.n));
    else if (filtroRec.cap !== 'todas') rs = rs.filter((r) => r.cap === +filtroRec.cap);
    if (q) rs = rs.filter((r) => r._q.includes(q) || String(r.n) === q);
    if (!rs.length) return `<p class="sub" style="margin-top:20px">${filtroRec.cap === 'fav' && !q ? 'Todavía no tienes favoritas. Toca «Favorita» dentro de una receta.' : 'No encontré recetas con eso. Prueba con otra palabra.'}</p>`;
    return `<p class="barra-super">${rs.length} ${rs.length === 1 ? 'receta' : 'recetas'}</p>` +
      rs.map((r) => `<a class="rec" href="#/receta/${r.n}"><span class="rn">${r.n}</span><span>${esc(r.t)}<small>${esc(r.tiempo)} · ${esc(r.porc)}</small></span>${fv.includes(r.n) ? '<span class="estrella">★</span>' : ''}</a>`).join('');
  }
  V.recetas = function () {
    const chips = [['todas', 'Todas'], ['fav', '★ Favoritas']].concat(D.caps.map((c, i) => [String(i), c.t.split(':')[0]]));
    return `<h1 class="t">Recetas</h1><p class="sub">Las 100 recetas del libro, cada una con su versículo.</p>
      <div class="buscar"><input type="search" id="q-rec" placeholder="Buscar: lentejas, pollo, pan…" value="${esc(filtroRec.q)}" autocomplete="off" aria-label="Buscar recetas"></div>
      <div class="chips">${chips.map(([k, t]) => `<button data-act="cap" data-c="${k}" class="${filtroRec.cap === k ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>
      <div class="lista-rec" id="lista-rec">${listaRecetas()}</div>`;
  };

  function textoReceta(r) {
    return `${r.t}. ${r.v} ${leerRef(r.ref)}. Porciones: ${r.porc}. Tiempo: ${r.tiempo}. Ingredientes: ${r.ing.join('. ')}. Preparación: ` +
      r.pasos.map((p, i) => `Paso ${i + 1}. ${p}`).join(' ') + (r.nota ? ' Para tu mesa: ' + r.nota : '');
  }
  V.receta = function (n) {
    const r = R[n]; if (!r) return '<p>No encontré esa receta.</p>';
    const fav = favs().includes(r.n);
    const usos = [];
    D.plan.forEach((p) => [['des', 'desayuno'], ['alm', 'almuerzo'], ['cen', 'cena']].forEach(([k, t]) => { if (p[k].includes(r.n)) usos.push(`Día ${p.d} (${t})`); }));
    return `<a class="volver" href="#/recetas" data-act="volver">‹ Volver</a>
      <div class="r-cap">${esc(D.caps[r.cap].t)} · Receta n.º ${r.n}</div>
      <h1 class="t">${esc(r.t)}</h1>
      <blockquote class="vs">«${esc(r.v)}»<cite>${esc(r.ref)}</cite></blockquote>
      <div class="r-meta"><span><b>Porciones:</b> ${esc(r.porc)}</span><span><b>Tiempo:</b> ${esc(r.tiempo)}</span></div>
      <div class="r-acc">
        <button class="btn sec fav ${fav ? 'on' : ''}" data-act="fav" data-n="${r.n}">${fav ? '★ Favorita' : '☆ Favorita'}</button>
        <button class="btn" data-act="cocina" data-n="${r.n}">Modo cocina</button></div>
      ${vozBtn(textoReceta(r), 'Leer la receta en voz alta')}
      <h2 class="t">Ingredientes</h2>
      <ul class="ing">${r.ing.map((x) => `<li data-act="ing">${esc(x)}</li>`).join('')}</ul>
      <h2 class="t">Preparación</h2>
      <ol class="pasos">${r.pasos.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
      ${r.nota ? `<div class="nota"><b>Para tu mesa:</b> ${esc(r.nota)}</div>` : ''}
      ${usos.length ? `<p class="en-plan" style="margin-top:16px"><b>En tu plan:</b> ${usos.join(' · ')}</p>` : ''}`;
  };

  /* modo cocina con Wake Lock */
  let wake = null, coc = null;
  async function pedirWake() {
    try { if ('wakeLock' in navigator) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); return true; } } catch (e) { /* sin permiso */ }
    return false;
  }
  async function abrirCocina(n) {
    coc = { n, i: 0, wl: await pedirWake() };
    pintarCocina();
  }
  function pintarCocina() {
    const el = $('#cocina');
    if (!coc) { el.hidden = true; el.innerHTML = ''; return; }
    const r = R[coc.n], tot = r.pasos.length, i = coc.i;
    el.hidden = false;
    el.innerHTML = `<div class="co-top"><b>${esc(r.t)}</b><button class="co-x" data-act="cerrar-cocina" aria-label="Salir del modo cocina">✕</button></div>
      <div class="co-wl ${coc.wl ? '' : 'no'}">${coc.wl ? '✓ La pantalla se queda encendida' : 'Tu teléfono no permite dejar la pantalla encendida: tócala de vez en cuando.'}</div>
      <div class="co-paso">${i < 0 ? `<div class="co-n">Ingredientes</div><ul class="ing co-ing">${r.ing.map((x) => `<li data-act="ing">${esc(x)}</li>`).join('')}</ul>`
        : `<div class="co-n">Paso ${i + 1} de ${tot}</div><div class="co-txt">${esc(r.pasos[i])}</div>`}
        ${i >= 0 ? vozBtn('Paso ' + (i + 1) + '. ' + r.pasos[i], 'Leer este paso') : ''}</div>
      <div class="co-nav"><button class="btn sec" data-act="paso" data-d="-1" ${i < 0 ? 'disabled' : ''}>${i === 0 ? 'Ingredientes' : '‹ Anterior'}</button>
        <button class="btn" data-act="paso" data-d="1" ${i >= tot - 1 ? 'data-fin="1"' : ''}>${i >= tot - 1 ? '¡Terminé!' : 'Siguiente ›'}</button></div>`;
  }
  document.addEventListener('visibilitychange', () => { if (coc && document.visibilityState === 'visible' && !wake) pedirWake(); });

  /* ----- Súper ----- */
  V.super = function () {
    if (semanaVista == null) { const d = inicio() ? diaDe(hoy()) : 1; semanaVista = Math.min(4, Math.max(1, Math.ceil(Math.max(1, d) / 7))); }
    const w = D.compras[semanaVista - 1], marc = S.get('super', {})['w' + semanaVista] || {};
    let tot = 0, hechos = 0;
    const grupos = w.grupos.map((g, gi) => `<div class="grupo"><h3>${esc(g.t)}</h3>${g.items.map((it, ii) => {
      const k = gi + '-' + ii, on = !!marc[k]; tot++; if (on) hechos++;
      return `<button class="item ${on ? 'on' : ''}" data-act="item" data-k="${k}"><span class="chk ${on ? 'on' : ''}">${CHECK}</span><span class="tx">${esc(it)}</span></button>`;
    }).join('')}</div>`).join('');
    const dias = semanaVista === 4 ? 'días 22 al 30' : `días ${(semanaVista - 1) * 7 + 1} al ${semanaVista * 7}`;
    return `<h1 class="t">Lista del súper</h1><p class="sub">Cantidades aproximadas para 2 a 4 personas. Toca lo que ya compraste.</p>
      <div class="semanas">${[1, 2, 3, 4].map((s) => `<button data-act="semana" data-s="${s}" class="${s === semanaVista ? 'on' : ''}">Semana ${s}</button>`).join('')}</div>
      <p class="barra-super">Semana ${semanaVista} · ${dias} · <span id="cuenta">${hechos} de ${tot}</span> listos</p>
      <div class="prog"><i id="prog-super" style="width:${tot ? (hechos / tot) * 100 : 0}%"></i></div>
      ${grupos}
      <div class="card" style="margin-top:20px"><h3>Para acompañar la semana</h3><p style="margin:0">${linkRecetas(w.extras)}</p></div>
      <button class="btn sec full" data-act="limpiar-super" style="margin-top:8px">Desmarcar toda la semana ${semanaVista}</button>`;
  };

  /* ----- ¿Es limpio? ----- */
  const POPULARES = ['Chorizo', 'Camarón', 'Chicharrón', 'Tocino', 'Pulpo', 'Jamón', 'Carnitas', 'Tilapia', 'Res', 'Pollo', 'Bagre', 'Salchicha'];
  const ETQ = { L: 'Limpio', I: 'Impuro', R: 'Revisa' };
  let qLimpio = '';
  function buscarAlimentos(q) {
    q = norm(q); if (!q) return [];
    const res = [];
    D.alimentos.forEach((a, i) => {
      let p = 0;
      a._k.forEach((k) => { if (k === q) p = Math.max(p, 100); else if (k.startsWith(q)) p = Math.max(p, 60); else if (k.includes(q)) p = Math.max(p, 30); else if (q.includes(k) && k.length > 3) p = Math.max(p, 20); });
      if (p) res.push([p, i]);
    });
    return res.sort((a, b) => b[0] - a[0] || D.alimentos[a[1]].n.localeCompare(D.alimentos[b[1]].n)).slice(0, 10).map((x) => x[1]);
  }
  function resultadosLimpio() {
    if (!qLimpio) return `<h2 class="t" style="font-size:19px">Los más buscados</h2><div class="populares chips" style="flex-wrap:wrap">${POPULARES.map((p) => `<button data-act="ver-alim" data-n="${esc(p)}">${esc(p)}</button>`).join('')}</div>`;
    const r = buscarAlimentos(qLimpio);
    if (!r.length) return `<div class="card"><h3>No lo tengo en la lista</h3><p>Usa la regla de Levítico 11:</p>
      <ul><li><b>Animales de tierra:</b> limpios si tienen pezuña partida <i>y</i> rumian (res, cordero, cabra, venado).</li>
      <li><b>Del agua:</b> limpios si tienen aletas <i>y</i> escamas.</li><li><b>Aves:</b> las de granja son limpias; las de rapiña y carroñeras, no.</li>
      <li><b>Lo que viene de la tierra</b> (granos, legumbres, verduras y frutas) es limpio (Génesis 1:29).</li><li>En productos procesados, <b>lee la etiqueta</b> por si tiene cerdo.</li></ul></div>`;
    return '<div class="res-lista">' + r.map((i) => { const a = D.alimentos[i]; return `<button data-act="ver-alim" data-i="${i}"><span class="punto ${a.s}"></span><span>${esc(a.n)}</span><small style="color:${a.s === 'L' ? 'var(--verde)' : a.s === 'I' ? 'var(--rojo)' : 'var(--ambar)'}">${ETQ[a.s]}</small></button>`; }).join('') + '</div>';
  }
  V.limpio = function () {
    return `<h1 class="t">¿Es limpio?</h1><p class="sub">Levítico 11 es el muro contra lo impuro. Escribe un alimento y te digo qué dice la Biblia.</p>
      <div class="buscar"><input type="search" id="q-limpio" placeholder="Ej.: chorizo, camarón, tilapia…" value="${esc(qLimpio)}" autocomplete="off" aria-label="Buscar alimento"></div>
      <div id="res-limpio">${resultadosLimpio()}</div>
      <div style="margin-top:20px"><a class="btn sec full" href="#/guia">Leer la guía de lo limpio y lo impuro</a></div>
      <p class="aviso-med">Guía de estudio bíblico y de cocina. No es una indicación médica.</p>`;
  };
  V.alimento = function (i) {
    const a = D.alimentos[i]; if (!a) return V.limpio();
    const sello = { L: '✓ LIMPIO', I: '✗ IMPURO', R: '⚠ REVISA LA ETIQUETA' }[a.s];
    const verso = D.versos[a.r];
    return `<a class="volver" href="#/limpio">‹ Buscar otro alimento</a>
      <div class="veredicto ${a.s}"><div class="sello">${sello}</div><h2>${esc(a.n)}</h2>
        ${a.a.length ? `<p class="sub" style="margin:-6px 0 10px;font-size:16px">También: ${esc(a.a.join(', '))}</p>` : ''}
        ${a.nota ? `<p style="margin:0 0 12px">${esc(a.nota)}</p>` : ''}
        <blockquote class="vs">«${esc(verso)}»<cite>${esc(a.r)}</cite></blockquote>
        ${vozBtn(a.n + '. ' + ETQ[a.s] + '. ' + (a.nota ? a.nota + ' ' : '') + verso + ' ' + leerRef(a.r), 'Leer en voz alta')}
        ${a.alt ? `<div class="alt"><b>${a.s === 'L' ? 'Cómo comerlo:' : 'Qué comer en su lugar:'}</b> ${linkRecetas(a.alt)}</div>` : ''}</div>
      <div class="buscar"><input type="search" id="q-limpio" placeholder="Buscar otro alimento…" autocomplete="off" aria-label="Buscar alimento"></div>
      <div id="res-limpio"></div>`;
  };
  V.guia = function () {
    return `<a class="volver" href="#/limpio">‹ Volver a ¿Es limpio?</a><div class="guia">${D.guia}</div>${avisoMed}`;
  };

  /* ----- Instalar ----- */
  let soVista = null;
  const PASOS = {
    ios: [['Abre el enlace en Safari', 'Safari es el navegador de la brújula azul. Abajo toca el botón <b>Compartir</b> (un cuadrado con una flecha hacia arriba). <i>Si no lo ves, toca los tres puntitos ••• y luego Compartir.</i>'],
      ['Agregar a pantalla de inicio', 'En el menú que sube, desliza hacia arriba y toca <b>«Agregar a pantalla de inicio»</b>.'],
      ['Toca «Agregar»', 'Verás el ícono y el nombre <b>Mi Mesa</b>. Toca <b>Agregar</b>, arriba a la derecha.'],
      ['¡Listo!', 'Mi Mesa aparece en tu pantalla de inicio. Ábrela siempre desde ese ícono: funciona sin internet.']],
    and: [['Abre el enlace en Chrome', 'Chrome es el navegador del círculo de colores. Toca los <b>tres puntitos ⋮</b> de arriba a la derecha.'],
      ['Instalar app', 'Toca <b>«Instalar app»</b>. En algunos teléfonos dice <b>«Agregar a pantalla principal»</b>.'],
      ['Confirma', 'En el aviso toca <b>Instalar</b> (o <b>Agregar</b>).'],
      ['¡Listo!', 'Mi Mesa queda en tu pantalla principal y en tus apps. Ábrela siempre desde ese ícono: funciona sin internet.']],
  };
  V.instalar = function () {
    if (!soVista) soVista = esIOS ? 'ios' : 'and';
    let arriba = '';
    if (instalada()) arriba = '<div class="ok-inst">✓ Ya estás usando Mi Mesa instalada. ¡Bendiciones en tu cocina!</div>';
    else if (INAPP) arriba = `<div class="banner"><b>Primero abre este enlace en ${NAV}.</b> Ahora estás dentro de ${esc(INAPP)} y desde aquí no se puede instalar.
        <img src="img/inapp.svg" alt="Toca los tres puntitos y elige Abrir en el navegador" style="width:150px;display:block;margin:12px auto">
        <div class="fila"><button class="btn oro" data-act="copiar">Copiar enlace</button>${esAndroid ? '<button class="btn sec" data-act="chrome">Abrir en Chrome</button>' : ''}</div></div>`;
    else if (deferredPrompt) arriba = '<button class="btn oro full" data-act="instalar" style="min-height:64px;font-size:21px">Instalar Mi Mesa</button><p class="sub" style="text-align:center">Un toque y queda en tu pantalla principal.</p>';
    const pasos = PASOS[soVista].map(([t, d], i) => `<div class="paso"><img src="img/${soVista}-${i + 1}.svg" alt="" loading="lazy"><div><h3><span>${i + 1}</span>${t}</h3><p>${d}</p></div></div>`).join('');
    return `<h1 class="t">Instala Mi Mesa en tu celular</h1><p class="sub">Toma un minuto y solo se hace una vez. Después la abres como cualquier app, incluso sin internet.</p>
      ${arriba}
      <div class="so-tabs"><button data-act="so" data-s="ios" class="${soVista === 'ios' ? 'on' : ''}">iPhone</button><button data-act="so" data-s="and" class="${soVista === 'and' ? 'on' : ''}">Android</button></div>
      ${pasos}
      <div class="card"><h3>¿Se abrió dentro de Gmail, Facebook, Instagram o WhatsApp?</h3>
        <p>Toca los tres puntitos (••• o ⋮) y elige <b>«Abrir en el navegador»</b>, <b>«Abrir en Safari»</b> o <b>«Abrir en Chrome»</b>. Si no aparece, copia el enlace y pégalo en ${NAV}.</p>
        <button class="btn sec" data-act="copiar">Copiar enlace</button></div>`;
  };

  /* ----- Ajustes ----- */
  V.ajustes = function () {
    return `<h1 class="t">Ajustes</h1>
      <div class="card"><h3>Fecha de inicio del plan</h3>
        <label class="campo" for="f-ini2">Tu Día 1</label><input type="date" id="f-ini2" value="${inicio() || hoy()}">
        <div style="margin-top:12px"><button class="btn" data-act="guardar-inicio">Guardar fecha</button></div></div>
      ${vozAjustes()}
      <div class="card"><h3>Instalar en el celular</h3><a class="btn sec" href="#/instalar">Ver la guía de instalación</a></div>
      <div class="card"><h3>Tus datos</h3><p>Tus marcas, favoritas y tu seguimiento se guardan solo en este teléfono.</p>
        <button class="btn sec" data-act="borrar">Borrar todos mis datos</button></div>
      <div class="card"><h3>Acerca de</h3><p>Mi Mesa Bíblica · Edición completa. Complemento de <i>El Recetario de la Biblia</i>.</p>
        <p style="font-size:15px">Las citas bíblicas son tomadas de la Santa Biblia, versión Reina-Valera © 1960, Sociedades Bíblicas en América Latina; © renovado 1988, Sociedades Bíblicas Unidas.</p></div>
      ${avisoMed}`;
  };

  /* ---------------- router ---------------- */
  function ruta() {
    const h = (location.hash || '#/hoy').slice(2).split('/');
    return { v: h[0] || 'hoy', p: h[1] };
  }
  function render() {
    parar();
    if (!D) return;
    const { v, p } = ruta();
    sayN = 0; for (const k in SAY) delete SAY[k];
    let html;
    if (v === 'receta') html = V.receta(+p);
    else if (v === 'alimento') html = V.alimento(+p);
    else html = (V[v] || V.hoy)();
    const main = $('#v'); main.innerHTML = html;
    const tab = { receta: 'recetas', alimento: 'limpio', guia: 'limpio' }[v] || v;
    $$('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
    if (!render.mismo) window.scrollTo(0, 0);
    render.mismo = false;
    botonInstalar();
  }
  const repintar = () => { const y = window.scrollY; render.mismo = true; render(); window.scrollTo(0, y); };

  /* ---------------- eventos ---------------- */
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act;
    if (a === 'volver') { ev.preventDefault(); if (history.length > 1) history.back(); else location.hash = '#/recetas'; return; }
    if (a === 'empezar' || a === 'guardar-inicio') {
      const v = $(a === 'empezar' ? '#f-ini' : '#f-ini2').value || hoy();
      S.set('inicio', v); diaVista = null; fechaSeg = null; semanaVista = null;
      toast('Plan desde el ' + fecha(v, { day: 'numeric', month: 'long' }));
      if (a === 'empezar') render(); else location.hash = '#/hoy';
    } else if (a === 'dia') { diaVista = Math.min(30, Math.max(1, diaVista + +el.dataset.d)); repintar(); }
    else if (a === 'comida') {
      const c = comidas(), k = 'd' + diaVista; c[k] = c[k] || {}; c[k][el.dataset.k] = !c[k][el.dataset.k]; S.set('comidas', c);
      if (cumplido(diaVista) && el.dataset.k !== 'h' && c[k][el.dataset.k]) toast('¡Día cumplido! ✓'); repintar();
    } else if (a === 'noche') { const n = addDays(fechaSeg, +el.dataset.d); if (n <= hoy()) { fechaSeg = n; repintar(); } }
    else if (a === 'marca') {
      const reg = registros(); reg[fechaSeg] = reg[fechaSeg] || {}; reg[fechaSeg][el.dataset.k] = +el.dataset.v; S.set('seguimiento', reg);
      const r = reg[fechaSeg]; toast(Object.keys(r).length === 4 ? '¡Noche registrada! ✓' : 'Guardado ✓'); repintar();
    } else if (a === 'cap') { filtroRec.cap = el.dataset.c; $$('.chips button').forEach((b) => b.classList.toggle('on', b === el)); $('#lista-rec').innerHTML = listaRecetas(); }
    else if (a === 'fav') {
      const n = +el.dataset.n; let f = favs(); f = f.includes(n) ? f.filter((x) => x !== n) : f.concat(n); S.set('favoritas', f);
      const on = f.includes(n); el.classList.toggle('on', on); el.textContent = on ? '★ Favorita' : '☆ Favorita'; toast(on ? 'Agregada a favoritas' : 'Quitada de favoritas');
    } else if (a === 'ing') el.classList.toggle('on');
    else if (a === 'cocina') abrirCocina(+el.dataset.n);
    else if (a === 'paso') {
      if (el.dataset.fin) { cerrarCocina(); toast('¡Buen provecho!'); return; }
      parar(); coc.i = Math.max(-1, Math.min(R[coc.n].pasos.length - 1, coc.i + +el.dataset.d)); pintarCocina();
    } else if (a === 'cerrar-cocina') cerrarCocina();
    else if (a === 'semana') { semanaVista = +el.dataset.s; repintar(); }
    else if (a === 'item') {
      const m = S.get('super', {}), w = 'w' + semanaVista; m[w] = m[w] || {}; m[w][el.dataset.k] = !m[w][el.dataset.k]; S.set('super', m);
      const on = m[w][el.dataset.k]; el.classList.toggle('on', on); el.querySelector('.chk').classList.toggle('on', on);
      const tot = $$('.item').length, h = $$('.item.on').length; $('#cuenta').textContent = h + ' de ' + tot; $('#prog-super').style.width = (h / tot) * 100 + '%';
      if (h === tot) toast('¡Lista completa! ✓');
    } else if (a === 'limpiar-super') {
      if (confirm('¿Desmarcar toda la lista de la semana ' + semanaVista + '?')) { const m = S.get('super', {}); delete m['w' + semanaVista]; S.set('super', m); repintar(); }
    } else if (a === 'ver-alim') {
      let i = el.dataset.i;
      if (i == null) { const r = buscarAlimentos(el.dataset.n); i = r[0]; }
      if (i != null) location.hash = '#/alimento/' + i;
    } else if (a === 'so') { soVista = el.dataset.s; repintar(); }
    else if (a === 'copiar') copiarEnlace();
    else if (a === 'chrome') abrirEnChrome();
    else if (a === 'instalar') {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then((c) => { if (c.outcome === 'accepted') toast('¡Instalando Mi Mesa!'); deferredPrompt = null; repintar(); });
    } else if (a === 'borrar') {
      if (confirm('Se borrarán tu fecha de inicio, tus marcas, favoritas y tu seguimiento. ¿Seguro?')) {
        Object.keys(localStorage).filter((k) => k.startsWith('mmb.')).forEach((k) => localStorage.removeItem(k));
        diaVista = fechaSeg = semanaVista = null; toast('Datos borrados'); location.hash = '#/hoy'; render();
      }
    }
    
    else if (a === 'leer') Voz.hablar(SAY[el.dataset.say] || '', el);
    
  });
  function cerrarCocina() { parar(); coc = null; if (wake) { wake.release().catch(() => {}); wake = null; } pintarCocina(); }

  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.id === 'q-rec') { filtroRec.q = t.value; $('#lista-rec').innerHTML = listaRecetas(); }
    else if (t.id === 'q-limpio') {
      qLimpio = t.value;
      if (ruta().v !== 'limpio') { history.replaceState(null, '', '#/limpio'); render(); const i = $('#q-limpio'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); return; }
      $('#res-limpio').innerHTML = resultadosLimpio();
    }
    
    else if (t.id === 'vel') { S.set('vel', +t.value); $('#vel-v').textContent = num(+t.value); }
    
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.id === 'q-limpio') { const r = buscarAlimentos(ev.target.value); if (r.length) { ev.target.blur(); location.hash = '#/alimento/' + r[0]; } }
    if (ev.key === 'Escape' && coc) cerrarCocina();
  });

  window.addEventListener('hashchange', render);
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; botonInstalar(); if (ruta().v === 'instalar') repintar(); });
  window.addEventListener('appinstalled', () => { deferredPrompt = null; toast('¡Mi Mesa quedó instalada!'); botonInstalar(); });

  /* ---------------- arranque ---------------- */
  avisoInterno();
  fetch('data.json').then((r) => r.json()).then((d) => {
    D = d;
    D.recs.forEach((r) => { r._q = norm(r.t + ' ' + r.ing.join(' ') + ' ' + D.caps[r.cap].t); R[r.n] = r; });
    D.alimentos.forEach((a) => { a._k = [a.n].concat(a.a).map(norm); });
    render();
  }).catch(() => { $('#v').innerHTML = '<p class="cargando">No se pudo cargar. Revisa tu conexión y vuelve a abrir la app.</p>'; });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {}); });
  }
})();
