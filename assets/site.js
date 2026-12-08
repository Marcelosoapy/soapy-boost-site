(function () {
  var C = window.SOAPY || {};

  // FAQ: abre um por vez
  var items = Array.prototype.slice.call(document.querySelectorAll('[data-faq-toggle]'));
  function setOpen(btn, open) {
    var box = btn.parentElement, ans = box.querySelector('[data-faq-a]'), sign = btn.lastElementChild;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (ans) ans.hidden = !open;
    sign.textContent = open ? '−' : '+';
    box.style.background = open ? 'rgba(139,92,246,0.12)' : 'rgba(255,255,255,0.04)';
    box.style.border = open ? '1px solid rgba(167,139,250,0.5)' : '1px solid rgba(255,255,255,0.10)';
  }
  items.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var willOpen = btn.getAttribute('aria-expanded') !== 'true';
      items.forEach(function (b) { setOpen(b, false); });
      setOpen(btn, willOpen);
    });
  });

  // Números sobem quando aparecem na tela
  var nums = document.querySelectorAll('[data-count]');
  function run(el) {
    var end = +el.getAttribute('data-count'), t0 = performance.now();
    (function step(t) {
      var p = Math.min(1, (t - t0) / 1600), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(end * e);
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { run(e.target); io.unobserve(e.target); } });
    }, { threshold: 0.4 });
    Array.prototype.forEach.call(nums, function (n) { n.textContent = '0'; io.observe(n); });
  }

  // Aviso rápido
  var toast;
  function say(msg) {
    if (!toast) { toast = document.createElement('div'); toast.className = 'sb-toast'; document.body.appendChild(toast); }
    toast.textContent = msg; toast.classList.add('show');
    clearTimeout(say.t); say.t = setTimeout(function () { toast.classList.remove('show'); }, 4200);
  }

  // Download: passa pela página de conta (cadastro grátis antes de baixar)
  Array.prototype.forEach.call(document.querySelectorAll('[data-download], [data-plan="free"]'), function (a) {
    a.href = 'conta.html#baixar';
  });
  // Já está logado? troca "Entrar" por "Minha conta"
  try {
    if (Object.keys(localStorage).some(function (k) { return /^sb-.*-auth-token$/.test(k); })) {
      Array.prototype.forEach.call(document.querySelectorAll('[data-account-link]'), function (a) { a.textContent = 'Minha conta'; });
    }
  } catch (e) {}
  if (C.latestJson && window.fetch) {
    fetch(C.latestJson).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.version) return;
      Array.prototype.forEach.call(document.querySelectorAll('[data-plan="free"]'), function (a) { a.title = 'Versão ' + j.version; });
    }).catch(function () {});
  }

  // Planos pagos: levam para a conta, onde o pagamento fica ligado ao e-mail do cliente
  Array.prototype.forEach.call(document.querySelectorAll('[data-plan]'), function (a) {
    var plan = a.getAttribute('data-plan');
    if (plan === 'free') return;
    a.href = 'conta.html?plano=' + plan + '#assinar';
  });

  // Discord
  Array.prototype.forEach.call(document.querySelectorAll('[data-discord]'), function (a) {
    if (C.discord) { a.href = C.discord; a.target = '_blank'; a.rel = 'noopener'; }
    else a.addEventListener('click', function (ev) { ev.preventDefault(); say('O Discord dos Fundadores abre em breve.'); });
  });

  // Programa Fundadores: vagas restantes (500 primeiros do Vitalício)
  var slots = document.querySelectorAll('[data-founders-left]');
  if (slots.length && C.supabaseUrl && C.supabaseKey && window.fetch) {
    fetch(C.supabaseUrl + '/rest/v1/rpc/founders_left', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'apikey': C.supabaseKey }, body: '{}'
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (n) {
      if (typeof n !== 'number') return;
      var txt = n > 0 ? 'Restam ' + n + ' de 500 vagas.' : 'Vagas de Fundador esgotadas.';
      Array.prototype.forEach.call(slots, function (el) { el.textContent = txt; });
    }).catch(function () {});
  }
})();
