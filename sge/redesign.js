/* ============================================================
   REDESIGN (beta) — nova cara do Panorama, só para o dono da SIA.
   Mesma chave de gate da SIA: SIA.autorizado(). Liga/desliga no
   menu de engrenagem ("Novo visual"). Persiste em sge_rd.
   ============================================================ */
(function () {
  const LS_RD = 'sge_rd';
  const rdAtivo = () => {
    try { return !!(window.SIA && SIA.autorizado && SIA.autorizado()) && localStorage.getItem(LS_RD) !== '0'; }
    catch (e) { return false; }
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
      .rd-on tbody tr{transition:background .12s ease}
      .rd-on tbody tr:hover{background:var(--color-primary-light)}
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
      /* marca no topo de cada tela do conteúdo */
      .rd-on #dash-conteudo::before{content:'';display:block;height:3px;border-radius:99px;
        background:linear-gradient(90deg,var(--color-primary),transparent 70%);
        margin-bottom:12px;opacity:.8}
      /* itens de menu/aba viram cards de launcher — visível na 1ª tela de cada módulo */
      .rd-on [onclick*="finAba("],.rd-on [onclick*="mudarSubAba"]{
        background:var(--bg-card) !important;border:1px solid var(--border-color) !important;
        border-radius:16px !important;margin-bottom:6px;
        box-shadow:0 1px 2px rgba(15,23,42,.05),0 8px 20px -14px var(--card-glow,rgba(0,0,0,.15));
        transition:transform .14s ease,box-shadow .14s ease}
      .rd-on [onclick*="finAba("]:hover,.rd-on [onclick*="mudarSubAba"]:hover{transform:translateY(-2px)}
      /* header: subtítulo institucional só no novo visual */
      .rd-on .rd-sub{display:block !important}
      .rd-on #header-login{backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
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
    const autorizado = (() => { try { return !!(window.SIA && SIA.autorizado && SIA.autorizado()); } catch (e) { return false; } })();
    if (!autorizado) { if (item) item.remove(); return; }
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
        if (typeof fecharMenuEngrenagem === 'function') fecharMenuEngrenagem();
        if (typeof mudarVisao === 'function') { try { moduloAtual = ''; mudarVisao('dashboard'); } catch (e) {} }
      };
    }
    const on = rdAtivo();
    item.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles text-sm" style="color:${on ? 'var(--color-primary)' : 'var(--text-muted)'}"></i>
      <span style="color:var(--text-main)">Novo visual (beta)</span>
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
          <p class="text-[11px]" style="color:var(--text-muted)" id="fin-periodo">—</p>
        </div>
        <div id="fin-corpo"><div class="flex items-center gap-2.5 text-xs py-2" style="color:var(--text-muted)"><div class="spin"></div>Carregando…</div></div>
      </div>` : ''}

      ${admin ? `<div class="rd-card rd-entra p-4 mb-3" style="animation-delay:.16s">
        <div class="flex items-center justify-between gap-2 mb-1">
          <p class="text-[9.5px] font-extrabold uppercase tracking-widest" style="color:var(--text-subtle)"><i class="fa-solid fa-dove mr-1" style="color:#a78bfa"></i>Espiritual</p>
          <p class="text-[11px]" style="color:var(--text-muted)" id="esp-periodo">—</p>
        </div>
        <div id="esp-corpo"><div class="flex items-center gap-2.5 text-xs py-2" style="color:var(--text-muted)"><div class="spin"></div>Carregando…</div></div>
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
    if (typeof carregarDashboard === 'function') carregarDashboard(s.token); // n-congs, n-membros, fin-corpo, esp-corpo
    rdCarregarAlertas(s.token);
  };

  /* ---------- atalhos rápidos por costume de uso ---------- */
  const LS_ATA = 'sge_atalhos_uso';
  const RD_CANDIDATOS = [
    { k: 'fin.relatorio',  rot: 'Envio de caixa', icone: 'fa-file-invoice-dollar', cor: '#a78bfa', mod: 'financeiro', aba: 'relatorio' },
    { k: 'fin.prestacao',  rot: 'Conferência',    icone: 'fa-clipboard-check',     cor: '#f472b6', mod: 'financeiro', aba: 'prestacao' },
    { k: 'diz.semanal',    rot: 'Lançamentos',    icone: 'fa-receipt',             cor: '#059669', mod: 'dizimistas', aba: 'semanal' },
    { k: 'fin.despesas',   rot: 'Contas',         icone: 'fa-coins',               cor: '#14b8a6', mod: 'financeiro', aba: 'despesas' },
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
      <div class="rd-card rd-atalho p-3 text-center" onclick="rdIr('${a.mod}','${a.aba}','${a.k}')">
        <div class="w-10 h-10 mx-auto rounded-xl flex items-center justify-center" style="background:${a.cor}22;color:${a.cor}"><i class="fa-solid ${a.icone}"></i></div>
        <p class="text-[9.5px] font-bold mt-1.5">${a.rot}</p>
      </div>`).join('');
  }
  window.rdIr = function (mod, aba, chave) {
    if (chave) {
      const uso = _usoAtalhos();
      uso[chave] = (uso[chave] || 0) + 1;
      try { localStorage.setItem(LS_ATA, JSON.stringify(uso)); } catch (e) {}
    }
    try { mudarVisao(mod); } catch (e) {}
    if (aba) setTimeout(() => { try { finAba(aba); } catch (e) {} }, 280);
  };

  async function rdCarregarAlertas(token) {
    const box = document.getElementById('rd-alertas');
    if (!box) return;
    try {
      const hoje = new Date();
      const mesAtual = _mesNome(hoje.getMonth()), anoAtual = String(hoje.getFullYear());
      const [rc, cg] = await Promise.all([
        api('listar_relatorios_caixa', null, token).catch(() => null),
        api('listar_congregacoes', null, token).catch(() => null),
      ]);
      const rels = rc?.relatorios || rc?.dados || [];
      const congs = (cg?.dados || []).filter(c => c.ativo !== 0 && c.ativo !== false);
      const enviaram = new Set(rels
        .filter(r => String(r.ano) === anoAtual && String(r.mes || '').toLowerCase() === mesAtual.toLowerCase())
        .map(r => String(r.congregacao || '').trim().toLowerCase()));
      const faltam = congs.filter(c => !enviaram.has(String(c.nome || '').trim().toLowerCase()));
      const html = [];
      if (faltam.length && congs.length) {
        html.push(`<div class="rd-alerta" style="background:rgba(217,119,6,.08);border:1px solid rgba(217,119,6,.25)" onclick="rdIr('financeiro','prestacao')">
          <i class="fa-solid fa-file-import text-[11px]" style="color:var(--color-primary)"></i>
          <p class="text-[11px] font-semibold flex-1"><b>${faltam.length} congregação${faltam.length > 1 ? 'ões' : ''}</b> ainda não enviou relatório de ${_mesNome(hoje.getMonth()).toLowerCase()} — ${faltam.slice(0, 3).map(c => _esc(c.nome)).join(', ')}${faltam.length > 3 ? '…' : ''}</p>
          <i class="fa-solid fa-chevron-right text-[9px]" style="color:var(--text-subtle)"></i>
        </div>`);
      }
      box.innerHTML = html.join('');
    } catch (e) { box.innerHTML = ''; }
  }

  /* ---------- boot ---------- */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { rdAplicar(); rdRenderMenuItem(); });
  else { rdAplicar(); rdRenderMenuItem(); }
  setInterval(() => { rdAplicar(); rdRenderMenuItem(); }, 4000);
})();
