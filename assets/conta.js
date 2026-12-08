// Soapy Boost — página de conta: cadastro, login, recuperar senha, download e assinatura.
(function () {
  var C = window.SOAPY || {};
  var $ = function (id) { return document.getElementById(id); };
  var PLAN = { free: 'GRÁTIS', monthly: 'PRO MENSAL', annual: 'PRO ANUAL', lifetime: 'PRO VITALÍCIO', founder: 'FUNDADOR' };
  var params = new URLSearchParams(location.search);
  var wantPlan = params.get('plano');

  function msg(box, text, kind) { var m = $(box); m.hidden = !text; m.className = 'acc-msg ' + (kind || 'ok'); m.textContent = text || ''; }
  function show(id) { $('auth').hidden = id !== 'auth'; $('panel').hidden = id !== 'panel'; }
  function tab(name) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-form]'), function (f) { f.hidden = f.getAttribute('data-form') !== name; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === name); });
    msg('authMsg', '');
  }
  function busy(form, on) { var b = form.querySelector('button[type=submit]'); if (b) { b.disabled = on; } }
  function pt(err) {
    var m = (err && err.message) || String(err);
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
    if (/Email not confirmed/i.test(m)) return 'Confirme seu e-mail primeiro: abrimos um link na sua caixa de entrada.';
    if (/already registered|already exists/i.test(m)) return 'Esse e-mail já tem conta. Use «Entrar».';
    if (/Password should be/i.test(m)) return 'A senha precisa ter pelo menos 8 caracteres.';
    if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Espere um minuto e tente de novo.';
    if (/not authorized|sending|confirmation email/i.test(m)) return 'Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos ou fale com o suporte.';
    return 'Não foi possível concluir: ' + m;
  }
  function download() {
    msg('panelMsg', 'Baixando… Extraia a pasta e abra o "Soapy Boost.exe".', 'ok');
    location.href = C.download;
  }
  function buy(plan, email) {
    var url = (C.checkout || {})[plan];
    if (!url) { msg('panelMsg', 'Os pagamentos abrem em breve. Baixe grátis agora: quando o Pro chegar, ele é liberado no mesmo app, sem reinstalar.', 'ok'); return; }
    window.open(url + (url.indexOf('?') < 0 ? '?' : '&') + 'email=' + encodeURIComponent(email || ''), '_blank', 'noopener');
  }

  // Mostrar/ocultar senha em todos os campos de senha
  var EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.9 9.9 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M2 2l20 20"/></svg>';
  Array.prototype.forEach.call(document.querySelectorAll('input[type=password]'), function (inp) {
    var wrap = document.createElement('span'); wrap.className = 'acc-pw';
    inp.parentNode.insertBefore(wrap, inp); wrap.appendChild(inp);
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'acc-eye'; b.innerHTML = EYE;
    b.setAttribute('aria-label', 'Mostrar senha'); b.title = 'Mostrar senha';
    b.onclick = function () {
      var show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      b.innerHTML = show ? EYE_OFF : EYE;
      b.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha'); b.title = b.getAttribute('aria-label');
      inp.focus();
    };
    wrap.appendChild(b);
  });

  // ------------------------------------------------------------------
  //  Sem Supabase configurado: download direto (o site funciona do mesmo jeito)
  // ------------------------------------------------------------------
  if (!C.supabaseUrl || !C.supabaseKey || !window.supabase) {
    show('panel');
    $('heroTitle').textContent = 'Baixe o Soapy Boost';
    $('heroText').textContent = 'Grátis, sem cartão. O Pro é liberado no mesmo app, sem reinstalar.';
    $('pPlan').style.cssText = 'background:rgba(34,211,238,.15);color:#67E8F9;border:1px solid rgba(34,211,238,.4)';
    $('pName').textContent = 'gamer'; $('pEmail').textContent = 'As contas abrem em breve.';
    $('logout').hidden = true;
    $('dl').onclick = download;
    Array.prototype.forEach.call(document.querySelectorAll('[data-buy]'), function (b) { b.onclick = function () { buy(b.getAttribute('data-buy'), ''); }; });
    return;
  }

  var sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey);

  // abas e formulários
  Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (b) { b.onclick = function () { tab(b.getAttribute('data-tab')); }; });
  $('forgot').onclick = function () { tab('forgot'); };
  Array.prototype.forEach.call(document.querySelectorAll('[data-back]'), function (b) { b.onclick = function () { tab('login'); }; });

  $('fSignup').onsubmit = function (e) {
    e.preventDefault(); var f = e.target; busy(f, true);
    sb.auth.signUp({
      email: f.email.value.trim(), password: f.password.value,
      options: { data: { name: f.name.value.trim() }, emailRedirectTo: location.origin + location.pathname + '#baixar' }
    }).then(function (r) {
      busy(f, false);
      if (r.error) return msg('authMsg', pt(r.error), 'err');
      if (!r.data.session) return msg('authMsg', 'Conta criada! Enviamos um link de confirmação para ' + f.email.value.trim() + '. Clique nele para liberar o download.', 'ok');
      render(r.data.session);
    });
  };
  $('fLogin').onsubmit = function (e) {
    e.preventDefault(); var f = e.target; busy(f, true);
    sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value }).then(function (r) {
      busy(f, false);
      if (r.error) return msg('authMsg', pt(r.error), 'err');
      render(r.data.session);
    });
  };
  $('fForgot').onsubmit = function (e) {
    e.preventDefault(); var f = e.target; busy(f, true);
    sb.auth.resetPasswordForEmail(f.email.value.trim(), { redirectTo: location.origin + location.pathname }).then(function (r) {
      busy(f, false);
      msg('authMsg', r.error ? pt(r.error) : 'Se existir uma conta com esse e-mail, o link chega em instantes.', r.error ? 'err' : 'ok');
    });
  };
  $('fNewPass').onsubmit = function (e) {
    e.preventDefault(); var f = e.target; busy(f, true);
    sb.auth.updateUser({ password: f.password.value }).then(function (r) {
      busy(f, false);
      if (r.error) return msg('authMsg', pt(r.error), 'err');
      sb.auth.getSession().then(function (s) { render(s.data.session); });
    });
  };
  $('logout').onclick = function () { sb.auth.signOut().then(function () { show('auth'); tab('login'); }); };

  // painel de quem está logado
  function render(session) {
    if (!session) { show('auth'); if (wantPlan) tab('signup'); return; }
    var u = session.user;
    show('panel');
    $('heroTitle').textContent = 'Sua conta Soapy Boost';
    $('heroText').textContent = 'Baixe o app, acompanhe o seu plano e libere o Pro por aqui.';
    $('pName').textContent = (u.user_metadata && u.user_metadata.name) || u.email.split('@')[0];
    $('pEmail').textContent = u.email;
    sb.from('profiles').select('plan, plan_expires').eq('id', u.id).maybeSingle().then(function (r) {
      var p = (r.data && r.data.plan) || 'free';
      // assinatura vencida conta como Grátis
      if ((p === 'monthly' || p === 'annual') && r.data.plan_expires && new Date(r.data.plan_expires) < new Date()) p = 'free';
      $('ativar').hidden = p === 'free';
      discordStatus();
      if (p !== 'free') listPcs();
      var el = $('pPlan');
      el.textContent = PLAN[p] || p.toUpperCase();
      el.style.cssText = p === 'free' ? 'background:rgba(34,211,238,.15);color:#67E8F9;border:1px solid rgba(34,211,238,.4)' : 'background:rgba(250,204,21,.15);color:#FDE047;border:1px solid rgba(250,204,21,.5)';
      if (r.data && r.data.plan_expires) $('pExp').textContent = '· até ' + new Date(r.data.plan_expires).toLocaleDateString('pt-BR');
      $('assinar').hidden = p === 'lifetime' || p === 'founder';
    });
    $('dl').onclick = function () {
      sb.from('downloads').insert({ user_id: u.id, user_agent: navigator.userAgent.slice(0, 200) }).then(function () { download(); }, function () { download(); });
    };
    Array.prototype.forEach.call(document.querySelectorAll('[data-buy]'), function (b) { b.onclick = function () { buy(b.getAttribute('data-buy'), u.email); }; });
    if (wantPlan) { var t = document.querySelector('[data-buy="' + wantPlan + '"]'); if (t) { t.focus(); location.hash = 'assinar'; } }
  }

  // ------------------------------------------------------------------
  //  Ativação: gera o código SB1 para o PC informado (função "license" no Supabase)
  // ------------------------------------------------------------------
  function licenseCall(body) {
    return sb.auth.getSession().then(function (s) {
      var tok = s.data.session ? s.data.session.access_token : '';
      return fetch(C.supabaseUrl + '/functions/v1/license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok, 'apikey': C.supabaseKey },
        body: JSON.stringify(body)
      }).then(function (r) { return r.json().then(function (j) { if (!r.ok || j.error) throw new Error(j.error || ('Erro ' + r.status)); return j; }); });
    });
  }
  function listPcs() {
    licenseCall({ action: 'list' }).then(function (j) {
      var box = $('pcs'); box.innerHTML = '';
      var title = document.createElement('div');
      title.textContent = 'PCs ativados: ' + j.machines.length + ' de ' + j.limit;
      box.appendChild(title);
      j.machines.forEach(function (m) {
        var row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:10px;align-items:center;margin-top:6px';
        var code = document.createElement('code'); code.textContent = m.machine_id;
        var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'acc-link'; rm.textContent = 'remover';
        rm.onclick = function () {
          if (!confirmRemove(m.machine_id)) return;
          licenseCall({ action: 'remove', machine: m.machine_id }).then(listPcs, function (e) { msg('panelMsg', e.message, 'err'); });
        };
        row.appendChild(code); row.appendChild(rm); box.appendChild(row);
      });
    }, function () {});
  }
  function confirmRemove(id) {
    // confirmação simples sem janela do navegador: clique duas vezes no mesmo "remover"
    if (confirmRemove.last === id) { confirmRemove.last = null; return true; }
    confirmRemove.last = id;
    msg('panelMsg', 'Clique em «remover» de novo para tirar o PC ' + id + ' da conta. Ele volta ao Grátis quando o código atual vencer.', 'ok');
    return false;
  }
  $('fActivate').onsubmit = function (e) {
    e.preventDefault(); var f = e.target; busy(f, true);
    var id = f.machine.value.trim().toUpperCase().replace(/[^0-9A-F]/g, '');
    if (id.length === 16) id = id.match(/.{4}/g).join('-');
    licenseCall({ action: 'issue', machine: id }).then(function (j) {
      busy(f, false);
      $('codeBox').hidden = false; $('codeOut').value = j.token;
      msg('panelMsg', 'Pronto! Código do ' + j.planName + ' gerado para o PC ' + id + '.' + (j.exp ? ' Ele se renova sozinho no app enquanto a assinatura estiver ativa.' : ''), 'ok');
      listPcs();
    }, function (err) { busy(f, false); msg('panelMsg', err.message, 'err'); });
  };
  $('codeCopy').onclick = function () {
    var t = $('codeOut'); t.select();
    (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(
      function () { msg('panelMsg', 'Código copiado. Cole no app em Conta › Ativar.', 'ok'); },
      function () { document.execCommand('copy'); });
  };

  // ------------------------------------------------------------------
  //  Discord: conectar a conta e receber o cargo do plano
  // ------------------------------------------------------------------
  function discordCall(body) {
    return sb.auth.getSession().then(function (s) {
      var tok = s.data.session ? s.data.session.access_token : '';
      return fetch(C.supabaseUrl + '/functions/v1/discord', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok, 'apikey': C.supabaseKey },
        body: JSON.stringify(body)
      }).then(function (r) { return r.json().then(function (j) { if (!r.ok || j.error) throw new Error(j.error || ('Erro ' + r.status)); return j; }); });
    });
  }
  function discordStatus() {
    discordCall({ action: 'status' }).then(function (j) {
      $('dcLink').textContent = j.linked ? 'Abrir o servidor' : 'Conectar Discord';
      $('dcLink').onclick = j.linked ? function () { window.open(j.invite, '_blank', 'noopener'); } : discordStart;
      $('dcUnlink').hidden = !j.linked;
      if (j.linked) $('dcText').textContent = 'Conectado como ' + (j.name || 'seu usuário') + '. Seu cargo no servidor acompanha o seu plano automaticamente.';
    }, function () { $('dcLink').onclick = discordStart; });
  }
  function discordStart() {
    discordCall({ action: 'start' }).then(function (j) { location.href = j.url; }, function (e) { msg('panelMsg', e.message, 'err'); });
  }
  $('dcLink').onclick = discordStart;
  $('dcUnlink').onclick = function () {
    discordCall({ action: 'unlink' }).then(function () { $('dcText').textContent = 'Discord desconectado. Você pode conectar de novo quando quiser.'; discordStatus(); });
  };
  (function () {
    var d = params.get('discord');
    var T = { ok: 'Discord conectado! Você já está no servidor do Soapy Boost com o cargo do seu plano.', cancelado: 'Conexão com o Discord cancelada.', expirado: 'O link do Discord expirou. Clique em «Conectar Discord» de novo.', erro: 'Não foi possível conectar o Discord. Tente de novo.' };
    if (d && T[d]) setTimeout(function () { msg('panelMsg', T[d], d === 'ok' ? 'ok' : 'err'); }, 600);
  })();

  sb.auth.onAuthStateChange(function (ev, session) {
    if (ev === 'PASSWORD_RECOVERY') { show('auth'); tab('newpass'); return; }
    if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') render(session);
  });
  sb.auth.getSession().then(function (r) { render(r.data.session); });
})();

