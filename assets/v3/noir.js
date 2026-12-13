/* Noir: лендинг v3 «Simplify».
 *
 * Главное правило бренда, одна красная точка на кадр, стало сюжетом страницы:
 * точка-сигнал (#signal) одна на весь сайт, и прокрутка водит её по сценам.
 * Знак n → вход в тоннель → сквозь шум → в огонь вышки → по схеме с отказом входа →
 * по кругу проверки → индикатор тарифа → обратно в знак.
 *
 * Каждая сцена: measure() на ресайз, read(rect): только чтение геометрии,
 * update(p, rect, top, now, e, rawP): только запись стилей; возвращает цель точки {x, y, r, o}
 * в координатах окна (и двойника в координатах сцены) или null. Точкой владеет сцена,
 * через которую проходит середина экрана. Смена владельца или скачок цели превращаются
 * в смещение, которое гаснет за ~0,2 с: точка перелетает, а не телепортируется.
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var REDUCED = root.classList.contains('reduced');

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clamp(v, a, b) { a = a === undefined ? 0 : a; b = b === undefined ? 1 : b; return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ss(a, b, v) { var t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }
  function inout(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function f1(v) { return Math.round(v * 10) / 10; }

  var W = window.innerWidth, H = window.innerHeight;
  var scenes = [];
  var LANG = (root.getAttribute('lang') || 'ru').slice(0, 2) === 'en' ? 'en' : 'ru';
  var T = {
    ru: {
      words: ['блокировка', 'белый список', 'замедление', '403 Forbidden', 'ERR_CONNECTION_RESET', 'таймаут', 'ТСПУ', 'DPI',
        'нет сети', 'шатдаун', 'RST', 'сайт недоступен', 'VPN отключён', 'packet loss', 'фильтр', 'ERR_TIMED_OUT',
        'ошибка соединения', '503', '0 Мбит/с', 'соединение сброшено', 'SNI', 'throttling', 'WireGuard ✕', 'OpenVPN ✕',
        'доступ ограничен', 'handshake failed', 'no route to host', 'ERR_QUIC_PROTOCOL_ERROR', '1 Кбит/с', 'отказано'],
      term: { 1: 'за месяц', 3: 'за 3 месяца', 6: 'за 6 месяцев', 12: 'за год' },
      total: function (n, m) { return fmt(n) + ' ₽ ' + T.term[m]; }
    },
    en: {
      words: ['blocked', 'whitelist only', 'throttled', '403 Forbidden', 'ERR_CONNECTION_RESET', 'timeout', 'TSPU', 'DPI',
        'no network', 'shutdown', 'RST', 'site unavailable', 'VPN disconnected', 'packet loss', 'filtered', 'ERR_TIMED_OUT',
        'connection error', '503', '0 Mbps', 'connection reset', 'SNI', 'throttling', 'WireGuard ✕', 'OpenVPN ✕',
        'access restricted', 'handshake failed', 'no route to host', 'ERR_QUIC_PROTOCOL_ERROR', '1 kbps', 'denied'],
      term: { 1: 'per month', 3: 'for 3 months', 6: 'for 6 months', 12: 'per year' },
      total: function (n, m) { return '₽' + fmt(n) + ' ' + T.term[m]; }
    }
  }[LANG];
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, LANG === 'en' ? ',' : ' '); }
  var portraitQ = window.matchMedia('(orientation: portrait)');
  function cssVar(name, dflt) { return (getComputedStyle(root).getPropertyValue(name) || '').trim() || dflt; }
  // какой кадр выбрал <picture>: по фактическому файлу, а не по догадке об ориентации
  // большое фото декодируется заранее, пока страница стоит, а не в первый кадр, где оно видно
  function predecode(img) {
    function go() { measureAll(true); if (img.decode) img.decode().then(null, function () {}); }
    if (img.complete && img.naturalWidth) setTimeout(go, 0);
    img.addEventListener('load', go);
  }
  function pickV(img, vName, hName) {
    var src = img.currentSrc || '';
    if (src.indexOf(hName) >= 0) return false;
    if (src.indexOf(vName) >= 0) return true;
    return portraitQ.matches;
  }

  /* ================= сцена 1: знак → тоннель =================
     Знак и завеса рисуются на холсте: один заливочный проход на кадр вместо пересборки
     полноэкранного SVG. В покое виден векторный знак из разметки, чёткий на любом экране. */
  function heroScene(el) {
    var stage = $('.stage', el), cv = $('.hero-cv', el), ctx = cv.getContext('2d');
    var photo = $('.hero-photo', el), img = $('img', photo), shade = $('.hero-shade', el);
    var slot = $('.hero-slot', el), dotEl = $('.hero-slot .twin-s', el), twinP = $('.twin', stage), fade = $$('.h1, .lead, .hooks, .cta-row', el);
    var NIGHT = cssVar('--night', '#0A0A0B'), PAPER = cssVar('--paper', '#F2F1EE');
    var IW = 1440, IH = 2580, LX = .5001, LY = .5001;          // красный огонь в конце тоннеля
    var sw = 0, sh = 0, dpr = 1, rest = { x: 0, y: 0, u: 1 }, cover = 1;
    var cvOn = false, moving = null, ready = false, last = { x: 0, y: 0, k: 0 };

    function measure() {
      sw = stage.clientWidth; sh = stage.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var bw = Math.round(sw * dpr), bh = Math.round(sh * dpr);
      if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
      last.k = 0;
      var sr = stage.getBoundingClientRect(), r = slot.getBoundingClientRect();
      rest = { x: r.left - sr.left + r.width / 2, y: r.top - sr.top + r.height * 39.5 / 80, u: r.height / 80 };
      var v = pickV(img, 'tunnel-v', 'tunnel-h');
      IW = img.naturalWidth || (v ? 1440 : 2880); IH = img.naturalHeight || (v ? 2580 : 1607);
      LX = v ? .5001 : .5; LY = v ? .5001 : .5;
      cover = Math.max(sw / IW, sh / IH);
      img.style.width = f1(IW * cover) + 'px';
      img.style.height = f1(IH * cover) + 'px';
    }

    function draw(cx, cy, k) {
      function X(x) { return cx + (x - 35) * k; }
      function Y(y) { return cy + (y - 39.5) * k; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, sw, sh);
      // завеса: весь экран, кроме арки знака (чётно-нечётная заливка)
      ctx.beginPath();
      ctx.rect(-2, -2, sw + 4, sh + 4);
      ctx.moveTo(X(17), Y(80)); ctx.lineTo(X(17), Y(35));
      ctx.arc(X(35), Y(35), 18 * k, Math.PI, 2 * Math.PI, false);
      ctx.lineTo(X(53), Y(80)); ctx.closePath();
      ctx.fillStyle = NIGHT; ctx.fill('evenodd');
      // знак n: M0 80V0H35A35 35 0 0 1 70 35V80H53V35A18 18 0 0 0 17 35V80Z
      ctx.beginPath();
      ctx.moveTo(X(0), Y(80)); ctx.lineTo(X(0), Y(0)); ctx.lineTo(X(35), Y(0));
      ctx.arc(X(35), Y(35), 35 * k, -Math.PI / 2, 0, false);
      ctx.lineTo(X(70), Y(80)); ctx.lineTo(X(53), Y(80)); ctx.lineTo(X(53), Y(35));
      ctx.arc(X(35), Y(35), 18 * k, 0, Math.PI, true);
      ctx.lineTo(X(17), Y(80)); ctx.closePath();
      ctx.fillStyle = PAPER; ctx.fill();
    }

    function update(p, r, top, now, e, raw) {
      var z = inout(ss(.04, .82, p));
      var Smax = Math.max(sw, sh) / (18 * rest.u) * 2.6;
      var S = Math.exp(Math.log(Smax) * z);
      var k = rest.u * S;
      var cx = lerp(rest.x, sw / 2, z), cy = lerp(rest.y, sh / 2, z);

      var mv = z > 0;
      if (mv !== moving) { el.classList.toggle('hero-moving', mv); moving = mv; }
      var show = mv && z < .996;
      if (show !== cvOn) { cv.style.visibility = show ? 'visible' : 'hidden'; cvOn = show; }
      if (show && (cx !== last.x || cy !== last.y || k !== last.k)) { draw(cx, cy, k); last.x = cx; last.y = cy; last.k = k; }

      // тоннель за аркой: огонь в конце тоннеля всегда под точкой, камера едет внутрь
      var kz = lerp(.7, 1.16, ss(.04, .62, p)) + .16 * ss(.62, 1, p);
      // не ноль: слой фото готовится заранее, иначе на Android первый показ фото даёт рывок
      photo.style.opacity = Math.max(.003, ss(.06, .4, p));
      img.style.transform = 'translate3d(' + f1(cx - LX * IW * cover * kz) + 'px,' + f1(cy - LY * IH * cover * kz) + 'px,0) scale(' + kz.toFixed(4) + ')';
      shade.style.opacity = ss(.8, .95, p);

      var co = 1 - ss(0, .14, p), cyo = -40 * ss(0, .22, p);
      for (var i = 0; i < fade.length; i++) {
        fade[i].style.opacity = co;
        fade[i].style.transform = 'translate3d(0,' + f1(cyo * (1 + i * .35)) + 'px,0)';
        fade[i].style.pointerEvents = co < .2 ? 'none' : '';
      }

      if (!ready) { ready = true; root.classList.add('hero-ready'); }
      // в покое точка живёт в круге знака; в наезде её несёт двойник сцены (сцена стоит, точка на месте огня)
      var rr = lerp(9 * rest.u, 6, ss(.02, .55, p));
      if (z === 0) return { x: r.left + cx, y: top + cy, r: rr, o: 1, twin: dotEl };
      return { x: r.left + cx, y: top + cy, r: rr, o: 1, twin: twinP, lx: cx, ly: cy };
    }
    predecode(img);
    return { el: el, stage: stage, measure: measure, update: update };
  }

  /* ================= сцена 2: шум → сигнал ================= */
  function noiseScene(el) {
    var stage = $('.stage', el), field = $('.noise-field', el);
    var A = $('.noise-a', el), B = $('.noise-b', el), sub = $('.noise-sub', el), twin = $('.twin', stage);
    var WORDS = T.words;
    var items = [], sw = 0, sh = 0, small = null, bandA = { t: 0, b: 0 }, bandS = { t: 0, b: 0 }, hidden = true;

    function build() {
      var seed = 11;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      field.textContent = '';
      items = [];
      var n = small ? 24 : 44;
      for (var i = 0; i < n; i++) {
        var s = document.createElement('span');
        var d = .3 + rnd() * .95;
        s.textContent = WORDS[i % WORDS.length];
        s.style.fontSize = Math.round((small ? 10 : 11) + d * (small ? 11 : 16)) + 'px';
        field.appendChild(s);
        items.push({ el: s, u: rnd() * 1.7 - .35, v: .05 + rnd() * .9, d: d, a: .16 + d * .5, ph: rnd() * 6.283, w: 0, h: 0 });
      }
      hidden = true;
    }
    function measure() {
      sw = stage.clientWidth; sh = stage.clientHeight;
      var nowSmall = sw < 640;
      if (nowSmall !== small) { small = nowSmall; build(); }
      for (var i = 0; i < items.length; i++) { items[i].w = items[i].el.offsetWidth; items[i].h = items[i].el.offsetHeight; }
      // полосы тишины: слова не лезут на заголовок и подпись, а расходятся от них
      var ha = Math.max(A.offsetHeight, B.offsetHeight);
      bandA = { t: B.offsetTop - 18, b: B.offsetTop + ha + 14 };
      bandS = { t: sub.offsetTop - 16, b: sub.offsetTop + sub.offsetHeight + 16 };
    }
    // слово в полосе текста гаснет (мягкий край 24 px): коридор тишины вокруг заголовка
    function quiet(y, h, bd, k) {
      if (k <= .001) return 1;
      var d = Math.max(bd.t - (y + h / 2), (y - h / 2) - bd.b);
      return 1 - k * (1 - clamp(d / 24));
    }
    function update(p, r, top, now) {
      var cx = sw / 2, cy = sh / 2;
      var fo = ss(0, .07, p) * (1 - ss(.66, .88, p));
      var clear = lerp(small ? 46 : 64, Math.max(sw, sh) * .46, ss(.18, .8, p));
      var t = now / 1000;
      var oA = ss(.07, .15, p) * (1 - ss(.34, .42, p)), oB = ss(.44, .53, p), oS = ss(.6, .7, p);
      var kA = Math.max(ss(.04, .12, p), oB), kS = ss(.55, .66, p);
      if (fo > .001) {
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          var u = ((it.u - p * it.d * 1.1) % 1.7 + 1.7) % 1.7 - .35;
          var x = u * sw, y = it.v * sh;
          var dx = x - cx, dy = (y - cy) * 1.3, dist = Math.sqrt(dx * dx + dy * dy) || 1;
          if (dist < clear) { var push = (clear - dist) * .95; x += dx / dist * push; y += dy / dist * push / 1.3; }
          var q = quiet(y, it.h, bandA, kA) * quiet(y, it.h, bandS, kS);
          var flick = .72 + .28 * Math.sin(t * (1.1 + it.d * 1.7) + it.ph) * Math.sin(t * .7 + it.ph * 2);
          it.el.style.transform = 'translate3d(' + f1(x - it.w / 2) + 'px,' + f1(y - it.h / 2) + 'px,0)';
          it.el.style.opacity = (fo * it.a * flick * q).toFixed(3);
        }
        hidden = false;
      } else if (!hidden) {
        for (var j = 0; j < items.length; j++) items[j].el.style.opacity = '0';
        hidden = true;
      }
      A.style.opacity = oA;
      A.style.transform = 'translate3d(0,' + f1(lerp(26, -26, ss(.07, .42, p))) + 'px,0)';
      B.style.opacity = oB;
      B.style.transform = 'translate3d(0,' + f1(lerp(26, 0, ss(.44, .6, p))) + 'px,0)';
      sub.style.opacity = oS;
      sub.style.transform = 'translate3d(0,' + f1(lerp(18, 0, ss(.6, .76, p))) + 'px,0)';
      return { x: r.left + cx, y: top + cy, r: 6, o: 1, twin: twin, lx: cx, ly: cy };
    }
    return { el: el, stage: stage, measure: measure, update: update, live: true, pin: true };
  }

  /* ================= сцена 3: белые списки, вышка ================= */
  function towerScene(el) {
    var stage = $('.stage', el), img = $('.tower-photo img', el), ping = $('.tower-ping', el), copy = $('.tower-copy', el);
    var twin = $('.twin', el);
    var sw = 0, sh = 0, light = { x: 0, y: 0 };

    function measure() {
      sw = stage.clientWidth; sh = stage.clientHeight;
      var v = pickV(img, 'tower-v', 'tower-h');
      var iw = img.naturalWidth || (v ? 1440 : 2880), ih = img.naturalHeight || (v ? 2580 : 1607);
      var lx = v ? .6808 : .7026, ly = v ? .2515 : .2355;
      var c = Math.max(sw / iw, sh / ih), dw = iw * c, dh = ih * c;
      light = { x: (sw - dw) / 2 + lx * dw, y: (sh - dh) / 2 + ly * dh };
    }
    function update(p, r, top, now, e) {
      var s = lerp(1.16, 1, ss(0, 1, (e + p) / 2));
      img.style.transform = 'scale(' + s.toFixed(4) + ')';
      var lx = sw / 2 + (light.x - sw / 2) * s, ly = sh / 2 + (light.y - sh / 2) * s;
      ping.style.opacity = ss(.82, 1, e) * (1 - ss(.9, 1, p));
      ping.style.transform = 'translate3d(' + f1(lx) + 'px,' + f1(ly) + 'px,0)';
      copy.style.opacity = ss(.06, .26, p);
      copy.style.transform = 'translate3d(0,' + f1(lerp(34, 0, ss(.06, .32, p))) + 'px,0)';
      return { x: r.left + lx, y: top + ly, r: lerp(6, 3.4, ss(.5, .95, e)), o: 1 - ss(.02, .14, p), twin: twin, lx: lx, ly: ly };
    }
    predecode(img);
    return { el: el, stage: stage, measure: measure, update: update, travel: true };
  }

  /* ================= сцена 4: как устроено =================
     Пути строятся один раз на ресайз. Точки вдоль пути берутся из таблицы, посчитанной заранее: вызов
     getPointAtLength посреди кадра заставлял браузер пересчитывать стили и ронял кадры на телефоне. */
  function routeScene(el) {
    var stage = $('.stage', el), map = $('.route-map', el), svgs = $$('.route-svg', el), headEl = $('.route-head', el);
    var b1 = $('.rt-p1', el), b2 = $('.rt-p2', el), l1 = $('.rt-l1', el), l2 = $('.rt-l2', el);
    var r1 = $('.rt-r1', el), r2 = $('.rt-r2', el), r1in = $('.rt-r1 .rt-rev-in', el), r2in = $('.rt-r2 .rt-rev-in', el);
    var N = {}; $$('.node', el).forEach(function (n) { N[n.getAttribute('data-node')] = n; });
    var says = $$('.route-say p', el), twin = $('.twin', stage);
    var sw = 0, sh = 0, P = null, L1 = 1, L2 = 1, at = {}, state = {}, sayOn = -1, wide = false, T1 = null, T2 = null;

    function seg(a, b, vertical) {
      if (vertical) { var my = (a[1] + b[1]) / 2; return 'C' + a[0] + ' ' + my + ' ' + b[0] + ' ' + my + ' ' + b[0] + ' ' + b[1]; }
      var mx = (a[0] + b[0]) / 2; return 'C' + mx + ' ' + a[1] + ' ' + mx + ' ' + b[1] + ' ' + b[0] + ' ' + b[1];
    }
    function len(d) {
      var t = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      t.setAttribute('d', d); svgs[0].appendChild(t);
      var l = t.getTotalLength(); svgs[0].removeChild(t); return l;
    }
    // таблица точек через каждые ~3 px длины
    function table(path, L) {
      var n = Math.max(2, Math.ceil(L / 3)), xs = [], ys = [];
      for (var i = 0; i <= n; i++) { var q = path.getPointAtLength(L * i / n); xs.push(q.x); ys.push(q.y); }
      return { n: n, L: L, x: xs, y: ys };
    }
    function ptAt(T, d) {
      var f = clamp(d / T.L) * T.n, i = Math.floor(f);
      if (i >= T.n) return { x: T.x[T.n], y: T.y[T.n] };
      var k = f - i;
      return { x: T.x[i] + (T.x[i + 1] - T.x[i]) * k, y: T.y[i] + (T.y[i + 1] - T.y[i]) * k };
    }
    // путь монотонен по своей оси (вниз на телефоне, вправо на ноутбуке): горящая часть до длины d
    // и есть ровно то, что лежит до точки d по этой оси. Окно сдвигается, содержимое сдвигается встречно и стоит на месте.
    function reveal(outer, inner, c) {
      if (wide) {
        outer.style.transform = 'translate3d(' + f1(c - sw) + 'px,0,0)';
        inner.style.transform = 'translate3d(' + f1(sw - c) + 'px,0,0)';
      } else {
        outer.style.transform = 'translate3d(0,' + f1(c - sh) + 'px,0)';
        inner.style.transform = 'translate3d(0,' + f1(sh - c) + 'px,0)';
      }
    }
    function measure() {
      sw = stage.clientWidth; sh = stage.clientHeight;
      for (var j = 0; j < svgs.length; j++) svgs[j].setAttribute('viewBox', '0 0 ' + sw + ' ' + sh);
      var sr = stage.getBoundingClientRect();
      var headB = headEl.getBoundingClientRect().bottom - sr.top;
      // верх подписи под схемой: самая высокая из строк (финальная в три строки)
      var sayT = sh;
      for (var i = 0; i < says.length; i++) sayT = Math.min(sayT, says[i].getBoundingClientRect().top - sr.top);
      // широкая схема: ноутбук, а на телефоне боком, иначе узлам не хватает высоты
      wide = sw / sh > 1.05 && (sw >= 860 || sh < 560);
      var side;
      if (wide) {
        var x0 = sw * .1, x1 = sw * .9;
        // подпись верхнего входа стоит над узлом (.lab-t: 20 px от центра), нижних узлов под ним:
        // от заголовка и от подписи снизу до них всегда есть воздух, тесно, значит схема ниже
        var labH = (N.e1 && N.e1.firstElementChild && N.e1.querySelector('span').offsetHeight) || 34;
        var reach = 20 + labH, air = clamp(sh * .07, 22, 64);
        var room = sayT - headB - 2 * (air + reach);
        if (room < 36) { air = Math.max(10, (sayT - headB - 2 * reach - 36) / 2); room = sayT - headB - 2 * (air + reach); }
        var dy = clamp(room / 2, 18, 120);
        var lo = headB + air + reach + dy, hi = sayT - air - reach - dy;
        var ym = lo <= hi ? clamp(sh * .6, lo, hi) : (lo + hi) / 2;
        P = { you: [x0, ym], e1: [lerp(x0, x1, .34), ym - dy], e2: [lerp(x0, x1, .34), ym + dy], exit: [lerp(x0, x1, .68), ym], net: [x1, ym] };
        side = { you: 'b', e1: 't', e2: 'b', exit: 'b', net: 'b' };
      } else {
        var y0 = headB + Math.max(50, sh * .07);
        var y1 = Math.min(sh - Math.max(180, sh * .235), sayT - 40);
        if (y1 - y0 < 170) y1 = y0 + 170;                  // совсем низкий экран: схема важнее воздуха
        var cx = sw / 2, dx = Math.min(sw * .26, 128);
        P = { you: [cx, y0], e1: [cx - dx, lerp(y0, y1, .34)], e2: [cx + dx, lerp(y0, y1, .34)], exit: [cx, lerp(y0, y1, .68)], net: [cx, y1] };
        side = { you: 'r', e1: 'l', e2: 'r', exit: 'r', net: 'r' };
      }
      var v = !wide;
      var m = function (pt) { return 'M' + pt[0] + ' ' + pt[1]; };
      var d1 = m(P.you) + seg(P.you, P.e1, v) + seg(P.e1, P.exit, v) + seg(P.exit, P.net, v);
      var d2 = m(P.you) + seg(P.you, P.e2, v) + seg(P.e2, P.exit, v) + seg(P.exit, P.net, v);
      [b1, l1].forEach(function (p) { p.setAttribute('d', d1); });
      [b2, l2].forEach(function (p) { p.setAttribute('d', d2); });
      L1 = b1.getTotalLength(); L2 = b2.getTotalLength();
      T1 = table(b1, L1); T2 = table(b2, L2);
      at.e1 = len(m(P.you) + seg(P.you, P.e1, v));
      at.e2 = len(m(P.you) + seg(P.you, P.e2, v));
      at.x1 = at.e1 + len(m(P.e1) + seg(P.e1, P.exit, v));
      at.x2 = at.e2 + len(m(P.e2) + seg(P.e2, P.exit, v));
      for (var k in N) {
        N[k].style.transform = 'translate(' + f1(P[k][0]) + 'px,' + f1(P[k][1]) + 'px)';
        N[k].className = 'node lab-' + side[k];
      }
      state = {};
    }
    function set(name, cls, on) {
      var key = name + cls;
      if (state[key] === on) return;
      state[key] = on; N[name].classList.toggle(cls, on);
    }
    function update(p, r, top, now, e) {
      // одно сглаживание, а не два подряд: точка идёт по пути ровно, без рывка в середине
      var a = ss(.07, .4, p), fail = ss(.44, .5, p), b = ss(.55, .86, p);
      var d1 = a * L1, d2 = b * L2;
      var mo = ss(.35, .95, e);
      if (state.mo !== mo) { state.mo = mo; map.style.opacity = mo; }
      var q1 = ptAt(T1, d1), q2 = ptAt(T2, d2);
      var c1 = d1 < .5 ? -10 : (wide ? q1.x : q1.y), c2 = d2 < .5 ? -10 : (wide ? q2.x : q2.y);
      if (state.c1 !== c1) { state.c1 = c1; reveal(r1, r1in, c1); }
      if (state.c2 !== c2) { state.c2 = c2; reveal(r2, r2in, c2); }
      var o1 = 1 - fail * .86;
      if (state.o1 !== o1) { state.o1 = o1; r1.style.opacity = o1; }
      var dead = fail > .5;
      if (state.dead !== dead) { state.dead = dead; b1.classList.toggle('dead', dead); }
      set('you', 'lit', p > .07);
      set('e1', 'lit', d1 >= at.e1 - 2 && !dead);
      set('e1', 'dead', dead);
      set('exit', 'lit', (d1 >= at.x1 - 2 && !dead) || d2 >= at.x2 - 2);
      set('net', 'lit', (a > .995 && !dead) || b > .995);
      set('e2', 'lit', d2 >= at.e2 - 2);

      var say = p < .07 ? -1 : p < .44 ? (d1 < at.e1 + 8 ? 0 : 1) : p < .55 ? 2 : p < .88 ? 3 : 4;
      if (say !== sayOn) {
        for (var i = 0; i < says.length; i++) says[i].classList.toggle('on', i === say);
        sayOn = say;
      }

      // вход закрыли: сигнал гаснет там, где был, и снова рождается у «Ты» на втором пути
      var pt = p < .5 ? q1 : q2, o = p < .5 ? 1 - ss(.44, .47, p) : ss(.55, .59, p);
      return { x: r.left + pt.x, y: top + pt.y, r: 6, o: o, twin: twin, lx: pt.x, ly: pt.y };
    }
    return { el: el, stage: stage, measure: measure, update: update, travel: true };
  }

  /* ================= сцена 4: YouTube без рекламы, Gemini работает =================
     Точка сначала головка ролика: идёт по полосе, метки рекламных вставок гаснут перед ней.
     Потом перелетает в окно Gemini и становится кареткой: запрос печатается прокруткой,
     каретка едет плавно, буквы появляются следом, между текстом и точкой всегда воздух. */
  function watchScene(el) {
    var stage = $('.stage', el), A = $('.watch-a', el), B = $('.watch-b', el);
    var player = $('.player', el), bar = $('.pl-bar', el), fill = $('.pl-fill', el), marks = $$('.pl-bar s', el), tcur = $('.pl-cur', el);
    var gem = $('.gem', el), prompt = $('.prompt', el), line = $('.pr-line', el), ph = $('.pr-ph', el), ptext = $('.pr-text', el), twin = $('.twin', el);
    var TEXT = prompt.getAttribute('data-text') || '', DUR = 767;     // 12:47
    var sw = 0, sh = 0, g = { x0: 0, w: 1, y: 0, px: 0, py: 0, fs: 16 }, st = {}, shownN = -1, shownT = '', widths = [0];
    var mpos = marks.map(function (m) { return parseFloat(m.style.left) / 100; });
    var c2 = document.createElement('canvas').getContext('2d');
    // запрос лежит в поле целиком один раз, а печать открывает его шторкой цвета поля:
    // сдвиг шторки не трогает раскладку, буквы появляются целиком, по одной
    var mask = document.createElement('i'); mask.className = 'pr-mask';
    ptext.textContent = TEXT; line.appendChild(mask);

    function measure() {
      sw = stage.clientWidth; sh = stage.clientHeight;
      var sr = stage.getBoundingClientRect(), br = bar.getBoundingClientRect(), lr = line.getBoundingClientRect();
      // ширина каждого начала запроса считается один раз, в кадре только чтение из таблицы
      var cs = getComputedStyle(ptext);
      c2.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      widths = [];
      for (var i = 0; i <= TEXT.length; i++) widths.push(c2.measureText(TEXT.slice(0, i)).width);
      g = { x0: br.left - sr.left, w: br.width, y: br.top - sr.top + br.height / 2,
        px: lr.left - sr.left, py: lr.top - sr.top + lr.height / 2, fs: parseFloat(cs.fontSize) || 16 };
      st = {}; shownN = -1;
    }
    function wAt(nf) {
      var i = Math.floor(nf), k = nf - i;
      if (i >= widths.length - 1) return widths[widths.length - 1];
      return widths[i] + (widths[i + 1] - widths[i]) * k;
    }
    function set(k, v, fn) { if (st[k] !== v) { st[k] = v; fn(v); } }
    function update(p, r, top, now, e) {
      var f = ss(.06, .46, p);                                   // ход ролика
      var swp = ss(.5, .68, p);                                  // перелёт в окно Gemini
      var nf = TEXT.length * ss(.73, .95, p), n = Math.floor(nf + 1e-6);
      // тексты: A приходит вместе со сценой и уезжает вверх, B приходит снизу
      set('oA', ss(.55, 1, e) * (1 - ss(.44, .52, p)), function (v) { A.style.opacity = v; });
      set('tA', f1(lerp(22, -22, ss(0, .52, p))), function (v) { A.style.transform = 'translate3d(0,' + v + 'px,0)'; });
      set('oB', ss(.54, .62, p), function (v) { B.style.opacity = v; });
      set('tB', f1(lerp(22, 0, ss(.54, .66, p))), function (v) { B.style.transform = 'translate3d(0,' + v + 'px,0)'; });
      // полоса видна, пока сцена въезжает: точка загорается уже на ней
      set('pl', ss(.35, .8, e) * (1 - ss(.48, .54, p)), function (v) { player.style.opacity = v; });
      set('gm', ss(.5, .56, p), function (v) { gem.style.opacity = v; });
      // подсказка поля загорается, когда точка уже села в него (в полёте она проходила бы по буквам), и гаснет с первой буквой
      set('ph', ss(.67, .7, p) * (1 - ss(.72, .74, p)), function (v) { ph.style.opacity = v; });
      set('fill', f, function (v) { fill.style.transform = 'scaleX(' + v.toFixed(4) + ')'; });
      for (var i = 0; i < marks.length; i++) set('m' + i, 1 - ss(mpos[i] - .05, mpos[i] - .01, f), function (v) { marks[i].style.opacity = v; });
      var sec = Math.round(DUR * f), t = Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2);
      if (t !== shownT) { tcur.textContent = t; shownT = t; }
      if (n !== shownN) { mask.style.transform = 'translate3d(' + f1(widths[Math.min(n, widths.length - 1)]) + 'px,0,0)'; shownN = n; }
      // точка: головка ролика → каретка запроса
      var k = swp, cr = clamp(g.fs * .34, 5, 6.5), rr = lerp(7, cr, k);
      var hx = g.x0 + g.w * f, hy = g.y;
      var cx = g.px + wAt(nf) + Math.max(9, g.fs * .6) + cr, cy = g.py;
      var lx = lerp(hx, cx, k), ly = lerp(hy, cy, k);
      return { x: r.left + lx, y: top + ly, r: rr, o: 1, twin: twin, lx: lx, ly: ly };
    }
    return { el: el, stage: stage, measure: measure, update: update };
  }

  /* ================= сцена 6: проверка в масштабе =================
     Настоящий телефон со стенда: лента проверок бежит вверх, точка стоит на границе
     «проверено / в очереди» и отмечает каждую строку. Обе ленты двигает одна трансформация. */
  function checkScene(el) {
    var stage = $('.stage', el), feed = $('.feed', el), list = $('.feed-list', el), num = $('.ct-num', el), plus = $('.ct-plus', el), twin = $('.twin', el);
    var TOTAL = parseInt(num.textContent, 10) || 700, LINE = 28;
    // ожидание и готово: одна и та же лента в двух окнах, граница между ними и есть курсор
    var pend = document.createElement('div'), done = document.createElement('div');
    pend.className = 'feed-pend'; done.className = 'feed-done';
    var list2 = list.cloneNode(true);
    list.parentNode.insertBefore(pend, list); pend.appendChild(list); done.appendChild(list2); feed.appendChild(done);
    var n = list.children.length, g = { fx: 0, fy: 0, fh: 1, cur: 0 }, shown = -1, st = {};

    function measure() {
      var sr = stage.getBoundingClientRect(), fr = feed.getBoundingClientRect();
      g = { fx: fr.left - sr.left, fy: fr.top - sr.top, fh: fr.height, cur: Math.round(fr.height * .56) };
      done.style.height = g.cur + 'px';
      pend.style.top = g.cur + 'px';
      st = {};
    }
    function update(p, r, top) {
      var f = ss(.04, .9, p);
      var off = f * n * LINE;                                  // сколько строк ушло за курсор
      if (st.off !== off) {
        st.off = off;
        list2.style.transform = 'translate3d(0,' + f1(g.cur - off) + 'px,0)';
        list.style.transform = 'translate3d(0,' + f1(-off) + 'px,0)';
      }
      var c = Math.round(TOTAL * ss(.04, .82, p));
      if (c !== shown) { num.textContent = c; shown = c; }
      var pl = ss(.8, .86, p);
      if (st.pl !== pl) { st.pl = pl; plus.style.opacity = pl; }
      var lx = g.fx + 19, ly = g.fy + g.cur;
      return { x: r.left + lx, y: top + ly, r: 5, o: 1, twin: twin, lx: lx, ly: ly };
    }
    return { el: el, stage: stage, measure: measure, update: update, travel: true };
  }

  /* ================= спокойные разделы: сигнал ставит точку в конце заголовка ================= */
  function stopScene(el, travel) {
    var stop = $('.stop', el), lamp = stop && $('i', stop), m = null;
    if (!stop) return quietScene(el);
    function read() { m = lamp.getBoundingClientRect(); }
    function update() { return { x: m.left + m.width / 2, y: m.top + m.height / 2, r: m.width / 2, o: 1, twin: stop }; }
    return { el: el, read: read, update: update, flow: true, travel: travel };
  }

  /* ================= тариф: точка = выбранный срок ================= */
  function priceScene(el) {
    var btns = $$('.seg button', el), num = $('.pp-num', el), sum = $('.pt-sum', el), off = $('.pt-off', el);
    var cur = btns[0], anchor = null, shown = 249, tween = 0, jumped = false;
    function select(b, focus) {
      if (b === cur) return;
      cur.setAttribute('aria-checked', 'false'); cur.tabIndex = -1;
      b.setAttribute('aria-checked', 'true'); b.tabIndex = 0;
      if (focus) b.focus();
      cur = b; jumped = true;
      var to = +b.getAttribute('data-per'), from = shown, t0 = performance.now();
      sum.textContent = T.total(+b.getAttribute('data-total'), b.getAttribute('data-m'));
      off.textContent = b.getAttribute('data-off') || '';
      cancelAnimationFrame(tween);
      if (REDUCED) { num.textContent = to; shown = to; return; }
      (function step(now) {
        var k = clamp((now - t0) / 520), e = 1 - Math.pow(1 - k, 3);
        shown = Math.round(lerp(from, to, e));
        num.textContent = shown;
        if (k < 1) tween = requestAnimationFrame(step);
      })(t0);
      wake(900);
    }
    btns.forEach(function (b, i) {
      b.tabIndex = i === 0 ? 0 : -1;
      b.addEventListener('click', function () { select(b); });
      b.addEventListener('keydown', function (ev) {
        var d = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0;
        if (!d) return;
        ev.preventDefault();
        select(btns[(btns.indexOf(cur) + d + btns.length) % btns.length], true);
      });
    });
    function read() { anchor = $('.seg-dot', cur).getBoundingClientRect(); }
    function update() {
      var j = jumped; jumped = false;
      return { x: anchor.left + anchor.width / 2, y: anchor.top + anchor.height / 2, r: 3.5, o: 1, jump: j, twin: $('.seg-dot', cur) };
    }
    return { el: el, read: read, update: update, flow: true };
  }

  /* ================= финал: точка возвращается в знак ================= */
  function finalScene(el) {
    var mark = $('.final-mark svg', el), dotEl = $('.final-mark .twin-s', el), m = null;
    function read() { m = mark.getBoundingClientRect(); }
    function update() { return { x: m.left + m.width / 2, y: m.top + m.height * 39.5 / 80, r: 9 * m.height / 80, o: 1, twin: dotEl }; }
    return { el: el, read: read, update: update, flow: true };
  }

  function quietScene(el) { return { el: el, update: function () { return null; }, flow: true }; }

  /* ================= сигнал =================
     Точка одна и всегда едет вместе со страницей, а не поверх неё. Внутри сцены её несёт
     двойник в самой сцене, между сценами общий слой в координатах документа. Прокрутку им
     обоим даёт сам браузер, скрипт добавляет только собственное движение точки: поэтому на
     iPhone она не отстаёт от пальца и не догоняет его рывком. Перелёт между сценами привязан
     к прокрутке, а не ко времени: палец ведёт точку туда и обратно по одной и той же линии. */
  var sig = $('#signal'), R0 = 64;
  var cur = { el: null, kind: '' };
  var D = { x: 0, y: 0, o: 0, jx: 0, jy: 0, js: -1, init: false };
  function lampOf(el) {
    if (!el.__lamp) el.__lamp = el.classList.contains('stop') ? { on: $('i', el), off: $('b', el) } : { on: el, off: null };
    return el.__lamp;
  }
  function release() {
    var el = cur.el;
    if (!el) return;
    if (cur.kind === 'doc' || cur.kind === 'pos') put(el, 'opacity', '0');
    else { var l = lampOf(el); put(l.on, 'opacity', ''); if (l.off) put(l.off, 'opacity', ''); }
    if (cur.kind !== 'doc') el.classList.remove('twin-on');
    cur.el = null; cur.kind = '';
  }
  // носитель: doc (общий слой, координаты документа), pos (двойник в сцене, координаты сцены),
  // fix (элемент, который сам стоит на месте точки: точка в знаке, срок тарифа, точка заголовка)
  function put(el, prop, v) { var k = '__' + prop; if (el[k] !== v) { el[k] = v; el.style[prop] = v; } }
  function show(el, kind, px, py, r, o, docX, docY) {
    if (cur.el !== el) { release(); cur.el = el; cur.kind = kind; if (kind !== 'doc') el.classList.add('twin-on'); }
    var op = o < .004 ? '0' : String(+o.toFixed(3));
    if (kind === 'fix') {
      var l = lampOf(el);
      put(l.on, 'opacity', op);
      if (l.off) put(l.off, 'opacity', String(+(1 - op).toFixed(3)));
    } else {
      put(el, 'transform', 'translate3d(' + f1(px) + 'px,' + f1(py) + 'px,0) scale(' + (Math.max(0, r) / R0).toFixed(4) + ')');
      put(el, 'opacity', op);
    }
    D.x = docX; D.y = docY; D.o = o; D.init = true;
  }
  // доля перехода в сцену i: 0, пока её верх ниже 90 % окна, 1, когда поднялся к 10 %
  // (или так высоко, как страница вообще даёт докрутить: финал короче экрана)
  function into(i, r, maxDown) {
    var s = scenes[i];
    if (s.pin) return r.top <= .5 ? 1 : 0;
    var a = H * .9, b = Math.max(H * .1, r.top - maxDown);
    if (b > a - H * .3) b = a - H * .3;
    return clamp((a - r.top) / (a - b));
  }
  function place(c, nx, w, tg, sy, dt) {
    var A = tg[c], B = nx >= 0 ? tg[nx] : null;
    var va = !!(A && A.o > .02), vb = !!(B && B.o > .02);
    // перелёт между сценами: точка идёт от цели уходящей сцены к цели входящей, доля пути = доля прокрутки
    if (nx >= 0 && scenes[nx].travel && va && vb) {
      var e = inout(w), x = lerp(A.x, B.x, e), y = lerp(A.y, B.y, e) + sy;
      D.jx = D.jy = 0;
      show(sig, 'doc', x, y, lerp(A.r, B.r, e), lerp(A.o, B.o, e), x, y);
      return false;
    }
    // иначе точка в одной сцене; на стыке без перелёта она гаснет в старой и загорается в новой
    var t = null, o = 0, who = c;
    if (nx < 0) { if (va) { t = A; o = A.o; } }
    else if (w < .5) { if (va) { t = A; o = A.o * (1 - ss(0, .5, w)); } }
    else if (vb) { t = B; o = B.o * ss(.5, 1, w); who = nx; }
    if (!t) { release(); D.o = 0; D.jx = D.jy = 0; return false; }
    var tx = t.x, ty = t.y + sy;
    // скачок цели внутри сцены (выбор срока): перелёт к новой цели за ~0,2 с
    if (t.jump && D.init && D.o > .05) { D.jx = D.x - tx; D.jy = D.y - ty; D.js = who; }
    if (D.js !== who) D.jx = D.jy = 0;
    if (D.jx || D.jy) {
      var k = 1 - Math.exp(-dt / .16);
      D.jx -= D.jx * k; D.jy -= D.jy * k;
      if (Math.abs(D.jx) < .4 && Math.abs(D.jy) < .4) D.jx = D.jy = 0;
    }
    if (D.jx || D.jy) { show(sig, 'doc', tx + D.jx, ty + D.jy, t.r, o, tx + D.jx, ty + D.jy); return true; }
    if (t.twin && t.lx !== undefined) show(t.twin, 'pos', t.lx, t.ly, t.r, o, tx, ty);
    else if (t.twin) show(t.twin, 'fix', 0, 0, t.r, o, tx, ty);
    else show(sig, 'doc', tx, ty, t.r, o, tx, ty);
    return false;
  }

  /* ================= цикл =================
     Прогресс сцены не прыгает за пальцем, а догоняет его за ~0,15 с: рваные шаги прокрутки
     и пропущенные кадры сглаживаются, анимация идёт ровно, как на записи. */
  var TAU = .16, MAXLAG = .12;
  var raf = 0, last = 0, awakeUntil = 0;
  function wake(ms) {
    var now = performance.now();
    awakeUntil = Math.max(awakeUntil, now + (ms || 500));
    if (!raf) { last = now; raf = requestAnimationFrame(frame); }
  }
  function frame(now) {
    raf = 0;
    var dt = clamp((now - last) / 1000, .001, .05);
    last = now;
    var live = false, smoothing = false;
    var rects = [], tg = [];
    var i, s, r;
    // фаза чтения: вся геометрия до первой записи стилей
    var sy = window.scrollY, maxDown = Math.max(0, docH - H - sy);
    for (i = 0; i < scenes.length; i++) {
      s = scenes[i];
      r = s.el.getBoundingClientRect();
      rects.push(r);
      s.near = r.bottom > -H * .3 && r.top < H * 1.3;
    }
    // чья точка: последняя сцена, в которую переход уже закончился, и следующая, если переход в неё идёт
    var c = 0, nx = -1, w = 0;
    for (i = 1; i < scenes.length; i++) {
      var wi = into(i, rects[i], maxDown);
      if (wi <= 0) break;
      if (wi >= 1) { c = i; continue; }
      nx = i; w = wi; break;
    }
    for (i = 0; i < scenes.length; i++) {
      s = scenes[i];
      s.hot = i === c || i === nx;
      if (s.near && s.read && (s.hot || !s.flow)) s.read(rects[i]);
    }
    // фаза записи
    for (i = 0; i < scenes.length; i++) {
      s = scenes[i]; r = rects[i]; tg.push(null);
      if (!s.near) { s.sm = false; continue; }
      var t, top = 0;
      if (s.flow) {
        // спокойной сцене нечего двигать, кроме точки: считается, только когда точка у неё
        t = s.hot ? s.update(0, r, 0, now) : null;
      } else {
        var stageH = s.stageH;
        var p = clamp(-r.top / Math.max(1, r.height - stageH));
        var e = clamp((stageH - r.top) / stageH);
        if (!s.sm) { s.sp = p; s.se = e; s.sm = true; }
        else {
          // сцена не прилипла (едет сама): догоняем быстро, чтобы она уезжала уже в конечном виде
          var kk = 1 - Math.exp(-dt / (p <= 0 || p >= 1 ? .05 : TAU));
          s.sp += (p - s.sp) * kk; s.se += (e - s.se) * kk;
          if (s.sp < p - MAXLAG) s.sp = p - MAXLAG; else if (s.sp > p + MAXLAG) s.sp = p + MAXLAG;
          if (Math.abs(p - s.sp) < 2e-4) s.sp = p;
          if (Math.abs(e - s.se) < 2e-4) s.se = e;
          if (s.sp !== p || s.se !== e) smoothing = true;
        }
        top = Math.min(Math.max(r.top, 0), r.bottom - stageH);
        t = s.update(s.sp, r, top, now, s.se, p);
        if (s.live && r.top < H && r.bottom > 0) live = true;
      }
      tg[i] = t || null;
    }
    var moving = place(c, nx, w, tg, sy, dt);
    var solid = sy > 24;
    if (solid !== navSolid) { nav.classList.toggle('solid', solid); navSolid = solid; }
    if (moving || live || smoothing || now < awakeUntil) raf = requestAnimationFrame(frame);
  }

  // На iPhone панель Safari при прокрутке сворачивается и шлёт resize. Высота сцен задана
  // через lvh и от этого не меняется, поэтому полный пересчёт делается только при настоящей смене
  // размеров; иначе он попадает ровно на начало прокрутки и даёт рывок.
  var sizeKey = '', docH = 0;
  function measureAll(force) {
    W = window.innerWidth; H = window.innerHeight;
    docH = root.scrollHeight;
    var probe = scenes.length && scenes[0].stage ? scenes[0].stage.offsetHeight : H;
    var key = W + 'x' + probe;
    if (force !== true && key === sizeKey) { wake(300); return; }
    sizeKey = key;
    for (var i = 0; i < scenes.length; i++) {
      var s = scenes[i];
      if (s.stage) s.stageH = s.stage.offsetHeight;
      if (s.measure) s.measure();
    }
    wake(600);
  }
  var mq = 0;
  function measureSoon() { if (!mq) mq = requestAnimationFrame(function () { mq = 0; measureAll(true); }); }

  var nav = $('#nav'), navSolid = null;
  var MAKERS = { hero: heroScene, noise: noiseScene, tower: towerScene, watch: watchScene, route: routeScene, check: checkScene,
    all: function (el) { return stopScene(el, true); }, price: priceScene, steps: stopScene, faq: stopScene, final: finalScene };

  if (!REDUCED) {
    $$('[data-scene]').forEach(function (el) {
      var make = MAKERS[el.getAttribute('data-scene')] || quietScene;
      scenes.push(make(el));
    });
    measureAll(true);
    window.addEventListener('scroll', function () { wake(450); }, { passive: true });
    var rt = 0;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(measureAll, 60); wake(300); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { measureAll(true); }, 250); });
    if (document.fonts) {
      if (document.fonts.ready) document.fonts.ready.then(measureSoon);
      if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', measureSoon);
    }
    window.addEventListener('load', function () { measureAll(true); });
    document.addEventListener('toggle', measureSoon, true);
    // любой блок, от которого считается раскладка, поменял размер (шрифт, масштаб, перенос строки):
    // пересчитать, подписи схемы не должны наезжать на заголовок ни при каком порядке загрузки
    if ('ResizeObserver' in window) {
      var ro = new ResizeObserver(measureSoon);
      $$('.hero-slot, .noise-a, .noise-b, .noise-sub, .watch-a, .watch-b, .player, .prompt, .route-head, .route-say, .check-head, .phone').forEach(function (n) { ro.observe(n); });
    }
  } else {
    var pr = $('[data-scene="price"]');
    if (pr) priceScene(pr);
    var onScrollNav = function () { nav.classList.toggle('solid', window.scrollY > 24); };
    window.addEventListener('scroll', onScrollNav, { passive: true });
    onScrollNav();
  }

  /* ================= появление блоков ================= */
  var reveals = $$('.reveal');
  if (REDUCED || !('IntersectionObserver' in window)) {
    reveals.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { threshold: .15, rootMargin: '0px 0px -6% 0px' });
    reveals.forEach(function (el) { io.observe(el); });
  }

  /* ================= шторка выбора пути ================= */
  var pick = $('#pick'), scrim = $('#pick-scrim'), lastFocus = null;
  function setPick(open) {
    if (!pick) return;
    if (open) {
      lastFocus = document.activeElement;
      pick.hidden = false; scrim.hidden = false;
      requestAnimationFrame(function () { requestAnimationFrame(function () { pick.classList.add('open'); scrim.classList.add('open'); }); });
      document.body.style.overflow = 'hidden';
      setTimeout(function () { var f = $('.pick-opt', pick); if (f) f.focus({ preventScroll: true }); }, 60);
    } else {
      pick.classList.remove('open'); scrim.classList.remove('open');
      document.body.style.overflow = '';
      setTimeout(function () { if (!pick.classList.contains('open')) { pick.hidden = true; scrim.hidden = true; } }, 420);
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }
  }
  $$('[data-cta]').forEach(function (b) { b.addEventListener('click', function (ev) { ev.preventDefault(); setPick(true); }); });
  if (scrim) scrim.addEventListener('click', function () { setPick(false); });
  var px = $('#pick-close'); if (px) px.addEventListener('click', function () { setPick(false); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && pick && pick.classList.contains('open')) setPick(false); });
})();

