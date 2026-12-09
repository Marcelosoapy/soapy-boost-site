// Soapy Boost — efeitos do site novo (menu, aparecer ao rolar, bolhas)
(function () {
  // menu no celular
  var mb = document.querySelector('.menu-btn'), nav = document.querySelector('.nav');
  if (mb && nav) mb.addEventListener('click', function () {
    var o = nav.classList.toggle('open'); mb.setAttribute('aria-expanded', o ? 'true' : 'false');
  });

  // aparecer ao rolar
  var els = document.querySelectorAll('.rv');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    Array.prototype.forEach.call(els, function (el) { io.observe(el); });
  } else Array.prototype.forEach.call(els, function (el) { el.classList.add('in'); });

  // bolhas de sabão (limpeza)
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  Array.prototype.forEach.call(document.querySelectorAll('canvas[data-bubbles]'), function (cv) {
    var ctx = cv.getContext('2d'), W, H, dpr = Math.min(2, window.devicePixelRatio || 1), bs = [], run = false;
    function size() { W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    function nb(y) { var r = 10 + Math.random() * 34; return { x: Math.random() * W, y: y == null ? H + r : y, r: r, v: 0.25 + Math.random() * 0.6, w: Math.random() * 6.28, dust: Math.random() < 0.35 }; }
    size(); for (var i = 0; i < 16; i++) bs.push(nb(Math.random() * H));
    setTimeout(function () { size(); bs.forEach(bubble); }, 60);
    function bubble(b) {
      var g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.1, b.x, b.y, b.r);
      g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.75, 'rgba(120,180,255,0.05)'); g.addColorStop(1, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.283); ctx.fill();
      var rim = ctx.createLinearGradient(b.x - b.r, b.y - b.r, b.x + b.r, b.y + b.r);
      rim.addColorStop(0, 'rgba(63,208,255,0.85)'); rim.addColorStop(0.5, 'rgba(160,120,255,0.6)'); rim.addColorStop(1, 'rgba(255,138,61,0.8)');
      ctx.strokeStyle = rim; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.283); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.ellipse(b.x - b.r * 0.42, b.y - b.r * 0.42, b.r * 0.18, b.r * 0.09, -0.8, 0, 6.283); ctx.fill();
      if (b.dust) { ctx.fillStyle = 'rgba(140,140,160,0.55)'; for (var k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(b.x + Math.cos(b.w + k * 2) * b.r * 0.35, b.y + Math.sin(b.w + k * 2) * b.r * 0.3, 1.6, 0, 6.283); ctx.fill(); } }
    }
    function frame() {
      if (!run) return;
      ctx.clearRect(0, 0, W, H);
      bs.forEach(function (b, i) {
        b.y -= b.v; b.w += 0.02; b.x += Math.sin(b.w) * 0.35;
        if (b.y < -b.r) bs[i] = nb();
        bubble(b);
      });
      requestAnimationFrame(frame);
    }
    window.addEventListener('resize', size);
    if (reduce) { bs.forEach(bubble); return; }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { es.forEach(function (e) { var was = run; run = e.isIntersecting; if (run && !was) requestAnimationFrame(frame); }); }).observe(cv);
    } else { run = true; requestAnimationFrame(frame); }
  });
})();
