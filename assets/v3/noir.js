/* Noir — лендинг v3 «Simplify».
 *
 * Одна красная точка на кадр — главное правило бренда — стало сюжетом страницы:
 * точка-сигнал (#signal) одна на весь сайт, и прокрутка водит её по сценам.
 * Знак n → вход в тоннель → сквозь шум → в огонь вышки → по схеме с отказом входа →
 * по кругу проверки → индикатор тарифа → обратно в знак.
 *
 * Каждая сцена: measure() на ресайз, read(rect) — только чтение геометрии,
 * update(p, rect, now) — только запись стилей; возвращает цель точки {x, y, r, o}
 * в координатах окна или null. Точкой владеет сцена, через которую проходит
 * середина экрана. Смена владельца или скачок цели превращаются в смещение,
 * которое гаснет за ~0,2 с: точка перелетает, а не телепортируется.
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

  /* ================= сцена 1: знак → тоннель ================= */
  function heroScene(el) {
    var stage = $('.stage', el), svg = $('.hero-svg', el);
    var veil = $('.hero-veil', el), npath = $('.hero-n', el);
    var photo = $('.hero-photo', el), img = $('img', photo), shade = $('.hero-shade', el);
    var slot = $('.hero-slot', el), fade = $$('.h1, .lead, .cta-row', el);
    var IW = 1536, IH = 1024, LX = .4999, LY = .6031;          // красный огонь в конце тоннеля
    var sw = 0, sh = 0, rest = { x: 0, y: 0, u: 1 }, cover = 1, svgOn = true, ready = false;

    function measure() {
      sw = stage.clientWidth; sh = stage.clientHeight;
      svg.setAttribute('viewBox', '0 0 ' + sw + ' ' + sh);
      var sr = stage.getBoundingClientRect(), r = slot.getBoundingClientRect();
      rest = { x: r.left - sr.left + r.width / 2, y: r.top - sr.top + r.height * 39.5 / 80, u: r.height / 80 };
      cover = Math.max(sw / IW, sh / IH);
      img.style.width = f1(IW * cover) + 'px';
      img.style.height = f1(IH * cover) + 'px';
    }

    function update(p, r, top) {
      var z = inout(ss(.03, .62, p));
      var Smax = Math.max(sw, sh) / (18 * rest.u) * 2.6;
      var S = Math.exp(Math.log(Smax) * z);
      var k = rest.u * S;
      var cx = lerp(rest.x, sw / 2, z), cy = lerp(rest.y, sh / 2, z);
      function X(x) { return f1(cx + (x - 35) * k); }
      function Y(y) { return f1(cy + (y - 39.5) * k); }

      var show = z < .996;
      if (show !== svgOn) { svg.style.display = show ? '' : 'none'; svgOn = show; }
      if (show) {
        var a35 = f1(35 * k), a18 = f1(18 * k);
        npath.setAttribute('d', 'M' + X(0) + ' ' + Y(80) + 'V' + Y(0) + 'H' + X(35) +
          'A' + a35 + ' ' + a35 + ' 0 0 1 ' + X(70) + ' ' + Y(35) + 'V' + Y(80) + 'H' + X(53) + 'V' + Y(35) +
          'A' + a18 + ' ' + a18 + ' 0 0 0 ' + X(17) + ' ' + Y(35) + 'V' + Y(80) + 'Z');
        veil.setAttribute('d', 'M-2 -2H' + (sw + 2) + 'V' + (sh + 2) + 'H-2Z M' + X(17) + ' ' + Y(80) + 'V' + Y(35) +
          'A' + a18 + ' ' + a18 + ' 0 0 1 ' + X(53) + ' ' + Y(35) + 'V' + Y(80) + 'Z');
      }

      // тоннель за аркой: огонь в конце тоннеля всегда под точкой, камера едет внутрь
      var kz = lerp(.62, 1.45, ss(.03, .5, p)) + .38 * ss(.5, 1, p);
      photo.style.opacity = ss(.05, .3, p);
      img.style.transform = 'translate3d(' + f1(cx - LX * IW * cover * kz) + 'px,' + f1(cy - LY * IH * cover * kz) + 'px,0) scale(' + kz.toFixed(4) + ')';
      shade.style.opacity = ss(.74, .97, p);

      var co = 1 - ss(0, .1, p), cyo = -40 * ss(0, .16, p);
      for (var i = 0; i < fade.length; i++) {
        fade[i].style.opacity = co;
        fade[i].style.transform = 'translateY(' + f1(cyo * (1 + i * .35)) + 'px)';
        fade[i].style.pointerEvents = co < .2 ? 'none' : '';
      }

      if (!ready) { ready = true; root.classList.add('hero-ready'); }
      // в конце сцены экран чёрный: точка остаётся в центре окна, пока сцена уезжает
      return { x: r.left + cx, y: (p >= 1 ? 0 : top) + cy, r: lerp(9 * rest.u, 6, ss(.02, .42, p)), o: 1, glide: .12 };
    }
    return { el: el, stage: stage, measure: measure, update: update };
  }

  /* ================= сцена 2: шум → сигнал ================= */
  function noiseScene(el) {
    var stage = $('.stage', el), field = $('.noise-field', el);
    var A = $('.noise-a', el), B = $('.noise-b', el), sub = $('.noise-sub', el);
    var WORDS = ['блокировка', 'белый список', 'замедление', '403 Forbidden', 'ERR_CONNECTION_RESET', 'таймаут', 'ТСПУ', 'DPI',
      'нет сети', 'шатдаун', 'RST', 'сайт недоступен', 'VPN отключён', 'packet loss', 'фильтр', 'ERR_TIMED_OUT',
      'ошибка соединения', '503', '0 Мбит/с', 'соединение сброшено', 'SNI', 'throttling', 'WireGuard ✕', 'OpenVPN ✕',
      'доступ ограничен', 'handshake failed', 'no route to host', 'ERR_QUIC_PROTOCOL_ERROR', '1 Кбит/с', 'отказано'];
    var items = [], sw = 0, sh = 0, small = null, bandA = { t: 0, b: 0 }, bandS = { t: 0, b: 0 };

    function build() {
      var seed = 11;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      field.textContent = '';
      items = [];
      var n = small ? 26 : 46;
      for (var i = 0; i < n; i++) {
        var s = document.createElement('span');
        var d = .3 + rnd() * .95;
        s.textContent = WORDS[i % WORDS.length];
        s.style.fontSize = Math.round((small ? 10 : 11) + d * (small ? 11 : 16)) + 'px';
        field.appendChild(s);
        items.push({ el: s, u: rnd() * 1.7 - .35, v: .05 + rnd() * .9, d: d, a: .16 + d * .5, ph: rnd() * 6.283, w: 0, h: 0 });
      }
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
      } else if (items.length && items[0].el.style.opacity !== '0') {
        for (var j = 0; j < items.length; j++) items[j].el.style.opacity = '0';
      }
      A.style.opacity = oA;
      A.style.transform = 'translateY(' + f1(lerp(26, -26, ss(.07, .42, p))) + 'px)';
      B.style.opacity = oB;
      B.style.transform = 'translateY(' + f1(lerp(26, 0, ss(.44, .6, p))) + 'px)';
      sub.style.opacity = oS;
      sub.style.transform = 'translateY(' + f1(lerp(18, 0, ss(.6, .76, p))) + 'px)';
      // пока сцена не прилипла, точка держится центра окна: переход из знака без рывка
      return { x: r.left + cx, y: (r.top > 0 ? 0 : top) + cy, r: 6, o: 1 };
    }
    return { el: el, stage: stage, measure: measure, update: update, live: true };
  }

  /* ================= сцена 3: белые списки, вышка ================= */
  function towerScene(el) {
    var stage = $('.stage', el), img = $('.tower-photo img', el), ping = $('.tower-ping', el), copy = $('.tower-copy', el);
    var sw = 0, sh = 0, light = { x: 0, y: 0 };
    var portraitQ = window.matchMedia('(orientation: portrait)');

    function measure() {
      sw = stage.clientWidth; sh = stage.clientHeight;
      var v = portraitQ.matches;
      var iw = v ? 1024 : 1672, ih = v ? 1536 : 941, lx = v ? .6633 : .8128, ly = v ? .2949 : .0921;
      var c = Math.max(sw / iw, sh / ih), dw = iw * c, dh = ih * c;
      light = { x: (sw - dw) / 2 + lx * dw, y: (sh - dh) / 2 + ly * dh };
    }
    function update(p, r, top) {
      var e = clamp((sh - (r.top)) / sh);              // въезд: 0 — сцена у нижнего края, 1 — прилипла
      var s = lerp(1.16, 1, ss(0, 1, (e + p) / 2));
      img.style.transform = 'scale(' + s.toFixed(4) + ')';
      var lx = sw / 2 + (light.x - sw / 2) * s, ly = sh / 2 + (light.y - sh / 2) * s;
      ping.style.opacity = ss(.82, 1, e) * (1 - ss(.9, 1, p));
      ping.style.transform = 'translate3d(' + f1(lx) + 'px,' + f1(ly) + 'px,0)';
      copy.style.opacity = ss(.06, .26, p);
      copy.style.transform = 'translateY(' + f1(lerp(34, 0, ss(.06, .32, p))) + 'px)';
      return { x: r.left + lx, y: top + ly, r: lerp(6, 3.2, ss(.5, .95, e)), o: 1 - ss(.62, .96, e), glide: .2 };
    }
    return { el: el, stage: stage, measure: measure, update: update };
  }

  /* ================= сцена 4: как устроено ================= */
  function routeScene(el) {
    var stage = $('.stage', el), svg = $('.route-svg', el);
    var b1 = $('.rt-p1', el), b2 = $('.rt-p2', el), l1 = $('.rt-l1', el), l2 = $('.rt-l2', el);
    var N = {}; $$('.node', el).forEach(function (n) { N[n.getAttribute('data-node')] = n; });
    var says = $$('.route-say p', el);
    var sw = 0, sh = 0, P = null, L1 = 1, L2 = 1, at = {}, state = {}, sayOn = -1;

    function seg(a, b, vertical) {
      if (vertical) { var my = (a[1] + b[1]) / 2; return 'C' + a[0] + ' ' + my + ' ' + b[0] + ' ' + my + ' ' + b[0] + ' ' + b[1]; }
      var mx = (a[0] + b[0]) / 2; return 'C' + mx + ' ' + a[1] + ' ' + mx + ' ' + b[1] + ' ' + b[0] + ' ' + b[1];
    }
    function len(d) {
      var t = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      t.setAttribute('d', d); svg.appendChild(t);
      var l = t.getTotalLength(); svg.removeChild(t); return l;
    }
    function measure() {
      sw = stage.clientWidth; sh = stage.clientHeight;
      svg.setAttribute('viewBox', '0 0 ' + sw + ' ' + sh);
      var wide = sw >= 860 && sw / sh > 1.05;
      if (wide) {
        var x0 = sw * .1, x1 = sw * .9, ym = sh * .6, dy = Math.min(sh * .14, 120);
        P = { you: [x0, ym], e1: [lerp(x0, x1, .34), ym - dy], e2: [lerp(x0, x1, .34), ym + dy], exit: [lerp(x0, x1, .68), ym], net: [x1, ym] };
      } else {
        var head = $('.route-head', el).getBoundingClientRect(), sr = stage.getBoundingClientRect();
        var y0 = head.bottom - sr.top + Math.max(50, sh * .07), y1 = sh - Math.max(180, sh * .235);
        var cx = sw / 2, dx = Math.min(sw * .26, 128);
        P = { you: [cx, y0], e1: [cx - dx, lerp(y0, y1, .34)], e2: [cx + dx, lerp(y0, y1, .34)], exit: [cx, lerp(y0, y1, .68)], net: [cx, y1] };
      }
      var v = !wide;
      var m = function (pt) { return 'M' + pt[0] + ' ' + pt[1]; };
      var d1 = m(P.you) + seg(P.you, P.e1, v) + seg(P.e1, P.exit, v) + seg(P.exit, P.net, v);
      var d2 = m(P.you) + seg(P.you, P.e2, v) + seg(P.e2, P.exit, v) + seg(P.exit, P.net, v);
      [b1, l1].forEach(function (p) { p.setAttribute('d', d1); });
      [b2, l2].forEach(function (p) { p.setAttribute('d', d2); });
      L1 = b1.getTotalLength(); L2 = b2.getTotalLength();
      at.e1 = len(m(P.you) + seg(P.you, P.e1, v));
      at.e2 = len(m(P.you) + seg(P.you, P.e2, v));
      at.x1 = at.e1 + len(m(P.e1) + seg(P.e1, P.exit, v));
      at.x2 = at.e2 + len(m(P.e2) + seg(P.e2, P.exit, v));
      l1.style.strokeDasharray = L1 + ' ' + L1;
      l2.style.strokeDasharray = L2 + ' ' + L2;
      var side = wide ? { you: 'b', e1: 't', e2: 'b', exit: 'b', net: 'b' } : { you: 'r', e1: 'l', e2: 'r', exit: 'r', net: 'r' };
      for (var k in N) {
        N[k].style.transform = 'translate(' + f1(P[k][0]) + 'px,' + f1(P[k][1]) + 'px)';
        N[k].className = 'node lab-' + side[k];
        state = {};
      }
    }
    function set(name, cls, on) {
      var key = name + cls;
      if (state[key] === on) return;
      state[key] = on; N[name].classList.toggle(cls, on);
    }
    function update(p, r, top) {
      var e = clamp((sh - r.top) / sh);
      var a = inout(ss(.07, .4, p)), fail = ss(.44, .5, p), b = inout(ss(.55, .86, p));
      var d1 = a * L1, d2 = b * L2;
      var nodesO = ss(.35, .95, e);
      for (var k in N) N[k].style.opacity = nodesO;
      b1.style.opacity = b2.style.opacity = nodesO;
      l1.style.strokeDashoffset = L1 - d1;
      l1.style.opacity = 1 - fail * .86;
      l2.style.strokeDashoffset = L2 - d2;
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
      var pt, o = 1;
      if (p < .44) pt = b1.getPointAtLength(d1);
      else if (p < .55) { pt = b1.getPointAtLength(d1); o = 0; }
      else pt = b2.getPointAtLength(d2);
      return { x: r.left + pt.x, y: top + pt.y, r: 6, o: o * ss(.5, .9, e), glide: .22 };
    }
    return { el: el, stage: stage, measure: measure, update: update };
  }

  /* ================= сцена 5: каждые 15 минут ================= */
  function checkScene(el) {
    var stage = $('.stage', el), ring = $('.check-ring', el), lit = $('.ck-lit', el), tEl = $('.ck-t', el);
    var C = 2 * Math.PI * 92, box = { x: 0, y: 0, R: 0 }, txt = '', done = null;
    lit.style.strokeDasharray = C + ' ' + C;
    function measure() {
      var sr = stage.getBoundingClientRect(), rr = ring.getBoundingClientRect();
      box = { x: rr.left - sr.left + rr.width / 2, y: rr.top - sr.top + rr.height / 2, R: rr.width / 2 * 92 / 100 };
    }
    function update(p, r, top) {
      var f = ss(.1, .84, p);
      lit.style.strokeDashoffset = C * (1 - f);
      var left = Math.round(900 * (1 - f));
      var s = f >= 1 ? '✓' : ('0' + Math.floor(left / 60)).slice(-2) + ':' + ('0' + left % 60).slice(-2);
      if (s !== txt) { tEl.textContent = s; txt = s; }
      var d = f >= 1;
      if (d !== done) { ring.classList.toggle('done', d); done = d; }
      var th = -Math.PI / 2 + 2 * Math.PI * f;
      return { x: r.left + box.x + box.R * Math.cos(th), y: top + box.y + box.R * Math.sin(th), r: 6, o: 1, glide: .22 };
    }
    return { el: el, stage: stage, measure: measure, update: update };
  }

  /* ================= тариф: точка = выбранный срок ================= */
  function priceScene(el) {
    var btns = $$('.seg button', el), num = $('.pp-num', el), sum = $('.pt-sum', el), off = $('.pt-off', el);
    var WORD = { 1: 'за месяц', 3: 'за 3 месяца', 6: 'за 6 месяцев', 12: 'за год' };
    var cur = btns[0], anchor = null, shown = 249, tween = 0, jumped = false;

    function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function select(b, focus) {
      if (b === cur) return;
      cur.setAttribute('aria-checked', 'false'); cur.tabIndex = -1;
      b.setAttribute('aria-checked', 'true'); b.tabIndex = 0;
      if (focus) b.focus();
      cur = b; jumped = true;
      var to = +b.getAttribute('data-per'), from = shown, t0 = performance.now();
      sum.textContent = fmt(+b.getAttribute('data-total')) + ' ₽ ' + WORD[b.getAttribute('data-m')];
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
      return { x: anchor.left + anchor.width / 2, y: anchor.top + anchor.height / 2, r: 3.6, o: 1, glide: .16, jump: j };
    }
    return { el: el, read: read, update: update, flow: true };
  }

  /* ================= финал: точка возвращается в знак ================= */
  function finalScene(el) {
    var mark = $('.final-mark svg', el), m = null;
    function read() { m = mark.getBoundingClientRect(); }
    function update() { return { x: m.left + m.width / 2, y: m.top + m.height * 39.5 / 80, r: 9 * m.height / 80, o: 1, glide: .3 }; }
    return { el: el, read: read, update: update, flow: true, last: true };
  }

  function quietScene(el) { return { el: el, update: function () { return null; }, flow: true }; }

  /* ================= сигнал ================= */
  var sig = $('#signal'), R0 = 64;
  var S = { x: -300, y: -300, r: 0, o: 0, ox: 0, oy: 0, px: 0, py: 0, owner: null, init: false };
  function drive(owner, t, dt) {
    if (t) {
      var to = t.o === undefined ? 1 : t.o;
      if (!S.init || S.o < .02) {
        S.ox = S.oy = 0; S.init = true;
        if (S.o < .02) S.r = t.r * .35;
      } else if (owner !== S.owner || t.jump) {
        // перелёт только при смене сцены или явном скачке (выбор срока): внутри сцены точка
        // держится цели без запаздывания, даже на быстрой прокрутке
        S.ox = S.x - t.x; S.oy = S.y - t.y;
      }
      S.px = t.x; S.py = t.y;
      var k = 1 - Math.exp(-dt / (t.glide || .16));
      S.ox -= S.ox * k; S.oy -= S.oy * k;
      if (Math.abs(S.ox) < .1) S.ox = 0;
      if (Math.abs(S.oy) < .1) S.oy = 0;
      S.x = t.x + S.ox; S.y = t.y + S.oy;
      S.r += (t.r - S.r) * (1 - Math.exp(-dt / .14));
      S.o += (to - S.o) * (1 - Math.exp(-dt / .1));
      S.tr = t.r; S.to = to;
    } else {
      S.o += (0 - S.o) * (1 - Math.exp(-dt / .1));
      S.to = 0;
    }
    S.owner = owner;
    sig.style.transform = 'translate3d(' + f1(S.x) + 'px,' + f1(S.y) + 'px,0) scale(' + (Math.max(0, S.r) / R0).toFixed(4) + ')';
    sig.style.opacity = S.o < .004 ? 0 : S.o.toFixed(3);
    return S.ox !== 0 || S.oy !== 0 || Math.abs((S.tr || 0) - S.r) > .05 || Math.abs((S.to || 0) - S.o) > .004;
  }

  /* ================= цикл ================= */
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
    var mid = H * .5, owner = null, target = null, live = false;
    var rects = [];
    var i, s, r;
    // фаза чтения: вся геометрия до первой записи стилей
    for (i = 0; i < scenes.length; i++) {
      s = scenes[i];
      r = s.el.getBoundingClientRect();
      rects.push(r);
      s.near = r.bottom > -H * .3 && r.top < H * 1.3;
      if (s.near && s.read) s.read(r);
    }
    // фаза записи
    for (i = 0; i < scenes.length; i++) {
      s = scenes[i]; r = rects[i];
      if (!s.near) continue;
      var t, top = 0;
      if (s.flow) {
        t = s.update(0, r, 0, now);
      } else {
        var stageH = s.stageH;
        var p = clamp(-r.top / Math.max(1, r.height - stageH));
        top = Math.min(Math.max(r.top, 0), r.bottom - stageH);
        t = s.update(p, r, top, now);
        if (s.live && r.top < H && r.bottom > 0) live = true;
      }
      // финал забирает точку, как только въезжает в окно: знак появляется уже с сигналом внутри
      var holds = s.last ? r.top < H : (r.top <= mid && r.bottom > mid);
      if (holds) { owner = s; target = t; }
    }
    var moving = drive(owner, target, dt);
    nav.classList.toggle('solid', window.scrollY > 24);
    if (moving || live || now < awakeUntil) raf = requestAnimationFrame(frame);
  }

  function measureAll() {
    W = window.innerWidth; H = window.innerHeight;
    for (var i = 0; i < scenes.length; i++) {
      var s = scenes[i];
      if (s.stage) s.stageH = s.stage.offsetHeight;
      if (s.measure) s.measure();
    }
    wake(600);
  }

  var nav = $('#nav');
  var MAKERS = { hero: heroScene, noise: noiseScene, tower: towerScene, route: routeScene, check: checkScene, price: priceScene, final: finalScene };

  if (!REDUCED) {
    $$('[data-scene]').forEach(function (el) {
      var make = MAKERS[el.getAttribute('data-scene')] || quietScene;
      scenes.push(make(el));
    });
    measureAll();
    window.addEventListener('scroll', function () { wake(450); }, { passive: true });
    var rt = 0;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(measureAll, 60); wake(300); });
    window.addEventListener('orientationchange', function () { setTimeout(measureAll, 250); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureAll);
    window.addEventListener('load', measureAll);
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