/* ================= язык: предложение, никогда не редирект =================
   Пришедший на русскую страницу не должен оказаться на английской без своего клика:
   только плашка, выбор запоминается и больше не спрашивается. */
(function () {
  var KEY = 'noir_lang';
  var here = (document.documentElement.getAttribute('lang') || 'ru').slice(0, 2);
  var other = here === 'ru' ? 'en' : 'ru';
  function remember(lang) { try { localStorage.setItem(KEY, lang); } catch (e) {} }
  function chosen() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  document.querySelectorAll('[data-lang-to]').forEach(function (a) {
    a.addEventListener('click', function () { remember(a.getAttribute('data-lang-to')); });
  });
  if (chosen()) return;
  var prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
  var wants = String(prefs[0] || '').slice(0, 2).toLowerCase();
  if (!wants || wants === here) return;
  if (here === 'en' && wants !== 'ru') return;
  var COPY = {
    en: { title: 'This page is available in English', sub: 'Same site, English copy.', go: 'Read in English', close: 'Dismiss', href: '/en/' },
    ru: { title: 'Есть русская версия', sub: 'Тот же сайт, русский текст.', go: 'Читать по-русски', close: 'Закрыть', href: '/' }
  }[other];
  var pair = document.querySelector('[data-lang-to="' + other + '"]');
  if (pair && pair.getAttribute('href')) COPY.href = pair.getAttribute('href');
  var bar = document.createElement('div');
  bar.className = 'langbar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', COPY.title);
  bar.innerHTML = '<div class="langbar-tx"><b></b><i></i><a class="langbar-go"></a></div><button class="langbar-x" type="button"></button>';
  bar.querySelector('b').textContent = COPY.title;
  bar.querySelector('i').textContent = COPY.sub;
  var go = bar.querySelector('.langbar-go');
  go.textContent = COPY.go; go.href = COPY.href; go.hreflang = other; go.setAttribute('data-lang-to', other);
  var x = bar.querySelector('.langbar-x');
  x.textContent = '×'; x.setAttribute('aria-label', COPY.close);
  document.body.appendChild(bar);
  go.addEventListener('click', function () { remember(other); });
  x.addEventListener('click', function () { remember(here); bar.classList.remove('in'); setTimeout(function () { bar.remove(); }, 450); });
  setTimeout(function () { requestAnimationFrame(function () { bar.classList.add('in'); }); }, 1400);
})();
