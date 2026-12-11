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
      /* menu de abas interno (cards de entrada dos módulos) */
      .rd-on [onclick*="finAba("],.rd-on [onclick*="mudarSubAba"]{border-radius:14px !important}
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
        <div class="flex items-center justify-between gap-2">
          <p class="text-[9.5px] font-extrabold uppercase tracking-widest" style="color:var(--text-subtle)" id="rd-hero-per">Situação do mês</p>
          <span class="rd-chip" id="rd-hero-chip" style="background:var(--bg-input);color:var(--text-muted)">…</span>
        </div>
        <p class="mt-1.5 text-[26px] font-extrabold tabular-nums leading-none" id="rd-hero-val"><span class="sk inline-block" style="width:160px;height:26px"></span></p>
        <p class="text-[10.5px] font-semibold mt-1" style="color:var(--text-muted)" id="rd-hero-sub">Carregando…</p>
        <div class="mt-2" id="rd-hero-spark"></div>
        <div class="flex gap-5 mt-2 pt-2.5" style="border-top:1px dashed var(--border-color)">
          <div><p class="text-[9px] font-bold uppercase tracking-wider" style="color:var(--text-subtle)">Acumulado</p><p class="text-[13px] font-extrabold" id="rd-hero-acum">—</p></div>
          <div><p class="text-[9px] font-bold uppercase tracking-wider" style="color:var(--text-subtle)">P/ missões</p><p class="text-[13px] font-extrabold" id="rd-hero-mis">—</p></div>
        </div>
      </div>` : ''}

      <div class="rd-entra space-y-2 mb-3" id="rd-alertas" style="animation-delay:.18s"></div>

      <p class="rd-entra text-[9.5px] font-extrabold uppercase tracking-widest mb-2" style="color:var(--text-subtle);animation-delay:.24s">Ações rápidas</p>
      <div class="rd-entra grid grid-cols-4 gap-2.5 mb-3" style="animation-delay:.28s">
        <div class="rd-card rd-atalho p-3 text-center" onclick="rdIr('financeiro','relatorio')">
          <div class="w-10 h-10 mx-auto rounded-xl flex items-center justify-center" style="background:rgba(167,139,250,.14);color:#a78bfa"><i class="fa-solid fa-file-invoice-dollar"></i></div>
          <p class="text-[9.5px] font-bold mt-1.5">Envio de caixa</p>
        </div>
        <div class="rd-card rd-atalho p-3 text-center" onclick="rdIr('financeiro','prestacao')">
          <div class="w-10 h-10 mx-auto rounded-xl flex items-center justify-center" style="background:rgba(244,114,182,.14);color:#f472b6"><i class="fa-solid fa-clipboard-check"></i></div>
          <p class="text-[9.5px] font-bold mt-1.5">Conferência</p>
        </div>
        <div class="rd-card rd-atalho p-3 text-center" onclick="rdIr('dizimistas','semanal')">
          <div class="w-10 h-10 mx-auto rounded-xl flex items-center justify-center" style="background:rgba(5,150,105,.13);color:#059669"><i class="fa-solid fa-receipt"></i></div>
          <p class="text-[9.5px] font-bold mt-1.5">Lançamentos</p>
        </div>
        <div class="rd-card rd-atalho p-3 text-center" onclick="rdIr('financeiro','despesas')">
          <div class="w-10 h-10 mx-auto rounded-xl flex items-center justify-center" style="background:rgba(20,184,166,.13);color:#14b8a6"><i class="fa-solid fa-coins"></i></div>
          <p class="text-[9.5px] font-bold mt-1.5">Contas</p>
        </div>
      </div>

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

      ${admin ? `<div class="rd-card rd-entra p-4 mb-3" style="animation-delay:.4s">
        <div class="flex items-center justify-between gap-2 mb-1">
          <p class="text-[9.5px] font-extrabold uppercase tracking-widest" style="color:var(--text-subtle)"><i class="fa-solid fa-dove mr-1" style="color:#a78bfa"></i>Espiritual</p>
          <span class="rd-chip" style="background:rgba(167,139,250,.12);color:#a78bfa">Admin</span>
        </div>
        <p class="text-[11px] mb-1" style="color:var(--text-muted)" id="esp-periodo">—</p>
        <div id="esp-corpo"><div class="flex items-center gap-2.5 text-xs py-2" style="color:var(--text-muted)"><div class="spin"></div>Carregando…</div></div>
      </div>` : ''}

      ${D('versiculo') ? `<div class="rd-card rd-entra p-3.5 flex items-start gap-2.5" style="animation-delay:.46s">
        <i class="fa-solid fa-book-open text-[12px] mt-0.5" style="color:var(--color-primary)"></i>
        <div><p class="text-[11px] italic leading-relaxed">“${vTexto}”</p>
        <p class="text-[9.5px] font-bold mt-1" style="color:var(--color-primary)">— ${vRef}</p></div>
      </div>` : ''}`;

    rdAplicar();
    if (typeof carregarDashboard === 'function') carregarDashboard(s.token); // n-congs, n-membros, esp-corpo
    rdCarregarHero(s.token);
    rdCarregarAlertas(s.token);
  };

  /* ---------- atalhos ---------- */
  window.rdIr = function (mod, aba) {
    try { mudarVisao(mod); } catch (e) {}
    if (aba) setTimeout(() => { try { finAba(aba); } catch (e) {} }, 280);
  };

  /* ---------- herói: dados reais do movimento financeiro ---------- */
  async function rdCarregarHero(token) {
    const $id = x => document.getElementById(x);
    if (!$id('rd-hero-val')) return;
    try {
      const per = await api('listar_periodos_financeiros', null, token);
      const lista = per.periodos || per.dados || [];
      if (!lista.length) { $id('rd-hero-sub').textContent = 'Nenhum período importado ainda.'; return; }
      const mesIdx = p => (+p.ano) * 100 + MESES.findIndex(m => m.toLowerCase() === String(p.mes).toLowerCase());
      const ord = lista.slice().sort((a, b) => mesIdx(b) - mesIdx(a));
      let ultimo = null, mov = null, t = null;
      for (const p of ord.slice(0, 4)) {
        const tent = await api('carregar_movimento_financeiro', { ano: p.ano, mes: p.mes }, token).catch(() => null);
        const tot = _cfTotais(tent);
        if (tot) { ultimo = p; mov = tent; t = tot; break; }
      }
      if (!t) { $id('rd-hero-sub').textContent = 'Sem totais nos períodos recentes.'; return; }
      const anteriores = lista.filter(p => p.ano === ultimo.ano && mesIdx(p) < mesIdx(ultimo));
      const movsAnt = await Promise.all(anteriores.map(p => api('carregar_movimento_financeiro', { ano: p.ano, mes: p.mes }, token).catch(() => null)));
      const doAno = [t, ...movsAnt.map(_cfTotais).filter(Boolean)];

      $id('rd-hero-per').textContent = `${ultimo.mes} / ${ultimo.ano}` + (mov.escopo_resumo ? ' · ' + mov.escopo_resumo : '');
      $id('rd-hero-val').textContent = _brl(+t.total_entradas || 0);
      $id('rd-hero-sub').textContent = 'arrecadados no mês em todo o campo';
      $id('rd-hero-acum').textContent = _brl(doAno.reduce((a, x) => a + (+x.total_entradas || 0), 0));
      $id('rd-hero-mis').textContent = _brl(_cfMis(t, mov));

      // variação vs mês anterior
      const ant = movsAnt.map(_cfTotais).filter(Boolean)[0];
      const chip = $id('rd-hero-chip');
      if (chip) {
        if (ant && +ant.total_entradas) {
          const pct = ((+t.total_entradas - +ant.total_entradas) / Math.abs(+ant.total_entradas)) * 100;
          const up = pct >= 0;
          chip.innerHTML = `<i class="fa-solid fa-arrow-trend-${up ? 'up' : 'down'}"></i>${up ? '+' : ''}${pct.toFixed(1)}% vs mês passado`;
          chip.style.background = up ? 'rgba(5,150,105,.1)' : 'rgba(220,38,38,.1)';
          chip.style.color = up ? 'var(--color-success)' : 'var(--color-danger)';
        } else { chip.style.display = 'none'; }
      }

      // sparkline da arrecadação do ano (mais antigo → mais novo)
      const serie = movsAnt.map(_cfTotais).filter(Boolean).map(x => +x.total_entradas || 0).reverse();
      serie.push(+t.total_entradas || 0);
      const spark = $id('rd-hero-spark');
      if (spark && serie.length > 1) {
        const max = Math.max(...serie), min = Math.min(...serie), amp = (max - min) || 1;
        const W = 320, H = 54, n = serie.length;
        const px = i => (i / (n - 1)) * W;
        const py = v => H - 8 - ((v - min) / amp) * (H - 16);
        const pts = serie.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
        spark.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="w-full" style="height:46px">
          <polygon points="0,${H} ${pts} ${W},${H}" fill="var(--color-primary)" opacity=".12"/>
          <polyline points="${pts}" fill="none" stroke="var(--color-primary)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="${W}" cy="${py(serie[n - 1]).toFixed(1)}" r="3.5" fill="var(--color-primary)"/>
        </svg>`;
      } else if (spark) spark.innerHTML = '';
    } catch (e) {
      const s = $id('rd-hero-sub'); if (s) s.textContent = 'Financeiro indisponível no momento.';
    }
  }

  /* ---------- alertas vivos: congregações sem envio no mês ---------- */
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