// ------------------------------------------------------------------
//  Popup de termos e privacidade
// ------------------------------------------------------------------
(function () {
  var ov = document.getElementById('legal');
  if (!ov) return;
  var body = document.getElementById('lgBody');
  var last = null;
  function pane(name) {
    Array.prototype.forEach.call(ov.querySelectorAll('[data-pane]'), function (p) { p.hidden = p.getAttribute('data-pane') !== name; });
    Array.prototype.forEach.call(ov.querySelectorAll('[data-lg]'), function (b) { b.classList.toggle('on', b.getAttribute('data-lg') === name); });
    body.scrollTop = 0;
  }
  function open(name) { last = document.activeElement; pane(name || 'termos'); ov.hidden = false; document.body.classList.add('lg-open'); ov.querySelector('.lg-x').focus(); }
  function close() { ov.hidden = true; document.body.classList.remove('lg-open'); if (last) last.focus(); }
  Array.prototype.forEach.call(document.querySelectorAll('[data-legal]'), function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); open(a.getAttribute('data-legal')); });
  });
  Array.prototype.forEach.call(ov.querySelectorAll('[data-lg]'), function (b) { b.onclick = function () { pane(b.getAttribute('data-lg')); }; });
  Array.prototype.forEach.call(ov.querySelectorAll('[data-lg-close]'), function (b) { b.onclick = close; });
  ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !ov.hidden) close(); });
  body.addEventListener('scroll', function () {
    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 30) document.getElementById('lgHint').textContent = '✔ Você chegou ao fim';
  });
  document.getElementById('lgAccept').onclick = function () {
    var cb = document.querySelector('#fSignup input[name=terms]');
    if (cb) cb.checked = true;
    close();
  };
})();
