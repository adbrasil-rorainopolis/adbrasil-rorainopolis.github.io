/* ============================================================
   REDESIGN — nova cara do Panorama e dos módulos, padrão para
   todos (sem opt-out). O toggle do menu ("Novo modo") só existe
   para o dono da SIA: desliga o pacote inteiro (visual + SIA).
   ============================================================ */
(function () {
  const LS_RD = 'sge_rd';
  const _ehDono = () => { try { return !!(window.SIA && SIA.autorizado && SIA.autorizado()); } catch (e) { return false; } };
  window.rdDono = _ehDono;
  const rdAtivo = () => {
    try { return _ehDono() ? localStorage.getItem(LS_RD) !== '0' : true; }
    catch (e) { return true; }
  };
  window.rdAtivo = rdAtivo;

  /* ---------- CSS do redesign (escopo .rd-on no body) ---------- */
  function _rdCss() {
    if (document.getElementById('rd-css')) return;
    const st = document.createElement('style');
    st.id = 'rd-css';
    st.textContent = `
      /* nav inferior: indicador em pílula */
      .rd-on .sidebar-nav-btn{position:relative;border-radius:14px;margin:4px 2px;transition:background .2s ease}
      .rd-on .sidebar-nav-btn .nav-ind{display:none}
      .rd-on .sidebar-nav-btn.ativa{background:var(--color-primary-light);transform:none}
      /* ===== SKIN GLOBAL — componentes unificados (vale pra todo o app) ===== */
      /* cartões e painéis: canto + sombra consistentes */
      .rd-on [class*="rounded-2xl"][style*="var(--bg-card)"],
      .rd-on [class*="rounded-3xl"][style*="var(--bg-card)"]{
        border-radius:18px !important;
        box-shadow:0 1px 2px rgba(15,23,42,.05),0 10px 28px -16px var(--card-glow,rgba(0,0,0,.18));
      }
      /* tabelas: números alinhados + cabeçalho de leitura fácil */
      .rd-on thead th{text-transform:uppercase;letter-spacing:.05em;font-size:10px !important;opacity:.75}
      .rd-on tbody td,.rd-on tbody th{font-variant-numeric:tabular-nums}
      /* inputs e selects: canto + anel de foco na cor do tema */
      .rd-on input:not([type=checkbox]):not([type=radio]):not([type=range]),
      .rd-on select,.rd-on textarea{border-radius:12px !important}
      .rd-on input:not([type=checkbox]):not([type=radio]):focus,
      .rd-on select:focus,.rd-on textarea:focus{
        outline:none;border-color:var(--border-focus,var(--color-primary)) !important;
        box-shadow:0 0 0 3px var(--color-primary-light)}
      /* botões: canto unificado + resposta ao toque */
      .rd-on button{border-radius:12px;transition:transform .12s ease,opacity .15s ease,background .15s ease}
      .rd-on button:active{transform:scale(.965)}
      .rd-on .btn-entrar{border-radius:14px !important}
      /* cabeçalhos mais refinados */
      .rd-on h1,.rd-on h2,.rd-on h3{letter-spacing:-.01em}
      /* scrollbar discreta */
      .rd-on ::-webkit-scrollbar{width:8px;height:8px}
      .rd-on ::-webkit-scrollbar-thumb{background:var(--border-color);border-radius:8px}
      .rd-on ::-webkit-scrollbar-track{background:transparent}
      /* header: subtítulo institucional + logo em degradê da marca */
      .rd-on .rd-sub{display:block !important}
      .rd-on #header-login{backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
      .rd-on .rd-logo-box{background:linear-gradient(135deg,var(--color-primary-light),rgba(0,0,0,.04)) !important;
        border-color:var(--color-primary) !important;box-shadow:0 4px 14px -6px var(--card-glow,rgba(0,0,0,.2))}
      /* skeleton shimmer nos placeholders de carregamento */
      .rd-on .sk{display:inline-block;border-radius:8px;
        background:linear-gradient(90deg,var(--bg-input) 25%,var(--bg-surface) 50%,var(--bg-input) 75%);
        background-size:200% 100%;animation:rdSk 1.3s ease-in-out infinite}
      @keyframes rdSk{from{background-position:200% 0}to{background-position:-200% 0}}
      /* carrossel stories: palco mais alto pros slides ricos */
      .rd-on .sgc-palco{height:104px}
      /* cartões do redesign */
      .rd-card{background:var(--bg-card);border:1px solid var(--border-color);border-radius:18px;
        box-shadow:0 1px 2px rgba(15,23,42,.05),0 8px 24px -14px var(--card-glow,rgba(0,0,0,.18))}
      .rd-chip{display:inline-flex;align-items:center;gap:5px;font-size:9.5px;font-weight:800;
        letter-spacing:.04em;padding:3px 9px;border-radius:99px;text-transform:uppercase}
      .rd-alerta{display:flex;align-items:center;gap:10px;border-radius:13px;padding:10px 14px;cursor:pointer}
      .rd-alerta:active{transform:scale(.98)}
      .rd-atalho{transition:transform .15s ease,box-shadow .15s ease;cursor:pointer}
      .rd-atalho:hover{transform:translateY(-2px)}
      .rd-atalho:active{transform:scale(.96)}
      @keyframes rdIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
      .rd-entra{opacity:0;animation:rdIn .5s cubic-bezier(.2,.8,.3,1) forwards}
      /* transição entre módulos mais ágil (o delay JS cai pra 120ms junto) */
      .rd-on #dash-conteudo{transition:opacity .15s ease,filter .15s ease}
      .rd-on #dash-conteudo.hub-conteudo-esmaecido{filter:blur(2px)}
      /* menu de módulo em tiles (financeiro/dizimistas, layout novo) */
      .rd-tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px}
      .rd-tiles:has(> :only-child){grid-template-columns:1fr}
      .rd-tile{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:14px;
        background:var(--bg-card);border:1px solid var(--border-color);border-radius:18px;text-align:left;cursor:pointer;
        box-shadow:0 1px 2px rgba(15,23,42,.05),0 10px 24px -16px var(--card-glow,rgba(0,0,0,.15));
        transition:transform .14s ease,box-shadow .14s ease;font:inherit}
      .rd-tile:active{transform:scale(.97)}
      .rd-tile-ic{width:38px;height:38px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:15px}
      .rd-tile>b{font-size:12px;font-weight:800}
      .rd-tile>span{font-size:9.5px;color:var(--text-muted);line-height:1.35}
      /* ===== FIN-V2 — interior das sub-abas Financeiro/Dizimistas (piloto dono) ===== */
      .fin-v2-mode > .space-y-3 > .flex.items-center.gap-3:first-child{display:none}
      #fin-sub.fin-v2{animation:rdIn .35s cubic-bezier(.2,.8,.3,1)}
      .finv2-ctx{position:sticky;z-index:30;display:flex;align-items:center;gap:11px;
        top:calc(48px + max(12px, env(safe-area-inset-top)));
        margin:-4px -16px 0;padding:9px 16px 11px;
        background:color-mix(in srgb,var(--bg-main) 78%,transparent);
        backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
        border-bottom:1px solid var(--border-color)}
      .finv2-ctx::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:2px;pointer-events:none;
        background:linear-gradient(90deg,var(--fc,var(--color-primary)),transparent 70%);opacity:.55}
      .finv2-ic{width:40px;height:40px;border-radius:14px;flex-shrink:0;display:flex;align-items:center;justify-content:center;
        font-size:15px;color:var(--fc,var(--color-primary));
        background:color-mix(in srgb,var(--fc,var(--color-primary)) 14%,transparent);
        border:1px solid color-mix(in srgb,var(--fc,var(--color-primary)) 35%,transparent)}
      .finv2-eyebrow{font-size:8px;font-weight:800;letter-spacing:.15em;text-transform:uppercase;color:var(--text-muted)}
      .finv2-titulo{font-size:15px;font-weight:800;letter-spacing:-.01em;line-height:1.2;color:var(--text-main)}
      .finv2-desc{font-size:9.5px;color:var(--text-muted);line-height:1.3;margin-top:1px}
      .finv2-btn{width:34px;height:34px;border-radius:12px;border:1px solid var(--border-color);flex-shrink:0;
        display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font-size:11px;
        background:var(--bg-card);color:var(--text-muted)}
      .finv2-btn:active{transform:scale(.92)}
      /* refinamentos do interior: cards mais orgânicos, tabelas e linhas vivas */
      #fin-sub.fin-v2 [class*="rounded-2xl"][style*="var(--bg-card)"]{border-radius:20px !important}
      #fin-sub.fin-v2 thead th{background:color-mix(in srgb,var(--bg-input) 55%,transparent)}
      #fin-sub.fin-v2 tbody tr{transition:background .12s ease}
      #fin-sub.fin-v2 tbody tr:active{background:var(--color-primary-light)}
      /* ===== V2 MÓDULOS (piloto dono) — reskin profundo do interior =====
         escopo: #dash-conteudo.rdv2-mode, aplicado só quando o hero v2 assume */
      /* campos pill: mais arredondados, fundo suave, transição viva */
      .rdv2-mode input:not([type=checkbox]):not([type=radio]):not([type=range]),
      .rdv2-mode select,.rdv2-mode textarea{
        border-radius:14px !important;
        background:color-mix(in srgb,var(--bg-input) 80%,transparent) !important;
        transition:border-color .15s ease,box-shadow .15s ease,background .15s ease}
      .rdv2-mode input:not([type=checkbox]):not([type=radio]):focus,
      .rdv2-mode select:focus,.rdv2-mode textarea:focus{
        background:var(--bg-input) !important}
      /* cards orgânicos com sombra de profundidade */
      .rdv2-mode [class*="rounded-2xl"][style*="var(--bg-card)"]{
        border-radius:20px !important;
        box-shadow:0 1px 2px rgba(15,23,42,.04),0 12px 30px -18px var(--card-glow,rgba(0,0,0,.22))}
      /* nav de abas em pill moderna */
      .rdv2-mode .gestao-nav,.rdv2-mode .mis-nav,.rdv2-mode .acessos-nav,.rdv2-mode .cont-sub{
        border-radius:14px !important;padding-top:9px !important;padding-bottom:9px !important;
        transition:transform .12s ease,background .15s ease,border-color .15s ease}
      .rdv2-mode .gestao-nav:active,.rdv2-mode .mis-nav:active,.rdv2-mode .acessos-nav:active{transform:scale(.96)}
      /* tabelas do interior: cabeçalho suave + linha viva ao toque */
      .rdv2-mode thead th{background:color-mix(in srgb,var(--bg-input) 55%,transparent)}
      .rdv2-mode tbody tr{transition:background .12s ease}
      .rdv2-mode tbody tr:active{background:var(--color-primary-light)}
      /* entrada animada do corpo dos módulos */
      .rdv2-mode #gestao-corpo,.rdv2-mode #missoes-corpo,.rdv2-mode #com-feed,
      .rdv2-mode #espm-corpo,.rdv2-mode #cont-corpo{animation:rdIn .35s cubic-bezier(.2,.8,.3,1)}
      /* hero v2 genérico: reuse das classes finv2-*, só animação extra */
      .rdv2-hero{animation:rdIn .3s cubic-bezier(.2,.8,.3,1)}
    `;
    document.head.appendChild(st);
  }

  function rdAplicar() {
    const on = rdAtivo();
    if (on) _rdCss();
    document.body.classList.toggle('rd-on', on);
  }
  window.rdAplicar = rdAplicar;

  /* ---------- item no menu de engrenagem ---------- */
  function rdRenderMenuItem() {
    const menu = document.getElementById('menu-engrenagem');
    if (!menu) return;
    let item = document.getElementById('rd-menu-item');
    if (!_ehDono()) { if (item) item.style.display = 'none'; return; }
    if (!item) {
      item = document.createElement('div');
      item.id = 'rd-menu-item';
      item.className = 'theme-option-item px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 text-xs font-medium cursor-pointer';
      const contaSec = [...menu.querySelectorAll('div')].find(d => d.textContent.trim() === 'Sistema');
      const siaItem = document.getElementById('sia-menu-item');
      if (siaItem) menu.insertBefore(item, siaItem.nextSibling);
      else if (contaSec) menu.insertBefore(item, contaSec);
      else menu.appendChild(item);
      item.onclick = () => {
        const novo = localStorage.getItem(LS_RD) === '0';
        localStorage.setItem(LS_RD, novo ? '1' : '0');
        rdAplicar(); rdRenderMenuItem();
        // a SIA vive dentro deste modo — o FAB entra/sai junto
        if (window.siaRenderFab) siaRenderFab();
        if (!novo) document.getElementById('sia-panel')?.remove();
        if (typeof fecharMenuEngrenagem === 'function') fecharMenuEngrenagem();
        if (typeof mudarVisao === 'function') { try { moduloAtual = ''; mudarVisao('dashboard'); } catch (e) {} }
      };
    }
    const on = rdAtivo();
    const rotulo = `Novo modo (visual + ${(window.SIA && SIA.nome) || 'SIA'})`;
    item.style.display = '';
    item.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles text-sm" style="color:${on ? 'var(--color-primary)' : 'var(--text-muted)'}"></i>
      <span style="color:var(--text-main)">${rotulo}</span>
      <span class="ml-auto text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full"
        style="background:${on ? 'var(--color-primary-light)' : 'var(--bg-input)'};color:${on ? 'var(--color-primary)' : 'var(--text-muted)'}">${on ? 'Ativo' : 'Desligado'}</span>`;
  }
  window.rdRenderMenuItem = rdRenderMenuItem;

  /* ---------- helpers ---------- */
  const _mesNome = i => (typeof MESES !== 'undefined' ? MESES[i] : ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'][i]);
  const _dias = ['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
  const _brl = v => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const _esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- PANORAMA V2 ---------- */
  window.renderPanoramaV2 = function () {
    const s = sessao(); const u = s?.usuario || {};
    const primeiroNome = String(u.apelido || u.nome || 'Usuário').split(' ')[0];
    const hora = new Date().getHours();
    const saudacao = hora < 6 ? 'Boa madrugada' : hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
    const hoje = new Date();
    const dataLonga = `${_dias[hoje.getDay()]}, ${hoje.getDate()} de ${_mesNome(hoje.getMonth()).toLowerCase()}`;
    const VERS = (typeof VERSICULOS_DASH !== 'undefined' ? VERSICULOS_DASH : [['Tudo seja feito com decência e ordem.', '1 Coríntios 14:40']]);
    const [vTexto, vRef] = VERS[Math.floor(Date.now() / 1800000) % VERS.length];
    const nomePan = String(u.apelido || u.nome || 'Usuário');
    const iniPan = nomePan.split(' ').filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('') || '?';
    const D = aba => (typeof sgeAbaPermitida === 'function' ? sgeAbaPermitida('dashboard', aba) : true);
    const admin = typeof sgeEhAdmin === 'function' && sgeEhAdmin();

    $('dash-conteudo').innerHTML = `
      <div class="flex items-center gap-3 pb-3.5 border-b mb-4" style="border-color:var(--border-color)">
        <div class="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0" style="background:linear-gradient(135deg,var(--color-primary),var(--color-primary-hover))">${iniPan}</div>
        <div class="flex-1 min-w-0">
          <b class="block text-base truncate">${_esc(u.apelido || u.nome || 'Usuário')}</b>
          <span class="inline-block mt-1 text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full" style="background:var(--color-primary-light);color:var(--color-primary)">${_esc(u.perfil || 'Operador')}</span>
        </div>
        <button onclick="sgePedirConfirmacaoSair()" class="text-[11px] font-bold px-3 py-2 rounded-xl border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)">Sair</button>
      </div>

      ${D('saudacao') ? `<div class="rd-entra mb-3">
        <p class="text-[19px] font-extrabold leading-tight">${saudacao}, ${_esc(primeiroNome)}!</p>
        <p class="text-[11px] font-semibold" style="color:var(--text-muted)">${dataLonga}</p>
      </div>` : ''}

      ${D('financeiro') ? `
      <div class="rd-card rd-entra p-4 mb-3" style="animation-delay:.1s">
        <div class="flex items-center justify-between gap-2 mb-1">
          <p class="text-[9.5px] font-extrabold uppercase tracking-widest" style="color:var(--text-subtle)"><i class="fa-solid fa-vault mr-1" style="color:var(--color-success)"></i>Financeiro</p>
          <p class="text-[11px]" style="color:var(--text-muted)" id="rd-fin-periodo">—</p>
        </div>
        <div id="rd-fin-corpo"><div class="space-y-2 py-1"><div class="sk" style="width:60%;height:11px"></div><div class="sk" style="width:85%;height:24px"></div><div class="sk" style="width:45%;height:10px"></div></div></div>
      </div>` : ''}

      ${admin ? `<div class="rd-card rd-entra p-4 mb-3" style="animation-delay:.16s">
        <div class="flex items-center justify-between gap-2 mb-1">
          <p class="text-[9.5px] font-extrabold uppercase tracking-widest" style="color:var(--text-subtle)"><i class="fa-solid fa-dove mr-1" style="color:#a78bfa"></i>Espiritual</p>
          <p class="text-[11px]" style="color:var(--text-muted)" id="rd-esp-periodo">—</p>
        </div>
        <div id="rd-esp-corpo"><div class="space-y-2 py-1"><div class="sk" style="width:60%;height:11px"></div><div class="sk" style="width:85%;height:24px"></div><div class="sk" style="width:45%;height:10px"></div></div></div>
      </div>` : ''}

      <div class="rd-entra space-y-2 mb-3" id="rd-alertas" style="animation-delay:.18s"></div>

      <p class="rd-entra text-[9.5px] font-extrabold uppercase tracking-widest mb-2" style="color:var(--text-subtle);animation-delay:.24s">Ações rápidas</p>
      <div class="rd-entra grid grid-cols-4 gap-2.5 mb-3" id="rd-atalhos" style="animation-delay:.28s"></div>

      <div class="rd-entra grid grid-cols-2 gap-2.5 mb-3" style="animation-delay:.34s">
        ${D('congregacoes') ? `<div class="rd-card rd-atalho p-3.5" onclick="rdIr('gestao')">
          <div class="flex items-center justify-between"><p class="text-[9.5px] font-extrabold uppercase tracking-widest" style="color:var(--text-subtle)">Congregações</p><i class="fa-solid fa-church text-[11px]" style="color:#38bdf8"></i></div>
          <p class="text-[24px] font-extrabold tabular-nums mt-0.5" id="n-congs">—</p>
          <p class="text-[9.5px] font-semibold" style="color:var(--text-muted)">ativas no campo</p>
        </div>` : ''}
        ${D('membros') ? `<div class="rd-card rd-atalho p-3.5" onclick="rdIr('dizimistas')">
          <div class="flex items-center justify-between"><p class="text-[9.5px] font-extrabold uppercase tracking-widest" style="color:var(--text-subtle)">Dizimistas</p><i class="fa-solid fa-hand-holding-heart text-[11px]" style="color:#a78bfa"></i></div>
          <p class="text-[24px] font-extrabold tabular-nums mt-0.5" id="n-membros">—</p>
          <p class="text-[9.5px] font-semibold" style="color:var(--text-muted)">ativos nos últimos 5 meses</p>
        </div>` : ''}
      </div>

      ${D('versiculo') ? `<div class="rd-card rd-entra p-3.5 flex items-start gap-2.5" style="animation-delay:.46s">
        <i class="fa-solid fa-book-open text-[12px] mt-0.5" style="color:var(--color-primary)"></i>
        <div><p class="text-[11px] italic leading-relaxed">“${vTexto}”</p>
        <p class="text-[9.5px] font-bold mt-1" style="color:var(--color-primary)">— ${vRef}</p></div>
      </div>` : ''}`;

    rdAplicar();
    rdRenderAtalhos();
    if (typeof carregarDashboard === 'function') carregarDashboard(s.token); // n-congs, n-membros (fin/esp usam ids rd-*)
    rdCarregarFin(s.token);
    if (admin) rdCarregarEsp(s.token);
    rdCarregarAlertas(s.token);
  };

  /* ---------- slides ricos pro carrossel stories ---------- */
  function _rdSlide(o) {
    const chip = o.pct != null
      ? `<span class="rd-chip" style="background:${o.pct >= 0 ? 'rgba(5,150,105,.1)' : 'rgba(220,38,38,.1)'};color:${o.pct >= 0 ? 'var(--color-success)' : 'var(--color-danger)'}"><i class="fa-solid fa-arrow-trend-${o.pct >= 0 ? 'up' : 'down'}"></i>${o.pct >= 0 ? '+' : ''}${o.pct.toFixed(1)}%</span>`
      : '';
    const spark = o.serie && o.serie.length > 1 ? _rdSpark(o.serie, o.cor) : '';
    return `
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold" style="color:var(--text-muted)"><i class="fa-solid ${o.i || 'fa-chart-simple'} mr-1.5" style="color:${o.cor}"></i>${o.rot}</span>
        ${chip}
      </div>
      <span class="text-[24px] font-extrabold leading-none" style="color:${o.cor};font-variant-numeric:tabular-nums">${o.val}</span>
      <div class="flex items-end justify-between gap-2">
        <span class="text-[10.5px]" style="color:var(--text-muted)">${o.sub || ''}</span>
        ${spark}
      </div>`;
  }
  function _rdSpark(serie, cor) {
    const max = Math.max(...serie), min = Math.min(...serie), amp = (max - min) || 1;
    const W = 120, H = 26, n = serie.length;
    const px = i => (i / (n - 1)) * W;
    const py = v => H - 3 - ((v - min) / amp) * (H - 6);
    const pts = serie.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
    return `<svg viewBox="0 0 ${W} ${H}" style="width:96px;height:26px;flex:none">
      <polyline points="${pts}" fill="none" stroke="${cor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>
      <circle cx="${W}" cy="${py(serie[n - 1]).toFixed(1)}" r="2.5" fill="${cor}"/>
    </svg>`;
  }
  const _pct = (atual, ant) => (ant && +ant) ? ((atual - ant) / Math.abs(ant)) * 100 : null;

  /* cache do movimento mensal — o panorama refaz até ~12 requests a cada
     visita; os totais do mês mudam pouco, 5min de TTL é seguro */
  const _movCache = new Map();
  async function _mov(ano, mes, token) {
    const k = `${ano}|${mes}`;
    const c = _movCache.get(k);
    if (c && Date.now() - c.t < 5 * 60e3) return c.d;
    const d = await api('carregar_movimento_financeiro', { ano, mes }, token).catch(() => null);
    _movCache.set(k, { t: Date.now(), d });
    return d;
  }

  /* ---------- financeiro: mesmo motor do dash, slides com cara nova ---------- */
  async function rdCarregarFin(token) {
    const corpo = document.getElementById('rd-fin-corpo');
    if (!corpo) return;
    try {
      const per = await api('listar_periodos_financeiros', null, token);
      const lista = per.periodos || per.dados || [];
      if (!lista.length) { corpo.innerHTML = '<div class="text-xs py-2" style="color:var(--text-muted)">Nenhum período importado ainda.</div>'; return; }
      const mesIdx = p => (+p.ano) * 100 + MESES.findIndex(m => m.toLowerCase() === String(p.mes).toLowerCase());
      const ord = lista.slice().sort((a, b) => mesIdx(b) - mesIdx(a));
      /* sonda os 4 períodos mais recentes EM PARALELO e reusa as respostas —
         antes eram até 4 round-trips em série no carregamento do card */
      const sondas = await Promise.all(
        ord.slice(0, 4).map(p => _mov(p.ano, p.mes, token))
      );
      const porPeriodo = new Map();
      ord.slice(0, 4).forEach((p, i) => porPeriodo.set(`${p.ano}|${p.mes}`, sondas[i]));
      let ultimo = null, mov = null, t = null;
      for (const p of ord.slice(0, 4)) {
        const tot = _cfTotais(porPeriodo.get(`${p.ano}|${p.mes}`));
        if (tot) { ultimo = p; mov = porPeriodo.get(`${p.ano}|${p.mes}`); t = tot; break; }
      }
      if (!t) { corpo.innerHTML = '<div class="text-xs py-2" style="color:var(--text-muted)">Sem totais nos períodos recentes.</div>'; return; }
      const perEl = document.getElementById('rd-fin-periodo');
      if (perEl) perEl.textContent = `${ultimo.mes} / ${ultimo.ano}` + (mov.escopo_resumo ? ' · ' + mov.escopo_resumo : '');
      const anteriores = lista.filter(p => p.ano === ultimo.ano && mesIdx(p) < mesIdx(ultimo));
      const movsAnt = await Promise.all(anteriores.map(p =>
        porPeriodo.has(`${p.ano}|${p.mes}`)
          ? Promise.resolve(porPeriodo.get(`${p.ano}|${p.mes}`))
          : _mov(p.ano, p.mes, token)));
      const totsAnt = movsAnt.map(_cfTotais).filter(Boolean);
      const doAno = [t, ...totsAnt];
      const serie = totsAnt.map(x => +x.total_entradas || 0).reverse();
      serie.push(+t.total_entradas || 0);
      const acum = doAno.reduce((a, x) => a + (+x.total_entradas || 0), 0);
      const misMes = _cfMis(t, mov);
      const misAcum = misMes + movsAnt.reduce((a, mv) => a + (mv ? _cfMis(_cfTotais(mv), mv) : 0), 0);
      const lbl = doAno.length > 1 ? `Jan – ${ultimo.mes} de ${ultimo.ano}` : `${ultimo.mes} / ${ultimo.ano}`;
      sgeCarrosselPalco('rd-fin-corpo', [
        { html: _rdSlide({ rot: 'Arrecadação do mês', i: 'fa-sack-dollar', cor: 'var(--color-success)', val: _brl(+t.total_entradas || 0), sub: `${ultimo.mes} / ${ultimo.ano} · em todo o campo`, pct: _pct(+t.total_entradas || 0, +(totsAnt[0] && totsAnt[0].total_entradas) || 0), serie }) },
        { html: _rdSlide({ rot: 'Acumulado do ano', i: 'fa-chart-line', cor: '#0ea5e9', val: _brl(acum), sub: `${lbl} · ${doAno.length} ${doAno.length > 1 ? 'meses fechados' : 'mês fechado'}`, serie }) },
        { html: _rdSlide({ rot: 'Missões do mês', i: 'fa-globe', cor: '#8b5cf6', val: _brl(misMes), sub: `${ultimo.mes} / ${ultimo.ano}` }) },
        { html: _rdSlide({ rot: 'Missões acumuladas', i: 'fa-hand-holding-heart', cor: 'var(--color-primary)', val: _brl(misAcum), sub: lbl }) },
      ], 5000);
    } catch (e) {
      corpo.innerHTML = '<div class="text-xs py-2" style="color:var(--text-muted)">Financeiro indisponível.</div>';
    }
  }

  /* ---------- espiritual: carrossel com cara nova ---------- */
  async function rdCarregarEsp(token) {
    const corpo = document.getElementById('rd-esp-corpo');
    if (!corpo) return;
    try {
      const r = await api('listar_relatorio_espiritual', {}, token);
      if (!r?.ok) { corpo.innerHTML = `<div class="text-xs py-2" style="color:var(--text-muted)">${r?.erro || 'Espiritual indisponível.'}</div>`; return; }
      const meses = (r?.meses || []).slice().sort((a, b) => (a.ano + String(a.mes_num).padStart(2, '0')).localeCompare(b.ano + String(b.mes_num).padStart(2, '0')));
      if (!meses.length) { corpo.innerHTML = '<div class="text-xs py-2" style="color:var(--text-muted)">Nenhum relatório espiritual ainda.</div>'; return; }
      const m = meses[meses.length - 1];
      const mesNome = MESES[(+m.mes_num) - 1] || m.mes_num;
      const perEl = document.getElementById('rd-esp-periodo');
      if (perEl) perEl.textContent = `${mesNome} / ${m.ano}`;
      const som = (x, ks) => ks.reduce((t2, k) => t2 + (+x[k] || 0), 0);
      const dec = x => som(x, ['dec_senhores', 'dec_senhoras', 'dec_adolescentes', 'dec_jovens', 'dec_criancas']);
      const bes = x => som(x, ['bes_senhores', 'bes_senhoras', 'bes_adolescentes', 'bes_jovens', 'bes_criancas']);
      const bag = x => som(x, ['bag_senhores', 'bag_senhoras', 'bag_adolescentes', 'bag_jovens']);
      const cul = x => som(x, ['cultos_doutrina', 'cultos_publico', 'cultos_ar_livre', 'cultos_em_lares', 'cultos_ebd']);
      const doAno = meses.filter(x => x.ano === m.ano);
      const acum = fn => doAno.reduce((t2, x) => t2 + fn(x), 0);
      const lbl = doAno.length > 1 ? `Jan – ${mesNome} de ${m.ano}` : `${mesNome} / ${m.ano}`;
      const ant = doAno.length > 1 ? doAno[doAno.length - 2] : null;
      const serieDec = doAno.slice(-6).map(dec);
      sgeCarrosselPalco('rd-esp-corpo', [
        { html: _rdSlide({ rot: 'Decisões do mês', i: 'fa-heart', cor: '#f472b6', val: dec(m), sub: `${mesNome} / ${m.ano}`, pct: ant ? _pct(dec(m), dec(ant)) : null, serie: serieDec }) },
        { html: _rdSlide({ rot: 'Batismos do mês', i: 'fa-water', cor: '#818cf8', val: bag(m) + bes(m), sub: `Águas ${bag(m)} · Espírito Santo ${bes(m)}` }) },
        { html: _rdSlide({ rot: 'Cultos realizados', i: 'fa-church', cor: '#38bdf8', val: cul(m), sub: `${mesNome} / ${m.ano}` }) },
        { html: _rdSlide({ rot: 'No ano', i: 'fa-chart-line', cor: '#34d399', val: acum(dec) + acum(x => bag(x) + bes(x)), sub: `${lbl} · ${acum(dec)} decisões · ${acum(x => bag(x) + bes(x))} batismos`, serie: serieDec }) },
      ], 6000);
    } catch (e) {
      corpo.innerHTML = `<div class="text-xs py-2" style="color:var(--text-muted)">${e?.message || 'Espiritual indisponível.'}</div>`;
    }
  }

  /* ---------- atalhos rápidos por costume de uso ---------- */
  const LS_ATA = 'sge_atalhos_uso';
  const RD_CANDIDATOS = [
    { k: 'fin.relatorio',  rot: 'Envio de caixa', icone: 'fa-file-invoice-dollar', cor: '#a78bfa', mod: 'financeiro', aba: 'relatorio' },
    { k: 'fin.prestacao',  rot: 'Conferência',    icone: 'fa-clipboard-check',     cor: '#f472b6', mod: 'financeiro', aba: 'prestacao' },
    { k: 'diz.semanal',    rot: 'Lançamentos',    icone: 'fa-receipt',             cor: '#059669', mod: 'dizimistas', aba: 'semanal' },
    { k: 'fin.despesas',   rot: 'Contas',         icone: 'fa-coins',               cor: '#14b8a6', mod: 'financeiro', aba: 'despesas', sub: 'contas' },
    { k: 'diz.livro',      rot: 'Livro',          icone: 'fa-book-open',           cor: '#d4af37', mod: 'dizimistas', aba: 'livro' },
    { k: 'diz.mapa',       rot: 'Mapa',           icone: 'fa-map',                 cor: '#22d3ee', mod: 'dizimistas', aba: 'mapa' },
    { k: 'fin.orcamentos', rot: 'Eventos',        icone: 'fa-note-sticky',         cor: '#22d3ee', mod: 'financeiro', aba: 'orcamentos' },
    { k: 'fin.prestconv',  rot: 'Prestação',      icone: 'fa-file-invoice-dollar', cor: '#f59e0b', mod: 'financeiro', aba: 'prestconv' },
  ];
  function _usoAtalhos() { try { return JSON.parse(localStorage.getItem(LS_ATA) || '{}'); } catch (e) { return {}; } }
  function rdRenderAtalhos() {
    const box = document.getElementById('rd-atalhos');
    if (!box) return;
    const uso = _usoAtalhos();
    const ord = RD_CANDIDATOS.slice().sort((a, b) => (uso[b.k] || 0) - (uso[a.k] || 0)).slice(0, 4);
    box.innerHTML = ord.map(a => `
      <div class="rd-card rd-atalho p-3 text-center" onclick="rdIr('${a.mod}','${a.aba}','${a.k}','${a.sub || ''}')">
        <div class="w-10 h-10 mx-auto rounded-xl flex items-center justify-center" style="background:${a.cor}22;color:${a.cor}"><i class="fa-solid ${a.icone}"></i></div>
        <p class="text-[9.5px] font-bold mt-1.5">${a.rot}</p>
      </div>`).join('');
  }
  window.rdIr = function (mod, aba, chave, sub) {
    if (chave) {
      const uso = _usoAtalhos();
      uso[chave] = (uso[chave] || 0) + 1;
      try { localStorage.setItem(LS_ATA, JSON.stringify(uso)); } catch (e) {}
    }
    try { mudarVisao(mod); } catch (e) {}
    if (aba) setTimeout(() => {
      try { finAba(aba); } catch (e) {}
      /* sub-painel alvo (ex.: Contas do Campo → 'contas') — sem ele a tela
         restaura o último sub acessado */
      if (sub) setTimeout(() => { try { if (typeof dfMudarSub === 'function') dfMudarSub(sub); } catch (e) {} }, 150);
    }, 280);
  };

  async function rdCarregarAlertas(token) {
    const box = document.getElementById('rd-alertas');
    if (!box) return;
    /* gates: congregações pendentes só para administradores;
       contas a pagar só para o dono (escopo fechado por ora) */
    const ehAdmin = (() => { try { return typeof sgeEhAdmin === 'function' && sgeEhAdmin(); } catch (e) { return false; } })();
    const dono = (() => { try { return !!(window.SIA && SIA.autorizado && SIA.autorizado()); } catch (e) { return false; } })();
    if (!ehAdmin && !dono) { box.innerHTML = ''; return; }
    try {
      const hoje = new Date();
      const mesAtual = _mesNome(hoje.getMonth()), anoAtual = String(hoje.getFullYear());
      const [rc, cg, df] = await Promise.all([
        ehAdmin ? api('listar_relatorios_caixa', null, token).catch(() => null) : Promise.resolve(null),
        ehAdmin ? api('listar_congregacoes', null, token).catch(() => null) : Promise.resolve(null),
        dono ? api('listar_despesas_fixas', { ano: anoAtual, mes: mesAtual }, token).catch(() => null) : Promise.resolve(null),
      ]);
      const rels = rc?.relatorios || rc?.dados || [];
      const congs = (cg?.dados || []).filter(c => c.ativo !== 0 && c.ativo !== false);
      /* progresso da SEMANA atual (o envio de caixa e semanal — medir o mes
         inteiro mostrava "pendente" permanente, ruído sem informação) */
      const semAtual = `${Math.min(5, Math.ceil(hoje.getDate() / 7))}ª Semana`;
      const enviaram = new Set(rels
        .filter(r => String(r.ano) === anoAtual && String(r.mes || '').toLowerCase() === mesAtual.toLowerCase()
          && String(r.semana || '') === semAtual)
        .map(r => String(r.congregacao || '').trim().toLowerCase()));
      const total = congs.length;
      const html = [];
      /* card só aparece com progresso parcial — 0 envios é início de semana
         (normal), 100% é semana completa: ambos sem alerta */
      if (ehAdmin && total && enviaram.size > 0 && enviaram.size < total) {
        const nomes = congs.map(c => String(c.nome || '').trim())
          .filter(n => !enviaram.has(n.toLowerCase()));
        html.push(`<div class="rd-alerta" style="background:rgba(217,119,6,.08);border:1px solid rgba(217,119,6,.25)" onclick="rdIr('financeiro','relatorio')">
          <i class="fa-solid fa-file-import text-[11px]" style="color:var(--color-primary)"></i>
          <p class="text-[11px] font-semibold flex-1"><b>${enviaram.size} de ${total} congregações</b> enviaram a ${semAtual.toLowerCase()} — faltam ${total - enviaram.size}: ${_esc(nomes.slice(0, 3).join(', '))}${nomes.length > 3 ? '…' : ''}</p>
          <i class="fa-solid fa-chevron-right text-[9px]" style="color:var(--text-subtle)"></i>
        </div>`);
      }
      /* contas a pagar vencendo nos próximos 7 dias (ou já vencidas) */
      const contas = (df?.dados || df?.despesas || [])
        .filter(d => String(d.forma || 'conta') === 'conta' && !d.pago_em && d.vencimento)
        .map(d => ({ ...d, _v: new Date(String(d.vencimento).slice(0, 10) + 'T00:00:00') }))
        .filter(d => !isNaN(d._v) && d._v <= new Date(hoje.getTime() + 7 * 864e5))
        .sort((a, b) => a._v - b._v);
      if (dono && contas.length) {
        const c = contas[0], venc = c._v < hoje;
        const diaBr = String(c._v.getDate()).padStart(2, '0') + '/' + String(c._v.getMonth() + 1).padStart(2, '0');
        html.push(`<div class="rd-alerta" style="background:${venc ? 'rgba(220,38,38,.08)' : 'rgba(20,184,166,.08)'};border:1px solid ${venc ? 'rgba(220,38,38,.28)' : 'rgba(20,184,166,.28)'}" onclick="rdIr('financeiro','despesas',null,'contas')">
          <i class="fa-solid fa-file-invoice text-[11px]" style="color:${venc ? 'var(--color-danger)' : '#14b8a6'}"></i>
          <p class="text-[11px] font-semibold flex-1"><b>${_esc(c.descricao || 'Conta')}</b> ${venc ? 'venceu dia' : 'vence dia'} ${diaBr}${contas.length > 1 ? ` · +${contas.length - 1} conta${contas.length > 2 ? 's' : ''} próxima${contas.length > 2 ? 's' : ''}` : ''}</p>
          <i class="fa-solid fa-chevron-right text-[9px]" style="color:var(--text-subtle)"></i>
        </div>`);
      }
      box.innerHTML = html.join('');
    } catch (e) { box.innerHTML = ''; }
  }

  /* ============================================================
     V2 MÓDULOS (piloto dono) — hero sticky + reskin profundo nas
     telas internas de Gestão, Missões, Secretaria, Comunidade,
     Acessos, Contábil e Portal do Membro. Só roda para o dono da
     SIA com o redesign ligado; demais usuários ficam no clássico.
     Estratégia: wrap das funções de render + transformação do
     header genérico em hero (extrai título/descrição e preserva
     os botões de ação originais).
     ============================================================ */
  const _v2on = () => { try { return rdAtivo() && _ehDono(); } catch (e) { return false; } };

  const V2_META = {
    gestao:     { cor: '#f59e0b',             icone: 'fa-chart-pie',   eyebrow: 'Gestão Unificada' },
    missoes:    { cor: '#fb923c',             icone: 'fa-globe',       eyebrow: 'Missões' },
    secretaria: { cor: '#f472b6',             icone: 'fa-dove',        eyebrow: 'Secretaria & Espiritual' },
    comunidade: { cor: 'var(--color-primary)', icone: 'fa-users',      eyebrow: 'Comunidade' },
    acessos:    { cor: '#f43f5e',             icone: 'fa-user-shield', eyebrow: 'Acessos e permissões' },
    membro:     { cor: '#6366f1',             icone: 'fa-user',        eyebrow: 'Portal do Membro' },
    contabil:   { cor: '#818cf8',             icone: 'fa-scale-balanced', eyebrow: 'Módulo Contábil' },
  };

  /* transforma o header genérico do módulo em hero sticky v2 */
  function _v2heroizar(meta) {
    if (!_v2on()) return;
    const dc = document.getElementById('dash-conteudo');
    if (!dc) return;
    if (dc.querySelector('.rdv2-hero')) { dc.classList.add('rdv2-mode'); return; }
    const hdr = dc.querySelector('.flex.items-center.gap-3');
    if (!hdr || !hdr.querySelector('h2')) { if (_v2on()) dc.classList.add('rdv2-mode'); return; }
    const h2 = hdr.querySelector('h2');
    const holder = h2.closest('div');
    const titulo = (h2.textContent || '').trim();
    const p = holder ? holder.querySelector('p') : null;
    const desc = p ? (p.textContent || '').trim() : '';
    /* ações originais (ajuda, voltar, selos) — filhos após o bloco do título */
    const kids = [...hdr.children];
    const extras = kids.slice(kids.indexOf(holder) + 1);
    const hero = document.createElement('div');
    hero.className = 'finv2-ctx rdv2-hero';
    hero.style.setProperty('--fc', meta.cor);
    hero.innerHTML = `
      <div class="finv2-ic"><i class="fa-solid ${meta.icone}"></i></div>
      <div class="flex-1 min-w-0">
        <p class="finv2-eyebrow">${meta.eyebrow}</p>
        <p class="finv2-titulo">${titulo}</p>
        ${desc ? `<p class="finv2-desc">${desc}</p>` : ''}
      </div>`;
    extras.forEach(x => { if (x.tagName === 'BUTTON' || x.querySelector('button,span')) hero.appendChild(x.cloneNode(true)); });
    hdr.replaceWith(hero);
    dc.classList.add('rdv2-mode');
  }

  /* envolve uma função de render: aplica hero+reskin após rodar */
  function _v2wrap(nome, meta) {
    const orig = window[nome];
    if (typeof orig !== 'function' || orig._v2) return;
    const w = function (...args) {
      const r = orig.apply(this, args);
      const aplicar = () => { try { _v2heroizar(meta); } catch (e) {} };
      try { aplicar(); } catch (e) {}
      if (r && typeof r.then === 'function') r.then(aplicar, aplicar);
      return r;
    };
    w._v2 = 1;
    window[nome] = w;
  }

  function _v2Instalar() {
    _v2wrap('renderGestao', V2_META.gestao);
    _v2wrap('renderMissoes', V2_META.missoes);
    _v2wrap('renderSecretaria', V2_META.secretaria);
    _v2wrap('renderComunidade', V2_META.comunidade);
    _v2wrap('renderAcessos', V2_META.acessos);
    _v2wrap('renderContabil', V2_META.contabil);
    _v2wrap('renderMembroInicio', V2_META.membro);
    _v2wrap('renderMembroCongregacao', V2_META.membro);
    _v2wrap('renderMembroComunidade', V2_META.membro);
    _v2wrap('renderMembroEstudos', V2_META.membro);
    _v2wrap('renderMembroFinanceiro', V2_META.membro);
    /* limpa o reskin ao trocar de visão — o próximo render decide se reaplica */
    const mv = window.mudarVisao;
    if (typeof mv === 'function' && !mv._v2) {
      const w = function (...args) {
        const dc = document.getElementById('dash-conteudo');
        if (dc) dc.classList.remove('rdv2-mode');
        return mv.apply(this, args);
      };
      w._v2 = 1;
      window.mudarVisao = w;
    }
  }

  /* ---------- boot ---------- */
  /* _v2Instalar no boot: mudarVisao e cia. são definidas em script
     inline do index.html, que executa DEPOIS deste arquivo */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { rdAplicar(); rdRenderMenuItem(); _v2Instalar(); });
  else { rdAplicar(); rdRenderMenuItem(); _v2Instalar(); }
  setInterval(() => { rdAplicar(); rdRenderMenuItem(); }, 4000);
})();
