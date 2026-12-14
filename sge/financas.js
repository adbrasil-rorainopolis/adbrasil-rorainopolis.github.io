/* ============================================================================
   SGE Mobile — Financeiro & Tesouraria / Rol de Dizimistas (somente leitura)
   Replica core/sge_bridge.py: listar_membros_dizimistas,
   obter_historico_dizimos_membro, obter_historico_congregacoes_membro
   Depende de: api(), sessao(), toast(), brl(), MESES, SGEG (gestao.js)
   ============================================================================ */
(function(){
'use strict';

const MESES_ORD = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const moeda = v => brl(num(v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const el = id => document.getElementById(id);
const cf = s => String(s ?? '').toLowerCase().trim();
const cfq = s => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

const F = {
  membros: null,            // cache lista completa (nuvem)
  lancPorAno: {},           // cache lançamentos por ano
  lancTodos: null,          // cache lançamentos completos (frequência)
  histCongs: null,          // cache histórico congregações
  filtros: { conselho: 'Todos', congregacao: 'Todas', status: 'Todos', busca: '' },
  membroSel: null,
  aba: 'rol',
  sem: { ano: String(new Date().getFullYear()), mes: MESES_ORD[new Date().getMonth()], semana: 'Semana 1',
    conselho: 'Todos', congregacao: 'Todas', situacao: 'todos', forma: 'todos', busca: '', lancs: {}, fechada: false, fechPorAno: {} },
  fq: { ano: String(new Date().getFullYear()), mes: MESES_ORD[new Date().getMonth()], conselho: 'Todos', congregacao: 'Todas', perfil: 'Todos', faixa: null, dados: null },
};

/* ---------- parsing de moeda (paridade com _parse_valor_moeda) ---------- */
function parseValor(v){
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return v;
  let s = String(v).trim().replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}
const _numPeriodo = (ano, mes) => { const a = parseInt(ano, 10) || 0; const m = MESES_ORD.indexOf(mes) + 1 || 1; return a * 100 + m; };
const _idMatch = (campo, id) => {
  const c = String(campo ?? '').trim(), i = String(id ?? '').trim();
  const n = parseInt(i, 10);
  return c === i || (Number.isFinite(n) && c === String(n).padStart(6, '0'));
};

/* ---------- camada de dados ---------- */
async function carregarMembros(force = false){
  if (F.membros && !force) return F.membros;
  const res = await api('listar_membros', null, sessao()?.token);
  F.membros = res?.dados || res?.membros || res || [];
  if (!Array.isArray(F.membros)) F.membros = [];
  return F.membros;
}
async function carregarLancamentosAno(ano){
  const a = String(ano);
  if (!F.lancPorAno[a]) F.lancPorAno[a] = (async () => {
    /* A API devolve no máx. 1000 linhas por chamada (teto do PostgREST) e a
       tabela já passou disso — busca mês a mês para não perder lançamentos. */
    const partes = await Promise.all(MESES_ORD.map(mes =>
      api('listar_lancamentos', { ano: a, mes }, sessao()?.token)));
    return partes.flatMap(res => res?.dados || res || []);
  })().catch(e => { F.lancPorAno[a] = null; throw e; });
  return F.lancPorAno[a];
}
async function carregarTodosLancamentos(){
  if (!F.lancTodos) F.lancTodos = (async () => {
    const res = await api('listar_lancamentos', null, sessao()?.token);
    const dados = res?.dados || res || [];
    if (!Array.isArray(dados) || dados.length < 1000) return dados;
    /* Resposta no teto de 1000 pode estar truncada — refaz ano a ano. */
    const anos = new Set(dados.map(r => String(r.ano || '').trim()).filter(Boolean));
    const hoje = new Date().getFullYear();
    for (let a = hoje - 3; a <= hoje + 1; a++) anos.add(String(a));
    const listas = await Promise.all([...anos].map(carregarLancamentosAno));
    return listas.flat();
  })().catch(e => { F.lancTodos = null; throw e; });
  return F.lancTodos;
}
async function carregarHistoricoCongs(){
  if (!F.histCongs) F.histCongs = (async () => {
    const res = await api('listar_historico_congregacoes', null, sessao()?.token);
    return res?.dados || res || [];
  })();
  return F.histCongs;
}

/* ---------- listar_membros_dizimistas (paridade desktop) ---------- */
function listarMembrosDizimistas({ conselho = 'Todos', congregacao = 'Todas', busca = '', status = 'Todos' } = {}){
  const termo = cfq(busca);
  const out = [];
  for (const m of (F.membros || [])){
    if (String(m.excluido_em ?? '').trim()) continue;
    const cons = m.conselho || 'Conselho 1';
    const cong = m.congregacao || 'Sede';
    const nome = m.nome || 'Membro Sem Nome';
    const tel = m.telefone || '-';
    const inativo = !!(String(m.data_inativacao ?? '').trim() && !String(m.data_reativacao ?? '').trim());
    if (!['Todos', 'Todas', '', null].includes(conselho) && cf(cons) !== cf(conselho)) continue;
    if (!['Todas', 'Todos', '', null].includes(congregacao) && cf(cong) !== cf(congregacao)) continue;
    const telLimpo = String(tel).replace(/\D/g, '');
    const temTel = tel && tel !== '-' && telLimpo.length >= 8;
    if (status === 'Ativos' && inativo) continue;
    if (status === 'Inativos' && !inativo) continue;
    if (status === 'Com Telefone' && !temTel) continue;
    if (status === 'Sem Telefone' && temTel) continue;
    if (termo && !cfq(nome).includes(termo) && !cf(m.id).includes(termo) && !cf(tel).includes(termo)) continue;
    out.push({ id: m.id, nome, conselho: cons, congregacao: cong, telefone: tel,
      status: inativo ? 'Inativo' : 'Ativo', data_inativacao: m.data_inativacao || '' });
  }
  out.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return out;
}

/* ---------- obter_historico_dizimos_membro (paridade desktop) ---------- */
async function obterHistoricoDizimos(idMembro, anoDe, mesDe, anoAte, mesAte){
  const mId = String(idMembro ?? '').trim();
  const mem = (F.membros || []).find(x => _idMatch(x.id, mId));
  const pIni = _numPeriodo(anoDe, mesDe), pFim = _numPeriodo(anoAte, mesAte);
  const anos = new Set();
  for (let a = parseInt(anoDe, 10); a <= parseInt(anoAte, 10); a++) anos.add(String(a));
  if (!anos.size) anos.add(String(anoDe || new Date().getFullYear()));
  const listas = await Promise.all([...anos].map(carregarLancamentosAno));
  const rows = listas.flat().filter(r => _idMatch(r.id, mId));

  const historico = []; let total = 0;
  for (const r of rows){
    const p = _numPeriodo(r.ano, r.mes);
    if (pIni && p < pIni) continue;
    if (pFim && p > pFim) continue;
    const v = parseValor(r.valor);
    if (v <= 0) continue; // semana zerada não é contribuição — paridade com meu_financeiro
    let forma = 'Espécie';
    try {
      const parcelas = typeof r.detalhes_parcelas === 'string' ? JSON.parse(r.detalhes_parcelas || '[]') : (r.detalhes_parcelas || []);
      const e = (parcelas || []).reduce((a, i) => a + parseValor(i?.especie), 0);
      const x = (parcelas || []).reduce((a, i) => a + parseValor(i?.pix), 0);
      forma = e > 0 && x > 0 ? 'Misto' : x > 0 ? 'PIX / Transferência' : 'Espécie';
    } catch(_){}
    total += v;
    historico.push({ ano: String(r.ano ?? ''), mes: String(r.mes ?? ''), semana: String(r.semana ?? ''),
      valor: v, forma, data: String(r.data_envio || '-'), status: String(r.status || 'Enviado'),
      conselho: r.destino_conselho || mem?.conselho || 'Conselho 1',
      congregacao: r.destino_congregacao || mem?.congregacao || 'Sede' });
  }
  historico.sort((a, b) => (+b.ano) - (+a.ano) || MESES_ORD.indexOf(a.mes) - MESES_ORD.indexOf(b.mes) || a.semana.localeCompare(b.semana));
  return { sucesso: true,
    membro: { id: mId, nome: mem?.nome || mId, conselho: mem?.conselho || 'Conselho 1', congregacao: mem?.congregacao || 'Sede' },
    total_registros: historico.length, total_acumulado: total, historico };
}

/* ---------- obter_historico_congregacoes_membro (paridade desktop) ---------- */
async function obterHistoricoCongregacoes(idMembro){
  const mId = String(idMembro ?? '').trim();
  const mem = (F.membros || []).find(x => _idMatch(x.id, mId));
  const consM = mem?.conselho || 'Conselho 1', congM = mem?.congregacao || 'Sede';
  const todos = await carregarHistoricoCongs();
  const regs = (todos || [])
    .filter(r => _idMatch(r.id_membro, mId))
    .map(r => ({ conselho: r.conselho || consM, congregacao: r.congregacao || congM,
      data_inicio: r.data_inicio || '01/2026', data_fim: r.data_fim || 'Ativo',
      status: r.status || 'Ativo', data_efetivacao: r.data_efetivacao || '' }))
    .sort((a, b) => String(b.data_inicio).localeCompare(String(a.data_inicio)));
  if (!regs.length) regs.push({ conselho: consM, congregacao: congM, data_inicio: '01/2026', data_fim: 'Ativo', status: 'Ativo', data_efetivacao: '' });
  return { sucesso: true, membro: { id: mId, nome: mem?.nome || mId, conselho: consM, congregacao: congM }, historico: regs };
}

/* ===================== UI — Rol de Dizimistas ===================== */
const selF = (id, opts, val, onchange) => `<select id="${id}" ${onchange ? `onchange="${onchange}"` : ''} class="px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;

/* Metadados das seções — nomes alinhados ao desktop (sidebar do Hub Financeiro) */
const FIN_ABAS_META = {
  rol:        { nome: 'Rol de Dizimistas',       desc: 'Cadastro dos irmãos dizimistas',            icone: 'fa-users-line',          cor: '#38bdf8' },
  frequencia: { nome: 'Frequência',                desc: 'Assiduidade e evolução por competência',   icone: 'fa-calendar-check',      cor: '#34d399' },
  analise:    { nome: 'Análise por Congregação', desc: 'Fotografia dos dizimistas por congregação — mensal ou anual', icone: 'fa-chart-pie', cor: '#f59e0b' },
  semanal:    { nome: 'Lançamentos Semanais',      desc: 'Dízimos e ofertas por irmão e semana',      icone: 'fa-receipt',             cor: '#f59e0b' },
  livro:      { nome: 'Livro de Dizimistas',       desc: 'Livro oficial mensal e anual — digital e exportável', icone: 'fa-book-open', cor: '#d4af37' },
  mapa:       { nome: 'Mapa de Arrecadação',       desc: 'Dízimos por congregação e semana (TB/PIX × espécie)', icone: 'fa-map', cor: '#22d3ee' },
  relatorio:  { nome: 'Envio de Caixa',            desc: 'Fechamento e envio semanal',               icone: 'fa-file-invoice-dollar', cor: '#a78bfa' },
  prestacao:  { nome: 'Conferência de Caixa',      desc: 'Gestão e recebimento das congregações',    icone: 'fa-clipboard-check',     cor: '#f472b6' },
  orcamentos: { nome: 'Eventos Diversos',         desc: 'Orçamentos e eventos do campo',            icone: 'fa-note-sticky',         cor: '#22d3ee' },
  movfin:     { nome: 'Movimento do Campo',       desc: 'Grade semanal por congregação — alimenta movimento e origem', icone: 'fa-table-list', cor: '#f43f5e' },
  prebenda:   { nome: 'Prebenda Pastoral',        desc: 'Prebendas dos pastores — acesso restrito', icone: 'fa-hand-holding-dollar', cor: '#f59e0b' },
  despesas:   { nome: 'Contas do Campo',          desc: 'Contas a pagar, cartão, combustível e extrato de despesas', icone: 'fa-file-invoice-dollar', cor: '#14b8a6' },
  prestconv:  { nome: 'Prestação Convencional',   desc: 'Convencional, Missões, S.O.S e Auxílio + recibo', icone: 'fa-file-invoice-dollar', cor: '#f59e0b' },
};
const FIN_ABAS_ORDEM = ['relatorio', 'prestacao', 'orcamentos', 'movfin', 'prebenda', 'despesas', 'prestconv'];
/* Dizimistas virou módulo próprio (paridade desktop) — ids locais -> ids do catálogo */
const DIZ_ABAS_ORDEM = ['rol', 'frequencia', 'analise', 'semanal', 'mapa', 'livro'];
const DIZ2CAT = { rol: 'membros', frequencia: 'frequencia', analise: 'analise', semanal: 'lancamentos', mapa: 'arrecadacao', livro: 'livro' };
const DIZ_TELA_META = {
  rol:        { nome: 'Rol de Dizimistas',       desc: 'Cadastro dos irmãos dizimistas',            icone: 'fa-users-line',     cor: '#a78bfa' },
  frequencia: { nome: 'Frequência',              desc: 'Assiduidade e evolução por competência',   icone: 'fa-calendar-check', cor: '#34d399' },
  analise:    { nome: 'Análise por Congregação', desc: 'Fotografia dos dizimistas de cada congregação — mensal ou anual', icone: 'fa-chart-pie', cor: '#f59e0b' },
  semanal:    { nome: 'Lançamentos Semanais',    desc: 'Dízimos e ofertas por irmão e semana',     icone: 'fa-receipt',        cor: '#f59e0b' },
  mapa:       { nome: 'Mapa de Arrecadação',       desc: 'Dízimos por congregação e semana (TB/PIX × espécie)', icone: 'fa-map', cor: '#22d3ee' },
  livro:      { nome: 'Livro de Dizimistas',     desc: 'Livro oficial mensal e anual — exportável', icone: 'fa-book-open',      cor: '#d4af37' },
};

window.renderFinanceiro = function(){
  el('dash-conteudo').innerHTML = `
    <div class="space-y-3">
      <div class="flex items-center gap-3 pb-3 border-b" style="border-color:var(--border-color)">
        <div class="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0" style="background:rgba(139,92,246,.12)"><i class="fa-solid fa-hand-holding-dollar text-lg text-purple-400"></i></div>
        <div class="flex-1 min-w-0"><h2 class="font-bold text-sm">Financeiro & Tesouraria</h2><p class="text-[10px] opacity-60">Caixa, movimento e prestação de contas</p></div>
      </div>
      <div id="fin-menu"></div>
      <div id="fin-ctx" class="hidden"></div>
      <div id="fin-sub"></div>
    </div>
`;
  F.origem = 'fin';
  F.aba = null;
  finMenu();
};

/* ===================== MÓDULO DIZIMISTAS (top-level) ===================== */
window.renderDizimistas = function(){
  el('dash-conteudo').innerHTML = `
    <div class="space-y-3">
      <div class="flex items-center gap-3 pb-3 border-b" style="border-color:var(--border-color)">
        <div class="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0" style="background:rgba(168,85,247,.12)"><i class="fa-solid fa-hand-holding-dollar text-lg text-purple-400"></i></div>
        <div class="flex-1 min-w-0"><h2 class="font-bold text-sm">Dizimistas</h2><p class="text-[10px] opacity-60">Rol, frequência, lançamentos semanais e livro oficial</p></div>
      </div>
      <div id="fin-menu"></div>
      <div id="fin-ctx" class="hidden"></div>
      <div id="fin-sub"></div>
    </div>
`;
  F.origem = 'diz';
  F.aba = null;
  dizMenu();
};

/* Menu do módulo em tiles (novo visual): mesmo conteúdo, grid 2 colunas
   com ícone em chip colorido. Só se gera quando rdAtivo() — o layout
   clássico de lista fica intacto fora do modo novo. */
function _rdTiles(grupos, meta, permitida){
  if (!(window.rdAtivo && rdAtivo())) return null;
  const blocos = grupos.map(g => {
    const itens = g.abas.filter(permitida);
    if (!itens.length) return '';
    return `<div>
      <p class="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-widest px-1 mb-1.5" style="color:var(--text-muted)"><i class="fa-solid ${g.icone} text-[8px] opacity-60"></i>${g.titulo}</p>
      <div class="rd-tiles">
      ${itens.map(t => {
        const m = meta[t];
        return `<button onclick="finAba('${t}')" class="rd-tile">
          <span class="rd-tile-ic" style="background:${m.cor}22;color:${m.cor}"><i class="fa-solid ${m.icone}"></i></span>
          <b>${m.nome}</b><span>${m.desc}</span>
        </button>`;
      }).join('')}
      </div>
    </div>`;
  }).filter(Boolean).join('');
  return blocos || null;
}

window.dizMenu = function(){
  F.aba = null;
  el('dash-conteudo')?.classList.remove('fin-v2-mode');
  el('fin-ctx')?.classList.add('hidden');
  const sub = el('fin-sub'); if (sub) { sub.innerHTML = ''; sub.classList.remove('fin-v2'); }
  const menu = el('fin-menu'); if (!menu) return;
  const grupos = [
    { titulo: 'Irmãos e acompanhamento', icone: 'fa-users',      abas: ['rol', 'frequencia', 'analise'] },
    { titulo: 'Movimento',               icone: 'fa-receipt',    abas: ['semanal'] },
    { titulo: 'Registros',               icone: 'fa-book',       abas: ['mapa', 'livro'] },
  ];
  const tiles = _rdTiles(grupos, DIZ_TELA_META, dizAbaPermitida);
  if (tiles) {
    menu.innerHTML = `<div id="diz-panorama"></div><div class="space-y-4">${tiles}</div>`;
    menu.classList.remove('hidden');
    _dizPanorama();
    return;
  }
  const blocos = grupos.map(g => {
    const itens = g.abas.filter(dizAbaPermitida);
    if (!itens.length) return '';
    return `<div>
      <p class="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-widest px-1 mb-1.5" style="color:var(--text-muted)"><i class="fa-solid ${g.icone} text-[8px] opacity-60"></i>${g.titulo}</p>
      <div class="border rounded-2xl divide-y overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
      ${itens.map(t => {
        const m = DIZ_TELA_META[t];
        return `<button onclick="finAba('${t}')" class="w-full flex items-center gap-3 px-3.5 py-3 text-left cursor-pointer" style="color:var(--text-main)">
          <i class="fa-solid ${m.icone} w-7 text-center text-base" style="color:${m.cor}"></i>
          <span class="flex-1 min-w-0"><b class="text-xs block">${m.nome}</b><span class="text-[9px] opacity-55 block leading-snug">${m.desc}</span></span>
          <i class="fa-solid fa-chevron-right text-[10px] opacity-40 shrink-0"></i>
        </button>`;
      }).join('')}
      </div>
    </div>`;
  }).filter(Boolean).join('');
  menu.innerHTML = `<div id="diz-panorama"></div><div class="space-y-4">${blocos}</div>` || '<p class="text-[10px] opacity-50 text-center py-4">Nenhuma área liberada.</p>';
  menu.classList.remove('hidden');
  _dizPanorama();
};

/* Panorama do módulo — card na abertura: ativos, arrecadado do mês,
   fidelidade (via engine da Frequência) e alerta de afastados 3+ semanas. */
async function _dizPanorama(){
  const box = el('diz-panorama'); if (!box) return;
  box.innerHTML = `<div class="border rounded-2xl p-3 mb-3 text-xs flex items-center gap-2" style="background:var(--bg-card);border-color:var(--border-color);color:var(--text-muted)"><div class="spin"></div>Carregando panorama…</div>`;
  try {
    await carregarMembros();
    const lanc = await carregarTodosLancamentos();
    const hoje = new Date();
    const refP = hoje.getFullYear() * 12 + hoje.getMonth();
    const semAtual = Math.min(5, Math.ceil(hoje.getDate() / 7));
    let arrecadado = 0; const ultimos = {}; const contrib = {};
    for (const r of lanc){
      const v = parseValor(r.valor); if (v <= 0) continue;
      const per = _periodoIdx(r.ano, r.mes); if (per === null) continue;
      const ch = _normIdMembro(r.id); if (!ch) continue;
      if (per === refP) arrecadado += v;
      (contrib[ch] = contrib[ch] || new Set()).add(per);
      const sem = _numSemana(r.semana);
      if (!ultimos[ch] || per > ultimos[ch][0] || (per === ultimos[ch][0] && sem > ultimos[ch][1])) ultimos[ch] = [per, sem];
    }
    const janelaAtv = [refP - 4, refP - 3, refP - 2, refP - 1, refP];
    let ativos = 0; const afast = [];
    for (const m of (F.membros || [])){
      if (String(m.excluido_em ?? '').trim()) continue;
      if (String(m.data_inativacao ?? '').trim() && !String(m.data_reativacao ?? '').trim()) continue;
      const pers = contrib[_normIdMembro(m.id)];
      if (pers && janelaAtv.filter(p => pers.has(p)).length >= 3) ativos++;
      const u = ultimos[_normIdMembro(m.id)];
      const semAgo = u ? Math.max(0, (refP - u[0]) * 5 + (semAtual - u[1])) : 999;
      if (semAgo >= 3) afast.push({ nome: String(m.nome || ''), cong: _nomeCongExib(m.congregacao), semanas: semAgo, ult: u ? `${u[1]}ª sem. · ${_rotuloPeriodo(u[0])}` : 'Nunca contribuiu' });
    }
    afast.sort((a, b) => b.semanas - a.semanas);
    const fqRes = await dadosFrequenciaBI({ ano: String(hoje.getFullYear()), mes: MESES_ORD[hoje.getMonth()], conselho: 'Todos', congregacao: 'Todas' }).catch(() => null);

    /* Stories do ano — calculadas dos mesmos lançamentos já carregados. */
    const anoRef = Math.floor(refP / 12);
    const congPorId = {};
    for (const m of (F.membros || [])) congPorId[_normIdMembro(m.id)] = m.congregacao;
    let totAno = 0, qtdAno = 0; const porMes = {}, porCong = {}; const contribAno = new Set();
    for (const r of lanc){
      const v = parseValor(r.valor); if (v <= 0) continue;
      const per = _periodoIdx(r.ano, r.mes); if (per === null) continue;
      if (Math.floor(per / 12) !== anoRef) continue;
      totAno += v; qtdAno++;
      const ch = _normIdMembro(r.id); contribAno.add(ch);
      porMes[per] = (porMes[per] || 0) + v;
      const cg = cf(r.destino_congregacao) ? String(r.destino_congregacao) : String(congPorId[ch] || '—');
      porCong[cg] = (porCong[cg] || 0) + v;
    }
    const mesesLanc = Object.keys(porMes).length;
    const melhorPer = Object.entries(porMes).sort((a, b) => b[1] - a[1])[0];
    const melhorCong = Object.entries(porCong).sort((a, b) => b[1] - a[1])[0];
    const story = (cor, icone, valor, rotulo, sub) => `<div class="border rounded-xl px-2.5 pt-2.5 pb-2 min-w-0 relative overflow-hidden" style="background:linear-gradient(135deg, ${cor}14, transparent 55%), var(--bg-input);border-color:${cor}40">
      <div class="flex items-center gap-1.5 mb-1"><span class="w-5 h-5 rounded-lg flex items-center justify-center shrink-0" style="background:${cor}26;color:${cor}"><i class="fa-solid ${icone} text-[9px]"></i></span><span class="text-[7px] font-bold uppercase tracking-wide leading-tight truncate" style="color:var(--text-muted)">${rotulo}</span></div>
      <b class="text-[12px] block truncate leading-tight" style="color:${cor}">${valor}</b>${sub ? `<span class="text-[8px] block mt-0.5 truncate" style="color:var(--text-subtle)">${sub}</span>` : ''}</div>`;
    const stories = totAno > 0 || qtdAno > 0 ? `<div class="grid grid-cols-2 gap-1.5 mt-2.5">
      ${story('#34d399', 'fa-sack-dollar', moeda(totAno), 'Arrecadado no ano', `${contribAno.size} contribuintes`)}
      ${story('#38bdf8', 'fa-receipt', String(qtdAno), 'Lançamentos no ano', `${mesesLanc} meses com valores`)}
      ${melhorPer ? story('#fbbf24', 'fa-trophy', MESES_ORD[melhorPer[0] % 12], 'Maior mês', moeda(melhorPer[1])) : ''}
      ${mesesLanc ? story('#a78bfa', 'fa-chart-line', moeda(totAno / mesesLanc), 'Média mensal', '') : ''}
      ${melhorCong ? story('#22d3ee', 'fa-church', esc(melhorCong[0]), 'Congregação destaque', moeda(melhorCong[1])) : ''}
      ${story('#f472b6', 'fa-users', String(contribAno.size), 'Contribuintes no ano', `${hoje.getFullYear()}`)}
    </div>` : '';

    const lista = afast.length ? '' : `<p class="text-[10px] font-bold text-emerald-500"><i class="fa-solid fa-circle-check mr-1"></i>Nenhum dizimista afastado há 3+ semanas.</p>`;
    box.innerHTML = `<div class="mb-3 space-y-3">
      <div class="border rounded-2xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex items-center justify-between mb-2.5"><p class="text-[10px] font-extrabold uppercase tracking-widest" style="color:var(--text-muted)"><i class="fa-solid fa-gauge-high mr-1 text-purple-400"></i>Panorama · ${MESES_ORD[hoje.getMonth()]}/${hoje.getFullYear()}</p><button onclick="finAba('frequencia')" class="text-[9px] font-bold cursor-pointer" style="color:#34d399">Ver frequência ›</button></div>
        <div class="flex items-center gap-3.5">
          <div><b class="text-4xl font-black leading-none">${ativos}</b><span class="text-[8px] block mt-1 leading-snug" style="color:var(--text-muted)">dizimistas ativos<br>3+ meses nos últimos 5</span></div>
          <div class="flex-1 border-l pl-3.5 space-y-1" style="border-color:var(--border-color)">
            <div class="flex items-baseline justify-between"><b class="text-xs text-emerald-500">${moeda(arrecadado)}</b><span class="text-[8px] uppercase" style="color:var(--text-muted)">arrecadado</span></div>
            <div class="flex items-baseline justify-between"><b class="text-xs text-sky-400">${fqRes?.taxa_fidelidade || '—'}</b><span class="text-[8px] uppercase" style="color:var(--text-muted)">fidelidade</span></div>
            <div class="flex items-baseline justify-between"><b class="text-xs ${afast.length ? 'text-red-400' : 'text-emerald-500'}">${afast.length}</b><span class="text-[8px] uppercase" style="color:var(--text-muted)">afastados</span></div>
          </div>
        </div>
        ${stories}
      </div>
      ${lista}</div>`;
  } catch(e){ box.innerHTML = `<p class="text-[10px] text-amber-500 px-1 mb-2"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Panorama indisponível: ${esc(e.message || '')}</p>`; }
}

/* Permissão das abas do módulo Dizimistas (ids locais -> catálogo) */
function dizAbaPermitida(t){
  const cat = DIZ2CAT[t] || t;
  if (t === 'livro') return sgeSubAbaDizPermitida('livro') || sgeSubAbaDizPermitida('lancamentos');
  return sgeSubAbaDizPermitida(cat);
}

/* ===================== MAPA DE ARRECADAÇÃO (somente leitura) ===================== */
/* Espelho da ex-Origem dos Valores do desktop: dízimos por semana × congregação,
   alimentado automaticamente pelos Lançamentos Semanais (trigger na nuvem). */
const MAPA_ARQ = { ano: String(new Date().getFullYear()), mes: MESES_ORD[new Date().getMonth()], sem: 1 };

window.mapaRenderTela = function(){
  el('fin-sub').innerHTML = `
    <div class="space-y-3">
      <div class="border rounded-2xl p-3 space-y-2" style="background:var(--bg-card);border-color:var(--border-color)">
        <p class="text-[10px] font-extrabold uppercase tracking-widest" style="color:var(--text-muted)"><i class="fa-solid fa-map mr-1 text-cyan-400"></i>Mapa de Arrecadação</p>
        <div class="flex items-end gap-2"><button onclick="mapaMesNav(-1)" title="Mês anterior" class="w-8 h-8 shrink-0 rounded-lg border cursor-pointer flex items-center justify-center" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><i class="fa-solid fa-chevron-left text-xs"></i></button>
          <div class="flex-1 grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano</span>
            <select id="mapa-ano" onchange="mapaMudouFiltro()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
              ${[2024, 2025, 2026, 2027].map(a => `<option ${String(a) === MAPA_ARQ.ano ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Mês</span>
            <select id="mapa-mes" onchange="mapaMudouFiltro()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
              ${MESES_ORD.map(m => `<option ${m === MAPA_ARQ.mes ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
          </div>
          <button onclick="mapaMesNav(1)" title="Próximo mês" class="w-8 h-8 shrink-0 rounded-lg border cursor-pointer flex items-center justify-center" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><i class="fa-solid fa-chevron-right text-xs"></i></button>
        </div>
        <div class="flex gap-1.5">${[1, 2, 3, 4, 5, 0].map(w => `<button data-mapa-sem="${w}" onclick="mapaSelSemana(${w})" class="${w ? 'flex-1' : 'flex-[1.8] px-1'} py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer" style="border-color:var(--border-color);${w === MAPA_ARQ.sem ? 'background:var(--color-primary);color:#fff' : 'background:var(--bg-input)'}">${w ? w + 'ª' : 'Completo'}</button>`).join('')}</div>
        <p class="text-[9px] opacity-55"><i class="fa-solid fa-circle-info mr-1"></i>Somente leitura — alimentado automaticamente pelos Lançamentos Semanais de dízimos.</p>
      </div>
      <div class="border rounded-2xl p-3 space-y-2" style="background:var(--bg-card);border-color:var(--border-color)">
        <p class="text-[10px] font-extrabold uppercase tracking-widest" style="color:var(--text-muted)"><i class="fa-solid fa-chart-column mr-1 text-cyan-400"></i>Visão anual de dízimos</p>
        <div class="grid grid-cols-3 gap-1.5">
          <select id="mapa-ano-anual" onchange="mapaAnualCarregar()" class="px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></select>
          <select id="mapa-cons-anual" onchange="mapaAnualFiltro()" class="px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="">Campo todo</option></select>
          <select id="mapa-cong-anual" onchange="mapaAnualRender()" class="px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="">Todas</option></select>
        </div>
        <div class="flex rounded-lg overflow-hidden border text-[10px] font-bold w-max" style="border-color:var(--border-color)">
          <button id="mapa-modo-valor" onclick="mapaAnualModo('valor')" class="px-2.5 py-1 cursor-pointer bg-cyan-600 text-white">R$</button>
          <button id="mapa-modo-pct" onclick="mapaAnualModo('pct')" class="px-2.5 py-1 cursor-pointer" style="background:var(--bg-input)">%</button>
        </div>
        <div class="relative h-44"><canvas id="mapa-graf-anual"></canvas></div>
        <div id="mapa-anual-stats" class="grid grid-cols-2 gap-1.5"></div>
        <p id="mapa-anual-resumo" class="text-[9px] opacity-60"></p>
      </div>
      <details ${MAPA_ARQ.distAberto ? 'open' : ''} ontoggle="mapaDistToggle(this.open)" class="group border rounded-2xl" style="background:var(--bg-card);border-color:var(--border-color)">
        <summary class="list-none cursor-pointer select-none flex items-center gap-1.5 p-3 text-[10px] font-extrabold uppercase tracking-widest" style="color:var(--text-muted)"><i class="fa-solid fa-city text-sky-400"></i>Distribuição · Cidades x Vicinais <span class="normal-case font-semibold opacity-60">(mês)</span><span class="flex-1"></span><i class="fa-solid fa-chevron-down transition-transform group-open:rotate-180"></i></summary>
        <div id="mapa-dist" class="space-y-2 px-3 pb-3"></div>
      </details>
      <details ${MAPA_ARQ.detAberto ? 'open' : ''} ontoggle="mapaDetToggle(this.open)" class="group border rounded-2xl" style="background:var(--bg-card);border-color:var(--border-color)">
        <summary class="list-none cursor-pointer select-none flex items-center gap-1.5 p-3 text-[10px] font-extrabold uppercase tracking-widest" style="color:var(--text-muted)"><i class="fa-solid fa-list-ol text-emerald-400"></i>Detalhamento por congregação <span id="mapa-det-sem" class="normal-case font-semibold opacity-60">(${MAPA_ARQ.sem ? MAPA_ARQ.sem + 'ª semana' : 'mês completo'})</span><span class="flex-1"></span><i class="fa-solid fa-chevron-down transition-transform group-open:rotate-180"></i></summary>
        <div class="space-y-2 px-3 pb-3">
        <div id="mapa-kpis" class="grid grid-cols-3 gap-1.5"></div>
        <div id="mapa-lista" class="space-y-2"></div>
        </div>
      </details>
    </div>`;
  mapaCarregar();
  mapaAnualCarregar();
};
window.mapaMudouFiltro = function(){ MAPA_ARQ.ano = el('mapa-ano').value; MAPA_ARQ.mes = el('mapa-mes').value; mapaAnoAnualSync(); mapaCarregar(); };
/* o ano do filtro do topo também guia a visão anual */
function mapaAnoAnualSync(){
  const s = el('mapa-ano-anual'); if (!s || !s.options.length || s.value === MAPA_ARQ.ano) return;
  if (![...s.options].some(o => o.value === MAPA_ARQ.ano)) s.add(new Option(MAPA_ARQ.ano, MAPA_ARQ.ano));
  s.value = MAPA_ARQ.ano; mapaAnualCarregar();
}
window.mapaSelSemana = function(w){
  MAPA_ARQ.sem = w;
  document.querySelectorAll('[data-mapa-sem]').forEach(b => { const on = +b.dataset.mapaSem === w; b.style.background = on ? 'var(--color-primary)' : 'var(--bg-input)'; b.style.color = on ? '#fff' : ''; });
  const t = el('mapa-det-sem'); if (t) t.textContent = `(${w ? w + 'ª semana' : 'mês completo'})`;
  mapaCarregar();
};
window.mapaDetToggle = function(aberto){ MAPA_ARQ.detAberto = !!aberto; };
window.mapaDistToggle = function(aberto){ MAPA_ARQ.distAberto = !!aberto; };
window.mapaMesNav = function(delta){
  let i = MESES_ORD.indexOf(MAPA_ARQ.mes) + delta, a = +MAPA_ARQ.ano;
  if (i < 0) { i = 11; a--; } else if (i > 11) { i = 0; a++; }
  MAPA_ARQ.mes = MESES_ORD[i]; MAPA_ARQ.ano = String(a);
  const sA = el('mapa-ano'), sM = el('mapa-mes');
  if (sA && ![...sA.options].some(o => o.value === MAPA_ARQ.ano)) sA.add(new Option(MAPA_ARQ.ano, MAPA_ARQ.ano));
  if (sA) sA.value = MAPA_ARQ.ano;
  if (sM) sM.value = MAPA_ARQ.mes;
  mapaAnoAnualSync();
  mapaCarregar();
};

/* Visão anual: dízimos mês a mês por campo/conselho/congregação (12 chamadas, uma por mês). */
const MAPA_ANUAL = { ano: String(new Date().getFullYear()), dados: [], graf: null, modo: 'valor' };

window.mapaAnualModo = function(modo){
  MAPA_ANUAL.modo = modo === 'pct' ? 'pct' : 'valor';
  const bV = el('mapa-modo-valor'), bP = el('mapa-modo-pct');
  if (bV) { bV.className = 'px-2.5 py-1 cursor-pointer' + (MAPA_ANUAL.modo === 'valor' ? ' bg-cyan-600 text-white' : ''); bV.style.background = MAPA_ANUAL.modo === 'valor' ? '' : 'var(--bg-input)'; }
  if (bP) { bP.className = 'px-2.5 py-1 cursor-pointer' + (MAPA_ANUAL.modo === 'pct' ? ' bg-cyan-600 text-white' : ''); bP.style.background = MAPA_ANUAL.modo === 'pct' ? '' : 'var(--bg-input)'; }
  mapaAnualRender();
};

window.mapaAnualCarregar = async function(){
  const selAno = el('mapa-ano-anual');
  if (selAno && !selAno.options.length){
    const a0 = new Date().getFullYear();
    selAno.innerHTML = [a0 - 3, a0 - 2, a0 - 1, a0, a0 + 1].map(a => `<option ${String(a) === MAPA_ANUAL.ano ? 'selected' : ''}>${a}</option>`).join('');
  }
  MAPA_ANUAL.ano = selAno?.value || MAPA_ANUAL.ano;
  const resumo = el('mapa-anual-resumo'); if (resumo) resumo.textContent = 'Carregando visão anual…';
  try {
    const [res, mapa] = await Promise.all([
      Promise.all(MESES_ORD.map(m => api('carregar_origem_valores', { ano: MAPA_ANUAL.ano, mes: m }, sessao()?.token).catch(() => null))),
      SGEG.mapaConselhos().catch(() => ({ porConselho: {} })),
    ]);
    const consDe = {};
    for (const [cons, congs] of Object.entries(mapa.porConselho || {}))
      for (const n of (congs || [])) consDe[cf(n)] = cons;
    MAPA_ANUAL.dados = [];
    res.forEach((org, i) => {
      for (const l of (org?.lancamentos || org?.registros || []))
        MAPA_ANUAL.dados.push({ mes: MESES_ORD[i], cons: l.conselho || consDe[cf(l.congregacao)] || '—', cong: l.congregacao || '—', tb: num(l.valor_tb), esp: num(l.valor_especie) });
    });
    mapaAnualFiltro(true);
  } catch(e){ if (resumo) resumo.textContent = 'Falha ao carregar: ' + (e.message || e); }
};
window.mapaAnualFiltro = function(repor){
  const selC = el('mapa-cons-anual'), selG = el('mapa-cong-anual'); if (!selC || !selG) return;
  if (repor){
    const at = selC.value;
    const cs = [...new Set(MAPA_ANUAL.dados.map(r => r.cons))].filter(c => c && c !== '—').sort();
    selC.innerHTML = '<option value="">Campo todo</option>' + cs.map(c => `<option ${c === at ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }
  const atG = selG.value;
  const gs = [...new Set(MAPA_ANUAL.dados.filter(r => !selC.value || r.cons === selC.value).map(r => r.cong))].filter(c => c && c !== '—').sort();
  selG.innerHTML = '<option value="">Todas</option>' + gs.map(c => `<option ${c === atG ? 'selected' : ''}>${esc(c)}</option>`).join('');
  mapaAnualRender();
};
window.mapaAnualRender = function(){
  const cons = el('mapa-cons-anual')?.value || '', cong = el('mapa-cong-anual')?.value || '';
  const ls = (MAPA_ANUAL.dados || []).filter(r => (!cons || r.cons === cons) && (!cong || r.cong === cong));
  const tb = MESES_ORD.map(m => ls.filter(r => r.mes === m).reduce((s, r) => s + r.tb, 0));
  const esp = MESES_ORD.map(m => ls.filter(r => r.mes === m).reduce((s, r) => s + r.esp, 0));
  const emPct = MAPA_ANUAL.modo === 'pct';
  const totaisMes = tb.map((v, i) => v + esp[i]);
  const dadoTb = emPct ? tb.map((v, i) => totaisMes[i] ? v / totaisMes[i] * 100 : 0) : tb;
  const dadoEsp = emPct ? esp.map((v, i) => totaisMes[i] ? v / totaisMes[i] * 100 : 0) : esp;
  /* média só dos meses com lançamento; o mês em andamento (incompleto) fica fora */
  const hojeM = new Date(), mesAnd = +MAPA_ANUAL.ano === hojeM.getFullYear() ? hojeM.getMonth() : -1;
  let base = totaisMes.map((v, i) => i).filter(i => totaisMes[i] > 0 && i !== mesAnd);
  if (!base.length) base = totaisMes.map((v, i) => i).filter(i => totaisMes[i] > 0);
  const mesesCom = base.length, bTb = base.reduce((s, i) => s + tb[i], 0), bEsp = base.reduce((s, i) => s + esp[i], 0), bG = bTb + bEsp;
  const foraAnd = mesAnd >= 0 && totaisMes[mesAnd] > 0 && !base.includes(mesAnd);
  const totTb = tb.reduce((s, v) => s + v, 0), totEsp = esp.reduce((s, v) => s + v, 0);
  const totG = totTb + totEsp;
  const mediaG = mesesCom ? bG / mesesCom : 0;
  const datasets = [
    { label: 'TB/PIX', data: dadoTb, backgroundColor: '#0ea5e9', stack: 'd', borderRadius: 3 },
    { label: 'Espécie', data: dadoEsp, backgroundColor: '#f59e0b', stack: 'd', borderRadius: 3 },
  ];
  if (!emPct && mediaG > 0)
    datasets.push({ label: 'Média mensal', type: 'line', data: new Array(12).fill(mediaG), borderColor: '#a78bfa', borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0 });
  const cv = el('mapa-graf-anual'); if (!cv) return;
  if (MAPA_ANUAL.graf) MAPA_ANUAL.graf.destroy();
  MAPA_ANUAL.graf = new Chart(cv, { type: 'bar',
    data: { labels: MESES_ORD.map(m => m.slice(0, 3)), datasets: datasets },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 8, font: { size: 9 } } }, tooltip: { callbacks: { label: c => emPct
        ? ` ${c.dataset.label}: ${c.parsed.y.toFixed(1)}% (${moeda(c.datasetIndex === 0 ? tb[c.dataIndex] : esp[c.dataIndex])})`
        : ` ${c.dataset.label}: ${moeda(c.parsed.y)}` } } },
      scales: { x: { stacked: true, ticks: { font: { size: 9 } } }, y: { stacked: true, beginAtZero: true, max: emPct ? 100 : undefined, ticks: { font: { size: 9 }, callback: v => emPct ? v + '%' : 'R$ ' + Number(v).toLocaleString('pt-BR') } } } }
  });
  const stats = el('mapa-anual-stats');
  if (stats) {
    const pctTb = bG ? bTb / bG * 100 : 0, pctEsp = bG ? bEsp / bG * 100 : 0;
    const chip = (t, v, s) => `<div class="border rounded-lg px-2 py-1.5 text-[9px]" style="border-color:var(--border-color);background:var(--bg-input)"><p class="opacity-55 uppercase font-bold tracking-wide">${t}</p><p class="font-bold text-[11px]">${v}</p>${s ? `<p class="opacity-55">${s}</p>` : ''}</div>`;
    stats.innerHTML =
      chip('TB/PIX', `${moeda(mesesCom ? bTb / mesesCom : 0)}/mês`, `${pctTb.toFixed(1)}% da média`) +
      chip('Espécie', `${moeda(mesesCom ? bEsp / mesesCom : 0)}/mês`, `${pctEsp.toFixed(1)}% da média`) +
      chip('Média mensal', moeda(mediaG), `${mesesCom} mês(es) com lançamento${foraAnd ? ' · sem o mês atual' : ''}`) +
      chip('Total do ano', moeda(totG), `TB ${(totG ? totTb / totG * 100 : 0).toFixed(0)}% · Esp ${(totG ? totEsp / totG * 100 : 0).toFixed(0)}%`);
  }
  const resumo = el('mapa-anual-resumo');
  if (resumo) resumo.innerHTML = `${esc(cong || cons || 'Campo todo')} — <b class="text-emerald-500">${moeda(totG)}</b> em dízimos no ano.`;
};

async function mapaCarregar(){
  const lista = el('mapa-lista'), kpis = el('mapa-kpis');
  if (lista) lista.innerHTML = '<p class="text-center text-xs py-8 opacity-60"><span class="spin inline-block mr-2"></span>Carregando arrecadação…</p>';
  try {
    const [org, mapa] = await Promise.all([
      api('carregar_origem_valores', { ano: MAPA_ARQ.ano, mes: MAPA_ARQ.mes }, sessao()?.token),
      SGEG.mapaConselhos().catch(() => ({ porConselho: {} })),
    ]);
    const consDe = {};
    for (const [cons, congs] of Object.entries(mapa.porConselho || {}))
      for (const n of (congs || [])) consDe[cf(n)] = cons;
    mapaDistRender(org.lancamentos || org.registros || []);
    const semLbl = `${MAPA_ARQ.sem}ª SEMANA`;
    const brutos = (org.lancamentos || org.registros || [])
      .filter(l => MAPA_ARQ.sem ? l.semana === semLbl : /ª SEMANA$/.test(l.semana || ''))
      .map(l => ({ cong: l.congregacao || '—', cons: l.conselho || consDe[cf(l.congregacao)] || '—', tb: num(l.valor_tb), esp: num(l.valor_especie) }))
      .sort((a, b) => String(a.cons).localeCompare(String(b.cons)) || String(a.cong).localeCompare(String(b.cong)));
    /* Completo (sem=0): soma as semanas do mês por congregação */
    const itens = MAPA_ARQ.sem ? brutos : Object.values(brutos.reduce((acc, it) => { const k = cf(it.cong); acc[k] = acc[k] || { ...it, tb: 0, esp: 0 }; acc[k].tb += it.tb; acc[k].esp += it.esp; return acc; }, {}));
    const totTb = itens.reduce((s, i) => s + i.tb, 0), totEsp = itens.reduce((s, i) => s + i.esp, 0);
    const card = (t, v, cor) => `<div class="border rounded-xl p-2 text-center" style="background:var(--bg-card);border-color:var(--border-color)"><p class="text-[8px] font-bold uppercase" style="color:var(--text-muted)">${t}</p><p class="text-xs font-black ${cor || ''}">${v}</p></div>`;
    if (kpis) kpis.innerHTML = card('TB / PIX', moeda(totTb), 'text-sky-400') + card('Espécie', moeda(totEsp), 'text-amber-500') + card('Total', moeda(totTb + totEsp), 'text-emerald-500');
    if (lista) lista.innerHTML = itens.length ? itens.map((it, i) => `
      <div class="border rounded-xl px-3 py-2.5 flex items-center gap-3" style="background:var(--bg-card);border-color:var(--border-color)">
        <span class="text-[10px] font-bold w-4 text-center opacity-40 shrink-0">${i + 1}</span>
        <div class="flex-1 min-w-0"><b class="text-xs block truncate">${esc(it.cong)}</b><span class="text-[9px] opacity-55 block truncate">${esc(it.cons)}</span></div>
        <div class="text-right shrink-0"><span class="block text-[8px] opacity-50">TB/PIX</span><b class="text-[11px]">${moeda(it.tb)}</b></div>
        <div class="text-right shrink-0"><span class="block text-[8px] opacity-50">Espécie</span><b class="text-[11px] text-amber-500">${moeda(it.esp)}</b></div>
        <div class="text-right shrink-0"><span class="block text-[8px] opacity-50">Total</span><b class="text-[11px] text-emerald-500">${moeda(it.tb + it.esp)}</b></div>
      </div>`).join('')
      : `<p class="text-center text-xs py-8 opacity-60">Nenhum dízimo lançado nesta semana.</p>`;
  } catch(e){
    if (lista) lista.innerHTML = `<p class="text-center text-xs py-8 text-red-400">Falha ao carregar: ${esc(e.message || e)}</p>`;
  }
}

/* Distribuição Cidades x Vicinais — mesmo formato do relatório "Entrada de Valores":
   totais do mês por congregação separados por categoria, % por canal e
   participação de cada grupo no consolidado do mês. Lista todas as 43 (zeradas
   aparecem com "-"), como no relatório. */
const MAPA_CATALOGO = [
  [1,"ASSEMBLEIA GERAL","Assembleia Geral",1],[2,"OBREIROS","Assembleia Geral",1],
  [3,"SEDE PROVISÓRIA","Conselho 1",1],[4,"FILADÉLFIA","Conselho 1",1],[5,"P.P - CIDADE NOVA","Conselho 1",1],
  [6,"VICINAL 06 - MONTE SINAI","Conselho 1",0],[7,"P.P. - VICINAL PESQUEIRO","Conselho 1",0],[8,"P.P. - BR 174 - EL SHADAY","Conselho 1",0],
  [9,"VICINAL 11 - NOVA CANAÃ","Conselho 1",0],[10,"VICINAL 11 - MONTE MORIÁ","Conselho 1",0],
  [11,"NOVA ALIANÇA","Conselho 2",1],[12,"JESUS É REI","Conselho 2",1],[13,"P.P. VICINAL 25 - VIDEIRA","Conselho 2",0],
  [14,"VICINAL 13  - GALILEIA","Conselho 2",0],[15,"P.P. - VICINAL 41 - EBENEZER","Conselho 2",0],[16,"VICINAL 42 - MANANCIAL","Conselho 2",0],
  [17,"VICINAL 43 - LEÃO DE JUDÁ","Conselho 2",0],[18,"VICINAL 44 - ATOS 2","Conselho 2",0],
  [19,"MONTE CARMELO","Conselho 3",1],[20,"MARANATA","Conselho 3",1],[21,"BOA ESPERANÇA","Conselho 3",1],
  [22,"P.P. - VICINAL 02 - ANAUÁ","Conselho 3",0],[23,"VICINAL 34 - MONTE GEREZIM","Conselho 3",0],[24,"VICINAL 04 - MONTE SIÃO","Conselho 3",0],
  [25,"VICINAL 09 - MONTE HOREBE","Conselho 3",0],[26,"P.P. - BR 174 - NOVA JERUSALEM","Conselho 3",0],
  [27,"NOVO HORIZONTE","Conselho 4",1],[28,"JARDIM FLORESTA","Conselho 4",1],[29,"PARK DAS ORQUÍDEAS","Conselho 4",1],
  [30,"P.P. - BAIRRO DOS TRABALHADORES","Conselho 4",1],[31,"VICINAL 19 - LIRIOS DOS VALES","Conselho 4",0],[32,"VICINAL 10 - BETEL","Conselho 4",0],
  [33,"VICINAL 10 - PENIEL","Conselho 4",0],[34,"VICINAL 12 - GETSÊMANI","Conselho 4",0],[35,"VICINAL 14 - DEUS É FIEL","Conselho 4",0],
  [36,"ROSA DE SARON","Conselho 5",1],[37,"NOVO ÉDEN","Conselho 5",1],[38,"EL DOURADO","Conselho 5",1],
  [39,"P.P. - CHACARAS UNIÃO","Conselho 5",0],[40,"P.P - VICINAL 01 - SÓ O SENHOR É DEUS","Conselho 5",0],
  [41,"VICINAL 01 - MONTE DAS OLIVEIRAS","Conselho 5",0],[42,"VICINAL 03 - MONTE HERMOM","Conselho 5",0],[43,"P.P. - VICINAL 05 - DEUS FORTE","Conselho 5",0],
];
function mapaDistRender(lancamentos){
  const box = el('mapa-dist'); if (!box) return;
  const porCong = {};
  MAPA_CATALOGO.forEach(([num, nome, cons, cidade]) => {
    porCong[cf(nome)] = { num, nome, cons, cidade: !!cidade, tb: 0, esp: 0 };
  });
  (lancamentos || []).forEach(l => {
    const k = cf(l.congregacao || '—');
    if (!porCong[k]) porCong[k] = { num: 99, nome: l.congregacao || '—', cons: l.conselho || '—', cidade: String(l.categoria_local || '').toLowerCase() === 'cidade', tb: 0, esp: 0 };
    porCong[k].tb += num(l.valor_tb); porCong[k].esp += num(l.valor_especie);
  });
  const itens = Object.values(porCong).map(i => ({ ...i, geral: i.tb + i.esp })).sort((a, b) => a.num - b.num);
  const pct = (v, b) => b > 0 ? `${(v / b * 100).toFixed(1).replace('.', ',')}%` : '—';
  const bloco = (lista, titulo, cor) => {
    const tTb = lista.reduce((s, i) => s + i.tb, 0), tEsp = lista.reduce((s, i) => s + i.esp, 0), tG = tTb + tEsp;
    return `<div class="border rounded-xl overflow-hidden" style="border-color:var(--border-color)">
      <p class="px-2.5 py-1.5 text-[9px] font-extrabold uppercase tracking-widest ${cor}" style="background:var(--bg-input)">${titulo} · ${lista.length}</p>
      <div class="divide-y" style="border-color:var(--border-color)">${lista.map(i => `
        <div class="px-2.5 py-2 flex items-center gap-2">
          <div class="flex-1 min-w-0"><b class="text-[11px] block truncate">${esc(i.nome)}</b><span class="text-[8px] opacity-50 block truncate">${esc(i.cons)}</span></div>
          <div class="text-right shrink-0"><span class="text-[7px] opacity-50 block">TB</span><b class="text-[10px]">${i.tb ? moeda(i.tb) : '-'}</b><span class="text-[8px] text-sky-400 block">${pct(i.tb, i.geral)}</span></div>
          <div class="text-right shrink-0"><span class="text-[7px] opacity-50 block">Esp</span><b class="text-[10px] text-amber-500">${i.esp ? moeda(i.esp) : '-'}</b><span class="text-[8px] text-amber-500 block">${pct(i.esp, i.geral)}</span></div>
          <div class="text-right shrink-0 w-14"><span class="text-[7px] opacity-50 block">Geral</span><b class="text-[10px] text-emerald-500">${i.geral ? moeda(i.geral) : '-'}</b></div>
        </div>`).join('') || '<p class="px-2.5 py-3 text-center text-[10px] opacity-50">Sem dados.</p>'}</div>
      <p class="px-2.5 py-1.5 text-[9px] font-bold flex justify-between" style="background:var(--bg-input)"><span>TOTAL</span><span><span class="text-sky-400">${tTb ? moeda(tTb) : '-'}</span> · <span class="text-amber-500">${tEsp ? moeda(tEsp) : '-'}</span> · <span class="text-emerald-500">${tG ? moeda(tG) : '-'}</span></span></p>
    </div>`;
  };
  const cid = itens.filter(i => i.cidade), vic = itens.filter(i => !i.cidade);
  const gCid = cid.reduce((s, i) => s + i.geral, 0), gVic = vic.reduce((s, i) => s + i.geral, 0), gTot = gCid + gVic;
  const pCid = gTot > 0 ? gCid / gTot * 100 : 0;
  box.innerHTML = bloco(cid, 'Congregações - Cidade', 'text-sky-400') + bloco(vic, 'Congregações - Vicinais e BR', 'text-amber-500') + `
    <div class="space-y-1 pt-1">
      <div class="flex rounded-lg overflow-hidden h-2.5 border" style="border-color:var(--border-color)">
        <div style="width:${pCid}%;background:#0ea5e9"></div><div style="width:${100 - pCid}%;background:#f59e0b"></div>
      </div>
      <div class="flex justify-between text-[9px] font-bold">
        <span class="text-sky-400">Cidade ${moeda(gCid)} · ${pct(gCid, gTot)}</span>
        <span class="text-emerald-500">${moeda(gTot)}</span>
        <span class="text-amber-500">${pct(gVic, gTot)} · ${moeda(gVic)} Vicinais</span>
      </div>
    </div>`;
}

window.finMenu = function(){
  F.aba = null;
  el('dash-conteudo')?.classList.remove('fin-v2-mode');
  el('fin-ctx')?.classList.add('hidden');
  const sub = el('fin-sub'); if (sub) { sub.innerHTML = ''; sub.classList.remove('fin-v2'); }
  const menu = el('fin-menu'); if (!menu) return;
  const grupos = [
    { titulo: 'Fechamento de caixa', icone: 'fa-cash-register', abas: ['relatorio', 'prestacao'] },
    { titulo: 'Campo',               icone: 'fa-church',       abas: ['movfin', 'prebenda', 'despesas', 'prestconv'] },
    { titulo: 'Eventos',             icone: 'fa-note-sticky',  abas: ['orcamentos'] },
  ];
  const tiles = _rdTiles(grupos, FIN_ABAS_META, finAbaPermitida);
  if (tiles) {
    menu.innerHTML = `<div class="space-y-5">${tiles}</div>`;
    menu.classList.remove('hidden');
    return;
  }
  const blocos = grupos.map(g => {
    const itens = g.abas.filter(finAbaPermitida);
    if (!itens.length) return '';
    return `<div>
      <p class="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-widest px-1 mb-1.5" style="color:var(--text-muted)"><i class="fa-solid ${g.icone} text-[8px] opacity-60"></i>${g.titulo}</p>
      <div class="border rounded-2xl divide-y overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
      ${itens.map(t => {
        const m = FIN_ABAS_META[t];
        return `<button onclick="finAba('${t}')" class="w-full flex items-center gap-3 px-3.5 py-3 text-left cursor-pointer" style="color:var(--text-main)">
          <i class="fa-solid ${m.icone} w-7 text-center text-base" style="color:${m.cor}"></i>
          <span class="flex-1 min-w-0"><b class="text-xs block">${m.nome}</b><span class="text-[9px] opacity-55 block leading-snug">${m.desc}</span></span>
          <i class="fa-solid fa-chevron-right text-[10px] opacity-40 shrink-0"></i>
        </button>`;
      }).join('')}
      </div>
    </div>`;
  }).filter(Boolean).join('');
  menu.innerHTML = `<div class="space-y-5">${blocos}</div>`;
  menu.classList.remove('hidden');
};

/* Mapeia as abas do financeiro mobile para a matriz de permissões (paridade desktop):
   rol/frequencia = sub-abas de dizimistas; relatorio/prestacao/orcamentos = abas diretas. */
function finAbaPermitida(t){
  if (t === 'rol' || t === 'frequencia' || t === 'analise' || t === 'semanal' || t === 'livro' || t === 'mapa') return dizAbaPermitida(t);
  if (t === 'relatorio') return sgeAbaPermitida('financeiro','relatorio');
  if (t === 'prestacao') return prestPodeVerM();
  if (t === 'orcamentos') return sgeAbaPermitida('financeiro','orcamentos');
  if (t === 'movfin') return sgeEhAdmin();
  if (t === 'prebenda') return pbPodeVerM();
  if (t === 'despesas') return sgeAbaPermitida('financeiro','despesas');
  if (t === 'prestconv') return sgeAbaPermitida('financeiro','prestconv');
  return false;
}

/* Conferência de Caixa — restrita a Carlos Daniel e Elaine Cabral (mesmos CPFs
   do piloto da Comunidade). Nenhum outro administrador visualiza a aba. */
const PREST_CPFS = ['04421351229', '53822480282'];
function prestPodeVerM(){
  const cpf = String(sessao()?.usuario?.cpf || '').replace(/\D/g, '');
  return PREST_CPFS.includes(cpf);
}

/* Prebenda Pastoral — restrita: CPF mestre sempre; demais administradores só
   com a aba financeiro/prebenda liberada na matriz de acessos. */
const PB_CPF_MESTRE = '04421351229';
function pbPodeVerM(){
  const u = sessao()?.usuario || {};
  if (String(u.cpf || '').replace(/\D/g, '') === PB_CPF_MESTRE) return true;
  if (!sgeEhAdmin()) return false;
  return (sgeAcessos().permissoes || []).some(p =>
    p.modulo === 'financeiro' && (p.aba === 'prebenda' || p.aba === '*'));
}

window.finVoltarMenu = function(){
  el('dash-conteudo')?.classList.remove('fin-v2-mode');
  el('fin-sub')?.classList.remove('fin-v2');
  (F.origem === 'diz' ? dizMenu() : finMenu());
};

window.finAba = function(aba){
  const ordem = F.origem === 'diz' ? DIZ_ABAS_ORDEM : FIN_ABAS_ORDEM;
  if (!finAbaPermitida(aba)) aba = ordem.find(finAbaPermitida) || ordem[0];
  F.aba = aba;
  if (aba !== 'orcamentos'){ ORC.id = null; ORC.dados = null; }
  const meta = FIN_ABAS_META[aba] || {};
  const menu = el('fin-menu'); if (menu) menu.classList.add('hidden');
  const finV2 = !!(window.rdDono && rdDono() && window.rdAtivo && rdAtivo());
  const dc = el('dash-conteudo'); if (dc) dc.classList.toggle('fin-v2-mode', finV2);
  const subEl = el('fin-sub'); if (subEl) subEl.classList.toggle('fin-v2', finV2);
  const ctx = el('fin-ctx');
  if (ctx){
    ctx.classList.remove('hidden');
    ctx.innerHTML = finV2 ? `
      <div class="finv2-ctx" style="--fc:${meta.cor || 'var(--color-primary)'}">
        <div class="finv2-ic"><i class="fa-solid ${meta.icone}"></i></div>
        <div class="flex-1 min-w-0">
          <p class="finv2-eyebrow">${F.origem === 'diz' ? 'Dizimistas' : 'Financeiro'}</p>
          <p class="finv2-titulo">${meta.nome}</p>
          <p class="finv2-desc">${meta.desc}</p>
        </div>
        <button onclick="ajudaAbrir('fin.${aba}')" title="Como usar — ajuda desta aba" class="finv2-btn" style="color:var(--color-primary)"><i class="fa-solid fa-question"></i></button>
        <button onclick="finVoltarMenu()" class="finv2-btn" title="Voltar ao menu"><i class="fa-solid fa-arrow-left"></i></button>
      </div>` : `
      <div class="flex items-center gap-2">
        <div class="flex-1 min-w-0">
          <p class="text-xs font-bold flex items-center gap-1.5"><i class="fa-solid ${meta.icone}" style="color:${meta.cor}"></i>${meta.nome}</p>
          <p class="text-[9px] opacity-55">${meta.desc}</p>
        </div>
        <button onclick="ajudaAbrir('fin.${aba}')" title="Como usar — ajuda desta aba" class="w-8 h-8 rounded-xl border text-[10px] font-bold cursor-pointer inline-flex items-center justify-center shrink-0" style="border-color:var(--border-color);color:var(--color-primary)"><i class="fa-solid fa-question"></i></button>
        <button onclick="finVoltarMenu()" class="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer" style="background:var(--bg-card);border-color:var(--border-color);color:var(--text-muted)" title="Voltar ao menu"><i class="fa-solid fa-arrow-left text-xs"></i></button>
      </div>`;
  }
  if (aba === 'semanal') return finRenderSemanal();
  if (aba === 'mapa') return mapaRenderTela();
  if (aba === 'livro') return livroRender();
  if (aba === 'relatorio') return rcRenderTela();
  if (aba === 'prestacao') return window.prestRender();
  if (aba === 'frequencia') return finRenderFrequencia();
  if (aba === 'analise') return finRenderAnalise();
  if (aba === 'orcamentos') return orcRenderTela();
  if (aba === 'movfin') return mvfRenderTela();
  if (aba === 'prebenda') return pbRenderTela();
  if (aba === 'despesas') return dfRenderTela();
  if (aba === 'prestconv') return pcRenderTela();
  finRenderRol();
};

function finRenderRol(){
  el('fin-sub').innerHTML = `
    <div class="space-y-3">
      <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Conselho</span><select id="dz-conselho" onchange="dzMudaConselho()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="Todos">Todos</option></select></div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Congregação</span><select id="dz-congregacao" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="Todas">Todas</option></select></div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Status</span>${selF('dz-status', [['Todos','Todos'],['Ativos','Ativos'],['Inativos','Inativos'],['Com Telefone','Com Telefone'],['Sem Telefone','Sem Telefone']], F.filtros.status)}</div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Busca</span><input id="dz-busca" value="${esc(F.filtros.busca)}" oninput="dzBuscaDigitar()" placeholder="Nome ou ID…" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
        </div>
        <button onclick="dzCarregar()" class="w-full py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#7c3aed,#8b5cf6)"><i class="fa-solid fa-magnifying-glass mr-1.5"></i>Filtrar dizimistas</button>
      </div>
      <p id="dz-total" class="text-[10px] font-bold uppercase opacity-60 px-1">Carregando…</p>
      <div id="dz-lista" class="space-y-2"><div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando membros…</div></div>
    </div>
`;
  _dzPopularConselhos();
  dzCarregar();
}

/* modal criado no <body> — fora de qualquer contexto de empilhamento/filtro */
function _dzModal(){
  let m = el('dz-modal');
  if (!m){
    const host = document.createElement('div');
    host.innerHTML = `<div id="dz-modal" class="hidden fixed inset-0 z-[80] flex items-center justify-center px-4" style="background:rgba(0,0,0,.55)">
      <div class="w-full max-w-lg max-h-[82vh] flex flex-col rounded-3xl border theme-transition" style="background:var(--bg-surface);border-color:var(--border-color)">
        <div class="flex items-center justify-between px-4 pt-4 pb-2 shrink-0">
          <div class="min-w-0"><h3 id="dz-modal-titulo" class="font-bold text-sm truncate"></h3><p id="dz-modal-sub" class="text-[10px] opacity-60"></p></div>
          <button onclick="dzFecharModal()" class="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer" style="background:var(--bg-input)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div id="dz-modal-filtros" class="px-4 pb-2 shrink-0"></div>
        <div id="dz-modal-corpo" class="overflow-y-auto px-4 pb-6 space-y-2" style="-webkit-overflow-scrolling:touch"></div>
      </div>
    </div>`;
    document.body.appendChild(host.firstElementChild);
    m = el('dz-modal');
  }
  return m;
}

/* Opções de congregação na ORDEM CANÔNICA do campo (ordem oficial de
   MAPA_CONSELHOS_CONGREGACOES, nunca alfabética). Quando o conselho é
   "Todos", as congregações vêm agrupadas por conselho via <optgroup>. */
function _congsOptsHtml(porConselho, conselho){
  const ord = SGEG.ordenarConselhosG(Object.keys(porConselho || {}));
  if (conselho && conselho !== 'Todos')
    return SGEG.ordenarCongregacoesG(porConselho[conselho] || []).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  return ord.map(cons => {
    const congs = SGEG.ordenarCongregacoesG(porConselho[cons] || []);
    if (!congs.length) return '';
    return `<optgroup label="${esc(cons)}">${congs.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</optgroup>`;
  }).join('');
}
async function _dzPopularConselhos(){
  try {
    const { porConselho } = await SGEG.mapaConselhos();
    const sel = el('dz-conselho'); if (!sel) return;
    sel.innerHTML = '<option value="Todos">Todos</option>' + SGEG.ordenarConselhosG(Object.keys(porConselho)).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    sel.value = F.filtros.conselho || 'Todos';
    await dzMudaConselho();
  } catch(e){}
}
window.dzMudaConselho = async function(){
  const sel = el('dz-conselho'), cong = el('dz-congregacao');
  if (!sel || !cong) return;
  const { porConselho } = await SGEG.mapaConselhos();
  cong.innerHTML = '<option value="Todas">Todas</option>' + _congsOptsHtml(porConselho, sel.value);
};

let _dzBuscaTimer = null;
window.dzBuscaDigitar = function(){
  clearTimeout(_dzBuscaTimer);
  _dzBuscaTimer = setTimeout(() => dzCarregar(), 350);
};

window.dzCarregar = async function(){
  const f = F.filtros;
  f.conselho = el('dz-conselho')?.value || 'Todos';
  f.congregacao = el('dz-congregacao')?.value || 'Todas';
  f.status = el('dz-status')?.value || 'Todos';
  f.busca = el('dz-busca')?.value || '';
  const lista = el('dz-lista');
  lista.innerHTML = '<div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando membros…</div>';
  try {
    const rVinc = await api('listar_membros_vinculados_ids', {}, sessao()?.token).catch(() => null);
    const idsVinc = new Set();
    if (rVinc?.ok && Array.isArray(rVinc.ids)) rVinc.ids.forEach(i => { const s = String(i || '').trim(); if (s) { idsVinc.add(s); const n = s.replace(/^0+/, ''); if (n) idsVinc.add(n); } });
    const ehVinculado = id => { const s = String(id || '').trim(); return idsVinc.has(s) || idsVinc.has(s.replace(/^0+/, '')); };
    await carregarMembros();
    const membros = listarMembrosDizimistas(f);
    el('dz-total').textContent = `${membros.length} membro(s) cadastrados`;
    lista.innerHTML = membros.map(m => {
      const ativo = m.status === 'Ativo';
      const vinc = ehVinculado(m.id);
      return `<div class="border rounded-2xl p-3 flex items-center gap-3" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background:${vinc ? 'rgba(16,185,129,.15)' : 'rgba(139,92,246,.12)'}" ${vinc ? 'title="Vinculado a um usuário do Portal"' : ''}><i class="fa-solid ${vinc ? 'fa-user-check text-emerald-400' : 'fa-user text-purple-400'}"></i></div>
        <div class="flex-1 min-w-0">
          <p class="font-bold text-xs truncate">${esc(m.nome)}</p>
          <p class="text-[10px] opacity-60 truncate">${esc(m.conselho)} • ${esc(m.congregacao)}</p>
        </div>
        <div class="flex flex-col items-end gap-1.5 shrink-0">
          <span class="px-2 py-0.5 rounded-full text-[9px] font-bold border ${ativo ? 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10' : 'text-red-500 border-red-500/30 bg-red-500/10'}">${m.status}</span>
          <div class="flex gap-1">
            ${semPodeEditar() ? `<button onclick="semAbrirEditarMembro('${esc(m.id)}')" class="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer" style="background:rgba(59,130,246,.15)" title="Editar membro"><i class="fa-solid fa-user-pen text-[11px] text-blue-400"></i></button>` : ''}
            <button onclick="dzHistDizimos('${esc(m.id)}')" class="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer" style="background:rgba(139,92,246,.15)" title="Espelho de Contribuições"><i class="fa-solid fa-sack-dollar text-[11px] text-purple-400"></i></button>
            <button onclick="dzHistCongs('${esc(m.id)}')" class="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer" style="background:rgba(245,158,11,.15)" title="Histórico de Congregações"><i class="fa-solid fa-building-columns text-[11px] text-amber-500"></i></button>
            ${String(sessao()?.usuario?.perfil || '').toLowerCase() === 'administrador' ? `<button onclick="dzMudarCong('${esc(m.id)}')" class="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer" style="background:rgba(56,189,248,.15)" title="Mudar de congregação"><i class="fa-solid fa-right-left text-[11px] text-sky-400"></i></button>` : ''}
            ${String(sessao()?.usuario?.perfil || '').toLowerCase() === 'administrador' ? `<button onclick="dzVincular('${esc(m.id)}')" class="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer" style="background:rgba(16,185,129,.15);${vinc ? '' : 'opacity:.45'}" title="${vinc ? 'Vínculo ativo — alterar ou remover' : 'Vincular usuário do Portal'}"><i class="fa-solid ${vinc ? 'fa-link' : 'fa-link-slash'} text-[11px] text-emerald-500"></i></button>` : ''}
          </div>
        </div>
      </div>`;
    }).join('') || '<p class="text-center text-xs opacity-60 py-10">Nenhum membro localizado com os filtros selecionados.</p>';
  } catch(e){
    lista.innerHTML = `<p class="text-center text-xs text-red-500 py-10">${esc(e.message || 'Falha ao carregar membros.')}</p>`;
  }
};

/* ---------- modal: histórico de dízimos ---------- */
window.dzHistDizimos = async function(id){
  _dzModal();
  const mem = (F.membros || []).find(x => _idMatch(x.id, id)) || { id, nome: id };
  F.membroSel = id;
  el('dz-modal-titulo').textContent = `Espelho de Contribuições — ${mem.nome}`;
  el('dz-modal-sub').textContent = `${mem.conselho || ''} • ${mem.congregacao || ''} • ID ${id}`;
  const anosDisp = [...new Set((F.membros || []).length ? ['2025','2026','2027'] : ['2026'])];
  const mesesOpts = MESES_ORD.map(m => [m, m]);
  el('dz-modal-filtros').innerHTML = `
    <div class="flex items-end gap-2">
      <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-0.5">De</span><div class="flex gap-1">${selF('dzh-ano-de', anosDisp.map(a => [a, a]), '2026')}${selF('dzh-mes-de', mesesOpts, 'Janeiro')}</div></div>
      <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-0.5">Até</span><div class="flex gap-1">${selF('dzh-ano-ate', anosDisp.map(a => [a, a]), '2026')}${selF('dzh-mes-ate', mesesOpts, 'Dezembro')}</div></div>
      <button onclick="dzFiltrarHist()" class="px-3 py-1.5 rounded-lg text-[11px] font-bold text-white shrink-0 cursor-pointer" style="background:#7c3aed"><i class="fa-solid fa-filter"></i></button>
    </div>`;
  el('dz-modal').classList.remove('hidden');
  await dzFiltrarHist();
};

window.dzFiltrarHist = async function(){
  const corpo = el('dz-modal-corpo');
  corpo.innerHTML = '<div class="flex items-center justify-center gap-2.5 py-10 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando extrato…</div>';
  try {
    const r = await obterHistoricoDizimos(F.membroSel,
      el('dzh-ano-de').value, el('dzh-mes-de').value, el('dzh-ano-ate').value, el('dzh-mes-ate').value);
    if (!r.historico.length){
      corpo.innerHTML = '<p class="text-center text-xs opacity-60 py-8">Nenhum lançamento no período selecionado.</p>';
      return;
    }
    const mesesDist = new Set(r.historico.map(h => `${h.ano}/${h.mes}`)).size;
    corpo.innerHTML = `
      <div class="border rounded-xl p-3 flex items-center justify-between" style="background:rgba(139,92,246,.08);border-color:var(--border-color)">
        <span class="text-[10px] font-bold uppercase opacity-70">Total acumulado • ${r.total_registros} lançamento(s)</span>
        <strong class="text-sm text-purple-400 tabular-nums">${moeda(r.total_acumulado)}</strong>
      </div>
      <div class="grid grid-cols-3 gap-2">
        <div class="border rounded-xl p-2 text-center" style="background:var(--bg-card);border-color:var(--border-color)"><p class="text-[9px] font-bold uppercase opacity-50">Lançamentos</p><p class="font-black text-xs tabular-nums">${r.total_registros}</p></div>
        <div class="border rounded-xl p-2 text-center" style="background:var(--bg-card);border-color:var(--border-color)"><p class="text-[9px] font-bold uppercase opacity-50">Meses</p><p class="font-black text-xs tabular-nums">${mesesDist}</p></div>
        <div class="border rounded-xl p-2 text-center" style="background:var(--bg-card);border-color:var(--border-color)"><p class="text-[9px] font-bold uppercase opacity-50">Média/lanç.</p><p class="font-black text-xs tabular-nums text-emerald-500">${moeda(r.total_registros ? r.total_acumulado / r.total_registros : 0)}</p></div>
      </div>
      ${(() => {
        const grupos = new Map();
        r.historico.forEach(h => { const k = `${h.ano}|${h.mes}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(h); });
        const chaves = [...grupos.keys()].sort((a, b) => {
          const [aA, aM] = a.split('|'), [bA, bM] = b.split('|');
          return (+bA) - (+aA) || MESES_ORD.indexOf(aM) - MESES_ORD.indexOf(bM);
        });
        return chaves.map(k => {
          const [anoG, mesG] = k.split('|');
          const itens = grupos.get(k);
          const totalMes = itens.reduce((t, h) => t + h.valor, 0);
          const kId = k.replace(/[^a-z0-9]/gi, '_');
          return `<div class="border rounded-xl overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="p-3 flex items-center justify-between gap-2 cursor-pointer select-none" onclick="document.getElementById('dzh-grp-${kId}').classList.toggle('hidden');document.getElementById('dzh-ico-${kId}').style.transform=document.getElementById('dzh-grp-${kId}').classList.contains('hidden')?'':'rotate(90deg)'">
          <div class="flex items-center gap-2 min-w-0">
            <i id="dzh-ico-${kId}" class="fa-solid fa-chevron-right text-[9px] text-purple-400 transition-transform shrink-0"></i>
            <div class="min-w-0">
              <p class="text-xs font-bold">${esc(mesG)}/${esc(anoG)}</p>
              <p class="text-[9px] opacity-50">${itens.length} contribuição(ões)</p>
            </div>
          </div>
          <strong class="text-xs text-emerald-500 tabular-nums shrink-0">${moeda(totalMes)}</strong>
        </div>
        <div id="dzh-grp-${kId}" class="hidden border-t divide-y" style="border-color:var(--border-color)">
          ${itens.map(h => `<div class="p-3">
            <div class="flex items-center justify-between gap-2">
              <p class="text-[11px] font-bold">${esc(h.semana)}</p>
              <strong class="text-[11px] text-emerald-500 tabular-nums">${moeda(h.valor)}</strong>
            </div>
            <p class="text-[10px] opacity-60 mt-0.5">${esc(h.conselho)} • ${esc(h.congregacao)}</p>
            <div class="flex items-center gap-2 mt-1.5">
              <span class="px-1.5 py-0.5 rounded text-[9px] font-bold" style="background:var(--bg-input)">${esc(h.forma)}</span>
              <span class="px-1.5 py-0.5 rounded text-[9px] font-bold ${/enviado|confirmado/i.test(h.status) ? 'text-emerald-500' : 'text-amber-500'}" style="background:var(--bg-input)">${esc(h.status)}</span>
              <span class="text-[9px] opacity-50 ml-auto">${esc(h.data)}</span>
            </div>
          </div>`).join('')}
        </div>
      </div>`;
        }).join('');
      })()}`;
  } catch(e){
    corpo.innerHTML = `<p class="text-center text-xs text-red-500 py-8">${esc(e.message || 'Falha ao carregar histórico.')}</p>`;
  }
};

/* ---------- modal: histórico de congregações ---------- */
window.dzHistCongs = async function(id){
  _dzModal();
  const mem = (F.membros || []).find(x => _idMatch(x.id, id)) || { id, nome: id };
  el('dz-modal-titulo').textContent = `Histórico de Congregações — ${mem.nome}`;
  el('dz-modal-sub').textContent = `ID do Membro: ${id} • atual: ${mem.conselho || ''} • ${mem.congregacao || ''}`;
  el('dz-modal-filtros').innerHTML = '';
  el('dz-modal').classList.remove('hidden');
  const corpo = el('dz-modal-corpo');
  corpo.innerHTML = '<div class="flex items-center justify-center gap-2.5 py-10 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando histórico…</div>';
  try {
    const r = await obterHistoricoCongregacoes(id);
    corpo.innerHTML = r.historico.map((h, i) => `<div class="border rounded-xl p-3 flex items-center gap-3" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background:rgba(245,158,11,.12)"><i class="fa-solid fa-building-columns text-amber-500"></i></div>
        <div class="flex-1 min-w-0">
          <p class="font-bold text-xs truncate">${esc(h.congregacao)}</p>
          <p class="text-[10px] opacity-60">${esc(h.conselho)} • ${esc(h.data_inicio)} → ${esc(h.data_fim)}</p>
        </div>
        <span class="px-2 py-0.5 rounded-full text-[9px] font-bold border shrink-0 ${/ativo/i.test(h.status) ? 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10' : 'text-sky-400 border-sky-500/30 bg-sky-500/10'}">${esc(h.status)}</span>
      </div>`).join('') || '<p class="text-center text-xs opacity-60 py-8">Sem histórico de congregações.</p>';
  } catch(e){
    corpo.innerHTML = `<p class="text-center text-xs text-red-500 py-8">${esc(e.message || 'Falha ao carregar histórico.')}</p>`;
  }
};

window.dzFecharModal = function(){ el('dz-modal').classList.add('hidden'); };

/* ---------- migração de congregação (somente administrador) ----------
   Replica salvar_historico_congregacao_membro do desktop: a linha do tempo é
   regravada inteira por chave de mês — mesmo mês corrige, mês posterior
   transfere, mês anterior encaixa retroativo — e o cadastro do membro reflete
   o evento mais recente (o servidor atualiza `membros` a partir da 1ª linha). */
const _chaveMesCong = txt => { const m = /(\d{1,2})\D+(\d{4})/.exec(String(txt || '')); return m ? (+m[2]) * 100 + (+m[1]) : 0; };
const _mesAnteriorCong = chave => { let ano = Math.floor(chave / 100), mes = chave % 100 - 1; if (mes < 1) { mes = 12; ano--; } return String(mes).padStart(2, '0') + '/' + ano; };

window.dzMudarCong = async function(id){
  if (String(sessao()?.usuario?.perfil || '').toLowerCase() !== 'administrador'){
    toast('Só o administrador pode migrar um membro de congregação.');
    return;
  }
  _dzModal();
  const mem = (F.membros || []).find(x => _idMatch(x.id, id)) || { id, nome: id };
  el('dz-modal-titulo').textContent = `Mudar de Congregação — ${mem.nome}`;
  el('dz-modal-sub').textContent = `ID do Membro: ${id} • atual: ${mem.conselho || ''} • ${mem.congregacao || ''}`;
  el('dz-modal-filtros').innerHTML = '';
  el('dz-modal').classList.remove('hidden');
  const corpo = el('dz-modal-corpo');
  corpo.innerHTML = '<div class="flex items-center justify-center gap-2.5 py-10 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando congregações…</div>';
  try {
    const congs = await rcCarregarCongregacoes();
    if (!congs.length) throw new Error('Nenhuma congregação ativa localizada.');
    if (SGEG.ordemCongregacaoIdxG) congs.sort((a, b) => SGEG.ordemCongregacaoIdxG(a.nome) - SGEG.ordemCongregacaoIdxG(b.nome));
    const hoje = new Date(), anoAtual = hoje.getFullYear(), mesAtual = hoje.getMonth() + 1;
    const anos = []; for (let a = 2026; a <= anoAtual + 1; a++) anos.push(a);
    corpo.innerHTML = `
      <p class="text-[10px] opacity-60 leading-relaxed">Informe a <b>nova congregação</b> e o mês em que a mudança passa a valer. O histórico do irmão é regravado automaticamente — igual ao desktop.</p>
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Nova congregação</span>
        <select id="dzmc-cong" class="w-full px-2 py-2 rounded-lg border text-xs font-semibold" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          <option value="">— Selecione —</option>
          ${congs.map(c => `<option value="${esc(c.nome)}" data-conselho="${esc(c.conselho || '')}" ${cf(c.nome) === cf(mem.congregacao) ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}
        </select></div>
      <div class="grid grid-cols-2 gap-2">
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Mês de início</span>
          <select id="dzmc-mes" class="w-full px-2 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            ${MESES_ORD.map((m, i) => `<option value="${i + 1}" ${i + 1 === mesAtual ? 'selected' : ''}>${m}</option>`).join('')}
          </select></div>
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano</span>
          <select id="dzmc-ano" class="w-full px-2 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            ${anos.map(a => `<option ${a === anoAtual ? 'selected' : ''}>${a}</option>`).join('')}
          </select></div>
      </div>
      <p class="text-[9px] opacity-50"><i class="fa-solid fa-circle-info mr-1"></i>Mês já registrado corrige aquele período; mês novo fecha o período anterior.</p>
      <button id="dzmc-btn" onclick="dzConfirmarMudanca('${esc(id)}')" class="w-full py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#0284c7,#38bdf8)"><i class="fa-solid fa-right-left mr-1"></i>Confirmar mudança</button>`;
  } catch(e){
    corpo.innerHTML = `<p class="text-center text-xs text-red-500 py-8">${esc(e.message || 'Falha ao carregar congregações.')}</p>`;
  }
};

window.dzConfirmarMudanca = async function(id){
  const btn = el('dzmc-btn');
  const selCong = el('dzmc-cong'), selMes = el('dzmc-mes'), selAno = el('dzmc-ano');
  const congregacao = String(selCong?.value || '').trim();
  const conselho = String(selCong?.options?.[selCong.selectedIndex]?.dataset?.conselho || 'Conselho 1').trim() || 'Conselho 1';
  if (!congregacao){ toast('Selecione a nova congregação.'); return; }
  const dataInicio = String(+selMes?.value || 1).padStart(2, '0') + '/' + (selAno?.value || '');
  try {
    if (btn){ btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-1"></i>Gravando…'; }
    const mem = (F.membros || []).find(x => _idMatch(x.id, id)) || { id, nome: id };
    const todos = await carregarHistoricoCongs();
    const regs = (todos || []).filter(r => _idMatch(r.id_membro, id));
    // id_membro gravado segue o formato já usado na linha do tempo (o servidor
    // substitui por igualdade exata); sem histórico, usa o id do cadastro.
    const idMembro = String(regs[0]?.id_membro || mem.id || id).trim();

    const porMes = {};
    for (const r of regs){
      porMes[_chaveMesCong(r.data_inicio)] = {
        conselho: r.conselho || 'Conselho 1', congregacao: r.congregacao || 'Sede',
        data_inicio: r.data_inicio, data_fim: String(r.data_fim || '').trim() === 'Ativo' ? '' : String(r.data_fim || ''),
        data_efetivacao: r.data_efetivacao || '', data_corte: r.data_corte || '' };
    }
    // 1ª transferência: materializa a linha de origem a partir do cadastro,
    // senão o período anterior ficava invisível (mesma regra do desktop).
    if (!Object.keys(porMes).length && (cf(mem.conselho) !== cf(conselho) || cf(mem.congregacao) !== cf(congregacao))){
      porMes[_chaveMesCong('01/2026')] = { conselho: mem.conselho || 'Conselho 1', congregacao: mem.congregacao || 'Sede',
        data_inicio: '01/2026', data_fim: '', data_efetivacao: '', data_corte: '' };
    }
    porMes[_chaveMesCong(dataInicio)] = { conselho, congregacao, data_inicio: dataInicio, data_fim: '', data_efetivacao: '', data_corte: '' };

    const chaves = Object.keys(porMes).map(Number).sort((a, b) => a - b);
    const linhas = chaves.map((k, i) => {
      const ev = porMes[k], ultimo = i === chaves.length - 1;
      return { conselho: ev.conselho, congregacao: ev.congregacao, data_inicio: ev.data_inicio,
        data_fim: ultimo ? '' : (ev.data_fim || _mesAnteriorCong(chaves[i + 1])),
        status: ultimo ? 'Ativo' : 'Transferido',
        data_efetivacao: ev.data_efetivacao || '', data_corte: ev.data_corte || '' };
    });

    const res = await api('salvar_historico_congregacoes', { id_membro: idMembro, registros: linhas }, sessao()?.token);
    if (!res?.ok) throw new Error(res?.erro || 'Falha ao gravar a mudança.');

    // Cadastro local reflete o evento mais recente e invalida os caches.
    const vigente = linhas[linhas.length - 1];
    if (mem){ mem.conselho = vigente.conselho; mem.congregacao = vigente.congregacao; }
    F.histCongs = null;
    dzFecharModal();
    toast(`${mem.nome || 'Membro'} migrado para ${vigente.congregacao} a partir de ${vigente.data_inicio}.`);
    await carregarMembros(true);
    dzCarregar();
  } catch(e){
    toast(e.message || 'Falha ao gravar a mudança.');
  } finally {
    if (btn){ btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-right-left mr-1"></i>Confirmar mudança'; }
  }
};

/* ---------- modal: vínculo usuário ↔ membro (Portal do Membro) ----------
   A associação NÃO é automática — a tesouraria/admin valida manualmente,
   porque há irmãos com nomes e telefones parecidos.
   Persistido em app_config.vinculos_membro_portal: {cpf_dig: id_membro}. */
const _cpfDig = v => String(v || '').replace(/\D/g, '');

window.dzVincular = async function(id){
  _dzModal();
  const mem = (F.membros || []).find(x => _idMatch(x.id, id)) || { id, nome: id };
  el('dz-modal-titulo').textContent = `Vínculo do Portal — ${mem.nome}`;
  el('dz-modal-sub').textContent = `ID do Membro: ${id} • ${mem.conselho || ''} • ${mem.congregacao || ''}`;
  el('dz-modal-filtros').innerHTML = '';
  el('dz-modal').classList.remove('hidden');
  const corpo = el('dz-modal-corpo');
  corpo.innerHTML = '<div class="flex items-center justify-center gap-2.5 py-10 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando usuários…</div>';
  try {
    const r = await api('listar_usuarios_vinculo', {}, sessao()?.token);
    if (!r?.ok) throw new Error(r?.erro || 'Falha ao carregar usuários.');
    const vinculos = r.vinculos || {};
    const mNorm = _normIdMembro(id);
    let cpfAtual = '';
    for (const [cpf, idV] of Object.entries(vinculos)) if (_normIdMembro(idV) === mNorm) cpfAtual = cpf;
    const usus = (r.usuarios || []).filter(u => _cpfDig(u.cpf));
    corpo.innerHTML = `
      <p class="text-[10px] opacity-60 leading-relaxed mb-2">Escolha o usuário do sistema que <b>é esta pessoa</b>. Ele passa a ver os lançamentos semanais dele em <b>Meu Financeiro</b> no Portal do Membro.</p>
      <select id="dzv-usuario" class="w-full px-2.5 py-2 rounded-lg border text-xs mb-2" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
        <option value="">— Sem vínculo —</option>
        ${usus.map(u => `<option value="${esc(_cpfDig(u.cpf))}" ${_cpfDig(u.cpf) === cpfAtual ? 'selected' : ''}>${esc(u.nome)} — ${esc(u.cpf)}</option>`).join('')}
      </select>
      ${cpfAtual ? `<p class="text-[10px] font-bold text-emerald-500 mb-2"><i class="fa-solid fa-link mr-1"></i>Vínculo atual: ${esc(cpfAtual)}</p>` : '<p class="text-[10px] opacity-50 mb-2">Nenhum vínculo atual.</p>'}
      <div class="flex gap-2">
        <button onclick="dzSalvarVinculo('${esc(id)}')" class="flex-1 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#10b981,#059669)"><i class="fa-solid fa-check mr-1"></i>Salvar vínculo</button>
        ${cpfAtual ? `<button onclick="dzSalvarVinculo('${esc(id)}', true)" class="px-4 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:#b91c1c"><i class="fa-solid fa-link-slash"></i></button>` : ''}
      </div>`;
  } catch(e){
    corpo.innerHTML = `<p class="text-center text-xs text-red-500 py-8">${esc(e.message || 'Falha ao carregar usuários.')}</p>`;
  }
};

window.dzSalvarVinculo = async function(id, remover){
  try {
    const r = await api('listar_usuarios_vinculo', {}, sessao()?.token);
    if (!r?.ok) throw new Error(r?.erro || 'Falha ao carregar vínculos.');
    const mNorm = _normIdMembro(id);
    const vinculos = r.vinculos || {};
    const novo = {};
    for (const [cpf, idV] of Object.entries(vinculos)) if (_normIdMembro(idV) !== mNorm) novo[cpf] = idV;
    if (!remover) {
      const cpf = _cpfDig(el('dzv-usuario')?.value);
      if (!cpf) { toast('Selecione um usuário.'); return; }
      novo[cpf] = String(id);
    }
    const r2 = await api('salvar_config_sge', { chave: 'vinculos_membro_portal', valor: JSON.stringify(novo) }, sessao()?.token);
    if (!r2?.ok) throw new Error(r2?.erro || 'Falha ao gravar o vínculo.');
    toast(remover ? 'Vínculo removido.' : 'Vínculo salvo.');
    dzVincular(id);
  } catch(e){ toast(e.message || 'Falha ao gravar o vínculo.'); }
};


/* ===================== Frequência =====================
   Port fiel de sge_bridge.obter_dados_frequencia_bi (somente leitura) */

const _normIdMembro = v => {
  let t = String(v ?? '').trim();
  if (!t || ['nan','none','null','-'].includes(t.toLowerCase())) return '';
  if (/^\d+\.0$/.test(t)) t = t.slice(0, -2);
  const d = t.replace(/\D/g, '');
  return d && parseInt(d, 10) > 0 ? String(parseInt(d, 10)).padStart(6, '0') : '';
};
const _nomeCongExib = nome => {
  const texto = String(nome ?? '').trim();
  if (!texto) return '';
  const exc = new Set(['pp','p.p','ad','umad']);
  const lig = new Set(['a','as','e','da','das','de','do','dos','em']);
  return texto.toLowerCase().split(/\s+/).map(p => {
    const limpo = p.replace(/[.,()-]/g, '');
    return exc.has(limpo) ? p.toUpperCase() : lig.has(limpo) ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1);
  }).join(' ');
};
const _periodoIdx = (ano, mes) => {
  const i = MESES_ORD.findIndex(m => m.toLowerCase() === String(mes ?? '').trim().toLowerCase());
  const a = parseInt(ano, 10);
  return i < 0 || !Number.isFinite(a) ? null : a * 12 + i;
};
const _rotuloPeriodo = p => `${MESES_ORD[p % 12]}/${Math.floor(p / 12)}`;
const _numSemana = s => { const m = String(s ?? '').match(/\d+/); return m ? parseInt(m[0], 10) : 0; };
const _formaContrib = parcelas => {
  try {
    const itens = typeof parcelas === 'string' ? JSON.parse(parcelas || '[]') : (parcelas || []);
    const e = (itens || []).reduce((a, i) => a + parseValor(i?.especie), 0);
    const x = (itens || []).reduce((a, i) => a + parseValor(i?.pix), 0);
    if (e > 0 && x > 0) return 'Misto';
    if (x > 0) return 'PIX / Transferência';
  } catch(_){}
  return 'Espécie';
};
const _classificarFreq = (periodos, ref) => {
  const hist = [...periodos].filter(p => p <= ref).sort((a, b) => a - b);
  if (!hist.length) return ['Ausente', null];
  const mesesAus = ref - hist[hist.length - 1];
  if (mesesAus > 0) return ['Ausente', mesesAus];
  if (hist[0] >= ref - 1 && hist.length <= 2) return ['Novo Dizimista', 0];
  for (let p = ref - 2; p <= ref; p++) if (!periodos.has(p)) return ['Irregular', 0];
  return ['Recorrente / Fiel', 0];
};
const FQ_CHAVES = { 'Recorrente / Fiel': 'recorrentes', 'Irregular': 'irregulares', 'Novo Dizimista': 'novos', 'Ausente': 'ausentes' };

/* ---------- ficha analítica individual do dizimista (paridade desktop) ---------- */
async function obterPerfilEvolucaoMembro(idMembro){
  await carregarMembros();
  const mId = String(idMembro ?? '').trim();
  const mem = (F.membros || []).find(x => _idMatch(x.id, mId));
  if (!mem) return { sucesso: false, mensagem: 'Membro não encontrado.' };
  const lancamentos = await carregarTodosLancamentos();
  const hoje = new Date();
  const referencia = hoje.getFullYear() * 12 + hoje.getMonth();

  const periodos = new Set(), valorPorMes = {}, semanasPorMes = {};
  for (const r of lancamentos){
    if (!_idMatch(r.id, mId)) continue;
    const v = parseValor(r.valor);
    if (v <= 0) continue;
    const p = _periodoIdx(r.ano, r.mes);
    if (p === null) continue;
    periodos.add(p);
    valorPorMes[p] = (valorPorMes[p] || 0) + v;
    (semanasPorMes[p] = semanasPorMes[p] || []).push(r.semana);
  }

  const inativo = !!(String(mem.data_inativacao ?? '').trim() && !String(mem.data_reativacao ?? '').trim());
  const perfilAtual = inativo ? 'Inativo' : _classificarFreq(periodos, referencia)[0];
  const ultimoP = periodos.size ? Math.max(...periodos) : null;
  const mesesAusente = ultimoP === null ? null : Math.max(0, referencia - ultimoP);

  const evolucao = [];
  for (let p = Math.max(0, referencia - 11); p <= referencia; p++){
    evolucao.push({ periodo: _rotuloPeriodo(p), contribuiu: periodos.has(p),
      valor: Math.round((valorPorMes[p] || 0) * 100) / 100,
      semanas: semanasPorMes[p] || [], perfil: _classificarFreq(periodos, p)[0] });
  }

  let sequencia = 0, p = referencia;
  while (periodos.has(p)){ sequencia++; p--; }

  const total = Math.round([...periodos].reduce((a, x) => a + (valorPorMes[x] || 0), 0) * 100) / 100;
  return { sucesso: true,
    membro: { id: String(mem.id ?? ''), nome: String(mem.nome ?? ''), conselho: mem.conselho || 'Conselho 1', congregacao: _nomeCongExib(mem.congregacao) },
    perfil_atual: perfilAtual, meses_ausente: mesesAusente, inativo,
    evolucao,
    kpis: { total_acumulado: total,
      media_mensal: periodos.size ? Math.round(total / periodos.size * 100) / 100 : 0,
      maior_valor_mes: periodos.size ? Math.round(Math.max(...Object.values(valorPorMes)) * 100) / 100 : 0,
      meses_com_contribuicao: periodos.size, sequencia_fiel_atual: sequencia } };
}

const FICHA_CORES = {
  'Recorrente / Fiel': { bg: 'rgba(16,185,129,.12)', borda: '#10b981', txt: '#10b981' },
  'Irregular':         { bg: 'rgba(245,158,11,.12)', borda: '#f59e0b', txt: '#f59e0b' },
  'Novo Dizimista':    { bg: 'rgba(217,70,239,.12)', borda: '#d946ef', txt: '#d946ef' },
  'Ausente':           { bg: 'rgba(239,68,68,.12)',  borda: '#ef4444', txt: '#ef4444' },
  'Inativo':           { bg: 'rgba(148,163,184,.12)', borda: '#94a3b8', txt: '#94a3b8' },
};
let _fichaChart = null, _fichaMembroAtual = null;

window.fqAbrirFicha = async function(id){
  _fichaMembroAtual = id;
  const overlay = document.createElement('div');
  overlay.id = 'ficha-overlay';
  overlay.className = 'fixed inset-0 z-[95] flex items-end justify-center';
  overlay.style.cssText = 'background:rgba(2,6,23,.7);backdrop-filter:blur(6px)';
  overlay.onclick = e => { if (e.target === overlay) fqFecharFicha(); };
  overlay.innerHTML = `
    <div class="w-full rounded-t-3xl max-h-[92vh] flex flex-col overflow-hidden" style="background:var(--bg-card);border:1px solid var(--border-color);border-bottom:none;max-width:560px">
      <div class="flex items-center justify-between px-4 pt-4 pb-3 border-b shrink-0" style="border-color:var(--border-color)">
        <div class="min-w-0">
          <p id="ficha-nome" class="font-cinzel font-bold text-sm text-sky-400 truncate">Ficha do Dizimista</p>
          <p id="ficha-sub" class="text-[10px] opacity-60 truncate">Carregando análise…</p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span id="ficha-badge" class="text-[9px] font-bold px-2.5 py-1 rounded-full border"></span>
          <button onclick="fqFecharFicha()" class="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer" style="background:var(--bg-input)"><i class="fa-solid fa-xmark"></i></button>
        </div>
      </div>
      <div class="overflow-y-auto px-4 py-3 space-y-3">
        <div id="ficha-kpis" class="grid grid-cols-2 gap-2"></div>
        <div class="p-3 rounded-2xl border" style="border-color:var(--border-color);background:var(--bg-input)">
          <p class="text-[9px] font-bold uppercase opacity-60 mb-2">Contribuições — últimos 12 meses</p>
          <div class="h-40"><canvas id="ficha-grafico"></canvas></div>
        </div>
        <div class="p-3 rounded-2xl border" style="border-color:var(--border-color);background:var(--bg-input)">
          <p class="text-[9px] font-bold uppercase opacity-60 mb-2">Classificação mês a mês</p>
          <div id="ficha-timeline" class="flex flex-wrap gap-1.5"></div>
        </div>
        <button onclick="fqFecharFicha();dzHistDizimos('${esc(id)}')" class="w-full py-2.5 rounded-xl border text-[11px] font-bold cursor-pointer" style="border-color:rgba(14,165,233,.4);color:#38bdf8;background:rgba(14,165,233,.08)"><i class="fa-solid fa-clock-rotate-left mr-1"></i>Ver extrato completo</button>
        <p id="ficha-rodape" class="text-[10px] opacity-60 text-center pb-2"></p>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  try {
    const res = await obterPerfilEvolucaoMembro(id);
    if (!res.sucesso){ el('ficha-sub').textContent = res.mensagem || 'Erro ao carregar.'; return; }
    const mb = res.membro || {};
    el('ficha-nome').textContent = mb.nome || 'Dizimista';
    el('ficha-sub').textContent = `${mb.conselho} • ${mb.congregacao} • ID ${mb.id}`;
    const c = FICHA_CORES[res.perfil_atual] || FICHA_CORES['Ausente'];
    const badge = el('ficha-badge');
    badge.textContent = res.perfil_atual;
    badge.style.cssText = `background:${c.bg};border-color:${c.borda};color:${c.txt}`;

    const k = res.kpis || {};
    el('ficha-kpis').innerHTML = [
      ['Total acumulado', moeda(k.total_acumulado), 'text-emerald-400'],
      ['Média mensal', moeda(k.media_mensal), 'text-sky-400'],
      ['Maior mês', moeda(k.maior_valor_mes), 'text-purple-400'],
      ['Sequência fiel', `${k.sequencia_fiel_atual || 0} ${k.sequencia_fiel_atual === 1 ? 'mês' : 'meses'}`, 'text-amber-400'],
    ].map(([rot, val, cor]) => `
      <div class="p-2.5 rounded-xl border text-center" style="border-color:var(--border-color);background:var(--bg-input)">
        <p class="text-[8px] font-bold uppercase opacity-60">${rot}</p>
        <p class="text-[13px] font-bold ${cor} mt-0.5">${val}</p>
      </div>`).join('');

    const evo = res.evolucao || [];
    const canvas = el('ficha-grafico');
    if (canvas && typeof Chart !== 'undefined'){
      if (_fichaChart) _fichaChart.destroy();
      _fichaChart = new Chart(canvas, { type: 'bar',
        data: { labels: evo.map(e => e.periodo), datasets: [{
          data: evo.map(e => e.valor),
          backgroundColor: evo.map(e => e.contribuiu ? '#10b981' : 'rgba(148,163,184,.18)'),
          borderColor: evo.map(e => e.contribuiu ? '#10b981' : 'rgba(148,163,184,.35)'),
          borderWidth: 1, borderRadius: 4, minBarLength: 3 }] },
        options: { responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false },
            tooltip: { callbacks: {
              label: ctx => ` ${moeda(ctx.parsed.y)} — ${evo[ctx.dataIndex].perfil}`,
              afterLabel: ctx => evo[ctx.dataIndex].contribuiu ? `Semanas: ${(evo[ctx.dataIndex].semanas || []).join(', ')}` : 'Sem contribuição' } } },
          scales: {
            x: { ticks: { color: '#94a3b8', font: { size: 8 }, maxRotation: 45 }, grid: { display: false } },
            y: { beginAtZero: true, ticks: { color: '#94a3b8', font: { size: 8 }, callback: v => 'R$ ' + Number(v).toLocaleString('pt-BR') }, grid: { color: 'rgba(148,163,184,.12)' } } } } });
    }

    el('ficha-timeline').innerHTML = evo.map(e => {
      const cc = FICHA_CORES[e.perfil] || FICHA_CORES['Ausente'];
      return `<span class="text-[8px] font-bold px-1.5 py-0.5 rounded-md border" style="background:${cc.bg};border-color:${cc.borda};color:${cc.txt}">${e.periodo}: ${e.perfil.replace('Recorrente / Fiel','Fiel').replace('Novo Dizimista','Novo')}</span>`;
    }).join('');

    const ausTxt = res.meses_ausente === null ? 'Nunca contribuiu' : res.meses_ausente === 0 ? 'Em dia' : `${res.meses_ausente} ${res.meses_ausente === 1 ? 'mês' : 'meses'} sem dizimar`;
    el('ficha-rodape').textContent = `${k.meses_com_contribuicao || 0} mês(es) com contribuição • ${ausTxt}`;
  } catch (e) {
    el('ficha-sub').textContent = 'Erro: ' + e;
  }
};

window.fqFecharFicha = function(){
  document.getElementById('ficha-overlay')?.remove();
  if (_fichaChart){ _fichaChart.destroy(); _fichaChart = null; }
};

window.fqAjudaFreq = function(){
  const overlay = document.createElement('div');
  overlay.id = 'fqajuda-overlay';
  overlay.className = 'fixed inset-0 z-[96] flex items-end justify-center';
  overlay.style.cssText = 'background:rgba(2,6,23,.7);backdrop-filter:blur(6px)';
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  const item = (cor, titulo, txt) => `
    <div class="flex items-start gap-2.5 p-3 rounded-xl border" style="border-color:var(--border-color);background:${cor}12">
      <span class="w-2.5 h-2.5 rounded-full mt-1 shrink-0" style="background:${cor}"></span>
      <div><p class="text-[11px] font-bold" style="color:${cor}">${titulo}</p>
      <p class="text-[10px] opacity-75 leading-relaxed">${txt}</p></div>
    </div>`;
  overlay.innerHTML = `
    <div class="w-full rounded-t-3xl max-h-[88vh] flex flex-col overflow-hidden" style="background:var(--bg-card);border:1px solid var(--border-color);border-bottom:none;max-width:560px">
      <div class="flex items-center justify-between px-4 pt-4 pb-3 border-b shrink-0" style="border-color:var(--border-color)">
        <p class="font-cinzel font-bold text-sm text-sky-400">Como funciona a classificação</p>
        <button onclick="document.getElementById('fqajuda-overlay').remove()" class="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer" style="background:var(--bg-input)"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="overflow-y-auto px-4 py-3 space-y-3">
        <p class="text-[10px] opacity-75 leading-relaxed">Um mês <b>conta como contribuído</b> quando existe <b>qualquer lançamento com valor maior que zero</b> naquele mês — não importa quantas semanas, nem o valor.</p>
        ${item('#10b981','Recorrente / Fiel','Dizimou no mês de referência <b>e nos dois meses anteriores</b> — 3 meses seguidos sem falta.')}
        ${item('#f59e0b','Irregular','Dizimou no mês de referência, mas <b>faltou em pelo menos um dos dois meses anteriores</b>.')}
        ${item('#d946ef','Novo Dizimista','A <b>primeira contribuição da vida</b> foi no mês atual ou no anterior, com no máximo 2 meses de histórico. Quem volta depois de muito tempo parado <b>não</b> vira Novo — entra como Irregular ou Fiel.')}
        ${item('#ef4444','Ausente','<b>Não dizimou no mês de referência</b> — basta 1 mês sem contribuir. O contador mostra há quantos meses está sem dizimar; "Nunca" indica membro sem nenhum lançamento.')}
        <div class="text-[10px] opacity-75 leading-relaxed space-y-1.5 border-t pt-3 pb-2" style="border-color:var(--border-color)">
          <p><i class="fa-solid fa-circle-info text-sky-400 mr-1"></i><b>Membros inativos</b> ficam fora da classificação e são contados à parte.</p>
          <p><i class="fa-solid fa-chart-line text-sky-400 mr-1"></i><b>Evolução mensal</b>: o gráfico reclassifica todos os membros mês a mês nos últimos 12 meses — o mesmo membro pode aparecer Novo, depois Fiel, depois Ausente.</p>
          <p><i class="fa-solid fa-user-check text-sky-400 mr-1"></i><b>Ficha individual</b>: toque no nome do membro na lista para ver a análise completa dele.</p>
        </div>
      </div>
    </div>`;
  document.body.appendChild(overlay);
};

async function dadosFrequenciaBI({ ano, mes, conselho = 'Todos', congregacao = 'Todas' }){
  await carregarMembros();
  const lancamentos = await carregarTodosLancamentos();
  const histTodos = await carregarHistoricoCongs();
  const histMapFq = {};
  for (const r of (histTodos || [])){
    const k = String(r.id_membro ?? '').trim();
    (histMapFq[k] = histMapFq[k] || []).push(r);
  }
  const hoje = new Date();
  const referencia = _periodoIdx(ano, mes) ?? (hoje.getFullYear() * 12 + hoje.getMonth());
  const mesRef = mes && MESES_ORD.includes(mes) ? mes : MESES_ORD[hoje.getMonth()];
  const anoRef = String(ano || hoje.getFullYear());

  const contribuicoes = {}, ultimos = {};
  for (const r of lancamentos){
    if (parseValor(r.valor) <= 0) continue;
    const per = _periodoIdx(r.ano, r.mes);
    if (per === null || per > referencia) continue;
    const chave = _normIdMembro(r.id);
    if (!chave) continue;
    (contribuicoes[chave] = contribuicoes[chave] || new Set()).add(per);
    const ordem = [per, _numSemana(r.semana)];
    if (!ultimos[chave] || ordem[0] > ultimos[chave][0][0] || (ordem[0] === ultimos[chave][0][0] && ordem[1] > ultimos[chave][0][1]))
      ultimos[chave] = [ordem, r.semana, r.valor, r.detalhes_parcelas];
  }

  const contagem = { recorrentes: 0, irregulares: 0, novos: 0, ausentes: 0, ativos: 0, inativos: 0 };
  const faixas = { '1': 0, '2': 0, '3': 0, '6': 0, nunca: 0 };
  const detalhes = [], membrosAtivos = [];
  const porConselho = {}, porCongregacao = {};

  for (const m of (F.membros || [])){
    if (String(m.excluido_em ?? '').trim()) continue;
    const vigFq = _semVigente(m.id, mesRef, anoRef, histMapFq);
    const consM = String(vigFq?.conselho || m.conselho || '').trim();
    const congM = _nomeCongExib(vigFq?.congregacao || m.congregacao);
    if (!['', 'Todos', 'Todas'].includes(conselho ?? 'Todos') && consM.toLowerCase() !== String(conselho).toLowerCase()) continue;
    if (!['', 'Todos', 'Todas'].includes(congregacao ?? 'Todas') && congM.toLowerCase() !== String(congregacao).toLowerCase()) continue;

    const inativo = !!(String(m.data_inativacao ?? '').trim() && !String(m.data_reativacao ?? '').trim());
    if (inativo){ contagem.inativos++; continue; }
    const chave = _normIdMembro(m.id);
    const periodos = contribuicoes[chave] || new Set();
    const [perfil, mesesAus] = _classificarFreq(periodos, referencia);
    const ch = FQ_CHAVES[perfil];
    contagem[ch]++;
    membrosAtivos.push([consM, periodos]);
    for (const mapa of [porConselho, porCongregacao]){
      const nome = mapa === porConselho ? (consM || 'Sem conselho') : (congM || 'Sem congregação');
      (mapa[nome] = mapa[nome] || { recorrentes: 0, irregulares: 0, novos: 0, ausentes: 0 })[ch]++;
    }
    if (mesesAus === null) faixas.nunca++;
    else for (const lim of [1, 2, 3, 6]) if (mesesAus >= lim) faixas[String(lim)]++;

    const ult = ultimos[chave];
    detalhes.push({ id: String(m.id ?? ''), nome: String(m.nome ?? ''), conselho: consM, congregacao: congM,
      perfil, meses_ausente: mesesAus,
      ultima_contribuicao: ult ? `${_numSemana(ult[1])}ª Semana • ${_rotuloPeriodo(ult[0][0])}` : 'Nunca contribuiu',
      ultimo_valor: ult ? parseValor(ult[2]) : 0,
      ultima_forma: ult ? _formaContrib(ult[3]) : '-',
      meses_com_contribuicao: periodos.size });
  }
  detalhes.sort((a, b) => (-(a.meses_ausente ?? 9999) + (b.meses_ausente ?? 9999)) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const total = contagem.recorrentes + contagem.irregulares + contagem.novos + contagem.ausentes;
  contagem.ativos = total;
  const janelaAtv = [referencia - 4, referencia - 3, referencia - 2, referencia - 1, referencia];
  contagem.ativos_regulares = membrosAtivos.filter(([, periodos]) => janelaAtv.filter(p => periodos.has(p)).length >= 3).length;
  const perc = {};
  for (const k of ['recorrentes', 'irregulares', 'novos', 'ausentes']) perc[k] = total ? contagem[k] / total * 100 : 0;

  const evolucao = [];
  for (let p = Math.max(0, referencia - 11); p <= referencia; p++){
    const linha = { periodo: _rotuloPeriodo(p), recorrentes: 0, irregulares: 0, novos: 0, ausentes: 0 };
    for (const [, periodos] of membrosAtivos) linha[FQ_CHAVES[_classificarFreq(periodos, p)[0]]]++;
    evolucao.push(linha);
  }
  return { sucesso: true, ...contagem, faixas_ausencia: faixas, percentuais: perc,
    evolucao_mensal: evolucao, por_conselho: porConselho, por_congregacao: porCongregacao,
    taxa_fidelidade: `${(total ? contagem.recorrentes / total * 100 : 0).toFixed(1)}%`,
    total_avaliados: total, data_referencia: _rotuloPeriodo(referencia), membros: detalhes };
}

/* Exportada para o card "Dizimistas" do Panorama inicial (index.html) —
   regra compartilhada: ativos_regulares = dizimou em 3+ dos ultimos 5 meses. */
window.dadosFrequenciaBI = dadosFrequenciaBI;

/* ===================== ANÁLISE POR CONGREGAÇÃO (somente leitura) ===================== */
/* Paridade com obter_analise_congregacao_web (desktop): fotografia dos dizimistas
   por congregação — mensal ou anual — com perfis, contribuintes, arrecadado e
   transferências vindas do histórico de vigências. */
const AN = { ano: String(new Date().getFullYear()), modo: 'mensal', mes: MESES_ORD[new Date().getMonth()], conselho: 'Todos', congregacao: 'Todas', dados: null, aberta: null };

function _anPeriodos(anoStr, modo, mesNome){
  const a = parseInt(anoStr, 10) || new Date().getFullYear();
  const idx = MESES_ORD.indexOf(mesNome);
  const hoje = new Date();
  const limite = hoje.getFullYear() * 12 + hoje.getMonth();
  let per;
  if (modo === 'anual'){
    per = Array.from({ length: 12 }, (_, i) => a * 12 + i).filter(p => p <= limite);
  } else {
    per = idx < 0 ? [limite] : [a * 12 + idx];
  }
  return { a, per, ref: per.length ? Math.max(...per) : limite, mesRef: modo === 'anual' ? MESES_ORD[per.length ? Math.max(...per) % 12 : hoje.getMonth()] : (idx < 0 ? MESES_ORD[hoje.getMonth()] : mesNome) };
}

async function _anCarregarDados(){
  const { a, per, ref, mesRef } = _anPeriodos(AN.ano, AN.modo, AN.mes);
  await carregarMembros();
  const lancAno = await carregarLancamentosAno(String(a));
  const bi = await dadosFrequenciaBI({ ano: String(a), mes: mesRef });
  const histTodos = await carregarHistoricoCongs();
  const histMapAn = {};
  for (const r of (histTodos || [])){
    const k = String(r.id_membro ?? '').trim();
    (histMapAn[k] = histMapAn[k] || []).push(r);
  }
  const setPer = new Set(per);

  /* Transferências no período: vigência que começa em congregação diferente da
     anterior = entrada; o registro anterior (com fim no período) = saída. */
  const transfIn = {}, transfOut = {};
  for (const regs of Object.values(histMapAn)){
    const ord = regs.filter(r => r.status !== 'Programado').slice().sort((x, y) => (_perMM(x.data_efetivacao || x.data_inicio) || 0) - (_perMM(y.data_efetivacao || y.data_inicio) || 0));
    for (let i = 1; i < ord.length; i++){
      const ini = _perMM(ord[i].data_efetivacao || ord[i].data_inicio);
      const fimAnt = _perMM(ord[i - 1].data_fim);
      const aIni = ini !== null ? Math.floor(ini / 100) : null, mIni = ini !== null ? ini % 100 : null;
      const perIni = aIni !== null ? aIni * 12 + (mIni - 1) : null;
      if (perIni !== null && setPer.has(perIni) && cf(ord[i - 1].congregacao) !== cf(ord[i].congregacao)){
        const congN = _nomeCongExib(ord[i].congregacao) || 'Sem congregação';
        const congA = _nomeCongExib(ord[i - 1].congregacao) || 'Sem congregação';
        transfIn[congN] = (transfIn[congN] || 0) + 1;
        const aFim = fimAnt !== null ? Math.floor(fimAnt / 100) : null, mFim = fimAnt !== null ? fimAnt % 100 : null;
        const perFim = aFim !== null ? aFim * 12 + (mFim - 1) : null;
        if (perFim === null || perFim >= per[0]) transfOut[congA] = (transfOut[congA] || 0) + 1;
      }
    }
  }

  /* Membros ativos já vêm com congregação vigente na referência (mesma fonte
     da tela Frequência). Agrego por congregação + valor/mês dos lançamentos. */
  const memPorChave = {};
  for (const m of (F.membros || [])) memPorChave[_normIdMembro(m.id)] = m;
  const lancPorCong = {};      // congregacao -> { pessoas:Set, valor, meses:Set, porPessoa: {chave: {meses:Set, valor}} }
  for (const r of (lancAno || [])){
    const v = parseValor(r.valor);
    if (v <= 0) continue;
    const p = _periodoIdx(r.ano, r.mes);
    if (p === null || !setPer.has(p)) continue;
    const chave = _normIdMembro(r.id);
    if (!chave) continue;
    const mem = memPorChave[chave];
    const mesLanc = String(r.mes || '');
    const vigL = _semVigente(mem?.id ?? r.id, mesLanc, String(r.ano || a), histMapAn);
    const congL = _nomeCongExib(vigL?.congregacao || mem?.congregacao || r.destino_congregacao) || 'Sem congregação';
    const g = lancPorCong[congL] = lancPorCong[congL] || { pessoas: new Set(), valor: 0, porPessoa: {} };
    g.pessoas.add(chave); g.valor += v;
    (g.porPessoa[chave] = g.porPessoa[chave] || { meses: new Set(), valor: 0 }).meses.add(p);
    g.porPessoa[chave].valor += v;
  }

  const conselhosSet = new Set(), consPorCong = {};
  const congs = {};
  for (const d of (bi.membros || [])){
    const cons = d.conselho || 'Sem conselho', cong = d.congregacao || 'Sem congregação';
    conselhosSet.add(cons); consPorCong[cong] = cons;
    const g = congs[cong] = congs[cong] || { conselho: cons, cadastrados: 0, recorrentes: 0, irregulares: 0, novos: 0, ausentes: 0, nunca: 0, membros: [] };
    g.cadastrados++;
    const ch = FQ_CHAVES[d.perfil] || 'ausentes';
    g[ch]++;
    if (d.meses_ausente === null) g.nunca++;
    g.membros.push(d);
  }
  /* Congregação que só teve lançamento (ninguém cadastrado) também entra. */
  for (const [cong, g] of Object.entries(lancPorCong)){
    if (!congs[cong]) congs[cong] = { conselho: consPorCong[cong] || '—', cadastrados: 0, recorrentes: 0, irregulares: 0, novos: 0, ausentes: 0, nunca: 0, membros: [] };
    congs[cong].arrecadado = g.valor;
    congs[cong].contribuintes = g.pessoas.size;
    for (const d of congs[cong].membros){
      const p = g.porPessoa[_normIdMembro(d.id)];
      d.valor_periodo = p ? p.valor : 0;
      d.meses_periodo = p ? p.meses.size : 0;
    }
  }
  for (const [cong, g] of Object.entries(congs)){
    g.transf_in = transfIn[cong] || 0;
    g.transf_out = transfOut[cong] || 0;
    g.fidelidade = g.cadastrados ? g.recorrentes / g.cadastrados * 100 : 0;
    g.membros.sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'));
  }

  const ordPerfil = { 'Recorrente / Fiel': 0, 'Irregular': 1, 'Novo Dizimista': 2, 'Ausente': 3 };
  for (const g of Object.values(congs))
    g.membros.sort((x, y) => (ordPerfil[x.perfil] ?? 9) - (ordPerfil[y.perfil] ?? 9) || x.nome.localeCompare(y.nome, 'pt-BR'));

  return {
    rotulo: AN.modo === 'anual' ? `Anual ${a}` : `${mesRef}/${a}`,
    conselhos: [...conselhosSet].sort((x, y) => x.localeCompare(y, 'pt-BR')),
    congregacoes: congs, ref,
    totais: {
      dizimistas: (bi.total_avaliados || 0), fiéis: bi.recorrentes || 0,
      irregNovos: (bi.irregulares || 0) + (bi.novos || 0),
      ausentes: bi.ausentes || 0, nunca: Object.values(congs).reduce((s, g) => s + g.nunca, 0),
      arrecadado: Object.values(congs).reduce((s, g) => s + (g.arrecadado || 0), 0),
      contribuintes: Object.values(congs).reduce((s, g) => s + (g.contribuintes || 0), 0),
      transfIn: Object.values(transfIn).reduce((a2, b) => a2 + b, 0),
      transfOut: Object.values(transfOut).reduce((a2, b) => a2 + b, 0),
      fidelidade: bi.total_avaliados ? (bi.recorrentes || 0) / bi.total_avaliados * 100 : 0,
    }
  };
}

function _anFiltro(dados){
  const out = {};
  for (const [cong, g] of Object.entries(dados.congregacoes)){
    if (AN.conselho !== 'Todos' && cf(g.conselho) !== cf(AN.conselho)) continue;
    if (AN.congregacao !== 'Todas' && cf(cong) !== cf(AN.congregacao)) continue;
    out[cong] = g;
  }
  const t = { dizimistas: 0, fiéis: 0, irregNovos: 0, ausentes: 0, nunca: 0, arrecadado: 0, contribuintes: 0, transfIn: 0, transfOut: 0, fidelidade: 0 };
  for (const g of Object.values(out)){
    t.dizimistas += g.cadastrados; t.fiéis += g.recorrentes; t.irregNovos += g.irregulares + g.novos;
    t.ausentes += g.ausentes; t.nunca += g.nunca; t.arrecadado += g.arrecadado || 0;
    t.contribuintes += g.contribuintes || 0; t.transfIn += g.transf_in; t.transfOut += g.transf_out;
  }
  t.fidelidade = t.dizimistas ? t.fiéis / t.dizimistas * 100 : 0;
  return { congs: out, totais: t };
}

const _anKpi = (rotulo, valor, sub, cor) => `
  <div class="rounded-xl border p-2.5" style="border-color:var(--border-color);background:var(--bg-input)">
    <p class="text-[8px] font-bold uppercase opacity-55 leading-tight">${rotulo}</p>
    <p class="text-sm font-extrabold mt-0.5" style="color:${cor}">${valor}</p>
    <p class="text-[8px] opacity-50 leading-tight">${sub}</p>
  </div>`;

function _anTextoWA(dados, congFiltro){
  const { congs, totais } = _anFiltro(dados);
  const linhas = [`*ANÁLISE DE DIZIMISTAS — ${dados.rotulo.toUpperCase()}*`, ''];
  if (AN.conselho !== 'Todos') linhas.push(`Conselho: ${AN.conselho}`);
  if (AN.congregacao !== 'Todas') linhas.push(`Congregação: ${AN.congregacao}`);
  linhas.push(`Dizimistas ativos: ${totais.dizimistas}`,
    `Fiéis: ${totais.fiéis} (${totais.fidelidade.toFixed(1)}%)`,
    `Irregulares + Novos: ${totais.irregNovos}`,
    `Ausentes: ${totais.ausentes} (${totais.nunca} nunca dizimaram)`,
    `Transferências: +${totais.transfIn} entrada(s) / -${totais.transfOut} saída(s)`,
    `Arrecadado: ${moeda(totais.arrecadado)} por ${totais.contribuintes} contribuinte(s)`, '');
  for (const [cong, g] of Object.entries(congs).sort((a, b) => b[1].cadastrados - a[1].cadastrados)){
    linhas.push(`*${cong.toUpperCase()}* — ${g.cadastrados} cad. | ${g.recorrentes} fiéis (${g.fidelidade.toFixed(0)}%) | ${g.ausentes} aus. | ${g.contribuintes || 0} contrib. | ${moeda(g.arrecadado || 0)}`);
    if (congFiltro){
      for (const [rot, perfis] of [['FIÉIS', ['Recorrente / Fiel']], ['IRREGULARES', ['Irregular']], ['NOVOS', ['Novo Dizimista']], ['AUSENTES', ['Ausente']]]){
        const lista = g.membros.filter(m => perfis.includes(m.perfil));
        if (!lista.length) continue;
        linhas.push(`  _${rot} (${lista.length}):_`);
        lista.forEach((m, i) => linhas.push(`  ${i + 1}. ${m.nome}${m.meses_ausente ? ` — ${m.meses_ausente}m aus.` : ''}`));
      }
    }
    linhas.push('');
  }
  linhas.push(`_SGE · ${new Date().toLocaleDateString('pt-BR')}_`);
  return linhas.join('\n');
}

function anRender(){
  const sub = el('fin-sub');
  if (!AN.dados){
    sub.innerHTML = `${_anFiltrosHtml()}
      <div class="border rounded-2xl p-6 text-center" style="background:var(--bg-card);border-color:var(--border-color)">
        <i class="fa-solid fa-circle-notch fa-spin text-amber-400 text-xl"></i>
        <p class="text-[10px] opacity-60 mt-2">Consolidando dizimistas por congregação…</p>
      </div>`;
    _anCarregarDados().then(d => { AN.dados = d; anRender(); })
      .catch(e => { el('fin-sub').innerHTML = `${_anFiltrosHtml()}<div class="border rounded-2xl p-4 text-center text-xs" style="background:var(--bg-card);border-color:var(--border-color)"><i class="fa-solid fa-triangle-exclamation text-amber-400 mr-1"></i>Falha ao carregar: ${esc(e.message || e)}</div>`; });
    return;
  }
  const { congs, totais } = _anFiltro(AN.dados);
  const congSelHtml = AN.aberta && congs[AN.aberta] ? _anMembrosHtml(congs[AN.aberta]) : '';
  sub.innerHTML = `${_anFiltrosHtml()}
    <div class="grid grid-cols-2 gap-2">
      ${_anKpi('Dizimistas', totais.dizimistas, `cadastrados · ${AN.dados.rotulo}`, '#38bdf8')}
      ${_anKpi('Fiéis', `${totais.fiéis} (${totais.fidelidade.toFixed(1)}%)`, 'recorrentes na referência', '#10b981')}
      ${_anKpi('Irreg. + Novos', totais.irregNovos, 'contribuem às vezes / chegando', '#f59e0b')}
      ${_anKpi('Ausentes', totais.ausentes, `${totais.nunca} nunca dizimaram`, '#ef4444')}
      ${_anKpi('Transferências', `${totais.transfIn} ⇄ ${totais.transfOut}`, 'entradas / saídas no período', '#a78bfa')}
      ${_anKpi('Arrecadado', moeda(totais.arrecadado), `${totais.contribuintes} contribuinte(s)`, '#d4af37')}
    </div>
    <div class="border rounded-2xl overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="px-3 py-2.5 flex items-center gap-2" style="border-bottom:1px solid var(--border-color)">
        <p class="flex-1 text-[10px] font-extrabold uppercase tracking-widest" style="color:var(--text-muted)"><i class="fa-solid fa-table mr-1 text-amber-400"></i>Congregações — toque p/ ver o rol</p>
        <button onclick="anCopiarWA()" class="px-2.5 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer flex items-center gap-1.5" style="background:rgba(16,185,129,.15);color:#34d399;border:1px solid rgba(16,185,129,.35)"><i class="fa-brands fa-whatsapp"></i>Copiar</button>
      </div>
      <div class="overflow-x-auto"><table class="w-full text-[10px]">
        <thead><tr class="text-left" style="color:var(--text-muted)">
          <th class="px-3 py-2 font-bold">Congregação</th><th class="px-2 py-2 font-bold text-center">Cad.</th><th class="px-2 py-2 font-bold text-center">Fiéis</th><th class="px-2 py-2 font-bold text-center">Irr.</th><th class="px-2 py-2 font-bold text-center">Nov.</th><th class="px-2 py-2 font-bold text-center">Aus.</th><th class="px-2 py-2 font-bold text-center">Nunc.</th><th class="px-2 py-2 font-bold text-center">Tr.</th><th class="px-2 py-2 font-bold text-center">Contrib.</th><th class="px-2 py-2 font-bold text-right">Arrecad.</th><th class="px-2 py-2 font-bold text-right">Fid.%</th>
        </tr></thead>
        <tbody>${Object.entries(congs).sort((a, b) => b[1].cadastrados - a[1].cadastrados).map(([cong, g]) => `
          <tr onclick="anToggleCong('${cong.replace(/'/g, "\\'")}')" class="cursor-pointer" style="border-top:1px solid var(--border-color);${AN.aberta === cong ? 'background:rgba(245,158,11,.08)' : ''}">
            <td class="px-3 py-2 font-bold whitespace-nowrap"><i class="fa-solid ${AN.aberta === cong ? 'fa-chevron-down' : 'fa-chevron-right'} text-[8px] opacity-50 mr-1.5"></i>${esc(cong)}<span class="block text-[8px] font-normal opacity-50">${esc(g.conselho)}</span></td>
            <td class="px-2 py-2 text-center">${g.cadastrados}</td>
            <td class="px-2 py-2 text-center text-emerald-400 font-bold">${g.recorrentes}</td>
            <td class="px-2 py-2 text-center text-amber-400">${g.irregulares}</td>
            <td class="px-2 py-2 text-center text-fuchsia-400">${g.novos}</td>
            <td class="px-2 py-2 text-center text-rose-400">${g.ausentes}</td>
            <td class="px-2 py-2 text-center opacity-60">${g.nunca}</td>
            <td class="px-2 py-2 text-center text-purple-300">${g.transf_in + g.transf_out || '—'}</td>
            <td class="px-2 py-2 text-center">${g.contribuintes || 0}</td>
            <td class="px-2 py-2 text-right font-bold">${moeda(g.arrecadado || 0)}</td>
            <td class="px-2 py-2 text-right font-bold" style="color:${g.fidelidade >= 50 ? '#10b981' : g.fidelidade >= 25 ? '#f59e0b' : '#ef4444'}">${g.fidelidade.toFixed(0)}%</td>
          </tr>`).join('') || '<tr><td colspan="11" class="px-3 py-4 text-center opacity-60">Nenhuma congregação no filtro.</td></tr>'}
        </tbody>
        ${Object.keys(congs).length > 1 ? `<tfoot><tr class="font-bold" style="border-top:2px solid var(--border-color)">
          <td class="px-3 py-2">CAMPO (${Object.keys(congs).length} cong.)</td>
          <td class="px-2 py-2 text-center">${totais.dizimistas}</td><td class="px-2 py-2 text-center text-emerald-400">${totais.fiéis}</td><td class="px-2 py-2 text-center" colspan="2">${totais.irregNovos}</td><td class="px-2 py-2 text-center text-rose-400">${totais.ausentes}</td><td class="px-2 py-2 text-center">${totais.nunca}</td><td class="px-2 py-2 text-center">${totais.transfIn + totais.transfOut || '—'}</td><td class="px-2 py-2 text-center">${totais.contribuintes}</td><td class="px-2 py-2 text-right">${moeda(totais.arrecadado)}</td><td class="px-2 py-2 text-right">${totais.fidelidade.toFixed(0)}%</td>
        </tr></tfoot>` : ''}
      </table></div>
    </div>
    ${congSelHtml}`;
}

function _anMembrosHtml(g){
  const cor = FICHA_CORES;
  return `<div class="border rounded-2xl overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
    <div class="px-3 py-2.5 flex items-center gap-2" style="border-bottom:1px solid var(--border-color)">
      <p class="flex-1 text-[10px] font-extrabold uppercase tracking-widest" style="color:var(--text-muted)"><i class="fa-solid fa-users mr-1 text-amber-400"></i>${esc(AN.aberta)} — rol de dizimistas</p>
      <button onclick="anCopiarWA()" class="px-2.5 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer flex items-center gap-1.5" style="background:rgba(16,185,129,.15);color:#34d399;border:1px solid rgba(16,185,129,.35)"><i class="fa-brands fa-whatsapp"></i>Copiar</button>
    </div>
    <div class="divide-y" style="border-color:var(--border-color)">
      ${g.membros.map(m => {
        const c = cor[m.perfil] || cor.Ausente;
        return `<div class="px-3 py-2 flex items-center gap-2">
          <div class="flex-1 min-w-0">
            <p class="text-xs font-bold truncate">${esc(m.nome)}</p>
            <p class="text-[9px] opacity-55">${m.perfil === 'Ausente' ? esc(m.ultima_contribuicao) : `${moeda(m.valor_periodo || 0)}${AN.modo === 'anual' ? ` · ${m.meses_periodo || 0} mês(es)` : ''}`}</p>
          </div>
          <span class="text-[8px] font-bold px-2 py-1 rounded-full shrink-0" style="background:${c.bg};color:${c.txt};border:1px solid ${c.borda}">${m.perfil.toUpperCase()}</span>
        </div>`;
      }).join('') || '<p class="px-3 py-4 text-center text-[10px] opacity-60">Sem dizimistas cadastrados.</p>'}
    </div>
  </div>`;
}

function _anFiltrosHtml(){
  const anos = []; for (let a = new Date().getFullYear() - 3; a <= new Date().getFullYear() + 1; a++) anos.push([String(a), String(a)]);
  const conselhos = AN.dados ? AN.dados.conselhos : [];
  const congOpts = AN.dados ? Object.keys(AN.dados.congregacoes).filter(c => AN.conselho === 'Todos' || cf(AN.dados.congregacoes[c].conselho) === cf(AN.conselho)).sort((a, b) => a.localeCompare(b, 'pt-BR')) : [];
  return `<div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
    <div class="flex rounded-lg overflow-hidden border text-[10px] font-bold w-max" style="border-color:var(--border-color)">
      <button onclick="anModo('mensal')" class="px-3 py-1.5 cursor-pointer ${AN.modo === 'mensal' ? 'bg-amber-500 text-white' : ''}" style="${AN.modo !== 'mensal' ? 'background:var(--bg-input)' : ''}">Mensal</button>
      <button onclick="anModo('anual')" class="px-3 py-1.5 cursor-pointer ${AN.modo === 'anual' ? 'bg-amber-500 text-white' : ''}" style="${AN.modo !== 'anual' ? 'background:var(--bg-input)' : ''}">Anual</button>
    </div>
    <div class="grid grid-cols-2 gap-2">
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano</span>${selF('an-ano', anos, AN.ano, 'anMudarFiltro()')}</div>
      <div class="${AN.modo === 'anual' ? 'opacity-40 pointer-events-none' : ''}"><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Mês</span>${selF('an-mes', MESES_ORD.map(m => [m, m]), AN.mes, 'anMudarFiltro()')}</div>
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Conselho</span><select id="an-conselho" onchange="anMudarFiltro()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option>Todos</option>${conselhos.map(c => `<option ${c === AN.conselho ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Congregação</span><select id="an-congregacao" onchange="anMudarFiltro()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option>Todas</option>${congOpts.map(c => `<option ${c === AN.congregacao ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
    </div>
  </div>`;
}

window.finRenderAnalise = function(){ AN.dados = null; AN.aberta = null; anRender(); };
window.anModo = function(m){ AN.modo = m; AN.dados = null; AN.aberta = null; anRender(); };
window.anMudarFiltro = function(){
  const ano = el('an-ano')?.value || AN.ano, mes = el('an-mes')?.value || AN.mes;
  const conselho = el('an-conselho')?.value || 'Todos', congregacao = el('an-congregacao')?.value || 'Todas';
  const recarregar = ano !== AN.ano || mes !== AN.mes;
  AN.ano = ano; AN.mes = mes; AN.conselho = conselho; AN.congregacao = congregacao;
  AN.aberta = null;
  if (recarregar) AN.dados = null;
  anRender();
};
window.anToggleCong = function(cong){
  AN.aberta = AN.aberta === cong ? null : cong;
  if (AN.congregacao !== 'Todas') AN.congregacao = cong;
  anRender();
};
window.anCopiarWA = async function(){
  const congFiltro = AN.congregacao !== 'Todas' || Object.keys(_anFiltro(AN.dados).congs).length === 1;
  try { await navigator.clipboard.writeText(_anTextoWA(AN.dados, congFiltro)); toast('Análise copiada — cole no WhatsApp.'); }
  catch(e){ toast('Não consegui copiar — tente de novo.'); }
};

/* ---------- UI frequência ---------- */
const FQ_CORES = { recorrentes: '#10b981', irregulares: '#f59e0b', novos: '#d946ef', ausentes: '#ef4444' };
let _fqChart = null;

function finRenderFrequencia(){
  const fq = F.fq;
  el('fin-sub').innerHTML = `
    <div class="space-y-3">
      <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano</span>${selF('fq-ano', _fqAnos(), fq.ano)}</div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Mês de referência</span>${selF('fq-mes', MESES_ORD.map(m => [m, m]), fq.mes)}</div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Conselho</span><select id="fq-conselho" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="Todos">Todos</option></select></div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Congregação</span><select id="fq-congregacao" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="Todas">Todas</option></select></div>
        </div>
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Dizimista</span><input id="fq-busca" list="fq-nomes" value="${esc(fq.busca || '')}" oninput="fqBuscaDigitar()" placeholder="Digite ou toque p/ ver todos…" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><datalist id="fq-nomes"></datalist></div>
        <button onclick="fqCarregar()" class="w-full py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#7c3aed,#8b5cf6)"><i class="fa-solid fa-chart-line mr-1.5"></i>Analisar frequência</button>
      </div>
      <div id="fq-corpo"><div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando frequência…</div></div>
    </div>`;
  _fqPopularFiltros();
  fqCarregar();
}

function _fqAnos(){
  const anos = new Set(['2024','2025','2026','2027', String(new Date().getFullYear())]);
  return [...anos].sort().map(a => [a, a]);
}
async function _fqPopularFiltros(){
  try {
    await carregarMembros();
    const ordCons = SGEG.ordenarConselhosG || (l => [...l].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')));
    const ordCong = SGEG.ordenarCongregacoesG || (l => [...l].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')));
    const cons = ordCons([...new Set((F.membros || []).map(m => String(m.conselho || '').trim()).filter(Boolean))]);
    const congs = ordCong([...new Set((F.membros || []).map(m => _nomeCongExib(m.congregacao)).filter(Boolean))]);
    const sc = el('fq-conselho'), sg = el('fq-congregacao');
    if (sc) sc.innerHTML = '<option value="Todos">Todos</option>' + cons.map(c => `<option ${c === F.fq.conselho ? 'selected' : ''}>${esc(c)}</option>`).join('');
    if (sg) sg.innerHTML = '<option value="Todas">Todas</option>' + congs.map(c => `<option ${c === F.fq.congregacao ? 'selected' : ''}>${esc(c)}</option>`).join('');
    const dl = el('fq-nomes');
    if (dl) dl.innerHTML = [...new Set((F.membros || [])
      .filter(m => !String(m.excluido_em ?? '').trim() && !(String(m.data_inativacao ?? '').trim() && !String(m.data_reativacao ?? '').trim()))
      .map(m => String(m.nome || '').trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .map(n => `<option value="${esc(n)}"></option>`).join('');
  } catch(e){ console.error('[frequencia] falha ao popular filtros:', e); }
}

window.fqCarregar = async function(){
  const fq = F.fq;
  fq.ano = el('fq-ano')?.value || fq.ano;
  fq.mes = el('fq-mes')?.value || fq.mes;
  fq.conselho = el('fq-conselho')?.value || 'Todos';
  fq.congregacao = el('fq-congregacao')?.value || 'Todas';
  fq.faixa = null;
  const corpo = el('fq-corpo');
  corpo.innerHTML = '<div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Analisando frequência…</div>';
  try {
    fq.dados = await dadosFrequenciaBI(fq);
    _fqRenderCorpo();
  } catch(e){
    corpo.innerHTML = `<p class="text-center text-xs text-red-500 py-10">${esc(e.message || 'Falha ao carregar frequência.')}</p>`;
  }
};

function _fqRenderCorpo(){
  const d = F.fq.dados;
  if (!d || F.aba !== 'frequencia') return;
  const kpi = (rotulo, n, cor, pct, perfil) => {
    const ativo = F.fq.perfil === perfil;
    return `<button onclick="fqPerfilCard('${perfil}')" class="border rounded-xl p-3 min-w-0 text-left cursor-pointer" style="background:${ativo ? cor + '26' : 'var(--bg-card)'};border-color:${ativo ? cor : 'var(--border-color)'};${ativo ? `box-shadow:0 0 0 1px ${cor};` : ''}" title="Toque para filtrar o gráfico e a lista">
    <p class="text-[9px] font-bold uppercase opacity-60 truncate">${rotulo}${ativo ? ' • filtrado' : ''}</p>
    <p class="text-lg font-bold tabular-nums" style="color:${cor}">${n}</p>
    <p class="text-[9px] opacity-50">${pct}</p></button>`;
  };
  el('fq-corpo').innerHTML = `
    <p class="text-[10px] font-bold uppercase opacity-60 px-1 flex items-center gap-1.5">Competência ${esc(d.data_referencia)} • ${d.total_avaliados} membros ativos avaliados • Taxa geral de fidelidade: <span class="text-emerald-500">${esc(d.taxa_fidelidade)}</span> <button onclick="fqAjudaFreq()" class="w-5 h-5 rounded-full border text-[9px] font-bold cursor-pointer inline-flex items-center justify-center opacity-70 shrink-0" style="border-color:var(--border-color)" title="Como funciona a classificação"><i class="fa-solid fa-question"></i></button></p>
    <div class="grid grid-cols-2 gap-2">
      ${kpi('Recorrentes / Fiéis', d.recorrentes, FQ_CORES.recorrentes, d.percentuais.recorrentes.toFixed(1) + '%', 'Recorrente / Fiel')}
      ${kpi('Irregulares', d.irregulares, FQ_CORES.irregulares, d.percentuais.irregulares.toFixed(1) + '%', 'Irregular')}
      ${kpi('Novos Dizimistas', d.novos, FQ_CORES.novos, d.percentuais.novos.toFixed(1) + '%', 'Novo Dizimista')}
      ${kpi('Ausentes', d.ausentes, FQ_CORES.ausentes, d.percentuais.ausentes.toFixed(1) + '%', 'Ausente')}
    </div>
    <div class="border rounded-2xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <h3 class="font-bold text-xs mb-2">Faixas de ausência <span class="opacity-50 font-normal">(toque para filtrar)</span></h3>
      <div class="flex flex-wrap gap-1.5">
        ${[['1','1+ mês'],['2','2+ meses'],['3','3+ meses'],['6','6+ meses'],['nunca','Nunca contribuiu']].map(([k, t]) =>
          `<button onclick="fqFaixa('${k}')" class="px-2.5 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer ${F.fq.faixa === k ? 'text-white' : ''}" style="border-color:var(--border-color);${F.fq.faixa === k ? 'background:#ef4444;border-color:transparent;' : 'background:var(--bg-input)'}">${t}: <b>${d.faixas_ausencia[k] || 0}</b></button>`).join('')}
        ${F.fq.faixa ? `<button onclick="fqFaixa(null)" class="px-2.5 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer opacity-70" style="border-color:var(--border-color)">Limpar</button>` : ''}
      </div>
    </div>
    <div class="border rounded-2xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <h3 class="font-bold text-xs mb-2">Evolução mensal dos perfis <span class="opacity-50 font-normal">(toque num cartão acima para isolar um perfil)</span></h3>
      <div class="relative h-52"><canvas id="fq-grafico"></canvas></div>
      <div id="fq-tab-evo" class="mt-3 overflow-x-auto"></div>
    </div>
    <div class="border rounded-2xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex items-center justify-between gap-2 mb-2">
        <h3 class="font-bold text-xs">Distribuição territorial</h3>
        ${selF('fq-visao', [['conselho','Por conselho'],['congregacao','Por congregação']], 'conselho', 'fqRenderTerritorios()')}
      </div>
      <div id="fq-territorios" class="space-y-2"></div>
    </div>
    <div class="border rounded-2xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex items-center justify-between gap-2 mb-2">
        <h3 class="font-bold text-xs">Acompanhamento <span id="fq-lista-n" class="opacity-50 font-normal"></span></h3>
        ${selF('fq-perfil', [['Todos','Todos os perfis'],['Recorrente / Fiel','Recorrente / Fiel'],['Irregular','Irregular'],['Novo Dizimista','Novo Dizimista'],['Ausente','Ausente']], F.fq.perfil, 'fqSelPerfil()')}
      </div>
      <div id="fq-lista" class="space-y-2"></div>
    </div>`;
  fqRenderTerritorios();
  fqRenderLista();
  _fqGrafico();
}

window.fqFaixa = function(k){ F.fq.faixa = F.fq.faixa === k ? null : k; _fqRenderCorpo(); };

window.fqPerfilCard = function(p){ F.fq.perfil = F.fq.perfil === p ? 'Todos' : p; _fqRenderCorpo(); };
window.fqSelPerfil = function(){ F.fq.perfil = el('fq-perfil')?.value || 'Todos'; _fqRenderCorpo(); };

window.fqRenderTerritorios = function(){
  const d = F.fq.dados; if (!d) return;
  const visao = el('fq-visao')?.value === 'congregacao' ? 'congregacao' : 'conselho';
  const dados = visao === 'congregacao' ? d.por_congregacao : d.por_conselho;
  const nomes = Object.keys(dados || {});
  const ordenados = visao === 'congregacao'
    ? (SGEG.ordenarCongregacoesG ? SGEG.ordenarCongregacoesG(nomes) : nomes.sort((a, b) => a.localeCompare(b, 'pt-BR')))
    : (SGEG.ordenarConselhosG ? SGEG.ordenarConselhosG(nomes) : nomes.sort((a, b) => a.localeCompare(b, 'pt-BR')));
  el('fq-territorios').innerHTML = ordenados.map(nome => {
    const p = dados[nome];
    const total = (p.recorrentes || 0) + (p.irregulares || 0) + (p.novos || 0) + (p.ausentes || 0);
    return `<div class="border rounded-lg p-2.5" style="border-color:var(--border-color)">
      <div class="flex justify-between gap-2"><span class="font-bold text-xs truncate">${esc(nome)}</span><span class="text-[10px] opacity-60 shrink-0">${total} ativos</span></div>
      <div class="grid grid-cols-4 gap-1.5 mt-2 text-[10px]">
        <span class="text-emerald-500">Fiéis <b>${p.recorrentes || 0}</b></span>
        <span class="text-amber-500">Irreg. <b>${p.irregulares || 0}</b></span>
        <span class="text-fuchsia-400">Novos <b>${p.novos || 0}</b></span>
        <span class="text-red-400">Aus. <b>${p.ausentes || 0}</b></span>
      </div></div>`;
  }).join('') || '<p class="text-xs opacity-60 text-center py-6">Sem dados para os filtros selecionados.</p>';
};

window.fqBuscaDigitar = function(){ F.fq.busca = el('fq-busca')?.value || ''; if (el('fq-lista')) fqRenderLista(); };

window.fqRenderLista = function(){
  const d = F.fq.dados; if (!d) return;
  F.fq.perfil = el('fq-perfil')?.value || 'Todos';
  const faixa = F.fq.faixa;
  const bq = cfq(F.fq.busca || '');
  const linhas = (d.membros || []).filter(m => {
    if (bq && !cfq(m.nome).includes(bq)) return false;
    if (F.fq.perfil !== 'Todos' && m.perfil !== F.fq.perfil) return false;
    if (faixa === 'nunca') return m.meses_ausente === null;
    if (faixa) return m.meses_ausente !== null && m.meses_ausente >= Number(faixa);
    return true;
  });
  el('fq-lista-n').textContent = `• ${linhas.length} membro(s)`;
  el('fq-lista').innerHTML = linhas.map(m => {
    const aus = m.meses_ausente === null ? 'Nunca contribuiu' : m.meses_ausente === 0 ? 'Em dia' : `${m.meses_ausente} ${m.meses_ausente === 1 ? 'mês' : 'meses'} sem dizimar`;
    const corAus = m.meses_ausente === null || m.meses_ausente >= 3 ? 'text-red-500' : m.meses_ausente >= 1 ? 'text-amber-500' : 'text-emerald-500';
    const corPerfil = { 'Recorrente / Fiel': 'text-emerald-500', 'Irregular': 'text-amber-500', 'Novo Dizimista': 'text-fuchsia-400', 'Ausente': 'text-red-400' }[m.perfil] || '';
    return `<div class="border rounded-xl p-3" style="background:var(--bg-input);border-color:var(--border-color)">
      <div class="flex items-center justify-between gap-2">
        <button onclick="fqAbrirFicha('${esc(m.id)}')" class="font-bold text-xs truncate min-w-0 text-left cursor-pointer" title="Abrir ficha analítica"><i class="fa-solid fa-chart-line text-[9px] mr-1 opacity-50"></i>${esc(m.nome)}</button>
        <span class="text-[9px] font-bold ${corPerfil} shrink-0">${esc(m.perfil)}</span>
      </div>
      <p class="text-[10px] opacity-60 truncate">${esc(m.conselho)} • ${esc(m.congregacao)}</p>
      <div class="flex items-center justify-between gap-2 mt-1.5">
        <button onclick="dzHistDizimos('${esc(m.id)}')" class="text-[10px] text-sky-400 font-bold cursor-pointer text-left truncate" title="Histórico de dízimos"><i class="fa-solid fa-clock-rotate-left mr-1"></i>${esc(m.ultima_contribuicao)}</button>
        <div class="text-right shrink-0">
          <p class="text-[11px] font-bold tabular-nums">${moeda(m.ultimo_valor)}</p>
          <p class="text-[9px] opacity-50">${esc(m.ultima_forma)} • <b class="${corAus}">${aus}</b></p>
        </div>
      </div>
    </div>`;
  }).join('') || '<p class="text-xs opacity-60 text-center py-6">Nenhum membro nesta classificação.</p>';
};

function _fqGrafico(){
  const series = F.fq.dados?.evolucao_mensal || [];
  const ativo = FQ_CHAVES[F.fq.perfil];
  const canvas = el('fq-grafico');
  if (canvas && typeof Chart !== 'undefined'){
    if (_fqChart) _fqChart.destroy();
    const ds = (rotulo, chave, cor) => ({ label: rotulo, data: series.map(i => i[chave]), borderColor: cor, backgroundColor: cor, tension: .3, hidden: !!ativo && chave !== ativo });
    _fqChart = new Chart(canvas, { type: 'line',
      data: { labels: series.map(i => i.periodo), datasets: [
        ds('Fiel', 'recorrentes', FQ_CORES.recorrentes), ds('Irregular', 'irregulares', FQ_CORES.irregulares),
        ds('Novo', 'novos', FQ_CORES.novos), ds('Ausente', 'ausentes', FQ_CORES.ausentes)] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#94a3b8', boxWidth: 10 } } },
        scales: { x: { ticks: { color: '#94a3b8', maxRotation: 45 }, grid: { display: false } },
                  y: { beginAtZero: true, ticks: { color: '#94a3b8', precision: 0 }, grid: { color: 'rgba(148,163,184,.12)' } } } } });
  }
  _fqTabelaEvo(series, ativo);
}

function _fqTabelaEvo(series, ativo){
  const box = el('fq-tab-evo');
  if (!box) return;
  const cols = [['recorrentes', 'Fiel', FQ_CORES.recorrentes], ['irregulares', 'Irreg.', FQ_CORES.irregulares], ['novos', 'Novo', FQ_CORES.novos], ['ausentes', 'Aus.', FQ_CORES.ausentes]];
  const th = 'px-2 py-1.5 text-[9px] font-bold uppercase whitespace-nowrap';
  const ref = F.fq.dados?.data_referencia;
  box.innerHTML = `<table class="w-full text-left" style="min-width:360px">
    <thead><tr class="border-b" style="border-color:var(--border-color)"><th class="${th} opacity-70">Mês</th>${cols.map(([k, t, c]) => `<th class="${th} text-right" style="color:${c};${ativo && ativo !== k ? 'opacity:.45' : ''}">${t}</th>`).join('')}<th class="${th} text-right opacity-70">Total</th></tr></thead>
    <tbody>${series.map(i => {
      const total = (i.recorrentes || 0) + (i.irregulares || 0) + (i.novos || 0) + (i.ausentes || 0);
      const ehRef = i.periodo === ref;
      return `<tr class="border-b" style="border-color:var(--border-color);${ehRef ? 'background:rgba(124,58,237,.10)' : ''}">
        <td class="px-2 py-1.5 text-[10px] whitespace-nowrap ${ehRef ? 'font-bold' : ''}">${esc(i.periodo)}${ehRef ? ' <span class="text-violet-400">◂ atual</span>' : ''}</td>
        ${cols.map(([k, , c]) => `<td class="px-2 py-1.5 text-[10px] text-right tabular-nums" style="color:${c};${ativo && ativo !== k ? 'opacity:.35' : ativo === k ? ';font-weight:700' : ''}">${i[k] || 0}</td>`).join('')}
        <td class="px-2 py-1.5 text-[10px] text-right tabular-nums opacity-60">${total}</td></tr>`;
    }).join('')}</tbody></table>`;
}

/* ===================== Relatório de Caixa (Tesouraria) ===================== */
/* Porta mobile do relatório — mesma estrutura de dados do desktop:
   lancamentos: [{tipo, recibo, descricao, valor}] gravados via sge-api. */

/* Lançamento guiado: filtro principal (categoria) → forma (Pix/Espécie) → subfiltro.
   O "tipo" gravado continua "ID" (espécie) ou "ID - TB" (pix) — compatível com
   relatórios antigos e com os totais entTB/entDin. */
const RC_CATS = [
  { id: 'DIZIMOS', rotulo: 'Dízimos', titulo: 'DÍZIMOS', dizimo: true },
  { id: 'OFERTA ORDINARIA', rotulo: 'Oferta Ordinária', titulo: 'OFERTAS', subs: [
    'Oferta Extraordinária', 'Oferta Ordinária - 3ª Feira', 'Oferta Ordinária - 5ª Feira',
    'Oferta Ordinária - 6ª Feira', 'Oferta Ordinária - Sábado', 'Oferta da EBD',
    'Consagração Geral', 'Outros'],
    subsAG: [
    'Oferta Ordinária do Culto de Assembleia Geral - 2ª Feira',
    'Oferta Ordinária - Assembleia Geral - Culto de Milagres - 4ª Feira',
    'Outros cultos de Assembleia Geral'] },
  { id: 'OFERTA MISSIONARIA', rotulo: 'Oferta de Missões', titulo: 'OFERTA MISSIONÁRIA', subs: [
    'Oferta da EBD Missionária', 'Oferta do Culto de Missões', 'Mantenedor Missionário',
    'Oferta Missionária do Círculo de Oração', 'Santa Ceia Missionária'] },
  { id: 'CIRCULO DE ORACAO', rotulo: 'Oferta do Círculo de Oração', titulo: 'CÍRCULO DE ORAÇÃO', subs: [
    'Oferta do Círculo de Oração - 6ª Feira', 'Oferta do Círculo de Oração - Sábado',
    'Oferta do Culto do Círculo de Oração'] },
  { id: 'DOMINGO NOITE', rotulo: 'Oferta Ordinária de Domingo à Noite - Outros Departamentos', titulo: 'DOM. NOITE - OUTROS DEPTOS', subs: [
    'Oferta do Culto da UMAD', 'Culto do Diaconato', 'Culto do Instrumental', 'Culto da Família',
    'Culto da EBD', 'Culto dos Senhores', 'Culto do Amigo', 'Culto das Crianças', 'Culto Público', 'Outros'] },
  { id: 'SAIDAS', rotulo: 'Saídas', titulo: 'SAÍDAS', saida: true },
  { id: 'CANCELADO', rotulo: 'Cancelado', titulo: 'CANCELADO', cancelado: true },
];
/* Seletor de lançamento agrupado: Entradas (5 contas) / Saídas / Outros (Cancelado).
   O <select> real fica oculto — quem aparece é um botão que abre um picker
   centralizado com os grupos coloridos (o dropdown nativo não permite cor). */
const RC_GRUPOS = [
  { nome: 'Entradas', cor: '#34d399', f: c => !c.saida && !c.cancelado },
  { nome: 'Saídas',   cor: '#f87171', f: c => c.saida },
  { nome: 'Outros',   cor: '#f59e0b', f: c => c.cancelado },
];
function rcCatOptsHTML(val){
  const opt = c => `<option value="${esc(c.id)}" ${c.id === val ? 'selected' : ''}>${esc(c.rotulo)}</option>`;
  return RC_GRUPOS.map(g => `<optgroup label="${g.nome}">${RC_CATS.filter(g.f).map(opt).join('')}</optgroup>`).join('');
}
const selCat = (id, val) => {
  const atual = RC_CATS.find(c => c.id === val) || RC_CATS[1];
  return `<select id="${id}" class="hidden">${rcCatOptsHTML(val)}</select>
  <button type="button" onclick="rcmAbrirCatPicker('${id}')" class="w-full px-2 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-1.5 cursor-pointer" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
    <span id="${id}-lbl" class="font-semibold truncate">${esc(atual.rotulo)}</span>
    <i class="fa-solid fa-chevron-down text-[9px] opacity-50 shrink-0"></i>
  </button>`;
};
window.rcmAbrirCatPicker = function(selId){
  const sel = el(selId); if (!sel) return;
  el('rcm-catpicker')?.remove();
  const atual = sel.value;
  let h = '';
  for (const g of RC_GRUPOS){
    h += `<p class="text-[9px] font-extrabold uppercase tracking-widest mt-2.5 mb-0.5" style="color:${g.cor}">${g.nome}</p>`;
    for (const c of RC_CATS.filter(g.f)){
      const at = c.id === atual;
      h += `<button type="button" onclick="rcmEscolherCat('${selId}','${c.id}')" class="w-full text-left px-3 py-2.5 rounded-xl text-[12px] font-semibold flex items-center gap-2 cursor-pointer" style="${at ? 'background:rgba(245,158,11,.16);color:var(--color-primary)' : 'color:var(--text-main)'}">${at ? '<i class="fa-solid fa-check text-[10px] shrink-0"></i>' : '<span class="w-4 shrink-0"></span>'}<span class="truncate">${esc(c.rotulo)}</span></button>`;
    }
  }
  document.body.insertAdjacentHTML('beforeend', `
    <div id="rcm-catpicker" class="fixed inset-0 z-[99] flex items-center justify-center p-6" style="background:rgba(0,0,0,.55);backdrop-filter:blur(3px)">
      <div class="w-full max-w-sm rounded-2xl p-4" style="background:var(--bg-card);border:1px solid var(--border-color);box-shadow:0 24px 60px rgba(0,0,0,.5)">
        <div class="flex items-center gap-2 mb-1">
          <i class="fa-solid fa-layer-group" style="color:var(--color-primary)"></i>
          <p class="flex-1 text-[12px] font-extrabold">Lançamentos</p>
          <button type="button" onclick="document.getElementById('rcm-catpicker').remove()" class="w-7 h-7 rounded-lg text-[11px] cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="overflow-auto" style="max-height:55vh">${h}</div>
      </div>
    </div>`);
  el('rcm-catpicker').addEventListener('click', e => { if (e.target.id === 'rcm-catpicker') e.target.remove(); });
};
window.rcmEscolherCat = function(selId, catId){
  const sel = el(selId); if (!sel) return;
  sel.value = catId;
  const c = RC_CATS.find(x => x.id === catId);
  const lbl = el(selId + '-lbl');
  if (lbl && c) lbl.textContent = c.rotulo;
  el('rcm-catpicker')?.remove();
  rcmMudarCategoria(selId === 'rcm-ed-cat' ? 'ed-' : '');
};
const rcmSubPicker = (id, pre, pares, titulo) =>
  `<select id="${id}" onchange="rcmMudarSub('${pre}')" class="hidden">${pares.map(([v,t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>` +
  `<button type="button" onclick="rcmAbrirOpcPicker('${id}','${titulo}')" title="${titulo}" class="w-full px-2 py-2 rounded-lg border text-xs flex items-center justify-between gap-1.5 cursor-pointer" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><span id="${id}-lbl" class="font-semibold truncate">${esc(pares[0] ? pares[0][1] : '')}</span><i class="fa-solid fa-chevron-down text-[9px] opacity-50 shrink-0"></i></button>`;

window.rcmAbrirOpcPicker = function(selId, titulo){
  const sel = el(selId); if (!sel) return;
  el('rcm-catpicker')?.remove();
  let h = '';
  [...sel.options].forEach((op, i) => {
    const at = i === sel.selectedIndex;
    h += `<button type="button" onclick="rcmEscolherOpc('${selId}',${i})" class="w-full text-left px-3 py-2.5 rounded-xl text-[12px] font-semibold flex items-center gap-2 cursor-pointer" style="${at ? 'background:rgba(245,158,11,.16);color:var(--color-primary)' : 'color:var(--text-main)'}">${at ? '<i class="fa-solid fa-check text-[10px] shrink-0"></i>' : '<span class="w-4 shrink-0"></span>'}<span class="truncate">${esc(op.text)}</span></button>`;
  });
  document.body.insertAdjacentHTML('beforeend', `
    <div id="rcm-catpicker" class="fixed inset-0 z-[99] flex items-center justify-center p-6" style="background:rgba(0,0,0,.55);backdrop-filter:blur(3px)">
      <div class="w-full max-w-sm rounded-2xl p-4" style="background:var(--bg-card);border:1px solid var(--border-color);box-shadow:0 24px 60px rgba(0,0,0,.5)">
        <div class="flex items-center gap-2 mb-1">
          <i class="fa-solid fa-list" style="color:var(--color-primary)"></i>
          <p class="flex-1 text-[12px] font-extrabold">${titulo}</p>
          <button type="button" onclick="document.getElementById('rcm-catpicker').remove()" class="w-7 h-7 rounded-lg text-[11px] cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="overflow-auto" style="max-height:55vh">${h}</div>
      </div>
    </div>`);
  el('rcm-catpicker').addEventListener('click', e => { if (e.target.id === 'rcm-catpicker') e.target.remove(); });
};
window.rcmEscolherOpc = function(selId, idx){
  const sel = el(selId); if (!sel) return;
  sel.selectedIndex = idx;
  const lbl = el(selId + '-lbl'); if (lbl) lbl.textContent = sel.options[idx]?.text || sel.value;
  el('rcm-catpicker')?.remove();
  sel.dispatchEvent(new Event('change'));
};

/* Tipos de saída padronizados — 'Outros' fixo no topo habilita descrição livre;
   o restante sai em ordem alfabética. */
const RC_SAIDAS_SUBS = ['Outros', ...[
  'Telefone e Internet', 'Material de Expediente', 'Material de Limpeza',
  'Energia', 'Água e Esgoto', 'Alimentação para Eventos', 'Lanche EBD ou Santa Ceia',
  'Material de Som', 'Vestuário ou Ornamentação', 'Medicação', 'Presentes',
  'Construção, Reforma ou Ampliação', 'Aquisição de Imóveis',
  'Materiais de Bens Duráveis ou Utensílios'
].sort((a, b) => a.localeCompare(b, 'pt-BR'))];
const RC_OUTROS = ['Outros', 'Outros cultos de Assembleia Geral'];
// Sub que exige o nome do ofertante na descrição (mantenedor missionário).
const RC_SUB_MANTENEDOR = 'Mantenedor Missionário';
const RC_TIPOS = RC_CATS.flatMap(c => [c.id, c.id + ' - TB']);
const RC_TITULOS = {};
RC_CATS.forEach(c => { RC_TITULOS[c.id] = c.titulo; RC_TITULOS[c.id + ' - TB'] = c.titulo + ' PIX'; });
const RC_SECOES = RC_TIPOS.map(t => ({ tipo: t, titulo: RC_TITULOS[t] }));

const rcCat = id => RC_CATS.find(c => c.id === id) || RC_CATS[0];
const rcCatDeTipo = t => RC_CATS.find(c => t === c.id || t === c.id + ' - TB') || null;

/* Descrição da linha no documento: a seção já identifica o tipo, então o
   prefixo redundante sai — "Dízimo — João" vira "João" em DÍZIMOS, e
   "Oferta Missionária — Maria" vira "Maria" em OFERTA MISSIONÁRIA.
   O texto gravado no banco permanece completo. */
function rcDescricaoDoc(it, titulo){
  let d = String(it.descricao || '');
  const tit = String(titulo || '').toUpperCase();
  const re = tit.startsWith('DÍZIMO') ? /^d[íi]zimo\s*[—–-]\s*/i
           : tit.startsWith('OFERTA MISSIONÁRIA') ? /^oferta\s+mission[áa]ria\s*[—–-]\s*/i : null;
  if (re){ const c = d.replace(re, '').trim(); if (c) d = c; }
  return d;
}
function rcmEhAG(){
  const nome = el('rcm-congregacao')?.value || RC.meta?.congregacao || '';
  return /assembleia\s*geral/i.test(nome);
}
function rcSubsDaCat(cat){
  if (!cat?.subs) return [];
  return (cat.subsAG && rcmEhAG()) ? cat.subs.concat(cat.subsAG) : [...cat.subs];
}
const RC_VERIFICA_URL = 'https://adbrasil-rorainopolis.github.io/sge/verificar.html';
const RCM_CSS = `<style>
.rcm-doc{font-family:Arial,Helvetica,sans-serif;font-size:9px;color:#000;background:#fff;border:1px solid #000;min-width:540px;margin:0 auto;box-shadow:0 10px 30px rgba(0,0,0,.35);border-radius:8px;overflow:hidden;position:relative}
.rcm-doc table{border-collapse:collapse;width:100%}
.rcm-doc th,.rcm-doc td{border:1px solid #000;padding:2px 4px}
.rcm-doc .rcm-head{border:1px solid #000;padding:0;background:#fff}
.rcm-doc .rcm-head-top{display:flex;align-items:stretch}
.rcm-doc .rcm-timbrado-wrap{flex:1;min-width:0;display:flex;align-items:center;padding:4px 4px 3px 8px}
.rcm-doc .rcm-timbrado{display:block;width:100%;max-width:440px;max-height:64px;object-fit:contain;object-position:left center}
.rcm-doc .rcm-qr-box{display:flex;align-items:center;gap:4px;padding:4px 6px 3px 4px;border-left:1px solid #000;background:#fff}
.rcm-doc .rcm-qr-box canvas,.rcm-doc .rcm-qr-box img{width:52px!important;height:52px!important;image-rendering:pixelated}
.rcm-doc .rcm-qr-box #rcm-qr{background:#fff;padding:3px}
.rcm-doc .rcm-qr-key{writing-mode:vertical-rl;transform:rotate(180deg);font-size:5.5px;letter-spacing:.8px;color:#777;font-family:'Courier New',monospace;white-space:nowrap}
.rcm-doc .rcm-head-flex{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:3px 6px;border-top:1px solid #000;border-bottom:1px solid #000}
.rcm-doc .rcm-title{font-size:15px;font-weight:bold;letter-spacing:1.2px;border:1px solid #000;padding:3px 10px;background:#e6e6e6;color:#000;white-space:nowrap}
.rcm-doc .rcm-meta-box{display:flex;border:1px solid #000}
.rcm-doc .rcm-meta-item{padding:3px 8px;text-align:center;border-right:1px solid #000;background:#fff;display:flex;flex-direction:column;justify-content:center}
.rcm-doc .rcm-meta-item:last-child{border-right:none}
.rcm-doc .rcm-meta-label{font-size:6.5px;font-weight:bold;letter-spacing:.5px;color:#333}
.rcm-doc .rcm-meta-val{font-size:9.5px;font-weight:bold;text-align:center;white-space:nowrap}
.rcm-doc .rcm-cong{text-align:center;padding:3px;background:#e6e6e6;font-weight:bold;font-size:14px;letter-spacing:1px;color:#000}
.rcm-doc .rcm-cols th{background:#e6e6e6;color:#000;font-size:8px;letter-spacing:.5px;padding:3px}
.rcm-doc td{height:14px;font-size:9px}
.rcm-doc .rcm-sec{background:#d9dfe7;color:#1f2937;font-weight:bold;text-align:center;letter-spacing:1.2px;font-size:8px;padding:4px 3px}
.rcm-doc .rcm-sub{background:#f7f7f7;font-weight:bold;text-align:right;font-size:7.5px;letter-spacing:1px;color:#555}
.rcm-doc .rcm-subv{background:#ffe08a;font-weight:800;text-align:right;font-size:9px;color:#713f12;white-space:nowrap}
.rcm-doc .rcm-subv.rcm-subv-sai{background:#fecaca;color:#7f1d1d}
.rcm-doc tr.rcm-sep>td{border:none;padding:0;height:0}
.rcm-doc tr.rcm-sep>td>i{display:flex;align-items:center;gap:5px;color:#8a8a8a;font-style:normal}
.rcm-doc tr.rcm-sep>td>i::before,.rcm-doc tr.rcm-sep>td>i::after{content:'';flex:1;border-top:1.4px solid #9e9e9e}
.rcm-doc tr.rcm-sep>td>i>u{text-decoration:none;font-size:7px;line-height:1}
.rcm-doc .rcm-subt th{background:#e6e6e6;color:#000;font-size:8px;letter-spacing:.5px;padding:3px 4px}
.rcm-doc .rcm-subt td{font-size:8px}
.rcm-doc .rcm-totais{display:flex;justify-content:space-between;gap:4%;padding:7px;border:1px solid #000;border-top:none}
.rcm-doc .rcm-saldo{background:#e6e6e6!important;color:#000!important;font-weight:bold}
.rcm-doc .rcm-visto{display:flex;flex-direction:column;height:64px;border:1px solid #000;margin-top:7px}
.rcm-doc .rcm-visto>div{padding:3px 5px;font-weight:bold;font-size:7px;letter-spacing:.5px;position:relative;flex:1}
.rcm-doc .rcm-visto-caixa{border-bottom:1px solid #000}
.rcm-doc .rcm-visto>div::after{content:'';position:absolute;left:6px;right:6px;bottom:5px;border-bottom:1px solid #000}

.rcm-doc .rcm-rodape{padding:4px 8px;border:1px solid #000;border-top:none;text-align:center;font-size:6.5px;letter-spacing:1px;color:#555;background:#f7f7f7}
.rcm-doc .rcm-marca{position:absolute;inset:0;display:none;align-items:center;justify-content:center;pointer-events:none;z-index:5;overflow:hidden}
.rcm-doc .rcm-marca span{font-size:44px;font-weight:bold;letter-spacing:6px;transform:rotate(-28deg);white-space:nowrap}
.rcm-doc .rcm-marca.rcm-m-rascunho{display:flex}
.rcm-doc .rcm-marca.rcm-m-rascunho span{color:rgba(120,120,120,.10)}
.rcm-doc .rcm-marca.rcm-m-enviado{display:flex}
.rcm-doc .rcm-marca.rcm-m-enviado span{color:rgba(16,110,60,.12)}
</style>`;

const RC = { lancamentos: [], id: null, status: 'rascunho', congs: null, bloqueios: [], somenteLeitura: false, podeEditar: true, modo: 'editar', formaSel: 'ESPECIE', edForma: 'ESPECIE', autor: '', gravadoEm: '', sujo: false, tela: 'central', centralMes: 0, centralAno: 0, periodoGrid: null, meta: { congregacao: '', conselho: '', data: '', semana: '2ª Semana' } };

/* "Sujo" = edições feitas após a última gravação (ou sem nunca gravar).
   O index.html consulta window.sgeTemEdicaoPendente() antes de recarregar a
   página (pull-to-refresh, atualização do SW, fechamento) e pede confirmação. */
function rcmMarcarSujo(){ RC.sujo = true; }
window.sgeTemEdicaoPendente = () => !!RC.sujo;

function rcDadosUsuario(){
  const u = sessao()?.usuario || {};
  const ac = u.acessos || {};
  return {
    admin: (typeof sgeEhAdmin === 'function' && sgeEhAdmin())
        || String(u.perfil || '').trim().toLowerCase() === 'administrador',
    tesoureiro: !!(u.tesoureiro ?? ac.tesoureiro),
    congFixa: String(u.congregacao_tesoureiro ?? ac.congregacao_tesoureiro ?? '').trim(),
  };
}
function rcPodeVer(){ return sgeAbaPermitida('financeiro','relatorio'); }
function rcEhAdmin(){ return rcDadosUsuario().admin; }
function rcCongFixa(){ const d = rcDadosUsuario(); return (d.tesoureiro && !d.admin) ? d.congFixa : ''; }
function rcEhDaMinhaCong(r){ const cf = rcCongFixa(); return !!cf && String(r?.congregacao || '').trim().toLowerCase() === cf.toLowerCase(); }
const rcMoeda = v => moeda(v);
const rcEsc = esc;

/* djb2 — mesmo fallback do verificador (verificar.html) */
function rcmHashSync(texto){
  let h = 5381;
  for (let i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) >>> 0;
  return h.toString(16).toUpperCase().padStart(8, '0');
}
async function rcmHashVerificacao(texto){
  try {
    if (crypto?.subtle){
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').substring(0, 16).toUpperCase();
    }
  } catch(e){}
  return rcmHashSync(texto);
}

function rcmTotais(){
  const t = { ent: 0, sai: 0, entDin: 0, entTB: 0, saiDin: 0, saiTB: 0, saldo: 0 };
  RC.lancamentos.forEach(l => {
    const sai = l.tipo.includes('SAIDAS'), tb = l.tipo.includes('TB');
    if (sai){ t.sai += l.valor; tb ? t.saiTB += l.valor : t.saiDin += l.valor; }
    else { t.ent += l.valor; tb ? t.entTB += l.valor : t.entDin += l.valor; }
  });
  t.saldo = t.ent - t.sai;
  return t;
}

async function rcCarregarCongregacoes(){
  if (RC.congs) return RC.congs;
  try {
    const res = await api('listar_congregacoes', null, sessao()?.token);
    RC.congs = (res?.dados || []).filter(c => c.ativo !== 0 && c.ativo !== false);
  } catch(e){ RC.congs = []; }
  return RC.congs;
}

function rcRenderTela(){
  const congFixa = rcCongFixa();
  const hoje = new Date();
  const dataPadrao = String(hoje.getDate()).padStart(2,'0') + '/' + String(hoje.getMonth()+1).padStart(2,'0') + '/' + hoje.getFullYear();
  const badge = RC.status === 'enviado'
    ? '<span class="text-[8px] font-extrabold uppercase px-2 py-1 rounded-full shrink-0" style="background:rgba(16,185,129,.15);color:#10b981;border:1px solid rgba(16,185,129,.35)"><i class="fa-solid fa-circle-check mr-0.5"></i>Enviado</span>'
    : '<span class="text-[8px] font-extrabold uppercase px-2 py-1 rounded-full shrink-0" style="background:rgba(245,158,11,.15);color:#f59e0b;border:1px solid rgba(245,158,11,.35)"><i class="fa-solid fa-circle-exclamation mr-0.5"></i>Rascunho</span>';
  const hoje0 = new Date();
  if (!RC.centralMes){ RC.centralMes = hoje0.getMonth() + 1; RC.centralAno = hoje0.getFullYear(); }
  const mesNavTxt = `${MESES_ORD[RC.centralMes - 1]}/${RC.centralAno}`;
  const escopoTes = rcCongFixa();
  el('fin-sub').innerHTML = `
    <div class="space-y-3">
      <!-- ===== TELA 1: CENTRAL DE RELATÓRIOS ===== -->
      <div id="rcm-view-central" class="space-y-3">
        ${escopoTes ? `<div class="rounded-xl px-3 py-2 text-[10px] font-bold flex items-center gap-2" style="background:rgba(16,185,129,.10);color:#047857;border:1px solid rgba(16,185,129,.25)"><i class="fa-solid fa-lock text-[9px]"></i>Escopo: ${esc(escopoTes)} (sua congregação)</div>` : ''}
        <div class="border rounded-2xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">
          <div class="flex items-center justify-between mb-2">
            <p class="text-[10px] font-bold uppercase opacity-60"><i class="fa-solid fa-inbox mr-1"></i>Central de relatórios</p>
            <div class="flex items-center gap-1.5">
              <button onclick="rcmMesNav(-1)" class="w-6 h-6 rounded-lg text-[9px] cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-chevron-left"></i></button>
              <span id="rcm-mes-central" class="text-[10px] font-extrabold min-w-[86px] text-center" style="color:var(--color-primary)">${mesNavTxt}</span>
              <button onclick="rcmMesNav(1)" class="w-6 h-6 rounded-lg text-[9px] cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-chevron-right"></i></button>
              <button onclick="rcmMenuToggle()" title="Mais ações" class="w-6 h-6 rounded-lg text-[10px] cursor-pointer" style="background:var(--color-primary-light);color:var(--color-primary)"><i class="fa-solid fa-ellipsis"></i></button>
            </div>
          </div>
          <div id="rcm-menu" class="hidden mb-2 rounded-xl border p-1.5" style="background:var(--bg-input);border-color:var(--border-color)">
            <button onclick="rcmMenuToggle();rcmCentral()" class="w-full text-left px-2.5 py-2 rounded-lg text-[11px] font-bold cursor-pointer" style="color:var(--text-muted)"><i class="fa-solid fa-rotate mr-2" style="color:#0284c7"></i>Atualizar</button>
            ${(typeof SGEG !== 'undefined' && SGEG.cicloPodeGravar && SGEG.cicloPodeGravar()) ? `<button onclick="rcmMenuToggle();rcmConfigCiclo()" class="w-full text-left px-2.5 py-2 rounded-lg text-[11px] font-bold cursor-pointer" style="color:var(--text-muted)"><i class="fa-solid fa-calendar-week mr-2" style="color:#d97706"></i>Configurar ciclo do mês</button>` : ''}
            <button onclick="rcmMenuToggle();rcmAjuda()" class="w-full text-left px-2.5 py-2 rounded-lg text-[11px] font-bold cursor-pointer" style="color:var(--text-muted)"><i class="fa-solid fa-circle-question mr-2" style="color:#d97706"></i>Ajuda</button>
          </div>
          <div class="flex gap-1.5 mb-2 flex-wrap" id="rcm-central-chips"></div>
          <input id="rcm-central-busca" placeholder="Buscar congregação..." value="${esc(RC.centralBusca || '')}" oninput="RC.centralBusca=this.value;rcmCentralRender()" class="w-full px-2 py-1.5 mb-1 rounded-lg border text-[11px]" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          <div id="rcm-central" style="max-height:56vh;overflow-y:auto"><p class="text-[11px] opacity-50 py-3 text-center">Carregando…</p></div>
        </div>
      </div>
      <!-- ===== TELA 2: RELATÓRIO (identificação + lançamentos) ===== -->
      <div id="rcm-view-editar" class="hidden space-y-3">
      ${RC.somenteLeitura ? `<div class="rounded-xl px-3 py-2 text-[11px] font-bold flex items-center gap-2" style="background:rgba(56,189,248,.12);color:#38bdf8;border:1px solid rgba(56,189,248,.3)"><i class="fa-solid fa-eye"></i>Visualizando relatório ${RC.status === 'enviado' ? 'enviado' : 'recebido'} — somente leitura${RC.podeEditar ? ' • toque em CORRIGIR para retificar' : ''}</div>` : ''}
      ${!RC.somenteLeitura && RC.status === 'enviado' && RC.id ? `<div class="rounded-xl px-3 py-2 text-[11px] font-bold flex items-center gap-2" style="background:rgba(234,88,12,.12);color:#fb923c;border:1px solid rgba(234,88,12,.3)"><i class="fa-solid fa-screwdriver-wrench"></i>Retificação — o relatório segue enviado; GRAVAR salva a nova versão</div>` : ''}
      <div class="flex items-center gap-2">
        <button onclick="rcmVoltar()" title="Voltar à central" class="w-9 h-9 rounded-xl text-[12px] cursor-pointer shrink-0" style="background:var(--bg-input);border:1px solid var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-arrow-left"></i></button>
        <div class="flex-1 grid grid-cols-${RC.somenteLeitura ? 3 : 2} gap-1.5">${rcmAcoesHtml()}</div>
        ${badge}
      </div>
      <div id="rcm-orientacao" class="hidden rounded-xl px-3 py-2 text-[10px] font-bold flex items-center gap-2" style="background:rgba(56,189,248,.10);color:#38bdf8;border:1px solid rgba(56,189,248,.25)"></div>
      ${!RC.somenteLeitura && RC.id && RC.status === 'rascunho' ? `<div class="rounded-xl px-3 py-2 text-[10px] font-bold flex items-center gap-2" style="background:rgba(245,158,11,.10);color:#f59e0b;border:1px solid rgba(245,158,11,.25)"><i class="fa-solid fa-circle-exclamation"></i>Gravado como rascunho — resta ENVIAR para a central receber</div>` : ''}
        <div id="rcm-card-ident" class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
          <div class="grid grid-cols-2 gap-2">
            <div class="col-span-2"><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Congregação</span>
              <select id="rcm-congregacao" ${congFixa ? 'disabled' : ''} onchange="rcmMarcarSujo();rcmRenderDoc();rcmAvisoSemana();rcmMudarCategoria();rcmSugerirSemana()" class="w-full px-2 py-2 rounded-lg border text-xs font-semibold" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></select>
              ${congFixa ? '<p class="text-[9px] opacity-50 mt-1"><i class="fa-solid fa-lock mr-1"></i>Congregação fixa do tesoureiro</p>' : ''}
            </div>
            <div id="rcm-aviso-semana" class="col-span-2 space-y-1.5"></div>
            <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Data da Prestação de Contas</span>
              <div class="relative">
                <input id="rcm-data" value="${esc(F.rcData || dataPadrao)}" placeholder="DD/MM/AAAA" maxlength="10" inputmode="numeric" readonly onclick="rcmAbrirCalendario()" oninput="rcmMascaraData(this)" class="w-full px-2 py-2 pr-8 rounded-lg border text-xs cursor-pointer" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
                <i class="fa-solid fa-calendar-days absolute right-2.5 top-1/2 text-xs opacity-50" style="transform:translateY(-50%);pointer-events:none"></i>
              </div></div>
            <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Fechamento</span>
              ${selF('rcm-semana', [['1ª Semana','1ª Semana'],['2ª Semana','2ª Semana'],['3ª Semana','3ª Semana'],['4ª Semana','4ª Semana'],['5ª Semana','5ª Semana']], F.rcSemana || '2ª Semana', "rcmMudarSemana()")}</div>
            <div class="col-span-2">
              <div class="flex items-center justify-between mb-1">
                <span class="text-[10px] font-bold uppercase opacity-60">Semana Financeira do RC</span>
                <div class="flex items-center gap-1.5">
                  <button onclick="rcmMesGrid(-1)" title="Mês anterior" class="w-6 h-6 rounded-lg text-[9px] cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-chevron-left"></i></button>
                  <span id="rcm-grid-periodo" class="text-[10px] font-extrabold min-w-[86px] text-center" style="color:var(--color-primary)"></span>
                  <button onclick="rcmMesGrid(1)" title="Próximo mês" class="w-6 h-6 rounded-lg text-[9px] cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-chevron-right"></i></button>
                </div>
              </div>
              <div id="rcm-grid-semanas" class="grid grid-cols-5 gap-1.5"></div></div>
          </div>
        </div>
        <div id="rcm-baixa-outer" class="relative">
        <div id="rcm-baixa" class="space-y-3 transition-all duration-300">
        <div class="border rounded-2xl p-3 space-y-2" style="background:var(--bg-card);border-color:var(--border-color)">
          <p class="text-[10px] font-bold uppercase opacity-60">Novo lançamento</p>
          <div class="grid grid-cols-2 gap-2">
            <div class="col-span-2"><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Lançamentos</span>
              ${selCat('rcm-cat', F.rcCat || 'OFERTA ORDINARIA')}</div>
            <div class="col-span-2" id="rcm-sub-slot"></div>
            <div class="col-span-2"><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Forma de pagamento</span>
              <div class="grid grid-cols-2 gap-1 p-1 rounded-xl border" style="background:var(--bg-input);border-color:var(--border-color)">
                <button type="button" id="rcm-f-esp" onclick="rcmForma('ESPECIE')" class="py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer" style="color:var(--text-muted)"><i class="fa-solid fa-money-bill mr-1"></i>Espécie</button>
                <button type="button" id="rcm-f-pix" onclick="rcmForma('PIX')" class="py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer" style="color:var(--text-muted)"><i class="fa-solid fa-qrcode mr-1"></i>Pix</button>
              </div></div>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <input id="rcm-recibo" placeholder="Nº Recibo" inputmode="numeric" class="px-2 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            <input id="rcm-valor" type="text" inputmode="decimal" placeholder="R$ 0,00" oninput="rcmMascaraValor(this)" class="px-2 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          </div>
          <div class="flex gap-2">
            <button onclick="rcmAdicionar()" class="flex-1 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#059669,#10b981)"><i class="fa-solid fa-plus mr-1.5"></i>Adicionar lançamento</button>
            ${!RC.somenteLeitura ? `<button onclick="rcmModo('previa')" class="px-4 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer shrink-0" style="background:linear-gradient(135deg,#b45309,#f59e0b)"><i class="fa-solid fa-eye mr-1"></i>Prévia</button>` : ''}
          </div>
        </div>
        <div class="border rounded-2xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">
          <div class="flex items-center justify-between mb-2">
            <p class="text-[10px] font-bold uppercase opacity-60">Movimento do caixa</p>
            ${RC.somenteLeitura ? '' : '<p class="text-[9px] opacity-45"><i class="fa-solid fa-pen mr-0.5"></i>Toque num lançamento para editar</p>'}
          </div>
          <div id="rcm-lista"></div>
          <div id="rcm-totais" class="mt-2 pt-2 border-t text-xs space-y-1" style="border-color:var(--border-color)"></div>
        </div>
        </div>
        <div id="rcm-baixa-bloq" class="absolute inset-0 z-20 flex items-start justify-center pt-14" style="pointer-events:none;margin-top:0;opacity:0;transition:opacity .35s ease">
          <div class="rounded-2xl px-5 pt-5 pb-4 flex flex-col items-center text-center" style="pointer-events:auto;background:var(--bg-card);border:1px solid var(--border-color);box-shadow:0 16px 34px rgba(0,0,0,.30);max-width:230px">
            <span id="rcm-bloq-carimbo" style="display:inline-block;transform:rotate(-9deg);color:#dc2626;opacity:.9;font-family:'Courier New',monospace;font-weight:900;letter-spacing:4px;font-size:19px;padding:6px 16px 6px 20px;border-radius:6px;border:3px double #dc2626;text-shadow:0 0 1px rgba(220,38,38,.4);position:relative">FECHADA<span id="rcm-bloq-sem" style="position:absolute;top:-7px;left:50%;transform:translateX(-50%);background:var(--bg-card);padding:0 6px;font-size:7px;letter-spacing:2px;font-weight:800;white-space:nowrap">—</span></span>
            <p style="font-size:12.5px;font-weight:800;color:var(--text-main);margin-top:12px">Lançamentos encerrados.</p>
            <p id="rcm-bloq-msg" style="font-size:10px;color:var(--text-muted);line-height:1.35;margin-top:3px"></p>
            <button id="rcm-bloq-go" class="w-full py-2 rounded-xl text-white cursor-pointer" style="margin-top:10px;font-size:10.5px;font-weight:800;background:linear-gradient(135deg,#059669,#10b981);border:none"></button>
            <p id="rcm-bloq-adm" class="cursor-pointer" style="margin-top:8px;font-size:8.5px;font-weight:700;color:var(--text-muted);text-decoration:underline;display:none">Reabrir (admin)</p>
          </div>
        </div>
        </div>
      </div>
      <div id="rcm-view-previa" class="hidden space-y-2">
        <div class="flex items-center gap-2">
          ${!RC.somenteLeitura
            ? `<button onclick="rcmModo('editar')" class="px-3 py-2 rounded-xl text-[10px] font-bold cursor-pointer border" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-arrow-left mr-1"></i>Voltar à edição</button>`
            : `<button onclick="rcmVoltar()" class="px-3 py-2 rounded-xl text-[10px] font-bold cursor-pointer border" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-arrow-left mr-1"></i>Voltar</button>`}
          <span class="text-[9px] opacity-50 flex-1 text-center">Espelho oficial — não precisa gravar antes</span>
          <button onclick="rcmPdf()" class="px-3 py-2 rounded-xl text-[10px] font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#0369a1,#38bdf8)"><i class="fa-solid fa-file-pdf mr-1"></i>Salvar PDF</button>
        </div>
        <div class="border rounded-2xl p-2" style="background:var(--bg-card);border-color:var(--border-color);overflow-x:auto;-webkit-overflow-scrolling:touch">
          <div id="rcm-doc"></div>
        </div>
        <p class="text-[9px] opacity-40 text-center">Documento em tamanho de papel — deslize para o lado para conferir tudo</p>
      </div>
      <div id="rcm-ajuda" class="hidden fixed inset-0 z-[80] items-center justify-center p-5" style="background:rgba(0,0,0,.78);display:none">
        <div class="rounded-2xl w-full max-w-[430px] max-h-[85vh] flex flex-col" style="background:var(--bg-card);border:1px solid var(--border-color)">
          <div class="flex items-center gap-2 px-4 py-3 border-b shrink-0" style="border-color:var(--border-color)">
            <i class="fa-solid fa-circle-question" style="color:var(--color-primary)"></i>
            <span class="text-xs font-bold flex-1">Ajuda — Central de Relatórios e Caixa</span>
            <button onclick="rcmFecharAjuda()" class="w-7 h-7 rounded-lg cursor-pointer text-xs" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div class="p-4 space-y-4 text-[11px] leading-relaxed overflow-y-auto" style="color:var(--text-main)">
            <div>
              <p class="font-bold text-[11px] mb-1" style="color:var(--color-primary)"><i class="fa-solid fa-inbox mr-1.5"></i>O que é a Central de Relatórios?</p>
              <p class="opacity-80">É a primeira tela do Envio de Caixa — a caixa de entrada. Mostra todos os relatórios do seu alcance em ordem canônica — <b>mês e a semana mais recente no topo</b>: <b style="color:#10b981">enviados</b> (verde) e <b style="color:#f59e0b">rascunhos</b> (âmbar). As setas <b>◀ ▶</b> no título trocam o mês, os chips filtram <b>Todos / Enviados / Rascunhos / Lixeira</b> e a busca localiza a congregação.</p>
            </div>
            <div>
              <p class="font-bold text-[11px] mb-1.5" style="color:var(--color-primary)"><i class="fa-solid fa-grip mr-1.5"></i>Guia da Central</p>
              <div class="space-y-1.5 opacity-80">
                <p><i class="fa-solid fa-ellipsis mr-1.5" style="color:var(--color-primary)"></i><b>Menu ⋯</b> — Atualizar a lista, <b>Configurar ciclo</b> (4/5 semanas do mês — só administrador) e esta Ajuda.</p>
                <p><i class="fa-solid fa-paper-plane mr-1.5" style="color:#8b5cf6"></i>No <b>rascunho</b>, o avião envia direto da lista — sem precisar abrir.</p>
                <p><i class="fa-solid fa-pen-to-square mr-1.5" style="color:var(--color-primary)"></i><b>Toque no item</b> — rascunho continua a edição; enviado abre em leitura.</p>
                <p><i class="fa-solid fa-screwdriver-wrench mr-1.5" style="color:#ea580c"></i><b>Retificar</b> — no item <b>enviado</b>, o ícone de ferramenta reabre o relatório para correção (o relatório segue enviado; GRAVAR salva a nova versão). Se a semana estiver fechada pelo cadeado do administrador, a retificação fica bloqueada.</p>
                <p><i class="fa-solid fa-trash mr-1.5" style="color:#f87171"></i><b>Excluir</b> — pede a sua <b>senha</b> e move para a Lixeira. Só aparece para autor, administrador ou o tesoureiro daquela congregação.</p>
              </div>
            </div>
            <div>
              <p class="font-bold text-[11px] mb-1" style="color:var(--color-primary)"><i class="fa-solid fa-trash-can mr-1.5"></i>Excluiu sem querer? Use a Lixeira</p>
              <p class="opacity-80">Relatório excluído <b>não é apagado</b> — vai para a <b>Lixeira</b> (último filtro, também separada por mês). Lá ele aparece com o selo <b style="color:#f87171">EXCLUÍDO</b> e a data. Toque em <i class="fa-solid fa-rotate-left" style="color:#34d399"></i> para <b>restaurar</b> — volta no mesmo status.</p>
            </div>
            <div>
              <p class="font-bold text-[11px] mb-1" style="color:var(--color-primary)"><i class="fa-solid fa-plus mr-1.5"></i>Como iniciar um novo relatório?</p>
              <p class="opacity-80">Toque no botão <b>+</b> dourado flutuante. Abre a tela do relatório e o sistema já sugere a <b>próxima semana sem prestação de contas</b> — se a 2ª Semana já foi enviada, ele posiciona na 3ª. O tesoureiro entra com a congregação dele travada.</p>
            </div>
            <div>
              <p class="font-bold text-[11px] mb-1.5" style="color:var(--color-primary)"><i class="fa-solid fa-grip mr-1.5"></i>Guia dos botões do relatório</p>
              <div class="space-y-1.5 opacity-80">
                <p><span class="inline-block w-24 font-bold" style="color:#94a3b8">←</span> volta para a Central.</p>
                <p><span class="inline-block w-24 font-bold" style="color:#10b981">GRAVAR RASC.</span> salva o rascunho na nuvem sem enviar — dá pra continuar depois.</p>
                <p><span class="inline-block w-24 font-bold" style="color:#f59e0b">PRÉVIA</span> fica ao lado de <b>+ Adicionar lançamento</b> e abre o espelho oficial do documento — sem precisar gravar antes — com o botão <b>Salvar PDF</b> lá dentro.</p>
                <p><span class="inline-block w-24 font-bold" style="color:#8b5cf6">ENVIAR</span> transmite o relatório finalizado para a administração e volta para a Central.</p>
                <p><span class="inline-block w-24 font-bold" style="color:#ea580c">CORRIGIR</span> (só em enviado, para autor/admin) libera a edição — GRAVAR salva a retificação mantendo o histórico.</p>
                <p><span class="inline-block w-24 font-bold" style="color:#10b981">+ ADICIONAR</span> joga o lançamento preenchido (dízimo/oferta em espécie ou Pix) para a tabela do movimento.</p>
              </div>
            </div>
            <div>
              <p class="font-bold text-[11px] mb-1.5" style="color:var(--color-primary)"><i class="fa-solid fa-list-ol mr-1.5"></i>Passo a passo dos campos</p>
              <div class="space-y-1.5 opacity-80">
                <p><b>1.</b> <b>Congregação</b> — de quem é a prestação (o tesoureiro já vem com a dele travada).</p>
                <p><b>2.</b> <b>Data da Prestação</b> — toque para abrir o calendário. <b>Fechamento</b> — a semana prestada (o + da Central já sugere a próxima livre).</p>
                <p><b>3.</b> <b>Lançamentos</b> — agrupados em Entradas (dízimo, oferta ordinária, missionária, círculo de oração, domingo à noite), Saídas ou Cancelado (registra recibo anulado com valor zero).</p>
                <p><b>4.</b> <b>Detalhe</b> — a oferta específica ou o nome do dizimista (com sugestão dos membros).</p>
                <p><b>5.</b> <b>Forma de pagamento</b> — Espécie ou Pix.</p>
                <p><b>6.</b> <b>Recibo e Valor</b> — número do recibo e valor com máscara de moeda. Depois toque em <b>+ Adicionar lançamento</b>.</p>
              </div>
            </div>
            <div class="rounded-xl px-3 py-2.5" style="background:var(--color-primary-light);border:1px solid var(--border-color)">
              <p class="opacity-90"><i class="fa-solid fa-lightbulb mr-1.5" style="color:var(--color-primary)"></i><b>Dica:</b> errou um lançamento? Toque nele na lista "Movimento do caixa" para editar só aquele item — valor, recibo ou nome — sem excluir a linha.</p>
            </div>
          </div>
        </div>
      </div>
    </div>${RCM_CSS}
    <button id="rcm-fab" onclick="rcmNovo()" title="Novo relatório" class="fixed z-[70] flex items-center justify-center" style="right:16px;bottom:96px;width:56px;height:56px;border-radius:18px;background:linear-gradient(135deg,var(--color-primary-hover),var(--color-primary));color:#fff;font-size:22px;box-shadow:0 10px 24px rgba(217,119,6,.45)"><i class="fa-solid fa-file-invoice"></i><span style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;border-radius:50%;background:#fff;color:var(--color-primary);font-size:11px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.3)"><i class="fa-solid fa-plus"></i></span></button>`;
  rcPopularCongregacoes();
  rcmRenderLista();
  rcmAplicarModo();
  rcmCentral();
  rcmAvisoSemana();
  rcmMudarCategoria();
  rcmForma(RC.formaSel || 'ESPECIE');
}

function rcmAcoesHtml(){
  const B = (fn, icone, rotulo, cor) =>
    `<button onclick="${fn}" class="py-2.5 rounded-xl text-[10px] font-extrabold text-white cursor-pointer flex flex-col items-center justify-center gap-1" style="background:${cor}"><i class="fa-solid ${icone} text-sm"></i><span>${rotulo}</span></button>`;
  if (RC.somenteLeitura) return `
    ${RC.podeEditar ? B('rcmCorrigir()', 'fa-screwdriver-wrench', 'CORRIGIR', 'linear-gradient(135deg,#c2410c,#ea580c)') : ''}
    ${B('rcmPdf()', 'fa-file-pdf', 'PDF', 'linear-gradient(135deg,#0369a1,#38bdf8)')}
    ${B('rcmVoltar()', 'fa-arrow-rotate-left', 'VOLTAR', 'linear-gradient(135deg,#334155,#475569)')}`;
  return `
    ${B('rcmSalvar(false)', 'fa-floppy-disk', 'GRAVAR RASCUNHO', 'linear-gradient(135deg,#047857,#10b981)')}
    ${B('rcmSalvar(true)', 'fa-paper-plane', 'ENVIAR', 'linear-gradient(135deg,#6d28d9,#8b5cf6)')}`;
}

window.rcmModo = function(m){
  if (m === 'editar' && RC.somenteLeitura){
    if (RC.podeEditar) return rcmCorrigir();
    return;
  }
  RC.modo = m;
  rcmAplicarModo();
};

function rcmAplicarModo(){
  const cent = el('rcm-view-central'), ed = el('rcm-view-editar'), pv = el('rcm-view-previa'), fab = el('rcm-fab');
  if (!ed || !pv) return;
  const previa = RC.modo === 'previa' || RC.somenteLeitura;
  const naCentral = !previa && (RC.tela || 'central') === 'central';
  if (cent) cent.classList.toggle('hidden', !naCentral);
  ed.classList.toggle('hidden', previa || naCentral);
  pv.classList.toggle('hidden', !previa);
  if (fab) fab.classList.toggle('hidden', !naCentral);
  if (previa) rcmRenderDoc();
}

window.rcmVisualizar = function(){ rcmModo('previa'); };

/* Retificação direta da Central: abre o relatório enviado já em modo edição.
   Bloqueada apenas se a semana estiver fechada pelo cadeado do admin. */
window.rcmRetificar = async function(id){
  const r = (RC.centralLista || []).find(x => String(x.id) === String(id)) || {};
  if (rcSemanaFechada(r.ano, r.mes, r.semana) && !(typeof sgeEhAdmin === 'function' && sgeEhAdmin())){
    toast('Semana fechada pelo administrador — retificação bloqueada.'); return;
  }
  await rcmAbrir(id);
  if (RC.podeEditar){ rcmCorrigir(); return; }
  toast('Somente o autor ou um administrador pode retificar este relatório.');
};

/* Relatório enviado: reabre edição — salvar_relatorio_caixa permite ao
   autor/admin gravar nova versão mantendo o status 'enviado' (retificação). */
window.rcmCorrigir = function(){
  if (!RC.podeEditar){ toast('Somente o autor ou um administrador pode corrigir este relatório.'); return; }
  RC.somenteLeitura = false;
  RC.modo = 'editar';
  toast('Retificação: ajuste os lançamentos e toque em GRAVAR.');
  rcRenderTela();
};

async function rcPopularCongregacoes(){
  const sel = el('rcm-congregacao');
  if (!sel) return;
  const congs = await rcCarregarCongregacoes();
  const congFixa = rcCongFixa();
  if (SGEG.ordemCongregacaoIdxG) congs.sort((a, b) => SGEG.ordemCongregacaoIdxG(a.nome) - SGEG.ordemCongregacaoIdxG(b.nome));
  sel.innerHTML = '<option value="">— Selecione —</option>' +
    congs.map(c => `<option value="${rcEsc(c.nome)}" data-conselho="${rcEsc(c.conselho || '')}">${rcEsc(c.nome)}</option>`).join('');
  if (congFixa){
    if (![...sel.options].some(o => o.value === congFixa)){
      const o = document.createElement('option'); o.value = congFixa; o.textContent = congFixa; sel.appendChild(o);
    }
    sel.value = congFixa;
  } else if (F.rcCongregacao){
    // relatório aberto da central pode ter congregação fora da lista local
    // (acento diferente, congregação nova...) — cria a opção pra não perder o valor
    if (![...sel.options].some(o => o.value === F.rcCongregacao)){
      const o = document.createElement('option'); o.value = F.rcCongregacao; o.textContent = F.rcCongregacao; sel.appendChild(o);
    }
    sel.value = F.rcCongregacao;
  }
}

window.rcmMascaraData = function(inp){
  let v = inp.value.replace(/\D/g,'').substring(0,8);
  if (v.length >= 5) inp.value = v.substring(0,2)+'/'+v.substring(2,4)+'/'+v.substring(4,8);
  else if (v.length >= 3) inp.value = v.substring(0,2)+'/'+v.substring(2,4);
  else inp.value = v;
  F.rcData = inp.value;
  rcmRenderDoc();
  rcmAvisoSemana();
};

/* ---- fluxo guiado: categoria -> forma -> subfiltro ---- */
window.rcmForma = function(f, p){
  const pre = p || '';
  const sel = f === 'PIX' ? 'PIX' : 'ESPECIE';
  if (pre) RC.edForma = sel; else RC.formaSel = sel;
  const ativo = 'linear-gradient(135deg,var(--color-primary-hover),var(--color-primary))';
  const esp = el(`rcm-${pre}f-esp`), pix = el(`rcm-${pre}f-pix`);
  if (esp){ esp.style.background = sel === 'ESPECIE' ? ativo : 'transparent'; esp.style.color = sel === 'ESPECIE' ? 'var(--text-inverse)' : 'var(--text-muted)'; }
  if (pix){ pix.style.background = sel === 'PIX' ? ativo : 'transparent'; pix.style.color = sel === 'PIX' ? 'var(--text-inverse)' : 'var(--text-muted)'; }
};

window.rcmMudarCategoria = function(p){
  const pre = p || '';
  const cat = rcCat(el(`rcm-${pre}cat`)?.value);
  if (!pre) F.rcCat = cat.id;
  const slot = el(`rcm-${pre}sub-slot`); if (!slot) return;
  const r = el(`rcm-${pre}recibo`);
  if (r){ r.disabled = !!cat.saida; if (cat.saida) r.value = ''; r.placeholder = cat.saida ? 'N/A (Saída)' : 'Nº Recibo'; }
  const v = el(`rcm-${pre}valor`);
  if (v){ v.disabled = !!cat.cancelado; if (cat.cancelado) v.value = ''; v.placeholder = cat.cancelado ? 'R$ 0,00 (automático)' : 'R$ 0,00'; }
  const cssI = 'w-full px-2 py-2 rounded-lg border text-xs';
  const cssS = 'background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)';
  if (cat.dizimo){
    slot.innerHTML = `<span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Nome do dizimista *</span>
      <input id="rcm-${pre}irmao" readonly onclick="rcmAbrirIrmao('${pre}')" placeholder="Toque para selecionar o dizimista" autocomplete="off" class="${cssI} cursor-pointer" style="${cssS}">
      <p class="text-[9px] opacity-50 mt-1">Obrigatório — toque para escolher na lista oficial da congregação.</p>`;
    rcmPopularIrmaos(pre);
  } else if (cat.cancelado){
    slot.innerHTML = `<div class="rounded-lg border px-2.5 py-2 text-[10px]" style="border-color:rgba(245,158,11,.4);background:rgba(245,158,11,.08);color:var(--text-muted)"><i class="fa-solid fa-ban mr-1" style="color:#f59e0b"></i>Anula um recibo: descrição <b>"Cancelado"</b> e valor <b>R$ 0,00</b> automáticos.</div>`;
  } else if (cat.saida){
    slot.innerHTML = `<span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Tipo de saída *</span>
      ${rcmSubPicker(`rcm-${pre}sub`, pre, RC_SAIDAS_SUBS.map(s => [s, s === 'Outros' ? '✏️ Outros — não encontrou? Clique e descreva manualmente' : s]), 'Tipo de saída')}
      <div id="rcm-${pre}outros-wrap" class="hidden mt-2">
        <span class="text-[9px] font-extrabold block mb-1" style="color:#f59e0b">NÃO ENCONTROU O QUE PROCURA? DESCREVA MANUALMENTE:</span>
        <input id="rcm-${pre}outros" placeholder="Descreva a saída (obrigatório)" class="${cssI}" style="${cssS};border-color:rgba(245,158,11,.55);background:rgba(245,158,11,.08)"></div>`;
    rcmMudarSub(pre);
  } else {
    slot.innerHTML = `<span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Detalhe da oferta *</span>
      ${rcmSubPicker(`rcm-${pre}sub`, pre, rcSubsDaCat(cat).map(s => [s, s]), 'Detalhe da oferta')}
      <div id="rcm-${pre}outros-wrap" class="hidden mt-2"><input id="rcm-${pre}outros" placeholder="Descreva o lançamento (obrigatório)" class="${cssI}" style="${cssS}"></div>`;
    rcmMudarSub(pre);
  }
};

window.rcmMudarSub = function(p){
  const pre = p || '';
  const selSub = el(`rcm-${pre}sub`);
  const lblSub = el(`rcm-${pre}sub-lbl`);
  if (lblSub && selSub && selSub.selectedIndex >= 0) lblSub.textContent = selSub.options[selSub.selectedIndex].text;
  const sub = selSub?.value || '';
  const w = el(`rcm-${pre}outros-wrap`);
  const mantenedor = sub === RC_SUB_MANTENEDOR;
  if (w) w.classList.toggle('hidden', !(RC_OUTROS.includes(sub) || mantenedor));
  const inp = el(`rcm-${pre}outros`);
  if (inp){
    /* Mantenedor Missionário abre o picker de irmãos (lista oficial + digitação
       livre); os demais "Outros" continuam texto livre. */
    inp.readOnly = mantenedor;
    inp.style.cursor = mantenedor ? 'pointer' : '';
    inp.onclick = mantenedor ? () => rcmAbrirIrmao(pre, 'outros') : null;
    inp.placeholder = mantenedor ? 'Toque para selecionar o mantenedor missionário' : 'Descreva o lançamento (obrigatório)';
  }
};

let rcmListaIrmaos = [];
let rcmListaIrmaosCong = '';
let rcmIrmaoAlvo = '';
let rcmIrmaoCampo = 'irmao';
async function rcmPopularIrmaos(pre){
  try { await carregarMembros(); } catch(e){}
  /* Mantenedor missionário: mantenedor não precisa ser dizimista nem da
     congregação do relatório — lista todos os irmãos cadastrados. */
  const mantenedor = rcmIrmaoCampo === 'outros';
  const cong = mantenedor ? '' : String(el('rcm-congregacao')?.value || RC.meta?.congregacao || '').trim();
  const nomes = listarMembrosDizimistas({ congregacao: cong || 'Todas', status: 'Ativos' })
    .map(m => String(m.nome || '').trim()).filter(Boolean);
  rcmListaIrmaos = [...new Set(nomes)].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  rcmListaIrmaosCong = mantenedor ? '__TODAS__' : cong;
}

/* Seletor oficial de dizimista (paridade desktop): lista alfabética com busca;
   "Não encontrou? Digite aqui" no topo habilita digitação livre. */
function _rcmIrmaoModal(){
  let m = el('rcm-irmao-modal');
  if (!m){
    document.body.insertAdjacentHTML('beforeend', `
    <div id="rcm-irmao-modal" class="hidden fixed inset-0 z-[97] flex items-end justify-center" style="background:rgba(0,0,0,.55)" onclick="if(event.target===this)rcmFecharIrmao()">
      <div class="w-full max-w-md max-h-[85vh] flex flex-col rounded-t-3xl border theme-transition" style="background:var(--bg-surface);border-color:var(--border-color)">
        <div class="flex items-center justify-between px-4 pt-4 pb-2 shrink-0">
          <div class="min-w-0"><h3 id="rcm-irmao-titulo" class="font-bold text-sm">Selecionar Dizimista</h3><p id="rcm-irmao-sub" class="text-[10px] opacity-60"></p></div>
          <button onclick="rcmFecharIrmao()" class="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer" style="background:var(--bg-input)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="px-4 pb-2 shrink-0 space-y-2">
          <div id="rcm-irmao-livre-wrap">
            <button onclick="rcmIrmaoLivre()" class="w-full px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer text-left flex items-center gap-2" style="border-color:rgba(245,158,11,.4);color:#f59e0b;background:rgba(245,158,11,.08)"><i class="fa-solid fa-pen-to-square"></i><span id="rcm-irmao-livre-txt">Não encontrou o irmão? Digite o nome aqui</span></button>
          </div>
          <div id="rcm-irmao-livre-form" class="hidden space-y-2">
            <input id="rcm-irmao-livre-nome" placeholder="Digite o nome completo do dizimista" class="w-full px-3 py-2.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            <div class="flex gap-2">
              <button onclick="rcmConfirmarIrmaoLivre()" class="flex-1 py-2.5 rounded-lg text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#059669,#10b981)"><i class="fa-solid fa-check mr-1"></i>Usar este nome</button>
              <button onclick="rcmIrmaoVoltar()" class="px-3 py-2.5 rounded-lg border text-xs font-bold cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)">Voltar</button>
            </div>
          </div>
          <input id="rcm-irmao-busca" oninput="rcmRenderIrmaos()" placeholder="Buscar na lista…" class="w-full px-3 py-2.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
        </div>
        <div id="rcm-irmao-lista" class="overflow-y-auto px-4 pb-6 space-y-1.5" style="-webkit-overflow-scrolling:touch"></div>
      </div>
    </div>`);
    m = el('rcm-irmao-modal');
  }
  return m;
}

window.rcmAbrirIrmao = async function(pre, campo){
  rcmIrmaoAlvo = pre || '';
  rcmIrmaoCampo = campo || 'irmao';
  const congAtual = String(el('rcm-congregacao')?.value || RC.meta?.congregacao || '').trim();
  const mantenedor = rcmIrmaoCampo === 'outros';
  if ((mantenedor ? '__TODAS__' : congAtual) !== rcmListaIrmaosCong) await rcmPopularIrmaos();
  const m = _rcmIrmaoModal();
  const tit = el('rcm-irmao-titulo'); if (tit) tit.textContent = mantenedor ? 'Selecionar Mantenedor Missionário' : 'Selecionar Dizimista';
  const livre = el('rcm-irmao-livre-txt'); if (livre) livre.textContent = mantenedor ? 'Não está na lista? Digite o nome aqui' : 'Não encontrou o irmão? Digite o nome aqui';
  const livreInp = el('rcm-irmao-livre-nome'); if (livreInp) livreInp.placeholder = mantenedor ? 'Digite o nome do mantenedor missionário' : 'Digite o nome completo do dizimista';
  const sub = el('rcm-irmao-sub'); if (sub) sub.textContent = mantenedor ? 'Irmãos cadastrados' : (congAtual ? `Lista oficial — ${congAtual}` : 'Lista oficial de dizimistas');
  el('rcm-irmao-busca').value = '';
  rcmIrmaoVoltar();
  rcmRenderIrmaos();
  m.classList.remove('hidden');
};

window.rcmRenderIrmaos = function(){
  const lista = el('rcm-irmao-lista'); if (!lista) return;
  const termo = cfq(el('rcm-irmao-busca')?.value || '');
  const itens = termo ? rcmListaIrmaos.filter(n => cfq(n).includes(termo)) : rcmListaIrmaos;
  const LIM = 80, resto = itens.length - LIM;
  lista.innerHTML = (itens.slice(0, LIM).map(n =>
    `<button onclick="rcmEscolherIrmao(this.dataset.n)" data-n="${rcEsc(n)}" class="w-full px-3 py-2.5 rounded-xl border text-left text-xs font-bold cursor-pointer flex items-center gap-2" style="background:var(--bg-card);border-color:var(--border-color);color:var(--text-main)"><i class="fa-solid fa-user opacity-50"></i>${rcEsc(n)}</button>`
  ).join('') || `<p class="text-center text-xs opacity-60 py-8">${rcmIrmaoCampo === 'outros' ? 'Nenhum irmão encontrado.' : 'Nenhum dizimista encontrado.'}<br>Use a opção acima para digitar o nome.</p>`)
    + (resto > 0 ? `<p class="text-center text-[10px] opacity-55 py-2">+${resto} irmãos — digite na busca para filtrar</p>` : '');
};

window.rcmEscolherIrmao = function(nome){
  const inp = el(`rcm-${rcmIrmaoAlvo}${rcmIrmaoCampo || 'irmao'}`); if (inp) inp.value = nome || '';
  rcmFecharIrmao();
};
window.rcmIrmaoLivre = function(){
  el('rcm-irmao-livre-wrap')?.classList.add('hidden');
  el('rcm-irmao-livre-form')?.classList.remove('hidden');
  el('rcm-irmao-busca')?.classList.add('hidden');
  el('rcm-irmao-lista')?.classList.add('hidden');
  setTimeout(() => el('rcm-irmao-livre-nome')?.focus(), 80);
};
window.rcmIrmaoVoltar = function(){
  el('rcm-irmao-livre-wrap')?.classList.remove('hidden');
  el('rcm-irmao-livre-form')?.classList.add('hidden');
  el('rcm-irmao-busca')?.classList.remove('hidden');
  el('rcm-irmao-lista')?.classList.remove('hidden');
  const n = el('rcm-irmao-livre-nome'); if (n) n.value = '';
};
window.rcmConfirmarIrmaoLivre = function(){
  const nome = String(el('rcm-irmao-livre-nome')?.value || '').trim();
  if (!nome) return toast(rcmIrmaoCampo === 'outros' ? 'Digite o nome do mantenedor missionário.' : 'Digite o nome do dizimista.');
  const inp = el(`rcm-${rcmIrmaoAlvo}${rcmIrmaoCampo || 'irmao'}`); if (inp) inp.value = nome;
  rcmFecharIrmao();
};
window.rcmFecharIrmao = function(){ el('rcm-irmao-modal')?.classList.add('hidden'); };

/* Lê o formulário (p='' inclusão, p='ed-' edição) e devolve o lançamento validado */
function rcmLerForm(p){
  const cat = rcCat(el(`rcm-${p}cat`)?.value);
  const forma = ((p ? RC.edForma : RC.formaSel) === 'PIX') ? 'PIX' : 'ESPECIE';
  const recibo = String(el(`rcm-${p}recibo`)?.value || '').trim();
  const valor = rcmValorNum(el(`rcm-${p}valor`)?.value);
  let descricao = '';
  if (cat.cancelado){
    if (!recibo) return { erro: 'Informe o número do recibo cancelado.' };
    return { tipo: cat.id + (forma === 'PIX' ? ' - TB' : ''), recibo, descricao: 'Cancelado', valor: 0, saida: false };
  }
  if (cat.dizimo){
    const nome = String(el(`rcm-${p}irmao`)?.value || '').trim();
    if (!nome) return { erro: 'Informe o nome do dizimista.' };
    descricao = `Dízimo — ${nome}`;
  } else if (cat.saida){
    const sub = el(`rcm-${p}sub`)?.value || '';
    if (RC_OUTROS.includes(sub)){
      descricao = String(el(`rcm-${p}outros`)?.value || '').trim();
      if (!descricao) return { erro: 'Tipo não encontrado? Descreva a saída no campo de texto livre.' };
    } else if (sub) descricao = sub;
    else return { erro: 'Selecione o tipo de saída.' };
  } else {
    const sub = el(`rcm-${p}sub`)?.value || '';
    if (sub === RC_SUB_MANTENEDOR){
      const nome = String(el(`rcm-${p}outros`)?.value || '').trim();
      if (!nome) return { erro: 'Informe o nome do mantenedor missionário.' };
      descricao = `Oferta Missionária — ${nome}`;
    } else if (RC_OUTROS.includes(sub)){
      descricao = String(el(`rcm-${p}outros`)?.value || '').trim();
      if (!descricao) return { erro: 'Descreva o lançamento no campo de texto livre.' };
    } else if (sub) descricao = sub;
    else return { erro: 'Selecione o detalhe da oferta.' };
  }
  if (!cat.saida && !recibo) return { erro: 'Informe o número do recibo.' };
  if (isNaN(valor) || valor <= 0) return { erro: 'Informe um valor válido.' };
  return { tipo: cat.id + (forma === 'PIX' ? ' - TB' : ''), recibo: cat.saida ? '' : recibo, descricao, valor, saida: !!cat.saida };
}

window.rcmAdicionar = function(){
  const trv = _rcmSemanaTravadaMsg();
  if (trv){ toast(trv); rcmAvisoSemana(); return; }
  const l = rcmLerForm('');
  if (l.erro){ toast(l.erro); return; }
  if (!l.saida && !l.tipo.startsWith('CANCELADO') && RC.lancamentos.some(x => x.recibo === l.recibo)){ toast(`O recibo "${l.recibo}" já foi lançado.`); return; }
  RC.lancamentos.push({ tipo: l.tipo, recibo: l.recibo, descricao: l.descricao, valor: l.valor });
  rcmMarcarSujo();
  ['rcm-valor','rcm-recibo','rcm-outros','rcm-irmao','rcm-descricao'].forEach(id => { const x = el(id); if (x) x.value = ''; });
  rcmRenderLista();
  rcmRenderDoc();
};

window.rcmRemover = function(i){
  if (RC.somenteLeitura) return;
  RC.lancamentos.splice(i, 1);
  rcmMarcarSujo();
  rcmRenderLista();
  rcmRenderDoc();
};

/* Máscara de moeda: dígitos entram como centavos — "123456" vira "R$ 1.234,56" */
function rcmValorNum(v){
  const d = String(v ?? '').replace(/\D/g, '').slice(0, 12);
  return d ? parseInt(d, 10) / 100 : NaN;
}
window.rcmMascaraValor = function(inp){
  const n = rcmValorNum(inp.value);
  inp.value = isNaN(n) ? '' : rcMoeda(n);
};

/* Calendário próprio no estilo do app — grade mensal ao tocar na data */
const RC_CAL = { ano: 0, mes: 0, sel: '' };
const RC_CAL_MESES = ['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'];

window.rcmAbrirCalendario = function(){
  const txt = el('rcm-data');
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((txt?.value || '').trim());
  const hoje = new Date();
  RC_CAL.sel = m ? `${m[3]}-${m[2]}-${m[1]}` : '';
  RC_CAL.ano = m ? +m[3] : hoje.getFullYear();
  RC_CAL.mes = m ? (+m[2]) - 1 : hoje.getMonth();
  el('rcm-cal')?.remove();
  document.body.insertAdjacentHTML('beforeend', `
    <div id="rcm-cal" class="fixed inset-0 z-[96] flex items-center justify-center p-4" style="background:rgba(0,0,0,.55)" onclick="if(event.target===this)this.remove()">
      <div class="w-full max-w-[320px] rounded-2xl p-4" style="background:var(--bg-card);border:1px solid var(--border-color)">
        <div class="flex items-center justify-between mb-3">
          <button onclick="rcmCalMes(-1)" class="w-8 h-8 rounded-lg cursor-pointer" style="background:var(--bg-input);color:var(--text-main)"><i class="fa-solid fa-chevron-left text-[10px]"></i></button>
          <p id="rcm-cal-titulo" class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--text-main)"></p>
          <button onclick="rcmCalMes(1)" class="w-8 h-8 rounded-lg cursor-pointer" style="background:var(--bg-input);color:var(--text-main)"><i class="fa-solid fa-chevron-right text-[10px]"></i></button>
        </div>
        <div class="grid grid-cols-7 gap-1 text-center text-[9px] font-bold opacity-50 mb-1.5" style="color:var(--text-muted)">
          <span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span>
        </div>
        <div id="rcm-cal-grade" class="grid grid-cols-7 gap-1"></div>
        <div class="flex items-center justify-between mt-3 pt-3" style="border-top:1px solid var(--border-color)">
          <button onclick="rcmCalHoje()" class="text-[10px] font-bold cursor-pointer" style="color:var(--color-primary)"><i class="fa-solid fa-calendar-day mr-1"></i>Hoje</button>
          <button onclick="rcmCalFechar()" class="text-[10px] font-bold cursor-pointer opacity-60" style="color:var(--text-muted)">Fechar</button>
        </div>
      </div>
    </div>`);
  rcmCalRender();
};

function rcmCalRender(){
  const g = el('rcm-cal-grade'), t = el('rcm-cal-titulo');
  if (!g || !t) return;
  t.textContent = `${RC_CAL_MESES[RC_CAL.mes]} ${RC_CAL.ano}`;
  const primeiro = new Date(RC_CAL.ano, RC_CAL.mes, 1).getDay();
  const dias = new Date(RC_CAL.ano, RC_CAL.mes + 1, 0).getDate();
  const hojeIso = `${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,'0')}-${String(new Date().getDate()).padStart(2,'0')}`;
  let html = '';
  for (let i = 0; i < primeiro; i++) html += '<span></span>';
  for (let d = 1; d <= dias; d++){
    const iso = `${RC_CAL.ano}-${String(RC_CAL.mes+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const selDia = iso === RC_CAL.sel, hojeDia = iso === hojeIso;
    html += `<button onclick="rcmCalDia('${iso}')" class="aspect-square rounded-lg text-[11px] font-bold cursor-pointer" style="${selDia ? 'background:linear-gradient(135deg,var(--color-primary-hover),var(--color-primary));color:var(--text-inverse)' : `background:${hojeDia ? 'var(--color-primary-light)' : 'var(--bg-input)'};color:var(--text-main);${hojeDia ? 'outline:1px solid var(--color-primary)' : ''}`}">${d}</button>`;
  }
  g.innerHTML = html;
}
window.rcmCalMes = function(dir){
  RC_CAL.mes += dir;
  if (RC_CAL.mes < 0){ RC_CAL.mes = 11; RC_CAL.ano--; }
  if (RC_CAL.mes > 11){ RC_CAL.mes = 0; RC_CAL.ano++; }
  rcmCalRender();
};
window.rcmCalDia = function(iso){
  const txt = el('rcm-data');
  const [a, m, d] = iso.split('-');
  RC_CAL.sel = iso;
  if (txt) txt.value = `${d}/${m}/${a}`;
  F.rcData = txt?.value || '';
  el('rcm-cal')?.remove();
  rcmMarcarSujo();
  rcmRenderDoc();
  rcmAvisoSemana();
};
window.rcmCalHoje = function(){
  const h = new Date();
  rcmCalDia(`${h.getFullYear()}-${String(h.getMonth()+1).padStart(2,'0')}-${String(h.getDate()).padStart(2,'0')}`);
};
window.rcmCalFechar = () => el('rcm-cal')?.remove();

/* ---------- Edição de lançamento (toque na linha) ---------- */
window.rcmEditar = function(i){
  if (RC.somenteLeitura) return;
  const it = RC.lancamentos[i]; if (!it) return;
  const isSai = it.tipo.includes('SAIDAS');
  el('rcm-edita')?.remove();
  document.body.insertAdjacentHTML('beforeend', `
    <div id="rcm-edita" class="fixed inset-0 z-[95] flex items-end justify-center" style="background:rgba(0,0,0,.55)" onclick="if(event.target===this)rcmFecharEdicao()">
      <div class="w-full max-w-lg rounded-t-3xl p-4 max-h-[92dvh] flex flex-col" style="background:var(--bg-card)">
        <div class="overflow-y-auto flex-1 pb-2">
          <div class="w-10 h-1 rounded-full mx-auto mb-3" style="background:var(--border-color)"></div>
          <div class="flex items-center justify-between mb-3">
            <p class="text-xs font-extrabold uppercase tracking-wider" style="color:${isSai ? '#f87171' : '#34d399'}"><i class="fa-solid fa-pen-to-square mr-1"></i>Editar lançamento</p>
            <button onclick="rcmFecharEdicao()" class="w-8 h-8 rounded-full border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div class="space-y-2.5">
            <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Lançamentos</span>
              ${selCat('rcm-ed-cat', (rcCatDeTipo(it.tipo) || RC_CATS[0]).id)}</div>
            <div id="rcm-ed-sub-slot"></div>
            <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Forma de pagamento</span>
              <div class="grid grid-cols-2 gap-1 p-1 rounded-xl border" style="background:var(--bg-input);border-color:var(--border-color)">
                <button type="button" id="rcm-ed-f-esp" onclick="rcmForma('ESPECIE','ed-')" class="py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer" style="color:var(--text-muted)"><i class="fa-solid fa-money-bill mr-1"></i>Espécie</button>
                <button type="button" id="rcm-ed-f-pix" onclick="rcmForma('PIX','ed-')" class="py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer" style="color:var(--text-muted)"><i class="fa-solid fa-qrcode mr-1"></i>Pix</button>
              </div></div>
            
            <div class="grid grid-cols-2 gap-2">
              <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Nº Recibo</span>
                <input id="rcm-ed-recibo" inputmode="numeric" placeholder="Nº Recibo" class="w-full px-2 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
              <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Valor</span>
                <input id="rcm-ed-valor" type="text" inputmode="decimal" placeholder="R$ 0,00" oninput="rcmMascaraValor(this)" class="w-full px-2 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
            </div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 pt-3" style="border-top:1px solid var(--border-color)">
          <button onclick="rcmExcluirLanc(${i})" class="py-2.5 rounded-xl text-[11px] font-bold cursor-pointer border" style="border-color:#f8717155;color:#f87171;background:#f8717114"><i class="fa-solid fa-trash mr-1"></i>Excluir</button>
          <button onclick="rcmSalvarEdicao(${i})" class="py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#059669,#10b981)"><i class="fa-solid fa-check mr-1"></i>Salvar alteração</button>
        </div>
      </div>
    </div>`);
  RC._edSujo = false;
  el('rcm-edita')?.addEventListener('input', () => { RC._edSujo = true; });
  RC.edForma = it.tipo.includes('TB') ? 'PIX' : 'ESPECIE';
  const catEd = rcCatDeTipo(it.tipo) || RC_CATS[0];
  el('rcm-ed-recibo').value = it.recibo || '';
  el('rcm-ed-valor').value = rcMoeda(it.valor);
  rcmMudarCategoria('ed-');
  rcmForma(RC.edForma, 'ed-');
  if (catEd.dizimo){
    const mm = /^D.zimo\s*.\s*(.+)$/u.exec(it.descricao || '');
    const inp = el('rcm-ed-irmao'); if (inp) inp.value = mm ? mm[1] : (it.descricao || '');
  } else if (catEd.saida){
    const d = String(it.descricao || '').trim();
    const s = el('rcm-ed-sub');
    if (s && RC_SAIDAS_SUBS.includes(d) && !RC_OUTROS.includes(d)){ s.value = d; }
    else { if (s) s.value = 'Outros'; const o = el('rcm-ed-outros'); if (o) o.value = RC_OUTROS.includes(d) ? '' : d; }
    rcmMudarSub('ed-');
  } else {
    const subs = rcSubsDaCat(catEd);
    const s = el('rcm-ed-sub');
    const mMant = /^Oferta Missionária\s*[-—–:]\s*(.+)$/u.exec(it.descricao || '');
    if (mMant && subs.includes(RC_SUB_MANTENEDOR)){
      if (s) s.value = RC_SUB_MANTENEDOR;
      const o = el('rcm-ed-outros'); if (o) o.value = mMant[1];
    } else if (subs.includes(it.descricao)){ if (s) s.value = it.descricao; }
    else {
      const outro = subs.find(x => RC_OUTROS.includes(x));
      if (s && outro) s.value = outro;
      const o = el('rcm-ed-outros'); if (o) o.value = it.descricao || '';
    }
    rcmMudarSub('ed-');
  }
};

window.rcmFecharEdicao = async function(){
  if (!RC._edSujo){ el('rcm-edita')?.remove(); return; }
  const descartar = await rcmConfirmar({ titulo:'Descartar alterações?', icone:'fa-triangle-exclamation', cor:'#f59e0b', okTexto:'Descartar', naoTexto:'Continuar editando',
    msg:'Você alterou este lançamento e não salvou.<br>Fechar agora descarta as alterações.' });
  if (descartar) el('rcm-edita')?.remove();
};

window.rcmSalvarEdicao = function(i){
  const it = RC.lancamentos[i]; if (!it) return;
  const trv = _rcmSemanaTravadaMsg();
  if (trv){ toast(trv); return; }
  const l = rcmLerForm('ed-');
  if (l.erro){ toast(l.erro); return; }
  if (!l.saida && RC.lancamentos.some((x, j) => j !== i && x.recibo === l.recibo)){ toast(`O recibo "${l.recibo}" já foi lançado.`); return; }
  RC.lancamentos[i] = { tipo: l.tipo, recibo: l.recibo, descricao: l.descricao, valor: l.valor };
  rcmMarcarSujo();
  el('rcm-edita')?.remove();
  rcmRenderLista();
  rcmRenderDoc();
  toast('Alteração salva.');
};

window.rcmExcluirLanc = function(i){
  RC.lancamentos.splice(i, 1);
  rcmMarcarSujo();
  el('rcm-edita')?.remove();
  rcmRenderLista();
  rcmRenderDoc();
  toast('Lançamento excluído.');
};

function rcmRenderLista(){
  const lista = el('rcm-lista'); if (!lista) return;
  let somaEnt = 0, somaSai = 0;
  let html = '';
  RC_TIPOS.forEach(tipo => {
    const itens = RC.lancamentos.map((l,i) => ({...l, _i:i})).filter(l => l.tipo === tipo)
      .sort((a,b) => (parseInt(a.recibo)||0) - (parseInt(b.recibo)||0));
    if (!itens.length) return;
    const isSai = tipo.includes('SAIDAS');
    let sub = 0;
    html += `<p class="text-[9px] font-extrabold uppercase tracking-wider mt-2.5 mb-1" style="color:${isSai ? '#f87171' : '#34d399'}">${RC_TITULOS[tipo]}</p>`;
    itens.forEach(it => {
      sub += it.valor;
      isSai ? somaSai += it.valor : somaEnt += it.valor;
      html += `<div class="flex items-center gap-2 py-1.5 border-b ${RC.somenteLeitura ? '' : 'cursor-pointer'}" style="border-color:var(--border-color)" ${RC.somenteLeitura ? '' : `onclick="rcmEditar(${it._i})"`}>
        ${it.recibo ? `<span class="text-[9px] font-mono opacity-50 w-9 shrink-0">${rcEsc(it.recibo)}</span>` : ''}
        <span class="flex-1 text-[11px] truncate">${rcEsc(rcDescricaoDoc(it, RC_TITULOS[tipo]))}</span>
        <span class="text-[11px] font-bold shrink-0" style="color:${isSai ? '#f87171' : '#34d399'}">${rcMoeda(it.valor)}</span>
        ${RC.somenteLeitura ? '' : `<span class="w-6 h-6 rounded-lg text-[9px] shrink-0 flex items-center justify-center" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-pen"></i></span>`}
      </div>`;
    });
    html += `<div class="flex justify-between text-[10px] font-bold py-1 opacity-70"><span>Subtotal ${RC_TITULOS[tipo]}</span><span>${rcMoeda(sub)}</span></div>`;
  });
  lista.innerHTML = html || '<p class="text-[11px] opacity-50 italic py-3 text-center">Nenhum lançamento efetuado.</p>';
  el('rcm-totais').innerHTML = `
    <div class="flex justify-between"><span class="opacity-70">Total entradas</span><b style="color:#34d399">${rcMoeda(somaEnt)}</b></div>
    <div class="flex justify-between"><span class="opacity-70">Total saídas</span><b style="color:#f87171">${rcMoeda(somaSai)}</b></div>
    <div class="flex justify-between text-sm pt-1 border-t" style="border-color:var(--border-color)"><span class="font-bold">Saldo</span><b>${rcMoeda(somaEnt - somaSai)}</b></div>`;
}

function rcmColetar(){
  const sel = el('rcm-congregacao');
  const opt = sel?.options?.[sel.selectedIndex];
  const rel = {
    id: RC.id,
    congregacao: (sel && sel.value) || RC.meta.congregacao,
    conselho: (sel && sel.value) ? (opt?.dataset?.conselho || '') : RC.meta.conselho,
    data_relatorio: el('rcm-data')?.value || RC.meta.data,
    semana: el('rcm-semana')?.value || RC.meta.semana,
    /* Competência = mês financeiro selecionado no grid (não a data da prestação). */
    ano: _rcPeriodoAtual().ano,
    mes: _rcPeriodoAtual().mes,
    lancamentos: RC.lancamentos.map(({tipo, recibo, descricao, valor}) => ({tipo, recibo, descricao, valor})),
  };
  RC.meta = { congregacao: rel.congregacao, conselho: rel.conselho, data: rel.data_relatorio, semana: rel.semana };
  F.rcCongregacao = rel.congregacao; F.rcData = rel.data_relatorio; F.rcSemana = rel.semana;
  return rel;
}

/* Período de fechamento: mês/ano da data do relatório (ou campos mes/ano gravados).
   Normaliza para MM/AAAA — mes pode vir como nome ("Setembro") ou número. */
function rcmPeriodoChave(o){
  /* Prefere os campos mes/ano gravados (mês financeiro da semana): a data da
     prestação pode cair no mês seguinte (ex.: 5ª semana de Outubro prestada
     em 02/11) e NÃO muda a competência do relatório. */
  const mi = MESES_ORD.findIndex(x => String(x).toLowerCase() === String(o.mes || '').toLowerCase());
  if ((mi >= 0 || /^\d{1,2}$/.test(String(o.mes || '').trim())) && o.ano)
    return String(mi >= 0 ? mi + 1 : +o.mes).padStart(2, '0') + '/' + String(o.ano);
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(o.data_relatorio || '').trim());
  if (m) return m[2] + '/' + m[3];
  return String(o.mes || '').padStart(2, '0') + '/' + String(o.ano || new Date().getFullYear());
}

/* Já existe relatório da mesma congregação + semana + período? (exceto o carregado) */
async function rcmExisteSemana(rel){
  try {
    const res = await api('listar_relatorios_caixa', null, sessao()?.token);
    if (res?.bloqueios) RC.bloqueios = res.bloqueios;
    const chave = rcmPeriodoChave(rel);
    return (res?.relatorios || []).find(r =>
      String(r.id) !== String(rel.id || '') &&
      String(r.congregacao || '').trim().toLowerCase() === String(rel.congregacao || '').trim().toLowerCase() &&
      String(r.semana || '') === String(rel.semana || '') &&
      rcmPeriodoChave(r) === chave
    ) || null;
  } catch(e){ return null; }
}

/* Semana financeira fechada? Trava individual: só a semana marcada conta —
   fechar a 2ª não fecha a 1ª (paridade com a Prestação). */
const _rcSemanaNum = x => { const m = /(\d+)/.exec(String(x || '')); return m ? +m[1] : 0; };
function rcSemanaFechada(ano, mes, semana){
  const n = _rcSemanaNum(semana); if (!n) return false;
  return (RC.bloqueios || []).some(b => String(b.ano) === String(ano)
    && String(b.mes || '').toLowerCase() === String(mes || '').toLowerCase()
    && (b.bloqueado === true || +b.bloqueado === 1) && _rcSemanaNum(b.semana) === n);
}
/* Semana aberta mais próxima da informada (mesmo mês) — procura pra frente
   primeiro; se não houver, olha pra trás. null = mês inteiro fechado. */
function rcmProximaSemanaAberta(ano, mes, semanaAtual){
  const base = _rcSemanaNum(semanaAtual);
  for (let n = base + 1; n <= 5; n++){
    const s = n + 'ª Semana';
    if (!rcSemanaFechada(ano, mes, s)) return s;
  }
  for (let n = base - 1; n >= 1; n--){
    const s = n + 'ª Semana';
    if (!rcSemanaFechada(ano, mes, s)) return s;
  }
  return null;
}
async function rcSincronizarBloqueios(){
  try { const res = await api('listar_relatorios_caixa', null, sessao()?.token); if (res?.bloqueios) RC.bloqueios = res.bloqueios; } catch(e){}
}

/* Aviso ao vivo: semana já tem rascunho/enviado? + banner de semana fechada + toggle admin */
let _rcmAvisoSeq = 0;
window.rcmAvisoSemana = async function(){
  const seq = ++_rcmAvisoSeq;
  const box = el('rcm-aviso-semana');
  if (!box) return;
  const hoje = new Date();
  const rel = {
    id: RC.id,
    congregacao: el('rcm-congregacao')?.value || '',
    semana: el('rcm-semana')?.value || '',
    data_relatorio: el('rcm-data')?.value || '',
    ..._rcPeriodoAtual(),
  };
  rcmGridSemanas();
  _rcmAplicarBloqueioBaixa();
  const admin = typeof sgeEhAdmin === 'function' && sgeEhAdmin();
  const htmlTrava = fd => {
    if (!fd) return '';
    const prox = rel.semana ? rcmProximaSemanaAberta(rel.ano, rel.mes, rel.semana) : null;
    const btn = (prox && !admin)
      ? `<button onclick="rcmTocarSemana(${_rcSemanaNum(prox)})" class="px-2 py-1 rounded-lg text-[9px] font-extrabold text-white shrink-0 cursor-pointer" style="background:#ef4444">Ir para a ${prox}</button>` : '';
    const txt = prox ? `Semana financeira fechada — a aberta mais próxima é a <b>${prox}</b>`
                     : 'Semana financeira fechada — todas as semanas deste mês estão fechadas';
    return `<div class="w-full rounded-xl px-3 py-2.5 text-[10px] font-bold flex items-center gap-2" style="background:rgba(239,68,68,.10);color:#ef4444;border:1px solid rgba(239,68,68,.35)"><i class="fa-solid fa-lock"></i><span class="flex-1">${txt}${admin ? ' (admin: reabra pelo cadeado para retificar)' : ''}</span>${btn}</div>`;
  };
  if (!rel.congregacao || !rel.semana || (rel.data_relatorio && rel.data_relatorio.length < 10)){
    box.innerHTML = htmlTrava(rel.semana ? rcSemanaFechada(rel.ano, rel.mes, rel.semana) : false); return;
  }
  const ex = await rcmExisteSemana(rel);
  if (seq !== _rcmAvisoSeq) return;
  const b2 = el('rcm-aviso-semana');
  if (!b2) return;
  const fechada = rcSemanaFechada(rel.ano, rel.mes, rel.semana);
  if (!ex){ b2.innerHTML = htmlTrava(fechada); return; }
  const env = ex.status === 'enviado';
  b2.innerHTML = htmlTrava(fechada) + `<button onclick="rcmAbrir('${rcEsc(ex.id)}')" class="w-full rounded-xl px-3 py-2.5 text-[10px] font-bold flex items-center gap-2 cursor-pointer text-left" style="background:${env ? 'rgba(16,185,129,.10)' : 'rgba(245,158,11,.10)'};color:${env ? '#10b981' : '#f59e0b'};border:1px solid ${env ? 'rgba(16,185,129,.35)' : 'rgba(245,158,11,.35)'}"><i class="fa-solid ${env ? 'fa-circle-check' : 'fa-circle-exclamation'}"></i><span class="flex-1">${env
    ? 'Esta semana já foi ENVIADA à central — toque para visualizar ou retificar'
    : 'Já existe um RASCUNHO desta semana — toque para revisar'}</span><i class="fa-solid fa-eye"></i></button>`;
};

/* Admin: fecha (até a semana) ou reabre (a partir dela) — vale p/ Relatório de Caixa e Prestação. */
/* Período exibido no grid: mês/ano da DATA do relatório (fallback: mês corrente). */
const _rcPeriodoRelatorio = () => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(el('rcm-data')?.value || F.rcData || '').trim());
  return m ? { ano: m[3], mes: MESES_ORD[+m[2] - 1] }
           : { ano: String(new Date().getFullYear()), mes: MESES_ORD[new Date().getMonth()] };
};
/* Período financeiro do grid: navegável pelas setas para TODOS os perfis.
   Não segue mais a data do relatório — a prestação pode ser feita no mês
   seguinte à semana financeira (ex.: 5ª de Outubro datada em 02/11). */
const _rcPeriodoAtual = () => RC.periodoGrid || _rcPeriodoRelatorio();
/* Trava de lançamento: semana fechada não aceita rascunho para NINGUÉM —
   o tesoureiro é orientado à próxima aberta; o admin reabre pelo cadeado. */
function _rcmSemanaTravadaMsg(){
  const sem = String(el('rcm-semana')?.value || RC.meta?.semana || '').trim();
  if (!sem) return null;
  const p = _rcPeriodoAtual();
  if (!rcSemanaFechada(p.ano, p.mes, sem)) return null;
  if (typeof sgeEhAdmin === 'function' && sgeEhAdmin())
    return 'Semana fechada — toque no cadeado para reabrir antes de retificar.';
  const prox = rcmProximaSemanaAberta(p.ano, p.mes, sem);
  return prox ? `Semana fechada — a aberta mais próxima é a ${prox}.`
              : 'Semana fechada — não há semana aberta neste mês.';
}
/* Semana fechada selecionada: a parte de baixo do formulário fica ofuscada
   e bloqueada até escolher uma semana aberta (vale para todos os perfis).
   O selo mostra carimbo FECHADA + a semana; o botão navega pra próxima aberta
   (some quando o mês inteiro está fechado) e "Reabrir" só aparece p/ admin. */
function _rcmAplicarBloqueioBaixa(){
  const wrap = el('rcm-baixa'), bloq = el('rcm-baixa-bloq');
  if (!wrap || !bloq) return;
  const p = _rcPeriodoAtual();
  const sem = String(el('rcm-semana')?.value || '').trim();
  const fechada = !RC.somenteLeitura && !!sem && rcSemanaFechada(p.ano, p.mes, sem);
  wrap.style.opacity = fechada ? '.35' : '';
  wrap.style.filter = fechada ? 'blur(1.6px)' : '';
  wrap.style.pointerEvents = fechada ? 'none' : '';
  wrap.style.userSelect = fechada ? 'none' : '';
  bloq.style.opacity = fechada ? '1' : '0';
  /* opacity:0 não tira o cartão do hit-test — sem isso ele fica invisível
     por cima do form e engole toques (campos "só clicam numa faixa"). */
  const card = bloq.firstElementChild;
  if (card) card.style.pointerEvents = fechada ? 'auto' : 'none';
  if (!fechada) return;
  const admin = typeof sgeEhAdmin === 'function' && sgeEhAdmin();
  const prox = rcmProximaSemanaAberta(p.ano, p.mes, sem);
  const proxN = prox ? _rcSemanaNum(prox) : 0;
  const lbl = el('rcm-bloq-sem'); if (lbl) lbl.textContent = sem.toUpperCase();
  const msg = el('rcm-bloq-msg');
  if (msg) msg.innerHTML = prox
    ? `Selecione uma semana aberta para continuar <b>(a aberta mais próxima é a ${proxN}ª)</b>.`
    : `Todas as semanas de <b>${rcEsc(p.mes)}</b> estão fechadas — contate o administrador para reabrir.`;
  const go = el('rcm-bloq-go');
  if (go) {
    if (prox) { go.style.display = ''; go.textContent = `Ir para a ${proxN}ª →`; go.onclick = () => rcmTocarSemana(proxN); }
    else go.style.display = 'none';
  }
  const adm = el('rcm-bloq-adm');
  if (adm) {
    adm.style.display = admin ? '' : 'none';
    adm.onclick = () => rcmToggleSemana(_rcSemanaNum(sem));
  }
}

window.rcmMudarSemana = function(){
  F.rcSemana = el('rcm-semana')?.value || '';
  rcmMarcarSujo(); rcmRenderDoc(); rcmAvisoSemana();
};
window.rcmMesGrid = function(dir){
  const p = { ..._rcPeriodoAtual() };
  let i = MESES_ORD.indexOf(p.mes); if (i < 0) i = new Date().getMonth();
  let a = +p.ano; i += dir;
  if (i < 0){ i = 11; a--; } if (i > 11){ i = 0; a++; }
  RC.periodoGrid = { ano: String(a), mes: MESES_ORD[i] };
  RC._bloqCarregou = 0;
  rcmGridSemanas();
};

/* Grid semanal: verde = aberta, vermelho = fechada. Toque seleciona a semana do relatório;
   no admin, o cadeado no canto do chip fecha/reabre SÓ aquela semana (trava individual). */
window.rcmGridSemanas = function(){
  const box = el('rcm-grid-semanas'); if (!box) return;
  if (!RC._bloqCarregou){ RC._bloqCarregou = 1; rcSincronizarBloqueios().then(() => rcmGridSemanas()); }
  const p = _rcPeriodoAtual();
  const per = el('rcm-grid-periodo'); if (per) per.textContent = '· ' + p.mes + '/' + p.ano;
  const sel = el('rcm-semana')?.value || '';
  const admin = typeof sgeEhAdmin === 'function' && sgeEhAdmin();
  box.innerHTML = [1,2,3,4,5].map(w => {
    const sem = w + 'ª Semana';
    const fechada = rcSemanaFechada(p.ano, p.mes, sem);
    const ativa = sel === sem;
    const cor = fechada
      ? 'background:rgba(239,68,68,.14);color:#ef4444;border:1px solid rgba(239,68,68,.45)'
      : 'background:rgba(16,185,129,.12);color:#10b981;border:1px solid rgba(16,185,129,.35)';
    return `<button onclick="rcmTocarSemana(${w})" class="relative py-2 rounded-xl text-[10px] font-extrabold cursor-pointer" style="${cor}${ativa ? ';outline:2px solid var(--color-primary);outline-offset:1px' : ''}">${w}ª` +
      (admin ? `<i onclick="event.stopPropagation();rcmToggleSemana(${w})" class="fa-solid ${fechada ? 'fa-lock' : 'fa-lock-open'} absolute -top-2 -right-1.5 w-5 h-5 rounded-full text-[10px] flex items-center justify-center cursor-pointer" style="background:var(--bg-card);border:1.5px solid ${fechada ? 'rgba(239,68,68,.6)' : 'rgba(16,185,129,.5)'};color:${fechada ? '#ef4444' : '#10b981'}"></i>` : '') +
      `</button>`;
  }).join('');
  box.innerHTML += `<p class="col-span-5 text-[8px] leading-tight pt-0.5" style="color:var(--text-muted)"><i class="fa-solid fa-circle-info mr-1"></i>Navegue pelas setas pra trocar o mês financeiro${admin ? ' · toque no <b>cadeado</b> p/ fechar/reabrir só aquela semana' : ''}</p>`;
  _rcmAplicarBloqueioBaixa();
};

/* Tocar numa semana do grid seleciona mesmo fechada — o form de baixo fica
   ofuscado (blur + "selecione uma semana aberta") até escolher uma aberta. */
window.rcmTocarSemana = function(w){
  const sem = w + 'ª Semana';
  const sel = el('rcm-semana'); if (sel) sel.value = sem;
  F.rcSemana = sem;
  rcmMarcarSujo();
  rcmRenderDoc(); rcmAvisoSemana();
};

/* Admin: tocar no cadeado fecha/reabre SÓ aquela semana (trava exclusiva do RC). */
window.rcmToggleSemana = async function(w){
  const sem = w + 'ª Semana';
  const p = _rcPeriodoAtual();
  const fechada = rcSemanaFechada(p.ano, p.mes, sem);
  const ok = await rcmConfirmar({
    titulo: fechada ? 'Reabrir semana' : 'Fechar semana',
    icone: fechada ? 'fa-lock-open' : 'fa-lock',
    cor: fechada ? '#10b981' : '#ef4444',
    okTexto: fechada ? 'Reabrir' : 'Fechar',
    msg: fechada
      ? `Reabrir a <b>${sem}</b> de ${p.mes}/${p.ano}?<br>Tesoureiros voltam a poder lançar nesta semana.`
      : `Fechar a <b>${sem}</b> de ${p.mes}/${p.ano}?<br>Tesoureiros não poderão lançar Relatório de Caixa nesta semana — as demais continuam abertas.` });
  if (!ok) return;
  let r;
  try { r = await api('definir_bloqueio_semana_rc', { ano: p.ano, mes: p.mes, semana: sem, bloqueado: !fechada, individual: true }, sessao()?.token); }
  catch(e){ toast(e.message || 'Falha ao alterar o bloqueio.'); return; }
  if (!r?.ok){ toast(r?.erro || 'Falha ao alterar o bloqueio.'); return; }
  toast(fechada ? `Reaberta a ${sem}.` : `Fechada a ${sem}.`);
  await rcSincronizarBloqueios();
  rcmGridSemanas(); rcmAvisoSemana();
};

/* Marca o relatório carregado como enviado na central. */
async function rcmEnviarAtual(){
  const r2 = await api('enviar_relatorio_caixa', { id: RC.id }, sessao()?.token);
  if (!r2?.ok){ toast(r2?.erro || 'Salvo, mas falhou ao enviar à central.'); return false; }
  RC.status = 'enviado';
  RC.gravadoEm = new Date().toISOString();
  RC.sujo = false;
  return true;
}

/* Algo digitado no formulário de inclusão que ainda não entrou na lista? */
function rcmFormDigitado(){
  return ['rcm-recibo','rcm-valor','rcm-irmao','rcm-outros','rcm-descricao'].some(id => String(el(id)?.value || '').trim());
}
/* Inclui o que está digitado (se válido). true = seguir; false = abortar o salvamento. */
function rcmCapturarDigitado(){
  if (RC.somenteLeitura || !rcmFormDigitado()) return true;
  const l = rcmLerForm('');
  if (l.erro){ toast('Há um lançamento incompleto no formulário — ' + l.erro); return false; }
  if (!l.saida && !l.tipo.startsWith('CANCELADO') && RC.lancamentos.some(x => x.recibo === l.recibo)){ toast(`O recibo "${l.recibo}" já foi lançado.`); return false; }
  RC.lancamentos.push({ tipo: l.tipo, recibo: l.recibo, descricao: l.descricao, valor: l.valor });
  rcmMarcarSujo();
  ['rcm-valor','rcm-recibo','rcm-outros','rcm-irmao','rcm-descricao'].forEach(id => { const x = el(id); if (x) x.value = ''; });
  rcmRenderLista(); rcmRenderDoc();
  toast('O lançamento digitado foi incluído.');
  return true;
}

window.rcmSalvar = async function(enviar){
  if (!rcmCapturarDigitado()) return;
  const rel = rcmColetar();
  if (!rel.congregacao){ toast('Selecione a congregação do relatório.'); return; }
  if (!rel.data_relatorio){ toast('Informe a data do relatório.'); return; }
  const congFixa = rcCongFixa();
  if (congFixa && rel.congregacao !== congFixa){ toast(`Tesoureiro: relatório só pode ser da congregação ${congFixa}.`); return; }
  if (rcSemanaFechada(rel.ano, rel.mes, rel.semana) && !(typeof sgeEhAdmin === 'function' && sgeEhAdmin())){
    const prox = rcmProximaSemanaAberta(rel.ano, rel.mes, rel.semana);
    toast(prox ? `Semana financeira fechada — a aberta mais próxima é a ${prox}.`
               : 'Semana financeira fechada — todas as semanas deste mês estão fechadas.');
    rcmAvisoSemana(); return;
  }
  /* Trava anti-duplicata: mesma congregação + semana + período já tem relatório? */
  const existente = await rcmExisteSemana(rel);
  if (existente){
    if (existente.status === 'enviado'){
      if (await rcmConfirmar({ titulo:'Semana já enviada', icone:'fa-paper-plane', cor:'#38bdf8', okTexto:'Abrir p/ retificar',
        msg:`A ${rel.semana} de "${rcEsc(rel.congregacao)}" já foi <b>ENVIADA</b> à central.<br>Abrir o relatório para retificação?` })){
        await rcmAbrir(existente.id);
        if (RC.podeEditar) rcmCorrigir();
      }
    } else if (await rcmConfirmar({ titulo:'Rascunho já existe', icone:'fa-pen', cor:'#f59e0b', okTexto:'Abrir rascunho',
        msg:`Já existe um <b>RASCUNHO</b> da ${rel.semana} de "${rcEsc(rel.congregacao)}" (${existente.data_relatorio || 'sem data'}).<br>Abrir para revisar e continuar?` })){
      await rcmAbrir(existente.id);
    }
    return;
  }
  try {
    const res = await api('salvar_relatorio_caixa', { relatorio: rel, autor_nome: sessao()?.usuario?.nome || '' }, sessao()?.token);
    if (!res?.ok) { toast(res?.erro || 'Falha ao salvar.'); return; }
    RC.id = res.id || RC.id;
    RC.status = res.status || RC.status;
    RC.autor = sessao()?.usuario?.nome || RC.autor;
    RC.gravadoEm = new Date().toISOString();
    RC.sujo = false;
    if (enviar){
      if (await rcmEnviarAtual()){ toast('Relatório enviado à central.'); RC.tela = 'central'; }
    } else if (RC.status === 'enviado'){
      toast('Retificação gravada — relatório permanece enviado.');
    } else if (await rcmConfirmar({ titulo:'Rascunho gravado', icone:'fa-cloud-arrow-up', cor:'#8b5cf6', okTexto:'Enviar agora', naoTexto:'Enviar depois',
        msg:'Rascunho gravado na nuvem.<br>Deseja enviar para a central agora?' })){
      if (await rcmEnviarAtual()) toast('Relatório enviado à central.');
    } else {
      toast('Rascunho salvo na nuvem.');
    }
    rcRenderTela();
  } catch(e){ toast(e.message || 'Erro de conexão.'); }
};

/* ---- prévia em formato de documento (mesmo padrão "MOVIMENTO CAIXA" do desktop) ---- */
function rcmDocHtml(){
  const rel = rcmColetar();
  const t = rcmTotais();
  const marca = RC.status === 'enviado' ? 'rcm-m-enviado' : 'rcm-m-rascunho';
  const marcaTxt = RC.status === 'enviado' ? 'ENVIADO' : 'RASCUNHO';
  let rows = '';
  let primSec = true;
  RC_SECOES.forEach(sec => {
    const itens = RC.lancamentos.filter(l => l.tipo === sec.tipo)
      .sort((a,b) => (parseInt(a.recibo)||0) - (parseInt(b.recibo)||0));
    if (!itens.length) return;
    const isSaiSec = sec.tipo.includes('SAIDAS');
    let sub = 0;
    if (!primSec) rows += `<tr class="rcm-sep"><td colspan="4"><i><u>◆</u></i></td></tr>`;
    primSec = false;
    rows += `<tr><td colspan="4" class="rcm-sec">${sec.titulo}</td></tr>`;
    itens.forEach(it => {
      const isSai = it.tipo.includes('SAIDAS');
      sub += it.valor;
      rows += `<tr><td style="text-align:center">${rcEsc(it.recibo)}</td><td>${rcEsc(rcDescricaoDoc(it, sec.titulo))}</td><td style="text-align:right">${isSai ? '' : rcMoeda(it.valor)}</td><td style="text-align:right">${isSai ? rcMoeda(it.valor) : ''}</td></tr>`;
    });
    rows += `<tr><td colspan="2" class="rcm-sub">SUBTOTAL</td><td class="${!isSaiSec ? 'rcm-subv' : ''}" style="text-align:right">${!isSaiSec ? rcMoeda(sub) : ''}</td><td class="${isSaiSec ? 'rcm-subv rcm-subv-sai' : ''}" style="text-align:right">${isSaiSec ? rcMoeda(sub) : ''}</td></tr>`;
  });
  if (!RC.lancamentos.length){
    rows = `<tr><td colspan="4" style="text-align:center;color:#777;font-style:italic">Nenhum lançamento efetuado para este movimento.</td></tr>`;
  }
  const congTxt = rel.congregacao ? ('CONGREGAÇÃO ' + rel.congregacao).toUpperCase() : 'CONGREGAÇÃO';
  return `<div class="rcm-doc">
    <div class="rcm-marca ${marca}"><span>${marcaTxt}</span></div>
    <table class="rcm-main"><thead>
      <tr><th colspan="4" class="rcm-head">
        <div class="rcm-head-top">
          <div class="rcm-timbrado-wrap"><img class="rcm-timbrado" src="icons/cabecalho_ad_brasil.png" alt=""></div>
          <div class="rcm-qr-box"><div id="rcm-qr" title="QR de autenticidade"></div><span class="rcm-qr-key" id="rcm-hash">—</span></div>
        </div>
        <div class="rcm-head-flex">
          <div class="rcm-title">MOVIMENTO CAIXA</div>
          <div class="rcm-meta-box">
            <div class="rcm-meta-item"><div class="rcm-meta-label">DATA</div><div class="rcm-meta-val">${rcEsc(rel.data_relatorio) || '—'}</div></div>
            <div class="rcm-meta-item"><div class="rcm-meta-label">FECHAMENTO</div><div class="rcm-meta-val">${rcEsc(rel.semana)}</div></div>
          </div>
        </div>
        <div class="rcm-cong">${rcEsc(congTxt)}</div>
      </th></tr>
      <tr class="rcm-cols"><th style="width:42px">Nº</th><th style="text-align:left">HISTÓRICO</th><th style="width:82px">ENTRADAS</th><th style="width:82px">SAÍDAS</th></tr>
    </thead><tbody>${rows}</tbody></table>
    <div class="rcm-totais">
      <div style="width:48%">
        <table class="rcm-subt" style="margin-bottom:8px"><tr><th colspan="2">DETALHES DO SALDO (BRUTO)</th></tr>
          <tr><td>TRANSF. BANCÁRIA - TB (PIX)</td><td style="text-align:right;width:70px">${rcMoeda(t.entTB)}</td></tr>
          <tr><td>DINHEIRO</td><td style="text-align:right">${rcMoeda(t.entDin)}</td></tr></table>
        <table class="rcm-subt"><tr><th colspan="2">REPASSE PARA O CAMPO (LÍQUIDO)</th></tr>
          <tr><td style="text-align:center;font-size:7px">DINHEIRO</td><td style="text-align:center;font-size:7px">TRANSFERÊNCIAS</td></tr>
          <tr><td style="text-align:right">${rcMoeda(t.entDin - t.saiDin)}</td><td style="text-align:right">${rcMoeda(t.entTB - t.saiTB)}</td></tr></table>
      </div>
      <div style="width:48%">
        <table class="rcm-subt"><tr><th style="width:50%">TOTAIS</th><td style="text-align:right;width:25%">${rcMoeda(t.ent)}</td><td style="text-align:right;width:25%">${rcMoeda(t.sai)}</td></tr>
          <tr><td colspan="3" class="rcm-saldo">SALDO ATUAL<span style="float:right">${rcMoeda(t.saldo)}</span></td></tr></table>
        <div class="rcm-visto"><div class="rcm-visto-caixa">CAIXA</div><div>VISTO</div></div>
      </div>
    </div>
    <div class="rcm-rodape">SGE • AD BRASIL — RELATÓRIO DE PRESTAÇÃO DE CONTAS GERADO ELETRONICAMENTE</div>
  </div>`;
}

window.rcmRenderDoc = async function(){
  const box = el('rcm-doc');
  if (!box) return;
  const pv = el('rcm-view-previa');
  if (pv && pv.classList.contains('hidden')) return;
  box.innerHTML = rcmDocHtml();
  const rel = rcmColetar();
  const t = rcmTotais();
  const saldoStr = t.saldo.toFixed(2);
  const base = `SGE-CAIXA|${rel.congregacao}|${rel.data_relatorio}|${rel.semana}|${RC.lancamentos.length}|${saldoStr}`;
  const hash = await rcmHashVerificacao(base);
  const hashEl = el('rcm-hash');
  if (hashEl) hashEl.textContent = 'SGE-CX-' + hash;
  const qrEl = el('rcm-qr');
  if (!qrEl) return;
  try {
    if (await sgeQrAguardarLib(15)){
      const params = new URLSearchParams({
        c: rel.congregacao || '', d: rel.data_relatorio || '', s: rel.semana || '',
        a: RC.autor || sessao()?.usuario?.nome || '', g: RC.gravadoEm || '',
        n: String(RC.lancamentos.length), v: saldoStr, h: hash
      });
      qrEl.innerHTML = '';
      const urlRc = `${RC_VERIFICA_URL}?${params.toString()}`;
      if (!sgeQrNoEl(qrEl, urlRc, 52, 256)) {
        new QRCode(qrEl, { text: urlRc, width: 256, height: 256, correctLevel: QRCode.CorrectLevel.H });
        qrEl.querySelectorAll('canvas,img').forEach(n => { n.style.imageRendering = 'pixelated'; });
      }
    } else {
      qrEl.innerHTML = '<div style="font-size:6px;color:#555;max-width:56px;text-align:center;line-height:1.3">QR indisponível offline</div>';
    }
  } catch(e){ /* QR opcional */ }
};

function rcmImgData(src){
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        res({ data: c.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight });
      } catch(e){ res(null); }
    };
    img.onerror = () => res(null);
    img.src = src;
  });
}

/* QR SGE — modulos arredondados, ECC H, bitmap em alta resolucao, quiet zone interna. */
/* Aguarda a lib QRCode (evita corrida com o carregamento do script). */
function sgeQrAguardarLib(tent){
  return new Promise(res => {
    if (typeof QRCode !== 'undefined') return res(true);
    let n = 0;
    (function chk(){ typeof QRCode !== 'undefined' ? res(true) : (++n > (tent || 25) ? res(false) : setTimeout(chk, 80)); })();
  });
}
let _sgeQrLogo = null, _sgeQrLogoOk = false;
try {
  const _li = new Image();
  _li.onload = () => { _sgeQrLogo = _li; _sgeQrLogoOk = true; };
  _li.src = 'icons/logo_ad_brasil.png';
} catch(e){}
function sgeQrLogoPronto(ms){
  if (_sgeQrLogoOk) return Promise.resolve(true);
  const t0 = Date.now(), lim = ms || 1500;
  return new Promise(res => (function chk(){ (_sgeQrLogoOk || Date.now() - t0 > lim) ? res(_sgeQrLogoOk) : setTimeout(chk, 60); })());
}
function _sgeQrRR(ctx, x, y, w, h, r){
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath(); ctx.fill();
}
function sgeQrRender(cv, url, tamBmp){
  try {
    const tmp = document.createElement('div');
    /* ECC H estoura em URLs longas no qrcodejs; cai para Q/M/L (logo só com H). */
    let q = null, nivelQr = '';
    for (const nivel of ['H', 'Q', 'M', 'L']) {
      try { q = new QRCode(tmp, { text: url, correctLevel: QRCode.CorrectLevel[nivel] }); nivelQr = nivel; break; }
      catch(e){ tmp.innerHTML = ''; }
    }
    const mod = q && q._oQRCode && q._oQRCode.modules;
    if (!mod || !mod.length) return false;
    const n = mod.length, borda = 4, box = tamBmp / (n + borda * 2);
    cv.width = cv.height = tamBmp;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, tamBmp, tamBmp);
    const olho = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    ctx.fillStyle = '#111';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++){
      if (!mod[r][c] || olho(r, c)) continue;
      const x = (c + borda) * box, y = (r + borda) * box;
      _sgeQrRR(ctx, x + box * .07, y + box * .07, box * .86, box * .86, box * .38);
    }
    for (const [er, ec] of [[0,0],[0,n-7],[n-7,0]]){
      const x0 = (ec + borda) * box, y0 = (er + borda) * box, s = 7 * box;
      ctx.fillStyle = '#111'; _sgeQrRR(ctx, x0, y0, s, s, box * 1.8);
      ctx.fillStyle = '#fff'; _sgeQrRR(ctx, x0 + box, y0 + box, s - 2*box, s - 2*box, box * 1.2);
      ctx.fillStyle = '#111'; _sgeQrRR(ctx, x0 + 2*box, y0 + 2*box, s - 4*box, s - 4*box, box * .9);
    }
    if (nivelQr === 'H' && _sgeQrLogoOk && _sgeQrLogo){
      const sS = tamBmp * .22, xS = (tamBmp - sS) / 2;
      ctx.fillStyle = '#fff';
      _sgeQrRR(ctx, xS, xS, sS, sS, sS * .22);
      const iw = _sgeQrLogo.naturalWidth, ih = _sgeQrLogo.naturalHeight;
      const li = tamBmp * .16, es = Math.min(li / iw, li / ih);
      ctx.drawImage(_sgeQrLogo, (tamBmp - iw * es) / 2, (tamBmp - ih * es) / 2, iw * es, ih * es);
    }
    return true;
  } catch(e){ return false; }
}
function sgeQrNoEl(el, url, tamCss, tamBmp){
  try {
    const cv = document.createElement('canvas');
    if (!sgeQrRender(cv, url, tamBmp || (tamCss * 4))) return false;
    cv.style.cssText = 'width:' + tamCss + 'px;height:' + tamCss + 'px;image-rendering:pixelated;display:block';
    el.innerHTML = ''; el.appendChild(cv);
    if (!_sgeQrLogoOk) sgeQrLogoPronto(4000).then(ok => { if (ok && cv.isConnected !== false) sgeQrRender(cv, url, tamBmp || (tamCss * 4)); });
    return true;
  } catch(e){ return false; }
}

async function rcmQrDataUrl(texto, tam){
  try {
    if (!await sgeQrAguardarLib(15)) return null;
    const cv0 = document.createElement('canvas');
    await sgeQrLogoPronto(1500);
    if (sgeQrRender(cv0, texto, (tam || 128) * 4)) return cv0.toDataURL('image/png');
    const div = document.createElement('div');
    new QRCode(div, { text: texto, width: (tam || 128) * 4, height: (tam || 128) * 4, correctLevel: QRCode.CorrectLevel.H });
    const cv = div.querySelector('canvas');
    if (cv) return cv.toDataURL('image/png');
    const img = div.querySelector('img');
    return img && String(img.src).startsWith('data:') ? img.src : null;
  } catch(e){ return null; }
}

window.rcmPdf = async function(){
  const JsPDF = window.jspdf && window.jspdf.jsPDF;
  if (!JsPDF){ toast('Biblioteca de PDF não carregada — verifique a conexão.'); return; }
  const rel = rcmColetar();
  const t = rcmTotais();
  const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const ML = 12, CW = 186, CX = ML + CW;
  let y = 10;
  const fitY = need => { if (y + need > 284){ doc.addPage(); y = 12; } };

  // verificação: hash/QR calculados antes do cabeçalho — o QR vai no canto superior direito
  const saldoStr = t.saldo.toFixed(2);
  const base = `SGE-CAIXA|${rel.congregacao}|${rel.data_relatorio}|${rel.semana}|${RC.lancamentos.length}|${saldoStr}`;
  const hash = await rcmHashVerificacao(base);
  let qrSrc = null;
  try {
    const params = new URLSearchParams({
      c: rel.congregacao || '', d: rel.data_relatorio || '', s: rel.semana || '',
      a: RC.autor || sessao()?.usuario?.nome || '', g: RC.gravadoEm || '',
      n: String(RC.lancamentos.length), v: saldoStr, h: hash
    });
    qrSrc = await rcmQrDataUrl(`${RC_VERIFICA_URL}?${params.toString()}`, 128);
  } catch(e){}

  // timbrado à esquerda + QR no canto superior direito (mesmo layout do documento)
  const img = await rcmImgData('icons/cabecalho_ad_brasil.png');
  const qrBoxW = 24, qx = CX - qrBoxW;
  const timbW = CW - qrBoxW;
  let headTopH = 26;
  if (img){
    const h = Math.min(30, img.h * (timbW / img.w));
    try { doc.addImage(img.data, 'PNG', ML, y, timbW, h); } catch(e){}
    headTopH = Math.max(headTopH, h);
  }
  doc.setDrawColor(0); doc.setLineWidth(.3);
  doc.line(qx, y, qx, y + headTopH);
  if (qrSrc){ try { doc.addImage(qrSrc, 'PNG', qx + 1.2, y + (headTopH - 19)/2, 19, 19); } catch(e){} }
  doc.setFont('helvetica','normal'); doc.setFontSize(4.5); doc.setTextColor(120);
  doc.text('SGE-CX-' + hash, qx + qrBoxW - 1.6, y + headTopH - 2, { angle: 90 });
  doc.setTextColor(0);
  y += headTopH + 1;

  // cabeçalho do documento: caixa "MOVIMENTO CAIXA" + caixas DATA/FECHAMENTO (modelo desktop)
  const headH = 11, titleW = 82, metaW = 58;
  doc.setDrawColor(0); doc.setLineWidth(.3); doc.setTextColor(0);
  doc.rect(ML, y, CW, headH);
  doc.setFillColor(230,230,230);
  doc.rect(ML, y, titleW, headH, 'FD');
  doc.setFont('helvetica','bold'); doc.setFontSize(13);
  doc.text('MOVIMENTO CAIXA', ML + titleW/2, y + headH/2 + 1.7, { align:'center' });
  const mx = CX - metaW, mw = metaW/2;
  doc.rect(mx, y, metaW, headH);
  doc.line(mx + mw, y, mx + mw, y + headH);
  [['DATA', rel.data_relatorio || '—'], ['FECHAMENTO', rel.semana || '—']].forEach((it, i) => {
    const cx = mx + mw*i + mw/2;
    doc.setFontSize(5); doc.setTextColor(70);
    doc.text(it[0], cx, y + 3, { align:'center' });
    doc.setFontSize(9); doc.setTextColor(0);
    doc.text(String(it[1]).toUpperCase(), cx, y + headH - 2.6, { align:'center' });
  });
  y += headH;

  // faixa CONGREGAÇÃO
  doc.setFillColor(230,230,230);
  doc.rect(ML, y, CW, 7, 'FD');
  doc.setFont('helvetica','bold'); doc.setFontSize(10); doc.setTextColor(0);
  doc.text(rel.congregacao ? ('CONGREGAÇÃO ' + rel.congregacao).toUpperCase() : 'CONGREGAÇÃO', 105, y + 4.9, { align:'center' });
  y += 7;

  // tabela de lançamentos (4 colunas: Nº + HISTÓRICO + ENTRADAS + SAÍDAS)
  const body = [];
  let primSec = true;
  RC_SECOES.forEach(sec => {
    const itens = RC.lancamentos.filter(l => l.tipo === sec.tipo)
      .sort((a,b) => (parseInt(a.recibo)||0) - (parseInt(b.recibo)||0));
    if (!itens.length) return;
    if (!primSec) body.push([{ content: '', colSpan: 4, _sep: true, styles: { minCellHeight: 4.5, cellPadding: 0, lineWidth: 0, fillColor: [255,255,255] } }]);
    primSec = false;
    const isSaiSec = sec.tipo.includes('SAIDAS');
    let sub = 0;
    body.push([{ content: sec.titulo, colSpan: 4, styles: { halign: 'center', fontStyle: 'bold', fillColor: [217,223,231], textColor: [31,41,55] } }]);
    itens.forEach(it => {
      const isSai = it.tipo.includes('SAIDAS');
      sub += it.valor;
      body.push([it.recibo || '', rcDescricaoDoc(it, sec.titulo),
        isSai ? '' : rcMoeda(it.valor), isSai ? rcMoeda(it.valor) : '']);
    });
    body.push([{ content: 'SUBTOTAL', colSpan: 2, styles: { halign: 'right', fontStyle: 'bold', fontSize: 6.5, textColor: [85,85,85], fillColor: [247,247,247] } },
      { content: isSaiSec ? '' : rcMoeda(sub), styles: { halign: 'right', fontStyle: 'bold', fillColor: isSaiSec ? [255,255,255] : [255,224,138], textColor: isSaiSec ? 0 : [113,63,18] } },
      { content: isSaiSec ? rcMoeda(sub) : '', styles: { halign: 'right', fontStyle: 'bold', fillColor: isSaiSec ? [254,202,202] : [255,255,255], textColor: isSaiSec ? [127,29,29] : 0 } }]);
  });
  if (!body.length) body.push([{ content: 'Nenhum lançamento efetuado para este movimento.', colSpan: 4, styles: { halign: 'center', fontStyle: 'italic', textColor: [120,120,120] } }]);
  doc.autoTable({
    startY: y,
    head: [['Nº', 'HISTÓRICO', 'ENTRADAS', 'SAÍDAS']],
    body, theme: 'grid',
    headStyles: { fillColor: [230,230,230], textColor: 0, fontSize: 7.5, halign: 'center', fontStyle: 'bold', cellPadding: 1.5 },
    styles: { fontSize: 8, textColor: 0, lineColor: 0, lineWidth: .25, cellPadding: { top: 1.4, bottom: 1.4, left: 1.6, right: 1.6 }, minCellHeight: 5 },
    columnStyles: { 0: { cellWidth: 14, halign: 'center' }, 2: { cellWidth: 26, halign: 'right' }, 3: { cellWidth: 26, halign: 'right' } },
    margin: { left: ML, right: ML },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.cell.raw && data.cell.raw._sep) {
        const c = data.cell, midY = c.y + c.height / 2, midX = c.x + c.width / 2;
        doc.setDrawColor(158,158,158); doc.setLineWidth(0.35);
        doc.line(c.x + 3, midY, midX - 2.3, midY);
        doc.line(midX + 2.3, midY, c.x + c.width - 3, midY);
        doc.setFillColor(140,140,140);
        doc.triangle(midX, midY - 0.85, midX - 0.85, midY, midX + 0.85, midY, 'F');
        doc.triangle(midX - 0.85, midY, midX + 0.85, midY, midX, midY + 0.85, 'F');
      }
    },
  });
  y = doc.lastAutoTable.finalY;

  // bloco de totais em duas colunas + caixas de visto (modelo desktop)
  fitY(50);
  const yTot = y + 2.5, colW = (CW - 8)/2, colRX = ML + colW + 8;
  doc.autoTable({
    startY: yTot, theme: 'grid', tableWidth: colW,
    head: [[{ content: 'DETALHES DO SALDO (BRUTO)', colSpan: 2, styles: { halign: 'center' } }]],
    body: [['TRANSF. BANCÁRIA - TB (PIX)', rcMoeda(t.entTB)], ['DINHEIRO', rcMoeda(t.entDin)]],
    headStyles: { fillColor: [230,230,230], textColor: 0, fontSize: 7.5, fontStyle: 'bold' },
    styles: { fontSize: 7.5, textColor: 0, lineColor: 0, lineWidth: .25, cellPadding: 1.4 },
    columnStyles: { 1: { halign: 'right', cellWidth: 24 } },
    margin: { left: ML },
  });
  const yDet = doc.lastAutoTable.finalY;
  doc.autoTable({
    startY: yDet + 2.5, theme: 'grid', tableWidth: colW,
    head: [[{ content: 'REPASSE PARA O CAMPO (LÍQUIDO)', colSpan: 2, styles: { halign: 'center' } }]],
    body: [[{ content: 'DINHEIRO', styles: { halign: 'center', fontSize: 6.5 } }, { content: 'TRANSFERÊNCIAS', styles: { halign: 'center', fontSize: 6.5 } }],
           [rcMoeda(t.entDin - t.saiDin), rcMoeda(t.entTB - t.saiTB)]],
    headStyles: { fillColor: [230,230,230], textColor: 0, fontSize: 7.5, fontStyle: 'bold' },
    styles: { fontSize: 7.5, textColor: 0, lineColor: 0, lineWidth: .25, halign: 'right', cellPadding: 1.4 },
    margin: { left: ML },
  });
  const yRep = doc.lastAutoTable.finalY;
  doc.autoTable({
    startY: yTot, theme: 'grid', tableWidth: colW,
    body: [[{ content: 'TOTAIS', styles: { fontStyle: 'bold', fillColor: [230,230,230], halign: 'center' } },
            { content: rcMoeda(t.ent), styles: { halign: 'right' } },
            { content: rcMoeda(t.sai), styles: { halign: 'right' } }],
           [{ content: 'SALDO ATUAL', styles: { fontStyle: 'bold', fillColor: [230,230,230] } },
            { content: rcMoeda(t.saldo), colSpan: 2, styles: { halign: 'right', fontStyle: 'bold', fillColor: [230,230,230] } }]],
    styles: { fontSize: 7.5, textColor: 0, lineColor: 0, lineWidth: .25, cellPadding: 1.4 },
    columnStyles: { 0: { cellWidth: colW*0.5 }, 1: { cellWidth: colW*0.25 }, 2: { cellWidth: colW*0.25 } },
    margin: { left: colRX },
  });
  const yTotR = doc.lastAutoTable.finalY;

  // caixas de assinatura CAIXA/VISTO — caixas com borda, não linhas soltas
  const sigH = 13, sigY = yTotR + 2.5;
  doc.setDrawColor(0); doc.setLineWidth(.3);
  doc.rect(colRX, sigY, colW, sigH*2);
  doc.line(colRX, sigY + sigH, colRX + colW, sigY + sigH);
  doc.setFont('helvetica','bold'); doc.setFontSize(6.5); doc.setTextColor(0);
  doc.text('CAIXA', colRX + 2, sigY + 3);
  doc.text('VISTO', colRX + 2, sigY + sigH + 3);
  doc.setLineWidth(.2);
  doc.line(colRX + 3, sigY + sigH - 2.5, colRX + colW - 3, sigY + sigH - 2.5);
  doc.line(colRX + 3, sigY + sigH*2 - 2.5, colRX + colW - 3, sigY + sigH*2 - 2.5);
  y = Math.max(yRep, sigY + sigH*2) + 3;
  doc.setLineWidth(.3);
  doc.rect(ML, yTot - 2, CW, y - yTot - 1);

  // rodapé
  fitY(8);
  doc.setFillColor(247,247,247); doc.setDrawColor(0); doc.setLineWidth(.3);
  doc.rect(ML, y, CW, 6, 'FD');
  doc.setFont('helvetica','normal'); doc.setFontSize(5.5); doc.setTextColor(85);
  doc.text('SGE • AD BRASIL — RELATÓRIO DE PRESTAÇÃO DE CONTAS GERADO ELETRONICAMENTE', 105, y + 4.1, { align:'center' });

  // marca d'água do status em todas as páginas
  try {
    const marcaTxt = RC.status === 'enviado' ? 'ENVIADO' : 'RASCUNHO';
    const gs = new doc.GState({ opacity: 0.10 });
    const total = doc.getNumberOfPages();
    for (let p = 1; p <= total; p++){
      doc.setPage(p);
      doc.saveGraphicsState();
      doc.setGState(gs);
      if (RC.status === 'enviado') doc.setTextColor(16,110,60); else doc.setTextColor(120,120,120);
      doc.setFont('helvetica','bold'); doc.setFontSize(58);
      doc.text(marcaTxt, 105, 165, { align:'center', angle: -28 });
      doc.restoreGraphicsState();
    }
    doc.setPage(total);
  } catch(e){}

  const nome = [rel.congregacao, rel.semana, rel.data_relatorio].filter(Boolean).join('_').replace(/[\/\\:*?"<>|]/g, '-').replace(/\s+/g, '_');
  doc.save('MOVIMENTO_CAIXA' + (nome ? '_' + nome : '') + '.pdf');
};

window.rcmCentral = async function(){
  const box = el('rcm-central'); if (!box) return;
  box.innerHTML = '<div class="flex items-center justify-center gap-2 py-4 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando…</div>';
  try {
    const res = await api('listar_relatorios_caixa', null, sessao()?.token);
    RC.centralLista = res?.relatorios || [];
    if (res?.bloqueios) RC.bloqueios = res.bloqueios;
    try {
      const lx = await api('listar_lixeira_relatorios_caixa', null, sessao()?.token);
      RC.lixeiraLista = lx?.relatorios || [];
    } catch(e2){ RC.lixeiraLista = []; }
    rcmCentralRender();
  } catch(e){ box.innerHTML = `<p class="text-[11px] py-3 text-center" style="color:#f87171">${rcEsc(e.message || 'Falha ao carregar.')}</p>`; }
};

window.rcmCentralFiltro = function(f){ RC.centralFiltro = f; rcmCentralRender(); };

/* Navegação de mês no título da Central — ◀ ▶ */
window.rcmMesNav = function(d){
  const hoje = new Date();
  if (!RC.centralMes){ RC.centralMes = hoje.getMonth() + 1; RC.centralAno = hoje.getFullYear(); }
  let m = RC.centralMes + d, a = RC.centralAno;
  if (m < 1){ m = 12; a--; } if (m > 12){ m = 1; a++; }
  RC.centralMes = m; RC.centralAno = a;
  const lbl = el('rcm-mes-central'); if (lbl) lbl.textContent = `${MESES_ORD[m - 1]}/${a}`;
  rcmCentralRender();
};

/* Menu ⋯ da Central: Atualizar / Configurar ciclo (só admin) / Ajuda */
window.rcmMenuToggle = function(){ const m = el('rcm-menu'); if (m) m.classList.toggle('hidden'); };

/* Configurar ciclo a partir da Central — mesmo sheet da Prestação,
   mas amarrado ao mês em exibição na Central. */
window.rcmConfigCiclo = function(){
  if (!(typeof SGEG !== 'undefined' && SGEG.cicloPodeGravar && SGEG.cicloPodeGravar())){ toast('Apenas administrador configura o ciclo.'); return; }
  const hoje = new Date();
  const mesTxt = MESES_ORD[(RC.centralMes || hoje.getMonth() + 1) - 1];
  const anoTxt = String(RC.centralAno || hoje.getFullYear());
  const ciclo = SGEG.obterCiclo(anoTxt, mesTxt);
  const old = el('rc-ciclo-sheet'); if (old) old.remove();
  const sh = document.createElement('div');
  sh.id = 'rc-ciclo-sheet';
  sh.className = 'fixed inset-0 z-[97]';
  sh.style.background = 'rgba(2,6,23,.8)';
  const optFech = (n, sel) => Array.from({ length: n }, (_, i) => i + 1)
    .map(x => `<option value="${x}" ${x === Math.min(sel, n) ? 'selected' : ''}>${x}ª Semana</option>`).join('');
  const btnTotal = v => `<button data-v="${v}" onclick="rcmCicloEscolher(${v})" class="flex-1 py-2.5 rounded-xl border text-[11px] font-bold cursor-pointer" style="border-color:${ciclo.total_semanas === v ? '#10b981' : 'var(--border-color)'};background:${ciclo.total_semanas === v ? 'rgba(16,185,129,.12)' : 'var(--bg-input)'};color:${ciclo.total_semanas === v ? '#10b981' : 'var(--text-muted)'}">${v} semanas</button>`;
  sh.innerHTML = `
    <div class="absolute inset-x-0 bottom-0 rounded-t-3xl p-5 space-y-3" style="background:var(--bg-card);border:1px solid var(--border-color)">
      <div class="flex items-center gap-2"><p class="font-bold text-sm flex-1"><i class="fa-solid fa-calendar-week text-emerald-400 mr-1.5"></i>Ciclo financeiro do mês</p>
      <button onclick="document.getElementById('rc-ciclo-sheet').remove()" class="opacity-60 cursor-pointer"><i class="fa-solid fa-xmark"></i></button></div>
      <p class="text-[10px] opacity-60">${mesTxt}/${anoTxt} — vale no desktop e no mobile (sincronizado pela nuvem).</p>
      <p class="text-[10px] font-bold uppercase opacity-60">Quantidade de semanas</p>
      <div class="flex gap-2" id="rc-ciclo-totais">${btnTotal(4)}${btnTotal(5)}</div>
      <p class="text-[10px] font-bold uppercase opacity-60">Semana de fechamento das congregações mensais</p>
      <select id="rc-ciclo-fech" class="w-full px-3 py-2.5 rounded-xl border text-xs font-bold" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${optFech(ciclo.total_semanas, ciclo.semana_fechamento)}</select>
      <p class="text-[9px] opacity-50 leading-relaxed">Se o mês já tiver lançamentos na 5ª semana, não é possível voltar para 4 — remova ou realoque os lançamentos antes.</p>
      <button id="rc-ciclo-salvar" onclick="rcmSalvarCiclo()" class="w-full py-3 rounded-xl bg-emerald-600 text-white font-bold text-xs cursor-pointer"><i class="fa-solid fa-check mr-1"></i>Salvar ciclo</button>
    </div>`;
  sh.addEventListener('click', e => { if (e.target === sh) sh.remove(); });
  document.body.appendChild(sh);
  window._rcCicloTotal = ciclo.total_semanas;
  window._rcCicloMes = mesTxt; window._rcCicloAno = anoTxt;
};
window.rcmCicloEscolher = function(v){
  window._rcCicloTotal = v;
  const wrap = el('rc-ciclo-totais'); if (!wrap) return;
  wrap.querySelectorAll('button').forEach(b => {
    const ativo = Number(b.dataset.v) === v;
    b.style.borderColor = ativo ? '#10b981' : 'var(--border-color)';
    b.style.background = ativo ? 'rgba(16,185,129,.12)' : 'var(--bg-input)';
    b.style.color = ativo ? '#10b981' : 'var(--text-muted)';
  });
  const sel = el('rc-ciclo-fech'); if (!sel) return;
  const atual = Math.min(Number(sel.value || v), v);
  sel.innerHTML = Array.from({ length: v }, (_, i) => i + 1)
    .map(x => `<option value="${x}" ${x === atual ? 'selected' : ''}>${x}ª Semana</option>`).join('');
};
window.rcmSalvarCiclo = async function(){
  const total = window._rcCicloTotal || 4;
  const fech = Number(el('rc-ciclo-fech')?.value || total);
  const btn = el('rc-ciclo-salvar'); if (btn) btn.disabled = true;
  try {
    const c = await SGEG.salvarCiclo(window._rcCicloAno, window._rcCicloMes, total, fech);
    toast(`${window._rcCicloMes}/${window._rcCicloAno}: ciclo de ${c.total_semanas} semanas salvo.`);
    el('rc-ciclo-sheet')?.remove();
  } catch(e){
    toast(e.message || 'Falha ao salvar o ciclo.');
    if (btn) btn.disabled = false;
  }
};

/* Confirmação de ação sensível COM SENHA — reautentica o usuário logado
   via api('login') (mesmo motor da reabertura de semanas). */
window.rcmConfirmarSenha = function(o){
  return new Promise(resolve => {
    el('rcm-senha')?.remove();
    const cor = o.cor || '#ef4444';
    document.body.insertAdjacentHTML('beforeend', `
      <div id="rcm-senha" class="fixed inset-0 z-[99] flex items-center justify-center p-5" style="background:rgba(0,0,0,.6);backdrop-filter:blur(3px)">
        <div class="w-full max-w-sm rounded-2xl p-4 space-y-3" style="background:var(--bg-card);border:1px solid var(--border-color);box-shadow:0 24px 60px rgba(0,0,0,.45)">
          <div class="flex items-center gap-2.5">
            <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background:${cor}22;color:${cor}"><i class="fa-solid ${o.icone || 'fa-key'}"></i></span>
            <p class="text-[12px] font-extrabold">${o.titulo || 'Confirmar'}</p>
          </div>
          <p class="text-[11px] leading-relaxed" style="color:var(--text-muted)">${o.msg || ''}</p>
          <input id="rcm-sn-input" type="password" placeholder="Sua senha" autocomplete="off" class="w-full px-3 py-2.5 rounded-xl border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          <p id="rcm-sn-erro" class="hidden text-[10px] font-bold" style="color:#f87171"></p>
          <div class="grid grid-cols-2 gap-2 pt-1">
            <button id="rcm-sn-nao" class="py-2.5 rounded-xl text-[11px] font-bold cursor-pointer border" style="border-color:var(--border-color);color:var(--text-muted)">Cancelar</button>
            <button id="rcm-sn-sim" class="py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:${cor}">${o.okTexto || 'Confirmar'}</button>
          </div>
        </div>
      </div>`);
    const inp = el('rcm-sn-input'), erro = el('rcm-sn-erro'), btn = el('rcm-sn-sim');
    const fim = v => { el('rcm-senha')?.remove(); resolve(v); };
    el('rcm-sn-nao').onclick = () => fim(false);
    el('rcm-senha').addEventListener('click', e => { if (e.target.id === 'rcm-senha') fim(false); });
    inp.onkeydown = e => { if (e.key === 'Enter') btn.click(); };
    btn.onclick = async () => {
      const senha = inp.value || '';
      if (!senha){ erro.textContent = 'Informe sua senha.'; erro.classList.remove('hidden'); return; }
      btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>';
      try {
        const rl = await api('login', {
          cpf: sessao()?.usuario?.cpf, senha,
          device_id: typeof sgeDeviceId === 'function' ? sgeDeviceId() : '',
          plataforma: typeof sgePlataforma === 'function' ? sgePlataforma() : 'PWA',
        }, sessao()?.token);
        if (rl?.erro || rl?.ok === false) throw new Error(rl.erro || 'Senha inválida.');
        fim(true);
      } catch(e){
        erro.textContent = e.message || 'Senha inválida.'; erro.classList.remove('hidden');
        btn.disabled = false; btn.textContent = o.okTexto || 'Confirmar';
      }
    };
    setTimeout(() => inp.focus(), 80);
  });
};

window.rcmCentralRender = function(){
  const box = el('rcm-central'); if (!box) return;
  /* Filtro de mês — a navegação ◀ ▶ do título restringe a listagem
     (client-side sobre os campos mes/ano já devolvidos pela API). */
  const mNav = RC.centralMes ? { mes: MESES_ORD[RC.centralMes - 1], ano: String(RC.centralAno) } : null;
  const _noMes = r => !mNav || (String(r.mes || '') === mNav.mes && String(r.ano || '') === mNav.ano);
  const lista = (RC.centralLista || []).filter(_noMes);
  const f = RC.centralFiltro || 'todos';
  const nEnv = lista.filter(r => r.status === 'enviado').length;
  const chips = el('rcm-central-chips');
  if (chips){
    const mk = (id, rot) => `<button onclick="rcmCentralFiltro('${id}')" class="px-2.5 py-1 rounded-full text-[9px] font-extrabold cursor-pointer" style="${f === id ? 'background:linear-gradient(135deg,var(--color-primary-hover),var(--color-primary));color:#fff;border:1px solid transparent' : 'background:var(--bg-input);color:var(--text-muted);border:1px solid var(--border-color)'}">${rot}</button>`;
    chips.innerHTML = mk('todos', `Todos ${lista.length}`) + mk('enviado', `Enviados ${nEnv}`) + mk('rascunho', `Rascunhos ${lista.length - nEnv}`) + mk('lixeira', `<i class="fa-solid fa-trash-can mr-0.5"></i>Lixeira ${(RC.lixeiraLista || []).filter(_noMes).length}`);
  }
  /* Busca tolerante a acentos/caso: "filadelfia" acha "Filadélfia". */
  const _normB = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const busca = _normB(RC.centralBusca).trim();
  const _casaBusca = r => !busca || _normB(r.congregacao).includes(busca) || _normB(r.autor_nome).includes(busca);
  /* Separador de grupo por mês — deixa a lista organizada por período
     (funciona também quando o mês navegado muda). */
  const _ordMes = r => { const i = MESES_ORD.indexOf(String(r.mes || '')); return i < 0 ? '9999-99' : String(r.ano).padStart(4, '0') + '-' + String(i + 1).padStart(2, '0'); };
  const _sepMes = (rotulo) => `<div class="flex items-center gap-2 pt-2 pb-1"><div class="h-px flex-1" style="background:var(--border-color)"></div><span class="text-[8.5px] font-extrabold uppercase tracking-wide" style="color:var(--text-muted)">${rotulo}</span><div class="h-px flex-1" style="background:var(--border-color)"></div></div>`;
  const _comSeparador = (itens, mkItem) => {
    const grupos = {};
    itens.forEach(r => { const k = _ordMes(r); (grupos[k] = grupos[k] || []).push(r); });
    return Object.keys(grupos).sort((a, b) => b.localeCompare(a)).map(k => {
      const g = grupos[k];
      return _sepMes(`${rcEsc(g[0].mes || '?')} ${rcEsc(String(g[0].ano || ''))} · ${g.length} relatório${g.length > 1 ? 's' : ''}`) + g.map(mkItem).join('');
    }).join('');
  };

  /* Ordem canônica: dentro do mês, grupos por semana — a mais recente no
     topo (5ª, 4ª, ...), congregações em ordem alfabética dentro da semana. */
  const _sepNivel = (rot, cor) => `<div class="flex items-center gap-2 pt-2.5 pb-1"><span class="text-[9px] font-extrabold uppercase tracking-wide shrink-0" style="color:${cor}">${rot}</span><div class="h-px flex-1" style="background:var(--border-color)"></div></div>`;
  const _numSem = s => { const m = /(\d+)/.exec(String(s || '')); return m ? +m[1] : 99; };
  const _comSeparadorDuplo = (itens, mkItem) => {
    const porMes = {};
    itens.forEach(r => { const k = _ordMes(r); (porMes[k] = porMes[k] || []).push(r); });
    return Object.keys(porMes).sort((a, b) => b.localeCompare(a)).map(k => {
      const g = porMes[k];
      const porSem = {};
      g.forEach(r => { const s = String(r.semana || ''); (porSem[s] = porSem[s] || []).push(r); });
      const sems = Object.keys(porSem).sort((a, b) => _numSem(b) - _numSem(a));
      const idxCong = r => (window.SGEG && typeof SGEG.ordemCongregacaoIdxG === 'function'
        ? SGEG.ordemCongregacaoIdxG(r.congregacao, r.conselho)
        : 9999);
      const blocosSem = sems.map(s => {
        const linhas = porSem[s].sort((a, b) => idxCong(a) - idxCong(b) || String(a.congregacao || '').localeCompare(String(b.congregacao || ''), 'pt-BR'));
        return _sepNivel(rcEsc(s || '?'), 'var(--color-primary)') + linhas.map(mkItem).join('');
      }).join('');
      return _sepMes(`${rcEsc(g[0].mes || '?')} ${rcEsc(String(g[0].ano || ''))} · ${g.length} relatório${g.length > 1 ? 's' : ''}`) + blocosSem;
    }).join('');
  };

  if (f === 'lixeira'){
    const lix = (RC.lixeiraLista || []).filter(_noMes).filter(_casaBusca);
    if (!lix.length){ box.innerHTML = '<p class="text-[11px] opacity-50 py-3 text-center">Lixeira vazia — nada excluído.</p>'; return; }
    const meuCpfL = String(sessao()?.usuario?.cpf || '').replace(/\D/g,'');
    const adminL = rcEhAdmin();
    box.innerHTML = _comSeparador(lix, r => {
        const podeL = String(r.autor_cpf || '').replace(/\D/g,'') === meuCpfL || adminL || rcEhDaMinhaCong(r);
        const dtEx = r.excluido_em ? new Date(r.excluido_em).toLocaleString('pt-BR', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '';
        return `
        <div class="flex items-center gap-2 py-2 border-b" style="border-color:var(--border-color);opacity:.85">
          <div class="flex-1 min-w-0">
            <p class="text-[11px] font-bold truncate" style="text-decoration:line-through;opacity:.75">${rcEsc(r.congregacao || '—')}</p>
            <p class="text-[9px] opacity-55">${rcEsc(r.semana || '')} • ${rcEsc(r.mes || '')}/${rcEsc(r.ano || '')} • ${rcEsc(r.data_relatorio || '')} • ${rcEsc(r.autor_nome || '')}${dtEx ? ' • excluído ' + dtEx : ''}</p>
          </div>
          <span class="text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded-full shrink-0" style="background:rgba(239,68,68,.14);color:#f87171"><i class="fa-solid fa-trash-can mr-0.5"></i>excluído</span>
          ${podeL ? `<button onclick="rcmRestaurar('${r.id}')" class="w-7 h-7 rounded-lg text-[10px] cursor-pointer shrink-0" style="background:var(--bg-input);color:#34d399" title="Restaurar"><i class="fa-solid fa-rotate-left"></i></button>` : ''}
        </div>`;
      });
    return;
  }
  const fil = lista.filter(r => (f === 'todos' || r.status === f) && _casaBusca(r));
  if (!fil.length){ box.innerHTML = '<p class="text-[11px] opacity-50 py-3 text-center">Nenhum relatório neste filtro.</p>'; return; }
  const meuCpf = String(sessao()?.usuario?.cpf || '').replace(/\D/g,'');
  const admin = rcEhAdmin();
  box.innerHTML = _comSeparadorDuplo(fil, r => {
      const pode = String(r.autor_cpf || '').replace(/\D/g,'') === meuCpf || admin || rcEhDaMinhaCong(r);
      const enviado = r.status === 'enviado';
      const badgeItem = enviado
        ? '<span class="text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded-full shrink-0" style="background:rgba(16,185,129,.15);color:#10b981"><i class="fa-solid fa-circle-check mr-0.5"></i>enviado</span>'
        : '<span class="text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded-full shrink-0" style="background:rgba(245,158,11,.15);color:#f59e0b"><i class="fa-solid fa-circle-exclamation mr-0.5"></i>rascunho</span>';
      const aberto = String(r.id) === String(RC.id || '');
      return `
      <div class="flex items-center gap-2 py-2 border-b cursor-pointer" style="border-color:var(--border-color);${aberto ? 'background:var(--color-primary-light);border-left:3px solid var(--color-primary);padding-left:7px;border-radius:0 10px 10px 0' : ''}" onclick="rcmAbrir('${r.id}')" title="Toque para ${enviado ? 'visualizar' : 'continuar a edição'}">
        <div class="flex-1 min-w-0">
          <p class="text-[11px] font-bold truncate">${rcEsc(r.congregacao || '—')}</p>
          <p class="text-[9px] opacity-55">${rcEsc(r.semana || '')} • ${rcEsc(r.mes || '')}/${rcEsc(r.ano || '')} • ${rcEsc(r.data_relatorio || '')} • ${rcEsc(r.autor_nome || '')}</p>
        </div>
        ${aberto ? '<span class="text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded-full shrink-0" style="background:var(--color-primary);color:var(--text-inverse)">aberto</span>' : ''}
        ${badgeItem}
        ${pode && !enviado ? `<button onclick="event.stopPropagation();rcmEnviarItem('${r.id}')" class="w-7 h-7 rounded-lg text-[10px] cursor-pointer shrink-0" style="background:var(--bg-input);color:#8b5cf6" title="Enviar à central"><i class="fa-solid fa-paper-plane"></i></button>` : ''}
        <button onclick="event.stopPropagation();rcmAbrir('${r.id}')" class="w-7 h-7 rounded-lg text-[10px] cursor-pointer shrink-0" style="background:var(--bg-input);color:${enviado ? '#38bdf8' : 'var(--color-primary)'}" title="${enviado ? 'Visualizar' : 'Continuar edição'}"><i class="fa-solid ${enviado ? 'fa-eye' : 'fa-pen-to-square'}"></i></button>
        ${pode && enviado ? `<button onclick="event.stopPropagation();rcmRetificar('${r.id}')" class="w-7 h-7 rounded-lg text-[10px] cursor-pointer shrink-0" style="background:var(--bg-input);color:#ea580c" title="Retificar relatório enviado"><i class="fa-solid fa-screwdriver-wrench"></i></button>` : ''}
        ${pode ? `<button onclick="event.stopPropagation();rcmExcluir('${r.id}')" class="w-7 h-7 rounded-lg text-[10px] cursor-pointer shrink-0" style="background:var(--bg-input);color:#f87171" title="Excluir"><i class="fa-solid fa-trash"></i></button>` : ''}
      </div>`;
    });
};

window.rcmAbrir = async function(id){
  try {
    let r = null;
    try {
      const res0 = await api('obter_relatorio_caixa', { id }, sessao()?.token);
      if (res0?.ok && res0.relatorio) r = res0.relatorio;
    } catch(e2){}
    if (!r){
      const res = await api('listar_relatorios_caixa', { completo: true }, sessao()?.token);
      r = (res?.relatorios || []).find(x => String(x.id) === String(id));
    }
    if (!r){ toast('Relatório não encontrado.'); return; }
    RC.id = r.id;
    RC.lancamentos = Array.isArray(r.lancamentos) ? r.lancamentos : [];
    RC.status = r.status || 'rascunho';
    RC.autor = r.autor_nome || '';
    RC.gravadoEm = r.enviado_em || r.atualizado_em || '';
    RC.meta = { congregacao: r.congregacao || '', conselho: r.conselho || '', data: r.data_relatorio || '', semana: r.semana || '2ª Semana' };
    RC.periodoGrid = (r.ano && r.mes) ? { ano: String(r.ano), mes: r.mes } : null;
    F.rcCongregacao = r.congregacao || '';
    F.rcData = r.data_relatorio || '';
    F.rcSemana = r.semana || '2ª Semana';
    // Autor ou admin pode corrigir; relatório de terceiro (não-admin) é sempre somente leitura
    const meuCpf = String(sessao()?.usuario?.cpf || '').replace(/\D/g,'');
    const autorCpf = String(r.autor_cpf || '').replace(/\D/g,'');
    RC.podeEditar = (autorCpf && autorCpf === meuCpf) || rcEhAdmin() || rcEhDaMinhaCong(r);
    RC.somenteLeitura = !RC.podeEditar || RC.status === 'enviado';
    RC.modo = RC.somenteLeitura ? 'previa' : 'editar';
    RC.sujo = false;
    RC.tela = 'form';
    rcRenderTela();
    const alvo = el(RC.somenteLeitura ? 'rcm-view-previa' : 'rcm-card-ident');
    if (alvo) setTimeout(() => alvo.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    toast(RC.somenteLeitura ? 'Relatório aberto para visualização.' : 'Rascunho carregado — continue a edição abaixo.');
  } catch(e){ toast(e.message || 'Erro ao abrir.'); }
};

/* Envio rápido de rascunho direto da central. */
window.rcmEnviarItem = async function(id){
  const _r = (RC.centralLista || []).find(x => String(x.id) === String(id));
  if (_r && rcSemanaFechada(_r.ano, _r.mes, _r.semana) && !(typeof sgeEhAdmin === 'function' && sgeEhAdmin())){ toast('Semana financeira fechada — tente a semana seguinte.'); return; }
  if (!await rcmConfirmar({ titulo:'Enviar relatório', icone:'fa-paper-plane', cor:'#8b5cf6', okTexto:'Enviar',
      msg:'Enviar este relatório para a central?' })) return;
  try {
    const res = await api('enviar_relatorio_caixa', { id }, sessao()?.token);
    if (!res?.ok){ toast(res?.erro || 'Falha ao enviar.'); return; }
    toast('Relatório enviado à central.');
    if (String(RC.id) === String(id)){ RC.status = 'enviado'; rcRenderTela(); }
    else rcmCentral();
  } catch(e){ toast(e.message || 'Erro de conexão.'); }
};

/* Confirmação elegante no tema do app (substitui a caixa nativa do navegador). */
window.rcmConfirmar = function(o){
  return new Promise(resolve => {
    el('rcm-confirm')?.remove();
    const cor = o.cor || '#8b5cf6';
    document.body.insertAdjacentHTML('beforeend', `
      <div id="rcm-confirm" class="fixed inset-0 z-[99] flex items-center justify-center p-5" style="background:rgba(0,0,0,.6);backdrop-filter:blur(3px)">
        <div class="w-full max-w-sm rounded-2xl p-4 space-y-3" style="background:var(--bg-card);border:1px solid var(--border-color);box-shadow:0 24px 60px rgba(0,0,0,.45)">
          <div class="flex items-center gap-2.5">
            <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background:${cor}22;color:${cor}"><i class="fa-solid ${o.icone || 'fa-circle-question'}"></i></span>
            <p class="text-[12px] font-extrabold">${o.titulo || 'Confirmar'}</p>
          </div>
          <p class="text-[11px] leading-relaxed" style="color:var(--text-muted)">${o.msg || ''}</p>
          <div class="grid grid-cols-2 gap-2 pt-1">
            <button id="rcm-cf-nao" class="py-2.5 rounded-xl text-[11px] font-bold cursor-pointer border" style="border-color:var(--border-color);color:var(--text-muted)">${o.naoTexto || 'Cancelar'}</button>
            <button id="rcm-cf-sim" class="py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:${cor}">${o.okTexto || 'Confirmar'}</button>
          </div>
        </div>
      </div>`);
    const fim = v => { el('rcm-confirm')?.remove(); resolve(v); };
    el('rcm-cf-sim').onclick = () => fim(true);
    el('rcm-cf-nao').onclick = () => fim(false);
    el('rcm-confirm').addEventListener('click', e => { if (e.target.id === 'rcm-confirm') fim(false); });
  });
};

/* Confirmação de recarga/fechamento com a lista do que será perdido —
   chamada pelo portão global sgeSolicitarRecarga() (pull-to-refresh do app,
   toast de nova versão, botão "Atualizar agora"). */
window.rcmConfirmarPerdaEdicao = function(acao){
  const itens = RC.lancamentos || [];
  const total = itens.reduce((s, l) => s + (Number(l.valor) || 0), 0);
  const cong = String(el('rcm-congregacao')?.value || RC.meta?.congregacao || '').trim();
  const sem  = String(el('rcm-semana')?.value || RC.meta?.semana || '').trim();
  const data = String(el('rcm-data')?.value || RC.meta?.data || '').trim();
  const linhas = itens.slice(0, 8).map(l =>
    `<div class="flex items-center gap-2 py-1" style="border-bottom:1px solid var(--border-color)">
       <i class="fa-solid fa-receipt text-[9px] shrink-0" style="color:var(--text-muted)"></i>
       <span class="flex-1 min-w-0 truncate text-[10px]">${rcEsc(l.descricao || l.tipo)}${l.recibo ? ` <span class="opacity-50">· nº ${rcEsc(l.recibo)}</span>` : ''}</span>
       <b class="text-[10px] shrink-0" style="color:var(--text-main)">${rcMoeda(l.valor)}</b>
     </div>`).join('');
  const mais = itens.length > 8 ? `<p class="text-[9px] text-center pt-1" style="color:var(--text-muted)">…e mais ${itens.length - 8} lançamento(s)</p>` : '';
  el('rcm-perda')?.remove();
  document.body.insertAdjacentHTML('beforeend', `
    <div id="rcm-perda" class="fixed inset-0 z-[99] flex items-center justify-center p-5" style="background:rgba(0,0,0,.65);backdrop-filter:blur(3px)">
      <div class="w-full max-w-sm rounded-2xl p-4 space-y-3" style="background:var(--bg-card);border:1px solid var(--border-color);box-shadow:0 24px 60px rgba(0,0,0,.5)">
        <div class="flex items-center gap-2.5">
          <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background:#f59e0b22;color:#f59e0b"><i class="fa-solid fa-triangle-exclamation"></i></span>
          <p class="text-[12px] font-extrabold">Tem certeza que deseja sair e recarregar a página?</p>
        </div>
        <div class="rounded-xl p-2.5 space-y-1" style="background:var(--bg-input);border:1px solid var(--border-color)">
          <p class="text-[10px] font-bold" style="color:var(--text-main)">${rcEsc(cong || 'Congregação não selecionada')}${sem ? ' • ' + rcEsc(sem) : ''}${data ? ' • ' + rcEsc(data) : ''}</p>
          <p class="text-[10px]" style="color:#f59e0b"><b>${itens.length}</b> lançamento(s) editado(s) e <b>não gravado(s)</b> — total de ${rcMoeda(total)}</p>
        </div>
        <div class="max-h-44 overflow-y-auto rounded-xl px-2.5" style="border:1px solid var(--border-color)">
          ${linhas || '<p class="text-[10px] py-2 text-center" style="color:var(--text-muted)">Alterações nos campos do relatório</p>'}${mais}
        </div>
        <p class="text-[10px] leading-relaxed" style="color:var(--text-muted)">Se recarregar agora, tudo que não foi gravado será <b>perdido</b>. Toque em <b>Continuar editando</b> e use GRAVAR para não perder.</p>
        <div class="grid grid-cols-2 gap-2 pt-1">
          <button id="rcm-perda-nao" class="py-2.5 rounded-xl text-[11px] font-bold cursor-pointer text-white" style="background:linear-gradient(135deg,#047857,#10b981)">Continuar editando</button>
          <button id="rcm-perda-sim" class="py-2.5 rounded-xl text-[11px] font-bold cursor-pointer border" style="border-color:#ef4444;color:#ef4444">Sair e recarregar</button>
        </div>
      </div>
    </div>`);
  el('rcm-perda-sim').onclick = () => { el('rcm-perda')?.remove(); acao && acao(); };
  el('rcm-perda-nao').onclick = () => el('rcm-perda')?.remove();
  el('rcm-perda').addEventListener('click', e => { if (e.target.id === 'rcm-perda') el('rcm-perda')?.remove(); });
};

window.rcmExcluir = async function(id){
  const _r = (RC.centralLista || []).find(x => String(x.id) === String(id)) || {};
  if (!await rcmConfirmarSenha({ titulo:'Excluir relatório', icone:'fa-trash', cor:'#ef4444', okTexto:'Excluir',
      msg:`<b>${rcEsc(_r.congregacao || 'Este relatório')}</b> · ${rcEsc(_r.semana || '')} — vai para a <b>Lixeira</b> (restaurável).<br>Confirme com sua <b>senha</b>:` })) return;
  try {
    const res = await api('excluir_relatorio_caixa', { id }, sessao()?.token);
    if (!res?.ok){ toast(res?.erro || 'Falha ao excluir.'); return; }
    if (String(RC.id) === String(id)) rcmVoltar(); else rcmCentral();
    toast('Relatório movido para a Lixeira.');
  } catch(e){ toast(e.message || 'Erro de conexão.'); }
};

/* Restaura relatório da lixeira. */
window.rcmRestaurar = async function(id){
  if (!await rcmConfirmar({ titulo:'Restaurar relatório', icone:'fa-rotate-left', cor:'#10b981', okTexto:'Restaurar',
      msg:'Restaurar este relatório da lixeira?<br>Ele volta para a Central no status em que estava.' })) return;
  try {
    const res = await api('restaurar_relatorio_caixa', { id }, sessao()?.token);
    if (!res?.ok){ toast(res?.erro || 'Falha ao restaurar.'); return; }
    toast('Relatório restaurado.');
    rcmCentral();
  } catch(e){ toast(e.message || 'Erro de conexão.'); }
};

/* Limpa o estado do formulário (usado por Novo e por Voltar à central). */
function rcmResetEstado(){
  RC.lancamentos = []; RC.id = null; RC.status = 'rascunho';
  RC.somenteLeitura = false; RC.podeEditar = true; RC.modo = 'editar';
  RC.autor = ''; RC.gravadoEm = ''; RC.sujo = false;
  RC.meta = { congregacao: '', conselho: '', data: '', semana: '1ª Semana' };
  /* O mês financeiro do grid fica fixo no mês corrente ao iniciar um novo
     relatório — mudar a DATA da prestação depois não desloca o grid. */
  const agora = new Date();
  RC.periodoGrid = { ano: String(agora.getFullYear()), mes: MESES_ORD[agora.getMonth()] };
  const congFixa = rcCongFixa();
  F.rcCongregacao = congFixa || '';
  const hoje = new Date();
  F.rcData = String(hoje.getDate()).padStart(2,'0') + '/' + String(hoje.getMonth()+1).padStart(2,'0') + '/' + hoje.getFullYear();
  F.rcSemana = '1ª Semana';
}

window.rcmVoltar = function(){
  rcmResetEstado(); RC.tela = 'central';
  rcRenderTela(); rcmCentral();
};

window.rcmNovo = async function(){
  rcmResetEstado(); RC.tela = 'form';
  rcRenderTela();
  const cong = String(el('rcm-congregacao')?.value || F.rcCongregacao || '').trim();
  const sug = await rcmSugerirSemana();
  const semTxt = sug && sug.prox !== '1ª Semana' ? ` Sugeri a <b>${sug.prox}</b> — próxima semana sem prestação de contas.` : '';
  rcmOrientacao(`<i class="fa-solid fa-circle-info"></i><span>Novo relatório iniciado${cong ? ' para <b>' + rcEsc(cong) + '</b>' : ''}.${semTxt} Preencha os lançamentos, toque em <b>GRAVAR</b>, confira a <b>PRÉVIA</b> e depois <b>ENVIE</b>.</span>`);
};

window.rcmAjuda = function(){
  const m = el('rcm-ajuda'); if (!m) return;
  m.style.display = 'flex'; m.classList.remove('hidden');
};
window.rcmFecharAjuda = function(){
  const m = el('rcm-ajuda'); if (!m) return;
  m.style.display = 'none'; m.classList.add('hidden');
};

window.rcmOrientacao = function(html){
  const o = el('rcm-orientacao'); if (!o) return;
  if (!html){ o.classList.add('hidden'); o.innerHTML = ''; return; }
  o.innerHTML = html; o.classList.remove('hidden');
};

/* Sugere a primeira semana ainda não prestada para a congregação
   selecionada (dentro do mês/ano da data do relatório). */
window.rcmSugerirSemana = async function(){
  if (RC.id) return null;
  const cong = String(el('rcm-congregacao')?.value || F.rcCongregacao || '').trim();
  if (!cong) return null;
  const sujoAntes = RC.sujo;
  const SEM = ['1ª Semana','2ª Semana','3ª Semana','4ª Semana','5ª Semana'];
  try {
    const res = await api('listar_relatorios_caixa', null, sessao()?.token);
    if (res?.bloqueios) RC.bloqueios = res.bloqueios;
    const per = _rcPeriodoAtual();
    const chave = rcmPeriodoChave(per);
    const usadas = new Set((res?.relatorios || [])
      .filter(r => String(r.congregacao || '').trim().toLowerCase() === cong.toLowerCase()
               && rcmPeriodoChave(r) === chave)
      .map(r => r.semana));
    const prox = SEM.find(s => !usadas.has(s) && !rcSemanaFechada(per.ano, per.mes, s));
    /* O usuário já mexeu na semana enquanto a API respondia — não sobrescreve. */
    if (!prox || RC.sujo !== sujoAntes) return null;
    if (F.rcSemana !== prox){
      F.rcSemana = prox;
      const s = el('rcm-semana'); if (s) s.value = prox;
      rcmRenderDoc(); rcmAvisoSemana();
    }
    return { prox };
  } catch(e){ return null; }
};


/* ===================== Prestação de Contas (Administrador) ===================== */
const PREST = { ano: String(new Date().getFullYear()), mes: MESES_ORD[new Date().getMonth()], semana: '1\u00ba. SEMANA', sub: 'semanal', bruto: [], saidas: [], bloqueios: [], period: {}, congs: [], busca: '' };
const PREST_SEMANAS = ['1\u00ba. SEMANA', '2\u00ba. SEMANA', '3\u00ba. SEMANA', '4\u00ba. SEMANA', '5\u00ba. SEMANA'];
const _prestChave = v => String(v || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const _prestNumSemana = st => parseInt((String(st || '').match(/\d+/) || ['1'])[0], 10);
const _prestBloqueada = () => PREST.bloqueios.some(b => String(b.ano) === PREST.ano && String(b.mes) === PREST.mes && String(b.semana) === PREST.semana && (b.bloqueado === true || b.bloqueado === 1));
const PREST_SIT = {
  'Prestada':    ['#10b981', 'fa-circle-check'],
  'Pendente':    ['#f59e0b', 'fa-clock'],
  'Justificada': ['#38bdf8', 'fa-file-circle-check'],
  'N\u00e3o exigida': ['#64748b', 'fa-circle-minus'],
};

async function prestCarregarDados(){
  const tok = sessao()?.token;
  const [prest, period, congs] = await Promise.all([
    api('listar_prestacoes_semanais', null, tok),
    api('listar_periodicidades_prestacao', null, tok),
    api('listar_congregacoes', null, tok),
    SGEG.sincronizarCicloNuvem ? SGEG.sincronizarCicloNuvem() : Promise.resolve(),
  ]);
  PREST.bruto = prest.dados || [];
  PREST.saidas = prest.saidas || [];
  PREST.bloqueios = prest.bloqueios || [];
  PREST.period = {};
  (period.dados || []).forEach(r => { PREST.period[_prestChave(r.congregacao)] = String(r.periodicidade || 'Semanal'); });
  PREST.congs = (congs.dados || []).filter(c => c.ativo !== 0 && c.ativo !== false)
    .map(c => ({ nome: String(c.nome || '').trim(), conselho: String(c.conselho || '').trim() || 'Conselho Geral', lider: String(c.lider || '').trim() }))
    .filter(c => c.nome);
}

/* Monta as linhas da semana — mesma lógica do desktop (sge_prestacao_contas.carregar_prestacao). */
function prestLinhas(){
  const { ano, mes, semana } = PREST;
  const numSem = _prestNumSemana(semana);
  const ciclo = SGEG.obterCiclo(ano, mes);
  const valores = {};
  PREST.bruto.filter(r => String(r.ano) === ano && String(r.mes) === mes && String(r.semana) === semana)
    .forEach(r => { valores[_prestChave(r.congregacao)] = r; });
  return PREST.congs.map(c => {
    const chave = _prestChave(c.nome);
    const lanc = valores[chave];
    const periodicidade = PREST.period[chave] || 'Semanal';
    const obrigatoria = periodicidade === 'Semanal' || numSem === ciclo.semana_fechamento;
    const obs = String(lanc ? (lanc.observacao || '') : '');
    const situacao = obs.toUpperCase() === 'JUSTIFICADA' ? 'Justificada' : lanc ? 'Prestada' : (obrigatoria ? 'Pendente' : 'N\u00e3o exigida');
    return { ...c, periodicidade, valor: Number(lanc ? lanc.valor_recebido : 0) || 0, observacao: obs, situacao, usuario: lanc ? lanc.usuario : '' };
  });
}

window.prestRender = async function(){
  const corpo = el('fin-sub'); if (!corpo) return;
  if (!prestPodeVerM()){ corpo.innerHTML = '<div class="text-center py-10 text-xs" style="color:var(--text-muted)">Área restrita.</div>'; return; }
  corpo.innerHTML = '<div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando presta\u00e7\u00e3o\u2026</div>';
  try { await prestCarregarDados(); }
  catch(e){ corpo.innerHTML = `<div class="text-center py-10 text-xs" style="color:var(--color-danger)">${esc(e.message || 'Falha ao carregar.')}</div>`; return; }
  if (PREST.sub === 'periodicidade') return prestRenderPeriodicidade();
  prestRenderSemanal();
}

function prestTopoHtml(){
  const ciclo = SGEG.obterCiclo(PREST.ano, PREST.mes);
  /* 5º botão aparece quando o ciclo tem 5 semanas OU já existe lançamento na
     5ª — no desktop a semana 5 sempre é selecionável; antes ficava escondida. */
  const temSem5 = PREST.bruto.some(r => String(r.ano) === PREST.ano && String(r.mes) === PREST.mes && _prestNumSemana(r.semana) === 5);
  const semanas = PREST_SEMANAS.slice(0, temSem5 ? 5 : ciclo.total_semanas);
  if (!semanas.includes(PREST.semana)) PREST.semana = semanas[0];
  return `
    <div class="flex gap-2 mb-3">
      ${['semanal', 'periodicidade'].map(t => `<button onclick="prestSub('${t}')" class="flex-1 py-2 rounded-xl text-[11px] font-bold border cursor-pointer" style="${PREST.sub === t ? 'background:linear-gradient(135deg,#d97706,#f59e0b);color:#fff;border-color:transparent' : 'background:var(--bg-card);border-color:var(--border-color);color:var(--text-muted)'}">${t === 'semanal' ? 'Prestação Semanal' : 'Periodicidade'}</button>`).join('')}
    </div>
    ${PREST.sub === 'semanal' ? `
    <div class="flex items-center justify-between mb-1.5">
      <span class="text-[10px] font-bold uppercase opacity-60">Mês financeiro</span>
      <div class="flex items-center gap-1.5">
        <button onclick="prestMesNav(-1)" title="Mês anterior" class="w-6 h-6 rounded-lg text-[9px] cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-chevron-left"></i></button>
        <span class="text-[10px] font-extrabold min-w-[86px] text-center" style="color:var(--color-primary)">${PREST.mes}/${PREST.ano}</span>
        <button onclick="prestMesNav(1)" title="Próximo mês" class="w-6 h-6 rounded-lg text-[9px] cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-chevron-right"></i></button>
      </div>
    </div>
    <div class="flex gap-1.5 mb-3" id="prest-semanas">
      ${semanas.map(sem => {
        const n = _prestNumSemana(sem);
        const fech = PREST.bloqueios.some(b => String(b.ano) === PREST.ano && String(b.mes) === PREST.mes && _prestNumSemana(b.semana) === n && (b.bloqueado === true || b.bloqueado === 1));
        const adm = typeof sgeEhAdmin === 'function' && sgeEhAdmin();
        return `<div class="flex-1 relative">
          <button onclick="prestSemana('${sem}')" class="w-full py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer" style="${PREST.semana === sem ? 'background:var(--color-primary);color:#fff;border-color:transparent' : fech ? 'background:rgba(239,68,68,.10);border-color:rgba(239,68,68,.45);color:#f87171' : 'background:var(--bg-card);border-color:var(--border-color);color:var(--text-muted)'}">${n}\u00ba</button>
          ${adm ? `<i onclick="event.stopPropagation();prestToggleSemana(${n})" class="fa-solid ${fech ? 'fa-lock' : 'fa-lock-open'} absolute -top-2 -right-1 w-5 h-5 rounded-full text-[10px] flex items-center justify-center cursor-pointer" style="background:var(--bg-card);border:1.5px solid ${fech ? 'rgba(239,68,68,.6)' : 'rgba(16,185,129,.5)'};color:${fech ? '#ef4444' : '#10b981'}"></i>` : ''}
        </div>`;
      }).join('')}
    </div>
    ${(typeof SGEG !== 'undefined' && SGEG.cicloPodeGravar && SGEG.cicloPodeGravar())
      ? `<button onclick="prestConfigCiclo()" class="w-full mb-3 py-2 rounded-lg border text-[10px] font-bold cursor-pointer flex items-center justify-center gap-1.5" style="background:var(--bg-card);border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-gear text-emerald-400"></i>Ciclo do mês: ${ciclo.total_semanas} semanas · fechamento das mensais na ${ciclo.semana_fechamento}ª — tocar p/ configurar</button>`
      : ''}` : ''}`;
}
window.prestSub = t => { PREST.sub = t; window.prestRender(); };
window.prestMesNav = (delta) => {
  let i = MESES_ORD.indexOf(PREST.mes) + delta, a = +PREST.ano;
  if (i < 0) { i = 11; a--; } else if (i > 11) { i = 0; a++; }
  PREST.mes = MESES_ORD[i]; PREST.ano = String(a); window.prestRender();
};
window.prestSemana = sem => { PREST.semana = sem; window.prestRender(); };

/* ---------- Configurar ciclo do mês (4/5 semanas) — paridade com o modal
   "Configurar ciclo financeiro" do desktop. Grava na nuvem (app_config),
   então a mudança reflete nos dois lados. Trava: mês com dados na 5ª não
   volta p/ 4 (o salvarCiclo já valida e o desktop também). ---------- */
window.prestConfigCiclo = function(){
  if (!(typeof SGEG !== 'undefined' && SGEG.cicloPodeGravar && SGEG.cicloPodeGravar())){ toast('Apenas administrador configura o ciclo.'); return; }
  const ciclo = SGEG.obterCiclo(PREST.ano, PREST.mes);
  const old = el('prest-sheet'); if (old) old.remove();
  const sh = document.createElement('div');
  sh.id = 'prest-sheet';
  sh.className = 'fixed inset-0 z-[97]';
  sh.style.background = 'rgba(2,6,23,.8)';
  const optFech = (n, sel) => Array.from({ length: n }, (_, i) => i + 1)
    .map(x => `<option value="${x}" ${x === Math.min(sel, n) ? 'selected' : ''}>${x}ª Semana</option>`).join('');
  const btnTotal = v => `<button data-v="${v}" onclick="prestCicloEscolher(${v})" class="flex-1 py-2.5 rounded-xl border text-[11px] font-bold cursor-pointer" style="border-color:${ciclo.total_semanas === v ? '#10b981' : 'var(--border-color)'};background:${ciclo.total_semanas === v ? 'rgba(16,185,129,.12)' : 'var(--bg-input)'};color:${ciclo.total_semanas === v ? '#10b981' : 'var(--text-muted)'}">${v} semanas</button>`;
  sh.innerHTML = `
    <div class="absolute inset-x-0 bottom-0 rounded-t-3xl p-5 space-y-3" style="background:var(--bg-card);border:1px solid var(--border-color)">
      <div class="flex items-center gap-2"><p class="font-bold text-sm flex-1"><i class="fa-solid fa-calendar-week text-emerald-400 mr-1.5"></i>Ciclo financeiro do mês</p>
      <button onclick="document.getElementById('prest-sheet').remove()" class="opacity-60 cursor-pointer"><i class="fa-solid fa-xmark"></i></button></div>
      <p class="text-[10px] opacity-60">${PREST.mes}/${PREST.ano} — vale no desktop e no mobile (sincronizado pela nuvem).</p>
      <p class="text-[10px] font-bold uppercase opacity-60">Quantidade de semanas</p>
      <div class="flex gap-2" id="prest-ciclo-totais">${btnTotal(4)}${btnTotal(5)}</div>
      <p class="text-[10px] font-bold uppercase opacity-60">Semana de fechamento das congregações mensais</p>
      <select id="prest-ciclo-fech" class="w-full px-3 py-2.5 rounded-xl border text-xs font-bold" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${optFech(ciclo.total_semanas, ciclo.semana_fechamento)}</select>
      <p class="text-[9px] opacity-50 leading-relaxed">Se o mês já tiver lançamentos na 5ª semana, não é possível voltar para 4 — remova ou realoque os lançamentos antes.</p>
      <button id="prest-ciclo-salvar" onclick="prestSalvarCiclo()" class="w-full py-3 rounded-xl bg-emerald-600 text-white font-bold text-xs cursor-pointer"><i class="fa-solid fa-check mr-1"></i>Salvar ciclo</button>
    </div>`;
  sh.addEventListener('click', e => { if (e.target === sh) sh.remove(); });
  document.body.appendChild(sh);
  window._prestCicloTotal = ciclo.total_semanas;
  window._prestCicloFech = ciclo.semana_fechamento;
};
window.prestCicloEscolher = function(v){
  window._prestCicloTotal = v;
  const wrap = el('prest-ciclo-totais'); if (!wrap) return;
  wrap.querySelectorAll('button').forEach(b => {
    const ativo = Number(b.dataset.v) === v;
    b.style.borderColor = ativo ? '#10b981' : 'var(--border-color)';
    b.style.background = ativo ? 'rgba(16,185,129,.12)' : 'var(--bg-input)';
    b.style.color = ativo ? '#10b981' : 'var(--text-muted)';
  });
  const sel = el('prest-ciclo-fech'); if (!sel) return;
  const atual = Math.min(Number(sel.value || v), v);
  sel.innerHTML = Array.from({ length: v }, (_, i) => i + 1)
    .map(x => `<option value="${x}" ${x === atual ? 'selected' : ''}>${x}ª Semana</option>`).join('');
};
window.prestSalvarCiclo = async function(){
  const total = window._prestCicloTotal || 4;
  const fech = Number(el('prest-ciclo-fech')?.value || total);
  const btn = el('prest-ciclo-salvar'); if (btn) btn.disabled = true;
  try {
    const c = await SGEG.salvarCiclo(PREST.ano, PREST.mes, total, fech);
    toast(`${PREST.mes}/${PREST.ano}: ciclo de ${c.total_semanas} semanas salvo.`);
    el('prest-sheet')?.remove();
    window.prestRender();
  } catch(e){
    toast(e.message || 'Falha ao salvar o ciclo.');
    if (btn) btn.disabled = false;
  }
};

/* Admin: cadeado no chip fecha/reabre SÓ aquela semana (trava individual da Prestação). */
window.prestToggleSemana = async function(n){
  const sem = PREST_SEMANAS[n - 1] || (n + 'º. SEMANA');
  const fechada = PREST.bloqueios.some(b => String(b.ano) === PREST.ano && String(b.mes) === PREST.mes && _prestNumSemana(b.semana) === n && (b.bloqueado === true || b.bloqueado === 1));
  const ok = await rcmConfirmar({
    titulo: fechada ? 'Reabrir semana' : 'Fechar semana',
    icone: fechada ? 'fa-lock-open' : 'fa-lock',
    cor: fechada ? '#10b981' : '#ef4444',
    okTexto: fechada ? 'Reabrir' : 'Fechar',
    msg: fechada
      ? `Reabrir a <b>${sem}</b> de ${PREST.mes}/${PREST.ano}?<br>Tesoureiros voltam a poder lançar a Prestação nesta semana.`
      : `Fechar a <b>${sem}</b> de ${PREST.mes}/${PREST.ano}?<br>Tesoureiros não poderão lançar a Prestação nesta semana — as demais continuam abertas.` });
  if (!ok) return;
  let r;
  try { r = await api('definir_bloqueio_semana', { ano: PREST.ano, mes: PREST.mes, semana: sem, bloqueado: !fechada, individual: true }, sessao()?.token); }
  catch(e){ toast(e.message || 'Falha ao alterar o bloqueio.'); return; }
  if (!r?.ok){ toast(r?.erro || 'Falha ao alterar o bloqueio.'); return; }
  toast(fechada ? `Reaberta a ${sem}.` : `Fechada a ${sem}.`);
  try { const prest = await api('listar_prestacoes_semanais', null, sessao()?.token); PREST.bloqueios = prest.bloqueios || []; } catch(e){}
  window.prestRender();
};

/* Ordena as linhas na ordem canônica do campo: conselho (AG→C5) e,
   dentro de cada conselho, a posição oficial da congregação. */
function prestLinhasOrdenadas(){
  const ordCons = (typeof SGEG?.ordenarConselhosG === 'function') ? SGEG.ordenarConselhosG : (l => [...l].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')));
  const ordCong = (typeof SGEG?.ordenarCongregacoesG === 'function') ? SGEG.ordenarCongregacoesG : (l => [...l].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')));
  const porCons = {};
  prestLinhas().forEach(l => { (porCons[l.conselho] = porCons[l.conselho] || []).push(l); });
  const saida = [];
  ordCons(Object.keys(porCons)).forEach(cons => {
    const ordem = ordCong(porCons[cons].map(x => x.nome));
    porCons[cons].sort((a, b) => ordem.indexOf(a.nome) - ordem.indexOf(b.nome));
    saida.push(...porCons[cons]);
  });
  return saida;
}

window.prestBusca = v => { PREST.busca = v || ''; prestRenderLista(); };

function prestRenderSemanal(){
  const corpo = el('fin-sub');
  const linhas = prestLinhasOrdenadas();
  const bloq = _prestBloqueada();
  const saidasSem = PREST.saidas.filter(x => String(x.ano) === PREST.ano && String(x.mes) === PREST.mes && String(x.semana) === PREST.semana);
  const entradas = linhas.reduce((a, l) => a + l.valor, 0);
  const totSaidas = saidasSem.reduce((a, x) => a + (Number(x.valor) || 0), 0);
  const cont = { Prestada: 0, Pendente: 0, Justificada: 0, 'Não exigida': 0 };
  linhas.forEach(l => { cont[l.situacao] = (cont[l.situacao] || 0) + 1; });

  corpo.innerHTML = prestTopoHtml() + `
    ${bloq ? `<div class="mb-3 px-3 py-2 rounded-xl text-[11px] font-bold text-center" style="background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.4);color:#fbbf24"><i class="fa-solid fa-lock mr-1"></i>Semana bloqueada para edição${(typeof sgeEhAdmin === 'function' && sgeEhAdmin()) ? ' · cadeado na semana reabre' : ''}</div>` : ''}
    <div class="grid grid-cols-3 gap-2 mb-3">
      <div class="rounded-xl p-2.5 border text-center" style="background:var(--bg-card);border-color:var(--border-color)"><div class="text-[9px] font-extrabold uppercase opacity-60">Entradas</div><div class="text-sm font-extrabold text-emerald-500">${moeda(entradas)}</div></div>
      <div class="rounded-xl p-2.5 border text-center" style="background:var(--bg-card);border-color:var(--border-color)"><div class="text-[9px] font-extrabold uppercase opacity-60">Saídas</div><div class="text-sm font-extrabold text-red-400">${moeda(totSaidas)}</div></div>
      <div class="rounded-xl p-2.5 border text-center" style="background:var(--bg-card);border-color:var(--border-color)"><div class="text-[9px] font-extrabold uppercase opacity-60">Líquido</div><div class="text-sm font-extrabold valor-ouro">${moeda(entradas - totSaidas)}</div></div>
      <div class="rounded-xl p-2.5 border text-center" style="background:var(--bg-card);border-color:var(--border-color)"><div class="text-[9px] font-extrabold uppercase opacity-60">Prestadas</div><div class="text-sm font-extrabold text-emerald-500">${cont.Prestada}</div></div>
      <div class="rounded-xl p-2.5 border text-center" style="background:var(--bg-card);border-color:var(--border-color)"><div class="text-[9px] font-extrabold uppercase opacity-60">Pendentes</div><div class="text-sm font-extrabold text-amber-500">${cont.Pendente}</div></div>
      <div class="rounded-xl p-2.5 border text-center" style="background:var(--bg-card);border-color:var(--border-color)"><div class="text-[9px] font-extrabold uppercase opacity-60">Justificadas</div><div class="text-sm font-extrabold text-sky-400">${cont.Justificada}</div></div>
    </div>
    <div class="relative mb-2">
      <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-[11px] opacity-50"></i>
      <input type="text" value="${esc(PREST.busca || '')}" oninput="prestBusca(this.value)" placeholder="Buscar congregação, líder ou conselho…" class="w-full pl-8 pr-3 py-2.5 rounded-xl border text-[11.5px] outline-none" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
    </div>
    <div class="grid grid-cols-3 gap-2 mb-3">
      <button onclick="prestCopiarPendencias()" class="py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:#059669"><i class="fa-brands fa-whatsapp mr-1"></i>Pendências</button>
      <button onclick="prestEditarSaidas()" class="py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:#dc2626"><i class="fa-solid fa-money-bill-transfer mr-1"></i>Saídas</button>
      <button onclick="window.prestRender()" class="py-2.5 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-rotate mr-1"></i>Atualizar</button>
    </div>
    ${saidasSem.length ? `<div class="rounded-xl border p-3 mb-3 cursor-pointer" onclick="prestEditarSaidas()" style="background:var(--bg-card);border-color:var(--border-color)"><p class="text-[10px] font-extrabold uppercase opacity-60 mb-1.5">Saídas manuais da semana <i class="fa-solid fa-pen-to-square ml-1"></i></p>${saidasSem.map(x => `<div class="flex justify-between text-[11px] py-1" style="border-top:1px dashed var(--border-color)"><span>${esc(x.descricao || '-')}</span><b class="text-red-400">${moeda(x.valor)}</b></div>`).join('')}</div>` : ''}
    <div id="prest-lista"></div>
    <p class="text-[9px] opacity-45 text-center leading-relaxed pt-1 pb-4">Toque numa congregação para lançar ou corrigir o valor recebido.<br>Toque em <b>Saídas</b> para lançar descontos e saídas manuais da semana.<br>${(typeof sgeEhAdmin === 'function' && sgeEhAdmin()) ? 'Toque no <b>cadeado</b> de uma semana p/ fechar/reabrir só ela.' : ''}</p>`;
  prestRenderLista();
}

/* Grupos da conferência: recebidas sobem ao topo, justificadas no meio,
   ausentes/pendentes por último — tudo na ordem canônica. */
function prestRenderLista(){
  const alvo = el('prest-lista'); if (!alvo) return;
  const termo = _prestChave(PREST.busca || '');
  const linhas = prestLinhasOrdenadas().filter(l =>
    !termo || _prestChave(l.nome).includes(termo) || _prestChave(l.lider).includes(termo) || _prestChave(l.conselho).includes(termo));
  const GRUPOS = [
    ['Prestações recebidas', l => l.situacao === 'Prestada', '#10b981'],
    ['Justificadas', l => l.situacao === 'Justificada', '#38bdf8'],
    ['Ausentes / pendentes', l => l.situacao !== 'Prestada' && l.situacao !== 'Justificada', '#f59e0b'],
  ];
  const ordCons = (typeof SGEG?.ordenarConselhosG === 'function') ? SGEG.ordenarConselhosG : (l => [...l].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')));
  let html = '';
  GRUPOS.forEach(([titulo, filtro, corG]) => {
    const itens = linhas.filter(filtro);
    if (!itens.length) return;
    html += `<p class="text-[10px] font-extrabold uppercase tracking-widest mt-4 mb-1.5 flex items-center gap-1.5" style="color:${corG}"><i class="fa-solid ${titulo === 'Prestações recebidas' ? 'fa-circle-check' : titulo === 'Justificadas' ? 'fa-file-circle-check' : 'fa-clock'}"></i>${titulo}<span class="opacity-60">(${itens.length})</span></p>`;
    const porCons = {};
    itens.forEach(l => { (porCons[l.conselho] = porCons[l.conselho] || []).push(l); });
    ordCons(Object.keys(porCons)).forEach(cons => {
      html += `<p class="text-[9px] font-extrabold uppercase tracking-widest mt-2 mb-1 ml-1" style="color:var(--text-muted)">${esc(cons)}</p>`;
      html += porCons[cons].map(l => {
        const [cor2, ico] = PREST_SIT[l.situacao] || PREST_SIT['Não exigida'];
        return `<div class="rounded-xl border p-3 mb-2 flex items-center gap-3 cursor-pointer" style="background:var(--bg-card);border-color:var(--border-color)" onclick="prestEditar('${esc(l.nome).replace(/'/g, "\\'")}')">
          <div class="flex-1 min-w-0">
            <p class="text-[12px] font-bold truncate">${esc(l.nome)}</p>
            <p class="text-[9.5px] opacity-60 truncate">${esc(l.lider || 'Sem líder')} · ${esc(l.periodicidade)}</p>
          </div>
          <div class="text-right shrink-0">
            <p class="text-[12px] font-extrabold ${l.valor > 0 ? 'valor-ouro' : 'opacity-40'}">${l.valor > 0 ? moeda(l.valor) : '—'}</p>
            <span class="text-[8.5px] font-extrabold uppercase" style="color:${cor2}"><i class="fa-solid ${ico} mr-0.5"></i>${l.situacao}</span>
          </div>
        </div>`;
      }).join('');
    });
  });
  alvo.innerHTML = html || '<p class="text-center text-[11px] opacity-50 py-6">Nenhuma congregação encontrada.</p>';
}

/* ---------- Edição do valor recebido (sheet) ---------- */
window.prestEditar = function(nomeCong){
  const l = prestLinhas().find(x => x.nome === nomeCong);
  if (!l) return;
  if (_prestBloqueada()){
    toast((typeof sgeEhAdmin === 'function' && sgeEhAdmin())
      ? 'Semana bloqueada — reabra pelo cadeado para lançar.'
      : 'Semana bloqueada — edição liberada só na semana aberta.');
    return;
  }
  const old = el('prest-sheet'); if (old) old.remove();
  const sh = document.createElement('div');
  sh.id = 'prest-sheet';
  sh.className = 'fixed inset-0 z-[97]';
  sh.style.background = 'rgba(2,6,23,.8)';
  sh.innerHTML = `
    <div class="absolute inset-x-0 bottom-0 rounded-t-3xl p-5 space-y-3" style="background:var(--bg-card);border:1px solid var(--border-color)">
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background:rgba(245,158,11,.12)"><i class="fa-solid fa-clipboard-check text-amber-500"></i></div>
        <div class="flex-1 min-w-0"><p class="text-xs font-bold truncate">${esc(l.nome)}</p><p class="text-[10px] opacity-60">${esc(l.conselho)} · ${esc(PREST.semana)} · ${esc(PREST.mes)}/${esc(PREST.ano)}</p></div>
        <button onclick="document.getElementById('prest-sheet').remove()" class="w-8 h-8 rounded-full border flex items-center justify-center opacity-70 cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Valor recebido (R$)</span>
        <input id="prest-valor" type="text" inputmode="decimal" value="${l.valor > 0 ? rcMoeda(l.valor) : ''}" placeholder="R$ 0,00" oninput="rcmMascaraValor(this)" class="w-full px-3 py-3 rounded-xl border text-lg font-bold text-center" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
      <label class="flex items-center gap-2.5 text-[11px] font-semibold cursor-pointer select-none">
        <input id="prest-just" type="checkbox" ${l.situacao === 'Justificada' ? 'checked' : ''} class="w-4 h-4">
        Justificar sem valor (não houve arrecadação / dispensada)
      </label>
      <div class="flex gap-2 pt-1">
        <button id="prest-btn-salvar" onclick="prestSalvar('${esc(l.nome).replace(/'/g, "\\'")}', '${esc(l.conselho).replace(/'/g, "\\'")}')" class="flex-1 py-3 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:#059669"><i class="fa-solid fa-check mr-1"></i>Salvar</button>
        <button onclick="document.getElementById('prest-sheet').remove()" class="px-5 py-3 rounded-xl text-xs font-bold border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)">Fechar</button>
      </div>
    </div>`;
  sh.addEventListener('click', e => { if (e.target === sh) sh.remove(); });
  document.body.appendChild(sh);
  setTimeout(() => el('prest-valor')?.focus(), 80);
};

window.prestSalvar = async function(nomeCong, conselho){
  const just = el('prest-just').checked;
  const valor = just ? 0 : parseValor(el('prest-valor').value);
  const btn = el('prest-btn-salvar');
  if (btn){ btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>'; }
  try {
    const res = await api('salvar_prestacao_semanal', {
      ano: PREST.ano, mes: PREST.mes, semana: PREST.semana,
      congregacao: nomeCong, conselho,
      valor_recebido: valor, observacao: just ? 'JUSTIFICADA' : '',
      usuario: sessao()?.usuario?.nome || '',
    }, sessao()?.token);
    toast(res.mensagem || 'Prestação salva.');
    el('prest-sheet')?.remove();
    window.prestRender();
  } catch(e){ toast(e.message || 'Falha ao salvar.'); }
  finally { if (btn){ btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-check mr-1"></i>Salvar'; } }
};

/* ---------- Copiar pendências (texto WhatsApp — paridade desktop) ---------- */
let _prestPendCache = [];
const _PREST_ORDEM_CONSELHOS = ['Assembleia Geral', 'Conselho 1', 'Conselho 2', 'Conselho 3', 'Conselho 4', 'Conselho 5'];
function _prestTextoConselho(conselho){
  const geral = conselho === 'GERAL';
  const linhas = geral ? _prestPendCache : _prestPendCache.filter(l => l.conselho === conselho);
  const nome = l => `- ${l.nome}${l.lider ? ' — ' + l.lider : ''}`;
  const partes = [`*CONFERÊNCIA DE CAIXA — ${String(conselho).toUpperCase()}*`, `${PREST.semana} • ${PREST.mes}/${PREST.ano}`, ''];
  const sec = (titulo, lista) => {
    if (!lista.length) return;
    partes.push(`*${titulo}*`);
    if (geral) {
      /* Agrupa por conselho dentro da seção — mesma ordem dos cards. */
      const ord = [..._PREST_ORDEM_CONSELHOS, ...lista.map(l => l.conselho)];
      [...new Set(ord)].filter(c => c && lista.some(l => l.conselho === c))
        .forEach(c => partes.push(`_${c}_`, ...lista.filter(l => l.conselho === c).map(nome)));
      lista.filter(l => !l.conselho).forEach(l => partes.push(nome(l)));
    } else partes.push(...lista.map(nome));
    partes.push('');
  };
  sec('❌ PENDENTES', linhas.filter(l => l.situacao === 'Pendente'));
  sec('🟡 JUSTIFICADAS', linhas.filter(l => l.situacao === 'Justificada'));
  sec('✅ PRESTADAS', linhas.filter(l => l.situacao === 'Prestada'));
  return partes.join('\n').trim();
}
window.prestCopiarPendenciasConselho = async function(conselho){
  const txt = _prestTextoConselho(conselho);
  const rotulo = conselho === 'GERAL' ? 'Geral (todos os conselhos)' : conselho;
  try { await navigator.clipboard.writeText(txt); toast(`${rotulo} copiado — cole no WhatsApp.`); }
  catch { toast(txt); }
  const sh = document.getElementById('prest-pend-sheet'); if (sh) sh.remove();
};
window.prestCopiarPendencias = function(){
  _prestPendCache = prestLinhas().filter(l => l.situacao !== 'Não exigida');
  const ordem = _PREST_ORDEM_CONSELHOS;
  const extras = [...new Set(_prestPendCache.map(l => l.conselho).filter(c => c && !ordem.includes(c)))].sort();
  const conselhos = ordem.filter(c => _prestPendCache.some(l => l.conselho === c)).concat(extras);
  const old = document.getElementById('prest-pend-sheet'); if (old) old.remove();
  const sh = document.createElement('div');
  sh.id = 'prest-pend-sheet'; sh.className = 'fixed inset-0 z-[97]'; sh.style.background = 'rgba(2,6,23,.8)';
  const nPendG = _prestPendCache.filter(l => l.situacao === 'Pendente').length;
  const cardGeral = _prestPendCache.length ? `<div class="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border-2" style="border-color:rgba(16,185,129,.45);background:rgba(16,185,129,.07)">
    <div class="min-w-0"><p class="text-sm font-bold truncate">Geral — todos os conselhos</p><div class="mt-1">${nPendG
      ? `<span class="px-2 py-0.5 rounded-full text-[9px] font-bold" style="background:rgba(239,68,68,.15);color:#f87171">${nPendG} pendente${nPendG > 1 ? 's' : ''}</span>`
      : `<span class="px-2 py-0.5 rounded-full text-[9px] font-bold" style="background:rgba(16,185,129,.15);color:#34d399">em dia</span>`}</div></div>
    <button onclick="prestCopiarPendenciasConselho('GERAL')" class="w-10 h-10 rounded-xl text-white flex items-center justify-center cursor-pointer shrink-0" style="background:#059669" title="Copiar todos os conselhos"><i class="fa-brands fa-whatsapp text-lg"></i></button>
  </div>` : '';
  const itens = cardGeral + conselhos.map(c => {
    const doC = _prestPendCache.filter(l => l.conselho === c);
    const nPend = doC.filter(l => l.situacao === 'Pendente').length;
    const badge = nPend
      ? `<span class="px-2 py-0.5 rounded-full text-[9px] font-bold" style="background:rgba(239,68,68,.15);color:#f87171">${nPend} pendente${nPend > 1 ? 's' : ''}</span>`
      : `<span class="px-2 py-0.5 rounded-full text-[9px] font-bold" style="background:rgba(16,185,129,.15);color:#34d399">em dia</span>`;
    return `<div class="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border" style="border-color:var(--border-color);background:var(--bg-card)">
      <div class="min-w-0"><p class="text-sm font-bold truncate">${esc(c)}</p><div class="mt-1">${badge}</div></div>
      <button onclick="prestCopiarPendenciasConselho('${c.replace(/'/g, "\\'")}')" class="w-10 h-10 rounded-xl text-white flex items-center justify-center cursor-pointer shrink-0" style="background:#059669" title="Copiar ${esc(c)}"><i class="fa-brands fa-whatsapp text-lg"></i></button>
    </div>`;
  }).join('');
  sh.innerHTML = `<div class="absolute inset-x-0 bottom-0 rounded-t-3xl p-4 max-h-[92vh] overflow-y-auto shadow-2xl" style="background:var(--bg-surface);border:1px solid var(--border-color)">
    <div class="flex items-start justify-between mb-1">
      <div>
        <p class="text-[10px] uppercase tracking-widest opacity-50 font-bold">Conferência de Caixa</p>
        <h3 class="text-base font-black">Copiar para WhatsApp</h3>
        <p class="text-[10px] opacity-50">${esc(PREST.semana)} • ${esc(PREST.mes)}/${esc(PREST.ano)} — separa pendentes, justificadas e prestadas</p>
      </div>
      <button onclick="document.getElementById('prest-pend-sheet').remove()" class="w-8 h-8 rounded-full opacity-50 cursor-pointer flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div class="space-y-2 my-3">${itens || '<p class="p-4 text-center opacity-60 text-xs">Nenhum conselho encontrado.</p>'}</div>
    <div class="pb-2"></div>
  </div>`;
  sh.onclick = e => { if (e.target === sh) sh.remove(); };
  document.body.appendChild(sh);
};

/* ---------- Saídas manuais da semana ---------- */
function _prestSaidaLinhaHtml(x = {}){
  return `<div class="flex items-center gap-2" data-saida>
    <input data-descricao type="text" value="${esc(x.descricao || '')}" placeholder="Descrição da saída" class="flex-1 min-w-0 px-3 py-2.5 rounded-xl border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
    <input data-valor type="text" inputmode="decimal" value="${Number(x.valor) > 0 ? rcMoeda(x.valor) : ''}" placeholder="R$ 0,00" oninput="rcmMascaraValor(this)" class="w-24 px-2 py-2.5 rounded-xl border text-xs font-bold text-right" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
    <button type="button" onclick="this.closest('[data-saida]').remove()" class="w-9 h-9 shrink-0 rounded-lg text-red-400 cursor-pointer flex items-center justify-center" style="background:rgba(239,68,68,.12)"><i class="fa-solid fa-trash-can"></i></button>
  </div>`;
}

window.prestAddLinhaSaida = function(){
  const lista = el('prest-saidas-lista');
  if (lista) lista.insertAdjacentHTML('beforeend', _prestSaidaLinhaHtml());
};

window.prestEditarSaidas = function(){
  if (_prestBloqueada()){ toast('Semana bloqueada — saídas só na semana aberta.'); return; }
  const old = el('prest-sheet'); if (old) old.remove();
  const saidasSem = PREST.saidas.filter(x => String(x.ano) === PREST.ano && String(x.mes) === PREST.mes && String(x.semana) === PREST.semana);
  /* Base que o editor exibe — na hora de salvar, o que a nuvem tiver a mais
     (lançado por outro aparelho) é mesclado em vez de apagado. */
  PREST._saidasBase = saidasSem.map(x => ({ descricao: x.descricao, valor: Number(x.valor || 0) }));
  const sh = document.createElement('div');
  sh.id = 'prest-sheet'; sh.className = 'fixed inset-0 z-[97]'; sh.style.background = 'rgba(2,6,23,.8)';
  sh.innerHTML = `<div class="absolute inset-x-0 bottom-0 rounded-t-3xl p-4 max-h-[92vh] overflow-y-auto shadow-2xl" style="background:var(--bg-surface);border:1px solid var(--border-color)">
    <div class="flex items-start justify-between mb-1">
      <div>
        <p class="text-[10px] uppercase tracking-widest opacity-50 font-bold">Prestação de Contas</p>
        <h3 class="text-base font-black">Saídas manuais e descontos</h3>
        <p class="text-[10px] opacity-50">${esc(PREST.semana)} • ${esc(PREST.mes)}/${esc(PREST.ano)}</p>
      </div>
      <button onclick="document.getElementById('prest-sheet').remove()" class="w-8 h-8 rounded-full opacity-50 cursor-pointer flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div id="prest-saidas-lista" class="space-y-2 my-3">${saidasSem.length ? saidasSem.map(x => _prestSaidaLinhaHtml(x)).join('') : _prestSaidaLinhaHtml()}</div>
    <button type="button" onclick="prestAddLinhaSaida()" class="w-full py-2.5 rounded-xl border border-dashed text-[11px] font-bold text-red-400 cursor-pointer mb-3" style="border-color:rgba(239,68,68,.4)"><i class="fa-solid fa-plus mr-1"></i>Adicionar saída</button>
    <button id="prest-btn-saidas" onclick="prestSalvarSaidas()" class="w-full py-3.5 rounded-2xl text-white font-black text-sm cursor-pointer shadow-lg" style="background:#dc2626"><i class="fa-solid fa-check mr-1"></i>Salvar saídas</button>
    <div class="pb-2"></div>
  </div>`;
  sh.onclick = e => { if (e.target === sh) sh.remove(); };
  document.body.appendChild(sh);
};

window.prestSalvarSaidas = async function(){
  const btn = el('prest-btn-saidas');
  const rows = [...document.querySelectorAll('#prest-saidas-lista [data-saida]')]
    .map(l => ({
      descricao: (l.querySelector('[data-descricao]')?.value || '').trim(),
      valor: parseValor(l.querySelector('[data-valor]')?.value) || 0
    }))
    .filter(x => x.descricao || x.valor > 0);
  const chave = `${PREST.ano}|${String(PREST.mes).toLowerCase()}|${String(PREST.semana).toLowerCase()}`;
  const _chaveLinha = x => `${String(x.descricao || '').trim().toLowerCase()}|${Number(x.valor || 0).toFixed(2)}`;
  if (btn){ btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>'; }
  try {
    let versao = 0, preservadas = 0;
    for (let tent = 0; tent < 3; tent++){
      /* A gravação substitui a semana inteira — recarrega a nuvem a cada
         tentativa e mescla as saídas lançadas por outro aparelho depois que
         este editor foi aberto, em vez de sobrescrevê-las. */
      let linhas = rows;
      try {
        const atual = await api('listar_prestacoes_semanais', null, sessao()?.token);
        const nuvem = (atual.saidas || []).filter(x => String(x.ano) === PREST.ano && String(x.mes) === PREST.mes && String(x.semana) === PREST.semana);
        const conta = {};
        (PREST._saidasBase || []).forEach(x => { const k = _chaveLinha(x); conta[k] = (conta[k] || 0) + 1; });
        const extras = nuvem.filter(x => {
          const k = _chaveLinha(x);
          if ((conta[k] || 0) > 0){ conta[k]--; return false; }
          return true;
        }).map(x => ({ descricao: String(x.descricao || '').trim(), valor: Number(x.valor || 0) }));
        if (extras.length){ linhas = rows.concat(extras); preservadas = extras.length; }
      } catch(e){}
      const payload = {
        ano: PREST.ano, mes: PREST.mes, semana: PREST.semana,
        saidas: linhas.map((x, i) => ({ linha_index: i, descricao: x.descricao, valor: x.valor }))
      };
      try {
        const res = await api('salvar_agregado_financeiro', {
          entidade: 'prestacao_saidas', chave, payload,
          versao_base: versao,
          idempotency_key: crypto.randomUUID(),
          machine_id: (typeof sgeDeviceId === 'function' ? sgeDeviceId() : 'pwa')
        }, sessao()?.token);
        if (res?.ok){ toast(preservadas ? `Saídas salvas — ${preservadas} lançamento(s) de outro aparelho preservado(s).` : 'Saídas salvas.'); el('prest-sheet')?.remove(); window.prestRender(); return; }
        toast(res?.erro || 'Falha ao salvar saídas.'); return;
      } catch(e){
        if (e?.data?.conflito && Number(e.data.versao_atual) > 0){ versao = Number(e.data.versao_atual); continue; }
        toast(e?.message || 'Falha ao salvar saídas.'); return;
      }
    }
    toast('Conflito de versão — atualize a tela e tente de novo.');
  } finally {
    if (btn){ btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-check mr-1"></i>Salvar saídas'; }
  }
};

/* ---------- Sub-aba Periodicidade ---------- */
function prestRenderPeriodicidade(){
  const corpo = el('fin-sub');
  corpo.innerHTML = prestTopoHtml() + `
    <p class="text-[10px] opacity-60 mb-2 leading-relaxed">Congregações <b>Mensais</b> só são exigidas na semana de fechamento do ciclo; <b>Semanais</b> em toda semana.</p>
    ${PREST.congs.map(c => {
      const atual = PREST.period[_prestChave(c.nome)] || 'Semanal';
      return `<div class="rounded-xl border p-3 mb-2 flex items-center gap-3" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex-1 min-w-0"><p class="text-[12px] font-bold truncate">${esc(c.nome)}</p><p class="text-[9.5px] opacity-60 truncate">${esc(c.conselho)}</p></div>
        <select data-cong="${esc(c.nome)}" class="prest-period-sel px-2 py-1.5 rounded-lg border text-[11px] font-bold" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          <option value="Semanal" ${atual === 'Semanal' ? 'selected' : ''}>Semanal</option>
          <option value="Mensal" ${atual === 'Mensal' ? 'selected' : ''}>Mensal</option>
        </select>
      </div>`;
    }).join('')}
    <button id="prest-btn-period" onclick="prestSalvarPeriodicidades()" class="w-full mt-2 py-3 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:#059669"><i class="fa-solid fa-floppy-disk mr-1"></i>Salvar periodicidades</button>
    <div class="pb-4"></div>`;
}

window.prestSalvarPeriodicidades = async function(){
  const configuracoes = [...document.querySelectorAll('.prest-period-sel')]
    .map(sel => ({ congregacao: sel.dataset.cong, periodicidade: sel.value }));
  const btn = el('prest-btn-period');
  if (btn){ btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>'; }
  try {
    const res = await api('salvar_periodicidades_prestacao', { configuracoes }, sessao()?.token);
    toast(res.mensagem || 'Periodicidades salvas.');
    window.prestRender();
  } catch(e){ toast(e.message || 'Falha ao salvar.'); }
  finally { if (btn){ btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1"></i>Salvar periodicidades'; } }
};

/* ===================== Eventos Diversos da Tesouraria =====================
   Persistência compartilhada com o desktop: linha única em app_config
   (chave `orcamentos_tesouraria`) lida/gravada pelas ações de config já
   publicadas na edge function — sem deploy adicional.
   Modelo: saídas (data, descrição, forma de pagamento, valor) + reembolsos
   que abatem o total. Sem valor previsto — só controle e soma. */
const ORC = { id: null, dados: null, busca: '', verArquivados: false, view: 'tabela' };
const ORC_CHAVE = 'orcamentos_tesouraria';
const ORC_FORMAS = { pix: 'Pix', debito: 'Débito', dinheiro: 'Dinheiro', credito: 'Crédito' };
const orcStatusInfo = s => s === 'finalizado'
  ? { rot: 'FINALIZADO', cor: '#16a34a' }
  : { rot: 'EM ANDAMENTO', cor: '#f59e0b' };
const _orcForma = f => { const k = String(f || '').trim().toLowerCase().replace(/[éê]/g, 'e'); return ORC_FORMAS[k] ? k : ''; };
const _orcRotuloForma = f => ORC_FORMAS[f] || 'Não informado';
const _orcDataBr = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const _orcR2 = v => Math.round(num(v) * 100) / 100;

async function orcCarregarDados(){
  const res = await api('obter_config_sge', { chave: ORC_CHAVE }, sessao()?.token);
  const valor = res?.valor;
  if (!valor) return [];
  try {
    const dados = JSON.parse(valor);
    const lista = Array.isArray(dados) ? dados : (dados?.orcamentos || []);
    return Array.isArray(lista) ? lista : [];
  } catch(e){ return []; }
}
async function orcGravarDados(lista){
  await api('salvar_config_sge', { chave: ORC_CHAVE, valor: JSON.stringify({ orcamentos: lista, versao: 1 }) }, sessao()?.token);
}
const _ORC_TIPOS = { saida: { rot: 'Saída', cor: '#f87171', ico: 'fa-arrow-trend-down', sinal: '-' },
  receita: { rot: 'Entrada', cor: '#34d399', ico: 'fa-arrow-trend-up', sinal: '+' },
  reembolso: { rot: 'Reembolso', cor: '#38bdf8', ico: 'fa-rotate-left', sinal: '-' } };
function _orcColunas(o){
  const ord = (a, b) =>
    String(a.data || '').localeCompare(String(b.data || '')) || String(a.criado_em || '').localeCompare(String(b.criado_em || ''));
  if (!Array.isArray(o.colunas)){
    const cols = [];
    const mig = (nome, tipo, arr) => { if ((arr || []).length) cols.push({ id: crypto.randomUUID().replace(/-/g, '').slice(0, 12), nome, tipo, itens: (arr || []).map(i => ({ ...i, pago: 1 })) }); };
    mig('Entradas', 'receita', o.receitas); mig('Saídas', 'saida', o.itens); mig('Reembolsos', 'reembolso', o.reembolsos);
    o.colunas = cols;
  }
  for (const c of o.colunas){
    c.tipo = _ORC_TIPOS[c.tipo] ? c.tipo : 'saida';
    c.nome = String(c.nome || 'Coluna');
    c.id = c.id || crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    c.itens = (c.itens || []).slice().sort(ord);
  }
  return o.colunas;
}
/* Re-deriva as listas legadas (itens/receitas/reembolsos) a partir das colunas —
   só pagos e fora da lixeira, igual ao _sincronizar_legado do backend. */
function _orcSinc(o){
  const itens = [], receitas = [], reembolsos = [];
  for (const c of o.colunas || []){
    if (c.lixeira) continue;
    for (const i of c.itens || []){
      if (!i.pago || i.lixeira) continue;
      const t = i.tipo === 'reembolso' ? 'reembolso' : c.tipo;
      (t === 'receita' ? receitas : (t === 'reembolso' ? reembolsos : itens)).push(i);
    }
  }
  o.itens = itens; o.receitas = receitas; o.reembolsos = reembolsos;
}
function orcTotais(o){
  const ord = (a, b) =>
    String(a.data || '').localeCompare(String(b.data || '')) || String(a.criado_em || '').localeCompare(String(b.criado_em || ''));
  const itens = [], reembolsos = [], receitas = [];
  let pendente = 0;
  for (const c of _orcColunas(o)){
    if (c.lixeira) continue;
    for (const i of c.itens){ if (i.lixeira) continue;
      const t = i.tipo === 'reembolso' ? 'reembolso' : c.tipo;
      const dest = t === 'receita' ? receitas : (t === 'reembolso' ? reembolsos : itens);
      if (i.pago) dest.push(i); else pendente += (t === 'reembolso' ? -1 : 1) * num(i.valor); }
  }
  itens.sort(ord); reembolsos.sort(ord); receitas.sort(ord);
  const total = _orcR2(itens.reduce((a, i) => a + num(i.valor), 0));
  const sub = {};
  for (const i of itens){
    const f = _orcForma(i.forma_pagamento) || 'outros';
    sub[f] = _orcR2((sub[f] || 0) + num(i.valor));
  }
  const subr = {};
  for (const i of receitas){
    const f = _orcForma(i.forma_pagamento) || 'outros';
    subr[f] = _orcR2((subr[f] || 0) + num(i.valor));
  }
  const totalRem = _orcR2(reembolsos.reduce((a, r) => a + num(r.valor), 0));
  const totalRec = _orcR2(receitas.reduce((a, r) => a + num(r.valor), 0));
  const saldo = _orcR2(total - totalRem);
  return { ...o, itens, reembolsos, receitas, total_itens: itens.length, total_saidas: total,
    subtotais_forma: sub, subtotais_forma_receitas: subr, total_reembolsos: reembolsos.length,
    total_reembolsado: totalRem, saldo_final: saldo,
    total_receitas_qtd: receitas.length, total_receitas: totalRec,
    resultado: _orcR2(totalRec - saldo), total_pendente: _orcR2(pendente) };
}
const orcHora = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:${String(d.getSeconds()).padStart(2,'0')}`; };

function orcRenderTela(){
  if (ORC.id) return orcRenderDetalhe();
  el('fin-sub').innerHTML = `
    <div class="space-y-3">
      <div class="border rounded-2xl p-3 space-y-2" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex gap-2">
          <input id="orc-busca" value="${esc(ORC.busca)}" placeholder="Buscar evento…" class="flex-1 px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          <button onclick="orcBuscar()" class="px-3 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#0ea5e9,#0284c7)"><i class="fa-solid fa-magnifying-glass"></i></button>
        </div>
        <div class="flex items-center gap-2">
          <label class="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer" style="color:var(--text-muted)">
            <input type="checkbox" id="orc-ver-arq" ${ORC.verArquivados ? 'checked' : ''} onchange="orcToggleArquivados(this.checked)" class="accent-sky-500">Ver arquivados
          </label>
          <button onclick="orcNovo()" class="ml-auto px-3 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#059669,#10b981)"><i class="fa-solid fa-plus mr-1"></i>Novo</button>
        </div>
      </div>
      <div id="orc-lista" class="space-y-2"><div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando…</div></div>
    </div>`;
  orcCarregarLista();
}
window.orcBuscar = function(){ ORC.busca = el('orc-busca')?.value || ''; orcCarregarLista(); };
window.orcToggleArquivados = function(v){ ORC.verArquivados = !!v; orcCarregarLista(); };

async function orcCarregarLista(){
  const lista = el('orc-lista'); if (!lista) return;
  try {
    const busca = (ORC.busca || '').toLowerCase();
    const orcs = (await orcCarregarDados())
      .map(orcTotais)
      .filter(o => !o.excluido_em
        && (ORC.verArquivados || !o.arquivado)
        && (!busca || `${o.titulo} ${o.cabecalho} ${o.observacoes}`.toLowerCase().includes(busca)))
      .sort((a, b) => (num(a.arquivado) - num(b.arquivado)) || String(b.criado_em || '').localeCompare(String(a.criado_em || '')));
    if (!orcs.length){ lista.innerHTML = `<p class="text-xs text-center py-10 opacity-60">Nenhum evento encontrado.<br>Toque em <b>Novo</b> para criar o primeiro.</p>`; return; }
    lista.innerHTML = orcs.map(o => {
      const st = orcStatusInfo(o.status);
      return `<div onclick="orcAbrir('${esc(o.id)}')" class="border rounded-2xl p-3 cursor-pointer ${o.arquivado ? 'opacity-55' : ''}" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex items-start gap-2">
          <div class="flex-1 min-w-0">
            <p class="text-xs font-bold truncate">${esc(o.titulo)}</p>
            ${o.cabecalho ? `<p class="text-[10px] opacity-60 truncate">${esc(o.cabecalho)}</p>` : ''}
            <p class="text-[10px] mt-1" style="color:var(--text-muted)">${(o.total_receitas || 0) > 0 ? `Entradas: <b style="color:#34d399">${moeda(o.total_receitas)}</b> · ` : ''}Saídas: <b>${moeda(o.total_saidas)}</b>${o.total_reembolsos ? ` · Reemb.: <b style="color:#34d399">${moeda(o.total_reembolsado)}</b> · Saldo: <b style="color:${o.saldo_final > 0 ? '#f87171' : '#34d399'}">${moeda(o.saldo_final)}</b>` : ''}${(o.total_receitas || 0) > 0 ? ` · Saldo: <b style="color:${(o.resultado || 0) >= 0 ? '#34d399' : '#f87171'}">${moeda(Math.abs(o.resultado || 0))}${(o.resultado || 0) < 0 ? ' (déficit)' : ''}</b>` : ''} · ${o.total_itens} saída(s)${o.total_reembolsos ? ` + ${o.total_reembolsos} reemb.` : ''}</p>
          </div>
          <div class="flex flex-col items-end gap-1 shrink-0">
            <span class="text-[8.5px] font-extrabold px-2 py-0.5 rounded-full" style="color:${st.cor};background:${st.cor}1c">${st.rot}</span>
            ${o.arquivado ? `<span class="text-[8.5px] font-extrabold px-2 py-0.5 rounded-full" style="color:#64748b;background:#64748b1c">ARQUIVADO</span>` : ''}
          </div>
        </div>
      </div>`;
    }).join('');
  } catch(e){ lista.innerHTML = `<p class="text-xs text-center py-10" style="color:#ef4444">${esc(e.message || 'Falha ao carregar.')}</p>`; }
}

window.orcAbrir = async function(id){
  ORC.id = id;
  el('fin-sub').innerHTML = `<div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando evento…</div>`;
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === id && !x.excluido_em);
    ORC.dados = o ? orcTotais(o) : null;
    if (!ORC.dados){ toast('Evento não encontrado.'); ORC.id = null; return orcRenderTela(); }
    orcRenderDetalhe();
  } catch(e){ toast(e.message || 'Falha ao carregar.'); ORC.id = null; orcRenderTela(); }
};
window.orcVoltar = function(){ ORC.id = null; ORC.dados = null; orcRenderTela(); };

function orcRenderDetalhe(){
  const o = ORC.dados; if (!o) return;
  const st = orcStatusInfo(o.status), fechado = o.status === 'finalizado';
  const acoes = (lanc, tipo) => fechado ? ''
    : `<button onclick="orcMoverItem('${esc(lanc.id)}')" class="w-7 h-7 rounded-lg text-[10px] cursor-pointer" style="background:rgba(245,158,11,.14);color:#fbbf24" title="Mover para outra coluna"><i class="fa-solid fa-arrow-right-arrow-left"></i></button>
      <button onclick="orcEditarItem('${esc(lanc.id)}','${tipo}')" class="w-7 h-7 rounded-lg text-[10px] cursor-pointer" style="background:rgba(14,165,233,.14);color:#38bdf8"><i class="fa-solid fa-pen"></i></button>
      <button onclick="orcRemoverItem('${esc(lanc.id)}')" class="w-7 h-7 rounded-lg text-[10px] cursor-pointer" style="background:rgba(239,68,68,.14);color:#f87171"><i class="fa-solid fa-trash"></i></button>`;
  const check = i => {
    const icone = i.pago ? '<i class="fa-solid fa-check text-[10px]"></i>' : '';
    const est = i.pago ? 'background:rgba(52,211,153,.2);border-color:#34d399;color:#34d399' : 'background:transparent;border-color:var(--border-color);color:var(--text-muted)';
    return fechado
      ? `<span class="w-6 h-6 rounded-lg shrink-0 flex items-center justify-center" style="border:1.5px solid;${est}">${icone}</span>`
      : `<button onclick="orcTogglePago('${esc(i.id)}')" class="w-6 h-6 rounded-lg shrink-0 flex items-center justify-center cursor-pointer" style="border:1.5px solid;${est}" title="${i.pago ? 'Desfazer pago' : 'Marcar como pago'}">${icone}</button>`;
  };
  const colCard = c => {
    const t = _ORC_TIPOS[c.tipo];
    const its = (c.itens || []).filter(i => !i.lixeira);
    const pagoTot = _orcR2(its.filter(i => i.pago).reduce((a, i) => a + (i.tipo === 'reembolso' && c.tipo !== 'reembolso' ? -1 : 1) * num(i.valor), 0));
    const pend = its.filter(i => !i.pago).length;
    const linhas = its.map(i => {
      const ti = _ORC_TIPOS[i.tipo === 'reembolso' && c.tipo !== 'reembolso' ? 'reembolso' : c.tipo];
      return `<div class="flex items-center gap-2 py-2 border-b last:border-0 ${i.pago ? '' : 'opacity-70'}" style="border-color:var(--border-color)">
        ${check(i)}
        <div class="flex-1 min-w-0">
          <p class="text-[11px] font-bold truncate ${i.pago ? '' : 'opacity-70'}">${esc(i.descricao)}</p>
          <p class="text-[9.5px] opacity-60">${esc(_orcDataBr(i.data))}${i.tipo === 'reembolso' && c.tipo !== 'reembolso' ? ' · <b style="color:#38bdf8">reemb.</b>' : ''}${i.forma_pagamento ? ' · ' + _orcRotuloForma(_orcForma(i.forma_pagamento)) : ''}${i.pago ? '' : ' · <b>pendente</b>'}</p>
        </div>
        <span class="text-[11px] font-extrabold shrink-0" style="color:${ti.cor}">${ti.sinal}${moeda(i.valor)}</span>
        ${acoes(i, c.tipo)}
      </div>`;
    }).join('');
    return `<div class="border rounded-2xl p-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex items-center gap-1.5 pb-1.5 mb-1 border-b" style="border-color:var(--border-color)">
        <p class="flex-1 text-[10px] font-extrabold uppercase truncate" style="color:${t.cor}">${esc(c.nome)} <span class="opacity-50 normal-case font-bold">(${its.length})</span></p>
        <span class="text-[8px] font-extrabold px-1.5 py-0.5 rounded-full uppercase shrink-0" style="color:${t.cor};background:${t.cor}1c">${t.rot}</span>
        ${fechado ? '' : `<button onclick="orcEditarColuna('${esc(c.id)}')" class="w-6 h-6 rounded-lg text-[9px] cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)" title="Renomear coluna"><i class="fa-solid fa-pen"></i></button>
        <button onclick="orcRemoverColuna('${esc(c.id)}')" class="w-6 h-6 rounded-lg text-[9px] cursor-pointer" style="background:rgba(239,68,68,.1);color:#f87171" title="Remover coluna"><i class="fa-solid fa-trash"></i></button>`}
      </div>
      ${linhas || `<p class="text-[10px] text-center py-4 opacity-50">Vazia — adicione lançamentos.</p>`}
      <div class="flex items-center justify-between pt-1.5">
        ${fechado ? '' : `<button onclick="orcNovoItemColuna('${esc(c.id)}')" class="px-2.5 py-1 rounded-lg text-[9.5px] font-bold cursor-pointer" style="background:${t.cor}1c;color:${t.cor}"><i class="fa-solid fa-plus mr-1"></i>Item</button>`}
        <p class="text-[10px] font-extrabold" style="color:${t.cor}">${pagoTot ? moeda(pagoTot) : ''}${pend ? ` <span class="opacity-50 font-bold">· ${pend} pend.</span>` : ''}</p>
      </div>
    </div>`;
  };
  const pagos = [];
  for (const c of o.colunas || []){ if (c.lixeira) continue; for (const i of c.itens || []) if (i.pago && !i.lixeira) pagos.push({ ...i, _t: i.tipo === 'reembolso' && c.tipo !== 'reembolso' ? 'reembolso' : c.tipo, _col: c.nome }); }
  pagos.sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')) || String(a.criado_em || '').localeCompare(String(b.criado_em || '')));
  let acum = 0;
  const timeline = pagos.map(l => {
    const t = _ORC_TIPOS[l._t];
    acum = _orcR2(acum + (l._t === 'receita' ? num(l.valor) : -num(l.valor)));
    return `<div class="flex gap-2.5">
      <div class="flex flex-col items-center shrink-0" style="width:14px">
        <div class="w-2 h-2 rounded-full mt-1" style="background:${t.cor};box-shadow:0 0 0 3px ${t.cor}22"></div>
        <div class="flex-1 w-px" style="background:var(--border-color)"></div>
      </div>
      <div class="flex-1 min-w-0 pb-2.5">
        <div class="flex items-center gap-1.5">
          <span class="text-[8px] font-extrabold px-1.5 py-0.5 rounded-full uppercase" style="color:${t.cor};background:${t.cor}1c">${esc(l._col)}</span>
          <span class="text-[9px] opacity-50">${esc(_orcDataBr(l.data))}${l.forma_pagamento ? ' · ' + _orcRotuloForma(_orcForma(l.forma_pagamento)) : ''}</span>
        </div>
        <div class="flex items-center gap-2 mt-0.5">
          <p class="flex-1 text-[11px] font-bold truncate">${esc(l.descricao)}</p>
          <span class="text-[11px] font-extrabold shrink-0" style="color:${t.cor}">${t.sinal}${moeda(l.valor)}</span>
        </div>
        <p class="text-[8.5px] opacity-40">acumulado: ${moeda(acum)}</p>
      </div>
    </div>`;
  }).join('');
  const saldo = o.saldo_final || 0;
  const res = o.resultado || 0;
  const rotSaldo = saldo > 0 ? 'Saldo a reembolsar' : (saldo < 0 ? 'Reembolso excedente' : 'Quitado');
  let resumo = '';
  if ((o.total_receitas_qtd || 0) > 0)
    resumo += `<div class="flex-1 px-2 py-1.5 rounded-xl border text-center" style="border-color:var(--border-color);background:var(--bg-input)"><p class="text-[8px] uppercase font-bold opacity-60">Entradas</p><p class="text-[11px] font-extrabold" style="color:#34d399">${moeda(o.total_receitas)}</p></div>`;
  resumo += `<div class="flex-1 px-2 py-1.5 rounded-xl border text-center" style="border-color:var(--border-color);background:var(--bg-input)"><p class="text-[8px] uppercase font-bold opacity-60">Total de saídas</p><p class="text-[11px] font-extrabold" style="color:#f87171">${moeda(o.total_saidas)}</p></div>`;
  if ((o.total_reembolsos || 0) > 0)
    resumo += `<div class="flex-1 px-2 py-1.5 rounded-xl border text-center" style="border-color:var(--border-color);background:var(--bg-input)"><p class="text-[8px] uppercase font-bold opacity-60">Reembolsado</p><p class="text-[11px] font-extrabold" style="color:#34d399">- ${moeda(o.total_reembolsado)}</p></div>`;
  if ((o.total_saidas || 0) > 0 || (o.total_reembolsos || 0) > 0)
    resumo += `<div class="flex-1 px-2 py-1.5 rounded-xl border text-center" style="border-color:${saldo > 0 ? 'rgba(248,113,113,.4)' : 'rgba(52,211,153,.4)'};background:var(--bg-input)"><p class="text-[8px] uppercase font-bold opacity-60">Total atual — ${rotSaldo}</p><p class="text-[11px] font-extrabold" style="color:${saldo > 0 ? '#f87171' : '#34d399'}">${moeda(Math.abs(saldo))}</p></div>`;
  if ((o.total_receitas_qtd || 0) > 0)
    resumo += `<div class="flex-1 px-2 py-1.5 rounded-xl border text-center" style="border-color:${res >= 0 ? 'rgba(52,211,153,.45)' : 'rgba(248,113,113,.45)'};background:var(--bg-input)"><p class="text-[8px] uppercase font-bold opacity-60">Saldo do evento${res < 0 ? ' (déficit)' : ''}</p><p class="text-[11px] font-extrabold" style="color:${res >= 0 ? '#34d399' : '#f87171'}">${moeda(Math.abs(res))}</p></div>`;
  if (Math.abs(o.total_pendente || 0) > 0.004)
    resumo += `<div class="flex-1 px-2 py-1.5 rounded-xl border text-center" style="border-color:rgba(251,191,36,.45);background:var(--bg-input)"><p class="text-[8px] uppercase font-bold opacity-60">A confirmar</p><p class="text-[11px] font-extrabold" style="color:#fbbf24">${moeda(Math.abs(o.total_pendente))}</p></div>`;
  el('fin-sub').innerHTML = `
    <div class="space-y-3">
      <div class="border rounded-2xl p-3 space-y-2 ${o.arquivado ? 'opacity-70' : ''}" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex items-start gap-2">
          <div class="flex-1 min-w-0">
            <h3 class="text-sm font-extrabold">${esc(o.titulo)}</h3>
            ${o.cabecalho ? `<p class="text-[10px] opacity-70">${esc(o.cabecalho)}</p>` : ''}
          </div>
          <span class="text-[8.5px] font-extrabold px-2 py-0.5 rounded-full shrink-0" style="color:${st.cor};background:${st.cor}1c">${st.rot}</span>
          <button onclick="orcVoltar()" title="Voltar à lista" class="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-arrow-left text-xs"></i></button>
        </div>
        ${o.observacoes ? `<p class="text-[10px] opacity-70 whitespace-pre-wrap">${esc(o.observacoes)}</p>` : ''}
        <p class="text-[9px] opacity-50">Criado por ${esc(o.criado_por || '')}${o.finalizado_em ? ` · Finalizado em ${new Date(o.finalizado_em).toLocaleDateString('pt-BR')}` : ''}</p>
      </div>
      <div class="flex gap-1.5">
        ${fechado
          ? `<button onclick="orcAcao('reabrir')" class="flex-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#d97706,#f59e0b)"><i class="fa-solid fa-lock-open mr-1"></i>Reabrir</button>`
          : `<button onclick="orcAcao('finalizar')" class="flex-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#16a34a,#22c55e)"><i class="fa-solid fa-flag-checkered mr-1"></i>Finalizar</button>`}
        <button onclick="orcWhatsApp()" class="flex-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#16a34a,#25d366)"><i class="fa-brands fa-whatsapp mr-1"></i>WhatsApp</button>
        <button onclick="orcPdf()" class="flex-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#dc2626,#ef4444)"><i class="fa-solid fa-file-pdf mr-1"></i>PDF</button>
        <button onclick="orcMenuAcoes()" class="w-9 px-2.5 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer shrink-0" style="background:var(--bg-input);color:var(--text-main);border:1px solid var(--border-color)" title="Mais ações"><i class="fa-solid fa-ellipsis-vertical"></i></button>
      </div>
      <div id="orc-menu-acoes" class="hidden border rounded-2xl p-2 space-y-1" style="background:var(--bg-card);border-color:var(--border-color)">
        ${o.arquivado ? '' : `<button onclick="orcNovo(true)" class="w-full text-left px-3 py-2 rounded-xl text-[11px] font-bold cursor-pointer" style="color:var(--text-main)"><i class="fa-solid fa-pen mr-2 opacity-60"></i>Editar evento</button>`}
        ${o.arquivado
          ? `<button onclick="orcAcao('desarquivar')" class="w-full text-left px-3 py-2 rounded-xl text-[11px] font-bold cursor-pointer" style="color:var(--text-main)"><i class="fa-solid fa-box-open mr-2 opacity-60"></i>Desarquivar</button>`
          : `<button onclick="orcAcao('arquivar')" class="w-full text-left px-3 py-2 rounded-xl text-[11px] font-bold cursor-pointer" style="color:var(--text-main)"><i class="fa-solid fa-box-archive mr-2 opacity-60"></i>Arquivar</button>`}
        ${(() => { const n = (o.colunas || []).reduce((a, c) => a + (c.lixeira ? 1 + (c.itens || []).length : (c.itens || []).filter(i => i.lixeira).length), 0);
          return `<button onclick="orcLixeira()" class="w-full text-left px-3 py-2 rounded-xl text-[11px] font-bold cursor-pointer" style="color:${n ? '#f87171' : 'var(--text-main)'}"><i class="fa-solid fa-trash-can mr-2 opacity-60"></i>Lixeira${n ? ` (${n})` : ''}</button>`; })()}
        ${o.arquivado ? `<button onclick="orcAcao('excluir')" class="w-full text-left px-3 py-2 rounded-xl text-[11px] font-bold cursor-pointer" style="color:#f87171"><i class="fa-solid fa-trash mr-2 opacity-60"></i>Excluir evento</button>` : ''}
      </div>
      ${fechado ? '' : `<div class="flex gap-1.5">
        <button onclick="orcLancar()" class="flex-1 py-3 rounded-2xl text-xs font-extrabold text-white cursor-pointer" style="background:linear-gradient(135deg,#7c3aed,#8b5cf6);box-shadow:0 4px 18px rgba(124,58,237,.35)"><i class="fa-solid fa-plus mr-1.5"></i>Novo lançamento</button>
        <button onclick="orcEditarColuna('')" class="w-11 rounded-2xl text-xs font-bold cursor-pointer shrink-0" style="background:var(--bg-input);color:var(--text-main);border:1px solid var(--border-color)" title="Nova coluna"><i class="fa-solid fa-table-columns"></i></button>
      </div>`}
      <div class="space-y-2.5">${(o.colunas || []).filter(c => !c.lixeira).map(colCard).join('') || `<p class="text-xs text-center py-8 opacity-60">Sem colunas ainda — toque em <b>+ Novo lançamento</b> ou no botão de colunas.</p>`}</div>
      ${pagos.length ? `<div><p class="text-[9px] font-bold uppercase opacity-60 mb-1">Linha do tempo — confirmados</p><div class="border rounded-2xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">${timeline}</div></div>` : ''}
      <div><p class="text-[9px] font-bold uppercase opacity-60 mb-1">Resumo</p><div class="flex gap-1.5 flex-wrap">${resumo}</div></div>
      <div class="pb-4"></div>
    </div>`;
}

window.orcMenuAcoes = function(){ el('orc-menu-acoes')?.classList.toggle('hidden'); };
window.orcLancar = function(){
  const o = ORC.dados; if (!o) return;
  const ops = (o.colunas || []).map(c => {
    const t = _ORC_TIPOS[c.tipo];
    return `<button onclick="orcFecharModal();orcNovoItemColuna('${esc(c.id)}')" class="w-full flex items-center gap-3 px-3 py-3 rounded-2xl border text-left cursor-pointer" style="border-color:var(--border-color);background:var(--bg-input)">
      <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background:${t.cor}1c;color:${t.cor}"><i class="fa-solid ${t.ico}"></i></span>
      <span class="flex-1"><span class="block text-xs font-extrabold">${esc(c.nome)}</span><span class="block text-[9.5px] opacity-60">${t.rot} · ${c.itens.length} item(ns)</span></span>
      <i class="fa-solid fa-chevron-right opacity-30 text-xs"></i></button>`;
  }).join('');
  _orcModal(`<h3 class="text-sm font-extrabold mb-1">Novo lançamento</h3>
    <p class="text-[10px] opacity-60 mb-3">Em qual coluna vai entrar?</p>
    <div class="space-y-2">${ops || '<p class="text-xs text-center py-4 opacity-60">Nenhuma coluna — crie uma abaixo.</p>'}</div>
    <button onclick="orcFecharModal();orcEditarColuna('')" class="w-full mt-2.5 py-2.5 rounded-xl text-[11px] font-bold cursor-pointer" style="background:var(--bg-input);color:var(--text-main);border:1px dashed var(--border-color)"><i class="fa-solid fa-table-columns mr-1.5"></i>Nova coluna</button>`);
};

/* ---------- modal de cabeçalho / edição ---------- */
window.orcNovo = function(edicao){
  const o = edicao ? ORC.dados : {};
  _orcModal(`<h3 class="text-sm font-extrabold mb-3">${edicao ? 'Editar evento' : 'Novo evento'}</h3>
    <div class="space-y-2.5">
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Título *</span><input id="orcm-titulo" value="${esc(o.titulo || '')}" placeholder="Ex.: Reforma do teto — Sede" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Cabeçalho / contexto</span><input id="orcm-cab" value="${esc(o.cabecalho || '')}" placeholder="Ex.: Obra aprovada em assembleia 12/09" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Observações</span><textarea id="orcm-obs" rows="3" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${esc(o.observacoes || '')}</textarea></div>
      <button onclick="orcSalvarCabecalho()" class="w-full py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#059669,#10b981)"><i class="fa-solid fa-floppy-disk mr-1"></i>Salvar evento</button>
    </div>`);
};
window.orcFecharModal = function(){ el('orc-modal')?.classList.add('hidden'); };
function _orcModal(inner){
  let m = el('orc-modal');
  if (!m){
    const host = document.createElement('div');
    host.innerHTML = `<div id="orc-modal" class="hidden fixed inset-0 z-[80] flex items-center justify-center px-4" style="background:rgba(0,0,0,.55)">
      <div class="w-full max-w-lg max-h-[82vh] overflow-y-auto rounded-3xl border p-4" style="background:var(--bg-surface);border-color:var(--border-color)">
        <div id="orc-modal-corpo"></div>
        <button onclick="orcFecharModal()" class="w-full mt-3 py-2 rounded-xl text-xs font-bold cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)">Cancelar</button>
      </div></div>`;
    document.body.appendChild(host.firstElementChild);
    m = el('orc-modal');
  }
  el('orc-modal-corpo').innerHTML = inner;
  m.classList.remove('hidden');
}
window.orcSalvarCabecalho = async function(){
  const dados = {
    id: ORC.dados?.id || '',
    titulo: el('orcm-titulo').value.trim(),
    cabecalho: el('orcm-cab').value.trim(),
    observacoes: el('orcm-obs').value.trim(),
  };
  if (!dados.titulo){ toast('Informe um título.'); return; }
  try {
    const lista = await orcCarregarDados();
    const agora = orcHora();
    let novoId = dados.id;
    if (dados.id){
      const o = lista.find(x => x.id === dados.id && !x.excluido_em);
      if (!o){ toast('Evento não encontrado.'); return; }
      Object.assign(o, { titulo: dados.titulo, cabecalho: dados.cabecalho,
        observacoes: dados.observacoes, atualizado_em: agora });
      delete o.valor_previsto;
    } else {
      novoId = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      lista.push({ id: novoId, titulo: dados.titulo, cabecalho: dados.cabecalho,
        observacoes: dados.observacoes,
        status: 'aberto', arquivado: 0,
        criado_por: sessao()?.usuario?.nome || 'Mobile',
        criado_em: agora, atualizado_em: agora, finalizado_em: '', excluido_em: '', itens: [], reembolsos: [],
        colunas: [{ id: crypto.randomUUID().replace(/-/g, '').slice(0, 12), nome: 'Saídas', tipo: 'saida', itens: [] }] });
    }
    await orcGravarDados(lista);
    toast(dados.id ? 'Evento atualizado.' : 'Evento criado.');
    orcFecharModal();
    orcAbrir(novoId);
  } catch(e){ toast(e.message || 'Falha ao salvar.'); }
};

/* ---------- colunas e lançamentos ---------- */
const _ORC_ROT = { saida: 'saída', reembolso: 'reembolso', receita: 'receita' };
window.orcNovoItemColuna = function(colId){
  const c = (ORC.dados?.colunas || []).find(x => x.id === colId);
  _orcModalItem(null, c?.tipo || 'saida', colId);
};
window.orcEditarItem = function(itemId){
  const o = ORC.dados; if (!o) return;
  for (const c of (o.colunas || [])){
    const i = (c.itens || []).find(x => x.id === itemId);
    if (i) return _orcModalItem(i, c.tipo, c.id);
  }
};
function _orcModalItem(i, tipo, colId){
  const nat = i?.tipo === 'reembolso' ? 'reembolso' : '';
  const efetivo = nat || tipo;
  const rem = efetivo === 'reembolso';
  const rot = _ORC_ROT[efetivo] || 'saída';
  const titulo = (i ? 'Editar ' : 'Nova ') + rot;
  const formaAtual = _orcForma(i?.forma_pagamento) || 'pix';
  const selForma = rem ? '' : `<div id="orci-forma-wrap"><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Forma de ${tipo === 'receita' ? 'recebimento' : 'pagamento'}</span><select id="orci-forma" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${Object.keys(ORC_FORMAS).map(f => `<option value="${f}" ${f === formaAtual ? 'selected' : ''}>${ORC_FORMAS[f]}</option>`).join('')}</select></div>`;
  const selNat = tipo === 'saida' ? `<div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Natureza</span><select id="orci-natureza" onchange="el('orci-forma-wrap')?.classList.toggle('hidden', this.value==='reembolso')" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="" ${nat ? '' : 'selected'}>Saída — gasto/pagamento</option><option value="reembolso" ${nat ? 'selected' : ''}>Reembolso — abate desta coluna</option></select></div>` : '';
  const ph = rem ? 'Ex.: Devolução de troco' : (tipo === 'receita' ? 'Ex.: Oferta do evento, venda de almoço' : 'Ex.: Compra de material');
  const grad = rem || tipo === 'receita' ? '#059669,#10b981' : '#0ea5e9,#0284c7';
  _orcModal(`<h3 class="text-sm font-extrabold mb-3">${titulo}</h3>
    <div class="space-y-2.5">
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Data</span><input id="orci-data" type="date" value="${esc(i?.data || new Date().toISOString().slice(0,10))}" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Descrição *</span><input id="orci-desc" value="${esc(i?.descricao || '')}" placeholder="${ph}" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
      ${selForma}
      ${selNat}
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Valor (R$)</span><input id="orci-valor" value="${i ? String(num(i.valor).toFixed(2)).replace('.', ',') : ''}" placeholder="0,00" inputmode="decimal" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
      <label class="flex items-center gap-2 text-[11px] font-bold cursor-pointer" style="color:var(--text-main)"><input type="checkbox" id="orci-pago" ${i ? (i.pago ? 'checked' : '') : ''} class="accent-emerald-500 w-4 h-4">Já confirmado (vai pra linha do tempo)</label>
      <button onclick="orcSalvarItem('${i ? esc(i.id) : ''}','${colId || ''}','${tipo}')" class="w-full py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,${grad})"><i class="fa-solid fa-floppy-disk mr-1"></i>Salvar ${rot}</button>
    </div>`);
}
window.orcMoverItem = function(itemId){
  const o = ORC.dados; if (!o) return;
  if (o.status === 'finalizado'){ toast('Evento finalizado — reabra para alterar.'); return; }
  let src = null, item = null;
  for (const c of (o.colunas || [])){
    const h = (c.itens || []).find(x => x.id === itemId);
    if (h){ src = c; item = h; break; }
  }
  if (!item) return;
  const dests = (o.colunas || []).filter(c => !c.lixeira && c.id !== src.id);
  if (!dests.length){ toast('Não há outra coluna para receber o lançamento.'); return; }
  const ops = dests.map(c => {
    const t = _ORC_TIPOS[c.tipo];
    return `<button onclick="orcConfirmarMover('${esc(itemId)}','${esc(c.id)}')" class="w-full flex items-center gap-3 px-3 py-3 rounded-2xl border cursor-pointer" style="border-color:var(--border-color);background:var(--bg-card)">
      <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background:${t.cor}1c;color:${t.cor}"><i class="fa-solid ${t.ico}"></i></span>
      <span class="flex-1 text-left"><span class="block text-xs font-extrabold">${esc(c.nome)}</span><span class="block text-[9.5px] opacity-60">${t.rot} · ${(c.itens || []).filter(i => !i.lixeira).length} lançamento(s)</span></span>
      <i class="fa-solid fa-chevron-right opacity-30 text-xs"></i></button>`;
  }).join('');
  _orcModal(`<h3 class="text-sm font-extrabold mb-1">Mover lançamento</h3>
    <p class="text-[10px] opacity-60 mb-3"><b>${esc(item.descricao)}</b> · ${moeda(item.valor)} — sai de "${esc(src.nome)}". Para onde vai?</p>
    <div class="space-y-2">${ops}</div>`);
};
window.orcConfirmarMover = async function(itemId, destId){
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    if (o.status === 'finalizado'){ toast('Evento finalizado — reabra para alterar.'); return; }
    _orcColunas(o);
    let src = null, idx = -1;
    for (const c of o.colunas){ idx = (c.itens || []).findIndex(x => x.id === itemId); if (idx >= 0){ src = c; break; } }
    const dst = o.colunas.find(x => x.id === destId);
    if (!src || !dst){ toast('Coluna não encontrada.'); return; }
    const [item] = src.itens.splice(idx, 1);
    dst.itens = dst.itens || [];
    dst.itens.push(item);
    o.atualizado_em = orcHora();
    await orcGravarDados(lista);
    orcFecharModal();
    orcAbrir(ORC.id);
    toast(`Movido para "${dst.nome}".`);
  } catch(e){ toast(e.message || 'Falha ao mover.'); }
};
window.orcSalvarItem = async function(itemId, colId, tipo){
  const nat = tipo === 'saida' ? (el('orci-natureza')?.value || '') : '';
  const rem = tipo === 'reembolso' || nat === 'reembolso';
  const rot = _ORC_ROT[rem ? 'reembolso' : tipo] || 'saída';
  const dados = {
    tipo: nat,
    data: el('orci-data').value,
    descricao: el('orci-desc').value.trim(),
    valor: parseValor(el('orci-valor').value),
    forma_pagamento: rem ? '' : _orcForma(el('orci-forma')?.value),
    pago: el('orci-pago')?.checked ? 1 : 0,
  };
  if (!dados.descricao){ toast('Informe a descrição.'); return; }
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    if (o.status === 'finalizado'){ toast(`Evento finalizado — reabra para lançar.`); return; }
    _orcColunas(o);
    if (itemId){
      let i = null, cHit = null;
      for (const c of o.colunas){ i = (c.itens || []).find(x => x.id === itemId); if (i){ cHit = c; break; } }
      if (!i){ toast('Lançamento não encontrado.'); return; }
      Object.assign(i, { data: dados.data, descricao: dados.descricao, valor: dados.valor, pago: dados.pago, tipo: dados.tipo });
      i.forma_pagamento = (cHit.tipo === 'reembolso' || i.tipo === 'reembolso') ? '' : dados.forma_pagamento;
    } else {
      const c = o.colunas.find(x => x.id === colId);
      if (!c){ toast('Coluna não encontrada.'); return; }
      c.itens = c.itens || [];
      c.itens.push({ id: crypto.randomUUID().replace(/-/g, '').slice(0, 12),
        data: dados.data || new Date().toISOString().slice(0, 10),
        descricao: dados.descricao, valor: dados.valor, pago: dados.pago,
        forma_pagamento: dados.forma_pagamento, tipo: dados.tipo || '', criado_em: orcHora() });
    }
    o.atualizado_em = orcHora();
    await orcGravarDados(lista);
    toast(itemId ? 'Lançamento atualizado.' : `${rot[0].toUpperCase()}${rot.slice(1)} lançada.`);
    orcFecharModal();
    orcAbrir(ORC.id);
  } catch(e){ toast(e.message || 'Falha ao salvar.'); }
};
window.orcTogglePago = async function(itemId){
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    if (o.status === 'finalizado'){ toast('Evento finalizado — reabra para alterar.'); return; }
    _orcColunas(o);
    for (const c of o.colunas){
      const i = (c.itens || []).find(x => x.id === itemId);
      if (i){ i.pago = i.pago ? 0 : 1; break; }
    }
    o.atualizado_em = orcHora();
    await orcGravarDados(lista);
    orcAbrir(ORC.id);
  } catch(e){ toast(e.message || 'Falha ao alterar.'); }
};
window.orcEditarColuna = function(colId){
  const c = (ORC.dados?.colunas || []).find(x => x.id === colId);
  _orcModal(`<h3 class="text-sm font-extrabold mb-3">${c ? 'Renomear coluna' : 'Nova coluna'}</h3>
    <div class="space-y-2.5">
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Nome da coluna *</span><input id="orcc-nome" value="${esc(c?.nome || '')}" placeholder="Ex.: Pagamento do som, Inscrições, Reembolsos" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Tipo</span><select id="orcc-tipo" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
        <option value="saida" ${c?.tipo === 'saida' ? 'selected' : ''}>Saída — gasto/pagamento</option>
        <option value="receita" ${c?.tipo === 'receita' ? 'selected' : ''}>Entrada — dinheiro que entrou</option>
        <option value="reembolso" ${c?.tipo === 'reembolso' ? 'selected' : ''}>Reembolso — abate do total</option>
      </select></div>
      <button onclick="orcSalvarColuna('${colId || ''}')" class="w-full py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#7c3aed,#8b5cf6)"><i class="fa-solid fa-floppy-disk mr-1"></i>Salvar coluna</button>
    </div>`);
};
window.orcSalvarColuna = async function(colId){
  const nome = el('orcc-nome').value.trim();
  const tipo = el('orcc-tipo').value;
  if (!nome){ toast('Informe o nome da coluna.'); return; }
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    if (o.status === 'finalizado'){ toast('Evento finalizado — reabra para alterar.'); return; }
    _orcColunas(o);
    if (colId){
      const c = o.colunas.find(x => x.id === colId);
      if (!c){ toast('Coluna não encontrada.'); return; }
      c.nome = nome; c.tipo = tipo;
    } else {
      o.colunas.push({ id: crypto.randomUUID().replace(/-/g, '').slice(0, 12), nome, tipo, itens: [] });
    }
    o.atualizado_em = orcHora();
    await orcGravarDados(lista);
    toast(colId ? 'Coluna atualizada.' : 'Coluna criada.');
    orcFecharModal();
    orcAbrir(ORC.id);
  } catch(e){ toast(e.message || 'Falha ao salvar.'); }
};
window.orcRemoverColuna = async function(colId){
  const c = (ORC.dados?.colunas || []).find(x => x.id === colId);
  if (!c) return;
  const qtd = (c.itens || []).filter(i => !i.lixeira).length;
  if (!await rcmConfirmar({ titulo:'Mover para a lixeira', icone:'fa-table-columns', cor:'#ef4444', okTexto:'Mover',
      msg:`Remover a coluna <b>"${esc(c.nome)}"</b>?${qtd ? ` Os <b>${qtd}</b> lançamento(s) vão junto.` : ''}<br>Você pode restaurar depois na <b>Lixeira</b>.` })) return;
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    if (o.status === 'finalizado'){ toast('Evento finalizado — reabra para remover.'); return; }
    _orcColunas(o);
    const col = o.colunas.find(x => x.id === colId);
    if (!col){ toast('Coluna não encontrada.'); return; }
    col.lixeira = 1; col.lixeira_em = orcHora();
    o.atualizado_em = orcHora();
    _orcSinc(o);
    await orcGravarDados(lista);
    toast('Coluna movida para a lixeira.');
    orcAbrir(ORC.id);
  } catch(e){ toast(e.message || 'Falha ao remover.'); }
};
window.orcRemoverItem = async function(itemId){
  if (!await rcmConfirmar({ titulo:'Mover para a lixeira', icone:'fa-trash', cor:'#ef4444', okTexto:'Mover',
      msg:'Remover este lançamento do evento?<br>Ele vai para a <b>Lixeira</b> e pode ser restaurado.' })) return;
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    if (o.status === 'finalizado'){ toast('Evento finalizado — reabra para remover.'); return; }
    _orcColunas(o);
    let achou = false;
    for (const c of o.colunas) for (const i of c.itens || [])
      if (i.id === itemId){ i.lixeira = 1; i.lixeira_em = orcHora(); achou = true; }
    if (!achou){ toast('Lançamento não encontrado.'); return; }
    o.atualizado_em = orcHora();
    _orcSinc(o);
    await orcGravarDados(lista);
    toast('Lançamento movido para a lixeira.');
    orcAbrir(ORC.id);
  } catch(e){ toast(e.message || 'Falha ao remover.'); }
};

/* ---------- lixeira do evento ---------- */
window.orcLixeira = function(){
  const o = ORC.dados; if (!o) return;
  el('orc-lixeira')?.remove();
  const colsLix = (o.colunas || []).filter(c => c.lixeira);
  const itensLix = [];
  for (const c of (o.colunas || [])){
    if (c.lixeira) continue;
    for (const i of c.itens || []) if (i.lixeira) itensLix.push({ ...i, _col: c.nome, _tipo: c.tipo });
  }
  const vazio = !colsLix.length && !itensLix.length;
  const dataLix = em => em ? ` · excluído ${esc(_orcDataBr(em))}` : '';
  const linhaC = c => `
    <div class="flex items-center gap-2 py-2 border-b" style="border-color:var(--border-color)">
      <i class="fa-solid fa-table-columns text-[10px] shrink-0" style="color:${_ORC_TIPOS[c.tipo]?.cor || '#94a3b8'}"></i>
      <div class="flex-1 min-w-0"><p class="text-[11px] font-bold truncate">${esc(c.nome)}</p>
      <p class="text-[9px] opacity-50">Coluna inteira · ${(c.itens || []).length} lançamento(s)${dataLix(c.lixeira_em)}</p></div>
      <button onclick="orcRestaurarColuna('${esc(c.id)}')" class="px-2.5 py-1.5 rounded-lg text-[10px] font-bold shrink-0" style="background:rgba(52,211,153,.15);color:#34d399"><i class="fa-solid fa-rotate-left mr-1"></i>Restaurar</button>
    </div>`;
  const linhaI = i => `
    <div class="flex items-center gap-2 py-2 border-b" style="border-color:var(--border-color)">
      <i class="fa-solid fa-receipt text-[10px] opacity-40 shrink-0"></i>
      <div class="flex-1 min-w-0"><p class="text-[11px] font-bold truncate">${esc(i.descricao)}</p>
      <p class="text-[9px] opacity-50">${esc(i._col)} · ${esc(_orcDataBr(i.data))} · ${moeda(i.valor)}${dataLix(i.lixeira_em)}</p></div>
      <button onclick="orcRestaurarItem('${esc(i.id)}')" class="w-8 h-8 rounded-lg text-[10px] shrink-0" style="background:rgba(52,211,153,.15);color:#34d399" title="Restaurar"><i class="fa-solid fa-rotate-left"></i></button>
      <button onclick="orcExcluirItemLixeira('${esc(i.id)}')" class="w-8 h-8 rounded-lg text-[10px] shrink-0" style="background:rgba(239,68,68,.12);color:#f87171" title="Apagar de vez"><i class="fa-solid fa-xmark"></i></button>
    </div>`;
  document.body.insertAdjacentHTML('beforeend', `
    <div id="orc-lixeira" class="fixed inset-0 z-[99] flex items-end justify-center" style="background:rgba(0,0,0,.6);backdrop-filter:blur(3px)">
      <div class="w-full max-w-md rounded-t-3xl p-4 space-y-2.5" style="background:var(--bg-card);border:1px solid var(--border-color);max-height:82vh;display:flex;flex-direction:column">
        <div class="flex items-center gap-2">
          <i class="fa-solid fa-trash-can" style="color:#f87171"></i>
          <p class="flex-1 text-[12px] font-extrabold">Lixeira do evento</p>
          <button onclick="document.getElementById('orc-lixeira')?.remove()" class="w-8 h-8 rounded-lg text-[11px]" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="overflow-auto" style="flex:1">${vazio
          ? '<p class="text-[11px] text-center py-8 opacity-50">Lixeira vazia — nada para recuperar.</p>'
          : colsLix.map(linhaC).join('') + itensLix.map(linhaI).join('')}</div>
        ${vazio ? '' : `<button onclick="orcEsvaziarLixeira()" class="w-full py-2.5 rounded-xl text-[11px] font-bold border" style="border-color:rgba(239,68,68,.45);color:#f87171"><i class="fa-solid fa-trash-can mr-1"></i>Esvaziar lixeira — apaga de vez</button>`}
        <p class="text-[9px] opacity-50 text-center">Excluídos ficam aqui até esvaziar — restaure quando quiser.</p>
      </div>
    </div>`);
  el('orc-lixeira').addEventListener('click', e => { if (e.target.id === 'orc-lixeira') e.target.remove(); });
};
window.orcRestaurarItem = async function(itemId){
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    _orcColunas(o);
    let achou = false, colAlvo = null;
    for (const c of o.colunas) for (const i of c.itens || [])
      if (i.id === itemId){ i.lixeira = 0; i.lixeira_em = ''; achou = true; colAlvo = c; }
    if (!achou){ toast('Lançamento não encontrado.'); return; }
    if (colAlvo?.lixeira){ colAlvo.lixeira = 0; colAlvo.lixeira_em = ''; }
    o.atualizado_em = orcHora();
    _orcSinc(o);
    await orcGravarDados(lista);
    toast('Lançamento restaurado.');
    el('orc-lixeira')?.remove();
    await orcAbrir(ORC.id);
    orcLixeira();
  } catch(e){ toast(e.message || 'Falha ao restaurar.'); }
};
window.orcRestaurarColuna = async function(colId){
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    _orcColunas(o);
    const c = o.colunas.find(x => x.id === colId);
    if (!c){ toast('Coluna não encontrada.'); return; }
    c.lixeira = 0; c.lixeira_em = '';
    o.atualizado_em = orcHora();
    _orcSinc(o);
    await orcGravarDados(lista);
    toast('Coluna restaurada.');
    el('orc-lixeira')?.remove();
    await orcAbrir(ORC.id);
    orcLixeira();
  } catch(e){ toast(e.message || 'Falha ao restaurar.'); }
};
window.orcExcluirItemLixeira = async function(itemId){
  if (!await rcmConfirmar({ titulo:'Excluir definitivamente', icone:'fa-xmark', cor:'#ef4444', okTexto:'Apagar',
      msg:'Apagar este lançamento <b>de vez</b>?<br>Não dá para desfazer.' })) return;
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    _orcColunas(o);
    for (const c of o.colunas) c.itens = (c.itens || []).filter(x => x.id !== itemId);
    o.atualizado_em = orcHora();
    _orcSinc(o);
    await orcGravarDados(lista);
    toast('Lançamento apagado.');
    el('orc-lixeira')?.remove();
    await orcAbrir(ORC.id);
    orcLixeira();
  } catch(e){ toast(e.message || 'Falha ao excluir.'); }
};
window.orcEsvaziarLixeira = async function(){
  if (!await rcmConfirmar({ titulo:'Esvaziar lixeira', icone:'fa-trash-can', cor:'#ef4444', okTexto:'Apagar tudo',
      msg:'Apagar <b>definitivamente</b> tudo que está na lixeira do evento?<br>Essa ação não pode ser desfeita.' })) return;
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    _orcColunas(o);
    o.colunas = o.colunas.filter(c => !c.lixeira);
    for (const c of o.colunas) c.itens = (c.itens || []).filter(i => !i.lixeira);
    o.atualizado_em = orcHora();
    _orcSinc(o);
    await orcGravarDados(lista);
    toast('Lixeira esvaziada.');
    el('orc-lixeira')?.remove();
    orcAbrir(ORC.id);
  } catch(e){ toast(e.message || 'Falha ao esvaziar.'); }
};

/* ---------- status / exportações ---------- */
window.orcAcao = async function(acao){
  const conf = {
    finalizar: { titulo:'Finalizar evento', icone:'fa-flag-checkered', cor:'#22c55e', okTexto:'Finalizar', msg:'Finalizar este evento? Lançamentos ficam bloqueados até reabrir.' },
    reabrir: { titulo:'Reabrir evento', icone:'fa-lock-open', cor:'#f59e0b', okTexto:'Reabrir', msg:'Reabrir o evento para novos lançamentos?' },
    arquivar: { titulo:'Arquivar evento', icone:'fa-box-archive', cor:'#64748b', okTexto:'Arquivar', msg:'Arquivar este evento? Ele sai da lista principal.' },
    desarquivar: { titulo:'Desarquivar evento', icone:'fa-box-open', cor:'#64748b', okTexto:'Desarquivar', msg:'Desarquivar este evento?' },
    excluir: { titulo:'Excluir evento', icone:'fa-trash', cor:'#ef4444', okTexto:'Excluir', msg:'Excluir <b>definitivamente</b> este evento?' } };
  if (conf[acao] && !await rcmConfirmar(conf[acao])) return;
  try {
    const lista = await orcCarregarDados();
    const o = lista.find(x => x.id === ORC.id && !x.excluido_em);
    if (!o){ toast('Evento não encontrado.'); return; }
    const agora = orcHora();
    const msgs = { finalizar: 'Evento finalizado.', reabrir: 'Evento reaberto.',
      arquivar: 'Evento arquivado.', desarquivar: 'Evento desarquivado.', excluir: 'Evento excluído.' };
    if (acao === 'finalizar'){ o.status = 'finalizado'; o.finalizado_em = agora; }
    else if (acao === 'reabrir'){ o.status = 'aberto'; o.finalizado_em = ''; }
    else if (acao === 'arquivar') o.arquivado = 1;
    else if (acao === 'desarquivar') o.arquivado = 0;
    else if (acao === 'excluir') o.excluido_em = agora;
    else { toast('Ação inválida.'); return; }
    o.atualizado_em = agora;
    await orcGravarDados(lista);
    toast(msgs[acao]);
    if (acao === 'excluir') return orcVoltar();
    orcAbrir(ORC.id);
  } catch(e){ toast(e.message || 'Falha na ação.'); }
};

function _orcTextoWhats(o){
  const L = [];
  L.push('*SGE — EVENTO DIVERSO DA TESOURARIA*', '', `*${o.titulo || 'Evento'}*`);
  if (o.cabecalho) L.push(`_${o.cabecalho}_`);
  const st = [];
  st.push(o.status === 'finalizado' ? 'FINALIZADO' : 'EM ANDAMENTO');
  if (o.arquivado) st.push('ARQUIVADO');
  L.push('', `Status: ${st.join(' · ')}`, '');
  if ((o.receitas || []).length){
    L.push('*ENTRADAS DO EVENTO*');
    for (const r of o.receitas) L.push(`• ${_orcDataBr(r.data)} — ${r.descricao} (${_orcRotuloForma(_orcForma(r.forma_pagamento))}) — *${moeda(r.valor)}*`);
    L.push(`*Total de entradas: ${moeda(o.total_receitas)}*`, '');
  }
  L.push('*SAÍDAS*');
  for (const i of (o.itens || [])) L.push(`• ${_orcDataBr(i.data)} — ${i.descricao} (${_orcRotuloForma(_orcForma(i.forma_pagamento))}) — *${moeda(i.valor)}*`);
  const sub = o.subtotais_forma || {};
  const partes = Object.keys(sub).sort().filter(k => sub[k]).map(k => `${_orcRotuloForma(k)} ${moeda(sub[k])}`);
  if (partes.length) L.push(`_${partes.join(' · ')}_`);
  L.push('', `*Total de saídas: ${moeda(o.total_saidas)}*`);
  if ((o.reembolsos || []).length){
    L.push('', '*REEMBOLSOS*');
    for (const r of o.reembolsos) L.push(`• ${_orcDataBr(r.data)} — ${r.descricao} — *${moeda(r.valor)}*`);
    L.push(`*Total reembolsado: ${moeda(o.total_reembolsado)}*`);
    L.push(`*Saldo a reembolsar: ${moeda(o.saldo_final)}*`);
  }
  if ((o.receitas || []).length){
    const res = o.resultado || 0;
    L.push('', `*Saldo do evento${res < 0 ? ' (déficit)' : ''}: ${moeda(Math.abs(res))}*`);
  }
  if (o.observacoes) L.push('', `Obs.: ${o.observacoes}`);
  L.push('', '_Gerado pelo SGE_');
  return L.join('\n');
}
window.orcWhatsApp = function(){
  const o = ORC.dados; if (!o) return;
  window.open(`https://wa.me/?text=${encodeURIComponent(_orcTextoWhats(o))}`, '_blank');
};
window.orcPdf = function(){
  const o = ORC.dados; if (!o) return;
  if (typeof window.jspdf === 'undefined'){ toast('Biblioteca de PDF não carregou.'); return; }
  const doc = new window.jspdf.jsPDF();
  const larg = doc.internal.pageSize.getWidth();
  const alt = doc.internal.pageSize.getHeight();
  const ML = 14, MR = larg - 14;
  const AZUL = [18, 53, 95], AZUL_C = [232, 238, 246], DOURADO = [201, 162, 39];
  const VERDE = [15, 122, 77], VERDE_C = [230, 244, 236];
  const VERM = [179, 38, 30], VERM_C = [253, 236, 235];
  const AMBAR = [180, 83, 9], AMBAR_C = [253, 243, 227];
  const TEAL = [14, 116, 144];
  const CINZA = [95, 107, 122], BORDA = [195, 204, 216], FUNDO = [245, 247, 250];
  const emitido = new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const operador = sessao()?.usuario?.nome || 'Sistema';

  const status = (o.status === 'finalizado' ? 'FINALIZADO' : 'EM ANDAMENTO') + (o.arquivado ? ' · ARQUIVADO' : '');

  // ---- Faixa de cabeçalho -----------------------------------------------------
  doc.setFillColor(...AZUL); doc.rect(0, 0, larg, 28, 'F');
  doc.setFillColor(...DOURADO); doc.rect(0, 28, larg, 1.4, 'F');
  doc.setTextColor(159, 185, 217); doc.setFontSize(6.5); doc.setFont(undefined, 'normal');
  doc.text('SGE — RORAINÓPOLIS', ML, 6);
  doc.text('RELATÓRIO DE EVENTO — TESOURARIA', ML, 10);
  doc.setTextColor(255, 255, 255); doc.setFontSize(14); doc.setFont(undefined, 'bold');
  doc.text(doc.splitTextToSize(String(o.titulo || 'Evento'), larg - 70), ML, 17.5);
  if (o.cabecalho){
    doc.setFontSize(7.5); doc.setFont(undefined, 'normal'); doc.setTextColor(215, 227, 242);
    doc.text(doc.splitTextToSize(String(o.cabecalho), larg - 70), ML, 23);
  }
  // chip de status à direita
  const chipTxt = status;
  doc.setFontSize(6.5); doc.setFont(undefined, 'bold');
  const chipW = doc.getTextWidth(chipTxt) + 8;
  doc.setFillColor(...(o.status === 'finalizado' ? VERDE : AMBAR));
  doc.roundedRect(MR - chipW, 5, chipW, 5.5, 1.2, 1.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.text(chipTxt, MR - chipW / 2, 8.6, { align: 'center' });
  doc.setFont(undefined, 'normal'); doc.setTextColor(215, 227, 242); doc.setFontSize(6.5);
  doc.text(`Emitido em ${emitido}`, MR, 16.5, { align: 'right' });

  let y = 34;

  // ---- Caixa de metadados ------------------------------------------------------
  const metas = [['CRIADO EM', _orcDataBr(o.criado_em)], ['RESPONSÁVEL', String(o.criado_por || 'Sistema')]];
  if (o.finalizado_em) metas.push(['FINALIZADO EM', _orcDataBr(o.finalizado_em)]);
  const wMeta = (MR - ML) / metas.length;
  doc.setFillColor(...FUNDO); doc.setDrawColor(...BORDA); doc.setLineWidth(0.25);
  doc.rect(ML, y, MR - ML, 11, 'FD');
  metas.forEach(([lbl, val], i) => {
    const x = ML + i * wMeta;
    if (i) doc.line(x, y, x, y + 11);
    doc.setFontSize(6); doc.setFont(undefined, 'normal'); doc.setTextColor(...CINZA);
    doc.text(lbl, x + 3, y + 3.6);
    doc.setFontSize(8); doc.setFont(undefined, 'bold'); doc.setTextColor(34, 48, 63);
    doc.text(doc.splitTextToSize(val, wMeta - 6)[0], x + 3, y + 8.4);
  });
  y += 16;

  // ---- Painel de resumo ---------------------------------------------------------
  const kpis = [];
  if (o.total_receitas) kpis.push(['ENTRADAS', moeda(o.total_receitas), VERDE]);
  kpis.push(['SAÍDAS', moeda(o.total_saidas), AZUL]);
  if (o.total_reembolsado) kpis.push(['REEMBOLSOS', '- ' + moeda(o.total_reembolsado), TEAL]);
  if (o.total_receitas){
    const res = o.resultado || 0;
    kpis.push(['RESULTADO', (res >= 0 ? '+ ' : '- ') + moeda(Math.abs(res)), res >= 0 ? VERDE : VERM]);
  }
  const pendTot = o.total_pendente || 0;
  if (pendTot) kpis.push(['A CONFIRMAR', moeda(pendTot), AMBAR]);
  if (kpis.length){
    const wk = (MR - ML) / kpis.length;
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...BORDA); doc.setLineWidth(0.3);
    doc.rect(ML, y, MR - ML, 12, 'FD');
    doc.setFillColor(...AZUL); doc.rect(ML, y, 1.2, 12, 'F');
    kpis.forEach(([lbl, val, cor], i) => {
      const xc = ML + i * wk + wk / 2;
      if (i) { doc.setDrawColor(...BORDA); doc.line(ML + i * wk, y, ML + i * wk, y + 12); }
      doc.setFontSize(6); doc.setFont(undefined, 'normal'); doc.setTextColor(...CINZA);
      doc.text(lbl, xc, y + 4, { align: 'center' });
      doc.setFontSize(10); doc.setFont(undefined, 'bold'); doc.setTextColor(...cor);
      doc.text(val, xc, y + 9.5, { align: 'center' });
    });
    y += 17;
  }

  // ---- Seções por coluna ----------------------------------------------------------
  doc.setFontSize(9); doc.setFont(undefined, 'bold'); doc.setTextColor(...AZUL);
  doc.text('LANÇAMENTOS POR COLUNA', ML, y); y += 3;

  const ROT = { saida: ['SAÍDA', AZUL], receita: ['RECEITA', VERDE], reembolso: ['REEMBOLSO', TEAL] };
  const cols = (o.colunas || []).filter(c => !c.lixeira);
  const quebra = (h) => { if (y + h > alt - 22){ doc.addPage(); y = 16; } };

  for (const c of cols){
    const [rot, cor] = ROT[c.tipo || 'saida'] || ROT.saida;
    const itens = (c.itens || []).filter(i => !i.lixeira)
      .sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')) || String(a.criado_em || '').localeCompare(String(b.criado_em || '')));
    const conf = itens.filter(i => i.pago);
    const pend = itens.filter(i => !i.pago);
    const totConf = conf.reduce((a, i) => a + (Number(i.valor) || 0), 0);
    const totPend = pend.reduce((a, i) => a + (Number(i.valor) || 0), 0);

    quebra(30);
    // faixa da coluna
    doc.setFillColor(...cor); doc.rect(ML, y, MR - ML, 6.5, 'F');
    doc.setTextColor(255, 255, 255); doc.setFontSize(8); doc.setFont(undefined, 'bold');
    doc.text(String(c.nome || 'Coluna').toUpperCase(), ML + 2.5, y + 4.4);
    doc.setFontSize(6); doc.setTextColor(223, 233, 245);
    doc.text(rot, MR - 2.5, y + 4.4, { align: 'right' });
    y += 6.5;

    doc.autoTable({
      startY: y,
      margin: { left: ML, right: ML },
      head: [['Data', 'Descrição', 'Forma', 'Valor (R$)', 'Situação']],
      body: itens.length
        ? itens.map(i => [_orcDataBr(i.data), i.descricao, (c.tipo === 'reembolso' ? '-' : _orcRotuloForma(_orcForma(i.forma_pagamento))), moeda(i.valor), i.pago ? 'Pago' : 'Pendente'])
        : [['-', 'Nenhum lançamento nesta coluna.', '-', '-', '-']],
      styles: { fontSize: 7.5, cellPadding: 1.6 },
      headStyles: { fillColor: FUNDO, textColor: CINZA, fontStyle: 'bold', fontSize: 6.5 },
      columnStyles: {
        0: { halign: 'center', cellWidth: 18 },
        2: { halign: 'center', cellWidth: 22 },
        3: { halign: 'right', cellWidth: 26 },
        4: { halign: 'center', cellWidth: 20 },
      },
      didParseCell: d => {
        if (d.section === 'body'){
          if (!itens.length) d.cell.styles.textColor = CINZA;
          else {
            const it = itens[d.row.index];
            if (it && !it.pago){ d.cell.styles.fillColor = AMBAR_C; d.cell.styles.textColor = [120, 90, 40]; }
            if (d.column.index === 4){
              d.cell.styles.fontStyle = 'bold'; d.cell.styles.fontSize = 6.5;
              d.cell.styles.textColor = (d.cell.raw === 'Pago') ? VERDE : AMBAR;
            }
          }
        }
      },
    });
    y = doc.lastAutoTable.finalY;

    // subtotal da coluna
    doc.setFillColor(...FUNDO); doc.setDrawColor(...BORDA);
    doc.rect(ML, y, MR - ML, 6, 'FD');
    doc.setFontSize(7); doc.setFont(undefined, 'normal'); doc.setTextColor(...CINZA);
    doc.text('Subtotal confirmado' + (pend.length ? `   ·   ${pend.length} pendente(s): ${moeda(totPend)}` : ''), ML + 3, y + 4);
    doc.setFont(undefined, 'bold'); doc.setFontSize(8.5); doc.setTextColor(...cor);
    doc.text(moeda(totConf), MR - 3, y + 4.2, { align: 'right' });
    y += 11;
  }

  // ---- Composição por forma de pagamento -------------------------------------------
  const boxForma = (sub, titulo, cor) => {
    const partes = Object.keys(ORC_FORMAS).filter(f => sub[f]).map(f => `${ORC_FORMAS[f].toUpperCase()}: ${moeda(sub[f])}`);
    if (sub.outros) partes.push(`NÃO INFORMADO: ${moeda(sub.outros)}`);
    if (!partes.length) return;
    quebra(16);
    doc.setFontSize(6.5); doc.setFont(undefined, 'normal'); doc.setTextColor(...CINZA);
    doc.text(titulo, ML, y); y += 2;
    const wk = (MR - ML) / partes.length;
    doc.setFillColor(...FUNDO); doc.setDrawColor(...BORDA); doc.setLineWidth(0.25);
    doc.rect(ML, y, MR - ML, 9, 'FD');
    partes.forEach((p, i) => {
      const xc = ML + i * wk + wk / 2;
      if (i) doc.line(ML + i * wk, y, ML + i * wk, y + 9);
      doc.setFontSize(7); doc.setFont(undefined, 'bold'); doc.setTextColor(...cor);
      doc.text(p, xc, y + 5.8, { align: 'center' });
    });
    y += 13;
  };
  if (o.subtotais_forma_receitas) boxForma(o.subtotais_forma_receitas, 'ENTRADAS POR FORMA DE PAGAMENTO', VERDE);
  if (o.subtotais_forma) boxForma(o.subtotais_forma, 'SAÍDAS POR FORMA DE PAGAMENTO', AZUL);

  // ---- Totais ----------------------------------------------------------------------
  const linhaTotal = (rotulo, valor, corFundo, corTxt) => {
    quebra(9);
    doc.setFillColor(...corFundo); doc.setDrawColor(...corTxt); doc.setLineWidth(0.3);
    doc.rect(ML, y, MR - ML, 7.5, 'FD');
    doc.setFontSize(9); doc.setFont(undefined, 'bold'); doc.setTextColor(...corTxt);
    doc.text(rotulo, ML + 4, y + 5.2);
    doc.setFontSize(10);
    doc.text(valor, MR - 4, y + 5.4, { align: 'right' });
    y += 9.5;
  };
  y += 3;
  if (o.total_receitas) linhaTotal('TOTAL DE ENTRADAS', moeda(o.total_receitas), VERDE_C, VERDE);
  linhaTotal('TOTAL DE SAÍDAS', moeda(o.total_saidas), AZUL_C, AZUL);
  if (o.total_reembolsado){
    const saldo = o.saldo_final || 0;
    const rot = saldo > 0 ? 'SALDO A REEMBOLSAR' : (saldo < 0 ? 'REEMBOLSO EXCEDENTE' : 'QUITADO');
    linhaTotal('TOTAL REEMBOLSADO', '- ' + moeda(o.total_reembolsado), VERDE_C, VERDE);
    linhaTotal(rot, moeda(Math.abs(saldo)), saldo <= 0 ? VERDE_C : VERM_C, saldo <= 0 ? VERDE : VERM);
  }
  if (o.total_receitas){
    const res = o.resultado || 0;
    linhaTotal(`SALDO DO EVENTO${res < 0 ? ' (DÉFICIT)' : ''}`, moeda(Math.abs(res)),
               res >= 0 ? VERDE_C : VERM_C, res >= 0 ? VERDE : VERM);
  }

  // ---- Observações --------------------------------------------------------------------
  if (o.observacoes){
    quebra(14);
    y += 3;
    doc.setFontSize(8); doc.setFont(undefined, 'bold'); doc.setTextColor(...AZUL);
    doc.text('OBSERVAÇÕES', ML, y); y += 4;
    doc.setFont(undefined, 'normal'); doc.setFontSize(8); doc.setTextColor(60, 60, 60);
    const txt = doc.splitTextToSize(String(o.observacoes), MR - ML);
    doc.text(txt, ML, y);
    y += txt.length * 3.6;
  }

  // ---- Rodapé em todas as páginas -------------------------------------------------------
  const totalPag = doc.getNumberOfPages();
  for (let p = 1; p <= totalPag; p++){
    doc.setPage(p);
    doc.setDrawColor(...BORDA); doc.setLineWidth(0.2);
    doc.line(ML, alt - 12, MR, alt - 12);
    doc.setFontSize(6.5); doc.setFont(undefined, 'normal'); doc.setTextColor(...CINZA);
    doc.text(`Emitido por ${operador} em ${emitido} — SGE`, ML, alt - 8);
    doc.text(`Página ${p} de ${totalPag}`, MR, alt - 8, { align: 'right' });
  }

  doc.save(`evento_${(o.titulo || 'sge').replace(/[^\w]+/g, '_').slice(0, 40)}.pdf`);
};

/* ===================== LANÇAMENTOS SEMANAIS (grade por membro) =====================
   Paridade com a aba "Semanal" do desktop: membros ativos do período, um valor
   por membro na semana escolhida. Respeita semana/mês fechados (controle_lotes)
   e a matriz de acessos (dizimistas.lancamentos + ação operar). */

/* Normaliza "1ª Semana"/"Semana 1"/"1" para a forma interna "Semana N". */
const _semNorm = s => { const m = /\d+/.exec(String(s ?? '')); return m ? `Semana ${m[0]}` : String(s ?? ''); };

/* Perfil com permissão de escrita na grade — paridade com podeEscrever da API
   (Administrador/Operador) + matriz de acessos quando configurada. */
function semPodeEditar(){
  if (typeof sgeEhAdmin === 'function' && sgeEhAdmin()) return true;
  const p = String(sessao()?.usuario?.perfil || '').trim().toLowerCase();
  if (p !== 'operador') return false;
  const ac = sgeAcessos();
  if (!ac.configurado) return false;
  return (ac.permissoes || []).some(x => x.modulo === 'financeiro'
    && (x.aba === '*' || x.aba === 'dizimistas' || String(x.aba || '').startsWith('dizimistas.'))
    && (x.acao === '*' || x.acao === 'operar'));
}

/* Membro ativo no mês/ano — paridade com membro_ativo_no_periodo (helpers.py):
   inativo se a inativação começou antes/ no período e não houve reativação. */
function _semMembroAtivo(m, mes, ano){
  const per = a => { const mm = /^(\d{2})\/(\d{4})$/.exec(String(a || '').trim()); return mm ? (+mm[2]) * 100 + (+mm[1]) : null; };
  const alvo = (parseInt(ano, 10) || 0) * 100 + (MESES_ORD.indexOf(mes) + 1);
  const ini = per(m.data_inativacao), rea = per(m.data_reativacao);
  return !ini || alvo < ini || (rea !== null && alvo >= rea);
}

/* Conselho/congregação vigentes do membro no mês/ano filtrado — paridade com
   obter_conselho_congregacao_vigente (helpers.py). Sem histórico aplicável → null. */
const _perMM = a => { const mm = /^(\d{2})\/(\d{4})$/.exec(String(a || '').trim()); return mm ? (+mm[2]) * 100 + (+mm[1]) : null; };
function _semVigente(idRaw, mes, ano, histMap){
  if (!histMap) return null;
  const alvo = (parseInt(ano, 10) || 0) * 100 + (MESES_ORD.indexOf(mes) + 1);
  const k = String(idRaw ?? '').trim();
  const kn = String(parseInt(k, 10)).padStart(6, '0');
  const regs = histMap[k] || histMap[kn] || [];
  const vig = [];
  for (const r of regs){
    if (r.status === 'Programado') continue;
    const ini = _perMM(r.data_efetivacao || r.data_inicio);
    const fim = _perMM(r.data_fim);
    if (ini !== null && ini <= alvo && (fim === null || alvo <= fim)) vig.push([ini, r.conselho, r.congregacao]);
  }
  if (!vig.length) return null;
  vig.sort((a, b) => b[0] - a[0]);
  return { conselho: vig[0][1], congregacao: vig[0][2] };
}

async function _semFechamentos(ano){
  const a = String(ano);
  if (!F.sem.fechPorAno[a]){
    F.sem.fechPorAno[a] = api('listar_fechamentos', { ano: a }, sessao()?.token)
      .then(r => r || {}).catch(() => ({}));
  }
  return F.sem.fechPorAno[a];
}

/* Lote/mês fechado cobre a congregação exibida? Fechamento global (Todos/Todas)
   trava tudo; fechamento pontual trava só aquela congregação. */
function _semFechada(fech, sem){
  const fechado = v => { const t = cf(v); return v === true || v === 1 || ['fechado','conferido','true','1'].includes(t); };
  const escopoBate = r => cf(r.congregacao) === 'todas' || cf(r.congregacao) === cf(sem.congregacao);
  const perBate = r => cf(r.mes) === cf(sem.mes) && String(r.ano) === String(sem.ano);
  const lotes = (fech.lotes || []).filter(r => perBate(r) && _semNorm(r.semana) === sem.semana && fechado(r.status_fechamento) && escopoBate(r));
  const meses = (fech.meses || []).filter(r => perBate(r) && fechado(r.status_fechamento) && escopoBate(r));
  return lotes.length > 0 || meses.length > 0;
}

async function finRenderSemanal(){
  const s = F.sem, pode = semPodeEditar();
  const anos = []; for (let a = new Date().getFullYear() - 2; a <= new Date().getFullYear() + 2; a++) anos.push([String(a), String(a)]);
  el('fin-sub').innerHTML = `
    <div class="space-y-3">
      <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano</span>${selF('sem-ano', anos, s.ano, 'semMudarFiltro()')}</div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Mês</span>${selF('sem-mes', MESES_ORD.map(m => [m, m]), s.mes, 'semMudarFiltro()')}</div>
        </div>
        <button onclick="semExportarWhatsApp()" class="w-full py-2 rounded-xl text-[11px] font-bold border cursor-pointer flex items-center justify-center gap-1.5" style="border-color:rgba(37,211,102,.5);color:#25d366;background:rgba(37,211,102,.08)" title="Exporta todos os lançamentos do mês selecionado"><i class="fa-brands fa-whatsapp"></i>Exportar mês no WhatsApp</button>
        <div>
          <span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Semana</span>
          <div class="flex gap-1.5" id="sem-semanas">${[1,2,3,4,5].map(n => `<button onclick="semSemana(${n})" data-sem="${n}" class="flex-1 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer sem-chip">${n}ª</button>`).join('')}</div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Conselho</span><select id="sem-conselho" onchange="semMudarConselho()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="Todos">Todos</option></select></div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Congregação</span><select id="sem-congregacao" onchange="semMudarFiltro()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="Todas">Todas</option></select></div>
        </div>
        <div><input id="sem-busca" value="${esc(s.busca)}" oninput="semBuscar()" placeholder="Buscar por nome, ID ou valor…" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
        <div>
          <span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Situação</span>
          <div class="flex flex-wrap items-center gap-1.5" id="sem-situacao">${[['todos','Todos'],['lancados','Com valor'],['sem','Sem lançamento'],['enviados','Enviados']].map(([v, t]) => `<button onclick="semSituacao('${v}')" data-sit="${v}" class="px-2.5 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer sem-sit whitespace-nowrap">${t}</button>`).join('')}
          <button id="sem-forma" onclick="semForma()" class="px-2.5 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer whitespace-nowrap" title="Filtra pela forma de entrada — toque para alternar"></button></div>
        </div>
      </div>
      <div id="sem-aviso"></div>
      <div class="flex items-center gap-1.5 px-1">
        <p id="sem-total" class="flex-1 text-[10px] font-bold uppercase opacity-60">Carregando…</p>
        <button onclick="semRecarregar()" class="px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted);background:var(--bg-card)" title="Atualizar dados da nuvem"><i class="fa-solid fa-rotate"></i></button>
        <button onclick="semAbrirDivergencias()" class="px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:rgba(37,99,235,.5);color:#60a5fa;background:rgba(37,99,235,.1)" title="Divergências"><i class="fa-solid fa-magnifying-glass-chart"></i></button>
        ${sgeEhAdmin() ? `<button onclick="semAbrirLotes()" class="px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:rgba(142,68,173,.5);color:#a855f7;background:rgba(142,68,173,.1)" title="Gestão de Lotes"><i class="fa-solid fa-lock"></i></button>` : ''}
        ${pode ? `<button onclick="semAbrirNovoMembro()" class="px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:rgba(5,150,105,.5);color:#10b981;background:rgba(5,150,105,.1)" title="Cadastrar membro"><i class="fa-solid fa-user-plus"></i></button>` : ''}
      </div>
      <div id="sem-lista" class="space-y-2 pb-6"><div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando grade…</div></div>
    </div>`;
  _semMarcarChip();
  _semMarcarSituacao();
  _semMarcarForma();
  _semPopularConselhos();
  await semCarregar();
}

function _semMarcarSituacao(){
  document.querySelectorAll('.sem-sit').forEach(b => {
    const on = b.dataset.sit === F.sem.situacao;
    b.style.background = on ? 'linear-gradient(135deg,#7c3aed,#8b5cf6)' : 'var(--bg-card)';
    b.style.color = on ? '#fff' : 'var(--text-muted)';
    b.style.borderColor = on ? 'transparent' : 'var(--border-color)';
  });
}
window.semSituacao = function(v){ F.sem.situacao = v; _semMarcarSituacao(); _semRenderLista(); };

/* Filtro de forma de entrada — botão único que cicla:
   Todos → PIX → Espécie → Misto → Todos.
   PIX/Espécie também exibem os Misto (que carregam os dois canais). */
const SEM_FORMAS = ['todos', 'pix', 'especie', 'misto'];
const SEM_FORMA_META = {
  todos:   { rotulo: 'Forma: Todas',  icone: 'fa-layer-group', cor: '#94a3b8', fundo: 'var(--bg-card)' },
  pix:     { rotulo: 'Forma: PIX',    icone: 'fa-qrcode',      cor: '#38bdf8', fundo: 'rgba(56,189,248,.14)' },
  especie: { rotulo: 'Forma: Espécie',icone: 'fa-money-bill',  cor: '#f59e0b', fundo: 'rgba(245,158,11,.14)' },
  misto:   { rotulo: 'Forma: Misto',  icone: 'fa-shuffle',     cor: '#a78bfa', fundo: 'rgba(167,139,250,.14)' },
};
function _semFormaDe(reg){
  if (!reg || parseValor(reg.valor) <= 0) return 'sem';
  try {
    const ps = typeof reg.detalhes_parcelas === 'string' ? JSON.parse(reg.detalhes_parcelas || '[]') : (reg.detalhes_parcelas || []);
    const e = (ps || []).reduce((a, i) => a + parseValor(i?.especie), 0);
    const x = (ps || []).reduce((a, i) => a + parseValor(i?.pix), 0);
    if (e > 0 && x > 0) return 'misto';
    if (x > 0) return 'pix';
    if (e > 0) return 'especie';
    return 'especie';
  } catch(_) { return 'especie'; }
}
function _semMarcarForma(){
  const b = el('sem-forma'); if (!b) return;
  const m = SEM_FORMA_META[F.sem.forma] || SEM_FORMA_META.todos;
  const on = F.sem.forma !== 'todos';
  b.innerHTML = `<i class="fa-solid ${m.icone} mr-1"></i>${m.rotulo}`;
  b.style.background = on ? m.fundo : 'var(--bg-card)';
  b.style.color = on ? m.cor : 'var(--text-muted)';
  b.style.borderColor = on ? m.cor : 'var(--border-color)';
}
window.semForma = function(){
  const i = SEM_FORMAS.indexOf(F.sem.forma);
  F.sem.forma = SEM_FORMAS[(i + 1) % SEM_FORMAS.length];
  _semMarcarForma(); _semRenderLista();
};

function _semMarcarChip(){
  const n = +(_semNorm(F.sem.semana).replace('Semana ', '') || 0);
  document.querySelectorAll('.sem-chip').forEach(b => {
    const on = +b.dataset.sem === n;
    b.style.background = on ? 'linear-gradient(135deg,#7c3aed,#8b5cf6)' : 'var(--bg-card)';
    b.style.color = on ? '#fff' : 'var(--text-muted)';
    b.style.borderColor = on ? 'transparent' : 'var(--border-color)';
  });
}

window.semSemana = function(n){ F.sem.semana = `Semana ${n}`; _semMarcarChip(); semCarregar(); };
window.semMudarFiltro = function(){
  F.sem.ano = el('sem-ano')?.value || F.sem.ano;
  F.sem.mes = el('sem-mes')?.value || F.sem.mes;
  F.sem.congregacao = el('sem-congregacao')?.value || 'Todas';
  semCarregar();
};
window.semMudarConselho = async function(){
  F.sem.conselho = el('sem-conselho')?.value || 'Todos';
  const { porConselho } = await SGEG.mapaConselhos();
  const cong = el('sem-congregacao');
  if (cong){
    cong.innerHTML = '<option value="Todas">Todas</option>' + _congsOptsHtml(porConselho, F.sem.conselho);
    F.sem.congregacao = 'Todas';
  }
  semCarregar();
};
async function _semPopularConselhos(){
  try {
    const { porConselho } = await SGEG.mapaConselhos();
    const sel = el('sem-conselho'); if (!sel) return;
    sel.innerHTML = '<option value="Todos">Todos</option>' + SGEG.ordenarConselhosG(Object.keys(porConselho)).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    sel.value = F.sem.conselho;
    await semMudarConselho();
  } catch(e){}
}
window.semBuscar = function(){ F.sem.busca = el('sem-busca')?.value || ''; _semRenderLista(); };

window.semCarregar = async function(){
  const s = F.sem, lista = el('sem-lista'); if (!lista) return;
  lista.innerHTML = '<div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando grade…</div>';
  try {
    const [, lancs, fech, hist] = await Promise.all([carregarMembros(), carregarLancamentosAno(s.ano), _semFechamentos(s.ano), carregarHistoricoCongs()]);
    s.histMap = {};
    for (const r of (hist || [])){
      const k = String(r.id_membro ?? '').trim();
      (s.histMap[k] = s.histMap[k] || []).push(r);
    }
    s.lancs = {};
    for (const r of (lancs || [])){
      if (cf(r.mes) === cf(s.mes) && _semNorm(r.semana) === s.semana) s.lancs[String(r.id ?? '').trim()] = r;
    }
    s.fechada = _semFechada(fech, s);
    const av = el('sem-aviso');
    if (av) av.innerHTML = s.fechada
      ? `<div class="rounded-xl px-3 py-2.5 text-[11px] font-bold flex items-center gap-2" style="background:rgba(239,68,68,.10);color:#ef4444;border:1px solid rgba(239,68,68,.35)"><i class="fa-solid fa-lock"></i>Semana/mês fechado${sgeEhAdmin() ? ' — como admin, alterações viram retificação.' : ' — somente leitura.'}</div>`
      : '';
    _semRenderLista();
  } catch(e){
    lista.innerHTML = `<p class="text-center text-xs text-red-500 py-10">${esc(e.message || 'Falha ao carregar a grade.')}</p>`;
  }
};

function _semRenderLista(){
  const s = F.sem, lista = el('sem-lista'); if (!lista) return;
  const termo = cfq(s.busca), pode = semPodeEditar();
  /* Busca por valor: termo só numérico/monetário também casa com o valor lançado
     (ex.: "244", "244,00", "349.50", "1.244,00"). Paridade com o desktop. */
  const tDig = String(s.busca || '').replace(/[^\d.,]/g, '');
  const isValor = /\d/.test(tDig) && /^[\d.,\sR$r$]*$/.test(String(s.busca || ''));
  const numT = (() => { if (!isValor) return NaN; let t = tDig; if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); const n = parseFloat(t); return isFinite(n) ? n : NaN; })();
  const bateValor = id => {
    if (!isValor) return false;
    const k = String(id ?? '').trim();
    const reg = s.lancs[k] || s.lancs[String(parseInt(k, 10)).padStart(6, '0')];
    if (!reg) return false;
    const v = parseValor(reg.valor);
    if (isFinite(numT) && Math.abs(v - numT) < 0.005) return true;
    const fmtS = v.toFixed(2).replace('.', ',');
    const fmtM = v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const td = tDig.includes(',') ? tDig.replace(/\./g, '') : tDig;
    return (td && fmtS.includes(td)) || fmtM.includes(tDig);
  };
  const vigCache = {};
  const vigOf = m => { const k = String(m.id ?? '').trim(); if (!(k in vigCache)) vigCache[k] = _semVigente(m.id, s.mes, s.ano, s.histMap); return vigCache[k]; };
  const congEfetiva = m => vigOf(m)?.congregacao || m.congregacao || 'Sede';
  const consEfetivo = m => vigOf(m)?.conselho || m.conselho || 'Conselho 1';
  const regOf = m => { const k = String(m.id ?? '').trim(); return s.lancs[k] || s.lancs[String(parseInt(k, 10)).padStart(6, '0')]; };
  const sitOk = m => {
    if (s.situacao === 'todos') return true;
    const reg = regOf(m), v = parseValor(reg?.valor);
    const enviado = ['enviado','conferido'].includes(cf(reg?.status)) && v > 0;
    if (s.situacao === 'lancados') return v > 0;
    if (s.situacao === 'sem') return v <= 0;
    if (s.situacao === 'enviados') return enviado;
    if (s.situacao === 'edicao') return v > 0 && !enviado;
    return true;
  };
  const formaOk = m => {
    if (s.forma === 'todos') return true;
    const f = _semFormaDe(regOf(m));
    if (f === 'sem') return false;
    if (s.forma === 'misto') return f === 'misto';
    return f === s.forma || f === 'misto';
  };
  const rows = (F.membros || []).filter(m => {
    if (String(m.excluido_em ?? '').trim()) return false;
    if (!_semMembroAtivo(m, s.mes, s.ano)) return false;
    if (s.conselho !== 'Todos' && cf(consEfetivo(m)) !== cf(s.conselho)) return false;
    if (s.congregacao !== 'Todas' && cf(congEfetiva(m)) !== cf(s.congregacao)) return false;
    if (!sitOk(m)) return false;
    if (!formaOk(m)) return false;
    if (termo && !cfq(m.nome).includes(termo) && !cf(m.id).includes(termo) && !bateValor(m.id)) return false;
    return true;
  }).sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));

  let totalSem = 0, lancados = 0;
  const tot = el('sem-total');
  if (tot) tot.textContent = `${rows.length} membro(s) • ${s.mes}/${s.ano} • ${_semNorm(s.semana).replace('Semana ', '')}ª Semana`;

  lista.innerHTML = rows.map(m => {
    const id = String(m.id ?? '').trim();
    const reg = regOf(m);
    const v = parseValor(reg?.valor);
    if (v > 0) lancados++;
    totalSem += v;
    const enviado = cf(reg?.status) === 'enviado' || cf(reg?.status) === 'conferido';
    let itinCong = cf(reg?.destino_congregacao);
    if (!itinCong && reg){
      try {
        const ps = JSON.parse(String(reg.detalhes_parcelas || '[]'));
        const dif = [...new Set((Array.isArray(ps) ? ps : []).map(p => cf(p.congregacao)).filter(c => c && c !== cf(congEfetiva(m))))];
        if (dif.length) itinCong = dif.join(' + ');
      } catch(e){}
    }
    const itin = !!itinCong;
    const badge = enviado && v > 0
      ? '<span class="px-1.5 py-0.5 rounded-full text-[8px] font-bold text-emerald-500 border border-emerald-500/30 bg-emerald-500/10">Enviado</span>'
      : v > 0
        ? ''
        : '<span class="px-1.5 py-0.5 rounded-full text-[8px] font-bold border" style="color:var(--text-muted);border-color:var(--border-color)">Sem lançamento</span>';
    return `<div onclick="semAbrirLanc('${esc(id)}')" class="border rounded-2xl p-3 flex items-center gap-2.5 cursor-pointer active:scale-[.99] transition" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex-1 min-w-0">
        <p class="font-bold text-xs truncate">${esc(m.nome || 'Membro Sem Nome')}</p>
        <p class="text-[10px] opacity-60 truncate">${esc(congEfetiva(m) || '')} • ID ${esc(id)}</p>
        <div class="flex gap-1 mt-0.5 flex-wrap">${badge}${itin ? `<span class="px-1.5 py-0.5 rounded-full text-[8px] font-bold text-sky-400 border border-sky-400/30 bg-sky-400/10"><i class="fa-solid fa-route mr-0.5"></i>${esc(itinCong)}</span>` : ''}</div>
      </div>
      <div class="text-right shrink-0">
        <p class="text-sm font-extrabold tabular-nums ${v > 0 ? 'valor-ouro' : 'opacity-30'}">${v > 0 ? moeda(v) : 'R$ —'}</p>
        <p class="text-[9px] opacity-50">${pode ? 'Toque para lançar' : 'Visualizar'}</p>
      </div>
    </div>`;
  }).join('') || '<p class="text-center text-xs opacity-60 py-10">Nenhum membro ativo com os filtros selecionados.</p>';

  if (tot) tot.textContent = `${lancados} de ${rows.length} lançados • ${s.mes}/${s.ano} • ${_semNorm(s.semana).replace('Semana ', '')}ª Sem • Total ${moeda(totalSem)}`;
}

/* Força nova leitura da nuvem — o ano fica cacheado em memória (F.lancPorAno),
   então sem isso uma edição feita em outra estação só aparece ao reabrir o app. */
window.semRecarregar = async function(){
  const s = F.sem;
  F.lancPorAno[s.ano] = null; F.lancTodos = null;
  F.histCongs = null; F.membros = null;
  if (s.fechPorAno) s.fechPorAno[s.ano] = null;
  await semCarregar();
};

/* ===================== Exportação do mês p/ WhatsApp (contingência) =====================
   Gera um texto legível com todos os lançamentos do mês selecionado,
   agrupados por semana — respeita os filtros de conselho/congregação da
   grade. Serve como "backup manual": se a nuvem falhar, o operador envia
   o texto e os lançamentos podem ser refeitos em outra estação. */

window.semExportarWhatsApp = async function(){
  const s = F.sem;
  toast(`Gerando lançamentos de ${s.mes}/${s.ano}…`);
  try {
    const [lancs, membros, hist] = await Promise.all([
      carregarLancamentosAno(s.ano), carregarMembros(), carregarHistoricoCongs()
    ]);
    const histMap = {};
    for (const r of (hist || [])){
      const k = String(r.id_membro ?? '').trim();
      (histMap[k] = histMap[k] || []).push(r);
    }
    const memMap = {};
    for (const m of (membros || [])){
      if (String(m.excluido_em ?? '').trim()) continue;
      if (!_semMembroAtivo(m, s.mes, s.ano)) continue;
      memMap[String(m.id ?? '').trim()] = m;
      memMap[String(parseInt(m.id, 10)).padStart(6, '0')] = m;
    }
    /* conselho/congregação vigentes no mês — paridade com a grade. */
    const vigOf = m => _semVigente(m.id, s.mes, s.ano, histMap);
    const congEfetiva = m => vigOf(m)?.congregacao || m.congregacao || 'Sede';
    const consEfetivo = m => vigOf(m)?.conselho || m.conselho || 'Conselho 1';
    const dentroEscopo = m => m
      && (s.conselho === 'Todos' || cf(consEfetivo(m)) === cf(s.conselho))
      && (s.congregacao === 'Todas' || cf(congEfetiva(m)) === cf(s.congregacao));

    const porSemana = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    for (const r of (lancs || [])){
      if (cf(r.mes) !== cf(s.mes)) continue;
      const n = +(_semNorm(r.semana).replace('Semana ', '') || 0);
      if (!porSemana[n]) continue;
      const v = parseValor(r.valor);
      if (v <= 0) continue;
      const m = memMap[String(r.id ?? '').trim()];
      if (m && !dentroEscopo(m)) continue;
      porSemana[n].push({ reg: r, mem: m, v });
    }

    const stTxt = reg => {
      const st = cf(reg.status);
      return ['enviado','conferido'].includes(st) ? 'enviado' : st === 'retificado' ? 'retificado' : 'pendente';
    };
    const detalheParcelas = (reg, base) => {
      const ps = _semParseParcelas(reg).filter(p => (p.especie || 0) + (p.pix || 0) > 0);
      if (!ps.length) return '';
      const te = ps.reduce((a, p) => a + (p.especie || 0), 0);
      const tp = ps.reduce((a, p) => a + (p.pix || 0), 0);
      const canal = te > 0 && tp > 0 ? 'Esp+PIX' : tp > 0 ? 'PIX' : 'Esp';
      const itins = [...new Set(ps.map(p => cf(p.cong)).filter(c => c && c !== cf(base)))];
      const dest = String(reg.destino_congregacao || '').trim();
      const itin = itins.length ? `→${itins.join('+')}` : (dest && cf(dest) !== cf(base) ? `→${dest}` : '');
      return ` [${canal}${itin}]`;
    };

    const linhas = [];
    linhas.push(`*SGE • DÍZIMOS — ${String(s.mes).toUpperCase()}/${s.ano}*`);
    linhas.push(`📌 Conselho: ${s.conselho} · Congregação: ${s.congregacao}`);
    linhas.push(`🕒 Exportado em ${new Date().toLocaleString('pt-BR')}`);
    let qtdMes = 0, totPixMes = 0, totEspMes = 0;
    for (const n of [1, 2, 3, 4, 5]){
      const arr = porSemana[n].sort((a, b) => String(a.mem?.nome || a.reg.id).localeCompare(String(b.mem?.nome || b.reg.id), 'pt-BR'));
      const soma = arr.reduce((a, x) => a + x.v, 0);
      qtdMes += arr.length;
      linhas.push('');
      linhas.push(`*▸ ${n}ª SEMANA* — ${arr.length ? `${arr.length} lanç. · ${moeda(soma)}` : 'sem lançamentos'}`);
      /* agrupa por congregação com subtotal por canal — grupos na ordem
         oficial do catálogo (numero do item), fora do catálogo vai ao fim */
      const ordemCat = Object.fromEntries(MAPA_CATALOGO.map(([num, nome]) => [cf(nome), num]));
      const grupos = {};
      for (const item of arr){
        const cong = item.mem ? congEfetiva(item.mem) : (item.reg.destino_congregacao || '—');
        const k = cf(cong);
        (grupos[k] = grupos[k] || { nome: _nomeCongExib(cong) || cong, num: ordemCat[k] ?? 99, itens: [] }).itens.push(item);
      }
      for (const g of Object.values(grupos).sort((a, b) => a.num - b.num || a.nome.localeCompare(b.nome, 'pt-BR'))){
        linhas.push('');
        linhas.push(`⛪ *${g.nome}*`);
        let sEsp = 0, sPix = 0;
        for (const { reg, mem, v } of g.itens){
          const nome = mem?.nome || 'Membro Sem Nome';
          const ps = _semParseParcelas(reg).filter(p => (p.especie || 0) + (p.pix || 0) > 0);
          const te = ps.reduce((a, p) => a + (p.especie || 0), 0);
          const tp = ps.reduce((a, p) => a + (p.pix || 0), 0);
          sEsp += te; sPix += tp; totEspMes += te; totPixMes += tp;
          const canal = te > 0 && tp > 0 ? 'PIX + Dinheiro' : tp > 0 ? 'PIX' : 'Dinheiro';
          const itins = [...new Set(ps.map(p => cf(p.cong)).filter(c => c && c !== cf(g.nome)))];
          const dest = String(reg.destino_congregacao || '').trim();
          const itin = itins.length ? `→ ${itins.map(c => _nomeCongExib(c) || c).join(' + ')}` : (dest && cf(dest) !== cf(g.nome) ? `→ ${_nomeCongExib(dest) || dest}` : '');
          linhas.push(`👤 ${nome}: *${moeda(v)}* - ${canal}${itin ? ' ' + itin : ''}`);
        }
        const partes = [];
        if (sPix > 0) partes.push(`PIX ${moeda(sPix)}`);
        if (sEsp > 0) partes.push(`Dinheiro ${moeda(sEsp)}`);
        partes.push(`Total ${moeda(sPix + sEsp)}`);
        linhas.push(`_Subtotal ${g.nome}: ${g.itens.length} lanç. · ${partes.join(' · ')}_`);
      }
    }
    linhas.push('');
    linhas.push(`*TOTAL DO MÊS — ${qtdMes} lançamentos*`);
    if (totPixMes > 0) linhas.push(`PIX/TB: ${moeda(totPixMes)}`);
    if (totEspMes > 0) linhas.push(`Dinheiro: ${moeda(totEspMes)}`);
    linhas.push(`*Geral: ${moeda(totPixMes + totEspMes)}*`);

    const txt = linhas.join('\n');
    if (qtdMes === 0){ toast(`Nenhum lançamento em ${s.mes}/${s.ano} para exportar.`); return; }
    if (navigator.share){
      try { await navigator.share({ title: `Lançamentos ${s.mes}/${s.ano}`, text: txt }); return; }
      catch(e){ if (e?.name === 'AbortError') return; }
    }
    let copiou = false;
    try { await navigator.clipboard.writeText(txt); copiou = true; } catch(e){}
    if (txt.length <= 4500) window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank');
    else if (copiou) toast('Relatório copiado — cole na conversa do WhatsApp.');
    else toast('Falha ao compartilhar — tente novamente.');
  } catch(e){
    toast(e?.message || 'Falha ao gerar a exportação.');
  }
};

/* ===================== Livro de Dizimistas — digital e exportável =====================
   Documento oficial dourado: capa com timbrado e QR de autenticidade, sumário,
   detalhamento por conselho/congregação na ordem canônica (irmãos em ordem
   alfabética) e estatísticas. Período mensal ou anual. Exporta como página
   de impressão (salvar em PDF) — mesma filosofia do Envio de Caixa. */

function _livroCss(){
  return `
@import url('https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,500;0,700;0,800;1,500&family=Inter:wght@400;600;700;800&display=swap');
.lv-doc{background:#fff;color:#1c1917;border-radius:14px;overflow:hidden;border-top:7px solid #c9a227;font-family:'Inter',system-ui,sans-serif;position:relative}
.lv-capa{min-height:520px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:40px 22px;position:relative}
.lv-capa:before{content:'';position:absolute;inset:12px;border:1px solid #ece5d3;border-radius:10px;pointer-events:none}
.lv-logo{max-width:150px;display:block;margin:0 auto 24px}
.lv-ig{font-size:9px;letter-spacing:.24em;font-weight:800;color:#a5853a;text-transform:uppercase;margin-bottom:12px}
.lv-titulo{font-family:'EB Garamond',Georgia,serif;font-size:28px;font-weight:900;color:#1c1917;letter-spacing:.04em;text-transform:uppercase;line-height:1.25;margin:0}
.lv-titulo em{font-style:normal;color:#b8860b}
.lv-msg{font-family:'EB Garamond',Georgia,serif;font-style:italic;font-size:14px;color:#57534e;line-height:1.7;max-width:330px;margin-top:16px}
.lv-per{margin-top:20px;font-size:12px;font-weight:800;color:#fff;background:#b8860b;padding:5px 16px;border-radius:999px;letter-spacing:.06em}
.lv-orn{display:flex;align-items:center;gap:8px;margin-top:20px;width:180px}
.lv-orn i{color:#c9a227;font-size:8px}
.lv-orn:before,.lv-orn:after{content:'';flex:1;height:1px}
.lv-orn:before{background:linear-gradient(90deg,transparent,#c9a227)}
.lv-orn:after{background:linear-gradient(90deg,#c9a227,transparent)}
.lv-conteudo{border-top:1px dashed #d6d3d1;position:relative;padding-left:44px}
.lv-wm{position:absolute;left:8px;top:0;bottom:0;width:30px;pointer-events:none;user-select:none;z-index:0}
.lv-wm b{position:absolute;left:50%;transform:translateX(-50%) rotate(180deg);writing-mode:vertical-rl;font-size:8.5px;letter-spacing:.26em;color:#b8912a;opacity:.34;font-weight:800;text-transform:uppercase;white-space:nowrap}
.lv-wm b:first-child{top:12%}
.lv-wm b:last-child{bottom:12%}
.lv-cab{padding:16px 16px 6px;text-align:center}
.lv-timb{max-width:400px;width:100%;max-height:96px;object-fit:contain;display:block;margin:0 auto}
.lv-cab-sub{font-size:8.5px;letter-spacing:.18em;text-transform:uppercase;color:#a5853a;font-weight:800;margin-top:8px}
.lv-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;padding:6px 16px 10px}
.lv-kpi{border:1px solid #e7e5e4;border-radius:10px;padding:7px 4px;text-align:center}
.lv-kpi b{display:block;font-size:13px;color:#b8860b;font-variant-numeric:tabular-nums;font-family:'EB Garamond',Georgia,serif;font-weight:800}
.lv-kpi span{font-size:7px;letter-spacing:.08em;text-transform:uppercase;color:#a8a29e}
.lv-sec{padding:6px 16px 10px 10px;position:relative;z-index:1}
.lv-h{font-family:'EB Garamond',Georgia,serif;font-size:12px;font-weight:800;color:#1c1917;letter-spacing:.14em;text-transform:uppercase;display:flex;align-items:center;gap:8px;margin-bottom:8px}
.lv-h i{color:#b8860b;font-size:10px}
.lv-h:after{content:'';flex:1;height:1px;background:#e7e5e4}
.lv-cap{display:flex;justify-content:space-between;align-items:center;gap:8px;font-family:'EB Garamond',Georgia,serif;font-size:12px;font-weight:800;color:#1c1917;text-transform:uppercase;letter-spacing:.06em;margin:10px 0 5px;padding:5px 0 5px 9px;border-left:4px solid #c9a227;background:linear-gradient(90deg,#fafaf9,transparent)}
.lv-cap small{font-weight:600;font-size:8.5px;color:#78716c}
.lv-cong{font-family:'EB Garamond',Georgia,serif;font-size:11px;font-weight:800;color:#92400e;text-transform:uppercase;letter-spacing:.06em;margin:7px 0 3px}
.lv-cong small{font-weight:500;color:#a8a29e;text-transform:none;letter-spacing:0}
table.lv-tb{width:100%;border-collapse:collapse;font-size:10.5px;font-family:'EB Garamond',Georgia,serif}
table.lv-tb td{padding:4.5px 4px;border-bottom:1px solid #f5f5f4;vertical-align:top}
table.lv-tb tr:nth-child(even) td{background:#fdfcf9}
.lv-val{font-weight:800;color:#1c1917;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.lv-canal{display:inline-block;font-size:6.5px;font-weight:800;padding:1px 5px;border-radius:4px;background:#fef3c7;color:#92400e;margin-left:4px;white-space:nowrap}
.lv-canal.pix{background:#e0f2fe;color:#0369a1}
.lv-stat{border:1px solid #e7e5e4;border-radius:8px;padding:7px 10px;font-size:10.5px;margin-bottom:5px;background:#fafaf9;font-family:'EB Garamond',Georgia,serif}
.lv-stat b{color:#1c1917}
.lv-mut{font-size:8.5px;color:#a8a29e}
.lv-final{text-align:center;padding:22px 16px 12px;position:relative;z-index:1}
.lv-final img{width:92px;height:92px;border:1px solid #d6d3d1;border-radius:10px;padding:5px;background:#fff;image-rendering:pixelated}
.lv-final code{display:block;font-size:8.5px;color:#78716c;margin-top:6px;letter-spacing:.08em}
.lv-final p{font-size:8px;color:#a8a29e;letter-spacing:.14em;text-transform:uppercase;font-weight:700;margin:2px 0 0}
.lv-rod{font-size:8px;color:#a8a29e;text-align:center;padding:10px 14px 16px;letter-spacing:.05em;border-top:1px solid #e7e5e4}
.lv-pag{break-before:page;page-break-before:always;border-top:1px dashed #e7e5e4;padding-top:14px}
.lv-est{padding:22px 20px 16px}
.lv-est-t{font-family:'EB Garamond',Georgia,serif;font-size:17px;font-weight:800;color:#1c1917;text-align:center;letter-spacing:.09em;text-transform:uppercase;margin:0 0 4px}
.lv-est-s{font-size:8.5px;letter-spacing:.18em;text-transform:uppercase;color:#a5853a;font-weight:800;text-align:center;margin:0 0 14px}
.lv-est-txt{font-family:'EB Garamond',Georgia,serif;font-size:12.5px;line-height:1.8;color:#292524;text-align:justify;margin:0 0 10px}
.lv-est-txt b{color:#b8860b}
.lv-est-ref{text-align:center;font-family:'EB Garamond',Georgia,serif;font-style:italic;font-size:11px;color:#78716c;margin-top:14px}
.lv-inst{border:1px solid #e7e5e4;border-left:4px solid #c9a227;border-radius:8px;background:#fafaf9;padding:8px 11px;font-size:9.5px;color:#57534e;line-height:1.6;margin-bottom:10px}
.lv-inst b{color:#1c1917;text-transform:uppercase;letter-spacing:.06em;font-size:9px}
.lv-ded{position:relative;min-height:960px}
.lv-ded-mark{position:absolute;left:0;right:0;bottom:0;text-align:center;pointer-events:none;line-height:0}
.lv-ded-selo{width:290px;opacity:.08;filter:grayscale(15%)}
.lv-ded-txt{margin-left:auto;max-width:62%;text-align:justify;padding:56px 30px 0 0}
.lv-ded-txt p{font-family:'EB Garamond',Georgia,serif;font-size:13.5px;line-height:1.9;color:#3f3a34;margin:0 0 13px}
.lv-ded-txt .lv-ded-vs{font-size:10px;color:#8a7355;margin-top:18px;line-height:1.7;text-align:right}
.lv-ded-txt .lv-ded-vs b{color:#b8860b}
.lv-vs{font-family:'EB Garamond',Georgia,serif;font-style:italic;font-size:9.5px;color:#a8a29e;text-align:center;margin:-2px 0 10px}
.lv-sub{text-align:right;font-family:'EB Garamond',Georgia,serif;font-size:10.5px;font-weight:700;color:#78716c;border-top:1px dashed #e7e5e4;padding-top:3px;margin:3px 0 10px}
.lv-sub b{color:#92400e}
.lv-pg{color:#a8a29e;font-size:8.5px}
.lv-idx-grid{columns:2;column-gap:18px;margin-top:2px}
.lv-idx-item{break-inside:avoid;-webkit-column-break-inside:avoid;display:flex;align-items:baseline;gap:4px;font-family:'EB Garamond',Georgia,serif;font-size:9.5px;padding:2px 0}
.lv-idx-nome{font-weight:700;color:#292524;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:58%}
.lv-idx-dots{flex:1;border-bottom:1px dotted #c4b896;transform:translateY(-2px);min-width:12px}
.lv-idx-pg{font-size:7.5px;color:#8a7355;white-space:nowrap;font-family:'Inter',sans-serif;font-weight:600}
.lv-pgnums{position:absolute;inset:0;pointer-events:none;z-index:0;overflow:hidden}
.lv-pgnum{position:absolute;left:0;right:0;text-align:center;font-family:'Inter',sans-serif;font-size:8px;letter-spacing:.18em;color:#a8a29e;font-weight:600}
.lv-agrad{margin-top:20px;padding-top:14px;border-top:1px solid #ece5d3;text-align:center}
.lv-agrad-t{font-size:8.5px;letter-spacing:.2em;text-transform:uppercase;color:#a5853a;font-weight:800;margin:0 0 8px}
.lv-agrad-txt{font-family:'EB Garamond',Georgia,serif;font-size:12px;line-height:1.7;color:#44403c;margin:0 auto 8px}
.lv-agrad-vs{font-family:'EB Garamond',Georgia,serif;font-style:italic;font-size:11px;color:#78716c;margin-top:6px}
.lv-agrad-vs b{color:#b8860b;font-style:normal}
.lv-logo{max-width:180px;display:block;margin:0 auto 24px}
@media print{ body{background:#fff!important} .lv-doc{border-radius:0;border-top:none}
 .lv-capa{min-height:252mm;page-break-after:always}
 .lv-cab,.lv-cap,.lv-cong,.lv-final{page-break-after:avoid;page-break-inside:avoid}
 table.lv-tb tr{page-break-inside:avoid}
 .lv-wm{position:fixed;left:3mm;top:0;bottom:0}
 .lv-pag{border-top:none} .lv-no-print{display:none!important} @page{size:A4;margin:10mm} }
`;
}
let _livroCssInj = false;
function _livroCssGarantir(){
  if (_livroCssInj) return;
  const st = document.createElement('style');
  st.id = 'livro-css'; st.textContent = _livroCss();
  document.head.appendChild(st); _livroCssInj = true;
}

/* Coleta e organiza os lançamentos do período em capítulos (semanas ou meses),
   cada um agrupado por conselho→congregação na ordem canônica. */
async function _livroColetar(){
  const L = F.livro;
  const [lancs, membros, hist] = await Promise.all([
    carregarLancamentosAno(L.ano), carregarMembros(), carregarHistoricoCongs()
  ]);
  const { porConselho } = await SGEG.mapaConselhos();
  const histMap = {};
  for (const r of (hist || [])){
    const k = String(r.id_membro ?? '').trim();
    (histMap[k] = histMap[k] || []).push(r);
  }
  const memMap = {};
  for (const m of (membros || [])){
    memMap[String(m.id ?? '').trim()] = m;
    const kn = String(parseInt(m.id, 10)).padStart(6, '0');
    if (kn !== 'NaN000') memMap[kn] = m;
  }
  const ordC = SGEG.ordenarConselhosG || (l => [...l].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')));
  const ordG = SGEG.ordenarCongregacoesG || (l => [...l].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')));
  const congCanon = [];
  for (const c of ordC(Object.keys(porConselho || {}))) congCanon.push(...ordG(porConselho[c] || []));
  const rankCong = c => { const i = congCanon.findIndex(x => cf(x) === cf(c)); return i < 0 ? 999 : i; };
  /* canonicos: cf -> nome oficial; fora da lista, agrupa por cf com 1a grafia vista */
  const consCanonMap = {}, congCanonMap = {}, consDin = {}, congDin = {};
  for (const c of Object.keys(porConselho || {})) consCanonMap[cfq(c)] = c;
  for (const c of congCanon) congCanonMap[cfq(c)] = c;
  const consOf = raw => { const k = cfq(String(raw || '').trim()); return consCanonMap[k] || consDin[k] || (consDin[k] = String(raw || '').trim()); };
  const congOf = raw => { const k = cfq(String(raw || '').trim()); return congCanonMap[k] || congDin[k] || (congDin[k] = String(raw || '').trim()); };

  const rows = [];
  for (const r of (lancs || [])){
    const v = parseValor(r.valor);
    if (v <= 0) continue;
    if (L.periodo === 'mensal' && cf(r.mes) !== cf(L.mes)) continue;
    const m = memMap[String(r.id ?? '').trim()];
    const vig = m ? _semVigente(m.id, r.mes, r.ano, histMap) : null;
    let cons = consOf(r.destino_conselho || vig?.conselho || m?.conselho || 'Conselho 1');
    let cong = congOf(r.destino_congregacao || vig?.congregacao || m?.congregacao || 'Sede');
    if (cfq(cong) === 'obreiros' || cfq(cons) === 'obreiros'){ cons = 'Obreiros'; cong = 'Obreiros'; }
    const ps = _semParseParcelas(r).filter(p => (p.especie || 0) + (p.pix || 0) > 0);
    const te = ps.reduce((a, p) => a + (p.especie || 0), 0);
    const tp = ps.reduce((a, p) => a + (p.pix || 0), 0);
    const canal = ps.length ? (te > 0 && tp > 0 ? 'Misto' : tp > 0 ? 'PIX/TB' : 'Espécie') : '';
    const itin = [...new Set(ps.map(p => cf(p.cong)).filter(c => c && c !== cf(m?.congregacao)))];
    rows.push({
      id: String(r.id ?? '').trim(), nome: m?.nome || 'Membro Sem Nome',
      cons, cong, mes: r.mes, semana: _semNorm(r.semana), valor: v,
      canal, itin: itin.join(' + '), status: cf(r.status),
    });
  }

  /* capítulos: mensal = semanas 1..5 · anual = meses Jan..Dez */
  const capOf = r => L.periodo === 'mensal'
    ? +(_semNorm(r.semana).replace('Semana ', '') || 0)
    : (MESES_ORD.findIndex(x => cf(x) === cf(r.mes)) + 1);
  const caps = {};
  for (const r of rows){
    const c = capOf(r);
    if (!c) continue;
    (caps[c] = caps[c] || []).push(r);
  }
  const capitulos = Object.keys(caps).map(Number).sort((a, b) => a - b).map(c => {
    const itens = caps[c];
    const consOrdem = ordC([...new Set(itens.map(r => r.cons))]);
    const grupos = [];
    for (const cons of consOrdem){
      const congs = [...new Set(itens.filter(r => cf(r.cons) === cf(cons)).map(r => r.cong))]
        .sort((a, b) => rankCong(a) - rankCong(b) || String(a).localeCompare(String(b), 'pt-BR'));
      for (const cong of congs){
        const lista = itens.filter(r => cf(r.cons) === cf(cons) && cf(r.cong) === cf(cong))
          .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
        grupos.push({ cons, cong, lista });
      }
    }
    const total = itens.reduce((a, r) => a + r.valor, 0);
    const titulo = L.periodo === 'mensal' ? `${c}ª SEMANA` : (MESES_ORD[c - 1] || `Mês ${c}`).toUpperCase();
    return { c, titulo, grupos, qtd: itens.length, total };
  });

  /* estatísticas */
  const porCons = {}, porCong = {}, porCanal = {}, dizimistas = new Set();
  let total = 0;
  for (const r of rows){
    total += r.valor;
    porCons[r.cons] = (porCons[r.cons] || 0) + r.valor;
    porCong[r.cong] = (porCong[r.cong] || 0) + r.valor;
    dizimistas.add(_normIdJs(r.id));
    const ch = r.canal || 'Não informado';
    porCanal[ch] = (porCanal[ch] || 0) + r.valor;
  }
  /* índice remissivo: nome → posição na lista alfabética (nkey) */
  const nomesMap = new Map();
  for (const r of rows){ const k = cfq(r.nome); if (k && !nomesMap.has(k)) nomesMap.set(k, r.nome); }
  const nomesOrd = [...nomesMap.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'pt-BR'));
  const nkeyOf = new Map(nomesOrd.map((n, i) => [n[0], i]));
  for (const r of rows) r.nkey = nkeyOf.get(cfq(r.nome));
  return { capitulos, porCons, porCong, porCanal, total, qtd: rows.length,
    dizimistas: dizimistas.size, ordC, rankCong, nomes: nomesOrd.map(n => n[1]) };
}
const _normIdJs = v => String(v ?? '').trim().replace(/^0+(?=\d)/, '');

function _livroCapituloHtml(cap, mesLabel, seloSrc, idx){
  const linhas = cap.grupos.map(g => `
    <p class="lv-cong">${esc(g.cong)} <small>· ${esc(g.cons)}</small></p>
    <table class="lv-tb"><tbody>
      ${g.lista.map(r => `<tr data-nk="${r.nkey ?? ''}">
        <td><b>${esc(r.nome)}</b>${mesLabel === 'anual' ? `<span class="lv-mut"> · ${esc(r.semana.replace('Semana ', ''))}ª sem</span>` : ''}${r.itin ? `<span class="lv-mut"> · →${esc(r.itin)}</span>` : ''}</td>
        <td class="lv-val">${moeda(r.valor)}${r.canal ? `<span class="lv-canal ${cf(r.canal).includes('pix') ? 'pix' : ''}">${esc(r.canal)}</span>` : ''}</td>
      </tr>`).join('')}
    </tbody></table>
    <div class="lv-sub">Subtotal — ${esc(g.cong)}: <b>${moeda(g.lista.reduce((a, r) => a + (r.valor || 0), 0))}</b></div>`).join('');
  return `<div class="lv-cap" id="lv-cap-${idx}"><span><i class="fa-solid fa-bookmark" style="margin-right:4px"></i>${esc(cap.titulo)}${mesLabel && mesLabel !== 'anual' ? ` · ${esc(mesLabel)}` : ''}</span><small>${cap.qtd} lanç. · ${moeda(cap.total)}</small></div>${linhas}`;
}

function _livroHtml(d, opts = {}){
  const L = F.livro;
  const periodoTxt = L.periodo === 'mensal' ? `${L.mes} / ${L.ano}` : `Exercício ${L.ano}`;
  const emissor = opts.emissor || sessao()?.usuario?.nome || 'Tesouraria';
  const emitido = opts.emitido || new Date().toLocaleString('pt-BR');
  const codigo = opts.codigo || '';

  /* sumário */
  const sumario = d.capitulos.map((cap, i) => `
    <div class="lv-stat" style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
      <b>Capítulo ${i + 1} — ${esc(cap.titulo)}</b>
      <span class="lv-val">${cap.qtd} lanç. · ${moeda(cap.total)} · <span class="lv-pg" id="lvpg-${i}"></span></span>
    </div>`).join('');

  /* estatísticas */
  const consRows = d.ordC(Object.keys(d.porCons)).map(c =>
    `<tr><td>${esc(c)}</td><td class="lv-val">${moeda(d.porCons[c])}</td><td class="lv-val" style="color:#a5853a">${d.total ? (100 * d.porCons[c] / d.total).toFixed(1) : '0'}%</td></tr>`).join('');
  const congRows = Object.keys(d.porCong).sort((a, b) => d.rankCong(a) - d.rankCong(b)).map(c =>
    `<tr><td>${esc(c)}</td><td class="lv-val">${moeda(d.porCong[c])}</td><td class="lv-val" style="color:#a5853a">${d.total ? (100 * d.porCong[c] / d.total).toFixed(1) : '0'}%</td></tr>`).join('');
  const canalRows = Object.keys(d.porCanal).sort().map(c =>
    `<tr><td>${esc(c)}</td><td class="lv-val">${moeda(d.porCanal[c])}</td><td class="lv-val" style="color:#a5853a">${d.total ? (100 * d.porCanal[c] / d.total).toFixed(1) : '0'}%</td></tr>`).join('');
  const melhor = d.capitulos.slice().sort((a, b) => b.total - a.total)[0];

  const logo = opts.logoSrc ? `<img class="lv-logo" src="${opts.logoSrc}" alt="">` : '';
  const timb = opts.timbSrc ? `<img class="lv-timb" src="${opts.timbSrc}" alt="">` : '';
  const qr = opts.qrSrc ? `<div class="lv-final"><img src="${opts.qrSrc}" alt="QR"><code>${esc(codigo)}</code><p>Autenticidade — verifique em adbrasil-rorainopolis.github.io/sge/verificar.html</p></div>`
    : (codigo ? `<div class="lv-final"><code>${esc(codigo)}</code></div>` : '');

  return `<div class="lv-doc">
    <div class="lv-capa">
      ${logo}
      <p class="lv-ig">Assembleia de Deus · AD Brasil · Rorainópolis — RR</p>
      <h2 class="lv-titulo">Livro de <em>Dizimistas</em></h2>
      <p class="lv-msg">"Neste livro constam os irmãos que contribuíram de forma generosa para a continuidade desta obra."</p>
      <div class="lv-orn"><i class="fa-solid fa-cross"></i></div>
      <p><span class="lv-per">${esc(periodoTxt)}</span></p>
    </div>
    <div class="lv-conteudo">
      <div class="lv-wm"><b>Ml 3:10</b><b>Lc 6:38</b></div>
      <div class="lv-sec lv-pag lv-est">
        <p class="lv-est-t">O Poder da Obra Missionária</p>
        <p class="lv-est-s">O dízimo e a expansão do Reino de Deus na terra</p>
        <p class="lv-est-txt">O dízimo é muito mais do que uma contribuição financeira — é um ato de mordomia, de fé e de amor a Deus. Desde Abraão, que entregou o dízimo a Melquisedeque reconhecendo o Deus Altíssimo como possuidor dos céus e da terra (Gn 14:20), até a exortação do profeta — <b>"Trazei todos os dízimos à casa do tesouro" (Ml 3:10)</b> — a fidelidade na entrega sustenta a obra do Senhor e declara que Ele é a fonte de todos os nossos recursos.</p>
        <p class="lv-est-txt">Cada lançamento registrado neste livro tem um destino maior do que os números: é combustível da expansão do Reino. Pela fidelidade dos dizimistas, a <b>AD Brasil</b> mantém templos, forma obreiros e envia missionários. Em <b>Roraima</b>, a obra avança pelos vicinais, pelas <b>terras indígenas</b> e pelo <b>Baixo Rio Branco</b> — e ultrapassa fronteiras, alcançando <b>Moçambique</b>, <b>Colômbia</b>, <b>Venezuela</b> e <b>Guiana</b>. Assim o dízimo cumpre a lei da semeadura (Gl 6:7): recursos materiais convertem-se em colheita espiritual — templos levantados, famílias alcançadas e o evangelho pregado onde antes não havia mensageiro.</p>
        <p class="lv-est-txt">Por isso, este livro não é apenas um registro contábil: é um testemunho de fidelidade. Cada nome aqui escrito cooperou para que a obra missionária avançasse da nossa cidade até os confins da terra. <b>"O que semeia generosamente, generosamente também colherá" (2 Co 9:6).</b> Que a fidelidade de hoje seja a expansão de amanhã — para a glória de Deus e o crescimento do Seu Reino.</p>
        <p class="lv-est-ref">Ml 3:10 · Gl 6:7 · 2 Co 9:6</p>
      </div>
      <div class="lv-pag lv-ded">
        <div class="lv-ded-mark">${opts.seloSrc ? `<img src="${opts.seloSrc}" class="lv-ded-selo" alt="">` : ''}</div>
        <div class="lv-ded-txt">
          <p>As páginas deste livro guardam mais do que nomes e valores: guardam o trabalho silencioso de quem serve a Deus sem aparecer.</p>
          <p>Cada lançamento aqui registrado passou pelas mãos de tesoureiros, líderes de congregação e auxiliares — irmãos e irmãs que dedicam um momento do seu tempo para organizar, conferir, contar e se deslocar, muitas vezes depois de um dia inteiro de trabalho, e que ainda encontram forças para orar pela obra.</p>
          <p>Aos dizimistas, que sustentam fielmente a casa do Senhor, e a estes servos que zelam pelos bastidores da obra, longe dos holofotes: obrigado pelo carinho, pelo cuidado e pelo amor. Que Deus vos recompense grandemente.</p>
          <p class="lv-ded-vs">"Porque Deus não é injusto para se esquecer da vossa obra e do trabalho do amor que, em seu nome, mostrastes aos santos."<br><b>— Hebreus 6:10</b></p>
        </div>
      </div>
      <div class="lv-pag">
      <div class="lv-cab">
        ${timb}
        <p class="lv-cab-sub">Livro de Dizimistas · Registro oficial · ${esc(periodoTxt)}</p>
      </div>
      <p class="lv-vs">"Honra ao Senhor com os teus bens e com as primícias de toda a tua renda." — Pv 3:9</p>
      <div class="lv-kpis">
        <div class="lv-kpi"><b>${d.qtd}</b><span>Lançamentos</span></div>
        <div class="lv-kpi"><b>${d.dizimistas}</b><span>Dizimistas</span></div>
        <div class="lv-kpi"><b>${moeda(d.total)}</b><span>Total</span></div>
      </div>
      <div class="lv-sec">
        <p class="lv-h"><i class="fa-solid fa-list"></i>Sumário</p>
        ${sumario || '<p class="lv-mut">Nenhum lançamento no período.</p>'}
        ${melhor ? `<p class="lv-mut" style="margin-top:6px"><i class="fa-solid fa-trophy mr-1" style="color:#c9a227"></i>Maior arrecadação: <b>${esc(melhor.titulo)}</b> — ${moeda(melhor.total)}</p>` : ''}
      </div>
      </div>
      <div class="lv-sec lv-pag lv-idx">
        <p class="lv-vs">"A memória do justo é abençoada." — Pv 10:7</p>
        <p class="lv-h"><i class="fa-solid fa-address-book"></i>Índice de Dizimistas</p>
        <p class="lv-mut" style="margin:-4px 0 8px">Listagem geral — ao lado de cada nome, as páginas em que seus registros aparecem no detalhamento.</p>
        <div class="lv-idx-grid">${(d.nomes || []).map((n, i) => `<div class="lv-idx-item"><span class="lv-idx-nome">${esc(n)}</span><i class="lv-idx-dots"></i><span class="lv-idx-pg" id="lvidx-${i}"></span></div>`).join('') || '<p class="lv-mut">Sem registros no período.</p>'}</div>
      </div>
      <div class="lv-sec lv-pag lv-det">
        <p class="lv-vs">"Cada um contribua segundo propôs no seu coração; não com tristeza, nem por necessidade, porque Deus ama ao que dá com alegria." — 2 Co 9:7</p>
        <p class="lv-h"><i class="fa-solid fa-book-open"></i>Detalhamento</p>
        <div class="lv-inst"><b>Como ler este livro</b><br>Os registros estão organizados em capítulos, por mês. Cada lançamento identifica o dizimista, a semana da contribuição e o canal (Espécie · Pix · Misto). A marca "→" indica congregação de destino diferente do cadastro do membro. Os consolidados por capítulo, conselho, congregação e canal estão no Sumário e nas Estatísticas.</div>
        ${d.capitulos.map((cap, i) => _livroCapituloHtml(cap, L.periodo === 'mensal' ? `${L.mes}/${L.ano}` : 'anual', opts.seloSrc, i)).join('') || '<p class="lv-mut">Sem lançamentos.</p>'}
      </div>
      <div class="lv-sec lv-pag">
        <p class="lv-vs">"Tudo quanto fizerdes, fazei-o de todo o coração, como ao Senhor, e não aos homens." — Cl 3:23</p>
        <p class="lv-h"><i class="fa-solid fa-chart-pie"></i>Estatísticas</p>
        <p class="lv-mut" style="text-transform:uppercase;letter-spacing:.08em;font-weight:800;margin:6px 0 4px">Por conselho</p>
        <table class="lv-tb"><tbody>${consRows}</tbody></table>
        <p class="lv-mut" style="text-transform:uppercase;letter-spacing:.08em;font-weight:800;margin:10px 0 4px">Por congregação</p>
        <table class="lv-tb"><tbody>${congRows}</tbody></table>
        <p class="lv-mut" style="text-transform:uppercase;letter-spacing:.08em;font-weight:800;margin:10px 0 4px">Por canal</p>
        <table class="lv-tb"><tbody>${canalRows}</tbody></table>
      </div>
      ${qr}
      <p class="lv-rod">Livro de Dizimistas · ${esc(periodoTxt)} · Gerado pelo SGE AD Brasil · Emitido por ${esc(emissor)} · ${esc(emitido)}</p>
    </div>
    <div class="lv-pgnums"></div>
  </div>`;
}

window.livroRender = function(){
  if (!F.livro) F.livro = { ano: String(new Date().getFullYear()), mes: MESES_ORD[new Date().getMonth()], periodo: 'mensal', doc: null };
  const L = F.livro;
  const anos = []; for (let a = new Date().getFullYear() - 2; a <= new Date().getFullYear() + 2; a++) anos.push([String(a), String(a)]);
  _livroCssGarantir();
  el('fin-sub').innerHTML = `
    <div class="space-y-3">
      <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano</span>${selF('lv-ano', anos, L.ano, 'livroMudar()')}</div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Período</span>
            <div class="flex gap-1.5">
              <button onclick="livroPeriodo('mensal')" id="lv-p-mensal" class="flex-1 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer">Mensal</button>
              <button onclick="livroPeriodo('anual')" id="lv-p-anual" class="flex-1 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer">Anual</button>
            </div></div>
        </div>
        <div id="lv-mes-wrap" ${L.periodo === 'anual' ? 'style="display:none"' : ''}>
          <span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Mês</span>
          ${selF('lv-mes', MESES_ORD.map(m => [m, m]), L.mes, 'livroMudar()')}
        </div>
        <button onclick="livroGerar()" class="w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 text-white" style="background:linear-gradient(135deg,#8a6d1d,#c9a227)"><i class="fa-solid fa-book-open"></i>Gerar Livro</button>
      </div>
      <div id="livro-acoes"></div>
      <div id="livro-doc">${L.doc || '<p class="text-center text-xs opacity-50 py-10">Escolha o período e toque em <b>Gerar Livro</b>.</p>'}</div>
    </div>`;
  _livroMarcarPeriodo();
  if (L.doc) _livroAcoes();
};

function _livroMarcarPeriodo(){
  const L = F.livro;
  for (const p of ['mensal', 'anual']){
    const b = el('lv-p-' + p); if (!b) continue;
    const on = L.periodo === p;
    b.style.background = on ? 'linear-gradient(135deg,#8a6d1d,#c9a227)' : 'var(--bg-card)';
    b.style.color = on ? '#fff' : 'var(--text-muted)';
    b.style.borderColor = on ? 'transparent' : 'var(--border-color)';
  }
  const mw = el('lv-mes-wrap'); if (mw) mw.style.display = L.periodo === 'anual' ? 'none' : '';
}
window.livroPeriodo = function(p){ F.livro.periodo = p; F.livro.doc = null; _livroMarcarPeriodo(); el('livro-doc').innerHTML = '<p class="text-center text-xs opacity-50 py-10">Toque em <b>Gerar Livro</b>.</p>'; el('livro-acoes').innerHTML = ''; };
window.livroMudar = function(){
  F.livro.ano = el('lv-ano')?.value || F.livro.ano;
  F.livro.mes = el('lv-mes')?.value || F.livro.mes;
};

function _livroAcoes(){
  const ac = el('livro-acoes'); if (!ac) return;
  ac.innerHTML = `
    <div class="flex gap-2">
      <button onclick="livroExportar()" class="flex-1 py-2.5 rounded-xl text-[11px] font-bold border cursor-pointer flex items-center justify-center gap-1.5" style="border-color:rgba(201,162,39,.6);color:#c9a227;background:rgba(201,162,39,.08)"><i class="fa-solid fa-print"></i>Exportar / PDF</button>
      <button onclick="livroWhatsApp()" class="flex-1 py-2.5 rounded-xl text-[11px] font-bold border cursor-pointer flex items-center justify-center gap-1.5" style="border-color:rgba(37,211,102,.5);color:#25d366;background:rgba(37,211,102,.08)"><i class="fa-brands fa-whatsapp"></i>Resumo WhatsApp</button>
    </div>`;
}

window.livroGerar = async function(){
  livroMudar();
  const L = F.livro;
  const doc = el('livro-doc'); if (!doc) return;
  doc.innerHTML = '<div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Montando o livro…</div>';
  try {
    const d = await _livroColetar();
    const periodoTxt = L.periodo === 'mensal' ? `${L.mes}/${L.ano}` : String(L.ano);
    const base = `SGE-DIZIMISTAS|${L.periodo}|${periodoTxt}|${d.qtd}|${d.total.toFixed(2)}`;
    const hash = await rcmHashVerificacao(base).catch(() => '--------');
    const codigo = `SGE-DZ-${hash}`;
    const qrTxt = `${RC_VERIFICA_URL}?${new URLSearchParams({ t: 'livro', livro: `${L.periodo}:${periodoTxt}`, n: String(d.qtd), v: d.total.toFixed(2), h: hash }).toString()}`;
    const qrSrc = await rcmQrDataUrl(qrTxt, 128);
    const timbSrc = (await rcmImgData('icons/cabecalho_ad_brasil.png'))?.data || null;
    const logoSrc = (await rcmImgData('icons/logo_ad_selo.png'))?.data || null;
    L.dados = d; L.codigo = codigo;
    L.doc = _livroHtml(d, { codigo, qrSrc, timbSrc, logoSrc, seloSrc: logoSrc });
    doc.innerHTML = L.doc;
    _livroMedirPaginas();
    _livroAcoes();
    if (!d.qtd) toast('Nenhum lançamento encontrado no período.');
  } catch(e){
    doc.innerHTML = `<p class="text-center text-xs text-red-500 py-10">${esc(e.message || 'Falha ao montar o livro.')}</p>`;
  }
};

function _livroMedirPaginas(){
  const L = F.livro; if (!L.doc) return;
  const H = 277 * 96 / 25.4;
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;left:-10000px;top:0;width:718px;height:1046px;border:none;';
  document.body.appendChild(fr);
  const d2 = fr.contentDocument;
  d2.open();
  d2.write('<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + _livroCss() + 'body{margin:0}.lv-doc{max-width:none}.lv-pag{border-top:none}</style></head><body>' + L.doc + '</body></html>');
  d2.close();
  const medir = () => {
    if (!fr.parentNode) return;
    try {
      const det = d2.querySelector('.lv-det');
      if (!det) return;
      const detTop = det.getBoundingClientRect().top;
      /* páginas antes do detalhamento: cada .lv-pag/capa inicia folha nova na impressão */
      let detStart = 0;
      for (const el2 of d2.querySelectorAll('.lv-doc > .lv-capa, .lv-doc .lv-conteudo > .lv-pag')) {
        if (el2 === det) break;
        detStart += Math.max(1, Math.ceil(el2.getBoundingClientRect().height / H));
      }
      const mapa = {};
      d2.querySelectorAll('.lv-cap[id^="lv-cap-"]').forEach(el => {
        const rel = el.getBoundingClientRect().top - detTop;
        let pg = detStart + 1 + Math.floor(rel / H);
        if (rel % H > H - 46) pg += 1;
        mapa['lvpg-' + el.id.replace('lv-cap-', '')] = pg;
      });
      /* índice remissivo: página de cada linha de lançamento por nome */
      const pagsNome = {};
      d2.querySelectorAll('.lv-det tr[data-nk]').forEach(el => {
        const k = el.getAttribute('data-nk');
        if (k === '') return;
        const r2 = el.getBoundingClientRect();
        const pg = detStart + 1 + Math.floor(Math.max(0, r2.top - detTop + r2.height - 2) / H);
        (pagsNome[k] = pagsNome[k] || new Set()).add(pg);
      });
      const mapaIdx = {};
      d2.querySelectorAll('.lv-idx-pg[id^="lvidx-"]').forEach(el => {
        const k = el.id.replace('lvidx-', '');
        const pags = pagsNome[k] ? [...pagsNome[k]].sort((a, b) => a - b) : [];
        mapaIdx[el.id] = pags.length ? (pags.length > 1 ? 'págs. ' : 'pág. ') + pags.join(', ') : '—';
      });
      let docHtml = L.doc;
      Object.keys(mapa).forEach(id => {
        docHtml = docHtml.replace(new RegExp('(<span class="lv-pg" id="' + id + '">)[^<]*</span>'), '$1pág. ' + mapa[id] + '</span>');
        const sp = document.getElementById(id);
        if (sp) sp.textContent = 'pág. ' + mapa[id];
      });
      Object.keys(mapaIdx).forEach(id => {
        docHtml = docHtml.replace(new RegExp('(<span class="lv-idx-pg" id="' + id + '">)[^<]*</span>'), '$1' + mapaIdx[id] + '</span>');
        const sp = document.getElementById(id);
        if (sp) sp.textContent = mapaIdx[id];
      });
      /* numeração impressa: marcador no rodapé de cada folha (exceto a capa) */
      const docEl = d2.querySelector('.lv-doc');
      const totalPags = Math.max(1, Math.ceil((docEl ? docEl.getBoundingClientRect().height : 0) / H));
      docHtml = docHtml.replace(/<div class="lv-pgnum"[^>]*>[^<]*<\/div>/g, '');
      let mk = '';
      for (let p = 2; p <= totalPags; p++) mk += `<div class="lv-pgnum" style="top:${(p * H - 18).toFixed(1)}px">— ${p} —</div>`;
      docHtml = docHtml.replace('<div class="lv-pgnums"></div>', '<div class="lv-pgnums">' + mk + '</div>');
      const pgBox = document.querySelector('#livro-doc .lv-pgnums');
      if (pgBox) pgBox.innerHTML = mk;
      L.doc = docHtml;
    } catch (e) {} finally { fr.remove(); }
  };
  setTimeout(medir, 400);
  if (d2.fonts && d2.fonts.ready) d2.fonts.ready.then(() => setTimeout(medir, 30)).catch(() => {});
}

window.livroExportar = function(){
  const L = F.livro; if (!L.doc){ toast('Gere o livro primeiro.'); return; }
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Livro de Dizimistas — ${esc(L.periodo === 'mensal' ? L.mes + '/' + L.ano : L.ano)}</title>
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css">
<style>${_livroCss()}body{margin:0;background:#fff;padding:10px;font-family:'Plus Jakarta Sans',system-ui,sans-serif}.lv-doc{max-width:760px;margin:0 auto}
.lv-print{position:sticky;top:0;z-index:9;display:flex;gap:8px;justify-content:center;padding:10px;background:#fff;border-bottom:1px solid #e7e5e4}
.lv-print button{padding:10px 22px;border-radius:10px;border:0;font-weight:700;font-size:13px;cursor:pointer;background:linear-gradient(135deg,#8a6d1d,#c9a227);color:#fff}
@media print{.lv-print{display:none}}</style></head><body>
<div class="lv-print lv-no-print"><button onclick="window.print()"><i class="fa-solid fa-print"></i> Imprimir / Salvar PDF</button></div>
${L.doc}
<script>setTimeout(()=>{/* usuário imprime pelo botão */},0);</script>
</body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank');
  if (!w){ toast('Pop-up bloqueado — permita pop-ups para exportar.'); return; }
};

window.livroWhatsApp = async function(){
  const L = F.livro, d = L.dados; if (!d || !d.qtd){ toast('Gere o livro primeiro.'); return; }
  const periodoTxt = L.periodo === 'mensal' ? `${L.mes}/${L.ano}` : `Ano ${L.ano}`;
  const linhas = [`*LIVRO DE DIZIMISTAS — ${String(periodoTxt).toUpperCase()}*`, ''];
  for (const cap of d.capitulos){
    linhas.push(`*${cap.titulo}* — ${cap.qtd} lanç. · ${moeda(cap.total)}`);
  }
  linhas.push('');
  linhas.push(`*TOTAL: ${d.qtd} lançamentos · ${moeda(d.total)}*`);
  linhas.push(`${d.dizimistas} dizimistas · código ${L.codigo || ''}`);
  const txt = linhas.join('\n');
  if (navigator.share){
    try { await navigator.share({ title: `Livro de Dizimistas ${periodoTxt}`, text: txt }); return; }
    catch(e){ if (e?.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(txt); toast('Resumo copiado — cole no WhatsApp.'); } catch(e){}
  window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank');
};

/* ===================== Lançamento por membro — subtela dedicada =====================
   Paridade com abrir_modal_multiplos_dizimos do desktop: parcelas com canal
   exclusivo Espécie OU PIX por linha, destino itinerante, e a operação é
   decidida pelo estado do registro (salvar / retificar / reconsiderar). */

function _semParseParcelas(reg){
  try {
    const arr = JSON.parse(String(reg?.detalhes_parcelas || '[]'));
    if (Array.isArray(arr) && arr.length) return arr.map((p, i) => ({
      especie: parseValor(p.especie ?? (p.tipo === 'especie' ? p.valor : 0)) || 0,
      pix: parseValor(p.pix ?? (['pix','tb'].includes(p.tipo) ? p.valor : 0)) || 0,
      cong: String(p.congregacao || '').trim(),
      cons: String(p.conselho || '').trim(),
    }));
  } catch(e){}
  const v = parseValor(reg?.valor);
  return v > 0 ? [{ especie: v, pix: 0 }] : [{ especie: 0, pix: 0 }];
}

/* Mapa cong→cons para resolver o conselho de cada congregação de destino. */
let _semCongCons = null;
async function _semMapaCong(){
  if (_semCongCons) return _semCongCons;
  const { porConselho } = await SGEG.mapaConselhos();
  _semCongCons = {};
  for (const [cons, congs] of Object.entries(porConselho || {}))
    for (const cg of congs) _semCongCons[_congChave(cg)] = { cons, cong: cg };
  return _semCongCons;
}

function _semModalLanc(){
  let m = el('sem-lanc-modal');
  if (!m){
    const host = document.createElement('div');
    host.innerHTML = `<div id="sem-lanc-modal" class="hidden fixed inset-0 z-[86] flex items-center justify-center px-3" style="background:rgba(0,0,0,.6)">
      <div class="w-full max-w-md max-h-[88vh] flex flex-col rounded-3xl border" style="background:var(--bg-surface);border-color:var(--border-color)">
        <div class="flex items-center gap-2 px-4 pt-4 pb-2 shrink-0">
                    <div class="flex-1 min-w-0"><h3 id="seml-nome" class="font-bold text-sm truncate"></h3><p id="seml-sub" class="text-[10px] opacity-60"></p></div>
          <button onclick="semFecharLanc()" class="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer" style="background:var(--bg-input)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="overflow-y-auto px-4 pb-5 space-y-3" style="-webkit-overflow-scrolling:touch">
          <div id="seml-status"></div>
          <div id="seml-aviso"></div>
          <div>
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-[10px] font-bold uppercase opacity-60">Parcelas — canal exclusivo e destino por linha</span>
              <button onclick="semLancAddParcela()" id="seml-add" class="px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer" style="border-color:rgba(16,185,129,.4);color:#10b981"><i class="fa-solid fa-plus mr-1"></i>Parcela</button>
            </div>
            <div id="seml-parcelas" class="space-y-2"></div>
            <p id="seml-resumo" class="text-[10px] font-bold opacity-70 mt-2"></p>
            <p class="text-[9px] opacity-50 mt-1 leading-snug"><i class="fa-solid fa-route mr-1" style="color:#14b8a6"></i>Para contribuição itinerante, troque a congregação da linha — o cadastro do membro não muda.</p>
          </div>
          <button id="seml-btn" onclick="semLancSalvar()" class="w-full py-3 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#059669,#10b981)"></button>
        </div>
      </div>
    </div>`;
    document.body.appendChild(host.firstElementChild);
    m = el('sem-lanc-modal');
  }
  return m;
}

function _semRenderParcelas(){
  const L = F.semLanc; if (!L || !L.mapaCong) return;
  const pode = L.pode;
  const base = cf(L.mem.congregacao);
  /* optgroup por conselho — mesma lista oficial do cadastro, ordem canônica. */
  const grupos = {};
  for (const k of Object.keys(L.mapaCong)){
    const { cons, cong } = L.mapaCong[k];
    (grupos[cons] = grupos[cons] || []).push(cong);
  }
  const opts = SGEG.ordenarConselhosG(Object.keys(grupos)).map(cons =>
    `<optgroup label="${esc(cons)}">${SGEG.ordenarCongregacoesG(grupos[cons]).map(cg => `<option value="${esc(cg)}">${esc(cg)}</option>`).join('')}</optgroup>`
  ).join('');
  el('seml-parcelas').innerHTML = L.parcelas.map((p, i) => {
    const cg = p.cong || L.mem.congregacao || '';
    const itinLinha = cf(cg) !== base;
    return `
    <div class="border rounded-xl p-2 ${itinLinha ? 'border-teal-500/50' : ''}" style="background:var(--bg-card);border-color:${itinLinha ? 'rgba(20,184,166,.5)' : 'var(--border-color)'}">
      <div class="flex items-center gap-1.5 mb-1.5">
        <span class="text-[9px] font-bold opacity-60">Registro ${i + 1}</span>
        <select onchange="semLancCong(${i}, this)" ${pode ? '' : 'disabled'}
          class="flex-1 min-w-0 px-1.5 py-1 rounded-md border text-[10px] font-bold ${itinLinha ? 'text-teal-400' : ''}"
          style="background:var(--bg-input);border-color:${itinLinha ? 'rgba(20,184,166,.5)' : 'var(--border-color)'};color:${itinLinha ? '#2dd4bf' : 'var(--text-main)'}">
          ${opts}
        </select>
        ${itinLinha ? '<i class="fa-solid fa-route text-[10px]" style="color:#14b8a6" title="Itinerante"></i>' : ''}
        ${L.parcelas.length > 1 && pode ? `<button onclick="semLancDelParcela(${i})" class="w-6 h-6 rounded-md flex items-center justify-center shrink-0 cursor-pointer" style="background:rgba(239,68,68,.12)"><i class="fa-solid fa-trash text-[10px] text-red-400"></i></button>` : ''}
      </div>
      <div class="flex items-center gap-1.5">
        <div class="flex-1"><span class="text-[8px] font-bold uppercase block mb-0.5" style="color:#2ecc71">💵 Espécie</span>
          <input inputmode="decimal" placeholder="0,00" value="${p.especie > 0 ? p.especie.toFixed(2).replace('.', ',') : ''}" ${pode ? '' : 'disabled'}
            oninput="semLancDigito(${i}, 'especie', this)" class="w-full px-2 py-2 rounded-lg border text-xs font-bold text-right tabular-nums" style="background:var(--bg-input);border-color:var(--border-color);color:#2ecc71"></div>
        <div class="flex-1"><span class="text-[8px] font-bold uppercase block mb-0.5" style="color:#38bdf8">💳 PIX / TB</span>
          <input inputmode="decimal" placeholder="0,00" value="${p.pix > 0 ? p.pix.toFixed(2).replace('.', ',') : ''}" ${pode ? '' : 'disabled'}
            oninput="semLancDigito(${i}, 'pix', this)" class="w-full px-2 py-2 rounded-lg border text-xs font-bold text-right tabular-nums" style="background:var(--bg-input);border-color:var(--border-color);color:#38bdf8"></div>
      </div>
    </div>`;
  }).join('');
  /* seleciona a congregação de cada linha no select correspondente */
  L.parcelas.forEach((p, i) => {
    const sel = el('seml-parcelas').querySelectorAll('select')[i];
    const cg = p.cong || L.mem.congregacao || '';
    if (sel && cg) sel.value = cg;
  });
  _semResumoParcelas();
}

/* Só o rodapé de totais — separado do rebuild da lista para a digitação
   poder atualizá-lo sem recriar os inputs (rebuild por tecla derruba o foco). */
function _semResumoParcelas(){
  const L = F.semLanc; if (!L) return;
  let te = 0, tp = 0;
  L.parcelas.forEach(p => { te += p.especie || 0; tp += p.pix || 0; });
  const r = el('seml-resumo');
  if (r) r.innerHTML = `Espécie: <b style="color:#2ecc71">${moeda(te)}</b> &nbsp;|&nbsp; PIX/TB: <b style="color:#38bdf8">${moeda(tp)}</b> &nbsp;|&nbsp; Total: <b class="valor-ouro">${moeda(te + tp)}</b>`;
}

window.semLancCong = function(i, sel){
  const L = F.semLanc; if (!L) return;
  L.parcelas[i].cong = sel.value;
  const mc = L.mapaCong[_congChave(sel.value)];
  L.parcelas[i].cons = mc ? mc.cons : '';
  _semRenderParcelas();
};

window.semLancDigito = function(i, canal, inp){
  const L = F.semLanc; if (!L) return;
  const raw = inp.value.replace(/\D/g, '');
  const v = raw ? parseInt(raw, 10) / 100 : 0;
  inp.value = v > 0 ? v.toFixed(2).replace('.', ',') : '';
  L.parcelas[i][canal] = v;
  /* Espécie e PIX são excludentes — zera o campo irmão direto no DOM.
     Não redesenha a lista por tecla: o rebuild destruía o input focado,
     o teclado fechava e dígitos se perdiam entre rebuild e refocus. */
  if (v > 0){
    const outro = canal === 'especie' ? 'pix' : 'especie';
    L.parcelas[i][outro] = 0;
    const sibs = el('seml-parcelas')?.querySelectorAll('input');
    const sib = sibs && sibs[i * 2 + (outro === 'especie' ? 0 : 1)];
    if (sib) sib.value = '';
  }
  _semResumoParcelas();
};
window.semLancAddParcela = function(){ F.semLanc?.parcelas.push({ especie: 0, pix: 0 }); _semRenderParcelas(); };
window.semLancDelParcela = function(i){ F.semLanc?.parcelas.splice(i, 1); if (!F.semLanc.parcelas.length) F.semLanc.parcelas.push({ especie: 0, pix: 0 }); _semRenderParcelas(); };

window.semAbrirLanc = async function(id){
  const s = F.sem;
  const mem0 = (F.membros || []).find(x => _idMatch(x.id, id));
  if (!mem0){ toast('Membro não encontrado.'); return; }
  const vig = _semVigente(mem0.id, s.mes, s.ano, s.histMap);
  const mem = vig ? { ...mem0, conselho: vig.conselho || mem0.conselho, congregacao: vig.congregacao || mem0.congregacao } : mem0;
  const reg = s.lancs[String(mem.id ?? '').trim()];
  const pode = semPodeEditar() && (!s.fechada || sgeEhAdmin());
  _semModalLanc();
  const mapaCong = await _semMapaCong();
  /* Parcelas: cada linha herda a congregação gravada nela; sem parcela com
     destino, usa o destino do lançamento (itinerante) ou a base do membro. */
  const defCong = String(reg?.destino_congregacao || '').trim() || String(mem.congregacao || '').trim();
  const parcelas = _semParseParcelas(reg).map(p => ({ ...p, cong: p.cong || defCong }));
  F.semLanc = { id: String(mem.id ?? '').trim(), nome: mem.nome, mem, reg, parcelas, pode, mapaCong };
  el('seml-nome').textContent = mem.nome || 'Membro';
  el('seml-sub').textContent = `${mem.conselho || ''} • ${mem.congregacao || ''} • ID ${F.semLanc.id} • ${_semNorm(s.semana).replace('Semana ', '')}ª Sem de ${s.mes}/${s.ano}`;
  const st = cf(reg?.status), v = parseValor(reg?.valor);
  el('seml-status').innerHTML = st === 'enviado' || st === 'conferido'
    ? `<div class="rounded-xl px-3 py-2 text-[11px] font-bold flex items-center gap-2" style="background:rgba(16,185,129,.1);color:#10b981;border:1px solid rgba(16,185,129,.3)"><i class="fa-solid fa-circle-check"></i>Enviado${reg.data_envio ? ` em ${esc(reg.data_envio)}` : ''} — alterar aqui gera retificação.</div>`
    : ''
  el('seml-aviso').innerHTML = s.fechada
    ? `<div class="rounded-xl px-3 py-2 text-[11px] font-bold flex items-center gap-2" style="background:rgba(239,68,68,.10);color:#ef4444;border:1px solid rgba(239,68,68,.35)"><i class="fa-solid fa-lock"></i>Semana fechada${sgeEhAdmin() ? ' — como admin, salvar aqui retifica o lançamento.' : ' — somente leitura.'}</div>`
    : '';
  _semRenderParcelas();
  el('seml-add').style.display = pode ? '' : 'none';
  const btn = el('seml-btn');
  btn.style.display = pode ? '' : 'none';
  btn.innerHTML = st === 'enviado' || st === 'conferido'
    ? '<i class="fa-solid fa-pen-to-square mr-1.5"></i>Salvar retificação'
    : '<i class="fa-solid fa-floppy-disk mr-1.5"></i>Salvar lançamento';
  el('sem-lanc-modal').classList.remove('hidden');
};

window.semFecharLanc = function(){ F.semLanc = null; el('sem-lanc-modal')?.classList.add('hidden'); };

window.semLancSalvar = async function(){
  const L = F.semLanc; if (!L || !L.pode) return;
  const s = F.sem;
  const reg = L.reg, enviado = cf(reg?.status) === 'enviado' || cf(reg?.status) === 'conferido';
  const base = cf(L.mem.congregacao);
  const hoje = new Date().toLocaleDateString('pt-BR');
  /* Cada parcela carrega seu próprio destino (conselho+congregação por linha),
     como o desktop — mesma semana pode distribuir em congregações diferentes
     sem alterar o cadastro base do membro. */
  const parcelas = [], te = { e: 0, p: 0 };
  for (const p of L.parcelas){
    if (p.especie > 0 && p.pix > 0){ toast('Uma linha não pode ter Espécie e PIX juntos — separe em parcelas.'); return; }
    const v = (p.especie || 0) + (p.pix || 0);
    const cg = String(p.cong || L.mem.congregacao || '').trim();
    const mc = L.mapaCong[_congChave(cg)] || {};
    if (v > 0) parcelas.push({
      item: parcelas.length + 1, descricao: `Registro ${parcelas.length + 1}`,
      especie: +p.especie.toFixed(2), pix: +p.pix.toFixed(2), valor: +v.toFixed(2),
      conselho: mc.cons || L.mem.conselho || '', congregacao: cg, data: hoje,
    });
    te.e += p.especie || 0; te.p += p.pix || 0;
  }
  const total = te.e + te.p;
  /* destino_* do registro: itinerante clássico = TODAS as parcelas na mesma
     congregação diferente da base. Destinos mistos ficam nas parcelas e a
     conferência distribui por linha (o desktop lê p.congregacao). */
  const congsDistintas = [...new Set(parcelas.map(p => cf(p.congregacao)))];
  let dCons = '', dCong = '';
  if (congsDistintas.length === 1 && congsDistintas[0] && congsDistintas[0] !== base){
    dCong = parcelas[0].congregacao; dCons = parcelas[0].conselho;
  }
  /* Decide a operação igual ao desktop: zerar enviado = reconsiderar (S-3000);
     valor diferente de enviado = retificar (S-1250); demais casos = salvar. */
  let operacao = 'salvar';
  if (enviado && total === 0) operacao = 'reconsiderar';
  else if (enviado && Math.abs(total - parseValor(reg?.valor)) > 0.001) operacao = 'retificar';
  else if (enviado && parcelasDiferem(reg, parcelas)) operacao = 'retificar';
  if (operacao === 'reconsiderar'
    && !confirm(`Anular o lançamento de ${L.nome} (${moeda(parseValor(reg?.valor))})? O valor será zerado e a reconsideração registrada.`)) return;
  const btn = el('seml-btn');
  if (btn){ btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-1.5"></i>Salvando…'; }
  try {
    const acao = operacao === 'retificar' ? 'retificar_lancamento'
      : operacao === 'reconsiderar' ? 'reconsiderar_lancamento' : 'salvar_lancamento';
    const r = await api(acao, {
      lancamento: {
        id: L.id, mes: s.mes, semana: s.semana, ano: s.ano,
        valor: total.toFixed(2),
        valor_anulado: operacao === 'reconsiderar' ? parseValor(reg?.valor).toFixed(2) : undefined,
        status: operacao === 'salvar' ? 'pendente' : (reg?.status || 'pendente'),
        data_envio: String(reg?.data_envio || ''),
        destino_conselho: dCons,
        destino_congregacao: dCong,
        detalhes_parcelas: JSON.stringify(parcelas),
      },
      versao_base: Number(reg?.versao || 0),
      idempotency_key: crypto.randomUUID(),
    }, sessao()?.token);
    if (r?.ok === false || r?.erro) throw new Error(r.erro || 'Falha ao gravar.');
    F.lancPorAno[s.ano] = null; F.lancTodos = null;
    semFecharLanc();
    toast(operacao === 'reconsiderar' ? 'Lançamento anulado (reconsideração registrada).'
      : operacao === 'retificar' ? 'Retificação salva.' : 'Lançamento salvo.');
    await semCarregar();
  } catch(e){
    if (e?.data?.conflito){
      /* A nuvem tem uma versão mais nova do registro — descarta o cache em
         memória e recarrega a grade para o usuário ver o dado real antes
         de tentar de novo (sem isso o cache velho repete o conflito). */
      F.lancPorAno[s.ano] = null; F.lancTodos = null;
      semFecharLanc();
      toast('A nuvem tinha uma versão mais nova — dados atualizados. Confira e salve de novo se precisar.');
      await semCarregar();
    } else {
      toast(e.message || 'Falha ao salvar lançamento.');
    }
  } finally {
    if (btn){ btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1.5"></i>Salvar lançamento'; }
  }
};

function parcelasDiferem(reg, novas){
  const ant = _semParseParcelas(reg);
  if (ant.length !== novas.length) return true;
  return ant.some((p, i) => Math.abs((p.especie||0) - (novas[i]?.especie||0)) > 0.001 || Math.abs((p.pix||0) - (novas[i]?.pix||0)) > 0.001);
}

/* ===================== Gestão de Lotes — subtela dedicada (admin) =====================
   Paridade com o modal de fechamento do desktop: status por semana, fechar/abrir
   individual ou em lote, e reabertura exige a senha do administrador logado. */

function _semModalLotes(){
  let m = el('sem-lotes-modal');
  if (!m){
    const host = document.createElement('div');
    host.innerHTML = `<div id="sem-lotes-modal" class="hidden fixed inset-0 z-[87] flex items-center justify-center px-3" style="background:rgba(0,0,0,.6)">
      <div class="w-full max-w-md max-h-[85vh] flex flex-col rounded-3xl border" style="background:var(--bg-surface);border-color:var(--border-color)">
        <div class="flex items-center gap-2 px-4 pt-4 pb-2 shrink-0">
                    <div class="flex-1 min-w-0"><h3 class="font-bold text-sm"><i class="fa-solid fa-lock mr-1.5" style="color:#a855f7"></i>Gestão de Lotes</h3><p id="semlt-sub" class="text-[10px] opacity-60"></p></div>
          <button onclick="semFecharLotes()" class="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer" style="background:var(--bg-input)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="overflow-y-auto px-4 pb-5 space-y-2.5" style="-webkit-overflow-scrolling:touch">
          <div class="flex gap-2">
            <button onclick="semLoteTodas('Fechado')" class="flex-1 py-2 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:rgba(16,185,129,.4);color:#10b981">Fechar Todas</button>
            <button onclick="semLoteTodas('Aberto')" class="flex-1 py-2 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:rgba(245,158,11,.4);color:#f59e0b">Abrir Todas</button>
          </div>
          <div id="semlt-lista" class="space-y-2"></div>
          <p class="text-[10px] opacity-60 leading-relaxed"><i class="fa-solid fa-circle-info mr-1" style="color:#f59e0b"></i>Fechar as 5 semanas fecha o mês automaticamente. Reabrir qualquer semana reabre o lote.</p>
          <div id="semlt-senha-box" class="hidden">
            <span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Senha administrativa para reabrir semanas</span>
            <input id="semlt-senha" type="password" placeholder="Senha do administrador" class="w-full px-3 py-2.5 rounded-xl border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          </div>
          <div id="semlt-erro" class="hidden rounded-xl px-3 py-2 text-[11px] font-bold" style="background:rgba(239,68,68,.1);color:#ef4444;border:1px solid rgba(239,68,68,.3)"></div>
          <button id="semlt-btn" onclick="semLoteSalvar()" class="w-full py-3 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#7c3aed,#8b5cf6)"><i class="fa-solid fa-check mr-1.5"></i>Salvar Fechamento de Lotes</button>
        </div>
      </div>
    </div>`;
    document.body.appendChild(host.firstElementChild);
    m = el('sem-lotes-modal');
  }
  return m;
}

window.semFecharLotes = function(){ F.semLotes = null; el('sem-lotes-modal')?.classList.add('hidden'); };

function _semltRender(){
  const G = F.semLotes; if (!G) return;
  const fechado = v => { const t = cf(v); return ['fechado','conferido'].includes(t); };
  el('semlt-lista').innerHTML = [1,2,3,4,5].map(n => {
    const chave = `Semana ${n}`, fech = fechado(G.semanas[chave]);
    return `<div class="border rounded-xl p-3 flex items-center gap-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <span class="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0" style="background:rgba(245,158,11,.15);color:#f59e0b">${n}</span>
      <span class="flex-1"></span>
      <span class="px-2 py-0.5 rounded-full text-[9px] font-bold border ${fech ? 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10' : 'text-amber-500 border-amber-500/30 bg-amber-500/10'}">${fech ? 'Fechado' : 'Aberto'}</span>
      <button onclick="semLoteSemana(${n})" class="px-3 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer" style="${fech ? 'border-color:rgba(245,158,11,.4);color:#f59e0b' : 'border-color:rgba(16,185,129,.4);color:#10b981'}">${fech ? 'Abrir Semana' : 'Fechar Semana'}</button>
    </div>`;
  }).join('');
  const reabrindo = Object.keys(G.semanas).some(k => G.fechadasOrig.has(k.replace('Semana ', '')) && cf(G.semanas[k]) === 'aberto');
  el('semlt-senha-box').classList.toggle('hidden', !reabrindo);
  el('semlt-erro').classList.add('hidden');
}

window.semLoteSemana = function(n){
  const G = F.semLotes; if (!G) return;
  const chave = `Semana ${n}`;
  const fechado = v => ['fechado','conferido'].includes(cf(v));
  G.semanas[chave] = fechado(G.semanas[chave]) ? 'Aberto' : 'Fechado';
  _semltRender();
};
window.semLoteTodas = function(st){
  const G = F.semLotes; if (!G) return;
  for (const n of [1,2,3,4,5]) G.semanas[`Semana ${n}`] = st;
  _semltRender();
};

window.semAbrirLotes = async function(){
  if (!sgeEhAdmin()){ toast('Gestão de lotes é exclusiva do administrador.'); return; }
  const s = F.sem;
  _semModalLotes();
  el('semlt-sub').textContent = `${s.mes} / ${s.ano}`;
  el('semlt-lista').innerHTML = '<div class="flex items-center justify-center gap-2 py-8 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando…</div>';
  el('sem-lotes-modal').classList.remove('hidden');
  try {
    const fech = await _semFechamentos(s.ano);
    const perBate = r => cf(r.mes) === cf(s.mes) && String(r.ano) === String(s.ano) && cf(r.congregacao) === 'todas';
    const semanas = {};
    const fechadasOrig = new Set();
    for (const n of [1,2,3,4,5]){
      const reg = (fech.lotes || []).find(r => perBate(r) && _semNorm(r.semana) === `Semana ${n}`);
      const st = ['fechado','conferido'].includes(cf(reg?.status_fechamento)) ? 'Fechado' : 'Aberto';
      semanas[`Semana ${n}`] = st;
      if (st === 'Fechado') fechadasOrig.add(String(n));
    }
    F.semLotes = { semanas, fechadasOrig };
    _semltRender();
  } catch(e){
    el('semlt-lista').innerHTML = `<p class="text-center text-xs text-red-500 py-6">${esc(e.message || 'Falha ao carregar.')}</p>`;
  }
};

window.semLoteSalvar = async function(){
  const G = F.semLotes; if (!G) return;
  const s = F.sem;
  const reabrindo = Object.keys(G.semanas).some(k => G.fechadasOrig.has(k.replace('Semana ', '')) && cf(G.semanas[k]) === 'aberto');
  const erroBox = el('semlt-erro');
  if (reabrindo){
    const senha = el('semlt-senha')?.value || '';
    if (!senha){ erroBox.textContent = 'Informe a senha administrativa para reabrir semanas.'; erroBox.classList.remove('hidden'); return; }
    try {
      const rl = await api('login', {
        cpf: sessao()?.usuario?.cpf, senha,
        device_id: typeof sgeDeviceId === 'function' ? sgeDeviceId() : '',
        plataforma: typeof sgePlataforma === 'function' ? sgePlataforma() : 'PWA',
      }, sessao()?.token);
      if (rl?.erro || rl?.ok === false) throw new Error(rl.erro || 'Senha administrativa inválida.');
    } catch(e){ erroBox.textContent = e.message || 'Senha administrativa inválida.'; erroBox.classList.remove('hidden'); return; }
  }
  const btn = el('semlt-btn');
  if (btn){ btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-1.5"></i>Salvando…'; }
  try {
    const todas = Object.values(G.semanas).every(v => cf(v) === 'fechado');
    const alguma = Object.values(G.semanas).some(v => cf(v) === 'fechado');
    const r = await api('salvar_fechamentos_lotes', {
      ano: String(s.ano), mes: s.mes,
      semanas: Object.entries(G.semanas).map(([semana, status_fechamento]) => ({ semana, status_fechamento })),
      status_mes: todas ? 'Fechado' : (alguma ? 'Parcial' : 'Aberto'),
      usuario: sessao()?.usuario?.nome || 'Sistema',
    }, sessao()?.token);
    if (r?.ok === false || r?.erro) throw new Error(r.erro || 'Falha ao salvar.');
    F.sem.fechPorAno[String(s.ano)] = null;
    semFecharLotes();
    toast('Gestão de lotes atualizada.');
    await semCarregar();
  } catch(e){
    erroBox.textContent = e.message || 'Falha ao salvar fechamento de lotes.';
    erroBox.classList.remove('hidden');
  } finally {
    if (btn){ btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-check mr-1.5"></i>Salvar Fechamento de Lotes'; }
  }
};

/* ===================== Divergências — subtela dedicada =====================
   Compara os dízimos lançados na gestão (por congregação de destino) com o
   Movimento Financeiro da semana, e aponta lançamentos órfãos (ID sem membro).
   Agrupamento por congregacao_igual — mesma normalização do desktop. */

/* Porta de helpers.congregacao_igual: ignora acentos, caixa, "p.p." e dígitos à esquerda. */
function _congChave(v){
  let t = String(v ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  t = t.replace(/\b(p\.?p\.?|ponto\s*de\s*pregacao)\b/g, '');
  t = t.replace(/[^a-z0-9]/g, '');
  return t.replace(/\d+/g, m => String(parseInt(m, 10)));
}
function _congIgual(a, b){ return _congChave(a) === _congChave(b); }

window.semFecharDiverg = function(){ el('sem-diverg-modal')?.classList.add('hidden'); };

function _semModalDiverg(){
  let m = el('sem-diverg-modal');
  if (!m){
    const host = document.createElement('div');
    host.innerHTML = `<div id="sem-diverg-modal" class="hidden fixed inset-0 z-[87] flex items-center justify-center px-3" style="background:rgba(0,0,0,.6)">
      <div class="w-full max-w-md max-h-[85vh] flex flex-col rounded-3xl border" style="background:var(--bg-surface);border-color:var(--border-color)">
        <div class="flex items-center gap-2 px-4 pt-4 pb-2 shrink-0">
                    <div class="flex-1 min-w-0"><h3 class="font-bold text-sm"><i class="fa-solid fa-magnifying-glass-chart mr-1.5" style="color:#60a5fa"></i>Autoverificação de Dízimos</h3><p id="semd-sub" class="text-[10px] opacity-60"></p></div>
          <button onclick="semFecharDiverg()" class="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer" style="background:var(--bg-input)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div id="semd-corpo" class="overflow-y-auto px-4 pb-5 space-y-2.5" style="-webkit-overflow-scrolling:touch"></div>
      </div>
    </div>`;
    document.body.appendChild(host.firstElementChild);
    m = el('sem-diverg-modal');
  }
  return m;
}

window.semAbrirDivergencias = async function(){
  const s = F.sem;
  _semModalDiverg();
  const mapaAba = { 'Semana 1': '1º. SEMANA', 'Semana 2': '2º. SEMANA', 'Semana 3': '3º. SEMANA', 'Semana 4': '4º. SEMANA', 'Semana 5': '5º. SEMANA' };
  el('semd-sub').textContent = `Período: ${_semNorm(s.semana).replace('Semana ', '')}ª Semana • ${s.mes}/${s.ano}`;
  el('semd-corpo').innerHTML = '<div class="flex items-center justify-center gap-2 py-10 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Conciliando…</div>';
  el('sem-diverg-modal').classList.remove('hidden');
  try {
    await carregarMembros();
    const [lancs, mov, mapaCong] = await Promise.all([
      carregarLancamentosAno(s.ano),
      api('carregar_movimento_financeiro', { ano: String(s.ano), mes: s.mes }, sessao()?.token),
      _semMapaCong(),
    ]);
    const abaFin = mapaAba[_semNorm(s.semana)] || '1º. SEMANA';

    /* Gestão: soma por congregação efetiva — paridade com
       obter_totais_dizimos_gestao_por_congregacao do desktop: parcelas com
       'congregacao' própria distribuem por parcela; senão o destino do
       lançamento (itinerante) ou a congregação base do membro. Chaves já
       normalizadas por _congChave (ignora caixa/acento). */
    const gestao = {}, orfaos = [], nomes = {};
    const idsValidos = new Set((F.membros || []).filter(m => !String(m.excluido_em ?? '').trim()).map(m => String(m.id ?? '').replace(/\D/g, '')));
    const congDe = r => {
      const mem = F.membros.find(m => _idMatch(m.id, r.id));
      return String(r.destino_congregacao || '').trim() || String(mem?.congregacao || '').trim() || 'Sem congregação';
    };
    const somaGestao = (nomeCong, v) => { const k = _congChave(nomeCong); gestao[k] = (gestao[k] || 0) + v; nomes[k] = nomes[k] || nomeCong; };
    for (const r of (lancs || [])){
      if (cf(r.mes) !== cf(s.mes) || _semNorm(r.semana) !== s.semana) continue;
      const v = parseValor(r.valor);
      if (v <= 0) continue;
      const idDig = String(r.id ?? '').replace(/\D/g, '');
      if (!idsValidos.has(idDig)){
        orfaos.push({ id: r.id, valor: v, destino: r.destino_congregacao || 'desconhecida', status: r.status });
        continue;
      }
      let parcelas = [];
      try { parcelas = JSON.parse(String(r.detalhes_parcelas || '[]')); } catch(e){}
      const validas = (Array.isArray(parcelas) ? parcelas : []).filter(p => (parseValor(p.valor) || (parseValor(p.especie) + parseValor(p.pix))) > 0);
      if (validas.length && validas.some(p => String(p.congregacao || '').trim())){
        for (const p of validas){
          const vp = parseValor(p.valor) || (parseValor(p.especie) + parseValor(p.pix));
          const cp = String(p.congregacao || '').trim() || congDe(r);
          if (vp > 0) somaGestao(cp, vp);
        }
      } else {
        somaGestao(congDe(r), v);
      }
    }
    /* Financeiro: aba da semana → dízimos por congregação (chave normalizada). */
    const fin = {};
    for (const r of (mov?.movimentos || [])){
      if (cf(r.aba) !== cf(abaFin)) continue;
      const cg = String(r.congregacao || '').trim() || 'Sem congregação';
      const k = _congChave(cg);
      fin[k] = (fin[k] || 0) + (parseValor(r.dizimos) || 0);
      nomes[k] = nomes[k] || cg;
    }
    const temFin = Object.keys(fin).length > 0;

    /* Lista oficial por conselho — mesma linha mestra do desktop. */
    const porCons = {};
    for (const k of Object.keys(mapaCong)){
      const { cons, cong } = mapaCong[k];
      (porCons[cons] = porCons[cons] || []).push(cong);
    }
    /* Congregações presentes nos dados mas fora do mapa oficial → grupo extra. */
    const oficiais = new Set(Object.keys(mapaCong));
    const extras = new Set();
    for (const k of Object.keys(gestao)) if (!oficiais.has(k) && gestao[k] > 0) extras.add(k);
    for (const k of Object.keys(fin)) if (!oficiais.has(k) && fin[k] > 0) extras.add(k);
    if (extras.size) porCons['(Não mapeadas)'] = [...extras].map(k => nomes[k] || k);

    let totG = 0, totF = 0, qtdDiv = 0;
    let html = '';
    /* Ordem oficial do desktop (MAPA_OFICIAL_CONGS via SGEG): AG → Conselho 1..5,
       congregações na posição de cadastro; conselho "(Não mapeadas)" por último. */
    const consOrdenados = (typeof SGEG?.ordenarConselhosG === 'function' ? SGEG.ordenarConselhosG(Object.keys(porCons)) : Object.keys(porCons).sort())
      .sort((a, b) => (a === '(Não mapeadas)') - (b === '(Não mapeadas)'));
    for (const cons of consOrdenados){
      const congsOrd = typeof SGEG?.ordenarCongregacoesG === 'function' ? SGEG.ordenarCongregacoesG(porCons[cons]) : porCons[cons];
      const linhas = congsOrd.map(cong => {
        const k = _congChave(cong);
        const g = gestao[k] || 0, f = fin[k] || 0, d = +(g - f).toFixed(2);
        const orf = orfaos.filter(o => _congIgual(o.destino, cong));
        const div = Math.abs(d) >= 0.01 || orf.length > 0;
        if (div) qtdDiv++;
        totG += g; totF += f;
        return { cong, g, f, d, div, orf };
      });
      if (!linhas.length) continue;
      html += `<div class="border rounded-xl overflow-hidden" style="border-color:var(--border-color)">
        <p class="px-3 py-2 text-[10px] font-bold uppercase" style="background:var(--bg-input);color:var(--text-muted)">${esc(cons)}</p>
        ${linhas.map(l => `<div class="px-3 py-2 flex items-center gap-2 border-t" style="border-color:var(--border-color);background:${l.div ? 'rgba(239,68,68,.05)' : 'transparent'}">
          <div class="flex-1 min-w-0">
            <p class="text-[11px] font-bold truncate">${esc(l.cong)}</p>
            <p class="text-[9px] opacity-60 tabular-nums">Gestão ${moeda(l.g)} • Fin ${moeda(l.f)}</p>
          </div>
          <span class="text-[10px] font-extrabold tabular-nums shrink-0 ${l.d > 0.005 ? 'text-amber-500' : l.d < -0.005 ? 'text-red-400' : 'opacity-40'}">${l.d > 0.005 ? '+' : ''}${Math.abs(l.d) < 0.005 ? '—' : moeda(l.d)}</span>
          <span class="px-1.5 py-0.5 rounded-full text-[8px] font-bold shrink-0 ${l.div ? 'text-red-400 border border-red-400/40 bg-red-400/10' : 'text-emerald-500 border border-emerald-500/30 bg-emerald-500/10'}">${l.div ? (l.orf.length ? 'ÓRFÃO' : 'DIVERGENTE') : 'CONCILIADO'}</span>
        </div>`).join('')}
      </div>`;
    }

    const difGeral = +(totG - totF).toFixed(2);
    const banner = (temFin && qtdDiv === 0)
      ? `<div class="rounded-xl px-3 py-2.5 text-[11px] font-extrabold flex items-center justify-between" style="background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.35);color:#10b981"><span><i class="fa-solid fa-circle-check mr-1.5"></i>100% CONCILIADO E BATIDO!</span><span class="text-[9px] font-bold opacity-70">Movimento Financeiro (${abaFin})</span></div>`
      : `<div class="rounded-xl px-3 py-2.5 text-[11px] font-extrabold flex items-center justify-between" style="background:rgba(239,68,68,.10);border:1px solid rgba(239,68,68,.35);color:#ef4444"><span><i class="fa-solid fa-triangle-exclamation mr-1.5"></i>${temFin ? `${qtdDiv} DIVERGÊNCIA(S) ENCONTRADA(S)` : 'MOVIMENTO FINANCEIRO NÃO REGISTRADO'}</span><span class="text-[9px] font-bold opacity-70">${temFin ? `Movimento Financeiro (${abaFin})` : 'Somente gestão exibida'}</span></div>`;

    const cards = `<div class="grid grid-cols-3 gap-2">
      <div class="border rounded-xl p-2.5 text-center" style="border-color:var(--border-color);background:var(--bg-card)"><p class="text-[8px] font-bold uppercase opacity-60">Gestão</p><p class="text-xs font-extrabold tabular-nums" style="color:#a855f7">${moeda(totG)}</p></div>
      <div class="border rounded-xl p-2.5 text-center" style="border-color:var(--border-color);background:var(--bg-card)"><p class="text-[8px] font-bold uppercase opacity-60">Financeiro</p><p class="text-xs font-extrabold tabular-nums" style="color:#38bdf8">${moeda(totF)}</p></div>
      <div class="border rounded-xl p-2.5 text-center" style="border-color:var(--border-color);background:var(--bg-card)"><p class="text-[8px] font-bold uppercase opacity-60">Diferença</p><p class="text-xs font-extrabold tabular-nums ${Math.abs(difGeral) < 0.01 ? 'text-emerald-500' : 'text-red-400'}">${difGeral > 0 ? '+' : ''}${moeda(difGeral)}</p></div>
    </div>`;

    const htmlOrfaos = orfaos.length
      ? `<p class="text-[10px] font-bold uppercase opacity-60 pt-1">Lançamentos órfãos (ID sem membro)</p>` + orfaos.map(o =>
        `<div class="border rounded-xl p-3 text-[11px]" style="background:rgba(239,68,68,.08);border-color:rgba(239,68,68,.3)"><b class="text-red-400">ID ${esc(o.id)}</b> — ${moeda(o.valor)} p/ '${esc(o.destino)}' (${esc(o.status || 'pendente')})</div>`).join('')
      : '';

    el('semd-corpo').innerHTML = banner + cards + html + htmlOrfaos +
      `<button onclick="semAbrirDivergencias()" class="w-full py-2.5 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-rotate mr-1.5"></i>Recalcular</button>`;
  } catch(e){
    el('semd-corpo').innerHTML = `<p class="text-center text-xs text-red-500 py-8">${esc(e.message || 'Falha ao calcular divergências.')}</p>`;
  }
};

/* ---------- cadastro de membro (rol) — paridade abrir_cadastro_membro_semanal ---------- */
function _semModal(){
  let m = el('sem-modal');
  if (!m){
    const host = document.createElement('div');
    host.innerHTML = `<div id="sem-modal" class="hidden fixed inset-0 z-[85] flex items-center justify-center px-4" style="background:rgba(0,0,0,.55)">
      <div class="w-full max-w-md rounded-3xl border p-4 space-y-3" style="background:var(--bg-surface);border-color:var(--border-color)">
        <div class="flex items-center justify-between">
          <h3 id="semm-titulo" class="font-bold text-sm"><i id="semm-icone" class="fa-solid fa-user-plus mr-1.5" style="color:#10b981"></i><span id="semm-titulo-txt">Cadastrar novo membro</span></h3>
          <button onclick="semFecharModal()" class="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer" style="background:var(--bg-input)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Conselho</span><select id="semm-conselho" onchange="semMudaConselhoModal()" class="w-full px-2 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></select></div>
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Congregação</span><select id="semm-congregacao" class="w-full px-2 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></select></div>
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Nome completo</span><input id="semm-nome" placeholder="Nome do irmão(ã)" class="w-full px-2 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
        <div class="hidden"><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Telefone (com DDD — opcional)</span><input id="semm-tel" inputmode="tel" placeholder="(95) 9 9999-9999" oninput="semMascaraTel(this)" class="w-full px-2 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
        <button id="semm-btn" onclick="semSalvarNovoMembro()" class="w-full py-3 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#059669,#10b981)"><i class="fa-solid fa-user-plus mr-1.5"></i>Cadastrar membro</button>
      </div>
    </div>`;
    document.body.appendChild(host.firstElementChild);
    m = el('sem-modal');
  }
  return m;
}

window.semMascaraTel = function(inp){
  const d = inp.value.replace(/\D/g, '').slice(0, 11);
  inp.value = d.length > 10 ? `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`
    : d.length > 6 ? `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`
    : d.length > 2 ? `(${d.slice(0,2)}) ${d.slice(2)}` : d;
};

window.semMudaConselhoModal = async function(){
  const { porConselho } = await SGEG.mapaConselhos();
  const cons = el('semm-conselho')?.value || '';
  const cong = el('semm-congregacao');
  if (cong) cong.innerHTML = SGEG.ordenarCongregacoesG(porConselho[cons] || []).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
};

window.semFecharModal = function(){
  F.membroEdit = null;
  el('sem-modal')?.classList.add('hidden');
};

function _semModalModo(edicao){
  el('semm-titulo-txt').textContent = edicao ? 'Editar membro' : 'Cadastrar novo membro';
  el('semm-icone').className = edicao ? 'fa-solid fa-user-pen mr-1.5' : 'fa-solid fa-user-plus mr-1.5';
  const btn = el('semm-btn');
  if (btn) btn.innerHTML = edicao
    ? '<i class="fa-solid fa-floppy-disk mr-1.5"></i>Salvar alterações'
    : '<i class="fa-solid fa-user-plus mr-1.5"></i>Cadastrar membro';
}

window.semAbrirNovoMembro = async function(){
  _semModal();
  F.membroEdit = null;
  _semModalModo(false);
  const { porConselho } = await SGEG.mapaConselhos();
  const conselhos = SGEG.ordenarConselhosG(Object.keys(porConselho));
  el('semm-conselho').innerHTML = conselhos.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  await semMudaConselhoModal();
  el('semm-nome').value = ''; el('semm-tel').value = '';
  el('sem-modal').classList.remove('hidden');
  setTimeout(() => el('semm-nome')?.focus(), 120);
};

/* Edição de membro pelo rol — mesmo modal, com os dados preenchidos e a
   versao_base do registro (controle de concorrência otimista da API). */
window.semAbrirEditarMembro = async function(id){
  if (!semPodeEditar()){ toast('Seu perfil não pode editar membros.'); return; }
  const mem = (F.membros || []).find(x => _idMatch(x.id, id));
  if (!mem){ toast('Membro não encontrado.'); return; }
  _semModal();
  F.membroEdit = { id: mem.id, versao: Number(mem.versao || 0) };
  _semModalModo(true);
  const { porConselho } = await SGEG.mapaConselhos();
  const conselhos = SGEG.ordenarConselhosG(Object.keys(porConselho));
  const selCons = el('semm-conselho');
  selCons.innerHTML = conselhos.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  selCons.value = conselhos.includes(mem.conselho) ? mem.conselho : conselhos[0];
  await semMudaConselhoModal();
  const selCong = el('semm-congregacao');
  if (mem.congregacao && ![...selCong.options].some(o => o.value === mem.congregacao)){
    selCong.insertAdjacentHTML('beforeend', `<option value="${esc(mem.congregacao)}">${esc(mem.congregacao)}</option>`);
  }
  selCong.value = mem.congregacao || selCong.value;
  el('semm-nome').value = mem.nome || '';
  const tel = String(mem.telefone || '').trim();
  el('semm-tel').value = tel === '-' ? '' : tel;
  el('sem-modal').classList.remove('hidden');
  setTimeout(() => el('semm-nome')?.focus(), 120);
};

/* Menor ID livre (gap filling) — paridade gerar_id_padrao: reutiliza vagas de
   membros excluídos e nunca repete um ID já usado, mesmo em registro excluído. */
function _semProximoId(){
  const usados = new Set();
  for (const m of (F.membros || [])){
    const d = String(m.id ?? '').replace(/\D/g, '');
    if (d && +d > 0) usados.add(+d);
  }
  let n = 1; while (usados.has(n)) n++;
  return String(n).padStart(6, '0');
}

/* Detecção de possível cadastro duplicado — avisa quando já existe membro
   com nome igual (ignorando acentos), contido ou com pequena variação de
   grafia. É só aviso: xarás legítimos existem, o usuário decide. */
function _normNomeMembro(v){
  return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
function _distEdicaoNome(a, b){
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++){
    const cur = [i];
    for (let j = 1; j <= n; j++){
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}
function _semNomesParecidos(nome, idIgnorar){
  const alvo = _normNomeMembro(nome);
  if (alvo.length < 3) return [];
  return (F.membros || []).filter(m => {
    const mid = String(m.id || '');
    if ((idIgnorar && _idMatch(mid, idIgnorar)) || mid.startsWith('TMP')) return false;
    const outro = _normNomeMembro(m.nome);
    if (!outro) return false;
    if (outro === alvo) return true;
    if (outro.includes(alvo) || alvo.includes(outro)) return Math.min(outro.length, alvo.length) >= 8;
    return Math.min(outro.length, alvo.length) >= 6 && _distEdicaoNome(alvo, outro) <= 2;
  });
}

window.semSalvarNovoMembro = async function(){
  const edit = F.membroEdit;
  if (!semPodeEditar()){ toast(edit ? 'Seu perfil não pode editar membros.' : 'Seu perfil não pode cadastrar membros.'); return; }
  const nome = (el('semm-nome')?.value || '').trim();
  const conselho = el('semm-conselho')?.value || '';
  const congregacao = el('semm-congregacao')?.value || '';
  const tel = (el('semm-tel')?.value || '').trim() || '-';
  if (!nome || !conselho || !congregacao){ toast('Informe nome, conselho e congregação.'); return; }
  const btn = el('semm-btn');
  if (btn){ btn.disabled = true; btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin mr-1.5"></i>${edit ? 'Salvando…' : 'Cadastrando…'}`; }
  try {
    await carregarMembros();
    const parecidos = _semNomesParecidos(nome, edit?.id);
    if (parecidos.length){
      const lista = parecidos.slice(0, 3).map(m => `• ${esc(m.nome)} — ID ${esc(m.id)} (${esc(m.conselho || '')} / ${esc(m.congregacao || '')}${m.status === 'Ativo' ? '' : ' • INATIVO'})`).join('<br>');
      const okDup = await rcmConfirmar({
        titulo: 'Nome parecido já cadastrado', icone: 'fa-user-check', cor: '#f59e0b',
        okTexto: 'Salvar mesmo assim', naoTexto: 'Revisar',
        msg: `Encontrado(s) no rol:<br>${lista}${parecidos.length > 3 ? '<br>• ...' : ''}<br><br>Confirma que é outra pessoa?`
      });
      if (!okDup){
        if (btn){ btn.disabled = false; btn.innerHTML = edit ? '<i class="fa-solid fa-floppy-disk mr-1.5"></i>Salvar alterações' : '<i class="fa-solid fa-user-plus mr-1.5"></i>Cadastrar membro'; }
        return;
      }
    }
    const id = edit ? edit.id : _semProximoId();
    let r = await api('salvar_membro', {
      membro: { id, conselho, congregacao, nome, telefone: tel },
      operacao: 'salvar', versao_base: edit ? edit.versao : 0, idempotency_key: crypto.randomUUID(),
    }, sessao()?.token);
    /* Drift de versão sem mudança de conteúdo: se o registro na nuvem é idêntico
       ao que o usuário viu ao abrir a edição, só a versão divergiu (sync) —
       retenta com a versao_atual sem perder a edição. */
    if (r?.conflito && edit && r.versao_atual){
      const remoto = (F.membros || []).find(x => _idMatch(x.id, id));
      const eq = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
      const telEq = (a, b) => String(a || '-').replace(/\D/g, '') === String(b || '-').replace(/\D/g, '');
      if (remoto && eq(remoto.nome, edit.nome) && eq(remoto.conselho, edit.conselho) && eq(remoto.congregacao, edit.congregacao) && telEq(remoto.telefone, edit.telefone)){
        r = await api('salvar_membro', {
          membro: { id, conselho, congregacao, nome, telefone: tel },
          operacao: 'salvar', versao_base: Number(r.versao_atual), idempotency_key: crypto.randomUUID(),
        }, sessao()?.token);
      }
    }
    if (r?.ok === false || r?.erro) throw new Error(r.erro || (edit ? 'Falha ao salvar.' : 'Falha ao cadastrar.'));
    el('sem-modal').classList.add('hidden');
    F.membros = null; F.membroEdit = null;
    toast(edit ? 'Membro atualizado.' : `Membro cadastrado — ID ${id}.`);
    if (F.aba === 'rol') await dzCarregar(); else await semCarregar();
  } catch(e){
    toast(e.message || (edit ? 'Falha ao salvar membro.' : 'Falha ao cadastrar membro.'));
  } finally {
    if (btn){ btn.disabled = false; _semModalModo(!!F.membroEdit); }
  }
};

/* ============================================================================
   DRE DO CAMPO — demonstração do resultado (mensal | acumulado | anual)
   Replica core/sge_dre.py no cliente: monta os blocos a partir dos fechamentos
   (carregar_movimento_financeiro) + fundo do Círculo (app_config dre_circulo_*,
   publicado pelo desktop na importação). PDF oficial assinado via jsPDF.
   ============================================================================ */
const DRE_DEDUCOES = new Set(['Repasse da Oferta de Missões','Fundo Convencional','S.O.S Baixo Rio Branco 1%','Auxílio Presidencial 5%','Prebenda','Prebenda pastores auxiliares','Auxílio lideres de Congregação']);
const DRE_REP_CIRC = 'Caixa da Oferta do Circulo de Oração';
const DRE_ORDEM_ENT = ['Dízimos','Oferta Missionária','Oferta do Culto de Missões','Oferta da EBD Missionária','Oferta Missionária do Circulo de Oração','Oferta do Culto do Circulo de Oração','Oferta do Circulo de Oração - 6º Feira','Oferta do Circulo de Oração - Sábado','Oferta da EBD','Oferta do Culto da UMAD','Oferta Extra Ordinária'];
const DRE_ORDEM_DED = ['Repasse da Oferta de Missões','Fundo Convencional','Auxílio Presidencial 5%','S.O.S Baixo Rio Branco 1%','Prebenda','Prebenda pastores auxiliares','Auxílio lideres de Congregação'];
const DRE_GRUPOS = [
  ['Despesas administrativas', ['Telefone e Internet','Material de Expediente','Material de Limpeza','INSS, Taxas e Impostos Diversos']],
  ['Despesas de ocupação', ['Energia','Água e Esgoto','Locação de Imóveis']],
  ['Despesas com veículos e viagens', ['Combustivel e Lubrificantes','Manutenção de Veículo','Frete ou Aluguel de Veiculo','Passagens','Hospedagem']],
  ['Despesas com eventos e atividades', ['Alimentação para Eventos','Lanche EBD ou Santa Ceia','Material de Som','Divulgação de Eventos, Propaganda e Rádio','Vestuário ou Ornamentação']],
  ['Despesas sociais e assistenciais', ['Atendimento Social','Medicação','Presentes']],
];
const DRE_INVEST = ['Construção, Reforma ou Ampliação','Aquisição de Imoveis','Materiais de Bens Duráveis ou Utensílios'];
const DRE_IDX_MES = {}; MESES_ORD.forEach((m, i) => DRE_IDX_MES[m] = i + 1);
const DRE_ABREV = m => String(m || '').slice(0, 3);

const DR = { modo: 'balancete', ano: '', mes: '', doc: null, sub: 'dre', anoIni: '', anoFim: '' };
const CONT_SM = { 2023: 1320.00, 2024: 1412.00, 2025: 1518.00, 2026: 1621.00 };
const _contSM = a => CONT_SM[+a] || CONT_SM[Math.max(...Object.keys(CONT_SM).filter(k => +k <= +a))] || CONT_SM[2023];

const dreNeg = v => (v == null || Math.abs(v) < 0.005) ? null : -v;
const dreFmt = v => (v == null || Math.abs(v) < 0.005) ? '-' : ((v < 0 ? '(' : '') + Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (v < 0 ? ')' : ''));
const _dreOrd = (obj, ordem) => Object.entries(obj || {}).sort((a, b) => {
  const ia = ordem.indexOf(a[0]), ib = ordem.indexOf(b[0]);
  if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  return b[1] - a[1];
});

function dreDadosMes(mov){
  if (!mov || !mov.abas) return null;
  const chave = Object.keys(mov.abas).find(n => /fechamento/i.test(n));
  if (!chave) return null;
  const t = mov.abas[chave].totais || {};
  const sai = { ...(t.saidas_repasses_detalhadas || {}), ...(t.despesas_operacionais_detalhadas || {}) };
  return {
    entradas: Object.fromEntries(Object.entries(t.entradas_detalhadas || {}).filter(([, v]) => Math.abs(num(v)) > 0.004).map(([k, v]) => [k, num(v)])),
    deducoes: Object.fromEntries(Object.entries(sai).filter(([k, v]) => DRE_DEDUCOES.has(k) && Math.abs(num(v)) > 0.004).map(([k, v]) => [k, num(v)])),
    repasse_circulo: num(sai[DRE_REP_CIRC]),
    despesas: Object.fromEntries(Object.entries(sai).filter(([k, v]) => !DRE_DEDUCOES.has(k) && k !== DRE_REP_CIRC && Math.abs(num(v)) > 0.004).map(([k, v]) => [k, num(v)])),
    total_entradas: num(t.total_entradas), total_despesas: num(t.total_despesas),
    saldo_anterior: num(t.saldo_mes_anterior), saldo_campo: num(t.saldo_campo),
  };
}

const _cacheCirculoDRE = {};
async function dreCirculo(ano, mes){
  const mm = String(DRE_IDX_MES[mes] || 0).padStart(2, '0');
  const chave = `dre_circulo_${ano}_${mm}`;
  if (_cacheCirculoDRE[chave] === undefined){
    try {
      const res = await api('obter_config_sge', { chave }, sessao()?.token);
      _cacheCirculoDRE[chave] = res?.valor ? JSON.parse(res.valor) : null;
    } catch(e){ _cacheCirculoDRE[chave] = null; }
  }
  return _cacheCirculoDRE[chave];
}

function _dreAgregar(lista){
  const agg = { entradas: {}, deducoes: {}, repasse_circulo: 0, despesas: {},
    total_entradas: 0, total_despesas: 0, saldo_anterior: null, saldo_campo: null,
    circulo: { anterior: null, entradas: 0, despesas: 0, saldo: null }, meses: [] };
  const soma = (a, b) => { for (const [k, v] of Object.entries(b || {})) a[k] = (a[k] || 0) + v; };
  for (const d of lista){
    agg.meses.push(d.mes);
    soma(agg.entradas, d.entradas); soma(agg.deducoes, d.deducoes); soma(agg.despesas, d.despesas);
    agg.repasse_circulo += d.repasse_circulo;
    agg.total_entradas += d.total_entradas; agg.total_despesas += d.total_despesas;
    if (agg.saldo_anterior == null) agg.saldo_anterior = d.saldo_anterior;
    agg.saldo_campo = d.saldo_campo;
    const c = d.circulo;
    if (c){
      if (agg.circulo.anterior == null) agg.circulo.anterior = num(c.anterior);
      agg.circulo.entradas += num(c.entradas); agg.circulo.despesas += num(c.despesas);
      agg.circulo.saldo = num(c.saldo);
    }
  }
  if (agg.saldo_anterior == null) agg.saldo_anterior = 0;
  if (agg.saldo_campo == null) agg.saldo_campo = 0;
  return agg;
}

function _dreCalc(d){
  const b1 = d.total_entradas || Object.values(d.entradas).reduce((s, v) => s + v, 0);
  const b2 = Object.values(d.deducoes).reduce((s, v) => s + v, 0) + (d.repasse_circulo || 0);
  const inv = new Set(DRE_INVEST);
  let op = 0, iv = 0;
  for (const [k, v] of Object.entries(d.despesas)) (inv.has(k) ? iv += v : op += v);
  const res = b1 - b2 - op - iv;
  const c = d.circulo || {};
  const varF = (c.saldo != null && c.anterior != null) ? c.saldo - c.anterior : null;
  const rep_miss = num(d.deducoes['Repasse da Oferta de Missões']);
  return { b1, b2, op, iv, res, c, varF, rep_miss, liq: b1 - b2,
    consI: c.anterior != null ? d.saldo_anterior + c.anterior : null,
    consF: c.saldo != null ? d.saldo_campo + c.saldo : null };
}

function _dreLinhasN(periodos){
  const L = [];
  const cs = periodos.map(_dreCalc);
  const col = fn => periodos.map((d, i) => fn(d, cs[i]));
  const gap = () => { if (L.length && (L[L.length-1].tipo === 'tot' || L[L.length-1].tipo === 'sub')) L.push({ tipo: 'gap' }); };
  const sec = r => { gap(); L.push({ tipo: 'sec', rotulo: r.toUpperCase() }); };
  const it = (r, v) => L.push({ tipo: 'it', rotulo: r, valores: v });
  const sub = (r, v) => L.push({ tipo: 'sub', rotulo: r, valores: v });
  const tot = (r, v) => L.push({ tipo: 'tot', rotulo: r, valores: v });
  const uniao = dic => {
    const s = new Set();
    for (const d of periodos) for (const [k, v] of Object.entries(d[dic])) if (Math.abs(v || 0) > 0.004) s.add(k);
    return s;
  };

  sec('Receita bruta');
  const chavesEnt = uniao('entradas');
  const ordEnt = DRE_ORDEM_ENT.filter(k => chavesEnt.has(k))
    .concat([...chavesEnt].filter(k => !DRE_ORDEM_ENT.includes(k)).sort());
  for (const k of ordEnt) it(k, col(d => d.entradas[k]));
  tot('Total da receita bruta', col((d, c) => c.b1));

  sec('Deduções e destinações vinculadas');
  const chavesDed = uniao('deducoes');
  for (const k of DRE_ORDEM_DED) if (chavesDed.delete(k)) it(k, col(d => dreNeg(d.deducoes[k])));
  for (const k of [...chavesDed].sort()) it(k, col(d => dreNeg(d.deducoes[k])));
  it('Caixa da Oferta do Círculo de Oração (fundo vinculado)', col(d => dreNeg(d.repasse_circulo)));
  tot('Total das deduções', col((d, c) => c.b2 ? -c.b2 : null));
  sub('Receita líquida operacional do campo', col((d, c) => c.b1 - c.b2));

  const usado = new Set();
  for (const [grupo, itens] of DRE_GRUPOS){
    const chaves = itens.filter(k => periodos.some(d => Math.abs(d.despesas[k] || 0) > 0.004));
    if (!chaves.length) continue;
    chaves.forEach(k => usado.add(k));
    sec(grupo);
    for (const k of chaves.sort()) it(k, col(d => dreNeg(d.despesas[k])));
    sub('Subtotal — ' + grupo, col(d => dreNeg(chaves.reduce((s, k) => s + (d.despesas[k] || 0), 0) || null)));
  }
  const resto = [...uniao('despesas')].filter(k => !usado.has(k) && !DRE_INVEST.includes(k));
  if (resto.length){ sec('Outras despesas operacionais'); for (const k of resto.sort()) it(k, col(d => dreNeg(d.despesas[k]))); }
  sub('Total das despesas operacionais', col((d, c) => c.op ? -c.op : null));

  sec('Investimentos e ampliação');
  const temInv = cs.some(c => c.iv);
  for (const k of DRE_INVEST){ if (periodos.some(d => d.despesas[k])) it(k, col(d => dreNeg(d.despesas[k]))); }
  sub('Total de investimentos e ampliação', col((d, c) => temInv ? (c.iv ? -c.iv : null) : null));
  gap();
  sub('Total de despesas do campo (sem repasses/deduções)', col((d, c) => (c.op + c.iv) ? -(c.op + c.iv) : null));
  tot('Resultado operacional líquido do campo — déficit (−) / superávit (+)', col((d, c) => c.res));
  gap();
  tot('Total geral de despesas', col((d, c) => (c.b2 + c.op + c.iv) ? -(c.b2 + c.op + c.iv) : null));
  gap();
  tot('Resultado do período — ' + (cs[cs.length - 1].res >= 0 ? 'superávit' : 'déficit'), col((d, c) => c.res));

  sec('Fundo vinculado — Círculo de Oração (caixa à parte)');
  it('Saldo do fundo no início do período', col((d, c) => c.c.anterior));
  it('Repasse do campo ao fundo (soma das 3 ofertas do Círculo)', col(d => d.repasse_circulo || null));
  it('Outras entradas recebidas direto pelo fundo', col((d, c) => c.c.entradas == null ? null : +(c.c.entradas - (d.repasse_circulo || 0)).toFixed(2)));
  sub('Total de entradas do fundo', col((d, c) => c.c.entradas));
  it('Saídas do fundo', col((d, c) => dreNeg(c.c.despesas)));
  sub('Variação do fundo no período', col((d, c) => c.varF));
  tot('Saldo acumulado do fundo', col((d, c) => c.c.saldo));

  sec('Fechamento consolidado — caixa real');
  it('Saldo de caixa no início do período (campo + fundo)', col((d, c) => c.consI));
  it('Resultado do período', col((d, c) => c.res));
  it('Variação do fundo do Círculo', col((d, c) => c.varF));
  it('Caixa operacional do campo', col(d => d.saldo_campo));
  it('Caixa do fundo (Círculo de Oração)', col((d, c) => c.c.saldo));
  tot('Saldo de caixa consolidado', col((d, c) => c.consF));
  return L;
}

async function dreMontarDados(ano, mes, modo){
  const periodos = await SGEG.listarPeriodos();
  const disp = new Set((periodos || []).map(p => `${p.ano}_${cfq(p.mes)}`));
  const tem = (a, m) => disp.has(`${a}_${cfq(m)}`);
  const idx = DRE_IDX_MES[mes] || 12;

  if (modo === 'serie'){
    const anos = [...new Set((periodos || []).map(p => String(p.ano)))].sort().reverse().slice(0, 4);
    if (!anos.length) return { erro: 'Nenhum fechamento importado.' };
    const agregados = [], colunas = [], avisos = [];
    for (const a of anos){
      const lista = [], falt = [];
      for (const m of MESES_ORD.filter(mm => tem(a, mm))){
        const mov = await SGEG.carregarMovimento(a, m);
        const d = dreDadosMes(mov);
        if (!d){ falt.push(m); continue; }
        d.mes = m; d.ano = a;
        d.circulo = await dreCirculo(a, m);
        lista.push(d);
      }
      if (!lista.length) continue;
      agregados.push(_dreAgregar(lista));
      colunas.push({ ano: a, rotulo: a + (lista.length < 12 ? '*' : '') });
      if (falt.length) avisos.push(`${a}: exercício parcial — sem ${falt.join(', ')}.`);
    }
    if (!agregados.length) return { erro: 'Nenhum fechamento importado.' };
    const calcs = agregados.map(_dreCalc);
    const linhasSerie = _dreLinhasN(agregados);
    const consRef = calcs[0].consF;
    const base = `serie|${colunas.map(c => c.ano).join(',')}|${calcs[0].b1.toFixed(2)}|${consRef == null ? '' : consRef.toFixed(2)}`;
    let codigo = '';
    try { if (crypto?.subtle){ const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(base)); codigo = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2,'0')).join('').substring(0,4).toUpperCase(); } } catch(e){}
    if (!codigo){ let h = 5381; for (let i = 0; i < base.length; i++) h = ((h << 5) + h + base.charCodeAt(i)) >>> 0; codigo = h.toString(16).toUpperCase().padStart(8,'0').slice(0,4); }
    return { modo: 'serie', colunas, linhas_serie: linhasSerie, avisos, assinado: false,
      subtitulo: `Demonstração do resultado por exercício — ${colunas[colunas.length-1].ano} a ${colunas[0].ano} (*exercício parcial)`,
      verificacao: { url: `https://adbrasil-rorainopolis.github.io/sge/verificar.html?t=dre&c=rorainopolis&a=${colunas[0].ano}&o=serie&e=${colunas.map(c => c.ano).join(',')}&x=${calcs[0].b1.toFixed(2)},${consRef == null ? '' : consRef.toFixed(2)}&h=${codigo}`, codigo: `SGE-DRE-SERIE·${codigo}` } };
  }

  if (modo === 'acumanual'){
    const aI = parseInt(DR.anoIni, 10) || 0, aF = parseInt(DR.anoFim, 10) || 0;
    const ini = Math.min(aI, aF), fim = Math.max(aI, aF);
    if (!ini || !fim) return { erro: 'Selecione a faixa de anos (de/até).' };
    const anosFaixa = [];
    for (let a = ini; a <= fim; a++) anosFaixa.push(String(a));
    const lista = [], avisos = [];
    for (const a of anosFaixa){
      for (const m of MESES_ORD.filter(mm => tem(a, mm))){
        const mov = await SGEG.carregarMovimento(a, m);
        const d = dreDadosMes(mov);
        if (!d) continue;
        d.mes = m; d.ano = a;
        d.circulo = await dreCirculo(a, m);
        lista.push(d);
      }
      const n = MESES_ORD.filter(mm => tem(a, mm)).length;
      if (!n) avisos.push(`${a}: exercício sem nenhum fechamento — não entrou na soma.`);
      else if (n < 12) avisos.push(`${a}: exercício parcial (${n}/12 meses).`);
    }
    if (!lista.length) return { erro: `Nenhum fechamento importado entre ${ini} e ${fim}.` };
    const agg = _dreAgregar(lista);
    const calc = _dreCalc(agg);
    const base = `acumanual|${ini}-${fim}|${calc.b1.toFixed(2)}|${calc.res.toFixed(2)}|${calc.consF == null ? '' : calc.consF.toFixed(2)}`;
    let codigo = '';
    try { if (crypto?.subtle){ const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(base)); codigo = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2,'0')).join('').substring(0,4).toUpperCase(); } } catch(e){}
    if (!codigo){ let h = 5381; for (let i = 0; i < base.length; i++) h = ((h << 5) + h + base.charCodeAt(i)) >>> 0; codigo = h.toString(16).toUpperCase().padStart(8,'0').slice(0,4); }
    const xQr = `${calc.b1.toFixed(2)},${calc.res.toFixed(2)},${calc.consF == null ? '' : calc.consF.toFixed(2)}`;
    return { modo: 'acumanual', ano: String(fim), mes: 'Dezembro', ano_ini: String(ini), ano_fim: String(fim),
      colunas: [{ rotulo: `${ini}–${fim}` }], blocos: [{ titulo: '', cols: [0] }],
      linhas: _dreLinhasN([agg]), avisos, assinado: true,
      subtitulo: `Demonstração do resultado acumulado — soma de todos os fechamentos dos exercícios de ${ini} a ${fim} (${lista.length} meses)`,
      verificacao: { url: `https://adbrasil-rorainopolis.github.io/sge/verificar.html?t=dre&c=rorainopolis&a=${fim}&m=12&o=acumanual&e=${ini}-${fim}&x=${xQr}&h=${codigo}`, codigo: `SGE-DRE-ACUM${ini}${fim}·${codigo}` } };
  }

  const anoB = String(+ano - 1);
  let listaPares = [], colunas = [], subt = '', blocos = null;
  if (modo === 'anual'){
    listaPares = [
      MESES_ORD.filter(m => tem(ano, m)).map(m => [ano, m]),
      MESES_ORD.filter(m => tem(anoB, m)).map(m => [anoB, m]),
    ];
    const curso = listaPares[0].length < 12;
    colunas = [{ rotulo: ano + (curso ? '*' : '') }, { rotulo: anoB }];
    subt = !curso ? `Exercícios findos em 31 de dezembro de ${ano} e ${anoB}`
      : `Exercício de ${ano} em curso (acumulado até ${mes.toLowerCase()}) e exercício completo de ${anoB} (*parcial)`;
    modo = 'anual';
  } else {
    // balancete: bloco do mês isolado + bloco do acumulado comparativo (assinado)
    modo = 'balancete';
    const abr = DRE_ABREV(mes);
    listaPares = [
      tem(ano, mes) ? [[ano, mes]] : [],
      MESES_ORD.slice(0, idx).filter(m => tem(ano, m)).map(m => [ano, m]),
      MESES_ORD.slice(0, idx).filter(m => tem(anoB, m)).map(m => [anoB, m]),
    ];
    colunas = [{ rotulo: `${abr}/${ano}` },
               { rotulo: `Jan–${abr}/${String(ano).slice(-2)}` }, { rotulo: `Jan–${abr}/${anoB.slice(-2)}` }];
    blocos = [{ titulo: `Demonstração do mês — ${mes} de ${ano}`, cols: [0] },
              { titulo: `Acumulado do exercício — janeiro a ${mes.toLowerCase()}`, cols: [1, 2] }];
    subt = `Competência finda em ${mes.toLowerCase()} de ${ano}, seguida do acumulado do exercício até ${mes.toLowerCase()} comparado ao mesmo período de ${anoB}`;
  }
  const carrega = async pares => {
    const lista = [], falt = [];
    for (const [a, m] of pares){
      const mov = await SGEG.carregarMovimento(a, m);
      const d = dreDadosMes(mov);
      if (!d){ falt.push(`${m}/${a}`); continue; }
      d.mes = m; d.ano = a;
      d.circulo = await dreCirculo(a, m);
      lista.push(d);
    }
    return [_dreAgregar(lista), falt];
  };
  const carregados = await Promise.all(listaPares.map(carrega));
  const aggs = carregados.map(c => c[0]);
  const falts = carregados.map(c => c[1]);
  const dA = aggs[0];
  if (!dA.meses.length) return { erro: `Nenhum fechamento importado para o período (${colunas[0].rotulo}).` };
  const avisos = [];
  if (falts[0].length) avisos.push(`Meses sem fechamento no período atual: ${falts[0].join(', ')}.`);
  if (modo === 'balancete' && falts[1]?.length) avisos.push(`Meses sem fechamento no acumulado de ${ano}: ${falts[1].join(', ')}.`);
  const fB = [...new Set((falts[falts.length - 1] || []))];
  if (fB.length) avisos.push(`Meses sem fechamento no período comparado (${anoB}): ${fB.join(', ')}.`);
  if (dA.circulo.anterior == null) avisos.push('Fundo do Círculo: planilha do círculo ainda não publicada pelo desktop — bloco exibido parcialmente.');
  const calcs = aggs.map(_dreCalc);
  const A = calcs[0];
  const base = `${modo}|${ano}|${mes}|` + calcs.map(c => `${c.b1.toFixed(2)}/${c.res.toFixed(2)}/${c.consF == null ? '' : c.consF.toFixed(2)}`).join('|');
  let codigo = '';
  try {
    if (crypto?.subtle){
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(base));
      codigo = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').substring(0, 4).toUpperCase();
    }
  } catch(e){}
  if (!codigo){ let h = 5381; for (let i = 0; i < base.length; i++) h = ((h << 5) + h + base.charCodeAt(i)) >>> 0; codigo = h.toString(16).toUpperCase().padStart(8, '0').slice(0, 4); }
  const mm = String(idx).padStart(2, '0');
  const xQr = calcs.map(c => `${c.b1.toFixed(2)},${c.res.toFixed(2)},${c.consF == null ? '' : c.consF.toFixed(2)}`).join(';');
  return { modo, ano, mes, colunas, blocos, linhas: _dreLinhasN(aggs), avisos,
    rotulo_a: colunas[0].rotulo, rotulo_b: colunas[1]?.rotulo || '',
    subtitulo: subt, assinado: true,
    verificacao: { url: `https://adbrasil-rorainopolis.github.io/sge/verificar.html?t=dre&c=rorainopolis&a=${ano}&m=${mm}&o=${modo}&v=${A.consF == null ? '' : A.consF.toFixed(2)}&x=${xQr}&h=${codigo}`, codigo: `SGE-DRE-${mes.slice(0, 3).toUpperCase()}${String(ano).slice(-2)}·${codigo}` } };
}

/* CSS isolado do documento contábil — independente do RCM_CSS, garante que o
   preview da DRE sempre sai com fundo branco/texto escuro, mesmo se a aba
   Relatório de Caixa nunca tiver sido aberta nesta sessão. */
const DRE_CSS = `
.dre-doc{font-family:Arial,Helvetica,sans-serif;font-size:8.6px;color:#111;background:#fff;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.28)}
.dre-doc table{border-collapse:collapse;width:100%}
.dre-doc td{padding:2px 5px}
.dre-doc thead{display:table-header-group}
.dre-doc tr{page-break-inside:avoid}
.dre-doc tr.dd-sec{page-break-after:avoid}
.dre-doc tr.dd-sub,.dre-doc tr.dd-tot{page-break-before:avoid}
.dre-doc .dd-cab{display:flex;align-items:center;justify-content:center}
.dre-doc .dd-timb{max-width:84%;max-height:64px;object-fit:contain;object-position:center top;margin:0 auto}
.dre-doc .dd-qr{display:flex;flex-direction:column;align-items:center;margin:14px auto 0;page-break-inside:avoid}
.dre-doc .dd-qr canvas,.dre-doc .dd-qr img{width:68px!important;height:68px!important;image-rendering:pixelated;display:block}
.dre-doc .dd-tit{font-size:9px;margin-top:5px;line-height:1.55;text-align:center}
.dre-doc .dd-bloco-tit{font-size:9px;font-weight:bold;text-align:center;margin:16px 0 0;letter-spacing:.2px;page-break-after:avoid}
.dre-doc .dd-sec td{background:#e9edf6;font-weight:bold;letter-spacing:.3px;padding:4px 5px}
.dre-doc .dd-sub td,.dre-doc .dd-tot td{font-weight:bold;background:#f4f6fa}
.dre-doc .dd-sub td.dd-v,.dre-doc .dd-tot td.dd-v{border-top:.5px solid #000}
.dre-doc .dd-tot td.dd-v{border-bottom:2px double #000}
.dre-doc .dd-v{text-align:right;white-space:nowrap}
.dre-doc .dd-gap td{padding:2px 0;font-size:4px}
.dre-doc .dd-nota{font-size:6.5px;color:#555;margin-top:8px;line-height:1.45;page-break-inside:avoid}
.dre-doc .dd-sigs{display:flex;gap:4%;margin-top:30px;font-size:7px;text-align:center;line-height:1.45;page-break-inside:avoid}
.dre-doc .dd-sig{flex:1}
.dre-doc .dd-sig .ln{border-top:1px solid #000;padding-top:3px;margin:0 4px}
`;
function _dreCss(){ if (!el('dre-doc-css')){ const st = document.createElement('style'); st.id = 'dre-doc-css'; st.textContent = DRE_CSS; document.head.appendChild(st); } }

const DRE_ASSINATURAS = [['Carlos Daniel Almeida de Alencar', 'Contador — CRC-RR 002134/O', 'CPF 044.213.512-29'],
  ['Wallace Carlos de Lima Muniz', '1º Tesoureiro do Campo', 'CPF 663.033.202-44'],
  ['Lindjard Feitosa Rodrigues de Matos', 'Pastora do Campo — Portaria PT-003/2025', 'CPF 006.321.792-95']];

function _dreQrNo(elId, dre){
  const qrEl = el(elId);
  if (!qrEl || !dre.verificacao?.url || typeof QRCode === 'undefined') return;
  try {
    qrEl.innerHTML = '';
    qrEl.style.cssText += ';background:#fff;padding:3px';
    let imgSrc = null;
    try {
      const cv = document.createElement('canvas');
      if (sgeQrRender(cv, dre.verificacao.url, 680)) imgSrc = cv.toDataURL('image/png');
    } catch(e1){}
    if (!imgSrc){
      try {
        const tmp = document.createElement('div');
        new QRCode(tmp, { text: dre.verificacao.url, width: 680, height: 680, correctLevel: QRCode.CorrectLevel.H });
        const cv2 = tmp.querySelector('canvas');
        if (cv2) imgSrc = cv2.toDataURL('image/png');
        const im2 = tmp.querySelector('img');
        if (!imgSrc && im2 && String(im2.src).startsWith('data:')) imgSrc = im2.src;
      } catch(e2){}
    }
    if (imgSrc){
      const img = new Image();
      img.src = imgSrc; img.alt = 'QR de verificação';
      img.style.cssText = 'width:68px;height:68px;image-rendering:pixelated;display:block;margin:0 auto';
      qrEl.appendChild(img);
    }
    const k = document.createElement('div');
    k.style.cssText = 'font-size:6.5px;color:#777;font-family:monospace;letter-spacing:.5px;margin-top:1px;word-break:break-all';
    k.textContent = dre.verificacao.codigo;
    qrEl.appendChild(k);
  } catch(e){}
}

window.renderContabil = function(){
  const corpo = el('dash-conteudo');
  if (!corpo) return;
  _dreCss();
  const agora = new Date();
  DR.ano = DR.ano || String(agora.getFullYear());
  DR.mes = DR.mes || MESES_ORD[agora.getMonth()];
  corpo.innerHTML = `
    <div class="space-y-3">
      <div class="border rounded-2xl p-3.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex items-center gap-2"><h2 class="font-bold text-sm flex-1 flex items-center gap-2" style="color:var(--text-accent)"><i class="fa-solid fa-scale-balanced" style="color:#818cf8"></i> Módulo Contábil</h2>
          <button onclick="ajudaAbrir('contabil')" title="Como usar — ajuda do módulo" class="w-7 h-7 rounded-full border text-[11px] font-extrabold cursor-pointer shrink-0" style="border-color:var(--border-color);color:var(--color-primary)">?</button></div>
        <p class="text-[10px] opacity-60 mt-0.5">Demonstrações contábeis oficiais do campo — acesso restrito (administradores ou concessão na Gestão de Usuários).</p>
      </div>
      <div class="grid grid-cols-2 gap-1.5">
        ${[['dre','Demonstrações','fa-scale-balanced','#818cf8'],['indicadores','Indicadores','fa-chart-line','#38bdf8']].map(([v, t, ico, cor]) =>
          `<button onclick="contSub('${v}')" data-sub="${v}" class="cont-sub px-1.5 py-2 rounded-xl border text-[9px] font-bold cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid ${ico} mr-0.5" style="color:${cor}"></i>${t}</button>`).join('')}
      </div>
      <div class="grid grid-cols-2 gap-2 border rounded-2xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano</span>${selF('dre-ano', [], DR.ano, 'contPeriodoMudou()')}</div>
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Mês</span>${selF('dre-mes', MESES_ORD.map(m => [m, m]), DR.mes, 'contPeriodoMudou()')}</div>
      </div>
      <div id="cont-sub-dre" class="cont-sub-pane space-y-3">
        <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
          <div class="grid grid-cols-4 gap-1.5" id="dre-modos">
            ${[['balancete','Balancete'],['anual','Exercício'],['serie','Série'],['acumanual','Acum. Anual']].map(([v, t]) =>
              `<button onclick="dreModoM('${v}')" data-modo="${v}" class="dre-modo-m px-1.5 py-2 rounded-xl border text-[9px] font-bold cursor-pointer" style="border-color:var(--border-color)">${t}</button>`).join('')}
          </div>
          <div id="dre-faixa-m" class="hidden grid grid-cols-2 gap-2">
            <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">De (ano)</span>${selF('dre-ano-de', [], DR.anoIni, 'dreCarregar()')}</div>
            <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Até (ano)</span>${selF('dre-ano-ate', [], DR.anoFim, 'dreCarregar()')}</div>
          </div>
          <button onclick="drePdf()" class="w-full py-2 rounded-xl border text-[10px] font-bold cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-file-pdf text-red-400 mr-1"></i>Gerar PDF oficial</button>
        </div>
        <div id="dre-doc-m" class="overflow-x-auto"></div>
      </div>
      <div id="cont-sub-indicadores" class="cont-sub-pane hidden space-y-3">
        <div class="border rounded-2xl p-3 flex items-center gap-2.5" style="background:rgba(56,189,248,.08);border-color:rgba(56,189,248,.30)">
          <i class="fa-solid fa-scale-balanced text-sky-400 text-lg shrink-0"></i>
          <p class="text-[10px] opacity-70">Resultados convertidos em <b>salários mínimos</b> do exercício vigente e <b>crescimento interanual</b> (mês × mesmo mês do ano anterior, e acumulado jan–mês).</p>
        </div>
        <div id="ind-sm-banner-m"></div>
        <div id="ind-yoy-cards-m" class="grid grid-cols-1 gap-2.5"></div>
        <div class="border rounded-2xl overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
          <div class="px-4 py-3 border-b" style="border-color:var(--border-color)"><h3 class="font-bold text-sm">Resultados em salários mínimos</h3><span id="ind-sm-legenda-m" class="text-[10px] opacity-60"></span></div>
          <div class="overflow-x-auto"><table class="w-full text-left text-xs whitespace-nowrap"><thead style="background:var(--bg-surface)"><tr>
            <th class="p-3">Rubrica</th><th class="p-3 text-right">Mês (R$)</th><th class="p-3 text-right">Mês (SM)</th><th class="p-3 text-right">Acum. (R$)</th><th class="p-3 text-right">Acum. (SM)</th></tr></thead>
            <tbody id="ind-sm-tbody-m" class="divide-y" style="border-color:var(--border-color)"></tbody></table></div>
        </div>
        <div class="border rounded-2xl overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
          <div class="px-4 py-3 border-b" style="border-color:var(--border-color)"><h3 class="font-bold text-sm">Crescimento interanual (YoY)</h3><span id="ind-yoy-legenda-m" class="text-[10px] opacity-60"></span></div>
          <div class="overflow-x-auto"><table class="w-full text-left text-xs whitespace-nowrap"><thead style="background:var(--bg-surface)"><tr>
            <th class="p-3">Período</th><th class="p-3 text-right">Atual</th><th class="p-3 text-right">Ano ant.</th><th class="p-3 text-right">Δ nominal</th><th class="p-3 text-right">Em SM</th><th class="p-3 text-right">Δ real</th></tr></thead>
            <tbody id="ind-yoy-tbody-m" class="divide-y" style="border-color:var(--border-color)"></tbody></table></div>
        </div>
        <div class="border rounded-2xl overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
          <div class="px-4 py-3 border-b" style="border-color:var(--border-color)"><h3 class="font-bold text-sm">Índices sobre a receita bruta</h3><p class="text-[10px] opacity-60 mt-0.5">Quanto de cada real arrecadado fica na operação (líquida) e vai para missões (repasse).</p></div>
          <div class="overflow-x-auto"><table class="w-full text-left text-xs whitespace-nowrap"><thead style="background:var(--bg-surface)"><tr>
            <th class="p-3">Índice</th><th class="p-3 text-right">Mês</th><th class="p-3 text-right">Ano ant.</th><th class="p-3 text-right">Δ p.p.</th><th class="p-3 text-right">Acum.</th><th class="p-3 text-right">Acum. ant.</th><th class="p-3 text-right">Δ p.p.</th></tr></thead>
            <tbody id="ind-razoes-tbody-m" class="divide-y" style="border-color:var(--border-color)"></tbody></table></div>
        </div>
        <div class="flex items-center gap-2 px-1">
          <span class="text-[9px] font-extrabold uppercase tracking-wider opacity-60">Anos</span>
          <div id="ind-anos-sel-m" class="flex flex-wrap gap-1.5"></div>
        </div>
        <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)">
          <h3 class="font-bold text-sm">Receita líquida ÷ bruta</h3>
          <p id="ind-graf-liq-leg-m" class="text-[10px] opacity-60 mt-0.5 mb-2"></p>
          <div class="relative h-52"><canvas id="ind-graf-liq-m"></canvas></div>
        </div>
        <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)">
          <h3 class="font-bold text-sm">Repasse de missões ÷ bruta</h3>
          <p id="ind-graf-miss-leg-m" class="text-[10px] opacity-60 mt-0.5 mb-2"></p>
          <div class="relative h-52"><canvas id="ind-graf-miss-m"></canvas></div>
        </div>
        <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)">
          <h3 class="font-bold text-sm">Capex — investimento ÷ receita líquida</h3>
          <p id="ind-graf-capex-leg-m" class="text-[10px] opacity-60 mt-0.5 mb-2"></p>
          <div class="relative h-52"><canvas id="ind-graf-capex-m"></canvas></div>
        </div>
        <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)">
          <h3 class="font-bold text-sm">Evolução interanual mensal da arrecadação</h3>
          <p class="text-[10px] opacity-60 mt-0.5 mb-2">Variação da receita bruta de cada mês contra o mesmo mês do ano anterior.</p>
          <div class="relative h-52"><canvas id="ind-graf-yoy-m"></canvas></div>
        </div>
      </div>
    </div>`;
  _contEstiloSub();
  _dreEstiloModo();
  SGEG.listarPeriodos().then(ps => {
    const anos = [...new Set((ps || []).map(p => String(p.ano)))].sort();
    const sel = el('dre-ano');
    if (sel && !sel.options.length) anos.forEach(a => sel.add(new Option(a, a, false, a === DR.ano)));
    [['dre-ano-de', anos[0]], ['dre-ano-ate', anos[anos.length - 1]]].forEach(([id, padrao]) => {
      const s = el(id);
      if (s && !s.options.length) anos.forEach(a => s.add(new Option(a, a, false, a === padrao)));
    });
    contSub(DR.sub || 'dre');
  });
}

function contSubPermitida(sub){
  if (typeof sgeEhAdmin === 'function' && sgeEhAdmin()) return true;
  const perms = (typeof sgeAcessos === 'function' ? sgeAcessos().permissoes : []) || [];
  if (perms.some(p => p.modulo === 'contabil' && p.aba === sub)) return true;
  // Com regras granulares de outras áreas, o marcador '*' vale só como "módulo habilitado".
  if (perms.some(p => p.modulo === 'contabil' && p.aba && p.aba !== '*')) return false;
  return perms.some(p => p.modulo === 'contabil' && (!p.aba || p.aba === '*'));
}
window.contSub = function(sub){
  ['dre','indicadores'].forEach(n => {
    const b = document.querySelector(`.cont-sub[data-sub="${n}"]`);
    if (b) b.classList.toggle('hidden', !contSubPermitida(n));
  });
  if (!contSubPermitida(sub)) sub = ['dre','indicadores'].find(contSubPermitida) || 'dre';
  DR.sub = sub;
  _contEstiloSub();
  ['dre','indicadores'].forEach(n => el('cont-sub-' + n)?.classList.toggle('hidden', n !== sub));
  if (sub === 'dre') dreCarregar();
  else if (sub === 'indicadores') contIndicadores();
};
window.contPeriodoMudou = function(){
  DR.ano = el('dre-ano')?.value || DR.ano; DR.mes = el('dre-mes')?.value || DR.mes;
  if ((DR.sub || 'dre') === 'dre') dreCarregar();
  else if (DR.sub === 'indicadores') contIndicadores();
};
function _contEstiloSub(){
  document.querySelectorAll('.cont-sub').forEach(b => {
    const ativo = b.dataset.sub === (DR.sub || 'dre');
    b.style.background = ativo ? 'rgba(99,102,241,.16)' : 'var(--bg-card)';
    b.style.borderColor = ativo ? '#818cf8' : 'var(--border-color)';
    b.style.color = ativo ? '#a5b4fc' : 'var(--text-muted)';
  });
}

/* ---------- Indicadores Contábeis (SM + YoY) ---------- */
async function _contDados(ano, mes){
  const mov = await SGEG.carregarMovimento(ano, mes);
  const d = dreDadosMes(mov);
  if (!d) return null;
  d.mes = mes; d.ano = ano;
  d.circulo = await dreCirculo(ano, mes);
  return _dreCalc(_dreAgregar([d]));
}
async function _contAcum(ano, idxMes){
  const lista = [];
  for (const m of MESES_ORD.slice(0, idxMes)){
    const d = await _contMesBruto(ano, m);
    if (d) lista.push(d);
  }
  return lista.length ? _dreCalc(_dreAgregar(lista)) : null;
}
async function _contMesBruto(ano, mes){
  const mov = await SGEG.carregarMovimento(ano, mes);
  const d = dreDadosMes(mov);
  if (!d) return null;
  d.mes = mes; d.ano = ano;
  d.circulo = await dreCirculo(ano, mes);
  return d;
}
const _contYoy = (at, ant) => (ant == null || Math.abs(ant) < 0.005)
  ? { atual: at, anterior: ant, pct: null, sem_base: true }
  : { atual: at, anterior: ant, pct: +(((at - ant) / Math.abs(ant)) * 100).toFixed(1), sem_base: false };

window.contIndicadores = async function(){
  const ano = el('dre-ano')?.value || DR.ano, mes = el('dre-mes')?.value || DR.mes;
  const idx = DRE_IDX_MES[mes] || 12;
  const tbody = el('ind-sm-tbody-m');
  if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center opacity-70"><div class="spin" style="display:inline-block"></div> Calculando…</td></tr>';
  const anoB = String(+ano - 1);
  const [mA, mB, acA, acB] = await Promise.all([
    _contDados(ano, mes), _contDados(anoB, mes), _contAcum(ano, idx), _contAcum(anoB, idx)]);
  const smA = _contSM(ano), smB = _contSM(anoB);
  const emSM = (c, sm) => !c ? null : {
    receita: c.b1, deducoes: c.b2, despesas: c.op + c.iv, resultado: c.res, caixa: c.consF,
    receita_liq: c.liq, rep_miss: c.rep_miss,
    liq_pct: c.b1 ? +(c.liq / c.b1 * 100).toFixed(1) : null,
    rep_miss_pct: c.b1 ? +(c.rep_miss / c.b1 * 100).toFixed(1) : null,
    capex_pct: c.liq ? +(c.iv / c.liq * 100).toFixed(1) : null,
    receita_sm: c.b1 / sm, deducoes_sm: c.b2 / sm, despesas_sm: (c.op + c.iv) / sm,
    resultado_sm: c.res / sm, caixa_sm: c.consF == null ? null : c.consF / sm };
  // série mensal jan→mes — últimos 4 exercícios p/ gráficos de evolução %
  const anosRange = [+ano - 3, +ano - 2, +ano - 1, +ano].map(String);
  const p = c => !c ? null : {
    receita: c.b1, liq: c.liq, rep_miss: c.rep_miss,
    liq_pct: c.b1 ? +(c.liq / c.b1 * 100).toFixed(1) : null,
    rep_miss_pct: c.b1 ? +(c.rep_miss / c.b1 * 100).toFixed(1) : null,
    capex_pct: c.liq ? +(c.iv / c.liq * 100).toFixed(1) : null };
  const serie = [];
  for (let i = 0; i < idx; i++){
    const m = MESES_ORD[i];
    const blocos = await Promise.all(anosRange.map(ay => _contDados(ay, m)));
    const anosMap = {};
    anosRange.forEach((ay, j) => anosMap[ay] = p(blocos[j]));
    const pa = anosMap[ano], pb = anosMap[anoB];
    serie.push({ mes: m, abrev: DRE_ABREV(m), a: pa, b: pb, anos: anosMap,
      yoy_rec: (pa && pb && Math.abs(pb.receita) >= 0.005)
        ? +(((pa.receita - pb.receita) / Math.abs(pb.receita)) * 100).toFixed(1) : null });
  }
  const ind = {
    rotulo: `${DRE_ABREV(mes)}/${ano}`, rotulo_ant: `${DRE_ABREV(mes)}/${anoB}`,
    sm_ano: ano, sm_valor: smA, sm_ano_ant: anoB, sm_valor_ant: smB,
    mes: emSM(mA, smA), mes_anterior: emSM(mB, smB),
    acumulado: emSM(acA, smA), acumulado_anterior: emSM(acB, smB),
    yoy_mes: _contYoy(mA?.b1, mB?.b1), yoy_acumulado: _contYoy(acA?.b1, acB?.b1),
    yoy_resultado: _contYoy(mA?.res, mB?.res),
    yoy_sm_mes: _contYoy(mA ? mA.b1 / smA : null, mB ? mB.b1 / smB : null),
    yoy_sm_acumulado: _contYoy(acA ? acA.b1 / smA : null, acB ? acB.b1 / smB : null),
    serie_meses: serie, anos_serie: anosRange,
    sem_base: !mB && !acB,
  };
  _contRenderInd(ind, mes, ano);
};

function _contRenderInd(ind, mes, ano){
  const fmtSM = v => (v === null || v === undefined || !isFinite(v)) ? '—' : `${v.toFixed(2)} SM`;
  const seloVar = y => {
    if (!y || y.sem_base) return '<span class="text-[10px] opacity-50">sem base</span>';
    const bom = y.pct >= 0;
    return `<span class="${bom ? 'text-emerald-500' : 'text-red-500'} text-[10px] font-bold"><i class="fa-solid ${bom ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'} mr-0.5"></i>${y.pct >= 0 ? '+' : ''}${y.pct.toFixed(1)}%</span>`;
  };
  el('ind-sm-banner-m').innerHTML = `
    <div class="border rounded-2xl p-3 flex items-center gap-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex-1"><p class="font-bold text-xs">Salário mínimo de referência — ${ind.sm_ano}</p>
      <p class="text-[10px] opacity-60 mt-0.5">R$ ${num(ind.sm_valor).toFixed(2)} federal · ano anterior (${ind.sm_ano_ant}): R$ ${num(ind.sm_valor_ant).toFixed(2)}</p></div>
    </div>`;
  el('ind-sm-legenda-m').textContent = `1 SM = R$ ${num(ind.sm_valor).toFixed(2)} (${ind.sm_ano})`;
  el('ind-yoy-legenda-m').textContent = `${ind.rotulo} contra ${ind.rotulo_ant} e acumulado jan–${mes} de ${ano} contra ${+ano - 1}`;
  const add = (rot, kR, kSM) => {
    const m = ind.mes, ac = ind.acumulado;
    return `<tr><td class="p-3 font-semibold">${rot}</td>
      <td class="p-3 text-right tabular-nums">${m ? moeda(m[kR]) : '—'}</td>
      <td class="p-3 text-right tabular-nums font-bold text-sky-400">${m ? fmtSM(m[kSM]) : '—'}</td>
      <td class="p-3 text-right tabular-nums">${ac ? moeda(ac[kR]) : '—'}</td>
      <td class="p-3 text-right tabular-nums font-bold text-sky-400">${ac ? fmtSM(ac[kSM]) : '—'}</td></tr>`;
  };
  el('ind-sm-tbody-m').innerHTML =
    add('Receita bruta', 'receita', 'receita_sm') +
    add('Deduções vinculadas', 'deducoes', 'deducoes_sm') +
    add('Despesas (op. + invest.)', 'despesas', 'despesas_sm') +
    add('Resultado do período', 'resultado', 'resultado_sm') +
    add('Caixa consolidado', 'caixa', 'caixa_sm');
  const linhaYoY = (rot, y, ysm) => `<tr><td class="p-3 font-semibold">${rot}</td>
    <td class="p-3 text-right tabular-nums">${y?.atual != null ? moeda(y.atual) : '—'}</td>
    <td class="p-3 text-right tabular-nums opacity-80">${y && !y.sem_base ? moeda(y.anterior) : '—'}</td>
    <td class="p-3 text-right">${seloVar(y)}</td>
    <td class="p-3 text-right tabular-nums">${ysm && !ysm.sem_base ? `${num(ysm.atual).toFixed(2)}→${num(ysm.anterior).toFixed(2)}` : '—'}</td>
    <td class="p-3 text-right">${seloVar(ysm)}</td></tr>`;
  el('ind-yoy-tbody-m').innerHTML =
    linhaYoY(`Mês (${ind.rotulo} × ${ind.rotulo_ant})`, ind.yoy_mes, ind.yoy_sm_mes) +
    linhaYoY(`Acumulado (jan–${mes})`, ind.yoy_acumulado, ind.yoy_sm_acumulado) +
    linhaYoY('Resultado do mês', ind.yoy_resultado, null) +
    (ind.sem_base ? '<tr><td colspan="6" class="p-3 text-center text-[10px] opacity-60">Sem fechamentos do exercício anterior — sem base comparável.</td></tr>' : '');
  const cardYoY = (rot, y) => {
    const base = !y || y.sem_base;
    return `<div class="border rounded-xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <p class="text-[10px] font-bold uppercase opacity-60">${rot}</p>
      <p class="mt-1 text-lg font-black tabular-nums" style="color:${base ? 'inherit' : (y.pct >= 0 ? '#10b981' : '#ef4444')};${base ? 'opacity:.4' : ''}">${base ? '—' : `${y.pct >= 0 ? '+' : ''}${y.pct.toFixed(1)}%`}</p>
      <p class="text-[10px] opacity-50 mt-0.5">${base ? 'sem base comparável' : `${moeda(y.atual)} vs ${moeda(y.anterior)}`}</p></div>`;
  };
  el('ind-yoy-cards-m').innerHTML =
    cardYoY(`Arrecadação do mês — ${ind.rotulo} × ${ind.rotulo_ant}`, ind.yoy_mes) +
    cardYoY(`Arrecadação acumulada (jan–${mes})`, ind.yoy_acumulado) +
    cardYoY('Resultado do mês', ind.yoy_resultado);

  // --- Índices sobre a receita bruta ---
  const fmtPct = v => (v === null || v === undefined) ? '—' : `${v.toFixed(1)}%`;
  const dpp = (a, b) => (a == null || b == null)
    ? '<span class="text-[10px] opacity-50">—</span>'
    : `<span class="${a - b >= 0 ? 'text-emerald-500' : 'text-red-500'} font-bold">${a - b >= 0 ? '+' : ''}${(a - b).toFixed(1)}</span>`;
  const linhaRazao = (rot, k) => `<tr><td class="p-3 font-semibold">${rot}</td>
    <td class="p-3 text-right tabular-nums font-bold text-sky-400">${fmtPct(ind.mes?.[k])}</td>
    <td class="p-3 text-right tabular-nums opacity-80">${fmtPct(ind.mes_anterior?.[k])}</td>
    <td class="p-3 text-right">${dpp(ind.mes?.[k], ind.mes_anterior?.[k])}</td>
    <td class="p-3 text-right tabular-nums font-bold text-sky-400">${fmtPct(ind.acumulado?.[k])}</td>
    <td class="p-3 text-right tabular-nums opacity-80">${fmtPct(ind.acumulado_anterior?.[k])}</td>
    <td class="p-3 text-right">${dpp(ind.acumulado?.[k], ind.acumulado_anterior?.[k])}</td></tr>`;
  const rz = el('ind-razoes-tbody-m');
  if (rz) rz.innerHTML =
    linhaRazao('Líquida ÷ bruta', 'liq_pct') +
    linhaRazao('Repasse missões ÷ bruta', 'rep_miss_pct') +
    linhaRazao('Investimento ÷ receita líquida (Capex)', 'capex_pct');

  // --- Gráficos de evolução percentual ---
  window._grafIndM = window._grafIndM || {};
  const serie = ind.serie_meses || [];
  const labels = serie.map(s => s.abrev);
  const pega = k => serie.map(s => s.a?.[k] ?? null);
  const pegaB = k => serie.map(s => s.b?.[k] ?? null);
  const corTxt = getComputedStyle(document.body).getPropertyValue('--text-main') || '#cbd5e1';
  const opcPct = {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { labels: { color: corTxt, boxWidth: 10, font: { size: 9 } } },
      tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${c.parsed.y == null ? '—' : c.parsed.y.toFixed(1) + '%'}` } } },
    scales: {
      x: { ticks: { color: corTxt, font: { size: 9 } }, grid: { display: false } },
      y: { ticks: { color: corTxt, font: { size: 9 }, callback: v => v + '%' },
           grid: { color: 'rgba(148,163,184,.12)' }, suggestedMin: 0 } } };
  const dsL = (rot, dados, cor, pont) => ({
    label: rot, data: dados, borderColor: cor, backgroundColor: cor,
    borderWidth: 2, pointRadius: 2.5, tension: .3, spanGaps: true,
    borderDash: pont ? [4, 3] : undefined });
  const desenhar = (id, datasets) => {
    const cv = el(id);
    if (!cv || typeof Chart === 'undefined') return;
    if (window._grafIndM[id]) window._grafIndM[id].destroy();
    window._grafIndM[id] = new Chart(cv, { type: 'line', data: { labels, datasets }, options: opcPct });
  };
  const anoAnt = `${+ano - 1}`;
  // --- seletor de anos (últimos 4 exercícios) ---
  const anos4 = (ind.anos_serie || []).map(Number).filter(Boolean);
  const anosLst = anos4.length ? anos4 : [+ano - 3, +ano - 2, +ano - 1, +ano];
  window._indAnosSelM = window._indAnosSelM instanceof Set ? window._indAnosSelM : new Set();
  const selA = window._indAnosSelM;
  if (![...selA].some(a => anosLst.includes(a))) { selA.clear(); selA.add(+ano - 1); selA.add(+ano); }
  const corA = ay => ['#94a3b8', '#a78bfa', '#f59e0b', '#38bdf8'][anosLst.indexOf(ay)] || '#38bdf8';
  const box = el('ind-anos-sel-m');
  if (box) box.innerHTML = anosLst.map(ay => `
    <label class="flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-extrabold cursor-pointer" style="border-color:${corA(ay)}66;background:${corA(ay)}14">
      <input type="checkbox" ${selA.has(ay) ? 'checked' : ''} onchange="indAlternarAnoM(${ay})" style="accent-color:${corA(ay)}">
      <span style="color:${corA(ay)}">${ay}</span>
    </label>`).join('');
  ['ind-graf-liq-leg-m', 'ind-graf-miss-leg-m', 'ind-graf-capex-leg-m'].forEach(id => {
    const e = el(id); if (e) e.textContent = `jan–${mes} · cada cor = um exercício`;
  });
  const pegaAno = (ay, k) => serie.map(s =>
    ((s.anos && s.anos[String(ay)]) ?? (ay === +ano ? s.a : ay === +ano - 1 ? s.b : null))?.[k] ?? null);
  window._indDesenharM = () => {
    const montar = k => anosLst.filter(ay => selA.has(ay)).map(ay => {
      const cor = corA(ay), atual = ay === +ano;
      return { label: `${ay}`, data: pegaAno(ay, k),
        borderColor: cor, backgroundColor: atual ? cor + '26' : cor,
        borderWidth: atual ? 2.5 : 1.5, pointRadius: atual ? 3 : 2,
        pointBackgroundColor: cor, tension: .32, spanGaps: true,
        fill: atual, borderDash: atual ? undefined : [5, 4] };
    });
    desenhar('ind-graf-liq-m', montar('liq_pct'));
    desenhar('ind-graf-miss-m', montar('rep_miss_pct'));
    desenhar('ind-graf-capex-m', montar('capex_pct'));
  };
  window._indDesenharM();
  const cvY = el('ind-graf-yoy-m');
  if (cvY && typeof Chart !== 'undefined'){
    if (window._grafIndM['ind-graf-yoy-m']) window._grafIndM['ind-graf-yoy-m'].destroy();
    window._grafIndM['ind-graf-yoy-m'] = new Chart(cvY, {
      type: 'bar',
      data: { labels, datasets: [{
        label: `YoY ${ano} × ${anoAnt}`, data: serie.map(s => s.yoy_rec),
        backgroundColor: serie.map(s => (s.yoy_rec ?? 0) >= 0 ? 'rgba(16,185,129,.75)' : 'rgba(239,68,68,.75)'),
        borderRadius: 4 }]},
      options: { ...opcPct, plugins: { ...opcPct.plugins,
        tooltip: { callbacks: { label: c => ` ${c.parsed.y == null ? '—' : c.parsed.y.toFixed(1) + '% vs ' + anoAnt}` } } } } });
  }
}

function _dreEstiloModo(){
  document.querySelectorAll('.dre-modo-m').forEach(b => {
    const ativo = b.dataset.modo === DR.modo;
    b.style.background = ativo ? 'rgba(99,102,241,.16)' : 'var(--bg-card)';
    b.style.borderColor = ativo ? '#818cf8' : 'var(--border-color)';
    b.style.color = ativo ? '#a5b4fc' : 'var(--text-muted)';
  });
  el('dre-faixa-m')?.classList.toggle('hidden', DR.modo !== 'acumanual');
}
window.indAlternarAnoM = ay => {
  const sel = window._indAnosSelM; if (!sel) return;
  sel.has(ay) ? sel.delete(ay) : sel.add(ay);
  if (window._indDesenharM) window._indDesenharM();
};

window.dreModoM = m => { DR.modo = m; _dreEstiloModo(); dreCarregar(); };

window.dreCarregar = async function(){
  DR.ano = el('dre-ano')?.value || DR.ano; DR.mes = el('dre-mes')?.value || DR.mes;
  DR.anoIni = el('dre-ano-de')?.value || DR.anoIni; DR.anoFim = el('dre-ano-ate')?.value || DR.anoFim;
  const host = el('dre-doc-m');
  host.innerHTML = '<div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Montando a demonstração…</div>';
  const dre = await dreMontarDados(DR.ano, DR.mes, DR.modo);
  if (dre.erro){ host.innerHTML = `<p class="text-xs text-center py-10" style="color:var(--text-muted)">${esc(dre.erro)}</p>`; return; }
  DR.doc = dre;
  const titulos = { balancete: 'Demonstração do resultado econômico-financeiro — balancete do período',
    anual: 'Demonstração do resultado econômico-financeiro do exercício',
    serie: 'Demonstração do resultado econômico-financeiro — série de exercícios',
    acumanual: 'Demonstração do resultado econômico-financeiro — acumulado de exercícios' };
  const notaAvisos = (dre.avisos || []).length
    ? `<p class="dd-nota">${dre.avisos.map(a => '• ' + esc(a)).join('<br>')}</p>` : '';

  const cols = dre.colunas || [];
  const blocos = dre.blocos || [{ titulo: '', cols: cols.map((_, i) => i) }];
  const linhas = dre.linhas_serie || dre.linhas || [];
  const larguraDoc = 110 + Math.max(...blocos.map(b => b.cols.length), 1) * 74;
  let html = `<div class="dre-doc" style="min-width:${larguraDoc}px;padding:8px 10px 14px">
    <div class="dd-cab"><img class="dd-timb" src="icons/cabecalho_ad_brasil.png" alt=""></div>
    <div class="dd-tit">${esc(titulos[dre.modo] || titulos.balancete)}<br>${esc(dre.subtitulo)}<br>(Em reais)</div>`;
  for (const bloco of blocos){
    const bc = bloco.cols;
    if (bloco.titulo) html += `<div class="dd-bloco-tit">${esc(bloco.titulo)}</div>`;
    html += `<table style="margin-top:8px"><thead><tr>
      <td style="border-top:1px solid #000;border-bottom:1px solid #000"></td>
      ${bc.map(c => `<td class="dd-v" style="font-weight:bold;border-top:1px solid #000;border-bottom:1px solid #000">${esc(cols[c].rotulo)}</td>`).join('')}</tr></thead><tbody>`;
    for (const ln of linhas){
      if (ln.tipo === 'gap'){ html += `<tr class="dd-gap"><td colspan="${bc.length + 1}"></td></tr>`; continue; }
      if (ln.tipo === 'sec'){ html += `<tr class="dd-sec"><td colspan="${bc.length + 1}">${esc(ln.rotulo)}</td></tr>`; continue; }
      const cls = ln.tipo === 'tot' ? 'dd-tot' : (ln.tipo === 'sub' ? 'dd-sub' : '');
      const pad = ln.tipo === 'it' ? ' style="padding-left:14px"' : '';
      html += `<tr class="${cls}"><td${pad}>${esc(ln.rotulo)}</td>${bc.map(c => `<td class="dd-v">${dreFmt((ln.valores || [])[c])}</td>`).join('')}</tr>`;
    }
    html += `</tbody></table>`;
  }
  html += notaAvisos;
  if (dre.assinado){
    html += `<div class="dd-sigs">${DRE_ASSINATURAS
        .map(s => `<div class="dd-sig"><div class="ln"><b>${s[0]}</b><br>${s[1]}<br>${s[2]}</div></div>`).join('')}</div>`;
  }
  html += '<div id="dre-qr-m" class="dd-qr"></div>';
  host.innerHTML = html + '</div>';
  _dreQrNo('dre-qr-m', dre);
};

window.drePdf = async function(){
  const dre = DR.doc;
  if (!dre){ toast('Carregue a DRE primeiro.'); return; }
  if (typeof jspdf === 'undefined' || !window.jspdf?.jsPDF){ toast('Biblioteca de PDF indisponível offline.'); return; }
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    const imgEl = document.querySelector('#dre-doc-m img');
    let qrData = null;
    try {
      const qrCv = document.querySelector('#dre-qr-m canvas');
      const qrImg = document.querySelector('#dre-qr-m img');
      qrData = qrCv ? qrCv.toDataURL('image/png') : (qrImg?.src || null);
    } catch(e){}
    if (imgEl?.src){
      try {
        const dataUrl = await fetch(imgEl.src).then(r => r.blob()).then(b => new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); }));
        doc.addImage(dataUrl, 'PNG', (W - 110) / 2, 8, 110, 110 * 191 / 1128);
      } catch(e){}
    }
    doc.setFontSize(9); doc.setTextColor(17,17,17);
    doc.text('Demonstração do resultado econômico-financeiro — ' + dre.modo, W / 2, 33, { align: 'center' });
    doc.text(dre.subtitulo || '', W / 2, 37, { align: 'center' }); doc.text('(Em reais)', W / 2, 41, { align: 'center' });
    const cols = dre.colunas || [];
    const blocos = dre.blocos || [{ titulo: '', cols: cols.map((_, i) => i) }];
    const linhas = dre.linhas_serie || dre.linhas || [];
    const rodape = () => {
      doc.setFontSize(6.5); doc.setTextColor(85, 85, 85);
      doc.text(String(doc.internal.getNumberOfPages()), 14, 291);
      doc.text('SGE • AD BRASIL — DEMONSTRAÇÃO DO RESULTADO GERADA ELETRONICAMENTE', W / 2, 291, { align: 'center' });
    };
    let startY = 45;
    for (let bi = 0; bi < blocos.length; bi++){
      const bloco = blocos[bi];
      const bc = bloco.cols;
      if (bi){ doc.addPage(); startY = 18; }
      if (bloco.titulo){
        doc.setFontSize(8.5); doc.setFont(undefined, 'bold'); doc.setTextColor(17, 17, 17);
        doc.text(bloco.titulo, W / 2, startY + 3, { align: 'center' });
        doc.setFont(undefined, 'normal');
        startY += 8;
      }
      const nCols = bc.length + 1;
      const headRow = [''].concat(bc.map(c => cols[c].rotulo));
      const corpo = linhas.map(ln => ln.tipo === 'gap' ? new Array(nCols).fill('')
        : ln.tipo === 'sec' ? [{ content: ln.rotulo, colSpan: nCols, styles: { fontStyle: 'bold', fillColor: [233, 237, 246], textColor: [17, 17, 17] } }]
        : [{ content: (ln.tipo === 'it' ? '   ' : '') + ln.rotulo, styles: { fontStyle: (ln.tipo === 'it' ? 'normal' : 'bold'), fillColor: ln.tipo === 'it' ? null : [244, 246, 250] } }]
          .concat(bc.map(c => ({ content: dreFmt((ln.valores || [])[c]), styles: { halign: 'right', fontStyle: (ln.tipo === 'it' ? 'normal' : 'bold'), fillColor: ln.tipo === 'it' ? null : [244, 246, 250] } }))));
      doc.autoTable({
        startY, head: [headRow],
        body: corpo, theme: 'plain', styles: { fontSize: nCols > 4 ? 6.6 : 7.2, cellPadding: 1.1, textColor: [17, 17, 17] },
        headStyles: { fontStyle: 'bold', halign: 'right', fontSize: nCols > 4 ? 6.4 : 7.2 },
        columnStyles: Object.assign({ 0: { cellWidth: nCols > 3 ? 62 : nCols === 2 ? 122 : 96 } },
          Object.fromEntries([...Array(nCols - 1).keys()].map(i => [i + 1, { halign: 'right' }]))),
        margin: { left: 14, right: 14, bottom: 14 },
        didDrawPage: rodape,
      });
      startY = doc.lastAutoTable.finalY + 8;
    }
    let y = startY - 2;
    if ((dre.avisos || []).length){
      doc.setFontSize(6.5); doc.setTextColor(85, 85, 85);
      doc.text(dre.avisos.map(a => '• ' + a).join('\n'), 14, y, { maxWidth: W - 28 });
      y += dre.avisos.length * 3.2 + 2;
    }
    if (dre.assinado){
      y += 16;
      const sigs = DRE_ASSINATURAS;
      doc.setTextColor(17, 17, 17); doc.setFontSize(6.6);
      const larg = (W - 28) / 3;
      sigs.forEach((s, i) => {
        const x = 14 + i * larg + 4;
        doc.line(x, y, x + larg - 12, y);
        doc.text(`${s[0]}\n${s[1]}\n${s[2]}`, x + (larg - 12) / 2, y + 3.5, { align: 'center' });
      });
      y += 12;
    }
    if (qrData){
      y += 10;
      if (y > 258) { doc.addPage(); y = 20; rodape(); }
      try {
        doc.addImage(qrData, 'PNG', (W - 18) / 2, y, 18, 18);
        doc.setFontSize(4.5); doc.setTextColor(85, 85, 85);
        doc.text(dre.verificacao?.codigo || '', W / 2, y + 21, { align: 'center' });
      } catch(e){}
    }
    doc.save(dre.modo === 'serie' ? 'DRE_Serie_de_Exercicios.pdf'
      : dre.modo === 'acumanual' ? `DRE_Acumulada_Anual_${dre.ano_ini}_${dre.ano_fim}.pdf`
      : `DRE_${dre.modo}_${dre.ano}_${String(DRE_IDX_MES[dre.mes] || 0).padStart(2, '0')}.pdf`);
    toast('PDF da DRE gerado.');
  } catch(e){ toast(e.message || 'Falha ao gerar o PDF.'); }
};

/* ============================================================================
   MOVIMENTO DO CAMPO (mobile) — grade semanal por congregação.
   Mesma lógica do protótipo desktop: edição por semana (1ª–5ª), repasses
   automáticos, PIX/Espécie → Origem de Valores; gravação parcial via
   api('salvar_grade_movimento') — não apaga o que veio da planilha.
   ============================================================================ */
const MVF_COLS_ENT = [
  'Dízimos', 'Oferta Extra Ordinária',
  'Oferta Ordinária do Culto de Assembleia Geral - 2º. Feira',
  'Oferta Ordinária - 3ª. Feira',
  'Oferta Ordinária - Assembleia Geral - Culto de Milagres - 4º. Feira',
  'Oferta Ordinária - 5º Feira', 'Oferta Ordinária - 6º Feira',
  'Oferta Ordinária - Sabado', 'Oferta da EBD', 'Oferta da EBD Missionária',
  'Oferta do Culto de Missões', 'Oferta Missionária',
  'Oferta Missionária do Circulo de Oração',
  'Oferta do Circulo de Oração - 6ª Feira', 'Oferta do Circulo de Oração - Sábado',
  'Oferta do Culto do Circulo de Oração', 'Oferta do Culto da UMAD',
  'Oferta Ordinária do Culto de Domingo Noite - Outros Departamentos',
];
const MVF_COLS_MISSOES = ['Oferta da EBD Missionária', 'Oferta do Culto de Missões',
  'Oferta Missionária', 'Oferta Missionária do Circulo de Oração'];
const MVF_COLS_CIRCULO = ['Oferta do Circulo de Oração - 6ª Feira',
  'Oferta do Circulo de Oração - Sábado', 'Oferta do Culto do Circulo de Oração'];
const MVF_COLS_DESP = [
  'Materiais de Bens Duráveis ou Utensílios', 'Energia', 'Telefone e Internet',
  'Alimentação para Eventos', 'Água e Esgoto', 'INSS, Taxas e Impostos Diversos',
  'Divulgação de Eventos, Propaganda e Rádio', 'Locação de Imóveis',
  'Manutenção de Veículo', 'Frete ou Aluguel de Veiculo', 'Combustivel e Lubrificantes',
  'Passagens', 'Presentes', 'Medicação', 'Construção, Reforma ou Ampliação',
  'Material de Som', 'Material de Expediente', 'Material de Limpeza',
  'Atendimento Social', 'Aquisição de Imoveis', 'Hospedagem',
  'Vestuário ou Ornamentação', 'Lanche EBD ou Santa Ceia',
];
/* Repasses automáticos — mesmas regras do desktop (MV_REPASSES_AUTO). */
function mvfRepasse(col, ent, totEnt){
  switch (col){
    case 'Fundo Convencional': return totEnt * 0.10;
    case 'Repasse da Oferta de Missões': return MVF_COLS_MISSOES.reduce((a, c) => a + num(ent[c]), 0);
    case 'S.O.S Baixo Rio Branco 1%': return totEnt * 0.01;
    case 'Auxílio Presidencial 5%': return totEnt * 0.05;
    case 'Prebenda': return totEnt * 0.15;
    case 'Prebenda pastores auxiliares': return totEnt * 0.15;
    case 'Caixa da Oferta do Circulo de Oração': return MVF_COLS_CIRCULO.reduce((a, c) => a + num(ent[c]), 0);
    case 'Auxílio lideres de Congregação': return totEnt * 0.05;
  }
  return 0;
}
const MVF_REPASSES = ['Fundo Convencional', 'Repasse da Oferta de Missões',
  'S.O.S Baixo Rio Branco 1%', 'Auxílio Presidencial 5%', 'Prebenda',
  'Prebenda pastores auxiliares', 'Caixa da Oferta do Circulo de Oração',
  'Auxílio lideres de Congregação'];
const MVF_SEM_LBL = w => `${w}º. SEMANA`;   // aba do movimento
const MVF_SEM_ORG = w => `${w}ª SEMANA`;    // semana na origem de valores

const MVF = { ano: String(new Date().getFullYear()), mes: MESES_ORD[new Date().getMonth()],
  sem: 1, congs: [], aberto: null, edits: {}, mov: null, origem: {}, carregando: false };

function mvfParseMoeda(s){ const n = Number(String(s ?? '').replace(/\./g, '').replace(',', '.').replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : 0; }
function mvfEdit(cong){
  return MVF.edits[cong] || (MVF.edits[cong] = { ent: {}, desp: {}, pix: 0, esp: 0 });
}
/* Pré-carrega o editor da congregação com o que já está no movimento/origem. */
function mvfPrefill(cong){
  const e = mvfEdit(cong);
  if (e._ok) return;
  const reg = (MVF.mov?.abas?.[MVF_SEM_LBL(MVF.sem)]?.registros || [])
    .find(r => cf(r.congregacao) === cf(cong));
  if (reg){
    e.ent = { ...(reg.detalhes_entradas || {}) };
    e.desp = { ...(reg.detalhes_despesas_operacionais || {}) };
  }
  const o = (MVF.origem[MVF_SEM_ORG(MVF.sem)] || {})[cf(cong)];
  if (o){ e.pix = num(o.tb); e.esp = num(o.esp); }
  e._ok = true;
}
function mvfTotEnt(e){ return Object.values(e.ent || {}).reduce((a, v) => a + num(v), 0); }
function mvfTotSai(e){
  const rep = MVF_REPASSES.reduce((a, c) => a + mvfRepasse(c, e.ent, mvfTotEnt(e)), 0);
  return rep + Object.values(e.desp || {}).reduce((a, v) => a + num(v), 0);
}

window.mvfRenderTela = function(){
  el('fin-sub').innerHTML = `
    <div class="space-y-3">
      <div class="border rounded-2xl p-3 space-y-2" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano</span>
            <select id="mvf-ano" onchange="mvfMudouFiltro()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
              ${[2024, 2025, 2026, 2027].map(a => `<option ${String(a) === MVF.ano ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Mês</span>
            <select id="mvf-mes" onchange="mvfMudouFiltro()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
              ${MESES_ORD.map(m => `<option ${m === MVF.mes ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
        </div>
        <div class="flex gap-1.5">${[1, 2, 3, 4, 5].map(w => `<button onclick="mvfSelSemana(${w})" class="flex-1 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer" style="border-color:var(--border-color);${w === MVF.sem ? 'background:var(--color-primary);color:#fff' : 'background:var(--bg-input)'}">${w}ª</button>`).join('')}</div>
        <p id="mvf-status" class="text-[9px] opacity-55"></p>
      </div>
      <div id="mvf-lista" class="space-y-2"></div>
    </div>`;
  mvfCarregar();
};
window.mvfMudouFiltro = function(){
  MVF.ano = el('mvf-ano').value; MVF.mes = el('mvf-mes').value;
  MVF.edits = {}; MVF.aberto = null; mvfCarregar();
};
window.mvfSelSemana = function(w){ MVF.sem = w; MVF.edits = {}; MVF.aberto = null; mvfRenderTela(); };

async function mvfCarregar(){
  const lista = el('mvf-lista'), st = el('mvf-status');
  if (lista) lista.innerHTML = '<p class="text-center text-xs py-8 opacity-60"><span class="spin inline-block mr-2"></span>Carregando movimento…</p>';
  try {
    const [mov, org, mapa] = await Promise.all([
      SGEG.carregarMovimento(MVF.ano, MVF.mes),
      api('carregar_origem_valores', { ano: MVF.ano, mes: MVF.mes }, sessao()?.token).catch(() => ({})),
      SGEG.mapaConselhos(),
    ]);
    MVF.mov = mov;
    MVF.origem = {};
    for (const l of (org.lancamentos || []))
      ((MVF.origem[l.semana] ||= {})[cf(l.congregacao)] = { tb: num(l.valor_tb), esp: num(l.valor_especie) });
    MVF.congs = [];
    for (const cons of SGEG.ordenarConselhosG(Object.keys(mapa.porConselho || {})))
      for (const nome of (mapa.porConselho[cons] || [])) MVF.congs.push({ nome, conselho: cons });
    mvfRenderLista();
    if (st) st.textContent = MVF.mov ? `Base: ${MVF.mov.arquivo_origem || 'nuvem'} · salvamento direto no movimento semanal + origem` : 'Competência sem movimento importado — a grade cria os registros.';
  } catch(e){
    if (lista) lista.innerHTML = `<p class="text-center text-xs py-8 text-red-400">Falha ao carregar: ${esc(e.message || e)}</p>`;
  }
}

function mvfRenderLista(){
  const lista = el('mvf-lista'); if (!lista) return;
  const regs = MVF.mov?.abas?.[MVF_SEM_LBL(MVF.sem)]?.registros || [];
  lista.innerHTML = MVF.congs.map(c => {
    const reg = regs.find(r => cf(r.congregacao) === cf(c.nome));
    const ab = MVF.aberto === c.nome;
    const tot = reg ? num(reg.total_entradas) : 0;
    let corpo = '';
    if (ab){
      mvfPrefill(c.nome);
      const e = mvfEdit(c.nome);
      const totEnt = mvfTotEnt(e);
      corpo = `
        <div class="px-3 pb-3 space-y-2 border-t" style="border-color:var(--border-color)">
          <p class="text-[9px] font-extrabold uppercase tracking-widest pt-2.5 text-emerald-400">Entradas</p>
          ${MVF_COLS_ENT.map(col => `
            <div class="flex items-center gap-2">
              <span class="flex-1 min-w-0 text-[10px] leading-tight">${esc(col)}</span>
              <input type="text" inputmode="decimal" value="${e.ent[col] ? String(e.ent[col]).replace('.', ',') : ''}" placeholder="0,00"
                onchange="mvfSet('${esc(c.nome)}','ent','${esc(col)}',this.value)"
                class="w-24 px-2 py-1.5 rounded-lg border text-xs text-right" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            </div>`).join('')}
          <p class="text-[9px] font-extrabold uppercase tracking-widest pt-1" style="color:#a78bfa">Divisão do recebimento</p>
          <div class="grid grid-cols-2 gap-2">
            <div class="flex items-center gap-2"><span class="text-[10px] w-10">PIX</span>
              <input type="text" inputmode="decimal" value="${e.pix ? String(e.pix).replace('.', ',') : ''}" placeholder="0,00"
                onchange="mvfSet('${esc(c.nome)}','pix','',this.value)"
                class="flex-1 px-2 py-1.5 rounded-lg border text-xs text-right" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
            <div class="flex items-center gap-2"><span class="text-[10px] w-10">Espécie</span>
              <input type="text" inputmode="decimal" value="${e.esp ? String(e.esp).replace('.', ',') : ''}" placeholder="0,00"
                onchange="mvfSet('${esc(c.nome)}','esp','',this.value)"
                class="flex-1 px-2 py-1.5 rounded-lg border text-xs text-right" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
          </div>
          ${Math.abs((e.pix + e.esp) - totEnt) > 0.009 && totEnt > 0 ? `<p class="text-[9px] font-bold" style="color:#f59e0b"><i class="fa-solid fa-triangle-exclamation mr-1"></i>PIX + Espécie (${moeda(e.pix + e.esp)}) difere do total de entradas (${moeda(totEnt)}).</p>` : ''}
          <p class="text-[9px] font-extrabold uppercase tracking-widest pt-1 text-red-400">Despesas operacionais</p>
          ${MVF_COLS_DESP.map(col => `
            <div class="flex items-center gap-2">
              <span class="flex-1 min-w-0 text-[10px] leading-tight">${esc(col)}</span>
              <input type="text" inputmode="decimal" value="${e.desp[col] ? String(e.desp[col]).replace('.', ',') : ''}" placeholder="0,00"
                onchange="mvfSet('${esc(c.nome)}','desp','${esc(col)}',this.value)"
                class="w-24 px-2 py-1.5 rounded-lg border text-xs text-right" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            </div>`).join('')}
          <p class="text-[9px] font-extrabold uppercase tracking-widest pt-1 opacity-60">Repasses automáticos</p>
          ${MVF_REPASSES.map(col => { const v = mvfRepasse(col, e.ent, totEnt); return v > 0.004 ? `
            <div class="flex items-center gap-2 opacity-80"><span class="flex-1 min-w-0 text-[10px] leading-tight">${esc(col)}</span>
              <span class="text-[10px] font-bold tabular-nums">${moeda(v)}</span></div>` : ''; }).join('')}
          <div class="flex items-center justify-between pt-2 border-t" style="border-color:var(--border-color)">
            <span class="text-[10px] font-bold">Entradas ${moeda(totEnt)} · Saídas ${moeda(mvfTotSai(e))}</span>
            <button onclick="mvfSalvarCong('${esc(c.nome)}')" class="px-3.5 py-2 rounded-lg text-white text-[11px] font-bold cursor-pointer" style="background:#f43f5e"><i class="fa-solid fa-cloud-arrow-up mr-1"></i>Salvar</button>
          </div>
        </div>`;
    }
    return `
      <div class="border rounded-2xl overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
        <button onclick="mvfToggleCong('${esc(c.nome)}')" class="w-full flex items-center gap-2.5 px-3 py-2.5 text-left cursor-pointer" style="color:var(--text-main)">
          <span class="flex-1 min-w-0"><b class="text-xs block truncate">${esc(c.nome)}</b><span class="text-[9px] opacity-55">${esc(c.conselho)}</span></span>
          ${tot > 0 ? `<span class="text-[10px] font-bold text-emerald-500 tabular-nums">${moeda(tot)}</span>` : '<span class="text-[10px] opacity-40">—</span>'}
          <i class="fa-solid ${ab ? 'fa-chevron-up' : 'fa-pen'} text-[10px] opacity-40"></i>
        </button>
        ${corpo}
      </div>`;
  }).join('');
}

window.mvfToggleCong = function(nome){ MVF.aberto = MVF.aberto === nome ? null : nome; mvfRenderLista(); };
window.mvfSet = function(cong, campo, col, valor){
  const e = mvfEdit(cong), v = mvfParseMoeda(valor);
  if (campo === 'ent'){ if (v > 0) e.ent[col] = v; else delete e.ent[col]; }
  else if (campo === 'desp'){ if (v > 0) e.desp[col] = v; else delete e.desp[col]; }
  else e[campo] = v;
};

window.mvfSalvarCong = async function(cong){
  const e = mvfEdit(cong);
  const info = MVF.congs.find(c => c.nome === cong) || {};
  const totEnt = mvfTotEnt(e);
  const rep = {};
  MVF_REPASSES.forEach(col => { const v = mvfRepasse(col, e.ent, totEnt); if (v > 0.004) rep[col] = +v.toFixed(2); });
  const ent = {}, desp = {};
  Object.entries(e.ent).forEach(([k, v]) => { if (num(v) > 0) ent[k] = +num(v).toFixed(2); });
  Object.entries(e.desp).forEach(([k, v]) => { if (num(v) > 0) desp[k] = +num(v).toFixed(2); });
  const linha = {
    congregacao: cong, conselho: info.conselho || '',
    dizimos: +(ent['Dízimos'] || 0).toFixed(2),
    ofertas: +(totEnt - (ent['Dízimos'] || 0)).toFixed(2),
    total_entradas: +totEnt.toFixed(2),
    total_despesas: +(mvfTotSai(e)).toFixed(2),
    detalhes_entradas: ent, detalhes_saidas_repasses: rep, detalhes_despesas_operacionais: desp,
    pix: +num(e.pix).toFixed(2), especie: +num(e.esp).toFixed(2),
  };
  try {
    const r = await api('salvar_grade_movimento', {
      ano: MVF.ano, mes: MVF.mes, aba: MVF_SEM_LBL(MVF.sem), linhas: [linha],
    }, sessao()?.token);
    if (r?.ok){
      toast(`${cong}: ${MVF.sem}ª semana gravada no movimento + origem.`);
      /* reflete a linha salva no cache em memória (carregarMovimento é cacheado) */
      MVF.mov = MVF.mov || { abas: {} };
      const aba = (MVF.mov.abas ||= {})[MVF_SEM_LBL(MVF.sem)] ||= { registros: [], totais: {} };
      const reg = { numero: '', conselho: info.conselho || '', congregacao: cong,
        dizimos: linha.dizimos, ofertas: linha.ofertas, total_entradas: linha.total_entradas,
        total_despesas: linha.total_despesas, detalhes_entradas: linha.detalhes_entradas,
        detalhes_saidas_repasses: linha.detalhes_saidas_repasses,
        detalhes_despesas_operacionais: linha.detalhes_despesas_operacionais };
      const i = aba.registros.findIndex(rg => cf(rg.congregacao) === cf(cong));
      if (i >= 0) aba.registros[i] = { ...aba.registros[i], ...reg }; else aba.registros.push(reg);
      /* recompute local dos totais da aba (mesma soma da edge) — Prebenda lê daqui */
      const tot = aba.registros.reduce((t, r) => ({
        dizimos: t.dizimos + num(r.dizimos), ofertas: t.ofertas + num(r.ofertas),
        total_entradas: t.total_entradas + num(r.total_entradas),
        total_despesas: t.total_despesas + num(r.total_despesas),
      }), { dizimos: 0, ofertas: 0, total_entradas: 0, total_despesas: 0 });
      aba.totais = { ...aba.totais, ...tot };
      ((MVF.origem[MVF_SEM_ORG(MVF.sem)] ||= {})[cf(cong)] = { tb: linha.pix, esp: linha.especie });
      MVF.edits = {}; MVF.aberto = null; mvfRenderLista();
    } else toast(r?.erro || 'Falha ao gravar a grade.');
  } catch(e2){ toast('Sem conexão — nada foi gravado.'); }
};

/* ============================================================================
   PREBENDA PASTORAL (mobile) — paridade com a aba desktop. Dados na nuvem
   (app_config.sge_prebenda_v1): mesmos lançamentos vistos no desktop.
   ============================================================================ */
const PB = { pastores: null, lanc: null, ano: String(new Date().getFullYear()), mes: MESES_ORD[new Date().getMonth()], contra: null, pastorSel: null };
const PB_CHAVE = 'sge_prebenda_v1';
const pbId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pbRd = v => Math.round(num(v) * 100) / 100;
function pbMesProximo(ano, mes){
  let a = +ano, i = MESES_ORD.indexOf(mes);
  if (i < 0 || i >= 11){ i = 0; a += 1; } else i += 1;
  return { ano: String(a), mes: MESES_ORD[i] };
}
function pbMesAnterior(ano, mes){
  let a = +ano, i = MESES_ORD.indexOf(mes);
  if (i <= 0){ i = 11; a -= 1; } else i -= 1;
  return { ano: String(a), mes: MESES_ORD[i] };
}
async function pbCarregarNuvem(force){
  if (PB.lanc && !force) return;
  try {
    const r = await api('obter_config_sge', { chave: PB_CHAVE }, sessao()?.token);
    const dados = r?.valor ? JSON.parse(r.valor) : {};
    PB.lanc = Array.isArray(dados.lanc) ? dados.lanc : [];
  } catch(e){ if (!PB.lanc) PB.lanc = []; }
}
async function pbGravarNuvem(){
  try {
    await api('salvar_config_sge', { chave: PB_CHAVE, valor: JSON.stringify({ lanc: PB.lanc }) }, sessao()?.token);
  } catch(e){ toast('Sem conexão — lançamento só ficou na sessão.'); }
}
async function pbCarregarPastores(){
  if (PB.pastores) return PB.pastores;
  const lista = [];
  try {
    const r = await api('listar_pastores_campo', {}, sessao()?.token);
    const cons = r?.conselhos || [];
    const campo = cons.find(c => cf(c.conselho) === 'assembleia geral');
    lista.push({ id: 'campo', nome: campo?.pastor || 'Pastor do Campo (a definir)', papel: 'Pastor do Campo', conselho: campo?.conselho || 'Assembleia Geral', pct: 15, cor: '#f59e0b', dizimoSemanal: true });
    cons.filter(c => cf(c.conselho) !== 'assembleia geral').forEach(c => lista.push({
      id: c.conselho, nome: c.pastor || 'Pastor auxiliar (a definir)', papel: 'Pastor Auxiliar',
      conselho: c.conselho, pct: 3, cor: '#38bdf8', dizimoSemanal: false }));
  } catch(e){}
  if (lista.length === 1)
    ['Conselho 1','Conselho 2','Conselho 3','Conselho 4','Conselho 5'].forEach(c =>
      lista.push({ id: c, nome: 'Pastor auxiliar (a definir)', papel: 'Pastor Auxiliar', conselho: c, pct: 3, cor: '#38bdf8', dizimoSemanal: false }));
  PB.pastores = lista;
  return lista;
}
const pbLancs = (ano, mes, pid) => (PB.lanc || []).filter(l => l.ano === String(ano) && l.mes === mes && (!pid || l.pastorId === pid));

/* Corte: prebenda conta só a partir de Julho/2026 — meses anteriores ficam
   visíveis no grid, mas a sincronização não gera nada neles. */
const PB_CORTE = { ano: 2026, mes: 6 };
function pbAntesDeCorte(ano, mes){
  const a = Number(ano) || 0, m = MESES_ORD.indexOf(mes);
  return a < PB_CORTE.ano || (a === PB_CORTE.ano && m >= 0 && m < PB_CORTE.mes);
}

/* Blocos de organização — mesma regra do desktop (dízimo → parcelada N/N → à vista). */
const PB_GRUPOS = [
  { id: 'entradas',   tit: 'Entradas — Prebendas', icone: 'fa-arrow-trend-up', cor: '#10b981' },
  { id: 'parceladas', tit: 'Compras Parceladas',   icone: 'fa-credit-card',    cor: '#a78bfa' },
  { id: 'avista',     tit: 'Pagamentos à Vista',   icone: 'fa-bolt',           cor: '#38bdf8' },
  { id: 'dizimos',    tit: 'Dízimos',              icone: 'fa-hands-praying',  cor: '#f59e0b' },
  { id: 'saldo_ant',  tit: 'Saldo do Mês Anterior', icone: 'fa-clock-rotate-left', cor: '#f97316' },
  { id: 'outros',     tit: 'Outros Lançamentos',   icone: 'fa-box-archive',    cor: '#94a3b8' },
];
function pbGrupoDe(l){
  if (l.tipo === 'E') return 'entradas';
  if (l.grupo === 'migracao') return 'saldo_ant';
  if (['saldo_ant','parceladas','avista','dizimos','outros'].includes(l.grupo)) return l.grupo;
  const d = l.descricao || '';
  if (l.grupo === 'dizimo' || l.grupo === 'dizimo_mes' || /d[íi]zimo/i.test(d)) return 'dizimos';
  if (l.grupo === 'compra_parcelada' || /\d{1,2}\s*\/\s*\d{1,2}/.test(d) || /parcela/i.test(d)) return 'parceladas';
  return 'avista';
}
const pbSaldo = (ano, mes, pid) => pbLancs(ano, mes, pid).reduce((s, l) => s + (l.tipo === 'E' ? l.valor : -l.valor), 0);
/* Reconcilia as migrações de saldo em cadeia: o lançamento "migracao" de cada
   mês deve sempre refletir o saldo atual do mês anterior — exclusões/edições
   recalculam os valores migrados (ou os removem se o saldo não for mais devedor). */
function pbReconciliarMigracoes(){
  let mudou = false;
  const anos = new Set((PB.lanc || []).map(l => String(l.ano)));
  anos.add(String(PB.ano));
  const pastorIds = new Set((PB.pastores || []).map(pt => pt.id));
  (PB.lanc || []).filter(l => l.grupo === 'migracao').forEach(l => pastorIds.add(l.pastorId));
  for (const ptId of pastorIds){
    const alvo = new Map();
    (PB.lanc || []).filter(l => l.pastorId === ptId).forEach(l => {
      const i = MESES_ORD.indexOf(l.mes);
      if (i >= 0) alvo.set(`${l.ano}|${l.mes}`, { ano: String(l.ano), mes: l.mes, i });
    });
    alvo.set(`${PB.ano}|${PB.mes}`, { ano: String(PB.ano), mes: PB.mes, i: MESES_ORD.indexOf(PB.mes) });
    for (const { ano, mes } of [...alvo.values()]){
      const nx = pbMesProximo(ano, mes);
      alvo.set(`${nx.ano}|${nx.mes}`, { ano: String(nx.ano), mes: nx.mes, i: MESES_ORD.indexOf(nx.mes) });
    }
    const ord = [...alvo.values()].sort((a, b) => (+a.ano - +b.ano) || (a.i - b.i));
    for (const { ano, mes } of ord){
      const migs = (PB.lanc || []).filter(l => l.ano === String(ano) && l.mes === mes && l.pastorId === ptId && l.grupo === 'migracao');
      if (migs.length > 1){
        const resto = new Set(migs.slice(1).map(l => l.id));
        PB.lanc = PB.lanc.filter(l => !resto.has(l.id));
        mudou = true;
      }
      const mig = migs[0];
      const ant = pbMesAnterior(ano, mes);
      const saldoAnt = pbAntesDeCorte(ant.ano, ant.mes) ? 0 : pbSaldo(ant.ano, ant.mes, ptId);
      if (saldoAnt >= -0.004){
        if (mig){ PB.lanc = PB.lanc.filter(l => l.id !== mig.id); mudou = true; }
      } else {
        const v = pbRd(Math.abs(saldoAnt));
        const desc = `Saldo devedor migrado de ${ant.mes}/${ant.ano}`;
        if (!mig){
          PB.lanc.push({ id: pbId(), ano: String(ano), mes, pastorId: ptId, tipo: 'S', semana: '',
            descricao: desc, valor: v, auto: true, grupo: 'migracao',
            data: new Date().toLocaleDateString('pt-BR') });
          mudou = true;
        } else if (Math.abs(num(mig.valor) - v) > 0.004 || mig.descricao !== desc){
          mig.valor = v; mig.descricao = desc; mudou = true;
        }
      }
    }
  }
  return mudou;
}

window.pbRenderTela = async function(){
  if (!pbPodeVerM()){ el('fin-sub').innerHTML = '<p class="text-center text-xs py-8 text-red-400">Acesso restrito à Prebenda Pastoral.</p>'; return; }
  el('fin-sub').innerHTML = '<p class="text-center text-xs py-8 opacity-60"><span class="spin inline-block mr-2"></span>Carregando prebendas…</p>';
  await Promise.all([pbCarregarNuvem(true), pbCarregarPastores()]);
  await pbSincronizarMes();
  if (pbReconciliarMigracoes()) await pbGravarNuvem();
  pbRender();
};

/* Sincronização automática: relê o Total Geral de cada semana do mês no
   Movimento e refaz prebendas (15%/3%) e dízimos (10%) — idempotente,
   só grava na nuvem quando algo realmente muda. */
async function pbSincronizarMes(){
  if (pbAntesDeCorte(PB.ano, PB.mes)) return false;
  const mov = await SGEG.carregarMovimento(PB.ano, PB.mes);
  const hoje = new Date().toLocaleDateString('pt-BR');
  const novos = [];
  for (let sem = 1; sem <= 5; sem++){
    const tg = num(mov?.abas?.[MVF_SEM_LBL(sem)]?.totais?.total_entradas);
    if (tg <= 0.004) continue;
    const semLbl = `${sem}ª SEMANA`;
    (PB.pastores || []).forEach(pt => {
      const ent = pbRd(tg * pt.pct / 100);
      novos.push({ id: pbId(), ano: PB.ano, mes: PB.mes, pastorId: pt.id, tipo: 'E', semana: semLbl,
        descricao: `Prebenda ${sem}ª Sem. — ${pt.pct}% do Total Geral (${moeda(tg)})`, valor: ent, auto: true, grupo: 'prebenda', data: '' });
      if (pt.dizimoSemanal)
        novos.push({ id: pbId(), ano: PB.ano, mes: PB.mes, pastorId: pt.id, tipo: 'S', semana: semLbl,
          descricao: `Dízimo — ${sem}ª Sem. (10% da prebenda)`, valor: pbRd(ent * 0.10), auto: true, grupo: 'prebenda', data: '' });
    });
  }
  (PB.pastores || []).filter(pt => !pt.dizimoSemanal).forEach(pt => {
    const base = novos.filter(l => l.pastorId === pt.id && l.tipo === 'E').reduce((a, l) => a + l.valor, 0);
    if (base > 0.004)
      novos.push({ id: pbId(), ano: PB.ano, mes: PB.mes, pastorId: pt.id, tipo: 'S', semana: '',
        descricao: `Dízimo do mês — 10% sobre ${moeda(base)} de prebendas`, valor: pbRd(base * 0.10), auto: true, grupo: 'dizimo_mes', data: '' });
  });
  const ehAutoMes = l => l.auto && l.ano === PB.ano && l.mes === PB.mes && (l.grupo === 'prebenda' || l.grupo === 'dizimo_mes');
  const chave = l => [l.pastorId, l.tipo, l.semana, l.grupo, l.valor, l.descricao].join('|');
  const antes = (PB.lanc || []).filter(ehAutoMes).map(chave).sort();
  const depois = novos.map(chave).sort();
  if (JSON.stringify(antes) === JSON.stringify(depois)) return false;
  PB.lanc = (PB.lanc || []).filter(l => !ehAutoMes(l)).concat(novos);
  await pbGravarNuvem();
  return true;
}
window.pbAtualizarPrebenda = async function(){
  const mudou = await pbSincronizarMes();
  const rec = pbReconciliarMigracoes();
  if (rec) await pbGravarNuvem();
  pbRender();
  toast((mudou || rec) ? 'Prebendas, dízimos e saldos migrados atualizados.' : 'Tudo já estava sincronizado.');
};

function pbRender(){
  const ant = pbMesAnterior(PB.ano, PB.mes);
  const pastores = PB.pastores || [];
  if (!pastores.some(pt => pt.id === PB.pastorSel)) PB.pastorSel = pastores[0]?.id || null;
  let pendMigracao = 0;
  for (const pt of pastores){
    const antS = pbSaldo(ant.ano, ant.mes, pt.id);
    const lancs = pbLancs(PB.ano, PB.mes, pt.id);
    if (antS < -0.004 && !lancs.some(l => l.grupo === 'migracao')) pendMigracao++;
  }

  /* Seletor de pastor — chips horizontais com mini-saldo do mês. */
  const chips = pastores.map(pt => {
    const saldo = pbSaldo(PB.ano, PB.mes, pt.id);
    const ativo = pt.id === PB.pastorSel;
    const primeiro = (pt.nome || '').split(' ')[0] || pt.id;
    return `<button onclick="pbSelPastor('${esc(pt.id)}')" class="flex flex-col items-start px-3 py-2 rounded-xl border shrink-0 cursor-pointer transition"
        style="border-color:${ativo ? pt.cor : 'var(--border-color)'};background:${ativo ? pt.cor + '22' : 'var(--bg-card)'};${ativo ? 'box-shadow:inset 0 -2px 0 ' + pt.cor : ''}">
        <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full shrink-0" style="background:${pt.cor}"></span>
        <span class="text-[10px] font-extrabold">${esc(primeiro)}</span></span>
        <span class="text-[9px] font-bold ${saldo >= 0 ? 'text-emerald-500' : 'text-red-500'}">${moeda(saldo)}</span>
      </button>`;
  }).join('');

  /* Card exclusivo do pastor selecionado — a tela inteira é dele. */
  const pt = pastores.find(x => x.id === PB.pastorSel);
  let card = '';
  if (pt){
    const lancs = pbLancs(PB.ano, PB.mes, pt.id);
    const ent = lancs.filter(l => l.tipo === 'E').reduce((acc, l) => acc + num(l.valor), 0);
    const sai = lancs.filter(l => l.tipo === 'S' && l.grupo !== 'migracao').reduce((acc, l) => acc + num(l.valor), 0);
    const saldoAnt = pbSaldo(ant.ano, ant.mes, pt.id);
    const saldo = Math.min(saldoAnt, 0) + ent - sai;
    const migrado = lancs.some(l => l.grupo === 'migracao');
    const podeMigrar = saldoAnt < -0.004 && !migrado;
    const linhas = PB_GRUPOS.map(g => {
      const itens = lancs.filter(l => pbGrupoDe(l) === g.id && l.grupo !== 'migracao');
      if (!itens.length) return '';
      const sub = itens.reduce((acc, l) => acc + l.valor, 0);
      return `<div class="flex items-center gap-1.5 pt-2 pb-0.5">
          <i class="fa-solid ${g.icone} text-[8px]" style="color:${g.cor}"></i>
          <span class="text-[8px] font-extrabold uppercase tracking-wider" style="color:${g.cor}">${g.tit}</span>
          <span class="flex-1 border-t border-dotted opacity-40" style="border-color:${g.cor}"></span>
          <span class="text-[9px] font-extrabold" style="color:${g.cor}">${moeda(sub)}</span>
        </div>` + itens.map(l => `
      <div class="flex items-center gap-2 py-1.5 border-t text-[11px]" style="border-color:var(--border-color)">
        <span class="opacity-60 w-16 shrink-0 text-[9px]">${esc(l.auto ? (l.semana || 'Mês') : (l.data || '—'))}</span>
        <span class="flex-1 min-w-0 truncate">${esc(l.descricao)}${l.auto ? ' <b class="text-[8px] opacity-50">auto</b>' : ''}</span>
        <span class="font-bold tabular-nums ${l.tipo === 'E' ? 'text-emerald-500' : 'text-red-400'}">${l.tipo === 'E' ? '+' : '−'}${moeda(l.valor)}</span>
        <button onclick="pbExcluir('${l.id}')" class="opacity-50 cursor-pointer shrink-0"><i class="fa-solid fa-trash-can text-[10px] text-red-400"></i></button>
      </div>`).join('');
    }).join('') || '<p class="text-[10px] opacity-50 py-3 text-center">Sem lançamentos neste mês.</p>';
    card = `
      <div class="border rounded-2xl overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="px-3 py-2.5" style="background:${pt.cor}14;border-bottom:1px solid var(--border-color)">
          <p class="font-bold text-xs truncate">${esc(pt.nome)}</p>
          <p class="text-[9px] opacity-60">${esc(pt.papel)} · ${esc(pt.conselho)} · ${pt.pct}% do Total Geral</p>
        </div>
        <div class="px-3 py-2 flex items-center gap-3 text-[10px]">
          ${saldoAnt < -0.004 ? `<span class="font-bold text-amber-400" title="Ajuste de caixa — dívida de ${ant.mes}/${ant.ano}">Ant ${moeda(saldoAnt)}</span>` : ''}
          <span class="text-emerald-500 font-bold">+${moeda(ent)}</span>
          <span class="text-red-400 font-bold">−${moeda(sai)}</span>
          <span class="ml-auto font-extrabold ${saldo >= 0 ? 'text-emerald-500' : 'text-red-500'}">Saldo ${moeda(saldo)}</span>
        </div>
        ${podeMigrar ? `<div class="px-3 py-1.5 text-[9px] flex items-center gap-1.5" style="background:rgba(245,158,11,.08)">
          <i class="fa-solid fa-scale-balanced text-amber-400"></i>
          <span>Ajuste de caixa — dívida de ${ant.mes.slice(0, 3)}/${ant.ano}: <b class="text-amber-400">${moeda(saldoAnt)}</b></span>
          <button onclick="pbMigrar('${esc(pt.id)}')" class="ml-auto px-2 py-0.5 rounded-md bg-amber-600 text-white font-bold cursor-pointer">Aplicar</button>
        </div>` : ''}
        <div class="px-3 pb-1">${linhas}</div>
        <div class="px-3 py-2 flex gap-2">
          <button onclick="pbFormLanc('${esc(pt.id)}')" class="flex-1 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-plus mr-1"></i>Lançar</button>
          <button onclick="pbExtrato('${esc(pt.id)}')" class="flex-1 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-table-list mr-1" style="color:${pt.cor}"></i>Listagem</button>
          <button onclick="pbContracheque('${esc(pt.id)}')" class="flex-1 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-file-invoice-dollar mr-1" style="color:${pt.cor}"></i>Contracheque</button>
        </div>
      </div>`;
  }

  el('fin-sub').innerHTML = `
    <div class="space-y-3">
      <div class="border rounded-2xl p-3 space-y-2" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex items-center gap-1">
          <button onclick="pbSelAnoM(-1)" class="px-2 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-chevron-left"></i></button>
          <span class="text-[10px] font-extrabold w-9 text-center" style="color:var(--color-primary)">${PB.ano}</span>
          <button onclick="pbSelAnoM(1)" class="px-2 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-chevron-right"></i></button>
        </div>
        <div class="grid grid-cols-6 gap-1">
          ${MESES_ORD.map((m, i) => `<button onclick="pbSelMesM(${i})" class="py-1.5 rounded-lg border text-[9px] font-bold cursor-pointer ${m === PB.mes ? 'text-white' : ''}"
            style="border-color:${m === PB.mes ? 'var(--color-primary)' : 'var(--border-color)'};background:${m === PB.mes ? 'var(--color-primary)' : 'transparent'}">${m.slice(0, 3)}</button>`).join('')}
        </div>
        <button onclick="pbAtualizarPrebenda()" class="w-full py-1.5 rounded-lg text-white text-[10px] font-bold cursor-pointer" style="background:#059669"><i class="fa-solid fa-rotate mr-1"></i>Atualizar com o Movimento</button>
        <p class="text-[9px] opacity-55">Campo 15% · Auxiliares 3% · Dízimo 10% automático. Base: Total Geral do movimento semanal.</p>
      </div>
      ${pendMigracao ? `<div class="border rounded-xl px-3 py-2 text-[10px] flex items-center gap-2" style="background:rgba(239,68,68,.08);border-color:rgba(239,68,68,.3)"><i class="fa-solid fa-triangle-exclamation text-red-400"></i>${pendMigracao} pastor(es) com saldo devedor no mês anterior.</div>` : ''}
      <div class="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">${chips}</div>
      ${card}
      <div id="pb-form" class="hidden"></div>
      <div id="pb-contra" class="hidden"></div>
      <div class="pb-4"></div>
    </div>`;
}
window.pbSelPastor = function(id){ PB.pastorSel = id; pbRender(); };

window.pbSelMesM = async function(i){ PB.mes = MESES_ORD[i]; await pbSincronizarMes(); if (pbReconciliarMigracoes()) await pbGravarNuvem(); pbRender(); };
window.pbSelAnoM = async function(d){ PB.ano = String((Number(PB.ano) || 0) + d); await pbSincronizarMes(); if (pbReconciliarMigracoes()) await pbGravarNuvem(); pbRender(); };

/* Importação semanal — paridade com o desktop: lê o Total Geral da aba do
   movimento, lança 15%/3% e o dízimo (Campo: 10% por semana; auxiliares:
   10% do acumulado do mês). Idempotente por semana. */


window.pbMigrar = async function(pid){
  const ant = pbMesAnterior(PB.ano, PB.mes);
  const saldoAnt = pbSaldo(ant.ano, ant.mes, pid);
  if (saldoAnt >= -0.004){ toast(`O saldo de ${ant.mes}/${ant.ano} não está negativo.`); return; }
  if (pbLancs(PB.ano, PB.mes, pid).some(l => l.grupo === 'migracao')){ toast('Saldo já migrado para este mês.'); return; }
  PB.lanc.push({ id: pbId(), ano: PB.ano, mes: PB.mes, pastorId: pid, tipo: 'S', semana: '',
    descricao: `Saldo devedor migrado de ${ant.mes}/${ant.ano}`, valor: pbRd(Math.abs(saldoAnt)), auto: true, grupo: 'migracao',
    data: new Date().toLocaleDateString('pt-BR') });
  pbReconciliarMigracoes();
  await pbGravarNuvem();
  pbRender();
  toast('Saldo devedor migrado.');
};

/* Formulário de lançamento manual (inline, sem modal). */
window.pbFormLanc = function(pid){
  const box = el('pb-form'); if (!box) return;
  const pt = (PB.pastores || []).find(x => x.id === pid) || {};
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="border rounded-2xl p-3 space-y-2" style="background:var(--bg-card);border-color:var(--border-color)">
      <p class="text-[10px] font-extrabold uppercase tracking-widest" style="color:#818cf8">Novo lançamento — ${esc(pt.nome || pid)}</p>
      <div class="grid grid-cols-2 gap-2">
        <select id="pbf-tipo" class="px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)" onchange="document.getElementById('pbf-grupo').classList.toggle('hidden', this.value === 'E');document.getElementById('pbf-data').classList.toggle('hidden', this.value === 'E')"><option value="S">Saída</option><option value="E">Entrada</option></select>
        <select id="pbf-grupo" class="px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="auto">Grupo: automático</option><option value="pix_avista">Pagamento à vista</option><option value="compra_parcelada">Compra parcelada</option><option value="dizimo">Dízimos</option><option value="outros">Outros</option></select>
        <input id="pbf-desc" placeholder="Descrição" class="col-span-2 px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
        <input id="pbf-data" type="date" value="${new Date().toISOString().slice(0,10)}" class="px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)" data-box="1">
        <input id="pbf-valor" inputmode="decimal" placeholder="Valor (R$)" class="px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
      </div>
      <div class="flex gap-2">
        <button onclick="document.getElementById('pb-form').classList.add('hidden')" class="flex-1 py-2 rounded-lg border text-[11px] font-bold cursor-pointer" style="border-color:var(--border-color)">Cancelar</button>
        <button onclick="pbSalvarLanc('${esc(pid)}')" class="flex-1 py-2 rounded-lg text-white text-[11px] font-bold cursor-pointer" style="background:#4f46e5">Salvar</button>
      </div>
    </div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};
window.pbSalvarLanc = async function(pid){
  const tipo = el('pbf-tipo').value, semana = '';
  const descricao = (el('pbf-desc').value || '').trim() || (tipo === 'E' ? 'Entrada manual' : 'Pagamento / despesa');
  const valor = mvfParseMoeda(el('pbf-valor').value);
  if (valor <= 0){ toast('Informe um valor maior que zero.'); return; }
  const gSel = (el('pbf-grupo') || {}).value || 'auto';
  const grupo = tipo === 'E' ? 'manual' : (gSel === 'auto' ? pbGrupoDe({ tipo, descricao }) : gSel);
  const dataLanc = tipo === 'E' ? '' : ((el('pbf-data')?.value || '').slice(0, 10).split('-').reverse().join('/') || new Date().toLocaleDateString('pt-BR'));
  PB.lanc.push({ id: pbId(), ano: PB.ano, mes: PB.mes, pastorId: pid, tipo, semana, descricao, valor: pbRd(valor), auto: false, grupo,
    data: dataLanc });
  pbReconciliarMigracoes();
  await pbGravarNuvem();
  el('pb-form').classList.add('hidden');
  pbRender();
  toast('Lançamento salvo.');
};
window.pbExcluir = async function(id){
  const l = (PB.lanc || []).find(x => x.id === id); if (!l) return;
  if (!confirm(`Excluir "${l.descricao}" (${moeda(l.valor)})?`)) return;
  PB.lanc = PB.lanc.filter(x => x.id !== id);
  pbReconciliarMigracoes();
  await pbGravarNuvem();
  pbRender();
};

/* Contracheque eletrônico mensal — overlay imprimível. */
window.pbContracheque = function(pid){
  const pt = (PB.pastores || []).find(x => x.id === pid); if (!pt) return;
  const lancs = pbLancs(PB.ano, PB.mes, pid);
  const totProv = lancs.filter(l => l.tipo === 'E').reduce((a, l) => a + num(l.valor), 0);
  const totDiz = lancs.filter(l => l.tipo === 'S' && pbGrupoDe(l) === 'dizimos').reduce((a, l) => a + num(l.valor), 0);
  const liq = totProv - totDiz;
  const linhaRes = (rot, v) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid #e5e7eb;font-size:11px"><span>${rot}</span><span style="font-weight:700">${moeda(v)}</span></div>`;
  el('pb-contra').classList.remove('hidden');
  el('pb-contra').innerHTML = `
    <style>@media print{ body *{visibility:hidden!important} #pb-contra-doc, #pb-contra-doc *{visibility:visible!important} #pb-contra-doc{position:absolute!important;left:0;top:0;width:100%}}</style>
    <div style="background:#fff;color:#111;border:1px solid #d1d5db;border-radius:16px;padding:16px;font-family:Arial,sans-serif" id="pb-contra-doc">
      <div style="text-align:center">
        <img src="icons/cabecalho_ad_brasil.png" style="max-width:100%" onerror="this.style.display='none'">
        <p style="font-weight:800;font-size:14px;margin:4px 0 0">CONTRACHEQUE — PREBENDA PASTORAL</p>
        <p style="font-size:10px;color:#555;margin:2px 0">${PB.mes}/${PB.ano} · ${esc(pt.papel)} — ${esc(pt.conselho)}</p>
        <p style="font-size:12px;font-weight:700;margin:2px 0">${esc(pt.nome)}</p>
      </div>
      <p style="font-size:10px;font-weight:800;color:#047857;margin:10px 0 2px">PROVENTOS</p>
      ${linhaRes(`Prebenda pastoral (${pt.pct}%)`, totProv)}
      <p style="font-size:10px;font-weight:800;color:#b91c1c;margin:10px 0 2px">DESCONTOS</p>
      ${linhaRes('Dízimo (10% da prebenda)', totDiz)}
      <div style="padding-top:8px;font-size:11px;font-weight:700">
        <div style="display:flex;justify-content:space-between"><span>Proventos</span><span>${moeda(totProv)}</span></div>
        <div style="display:flex;justify-content:space-between"><span>Descontos</span><span>${moeda(totDiz)}</span></div>
        <div style="display:flex;justify-content:space-between;font-size:14px;color:${liq >= 0 ? '#047857' : '#b91c1c'}"><span>LÍQUIDO DO MÊS</span><span>${moeda(liq)}</span></div>
      </div>
      <p style="font-size:9px;color:#777;padding-top:8px">Detalhamento por semana e por bloco: botão <b>Listagem</b>.</p>
      <p style="text-align:center;font-size:10px;color:#555;padding-top:14px">______________________________<br/>${esc(pt.nome)}</p>
    </div>
    <div class="flex gap-2 pt-1">
      <button onclick="pbCopiarContracheque()" class="flex-1 py-2 rounded-lg text-white text-[11px] font-bold cursor-pointer" style="background:#7c3aed"><i class="fa-solid fa-image mr-1"></i>Copiar</button>
      <button onclick="window.print()" class="flex-1 py-2 rounded-lg text-white text-[11px] font-bold cursor-pointer" style="background:#0284c7"><i class="fa-solid fa-print mr-1"></i>Imprimir</button>
      <button onclick="document.getElementById('pb-contra').classList.add('hidden')" class="flex-1 py-2 rounded-lg border text-[11px] font-bold cursor-pointer" style="border-color:var(--border-color)">Fechar</button>
    </div>`;
  el('pb-contra').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

/* Extrato/listagem detalhada: proventos por semana + saídas por bloco.
   Reusa o mesmo #pb-contra-doc — copiar/imprimir funcionam igual. */
window.pbExtrato = function(pid){
  const pt = (PB.pastores || []).find(x => x.id === pid); if (!pt) return;
  const lancs = pbLancs(PB.ano, PB.mes, pid);
  const ents = lancs.filter(l => l.tipo === 'E'), sais = lancs.filter(l => l.tipo === 'S' && l.grupo !== 'migracao');
  const totE = ents.reduce((a, l) => a + num(l.valor), 0), totS = sais.reduce((a, l) => a + num(l.valor), 0);
  const antE = pbMesAnterior(PB.ano, PB.mes);
  const saldoAntE = pbSaldo(antE.ano, antE.mes, pid);
  const saldo = Math.min(saldoAntE, 0) + totE - totS;
  const linha = l => `<div style="display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid #e5e7eb"><span style="font-size:10px;flex:1">${esc(l.data || '—')} · ${esc(l.descricao || '—')}</span><span style="font-size:10px;font-weight:700;white-space:nowrap">${moeda(l.valor)}</span></div>`;
  const subT = (v, bg) => `<div style="display:flex;justify-content:space-between;padding:4px 6px;font-size:10px;font-weight:800;background:${bg || '#ffe08a'}"><span>SUBTOTAL</span><span>${moeda(v)}</span></div>`;
  const blocosS = PB_GRUPOS.filter(g => g.id !== 'entradas').map(g => ({ ...g, itens: sais.filter(l => pbGrupoDe(l) === g.id) })).filter(g => g.itens.length);
  el('pb-contra').classList.remove('hidden');
  el('pb-contra').innerHTML = `
    <style>@media print{ body *{visibility:hidden!important} #pb-contra-doc, #pb-contra-doc *{visibility:visible!important} #pb-contra-doc{position:absolute!important;left:0;top:0;width:100%}}</style>
    <div style="background:#fff;color:#111;border:1px solid #d1d5db;border-radius:16px;padding:16px;font-family:Arial,sans-serif" id="pb-contra-doc">
      <div style="text-align:center">
        <img src="icons/cabecalho_ad_brasil.png" style="max-width:100%" onerror="this.style.display='none'">
        <p style="font-weight:800;font-size:14px;margin:4px 0 0">EXTRATO DETALHADO — PREBENDA PASTORAL</p>
        <p style="font-size:10px;color:#555;margin:2px 0">${PB.mes}/${PB.ano} · ${esc(pt.papel)} — ${esc(pt.conselho)}</p>
        <p style="font-size:12px;font-weight:700;margin:2px 0">${esc(pt.nome)} · ${pt.pct}% do Total Geral</p>
      </div>
      <p style="font-size:10px;font-weight:800;color:#065f46;background:#d1fae5;padding:3px 6px;margin:10px 0 2px">ENTRADAS — PREBENDAS POR SEMANA</p>
      ${ents.map(linha).join('') || '<p style="font-size:10px;color:#777;padding:4px 0">Nenhuma entrada no mês.</p>'}
      ${ents.length ? subT(totE) : ''}
      ${blocosS.map(g => `
      <p style="font-size:10px;font-weight:800;background:${g.cor}22;padding:3px 6px;margin:10px 0 2px">${g.tit.toUpperCase()}</p>
      ${g.itens.map(linha).join('')}${subT(g.itens.reduce((a, l) => a + num(l.valor), 0), '#fecaca')}`).join('')}
      <div style="padding-top:10px;font-size:11px;font-weight:700">
        ${saldoAntE < -0.004 ? `<div style="display:flex;justify-content:space-between;color:#b45309"><span>Saldo anterior — ajuste de caixa (${antE.mes}/${antE.ano})</span><span>${moeda(saldoAntE)}</span></div>` : ''}
        <div style="display:flex;justify-content:space-between"><span>Total de entradas</span><span>${moeda(totE)}</span></div>
        <div style="display:flex;justify-content:space-between"><span>Total de saídas do mês</span><span>${moeda(totS)}</span></div>
        <div style="display:flex;justify-content:space-between;font-size:14px;color:${saldo >= 0 ? '#047857' : '#b91c1c'}"><span>SALDO DO MÊS</span><span>${moeda(saldo)}</span></div>
      </div>
      <p style="text-align:center;font-size:10px;color:#555;padding-top:16px">______________________________<br/>${esc(pt.nome)}</p>
    </div>
    <div class="flex gap-2 pt-1">
      <button onclick="pbCopiarContracheque()" class="flex-1 py-2 rounded-lg text-white text-[11px] font-bold cursor-pointer" style="background:#7c3aed"><i class="fa-solid fa-image mr-1"></i>Copiar</button>
      <button onclick="window.print()" class="flex-1 py-2 rounded-lg text-white text-[11px] font-bold cursor-pointer" style="background:#0284c7"><i class="fa-solid fa-print mr-1"></i>Imprimir</button>
      <button onclick="document.getElementById('pb-contra').classList.add('hidden')" class="flex-1 py-2 rounded-lg border text-[11px] font-bold cursor-pointer" style="border-color:var(--border-color)">Fechar</button>
    </div>`;
  el('pb-contra').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

/* Rasteriza o contracheque (HTML → PNG) e copia pro clipboard. Fallback: baixa o PNG.
   Doc usa só estilos inline — foreignObject não enxerga classes externas. */
window.pbCopiarContracheque = async function(){
  const doc = el('pb-contra-doc');
  if (!doc) { toast('Abra o contracheque primeiro.'); return; }
  try {
    /* XMLSerializer gera XHTML bem-formado (img/br autoclose) — outerHTML cru
       quebrava o parse do SVG no Android. Doc usa só estilos inline. */
    const clone = doc.cloneNode(true);
    const img = clone.querySelector('img');
    if (img) {
      try {
        const rb = await fetch(img.src).then(r => r.blob());
        img.setAttribute('src', await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(rb); }));
      } catch(e){ /* sem timbrado na imagem */ }
    }
    const xhtml = new XMLSerializer().serializeToString(clone);
    const largura = Math.min(doc.scrollWidth || 480, 720);
    const altura = doc.scrollHeight + 16;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}"><foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`;
    const blobPng = await new Promise(res => {
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = largura * 2; cv.height = altura * 2;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.scale(2, 2); ctx.drawImage(img, 0, 0);
        cv.toBlob(res, 'image/png');
      };
      img.onerror = () => res(null);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    if (!blobPng) { toast('Não consegui gerar a imagem neste aparelho.'); return; }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPng })]);
      toast('Contracheque copiado como imagem — cole no WhatsApp.');
    } catch(e){
      const url = URL.createObjectURL(blobPng);
      const a = document.createElement('a');
      a.href = url; a.download = `contracheque_${PB.mes}_${PB.ano}.png`;
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('Imagem baixada como PNG (clipboard indisponível).');
    }
  } catch(e){ toast('Falha ao gerar a imagem do contracheque.'); }
};

/* depuração/testes */
window.SGEDZ = { carregarMembros, listarMembrosDizimistas, obterHistoricoDizimos, obterHistoricoCongregacoes, carregarLancamentosAno, dadosFrequenciaBI, F, RC , PREST, ORC, DR };

/* ===================== DESPESAS FIXAS — combustível dos líderes =====================
   Valor fixo mensal por líder de congregação (exceto Assembleia Geral e Obreiros);
   relatório oficial em 6 páginas para assinatura — mesma chave do desktop. */
const DF_CHAVE = 'sge_despesas_fixas_v1';
const DF_EXC = ['assembleia geral', 'obreiros'];
const DF = { valores: {}, linhas: [], timb: null, sub: 'combustivel' };

function dfExtenso(valor){
  const u=['','um','dois','três','quatro','cinco','seis','sete','oito','nove','dez','onze','doze','treze','quatorze','quinze','dezesseis','dezessete','dezoito','dezenove'];
  const d=['','','vinte','trinta','quarenta','cinquenta','sessenta','setenta','oitenta','noventa'];
  const c=['','cento','duzentos','trezentos','quatrocentos','quinhentos','seiscentos','setecentos','oitocentos','novecentos'];
  const ext999=n=>{ if(n===0)return''; if(n===100)return'cem'; let t=''; const cc=Math.floor(n/100),dd=n%100;
    if(cc)t=c[cc]; if(dd){ if(t)t+=' e '; if(dd<20)t+=u[dd]; else{ t+=d[Math.floor(dd/10)]; if(dd%10)t+=' e '+u[dd%10]; } } return t; };
  let v=Math.round(Math.abs(Number(valor)||0)*100); const inteiro=Math.floor(v/100), cent=v%100;
  const bl=[[1e9,'bilhão','bilhões'],[1e6,'milhão','milhões'],[1e3,'mil','mil']];
  let resto=inteiro; const g=[];
  bl.forEach(([base,si,pl])=>{ const q=Math.floor(resto/base); if(q>0){ g.push({n:q,t:(base===1e3&&q===1)?'mil':ext999(q)+' '+(q===1?si:pl)}); resto%=base; } });
  if(resto>0||!g.length)g.push({n:resto,t:ext999(resto)||'zero'});
  let txt=g[0].t;
  for(let i=1;i<g.length;i++) txt+=(i===g.length-1&&(g[i].n<100||g[i].n%100===0)?' e ':', ')+g[i].t;
  txt+=inteiro===1?' real':' reais';
  if(cent)txt+=' e '+ext999(cent)+(cent===1?' centavo':' centavos');
  return txt;
}

async function dfLinhasCampo(){
  const { porConselho } = await SGEG.mapaConselhos();
  const linhas = [];
  SGEG.ordenarConselhosG(Object.keys(porConselho || {})).forEach(cons => {
    (porConselho[cons] || []).forEach(nome => {
      const n = typeof nome === 'string' ? nome : (nome?.nome || '');
      if (n && !DF_EXC.includes(n.trim().toLowerCase())) linhas.push({ conselho: cons, nome: n });
    });
  });
  return linhas;
}

window.dfRenderTela = async function(){
  el('fin-sub').innerHTML = '<p class="text-center text-xs py-8 opacity-60"><span class="spin inline-block mr-2"></span>Carregando despesas fixas…</p>';
  try {
    const r = await api('obter_config_sge', { chave: DF_CHAVE }, sessao()?.token);
    if (r?.ok && r.valor) { const d = JSON.parse(r.valor); if (d?.combustivel) DF.valores = d.combustivel; }
  } catch(e){}
  DF.linhas = await dfLinhasCampo();
  const agora = new Date();
  const anos = []; for (let a = agora.getFullYear()-2; a <= agora.getFullYear()+2; a++) anos.push(a);
  const meses = SGEG.MESES_G || ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const selOpts = (arr, cur, fmt) => arr.map(v => `<option value="${esc(v)}" ${v===cur?'selected':''}>${fmt?fmt(v):esc(v)}</option>`).join('');
  let total = 0;
  const semOpts = `<option value="todas">Mês inteiro</option>` + [1,2,3,4,5].map(w => `<option value="${w}">${w}ª semana</option>`).join('');
  el('fin-sub').innerHTML = `
    <div class="flex gap-1.5 mb-3">
      <button id="df-sub-contas" onclick="dfMudarSub('contas')" class="df-sub flex-1 py-2 rounded-xl text-[10px] font-bold cursor-pointer transition"><i class="fa-solid fa-calendar-day mr-0.5"></i> Contas</button>
      <button id="df-sub-cartao" onclick="dfMudarSub('cartao')" class="df-sub flex-1 py-2 rounded-xl text-[10px] font-bold cursor-pointer transition"><i class="fa-solid fa-credit-card mr-0.5"></i> Cartão</button>
      <button id="df-sub-combustivel" onclick="dfMudarSub('combustivel')" class="df-sub flex-1 py-2 rounded-xl text-[10px] font-bold cursor-pointer transition"><i class="fa-solid fa-gas-pump mr-0.5"></i> Comb.</button>
      <button id="df-sub-listagem" onclick="dfMudarSub('listagem')" class="df-sub flex-1 py-2 rounded-xl text-[10px] font-bold cursor-pointer transition"><i class="fa-solid fa-list-ul mr-0.5"></i> Extrato</button>
      <button id="df-sub-energia" onclick="dfMudarSub('energia')" class="df-sub flex-1 py-2 rounded-xl text-[10px] font-bold cursor-pointer transition"><i class="fa-solid fa-bolt mr-0.5"></i> Energia</button>
    </div>
    <div id="df-pane-contas" class="hidden space-y-3">
      <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <p class="text-[10px] font-bold uppercase tracking-widest opacity-60"><i class="fa-solid fa-calendar-day text-teal-400 mr-1"></i>Contas a pagar do campo</p>
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Ano</span><select id="dcp-ano" onchange="dcpCarregar()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts(anos, agora.getFullYear())}</select></div>
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Mês</span><select id="dcp-mes" onchange="dcpCarregar()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts(meses, meses[agora.getMonth()])}</select></div>
        </div>
        <div class="flex gap-2">
          <button onclick="dcpAbrirForm('conta')" class="flex-1 py-2.5 rounded-xl bg-teal-600 text-white text-xs font-bold cursor-pointer"><i class="fa-solid fa-plus mr-1"></i> Nova conta</button>
          <button onclick="dcpWhats('conta')" class="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"><i class="fa-brands fa-whatsapp mr-1"></i> Resumo</button>
        </div>
      </div>
      <div id="dcp-form"></div>
      <div id="dcp-corpo"></div>
    </div>
    <div id="df-pane-cartao" class="hidden space-y-3">
      <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <p class="text-[10px] font-bold uppercase tracking-widest opacity-60"><i class="fa-solid fa-credit-card text-violet-400 mr-1"></i>Cartão de crédito — débitos por competência</p>
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Ano</span><select id="dct-ano" onchange="dctCarregar()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts(anos, agora.getFullYear())}</select></div>
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Mês</span><select id="dct-mes" onchange="dctCarregar()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts(meses, meses[agora.getMonth()])}</select></div>
        </div>
        <div class="flex gap-2">
          <button onclick="dcpAbrirForm('cartao')" class="flex-1 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-bold cursor-pointer"><i class="fa-solid fa-plus mr-1"></i> Novo débito</button>
          <button onclick="dctImportar()" class="flex-1 py-2.5 rounded-xl bg-sky-600 text-white text-xs font-bold cursor-pointer"><i class="fa-solid fa-file-import mr-1"></i> Importar</button>
          <button onclick="dcpWhats('cartao')" class="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"><i class="fa-brands fa-whatsapp mr-1"></i> Resumo</button>
        </div>
        <div class="flex gap-2">
          <button onclick="dctRelatorio()" class="flex-1 py-2.5 rounded-xl bg-amber-700 text-white text-xs font-bold cursor-pointer"><i class="fa-solid fa-print mr-1"></i> Relatório</button>
          <button onclick="dctRelatorio('Combustivel e Lubrificantes')" class="flex-1 py-2.5 rounded-xl bg-orange-700 text-white text-xs font-bold cursor-pointer"><i class="fa-solid fa-gas-pump mr-1"></i> Combustível</button>
        </div>
      </div>
      <div id="dct-form"></div>
      <div id="dct-corpo"></div>
    </div>
    <div id="df-pane-combustivel" class="hidden space-y-3">
      <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <p class="text-[10px] font-bold uppercase tracking-widest opacity-60"><i class="fa-solid fa-gas-pump text-amber-500 mr-1"></i>Combustível — líderes de congregação</p>
        <div class="grid grid-cols-3 gap-2">
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Ano lanç.</span><select id="df-ano" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts(anos, agora.getFullYear())}</select></div>
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Mês lanç.</span><select id="df-mes" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts(meses, meses[agora.getMonth()])}</select></div>
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Semana</span><select id="df-semana" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts([1,2,3,4,5], 1, v => v+'ª')}</select></div>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div class="col-span-2"><span class="text-[9px] font-bold uppercase opacity-60 block mb-1" title="Mês a que o repasse se refere — quando o pagamento atrasa"><i class="fa-solid fa-tag mr-1"></i>Referência (mês do relatório)</span><select id="df-ref-mes" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts(meses, meses[agora.getMonth()])}</select></div>
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Ref. ano</span><select id="df-ref-ano" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts(anos, agora.getFullYear())}</select></div>
        </div>
        <div class="flex gap-2">
          <button onclick="dfSalvarValores()" class="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"><i class="fa-solid fa-floppy-disk mr-1"></i> Salvar valores</button>
          <button onclick="dfGerarRelatorio()" class="flex-1 py-2.5 rounded-xl bg-teal-600 text-white text-xs font-bold cursor-pointer"><i class="fa-solid fa-file-pdf mr-1"></i> Relatório p/ assinatura</button>
        </div>
      </div>
      <div class="border rounded-2xl divide-y overflow-hidden" style="background:var(--bg-card);border-color:var(--border-color)">
        ${DF.linhas.map((c, i) => {
          const v = Number(DF.valores[c.nome]) || 0; total += v;
          return `<div class="flex items-center gap-2.5 px-3 py-2.5">
            <span class="w-6 text-[10px] opacity-40 shrink-0">${i+1}</span>
            <span class="flex-1 min-w-0"><b class="text-[11px] block truncate">${esc(c.nome)}</b><span class="text-[9px] opacity-50 block">${esc(c.conselho)}</span></span>
            <input type="text" inputmode="decimal" data-i="${i}" value="${v ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''}" placeholder="0,00" oninput="dfMaskValor(this)" onkeydown="dfSetaValor(event, ${i})" class="w-24 px-2 py-1.5 rounded-lg border text-xs text-right" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)" title="Digite ou use ↑/↓ (passo de R$ 50)">
          </div>`;
        }).join('') || '<p class="text-[10px] opacity-50 text-center py-5">Nenhuma congregação no escopo.</p>'}
      </div>
      <p id="df-total" class="text-right text-[11px] font-bold" style="color:#34d399">Total do repasse: ${brl(total)}</p>
    </div>
    <div id="df-pane-energia" class="hidden space-y-3">
      <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex items-center justify-between">
          <p class="text-[10px] font-bold uppercase tracking-widest opacity-60"><i class="fa-solid fa-bolt text-amber-400 mr-1"></i>Energia elétrica — pagamento por congregação</p>
          <span id="den-pendentes" class="text-[9px] font-bold"></span>
        </div>
        <p class="text-[9px] opacity-60 leading-relaxed">Célula <span class="text-red-400 font-bold">vazia</span> = possível boleto não pago ou não lançado no movimento. Toque no mês para rever.</p>
        <div class="flex gap-1.5" id="den-periodos"></div>
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Conselho</span><select id="den-conselho" onchange="denMudarFiltro()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></select></div>
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Congregação</span><select id="den-congregacao" onchange="denMudarFiltro()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></select></div>
        </div>
        <button onclick="denCopiarImagem()" class="w-full py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer" style="background:#b45309"><i class="fa-solid fa-image mr-1"></i> Copiar espelho em imagem</button>
      </div>
      <div id="den-corpo"></div>
    </div>
    <div id="df-pane-listagem" class="hidden space-y-3">
      <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <p class="text-[10px] font-bold uppercase tracking-widest opacity-60"><i class="fa-solid fa-list-ul text-teal-400 mr-1"></i>Extrato de despesas do movimento — totais por tipo (agrupamento da DRE)</p>
        <div class="grid grid-cols-3 gap-2">
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Ano</span><select id="dfl-ano" onchange="dflCarregar()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts(anos, agora.getFullYear())}</select></div>
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Mês</span><select id="dfl-mes" onchange="dflCarregar()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${selOpts(meses, meses[agora.getMonth()])}</select></div>
          <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Período</span><select id="dfl-semana" onchange="dflCarregar()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${semOpts}</select></div>
        </div>
        <div class="flex gap-2">
          <button onclick="dflCarregar()" class="flex-1 py-2.5 rounded-xl bg-teal-600 text-white text-xs font-bold cursor-pointer"><i class="fa-solid fa-rotate mr-1"></i> Gerar</button>
          <button onclick="dflCopiarWhatsApp()" class="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"><i class="fa-brands fa-whatsapp mr-1"></i> WhatsApp</button>
        </div>
      </div>
      <div id="dfl-corpo"></div>
    </div>`;
  dfMudarSub(DF.sub || 'contas');
};

/* ================= LISTAGEM DE DESPESAS DO CAMPO (sub-aba) =================
   Totais por tipo, agrupados como a DRE (core/sge_dre.py): convencionais =
   deduções carimbadas + círculo; restante segue os grupos oficiais. */
const DFL_CAMPOS = ['detalhes_saidas_repasses', 'detalhes_despesas_operacionais'];
const dflNorm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const DFL_GRUPOS = [
  ['Despesas convencionais', [...DRE_DEDUCOES, DRE_REP_CIRC].map(dflNorm)],
  ...DRE_GRUPOS.map(([g, cats]) => [g, cats.map(dflNorm)]),
  ['Investimentos', DRE_INVEST.map(dflNorm)],
  ['Outras despesas', []],
];
const DFL_MAPA = {};
DFL_GRUPOS.forEach(([g, cats]) => cats.forEach(c => { DFL_MAPA[c] = g; }));
let dflCache = null;

window.dfMudarSub = function(sub){
  DF.sub = sub;
  ['contas', 'cartao', 'combustivel', 'listagem', 'energia'].forEach(s => {
    const pane = el('df-pane-' + s), btn = el('df-sub-' + s);
    if (pane) pane.classList.toggle('hidden', s !== sub);
    if (btn){
      const ativo = s === sub;
      btn.style.background = ativo ? (s === 'cartao' ? '#7c3aed' : '#0d9488') : 'var(--bg-card)';
      btn.style.color = ativo ? '#fff' : 'var(--text-main)';
      btn.style.border = ativo ? 'none' : '1px solid var(--border-color)';
    }
  });
  if (sub === 'contas') dcpCarregar();
  if (sub === 'cartao') dctCarregar();
  if (sub === 'listagem' && !dflCache) dflCarregar();
  if (sub === 'energia' && !denCache) denCarregar();
};

/* ============ Painel Energia — congregação × mês ============
   Detecta conta de energia não paga / não lançada: grade das últimas
   N competências, célula vazia = suspeita. Fonte: chave 'Energia' em
   detalhes_saidas_repasses do movimento (despesas fixas do Excel vão
   junto dos repasses). Linhas 'FECHAMENTO DO MÊS' repetem o total —
   excluídas para não dobrar. */
const DEN_EXC = ['assembleia geral', 'obreiros'];
const DEN_NORM = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const _denEhEnergia = k => /\b(energia|luz|eletricidade|forca)\b/.test(DEN_NORM(k));
let denCache = null;
let denPeriodo = 6;

async function _denCongregacoes(){
  /* mesma lista canônica do repasse de combustível (ordem oficial) */
  if (DF.linhas?.length) return DF.linhas;
  const { porConselho } = await SGEG.mapaConselhos();
  const linhas = [];
  SGEG.ordenarConselhosG(Object.keys(porConselho || {})).forEach(cons => {
    (porConselho[cons] || []).forEach(nome => {
      const n = typeof nome === 'string' ? nome : (nome?.nome || '');
      if (n && !DEN_EXC.includes(n.trim().toLowerCase())) linhas.push({ conselho: cons, nome: n });
    });
  });
  return linhas;
}

/* meses de trás pra frente a partir de hoje: [{ano, mes, rotulo}] */
function _denMeses(n){
  const MESES = SGEG.MESES_G || ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const out = []; const d = new Date();
  for (let i = n - 1; i >= 0; i--){
    const ref = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({ ano: ref.getFullYear(), mes: MESES[ref.getMonth()], rotulo: MESES[ref.getMonth()].slice(0, 3) + '/' + String(ref.getFullYear()).slice(2) });
  }
  return out;
}

async function denCarregar(){
  const corpo = el('den-corpo');
  if (!corpo) return;
  corpo.innerHTML = '<p class="text-center text-xs py-8 opacity-60"><span class="spin inline-block mr-2"></span>Carregando movimento…</p>';
  const periodos = [3, 6, 12];
  el('den-periodos').innerHTML = periodos.map(n =>
    `<button onclick="denMudarPeriodo(${n})" class="flex-1 py-2 rounded-xl text-[10px] font-bold cursor-pointer transition" style="background:${denPeriodo === n ? '#d97706' : 'var(--bg-card)'};color:${denPeriodo === n ? '#fff' : 'var(--text-main)'};border:${denPeriodo === n ? 'none' : '1px solid var(--border-color)'}">${n} meses</button>`).join('');
  const meses = _denMeses(denPeriodo);
  const congs = await _denCongregacoes();
  /* filtros conselho/congregação */
  const selCons = el('den-conselho'), selCong = el('den-congregacao');
  if (selCons && !selCons.options.length){
    const conselhos = [...new Set(congs.map(c => c.conselho))];
    selCons.innerHTML = `<option value="">Todo o campo</option>` + conselhos.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    selCons.value = denFiltro.conselho;
  }
  if (selCong){
    const alvo = congs.filter(c => !denFiltro.conselho || c.conselho === denFiltro.conselho);
    selCong.innerHTML = `<option value="">Todas</option>` + alvo.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)}</option>`).join('');
    selCong.value = alvo.some(c => c.nome === denFiltro.congregacao) ? denFiltro.congregacao : '';
    denFiltro.congregacao = selCong.value;
  }
  /* grade[cong][mesKey] = valor da energia no mês; congCanon resolve
     variações de nome do movimento (acento/caixa) pro nome canônico */
  const grade = {}; const congCanon = {};
  congs.forEach(c => { grade[c.nome] = {}; congCanon[cf(c.nome)] = c.nome; congCanon[cfq(c.nome)] = c.nome; });
  let erro = null;
  for (const m of meses){
    let linhas = [];
    try {
      const res = await api('carregar_movimento_financeiro', { ano: String(m.ano), mes: m.mes }, sessao()?.token);
      linhas = res?.movimentos || res?.registros || res?.dados || res?.linhas || [];
    } catch(e){ erro = e.message; break; }
    linhas.forEach(r => {
      if (/fechamento/i.test(String(r.aba || ''))) return;
      const cong = (r.congregacao || r.nome_congregacao || '').trim();
      if (!cong) return;
      const nomeCanon = congCanon[cf(cong)] || congCanon[cfq(cong)];
      if (!nomeCanon || !grade[nomeCanon]) return;
      let v = 0;
      [r.detalhes_saidas_repasses, r.detalhes_despesas_operacionais].forEach(det => {
        Object.entries(det || {}).forEach(([k, val]) => {
          if (_denEhEnergia(k)) v += Number(val) || 0;
        });
      });
      const key = m.ano + '-' + m.mes;
      grade[nomeCanon][key] = (grade[nomeCanon][key] || 0) + v;
    });
  }
  denCache = { meses, congs, grade, erro };
  denRender();
}

window.denMudarPeriodo = function(n){
  denPeriodo = n; denCache = null; denCarregar();
};
const denFiltro = { conselho: '', congregacao: '' };
window.denMudarFiltro = function(){
  const selCons = el('den-conselho'), selCong = el('den-congregacao');
  denFiltro.conselho = selCons?.value || '';
  /* trocar de conselho zera congregação e repopula a lista */
  if (selCons && selCong && selCons.dataset._v !== denFiltro.conselho){
    selCons.dataset._v = denFiltro.conselho;
    const alvo = (denCache?.congs || []).filter(c => !denFiltro.conselho || c.conselho === denFiltro.conselho);
    selCong.innerHTML = `<option value="">Todas</option>` + alvo.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)}</option>`).join('');
    selCong.value = '';
  }
  denFiltro.congregacao = selCong?.value || '';
  denRender();
};
/* escopo atual → lista de congregações visíveis (usado no render e na imagem) */
function _denCongsVisiveis(){
  const congs = denCache?.congs || [];
  return congs.filter(c =>
    (!denFiltro.conselho || c.conselho === denFiltro.conselho) &&
    (!denFiltro.congregacao || c.nome === denFiltro.congregacao));
}
function _denEscopoTexto(){
  if (denFiltro.congregacao) return denFiltro.congregacao;
  if (denFiltro.conselho) return `Conselho ${denFiltro.conselho}`;
  return 'Campo inteiro';
}

function denRender(){
  const corpo = el('den-corpo');
  if (!corpo || !denCache) return;
  const { meses, grade, erro } = denCache;
  if (erro){
    corpo.innerHTML = `<p class="text-center text-xs py-8 text-red-500">${esc(erro)}</p>`;
    return;
  }
  const mesKeys = meses.map(m => m.ano + '-' + m.mes);
  const congs = _denCongsVisiveis();
  /* totais e pendências */
  let pendentes = 0;
  let miolo = '';
  if (congs.length === 1){
    /* congregação única → layout vertical: competência por linha */
    const c = congs[0];
    const rows = meses.map((m, i) => {
      const v = grade[c.nome][mesKeys[i]] || 0;
      const vazio = v <= 0.004;
      if (vazio) pendentes++;
      return `<tr class="border-t" style="border-color:var(--border-color)">
        <td class="py-2.5 px-3 text-[11px] font-bold" style="color:var(--text-main)">${m.mes} ${m.ano}</td>
        <td class="py-2.5 px-3 text-[11px] text-right font-bold ${vazio ? 'text-red-400' : ''}" style="color:${vazio ? '' : 'var(--text-main)'};border-left:1px solid var(--border-color)">${vazio ? '—' : 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="py-2.5 px-3 text-[9px] font-black uppercase" style="border-left:1px solid var(--border-color)">${vazio ? '<span class="text-red-400">Suspeita</span>' : '<span class="text-emerald-500">Lançada</span>'}</td>
      </tr>`;
    }).reverse().join('');
    miolo = `
    <div class="border rounded-2xl overflow-x-auto" style="background:var(--bg-card);border-color:var(--border-color)">
      <table class="w-full">
        <thead><tr class="border-b" style="border-color:var(--border-color)">
          <th class="text-left py-2 px-3 text-[9px] font-black uppercase tracking-widest" style="color:var(--text-muted)">Competência</th>
          <th class="text-right py-2 px-3 text-[9px] font-black uppercase tracking-widest" style="color:var(--text-muted);border-left:1px solid var(--border-color)">Energia</th>
          <th class="text-left py-2 px-3 text-[9px] font-black uppercase tracking-widest" style="color:var(--text-muted);border-left:1px solid var(--border-color)">Situação</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="text-[9px] opacity-50 px-1">${esc(c.nome)} · ${esc(c.conselho)} · meses mais recentes primeiro.</p>`;
  } else {
    const linhasHtml = congs.map(c => {
      const vals = mesKeys.map(k => grade[c.nome][k] || 0);
      const zeros = vals.filter(v => v <= 0.004).length;
      pendentes += zeros;
      const cells = vals.map((v, i) => {
        const vazio = v <= 0.004;
        return `<td class="text-center py-2 px-1.5 text-[10px] ${vazio ? 'bg-red-500/10' : ''}" style="border-left:1px solid var(--border-color)" title="${esc(c.nome)} · ${meses[i].rotulo}">${vazio ? '<span class="text-red-400 font-bold">—</span>' : `<span class="font-bold" style="color:var(--text-main)">${v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</span>`}</td>`;
      }).join('');
      const badge = zeros ? `<span class="ml-1.5 px-1.5 py-0.5 rounded-md text-[8px] font-black bg-red-500/20 text-red-400">${zeros} pend.</span>` : '';
      return `<tr class="border-t" style="border-color:var(--border-color)">
        <td class="py-2 px-2.5 text-[10px] font-bold whitespace-nowrap" style="color:var(--text-main)">${esc(c.nome)}${badge}<span class="block text-[8px] font-normal opacity-50">${esc(c.conselho)}</span></td>${cells}
      </tr>`;
    }).join('');
    miolo = `
    <div class="border rounded-2xl overflow-x-auto" style="background:var(--bg-card);border-color:var(--border-color)">
      <table class="w-full" style="min-width:${140 + meses.length * 64}px">
        <thead><tr class="border-b" style="border-color:var(--border-color)">
          <th class="text-left py-2 px-2.5 text-[9px] font-black uppercase tracking-widest" style="color:var(--text-muted)">Congregação</th>
          ${meses.map(m => `<th class="text-center py-2 px-1.5 text-[9px] font-black uppercase tracking-widest" style="color:var(--text-muted);border-left:1px solid var(--border-color)">${m.rotulo}</th>`).join('')}
        </tr></thead>
        <tbody>${linhasHtml}</tbody>
      </table>
    </div>
    <p class="text-[9px] opacity-50 px-1">Valores em R$ · fonte: movimento financeiro (saídas — despesas fixas e repasses) · congregações excluídas: Assembleia Geral e Obreiros.</p>`;
  }
  if (!congs.length) miolo = '<p class="text-center text-xs py-8 opacity-60">Nenhuma congregação no filtro.</p>';
  el('den-pendentes').innerHTML = pendentes ? `<span class="text-red-400">${pendentes} mês(es) sem lançamento</span>` : `<span class="text-emerald-400">tudo lançado</span>`;
  corpo.innerHTML = miolo;
}

/* ============ Espelho em imagem (canvas → clipboard/share/download) ============ */
window.denCopiarImagem = async function(){
  if (!denCache){ toast('Carregue o painel primeiro.'); return; }
  const { meses, grade } = denCache;
  const mesKeys = meses.map(m => m.ano + '-' + m.mes);
  const congs = _denCongsVisiveis();
  if (!congs.length){ toast('Nenhuma congregação no filtro.'); return; }
  const S = 3; /* escala 3x = imagem nítida em tela de celular/impressão */
  const cor = {
    bg: '#ffffff', head: '#111827', headTx: '#fbbf24', sub: '#6b7280',
    txt: '#111827', mut: '#9ca3af', linha: '#d1d5db', zebra: '#f9fafb',
    ruim: '#dc2626', ruimBg: '#fef2f2', ok: '#059669',
  };
  const F = (px, w) => `${w || 400} ${px}px -apple-system, 'Segoe UI', Roboto, sans-serif`;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  /* ---- medidas do layout ---- */
  const pad = 28, headH = 108, footH = 56, rowH = 34, thH = 38;
  const vertical = congs.length === 1;
  let colW, W, nRows;
  const titulo = vertical
    ? ['Competência', 'Energia (R$)', 'Situação']
    : ['Congregação', ...meses.map(m => m.rotulo)];
  if (vertical){
    colW = [210, 150, 130]; nRows = meses.length;
    W = pad * 2 + colW.reduce((a, b) => a + b, 0);
  } else {
    /* largura da coluna nome: mede o maior texto */
    ctx.font = F(13, 700);
    const nomeMax = Math.max(...congs.map(c => ctx.measureText(c.nome).width)) + 26;
    colW = [Math.max(150, Math.min(300, nomeMax)), ...meses.map(() => 92)];
    nRows = congs.length;
    W = pad * 2 + colW.reduce((a, b) => a + b, 0);
  }
  const tblTop = headH + 18;
  const H = tblTop + thH + nRows * rowH + footH + pad;
  cv.width = W * S; cv.height = H * S;
  ctx.scale(S, S);
  const fmtV = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  /* ---- fundo + cabeçalho timbrado ---- */
  ctx.fillStyle = cor.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = cor.head; ctx.fillRect(0, 0, W, headH);
  ctx.fillStyle = cor.headTx; ctx.font = F(11, 800); ctx.textAlign = 'center';
  ctx.fillText('AD BRASIL — CAMPO DE RORAINÓPOLIS/RR', W / 2, 34);
  ctx.fillStyle = '#f8fafc'; ctx.font = F(20, 800);
  ctx.fillText('ESPELHO DE ENERGIA ELÉTRICA', W / 2, 62);
  ctx.fillStyle = cor.sub; ctx.font = F(11, 400);
  const perTxt = `${meses[0].mes} a ${meses[meses.length - 1].mes} de ${meses[meses.length - 1].ano}`;
  ctx.fillText(`${_denEscopoTexto()} · ${perTxt} · célula vazia = possível boleto não pago/não lançado`, W / 2, 86);
  /* ---- cabeçalho da tabela ---- */
  let x = pad;
  ctx.textAlign = 'left';
  titulo.forEach((t, i) => {
    ctx.fillStyle = cor.mut; ctx.font = F(10, 800);
    const lbl = t.toUpperCase();
    if (i === 0 || (vertical && i === 2)) ctx.fillText(lbl, x + 10, tblTop + 24);
    else {
      ctx.textAlign = vertical ? 'right' : 'center';
      ctx.fillText(lbl, vertical ? x + colW[i] - 10 : x + colW[i] / 2, tblTop + 24);
      ctx.textAlign = 'left';
    }
    x += colW[i];
  });
  ctx.strokeStyle = cor.txt; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(pad, tblTop + thH); ctx.lineTo(W - pad, tblTop + thH); ctx.stroke();
  /* ---- linhas ---- */
  const linhasImg = vertical
    ? meses.map((m, i) => ({ a: `${m.mes} ${m.ano}`, b: grade[congs[0].nome][mesKeys[i]] || 0 })).reverse()
    : congs.map(c => ({ a: c.nome, vals: mesKeys.map(k => grade[c.nome][k] || 0) }));
  linhasImg.forEach((L, ri) => {
    const y = tblTop + thH + ri * rowH;
    if (ri % 2) { ctx.fillStyle = cor.zebra; ctx.fillRect(pad, y, W - pad * 2, rowH); }
    x = pad;
    if (vertical){
      const vazio = L.b <= 0.004;
      if (vazio){ ctx.fillStyle = cor.ruimBg; ctx.fillRect(pad, y, W - pad * 2, rowH); }
      ctx.fillStyle = cor.txt; ctx.font = F(12, 700);
      ctx.fillText(L.a, x + 10, y + 22); x += colW[0];
      ctx.textAlign = 'right';
      ctx.fillStyle = vazio ? cor.ruim : cor.txt; ctx.font = F(12, 700);
      ctx.fillText(vazio ? '—' : fmtV(L.b), x + colW[1] - 10, y + 22); x += colW[1];
      ctx.textAlign = 'left';
      ctx.fillStyle = vazio ? cor.ruim : cor.ok; ctx.font = F(10, 800);
      ctx.fillText(vazio ? '⚠ SUSPEITA' : '✔ LANÇADA', x + 10, y + 22);
      ctx.strokeStyle = cor.linha; ctx.lineWidth = .8;
      [colW[0], colW[0] + colW[1]].forEach(cx => { ctx.beginPath(); ctx.moveTo(pad + cx, y); ctx.lineTo(pad + cx, y + rowH); ctx.stroke(); });
    } else {
      ctx.fillStyle = cor.txt; ctx.font = F(11.5, 700);
      ctx.fillText(L.a.length > 34 ? L.a.slice(0, 33) + '…' : L.a, x + 10, y + 22); x += colW[0];
      L.vals.forEach((v, ci) => {
        const vazio = v <= 0.004;
        if (vazio){ ctx.fillStyle = cor.ruimBg; ctx.fillRect(x, y, colW[ci + 1], rowH); }
        ctx.textAlign = 'center';
        ctx.fillStyle = vazio ? cor.ruim : cor.txt; ctx.font = F(11, vazio ? 800 : 600);
        ctx.fillText(vazio ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }), x + colW[ci + 1] / 2, y + 22);
        x += colW[ci + 1];
      });
      ctx.textAlign = 'left';
      ctx.strokeStyle = cor.linha; ctx.lineWidth = .8;
      let vx = pad; colW.forEach(w => { vx += w; ctx.beginPath(); ctx.moveTo(vx, y); ctx.lineTo(vx, y + rowH); ctx.stroke(); });
    }
    ctx.strokeStyle = cor.linha; ctx.lineWidth = .6;
    ctx.beginPath(); ctx.moveTo(pad, y + rowH); ctx.lineTo(W - pad, y + rowH); ctx.stroke();
  });
  /* ---- rodapé ---- */
  const fy = H - footH + 18;
  ctx.fillStyle = cor.sub; ctx.font = F(10, 400); ctx.textAlign = 'center';
  ctx.fillText(`Gerado em ${new Date().toLocaleString('pt-BR')} · fonte: movimento financeiro (despesas fixas/repasses)`, W / 2, fy);
  ctx.fillStyle = cor.mut; ctx.font = F(9, 600);
  ctx.fillText('SGE — AD BRASIL · Rorainópolis/RR', W / 2, fy + 18);
  /* ---- saída: clipboard → share → download ---- */
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  if (!blob){ toast('Não consegui gerar a imagem.'); return; }
  const nome = `espelho-energia-${Date.now()}.png`;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Imagem copiada — cole no WhatsApp ou onde quiser.'); return;
  } catch(e){}
  try {
    const file = new File([blob], nome, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })){
      await navigator.share({ files: [file], title: 'Espelho de Energia' }); return;
    }
  } catch(e){ if (e?.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Imagem baixada.');
};

window.dflCarregar = async function(){
  const corpo = el('dfl-corpo');
  if (!corpo) return;
  const ano = el('dfl-ano')?.value || String(new Date().getFullYear());
  const mes = el('dfl-mes')?.value || (SGEG.MESES_G || [])[new Date().getMonth()];
  const sem = el('dfl-semana')?.value || 'todas';
  corpo.innerHTML = '<p class="text-center text-xs py-8 opacity-60"><span class="spin inline-block mr-2"></span>Carregando despesas…</p>';
  let linhas = [];
  try {
    const res = await api('carregar_movimento_financeiro', { ano: String(ano), mes }, sessao()?.token);
    linhas = res?.movimentos || res?.registros || res?.dados || res?.linhas || [];
  } catch(e){
    dflCache = null;
    corpo.innerHTML = `<p class="text-center text-xs py-8 text-red-500">${esc(e.message || 'Falha ao carregar o movimento.')}</p>`;
    return;
  }
  /* Cada linha traz `aba` (1º.–5º. SEMANA) — 'FECHAMENTO DO MÊS' nunca entra. */
  const semRot = ['1º. SEMANA', '2º. SEMANA', '3º. SEMANA', '4º. SEMANA', '5º. SEMANA'];
  const porSem = {};
  linhas.forEach(r => {
    const m = String(r.aba || '').match(/[1-5]/);
    if (!m || /fechamento/i.test(String(r.aba || ''))) return;
    const w = m[0];
    const g = (porSem[w] = porSem[w] || {});
    DFL_CAMPOS.forEach(campo => {
      Object.entries(r[campo] || {}).forEach(([cat, v]) => {
        const valor = Number(v) || 0;
        if (valor <= 0.004) return;
        const grp = DFL_MAPA[dflNorm(cat)] || 'Outras despesas';
        const gg = (g[grp] = g[grp] || {});
        gg[cat] = (gg[cat] || 0) + valor;
      });
    });
  });
  const mesInteiro = sem === 'todas';
  const alvo = mesInteiro ? [1, 2, 3, 4, 5] : [Number(sem)];
  const semanas = alvo.map(w => ({ rotulo: semRot[w - 1], grupos: porSem[w] || {} }))
    .filter(sw => Object.values(sw.grupos).some(g => Object.values(g).some(v => v > 0)));
  dflCache = { ano, mes, sem, mesInteiro, semanas };
  dflRender();
};

function dflTotGrupo(g){ return Object.values(g || {}).reduce((s, v) => s + v, 0); }

window.dflRender = function(){
  const corpo = el('dfl-corpo');
  if (!corpo || !dflCache) return;
  let totalGeral = 0, html = '';
  dflCache.semanas.forEach(sw => {
    const totSem = DFL_GRUPOS.reduce((s, [g]) => s + dflTotGrupo(sw.grupos[g]), 0);
    if (!totSem) return;
    totalGeral += totSem;
    html += `<div class="border rounded-2xl overflow-hidden mb-2.5" style="background:var(--bg-card);border-color:var(--border-color)">`;
    if (dflCache.mesInteiro)
      html += `<p class="px-3 py-2 text-[10px] font-black uppercase tracking-widest text-teal-400 border-b" style="border-color:var(--border-color)">${sw.rotulo} · <span class="text-red-400">${brl(totSem)}</span></p>`;
    DFL_GRUPOS.forEach(([grupo]) => {
      const cats = Object.entries(sw.grupos[grupo] || {}).sort((a, b) => b[1] - a[1]);
      if (!cats.length) return;
      html += `<p class="px-3 pt-2.5 text-[9px] font-black uppercase tracking-widest opacity-50">${grupo}</p>`;
      html += cats.map(([cat, v]) => `<div class="flex justify-between gap-3 px-3 py-1.5 text-[11px] border-t" style="border-color:var(--border-color)"><span>${esc(cat)}</span><b class="tabular-nums">${brl(v)}</b></div>`).join('');
    });
    html += '</div>';
  });
  corpo.innerHTML = html || '<p class="text-center text-xs py-8 opacity-60">Nenhuma despesa lançada neste período.</p>';
  if (totalGeral) corpo.innerHTML += `<p class="text-right text-[11px] font-bold" style="color:#f87171">Total do período: ${brl(totalGeral)}</p>`;
};

window.dflCopiarWhatsApp = async function(){
  if (!dflCache) { toast('Gere a listagem primeiro.'); return; }
  const { ano, mes, sem, mesInteiro, semanas } = dflCache;
  const L = [];
  L.push(`📋 *DESPESAS DO CAMPO — ${String(mes).toUpperCase()}/${ano}*`);
  L.push('⛪ AD Brasil · Campo de Rorainópolis');
  L.push(`_Período: ${mesInteiro ? 'mês inteiro' : sem + 'ª semana'}_`);
  L.push('');
  let totalGeral = 0;
  semanas.forEach(sw => {
    const totSem = DFL_GRUPOS.reduce((s, [g]) => s + dflTotGrupo(sw.grupos[g]), 0);
    if (!totSem) return;
    totalGeral += totSem;
    if (mesInteiro) L.push(`📅 *${sw.rotulo}* — ${brl(totSem)}`);
    DFL_GRUPOS.forEach(([grupo]) => {
      const cats = Object.entries(sw.grupos[grupo] || {}).sort((a, b) => b[1] - a[1]);
      if (!cats.length) return;
      L.push(`*${grupo.toUpperCase()}*`);
      cats.forEach(([cat, v]) => L.push(`▪️ ${cat}: *${brl(v)}*`));
    });
    L.push('');
  });
  if (!totalGeral) { toast('Nenhuma despesa no período para copiar.'); return; }
  L.push(`🔴 *TOTAL DE DESPESAS: ${brl(totalGeral)}*`);
  L.push('');
  const agora = new Date();
  L.push(`_Gerado pelo SGE em ${agora.toLocaleDateString('pt-BR')} às ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}_`);
  const txt = L.join('\n');
  try { await navigator.clipboard.writeText(txt); toast('Listagem de despesas copiada — cole no WhatsApp.'); }
  catch(e){ prompt('Copie a listagem:', txt); }
};

/* ================= CONTAS A PAGAR + CARTÃO (sub-abas) =================
   Mesma tabela despesas_fixas do desktop: forma='conta' → Contas a Pagar;
   forma='cartao' → Cartão de Crédito. vencimento = data limite, pago_em = baixa. */
let dcpCache = [];
let dcpEditId = null;

async function _dcpListar(ano, mes){
  const r = await api('listar_despesas_fixas', { ano: String(ano), mes: String(mes) }, sessao()?.token);
  return r?.ok ? (r.despesas || []) : [];
}
function _dcpDataBr(iso){
  if (!iso) return '—';
  const p = String(iso).slice(0, 10).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}` : iso;
}
function _dcpVencida(d){
  if (d.pago_em || !d.vencimento) return false;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  return new Date(String(d.vencimento).slice(0, 10) + 'T00:00:00') < hoje;
}
/* Ordenação: pendentes primeiro por vencimento crescente, pagas por último;
   sem data vai pro fim do grupo. Aceita ISO e DD/MM/AAAA. */
function _dcpOrdemVenc(d){
  const s = String(d.vencimento || '').slice(0, 10);
  let v = 99991231;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const b = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) v = Number(m[1] + m[2] + m[3]);
  else if (b) v = Number(b[3] + b[2] + b[1]);
  return (d.pago_em ? 1e12 : 0) + v;
}
/* Linha única do cartão em Contas a Pagar: soma só débitos do campo (sem
   destino automático), exibe o que falta pagar e atualiza a cada baixa. */
function _dcpCartaoResumo(itens){
  if (!itens.length) return null;
  const soma = l => l.reduce((t, d) => t + (Number(d.valor_previsto) || 0), 0);
  const pend = itens.filter(d => !d.pago_em);
  const tudo = !pend.length;
  const vencsPend = pend.map(d => String(d.vencimento || '').slice(0, 10)).filter(Boolean).sort();
  const vencsTodos = itens.map(d => String(d.vencimento || '').slice(0, 10)).filter(Boolean).sort();
  const venc = tudo ? (vencsTodos[vencsTodos.length - 1] || '') : (vencsPend[0] || vencsTodos[vencsTodos.length - 1] || '');
  return {
    id: '__cartao__', descricao: 'Cartão de Crédito', vencimento: venc,
    valor_previsto: tudo ? soma(itens) : soma(pend),
    pago_em: tudo ? (itens.map(d => d.pago_em).sort().pop() || 'x') : '',
    _pendentes: pend.length, _total: itens.length,
  };
}
function _dcpCardCartaoResumo(c){
  const pago = !!c.pago_em;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const vencida = !pago && c.vencimento && new Date(c.vencimento + 'T00:00:00') < hoje;
  const st = pago ? '<span class="text-[9px] font-black text-emerald-500">✔ PAGA</span>'
    : vencida ? '<span class="text-[9px] font-black text-red-400">⚠ VENCIDA</span>'
    : '<span class="text-[9px] font-black text-amber-500">PENDENTE</span>';
  const info = c._pendentes ? ` · ${c._total - c._pendentes}/${c._total} baixados` : '';
  return `<div class="border rounded-2xl px-3 py-2.5 flex items-center gap-2.5 ${pago ? 'opacity-60' : ''}" style="background:rgba(139,92,246,.08);border-color:rgba(139,92,246,.4)">
    <input type="checkbox" ${pago ? 'checked' : ''} onchange="dcpAlternarCartaoTodos(this.checked)" class="w-5 h-5 accent-violet-500 cursor-pointer shrink-0" title="Baixa em todos os débitos do cartão">
    <span class="flex-1 min-w-0">
      <b class="text-[11px] block truncate"><i class="fa-solid fa-credit-card text-violet-400 mr-1"></i>Cartão de Crédito</b>
      <span class="text-[9px] opacity-55 block">venc ${_dcpDataBr(c.vencimento)}${info}</span>
      ${st}
    </span>
    <b class="text-[11px] tabular-nums shrink-0 ${vencida ? 'text-red-400' : ''}">${brl(Number(c.valor_previsto) || 0)}</b>
    <button onclick="dfMudarSub('cartao')" class="w-7 h-7 rounded-lg bg-violet-600/20 text-violet-300 cursor-pointer shrink-0" title="Abrir débitos do cartão"><i class="fa-solid fa-arrow-right text-[9px]"></i></button>
  </div>`;
}
window.dcpAlternarCartaoTodos = async function(pago){
  const alvo = dcpCache.filter(d => d.forma === 'cartao' && !DC_DESTINOS[d.grupo_dre] && (pago ? !d.pago_em : !!d.pago_em));
  let erros = 0;
  for (const d of alvo){
    const r = await api('pagar_despesa_fixa', { id: d.id, pago }, sessao()?.token);
    if (r?.ok) d.pago_em = r.pago_em || '';
    else erros++;
  }
  if (erros) toast(`${erros} débito(s) do cartão não atualizaram.`);
  _dcpRenderCache('conta');
};
function _dcpCard(d, comCartao){
  const pago = !!d.pago_em, vencida = _dcpVencida(d);
  const st = pago ? '<span class="text-[9px] font-black text-emerald-500">✔ PAGA</span>'
    : vencida ? '<span class="text-[9px] font-black text-red-400">⚠ VENCIDA</span>'
    : '<span class="text-[9px] font-black text-amber-500">PENDENTE</span>';
  return `<div class="border rounded-2xl px-3 py-2.5 flex items-center gap-2.5 ${pago ? 'opacity-60' : ''}" style="background:var(--bg-card);border-color:var(--border-color)">
    <input type="checkbox" ${pago ? 'checked' : ''} onchange="dcpMarcarPaga('${d.id}', this.checked)" class="w-5 h-5 accent-emerald-500 cursor-pointer shrink-0">
    <span class="flex-1 min-w-0">
      <b class="text-[11px] block truncate">${d.recorrente ? '<i class="fa-solid fa-rotate text-teal-400 mr-0.5" title="Recorrente"></i>' : ''}${esc(d.descricao)}</b>
      <span class="text-[9px] opacity-55 block">venc ${_dcpDataBr(d.vencimento)}${d.data_compra ? ` · compra ${_dcpDataBr(d.data_compra)}` : ''}${comCartao && d.cartao ? ` · ${esc(d.cartao)}` : ''} · ${esc(d.categoria)}${d.grupo_dre ? ` · <b class="text-sky-400">${esc(d.grupo_dre)}</b>` : ''}${d.semana_lancada ? ` · <b class="text-teal-400">${esc(d.semana_lancada)}</b>` : ''}</span>
      ${st}
    </span>
    <b class="text-[11px] tabular-nums shrink-0 ${vencida ? 'text-red-400' : ''}">${brl(Number(d.valor_previsto) || 0)}</b>
    <button onclick="dcpAbrirForm('${comCartao ? 'cartao' : 'conta'}', '${d.id}')" class="w-7 h-7 rounded-lg bg-sky-600/20 text-sky-400 cursor-pointer shrink-0"><i class="fa-solid fa-pen text-[9px]"></i></button>
    <button onclick="dcpRemover('${d.id}')" class="w-7 h-7 rounded-lg bg-red-600/20 text-red-400 cursor-pointer shrink-0"><i class="fa-solid fa-trash text-[9px]"></i></button>
  </div>`;
}
async function _dcpRenderLista(forma){
  const ehCartao = forma === 'cartao';
  const corpo = el(ehCartao ? 'dct-corpo' : 'dcp-corpo');
  if (!corpo) return;
  const ano = el(ehCartao ? 'dct-ano' : 'dcp-ano')?.value, mes = el(ehCartao ? 'dct-mes' : 'dcp-mes')?.value;
  corpo.innerHTML = '<p class="text-center text-xs py-6 opacity-60"><span class="spin inline-block mr-2"></span>Carregando…</p>';
  dcpCache = await _dcpListar(ano, mes);
  _dcpRenderCache(forma);
}
/* Renderiza Contas/Cartão a partir do cache — usado após cada alteração para
   não repetir a consulta à API a cada clique. */
function _dcpRenderCache(forma){
  const ehCartao = forma === 'cartao';
  const corpo = el(ehCartao ? 'dct-corpo' : 'dcp-corpo');
  if (!corpo) return;
  const lista = dcpCache.filter(d => ehCartao ? d.forma === 'cartao' : (d.forma || 'conta') === 'conta');
  /* Contas: o cartão do campo entra como linha única (sem destino automático —
     esses já saem nas abas de prestação próprias). Ordena por vencimento. */
  const resumoCartao = ehCartao ? null : _dcpCartaoResumo(dcpCache.filter(d => d.forma === 'cartao' && !DC_DESTINOS[d.grupo_dre]));
  const totalLista = resumoCartao ? [...lista, resumoCartao] : lista;
  const pagas = totalLista.filter(d => d.pago_em), pend = totalLista.filter(d => !d.pago_em);
  const soma = l => l.reduce((t, d) => t + (Number(d.valor_previsto) || 0), 0);
  const blocos = ehCartao
    ? _dcGruposDe(lista).map(g => `
        <p class="text-[9px] font-black uppercase tracking-widest text-sky-400 pt-2 flex items-center justify-between"><span><i class="fa-solid fa-folder-open mr-1"></i>${esc(g.nome)}</span><span class="tabular-nums">${brl(g.itens.reduce((t, d) => t + (Number(d.valor_previsto) || 0), 0))}</span></p>
        <div class="space-y-2">${g.itens.map(d => _dcpCard(d, true)).join('')}</div>`).join('')
    : `<div class="space-y-2">${[...lista.map(d => ({ k: _dcpOrdemVenc(d), h: _dcpCard(d, false) })),
        ...(resumoCartao ? [{ k: _dcpOrdemVenc(resumoCartao), h: _dcpCardCartaoResumo(resumoCartao) }] : [])]
        .sort((a, b) => a.k - b.k).map(l => l.h).join('')}</div>`;
  corpo.innerHTML = (totalLista.length
    ? blocos
    : `<p class="text-center text-[11px] py-6 opacity-60">${ehCartao ? 'Nenhum débito de cartão neste mês.' : 'Nenhuma conta a pagar neste mês.'}</p>`)
    + (totalLista.length ? `<p class="text-right text-[10px] font-bold mt-2"><span class="text-emerald-500">Pagas ${brl(soma(pagas))}</span> · <span class="text-amber-500">A pagar ${brl(soma(pend))}</span> · <span class="opacity-60">Total ${brl(soma(totalLista))}</span></p>
      <p class="text-[9px] opacity-50 mt-1">A baixa aqui não lança no financeiro — registre a saída no movimento.</p>` : '');
}
window.dcpCarregar = () => _dcpRenderLista('conta');
window.dctCarregar = () => _dcpRenderLista('cartao');

window.dcpAbrirForm = function(forma, id = null){
  dcpEditId = id;
  const ehCartao = forma === 'cartao';
  const box = el(ehCartao ? 'dct-form' : 'dcp-form');
  const d = id ? dcpCache.find(x => x.id === id) : null;
  const cartoes = [...new Set(dcpCache.filter(x => x.cartao).map(x => x.cartao))];
  box.innerHTML = `<div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:#0d9488">
    <p class="text-[10px] font-bold uppercase tracking-widest" style="color:${ehCartao ? '#a78bfa' : '#2dd4bf'}">${id ? 'Editar' : 'Nova'} ${ehCartao ? 'débito do cartão' : 'conta a pagar'}</p>
    ${ehCartao ? `<div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Cartão</span><input id="dcp-f-cartao" list="dcp-cartoes" value="${esc(d?.cartao || '')}" placeholder="Ex.: Cartão Campo" class="w-full px-2.5 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><datalist id="dcp-cartoes">${cartoes.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>` : ''}
    <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Descrição</span><input id="dcp-f-desc" value="${esc(d?.descricao || '')}" placeholder="${ehCartao ? 'Ex.: Compra supermercado' : 'Ex.: Aluguel, Energia, Fornecedor X'}" class="w-full px-2.5 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
    <div class="grid grid-cols-3 gap-2">
      <div class="col-span-2"><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">${ehCartao ? 'Data' : 'Dia do vencimento'}</span>${ehCartao
        ? `<input id="dcp-f-venc" type="date" value="${esc(String(d?.vencimento || '').slice(0, 10))}" class="w-full px-2.5 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">`
        : `<input id="dcp-f-venc-dia" type="text" inputmode="numeric" maxlength="2" value="${esc(String(d?.vencimento || '').slice(8, 10).replace(/^0/, ''))}" placeholder="Ex.: 18" oninput="this.value=this.value.replace(/\\D/g,'').slice(0,2)" class="w-full px-2.5 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><span class="text-[8px] opacity-55 block mt-0.5">Só o dia — repete igual nos meses seguintes.</span>`}</div>
      <div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Valor</span><input id="dcp-f-valor" inputmode="decimal" value="${d ? (Number(d.valor_previsto) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}" placeholder="0,00" oninput="this.value=_dcpMaskMoeda(this.value)" class="w-full px-2.5 py-2 rounded-lg border text-xs text-right" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></div>
    </div>
    ${ehCartao ? `<div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Tipo de Despesa</span><select id="dcp-f-cat" class="w-full px-2.5 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="">— sem tipo —</option>${IMP_GRUPOS.map(g => `<option value="${esc(g)}" ${g === (d?.grupo_dre || '') ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>` : ''}
    ${!ehCartao ? `<label class="flex items-center gap-2.5 px-2.5 py-2 rounded-lg border cursor-pointer" style="background:var(--bg-surface);border-color:var(--border-color)"><input id="dcp-f-recorrente" type="checkbox" ${d?.recorrente ? 'checked' : ''} class="w-4 h-4 accent-teal-500"><span class="text-[10px] font-bold">Repetir todo mês <span class="opacity-55 font-normal">— volta a aparecer nos meses seguintes</span></span></label>` : ''}
    ${ehCartao ? `<div><span class="text-[9px] font-bold uppercase opacity-60 block mb-1">Semana lançada no movimento</span><select id="dcp-f-semana" class="w-full px-2.5 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="">— ainda não lançada —</option>${['1ª semana', '2ª semana', '3ª semana', '4ª semana', '5ª semana'].map(s => `<option ${s === (d?.semana_lancada || '') ? 'selected' : ''}>${s}</option>`).join('')}</select></div>` : ''}
    <div class="flex gap-2">
      <button onclick="dcpSalvarForm('${forma}')" class="flex-1 py-2.5 rounded-xl ${ehCartao ? 'bg-violet-600' : 'bg-emerald-600'} text-white text-xs font-bold cursor-pointer"><i class="fa-solid fa-floppy-disk mr-1"></i> Salvar</button>
      <button onclick="dcpFecharForm('${forma}')" class="flex-1 py-2.5 rounded-xl bg-slate-600 text-white text-xs font-bold cursor-pointer">Cancelar</button>
    </div>
  </div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

window.dcpFecharForm = function(forma){
  const box = el(forma === 'cartao' ? 'dct-form' : 'dcp-form');
  if (box) box.innerHTML = '';
  dcpEditId = null;
};

/* ============ DESTINO AUTOMÁTICO — tipo de despesa → Prestação/Prebenda ============ */
const DC_DESTINOS = {
  'Convencional': { pc: 'Convencionais' },
  'Missões': { pc: 'Missões' },
  'Auxílio Pastoral': { pc: 'Auxílio Presidencial 5%' },
  'Prebenda Pastoral Pra. Lindjard': { pb: 'lindjard' },
};
async function _dcSincronizarDestinos(itens){
  if (!itens?.length) return;
  const tk = sessao()?.token;
  let pc = {}, pcMudou = false, pbMudou = false, ptLindjard = null;
  try { const r = await api('obter_config_sge', { chave: PC_CHAVE }, tk); pc = r?.valor ? JSON.parse(r.valor) : {}; } catch(e){ pc = {}; }
  pc.saidas = Array.isArray(pc.saidas) ? pc.saidas : [];
  PB.lanc = null; await pbCarregarNuvem();
  const matchEm = d => x => (d.id && x.despesaId === d.id) || (d.import_ref && x.despesaRef === d.import_ref);
  for (const d of itens){
    const dest = DC_DESTINOS[d.grupo_dre] || null;
    const dataBr = _dcpDataBr(d.data_compra || d.vencimento);
    const ix = pc.saidas.findIndex(matchEm(d));
    if (dest?.pc){
      const saida = { id: ix >= 0 ? pc.saidas[ix].id : 'pcimp_' + pbId(),
        despesaId: d.id || '', despesaRef: d.import_ref || '',
        ano: String(d.ano), mes: String(d.mes), grupo: dest.pc,
        data: dataBr, descricao: String(d.descricao || ''), valor: Number(d.valor_previsto) || 0 };
      if (ix >= 0) pc.saidas[ix] = { ...pc.saidas[ix], ...saida };
      else pc.saidas.push(saida);
      pcMudou = true;
    } else if (ix >= 0){ pc.saidas.splice(ix, 1); pcMudou = true; }
    const jx = (PB.lanc || []).findIndex(matchEm(d));
    if (dest?.pb){
      if (ptLindjard === null){
        const pts = await pbCarregarPastores();
        ptLindjard = (pts || []).find(pt => /lindjard/i.test(pt.nome)) || false;
      }
      if (ptLindjard){
        const lanc = { id: jx >= 0 ? PB.lanc[jx].id : pbId(),
          despesaId: d.id || '', despesaRef: d.import_ref || '',
          ano: String(d.ano), mes: String(d.mes), pastorId: ptLindjard.id,
          tipo: 'S', semana: '', descricao: String(d.descricao || ''),
          valor: pbRd(d.valor_previsto), auto: false, grupo: '', data: dataBr };
        if (jx >= 0) PB.lanc[jx] = { ...PB.lanc[jx], ...lanc };
        else PB.lanc.push(lanc);
        pbMudou = true;
      } else toast('Pra. Lindjard não encontrada na lista de pastores — verifique o cadastro.');
    } else if (jx >= 0){ PB.lanc.splice(jx, 1); pbMudou = true; }
  }
  if (pcMudou){
    try { await api('salvar_config_sge', { chave: PC_CHAVE, valor: JSON.stringify({ saidas: pc.saidas, recibos: pc.recibos || {} }) }, tk); } catch(e){}
    if (Array.isArray(PC.saidas)) PC.saidas = pc.saidas;
  }
  if (pbMudou) await pbGravarNuvem();
}

/* Máscara de moeda estilo centavos: dígitos preenchem da direita — "162100"
   vira "1.621,00" (mesmo padrão do desktop SGE_MASCARAS.moeda). */
function _dcpMaskMoeda(v){
  const d = String(v || '').replace(/\D/g, '').slice(0, 12);
  if (!d) return '';
  return (parseInt(d, 10) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/* Escopo ao editar conta recorrente: 'somente' | 'proximos' | 'todas' | null. */
function _dcpEscolherEscopo(){
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'fixed inset-0 z-[95] flex items-end justify-center bg-slate-950/75';
    ov.innerHTML = `<div class="w-full max-w-md rounded-t-3xl p-5 pb-8 space-y-3" style="background:var(--bg-card);border:1px solid var(--border-color)">
      <h3 class="font-bold text-sm">Conta recorrente</h3>
      <p class="text-[11px] opacity-70">Aplicar a alteração em:</p>
      <div class="space-y-2">
        <button data-e="somente" class="w-full py-3 rounded-xl bg-emerald-600 text-white text-xs font-bold">Somente este mês</button>
        <button data-e="proximos" class="w-full py-3 rounded-xl bg-teal-600 text-white text-xs font-bold">Este mês e os próximos</button>
        <button data-e="todas" class="w-full py-3 rounded-xl bg-sky-600 text-white text-xs font-bold">Todos os meses</button>
        <button data-e="" class="w-full py-2.5 rounded-xl bg-slate-600 text-white text-xs font-bold">Cancelar</button>
      </div></div>`;
    const fechar = v => { ov.remove(); resolve(v || null); };
    ov.querySelectorAll('button').forEach(b => b.onclick = () => fechar(b.dataset.e));
    ov.addEventListener('click', e => { if (e.target === ov) fechar(null); });
    document.body.appendChild(ov);
  });
}

window.dcpSalvarForm = async function(forma){
  const ehCartao = forma === 'cartao';
  const descricao = el('dcp-f-desc')?.value.trim();
  if (!descricao) { toast('Informe a descrição.'); return; }
  const valor = parseFloat(String(el('dcp-f-valor')?.value || '0').replace(/\./g, '').replace(',', '.')) || 0;
  const ant = dcpEditId ? dcpCache.find(x => x.id === dcpEditId) : null;
  /* Contas: vencimento é só o DIA — a data se compõe com o mês/ano da tela. */
  const anoSel = el(ehCartao ? 'dct-ano' : 'dcp-ano')?.value;
  const mesSel = el(ehCartao ? 'dct-mes' : 'dcp-mes')?.value;
  let vencimento = el('dcp-f-venc')?.value || '';
  if (!ehCartao) {
    const dia = Math.min(31, Math.max(1, parseInt(el('dcp-f-venc-dia')?.value || '0', 10) || 0));
    const mi = (typeof MESES_ORD !== 'undefined' ? MESES_ORD.indexOf(mesSel) : -1) + 1;
    vencimento = dia && mi ? `${anoSel}-${String(mi).padStart(2, '0')}-${String(dia).padStart(2, '0')}` : '';
  }
  /* Edição de conta recorrente: pergunta o alcance da alteração. */
  if (ant?.recorrente && !ehCartao) {
    const escopo = await _dcpEscolherEscopo();
    if (escopo === null) return;
    const recNovo = !!el('dcp-f-recorrente')?.checked;
    const r2 = await api('atualizar_despesa_escopo', {
      id: dcpEditId, escopo, descricao,
      categoria: ant?.categoria || 'Operacional', valor_previsto: valor,
      vencimento, forma: 'conta', cartao: '', recorrente: recNovo,
      grupo_dre: ant?.grupo_dre || '', ja_lancada_financeiro: !!ant?.ja_lancada_financeiro,
    }, sessao()?.token);
    if (!r2?.ok) { toast(r2?.erro || 'Falha ao salvar.'); return; }
    _dcSincronizarDestinos([{ id: dcpEditId, ano: anoSel, mes: mesSel, descricao,
      valor_previsto: valor, grupo_dre: ant?.grupo_dre || '',
      data_compra: ant?.data_compra || '', vencimento, import_ref: ant?.import_ref || '' }]);
    dcpEditId = null;
    el('dcp-form').innerHTML = '';
    _dcpRenderLista(forma);
    return;
  }
  const body = {
    id: dcpEditId || undefined,
    ano: anoSel,
    mes: mesSel,
    descricao,
    categoria: ehCartao ? 'Cartão de Crédito' : (ant?.categoria || 'Operacional'),
    valor_previsto: valor,
    ja_lancada_financeiro: !!ant?.ja_lancada_financeiro,
    vencimento,
    forma: ehCartao ? 'cartao' : 'conta',
    cartao: el('dcp-f-cartao')?.value.trim() || '',
    recorrente: ehCartao ? !!ant?.recorrente : !!el('dcp-f-recorrente')?.checked,
    grupo_dre: ehCartao ? (el('dcp-f-cat')?.value || '') : (ant?.grupo_dre || ''),
    semana_lancada: ehCartao ? (el('dcp-f-semana')?.value || '') : (ant?.semana_lancada || ''),
    data_compra: ant?.data_compra || '',
  };
  const r = await api('salvar_despesa_fixa', body, sessao()?.token);
  if (!r?.ok) { toast(r?.erro || 'Falha ao salvar.'); return; }
  _dcSincronizarDestinos([{ id: dcpEditId || r.id || '', ano: body.ano, mes: body.mes,
    descricao, valor_previsto: valor, grupo_dre: body.grupo_dre,
    data_compra: body.data_compra, vencimento: body.vencimento,
    import_ref: ant?.import_ref || '' }]);
  /* Upsert no cache local — evita reconsultar a API só pra refletir o save. */
  const item = { ...(ant || {}), ...body, id: dcpEditId || r.id || '',
    quitacao: ant?.quitacao || {}, pago_em: ant?.pago_em || '',
    import_ref: ant?.import_ref || '', criado_em: ant?.criado_em || '' };
  const ix = dcpCache.findIndex(x => x.id === item.id);
  if (ix >= 0) dcpCache[ix] = item; else dcpCache.push(item);
  dcpEditId = null;
  el(ehCartao ? 'dct-form' : 'dcp-form').innerHTML = '';
  _dcpRenderCache(forma);
};

window.dcpMarcarPaga = async function(id, pago){
  const r = await api('pagar_despesa_fixa', { id, pago }, sessao()?.token);
  if (!r?.ok) { toast(r?.erro || 'Falha ao registrar baixa.'); return; }
  const d = dcpCache.find(x => x.id === id);
  if (d) d.pago_em = r.pago_em || '';
  _dcpRenderCache(DF.sub === 'cartao' ? 'cartao' : 'conta');
};

window.dcpRemover = async function(id){
  const d = dcpCache.find(x => x.id === id);
  if (!confirm(`Remover "${d?.descricao || 'esta conta'}"?`)) return;
  const r = await api('excluir_despesa_fixa', { id }, sessao()?.token);
  if (!r?.ok) { toast(r?.erro || 'Falha ao remover.'); return; }
  _dcSincronizarDestinos([{ ...d, grupo_dre: '' }]);
  dcpCache = dcpCache.filter(x => x.id !== id);
  _dcpRenderCache(DF.sub === 'cartao' ? 'cartao' : 'conta');
};

window.dcpWhats = async function(forma){
  const ehCartao = forma === 'cartao';
  const ano = el(ehCartao ? 'dct-ano' : 'dcp-ano')?.value, mes = el(ehCartao ? 'dct-mes' : 'dcp-mes')?.value;
  const cache = await _dcpListar(ano, mes);
  const lista = cache.filter(d => ehCartao ? d.forma === 'cartao' : (d.forma || 'conta') === 'conta');
  const resumoCartao = ehCartao ? null : _dcpCartaoResumo(cache.filter(d => d.forma === 'cartao' && !DC_DESTINOS[d.grupo_dre]));
  const totalLista = resumoCartao ? [...lista, resumoCartao] : lista;
  if (!totalLista.length) { toast('Nada para resumir neste período.'); return; }
  const pagas = totalLista.filter(d => d.pago_em), pend = totalLista.filter(d => !d.pago_em);
  const soma = l => l.reduce((t, d) => t + (Number(d.valor_previsto) || 0), 0);
  const linha = d => `▪️ ${_dcpDataBr(d.vencimento)} ${ehCartao && d.cartao ? `[${d.cartao}] ` : ''}${d.descricao} — *${brl(Number(d.valor_previsto) || 0)}*`;
  const L = [`📋 *${ehCartao ? 'CARTÃO DE CRÉDITO' : 'CONTAS A PAGAR'} — ${String(mes).toUpperCase()}/${ano}*`, '⛪ AD Brasil · Campo de Rorainópolis', ''];
  L.push(`✅ *Pagas:* ${brl(soma(pagas))} (${pagas.length})`, ...pagas.map(linha), '');
  L.push(`⏳ *A pagar:* ${brl(soma(pend))} (${pend.length})`, ...pend.map(linha), '');
  L.push(`💰 *Total: ${brl(soma(totalLista))}*`);
  const txt = L.join('\n');
  try { await navigator.clipboard.writeText(txt); toast('Resumo copiado — cole no WhatsApp.'); }
  catch(e){ prompt('Copie o resumo:', txt); }
};

/* ============ RELATÓRIOS DE DESPESAS — modelo do campo (uma página por grupo) ============ */
function _dcGruposDe(lista){
  const grupos = IMP_GRUPOS
    .map(nome => ({ nome, itens: lista.filter(d => d.grupo_dre === nome) }))
    .filter(g => g.itens.length);
  const sem = lista.filter(d => !d.grupo_dre || !IMP_GRUPOS.includes(d.grupo_dre));
  if (sem.length) grupos.push({ nome: 'Despesas Diversas', itens: sem });
  return grupos;
}

const _dcSemanaPadrao = itens => {
  const freq = {};
  itens.forEach(d => { const s = String(d.semana_lancada || '').trim(); if (s) freq[s] = (freq[s] || 0) + 1; });
  const melhor = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
  return melhor ? melhor[0].replace(/semana$/i, 'Semana') : '___ª Semana';
};

/* Página do relatório — modelo aprovado (clássico, igual ao desktop). */
const _DC_ASSINATURA = `<div style="text-align:center;margin-top:46px;font-size:12.5px;line-height:1.7">
  <p style="border-top:1px solid #111;width:72%;margin:0 auto 4px"></p>
  <p style="font-weight:800;margin:0">CARLOS DANIEL ALMEIDA DE ALENCAR</p>
  <p style="margin:0">Gestor Financeiro – AD Brasil Campo Rorainópolis</p>
  <p style="margin-top:12px;font-weight:700">CONTADOR – CRC-RR 002134/O</p>
</div>`;
const _DC_RODAPE = `<div style="position:absolute;bottom:14px;left:0;right:0;text-align:center">
  <p style="font-size:10px;font-weight:800;letter-spacing:1px;margin:0">AD BRASIL — SEDE RORAINÓPOLIS</p>
  <p style="font-size:9.5px;margin:0">Rua Pastor Manoel Batista, nº 102 – Centro</p>
</div>`;

function _dcPaginaConta(g, mesExt, ano, timbSrc){
  const total = g.itens.reduce((t, d) => t + (Number(d.valor_previsto) || 0), 0);
  const base = `class="dc-page" style="position:relative;background:#fff;color:#111;padding:22px 20px 90px;max-width:600px;min-height:760px;margin:0 auto 14px;box-shadow:0 6px 24px rgba(0,0,0,.45)"`;
  const td = 'border:1px solid #9ca3af;padding:6px 7px;font-size:12px';
  const th = 'border:1px solid #9ca3af;padding:6px;font-size:10.5px';
  const topo = `<img src="${timbSrc}" alt="AD Brasil" style="display:block;width:100%;height:auto;margin:0 auto" onerror="this.style.display='none'">
    <p style="text-align:center;font-weight:800;font-size:16px;margin:34px 0 3px;letter-spacing:.5px">RELATÓRIO DE DESPESAS</p>
    <p style="text-align:center;font-weight:700;font-size:13.5px;margin:0 0 12px">Cartão de Crédito</p>
    <p style="font-size:12.5px;text-align:justify;line-height:1.6;margin:0 0 10px">Declaro para fins de prestação de contas junto a Tesouraria de AD Brasil – Rorainópolis, localizado a Rua Pastor Manoel Batista, 102 – Centro, Rorainópolis – RR, CEP: 69.373-000, que foi realizado o pagamento referente a <b>${esc(g.nome)}</b>, pelo cartão de crédito da igreja, de acordo com o histórico da fatura de ${esc(mesExt)} abaixo. O movimento foi registrado no fechamento financeiro da ${esc(g.semana ? g.semana.replace(/semana$/i, 'Semana') : _dcSemanaPadrao(g.itens))} ${esc(mesExt)} de ${esc(String(ano))}.</p>
    <p style="font-size:12.5px;text-align:right;margin:0 0 16px">Rorainópolis – RR, ${_pcDataExtenso(new Date().toISOString().slice(0, 10))}</p>`;
  const tabela = `<table style="width:100%;border-collapse:collapse">
    <tr style="background:#e5e7eb"><td colspan="4" style="${td};text-align:center;font-weight:800;font-size:13px">${esc(g.nome)}</td></tr>
    <tr style="background:#f3f4f6"><th style="${th};text-align:center">Data</th><th style="${th};text-align:left">Descrição</th><th style="${th};text-align:left">Cartão</th><th style="${th};text-align:right">Valor</th></tr>
    ${g.itens.map(d => `<tr><td style="${td};text-align:center;white-space:nowrap">${_dcpDataBr(d.data_compra || d.vencimento)}</td><td style="${td}">${esc(d.descricao)}</td><td style="${td};font-size:11px">${esc(d.cartao || '—')}</td><td style="${td};text-align:right;white-space:nowrap">${brl(Number(d.valor_previsto) || 0)}</td></tr>`).join('')}
    <tr style="background:#f9fafb"><td colspan="3" style="${td};font-weight:800;text-align:right">Total</td><td style="${td};text-align:right;font-weight:800">${brl(total)}</td></tr>
  </table>`;
  return `<div ${base}>${topo}${tabela}${_DC_ASSINATURA}${_DC_RODAPE}</div>`;
}

/* Agrupa pela conta de despesa (estabelecimento normalizado) — uma página
   por conta pra arquivar fisicamente em pastas diferentes. */
const _dcChave = d => {
  const c = _impChaveEstab(d.descricao || '');
  return c || String(d.descricao || 'DESPESA').toUpperCase();
};
const _dcContasDe = itens => {
  const mapa = {};
  itens.forEach(d => {
    const k = _dcChave(d), s = String(d.semana_lancada || '').trim();
    const gk = `${k}|${s}`;
    (mapa[gk] = mapa[gk] || { nome: k, semana: s, itens: [] }).itens.push(d);
  });
  return Object.values(mapa).sort((a, b) => a.nome.localeCompare(b.nome) || a.semana.localeCompare(b.semana));
};

let _dcSelItens = [], _dcSelMes = '', _dcSelAno = '';
window.dctRelatorio = async function(grupoFiltro){
  const ano = el('dct-ano')?.value, mes = el('dct-mes')?.value;
  const lista = ((dcpCache.length ? dcpCache : await _dcpListar(ano, mes)) || [])
    .filter(d => d.forma === 'cartao' && !DC_DESTINOS[d.grupo_dre]
      && (!grupoFiltro || d.grupo_dre === grupoFiltro));
  if (!lista.length){ toast(grupoFiltro ? `Nenhum débito em "${grupoFiltro}" neste mês.` : 'Nenhum débito de cartão neste mês.'); return; }
  _dcSelItens = lista; _dcSelMes = String(mes || ''); _dcSelAno = String(ano || '');
  let ov = el('dc-sel-overlay');
  if (ov) ov.remove();
  ov = document.createElement('div'); ov.id = 'dc-sel-overlay';
  const semOps = d => ['', '1ª semana', '2ª semana', '3ª semana', '4ª semana', '5ª semana']
    .map(s => `<option value="${s}" ${s === (d.semana_lancada || '') ? 'selected' : ''}>${s || 'sem semana'}</option>`).join('');
  const linha = (d, i) => `<div class="flex items-center gap-2 px-3 py-2.5 rounded-xl border" style="background:var(--bg-input);border-color:var(--border-color)">
    <label class="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
      <input type="checkbox" data-dcsel="${i}" checked class="w-5 h-5 accent-amber-500 cursor-pointer shrink-0">
      <span class="flex-1 min-w-0"><b class="text-[11px] block truncate" style="color:var(--text-main)">${esc(d.descricao)}</b>
      <span class="text-[9px] opacity-55">${_dcpDataBr(d.data_compra || d.vencimento)} · ${esc(d.cartao || '—')}${d.grupo_dre ? ` · ${esc(d.grupo_dre)}` : ''}</span></span>
      <b class="text-[11px] tabular-nums shrink-0" style="color:var(--text-main)">${brl(Number(d.valor_previsto) || 0)}</b>
    </label>
    <select data-dcsem="${i}" onchange="dctSalvarSemanaItem(${i}, this.value)" class="shrink-0 rounded-lg border px-1.5 py-1.5 text-[10px] font-bold" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${semOps(d)}</select>
  </div>`;
  ov.innerHTML = `<div style="min-height:100%;display:flex;flex-direction:column;max-width:640px;margin:0 auto">
    <div style="position:sticky;top:8px;z-index:5;background:#111827f2;backdrop-filter:blur(8px);border:1px solid #374151;border-radius:14px;padding:9px 12px;display:flex;align-items:center;gap:10px;margin-bottom:10px">
      <div style="flex:1;min-width:0">
        <p style="font-weight:700;font-size:13px;color:#f9fafb">Relatório de despesas ${grupoFiltro ? '— ' + esc(grupoFiltro) : ''}</p>
        <p style="font-size:10px;color:#9ca3af">Marque as despesas e ajuste a semana — cada conta + semana sai numa página</p>
      </div>
      <button onclick="document.getElementById('dc-sel-overlay').remove()" style="width:30px;height:30px;border-radius:8px;border:1px solid #4b5563;background:#1f2937;color:#9ca3af;cursor:pointer;font-size:13px">✕</button>
    </div>
    <label style="display:flex;align-items:center;gap:8px;padding:4px 6px 8px;font-size:11px;color:#d1d5db;cursor:pointer">
      <input type="checkbox" checked onchange="document.querySelectorAll('[data-dcsel]').forEach(c => c.checked = this.checked)" style="width:18px;height:18px;accent-color:#f59e0b"> <b>Todas (${lista.length})</b>
    </label>
    <div style="display:flex;gap:6px;padding:0 6px 10px">
      <select id="dc-sel-sem-lote" style="flex:1;border-radius:8px;border:1px solid #374151;background:#1f2937;color:#f9fafb;padding:8px;font-size:11px;font-weight:700"><option value="">Semana das marcadas…</option><option>1ª semana</option><option>2ª semana</option><option>3ª semana</option><option>4ª semana</option><option>5ª semana</option></select>
      <button onclick="dctAplicarSemanaLote()" style="padding:8px 14px;border-radius:8px;border:none;background:#0f766e;color:#fff;font-weight:700;font-size:11px;cursor:pointer">Aplicar</button>
    </div>
    <div style="display:flex;flex-direction:column;gap:6px">${lista.map(linha).join('')}</div>
    <div style="position:sticky;bottom:0;z-index:5;margin-top:12px;background:#111827f2;backdrop-filter:blur(8px);border:1px solid #374151;border-radius:14px;padding:10px 12px">
      <div style="display:flex;gap:8px">
        <button onclick="dctGerarSelecionadas()" style="flex:1;padding:11px;border-radius:10px;border:none;background:#b45309;color:#fff;font-weight:700;font-size:12px;cursor:pointer"><i class="fa-solid fa-print mr-1"></i>Gerar relatório</button>
        <button onclick="document.getElementById('dc-sel-overlay').remove()" style="width:44px;padding:11px;border-radius:10px;border:none;background:#374151;color:#fff;font-weight:700;font-size:12px;cursor:pointer" title="Fechar">✕</button>
      </div>
    </div>
  </div>`;
  ov.style.cssText = 'position:fixed;inset:0;z-index:80;overflow-y:auto;background:rgba(15,23,42,.96);padding:10px 10px calc(10px + env(safe-area-inset-bottom))';
  document.body.appendChild(ov);
};

/* Grava a semana de uma despesa no banco — feedback imediato. */
async function _dcGravarSemana(d, sem){
  const r = await api('salvar_despesa_fixa', { ...d, semana_lancada: sem }, sessao()?.token);
  if (r?.ok){ d.semana_lancada = sem; return true; }
  toast(`Semana de "${d.descricao}" não gravada.`);
  return false;
}
window.dctSalvarSemanaItem = async function(i, sem){
  const d = _dcSelItens[i];
  if (!d) return;
  if (await _dcGravarSemana(d, sem)) toast(`${sem || 'Semana removida'} — ${d.descricao}`);
};

/* Aplica uma semana a todas as despesas marcadas — já grava no banco. */
window.dctAplicarSemanaLote = async function(){
  const sem = el('dc-sel-sem-lote')?.value || '';
  if (!sem){ toast('Escolha a semana no campo ao lado.'); return; }
  let n = 0, erros = 0;
  for (const c of document.querySelectorAll('[data-dcsel]:checked')){
    const i = Number(c.dataset.dcsel);
    const s = document.querySelector(`[data-dcsem="${i}"]`);
    if (s) s.value = sem;
    const d = _dcSelItens[i];
    if (d && sem !== (d.semana_lancada || '') && !(await _dcGravarSemana(d, sem))) erros++; else n++;
  }
  if (!n && !erros){ toast('Marque as despesas primeiro.'); return; }
  toast(erros ? `${sem} gravada em ${n} despesa(s); ${erros} falharam.` : `${sem} gravada em ${n} despesa(s).`);
};

let _dcDocContas = [], _dcDocMesExt = '', _dcDocAno = '', _dcDocTimb = '';
function _dcRenderDoc(){
  const box = el('dc-rel-doc');
  if (box) box.innerHTML = _dcDocContas.map(g => _dcPaginaConta(g, _dcDocMesExt, _dcDocAno, _dcDocTimb)).join('');
}

window.dctGerarSelecionadas = async function(){
  const marcadas = [...document.querySelectorAll('[data-dcsel]:checked')].map(c => _dcSelItens[Number(c.dataset.dcsel)]);
  if (!marcadas.length){ toast('Marque ao menos uma despesa.'); return; }
  /* Rede de segurança: semanas normalmente já foram gravadas no
     onchange/em lote; aqui só sobra o que falhou antes. */
  for (const c of document.querySelectorAll('[data-dcsem]')){
    const d = _dcSelItens[Number(c.dataset.dcsem)];
    if (d && (c.value || '') !== (d.semana_lancada || '')) await _dcGravarSemana(d, c.value || '');
  }
  el('dc-sel-overlay')?.remove();
  _dcDocMesExt = _dcSelMes.toLowerCase();
  _dcDocAno = _dcSelAno;
  _dcDocContas = _dcContasDe(marcadas);
  /* Timbrado embutido em data URI — imprime mesmo se o path falhar. */
  _dcDocTimb = (await rcmImgData('icons/cabecalho_ad_brasil.png'))?.data || 'icons/cabecalho_ad_brasil.png';
  let ov = el('dc-rel-overlay');
  if (!ov){ ov = document.createElement('div'); ov.id = 'dc-rel-overlay'; document.body.appendChild(ov); }
  ov.innerHTML = `
    <style>@media print{ @page{size:A4;margin:12mm} body *{visibility:hidden!important} #dc-rel-doc, #dc-rel-doc *{visibility:visible!important} #dc-rel-doc{position:absolute!important;left:0;top:0;width:100%} .dc-page{page-break-after:always;break-after:page} .dc-page:last-child{page-break-after:auto} }</style>
    <div style="position:sticky;top:8px;z-index:5;max-width:640px;margin:0 auto 10px;background:#111827f2;backdrop-filter:blur(8px);border:1px solid #374151;border-radius:14px;padding:9px 12px">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
        <div style="flex:1;min-width:0">
          <p style="font-weight:700;font-size:13px;color:#f9fafb">Relatório de Despesas — ${esc(_dcSelMes)}/${esc(_dcSelAno)}</p>
          <p style="font-size:10px;color:#9ca3af">${_dcDocContas.length} página(s), uma por conta de despesa</p>
        </div>
        <button onclick="document.getElementById('dc-rel-overlay').remove()" style="width:30px;height:30px;border-radius:8px;border:1px solid #4b5563;background:#1f2937;color:#9ca3af;cursor:pointer;font-size:13px">✕</button>
      </div>
    </div>
    <div id="dc-rel-doc" style="font-family:Arial,sans-serif"></div>
    <div style="position:sticky;bottom:0;z-index:5;max-width:640px;margin:10px auto 0;background:#111827f2;backdrop-filter:blur(8px);border:1px solid #374151;border-radius:14px;padding:10px 12px">
      <div style="display:flex;gap:8px">
        <button onclick="window.print()" style="flex:1;padding:11px;border-radius:10px;border:none;background:#b45309;color:#fff;font-weight:700;font-size:12px;cursor:pointer"><i class="fa-solid fa-print mr-1"></i>Imprimir / PDF</button>
        <button onclick="document.getElementById('dc-rel-overlay').remove()" style="width:44px;padding:11px;border-radius:10px;border:none;background:#374151;color:#fff;font-weight:700;font-size:12px;cursor:pointer" title="Fechar">✕</button>
      </div>
    </div>`;
  ov.style.cssText = 'position:fixed;inset:0;z-index:80;overflow-y:auto;background:rgba(15,23,42,.92);padding:10px 10px calc(10px + env(safe-area-inset-bottom))';
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
  _dcRenderDoc();
};

/* ============ IMPORTAÇÃO DE FATURA — Banco do Brasil / Ourocard (.txt) ============ */
let impItens = [];
let impMapaGrupos = {};

/* Grupos oficiais da DRE escolhidos pelo gestor para classificar débitos do cartão. */
const IMP_GRUPOS = [
  'Telefone e Internet', 'Material de Expediente', 'Material de Limpeza',
  'INSS, Taxas e Impostos Diversos', 'Combustivel e Lubrificantes',
  'Manutenção de Veículo', 'Frete ou Aluguel de Veiculo', 'Passagens',
  'Hospedagem', 'Alimentação para Eventos', 'Lanche EBD ou Santa Ceia',
  'Material de Som', 'Divulgação de Eventos, Propaganda e Rádio',
  'Medicação', 'Presentes', 'Vestuário ou Ornamentação',
  'Construção, Reforma ou Ampliação', 'Materiais de Bens Duráveis ou Utensílios',
  'Convencional', 'Missões', 'Auxílio Pastoral', 'Prebenda Pastoral Pra. Lindjard',
];
const IMP_MAPA_CHAVE = 'sge_mapa_grupo_estab';
const _impChaveEstab = d => String(d || '')
  .replace(/PARC\s*\d{1,2}\s*\/\s*\d{1,2}/ig, '')
  .replace(/\b\d{1,2}\s*\/\s*\d{1,2}\s*$/, '')
  .replace(/\s+(BR|CA|US|PT|GB|ES|FR|DE|IT|AR|CL|PY|UY|MX|JP|CN)$/i, '')
  .replace(/\s+/g, ' ').trim().toUpperCase();

function _impValor(t){ return parseFloat(String(t).replace(/\./g, '').replace(',', '.')) || 0; }

function _impParseFatura(texto, nomeArq){
  const fat = { fatura: nomeArq, cartaoMask: '', modalidade: '', vencimento: '', total: 0, itens: [] };
  const mNum = texto.match(/Nr\.Cart[aã]o\s*:\s*([\d.*]+)/);
  if (mNum) fat.cartaoMask = mNum[1].replace(/\D/g, '').slice(-4);
  const mMod = texto.match(/Modalidade\s*:\s*(.+)/);
  if (mMod) fat.modalidade = mMod[1].trim().replace(/\s+/g, ' ').replace(/\s*-\s*$/, '');
  const mVenc = texto.match(/Vencimento\s*:\s*(\d{2})\.(\d{2})\.(\d{4})/);
  if (mVenc) fat.vencimento = `${mVenc[3]}-${mVenc[2]}-${mVenc[1]}`;
  const mTot = texto.match(/Total da fatura\s*:\s*R\$\s*([\d.]+,\d{2})/);
  if (mTot) fat.total = _impValor(mTot[1]);
  const ini = texto.indexOf('DEMONSTRATIVO');
  const fim = texto.indexOf('RESUMO EM REAL');
  const corpo = texto.slice(ini >= 0 ? ini : 0, fim > ini ? fim : texto.length);
  let secao = '';
  corpo.split(/\r?\n/).forEach(ln => {
    const l = ln.replace(/\s+$/, '');
    if (!l.trim()) return;
    const m = l.match(/^\s*(\d{2})\.(\d{2})\.(\d{4})(.*)$/);
    if (m){
      const resto = m[4];
      const vals = resto.match(/(-?[\d.]+,\d{2})\s+(-?[\d.]+,\d{2})\s*$/);
      if (!vals) return;
      const valor = _impValor(vals[1]);
      if (valor <= 0) return;
      let desc = resto.slice(0, resto.lastIndexOf(vals[1])).replace(/\s+[A-Z]{2}$/, '').replace(/(.{6,})BR$/, '$1').replace(/\s+/g, ' ').trim();
      if (!desc) return;
      const mp = desc.match(/PARC\s*(\d{2})\s*\/\s*(\d{2})/i) || desc.match(/\b(\d{2})\/(\d{2})\s*$/);
      const parc = mp ? [parseInt(mp[1], 10), parseInt(mp[2], 10)] : null;
      fat.itens.push({ data: `${m[3]}-${m[2]}-${m[1]}`, descricao: desc, valor, secao, parc });
      return;
    }
    const t = l.trim();
    if (/^[-=\s]+$/.test(t) || /^\d+\s*-/.test(t) || /^SubTotal/i.test(t) || /^Total\b/i.test(t)
      || /^\*\*\*/.test(t) || /Cota[cç][aã]o do D[oó]lar/i.test(t) || /^Data\s/i.test(t)
      || /^SALDO FATURA/i.test(t)) return;
    secao = t;
  });
  return fat;
}

function _impRef(cartaoNome, it, parcOverride){
  const p = parcOverride || it.parc;
  const desc = it.descricao.replace(/PARC\s*\d{2}\s*\/\s*\d{2}/i, '')
    .replace(/\b\d{2}\/\d{2}\s*$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
  return `fat|${cartaoNome}|${it.data}|${desc}|${it.valor.toFixed(2)}|${p ? p.join('/') : '-'}`;
}
function _impMesAlvo(ano, mesNome, offset){
  const MESES = SGEG.MESES_G || [];
  const i = MESES.indexOf(mesNome) + offset;
  return { ano: String(Number(ano) + Math.floor(i / 12)), mes: MESES[((i % 12) + 12) % 12] };
}
function _impDiaNoMes(dataIso, ano, mesNome){
  if (!dataIso) return '';
  const dia = Number(String(dataIso).slice(8, 10));
  const mi = (SGEG.MESES_G || []).indexOf(mesNome) + 1;
  const ultimo = new Date(Number(ano), mi, 0).getDate();
  return `${ano}-${String(mi).padStart(2, '0')}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}
/* Débito de cartão vence na fatura — sempre dia 18 da competência. */
function _impVenc(ano, mesNome){
  const mi = (SGEG.MESES_G || []).indexOf(mesNome) + 1;
  return `${ano}-${String(mi).padStart(2, '0')}-18`;
}

window.dctImportar = function(){
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.txt,.csv,.ofx,text/plain'; inp.multiple = true;
  // iOS/Safari: o input precisa estar no DOM para o seletor de arquivos abrir.
  inp.style.position = 'fixed'; inp.style.left = '-9999px'; inp.style.opacity = '0';
  document.body.appendChild(inp);
  inp.onchange = () => { dctLerArquivos(inp.files); setTimeout(() => inp.remove(), 500); };
  inp.click();
};

window.dctLerArquivos = async function(files){
  if (!files?.length) return;
  let faturas = [];
  try {
    for (const f of files){
      const buf = await f.arrayBuffer();
      let texto;
      try { texto = new TextDecoder('iso-8859-1').decode(buf); }
      catch(e){ texto = new TextDecoder('utf-8').decode(buf); }
      const fat = _impParseFatura(texto, f.name);
      if (fat.itens.length) faturas.push(fat);
    }
    if (!faturas.length){ toast('Nenhum lançamento reconhecido nos arquivos.'); return; }
  } catch(e){ toast('Falha ao ler o arquivo: ' + (e.message || e)); return; }
  let refs = new Set();
  try { refs = new Set((await api('listar_import_refs', {}, sessao()?.token))?.refs || []); }
  catch(e){ /* API antiga sem a action — importa sem dedupe remoto */ }
  try {
    const rm = await api('obter_config_sge', { chave: IMP_MAPA_CHAVE }, sessao()?.token);
    impMapaGrupos = rm?.valor ? JSON.parse(rm.valor) : {};
  } catch(e){ impMapaGrupos = {}; }
  impItens = [];
  faturas.forEach(fat => {
    const cartaoNome = fat.modalidade || `Cartão final ${fat.cartaoMask || '????'}`;
    fat.itens.forEach(it => {
      it.cartaoNome = cartaoNome; it.faturaNome = fat.fatura;
      it.ref = _impRef(cartaoNome, it);
      it.duplicado = refs.has(it.ref);
      it.marcado = !it.duplicado && it.secao !== 'Pagamentos/Créditos';
      it.grupo = impMapaGrupos[_impChaveEstab(it.descricao)] || '';
      impItens.push(it);
    });
  });
  dcpImpRender(faturas);
};

function dcpImpRender(faturas){
  const box = el('dct-form');
  let secaoAtual = '';
  box.innerHTML = `<div class="border rounded-2xl p-3 space-y-2" style="background:var(--bg-card);border-color:#0284c7">
    <p class="text-[10px] font-bold uppercase tracking-widest" style="color:#38bdf8"><i class="fa-solid fa-file-import mr-1"></i>Importar fatura — marque o que é do campo</p>
    <p class="text-[9px] opacity-60">${faturas.length} fatura(s) · ${impItens.length} lançamento(s) · parcelas futuras caem nos próximos meses</p>
    <label class="flex items-center gap-2 text-[10px]"><span class="font-bold opacity-70">Cartão:</span><input id="imp-cartao-nome" value="${esc(faturas[0].modalidade || '')}" class="flex-1 px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></label>
    <div class="space-y-1.5 max-h-72 overflow-y-auto">
      ${impItens.map((it, i) => {
        let cab = '';
        const rot = `${it.faturaNome} — ${it.secao || 'Lançamentos'}`;
        if (rot !== secaoAtual){ secaoAtual = rot; cab = `<p class="text-[8px] font-black uppercase tracking-widest opacity-50 pt-1.5">${esc(rot)}</p>`; }
        const parc = it.parc ? `<span class="px-1 rounded text-[8px] font-bold bg-amber-600/20 text-amber-300">P${it.parc[0]}/${it.parc[1]}</span> ` : '';
        const dup = it.duplicado ? '<span class="text-[8px] font-black text-emerald-500">IMPORTADO</span>' : '';
        const selG = it.duplicado ? '' : `<select onclick="event.preventDefault();event.stopPropagation()" onchange="impItens[${i}].grupo=this.value" class="shrink-0 max-w-[120px] px-1 py-1 rounded-md border text-[8px] font-bold" style="background:var(--bg-input);border-color:${it.grupo ? 'var(--border-color)' : '#b45309'};color:var(--text-main)"><option value="">grupo…</option>${IMP_GRUPOS.map(g => `<option value="${esc(g)}" ${it.grupo === g ? 'selected' : ''}>${g}</option>`).join('')}</select>`;
        return cab + `<label class="flex items-center gap-2 px-2 py-2 rounded-xl border ${it.duplicado ? 'opacity-45' : ''}" style="border-color:var(--border-color);background:var(--bg-surface)">
          <input type="checkbox" ${it.marcado ? 'checked' : ''} ${it.duplicado ? 'disabled' : ''} onchange="impItens[${i}].marcado=this.checked" class="w-4 h-4 accent-violet-500 shrink-0">
          <span class="w-11 text-[9px] tabular-nums opacity-70 shrink-0">${_dcpDataBr(it.data)}</span>
          <span class="flex-1 min-w-0 text-[10px] truncate">${parc}${esc(it.descricao)}</span>
          ${dup}
          ${selG}
          <b class="text-[10px] tabular-nums shrink-0">${brl(it.valor)}</b>
        </label>`;
      }).join('')}
    </div>
    <div class="flex gap-2">
      <button onclick="dctImpConfirmar()" class="flex-1 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-bold cursor-pointer"><i class="fa-solid fa-check mr-1"></i> Importar selecionados</button>
      <button onclick="dcpFecharForm('cartao')" class="flex-1 py-2.5 rounded-xl bg-slate-600 text-white text-xs font-bold cursor-pointer">Cancelar</button>
    </div>
  </div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

window.dctImpConfirmar = async function(){
  const sel = impItens.filter(i => i.marcado && !i.duplicado);
  if (!sel.length){ toast('Nada selecionado.'); return; }
  const ano = el('dct-ano')?.value, mes = el('dct-mes')?.value;
  const cartaoPadrao = el('imp-cartao-nome')?.value.trim();
  const cartaoUnico = new Set(impItens.map(i => i.cartaoNome)).size === 1;
  let ok = 0, fut = 0, falhou = 0;
  const sinc = [];
  for (const it of sel){
    const cartao = (cartaoUnico && cartaoPadrao) ? cartaoPadrao : it.cartaoNome;
    const r = await api('salvar_despesa_fixa', {
      ano: String(ano), mes, descricao: it.descricao, categoria: 'Cartão de Crédito',
      valor_previsto: it.valor, vencimento: _impVenc(ano, mes), forma: 'cartao', cartao,
      import_ref: it.ref, grupo_dre: it.grupo || '', data_compra: it.data,
    }, sessao()?.token);
    if (!r?.ok){ falhou++; continue; }
    ok++;
    if (!r.duplicado && DC_DESTINOS[it.grupo])
      sinc.push({ id: r.id || '', ano: String(ano), mes: String(mes), descricao: it.descricao,
        valor_previsto: it.valor, grupo_dre: it.grupo, data_compra: it.data,
        vencimento: _impVenc(ano, mes), import_ref: it.ref });
    if (it.parc){
      for (let k = it.parc[0] + 1; k <= it.parc[1]; k++){
        const alvo = _impMesAlvo(Number(ano), mes, k - it.parc[0]);
        const descFut = it.descricao.replace(/PARC\s*\d{2}\s*\/\s*\d{2}/i, `PARC ${String(k).padStart(2, '0')}/${String(it.parc[1]).padStart(2, '0')}`)
          .replace(/\b\d{2}\/\d{2}\s*$/, `${String(k).padStart(2, '0')}/${String(it.parc[1]).padStart(2, '0')}`);
        const refFut = _impRef(cartao, it, [k, it.parc[1]]);
        const rf = await api('salvar_despesa_fixa', {
          ano: alvo.ano, mes: alvo.mes, descricao: descFut, categoria: 'Cartão de Crédito',
          valor_previsto: it.valor, vencimento: _impVenc(alvo.ano, alvo.mes),
          forma: 'cartao', cartao, import_ref: refFut,
          grupo_dre: it.grupo || '', data_compra: it.data,
        }, sessao()?.token);
        if (rf?.ok){ fut++; if (!rf.duplicado && DC_DESTINOS[it.grupo])
          sinc.push({ id: rf.id || '', ano: alvo.ano, mes: alvo.mes, descricao: descFut,
            valor_previsto: it.valor, grupo_dre: it.grupo, data_compra: it.data,
            vencimento: _impVenc(alvo.ano, alvo.mes), import_ref: refFut }); }
      }
    }
  }
  if (sinc.length) _dcSincronizarDestinos(sinc);
  // Memória: estabelecimento → grupo escolhido (sincroniza pela nuvem).
  let mapaMudou = false;
  sel.forEach(it => { if (it.grupo) { impMapaGrupos[_impChaveEstab(it.descricao)] = it.grupo; mapaMudou = true; } });
  if (mapaMudou) api('salvar_config_sge', { chave: IMP_MAPA_CHAVE, valor: JSON.stringify(impMapaGrupos) }, sessao()?.token).catch(() => {});
  el('dct-form').innerHTML = '';
  toast(`${ok} débito(s) importado(s)${fut ? ` + ${fut} parcela(s) futura(s)` : ''}${falhou ? ` — ${falhou} falhou` : ''}.`);
  dctCarregar();
};

window.dfSet = function(i, n){
  const c = DF.linhas[i]; if (!c) return;
  n = Math.max(0, Number(n) || 0);
  if (n > 0) DF.valores[c.nome] = n; else delete DF.valores[c.nome];
  const total = DF.linhas.reduce((a, l) => a + (Number(DF.valores[l.nome]) || 0), 0);
  const t = el('df-total'); if (t) t.textContent = 'Total do repasse: ' + brl(total);
};

/* Máscara monetária pt-BR (1.234,56) ao digitar + setas ↑/↓ em passos de R$ 50. */
const dfFmt = n => n ? n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
window.dfMaskValor = function(inp){
  const dig = String(inp.value).replace(/\D/g, '').slice(0, 12);
  const n = dig ? Number(dig) / 100 : 0;
  inp.value = dfFmt(n);
  window.dfSet(Number(inp.dataset.i), n);
};
window.dfSetaValor = function(ev, i){
  if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
  ev.preventDefault();
  const c = DF.linhas[i]; if (!c) return;
  const atual = Number(DF.valores[c.nome]) || 0;
  const n = Math.max(0, atual + (ev.key === 'ArrowUp' ? 50 : -50));
  ev.target.value = dfFmt(n);
  window.dfSet(i, n);
};

window.dfSalvarValores = async function(){
  try {
    await api('salvar_config_sge', { chave: DF_CHAVE, valor: JSON.stringify({ combustivel: DF.valores, versao: 1 }) }, sessao()?.token);
    toast('Valores salvos.');
  } catch(e){ toast(e.message || 'Falha ao salvar.'); }
};

window.dfGerarRelatorio = async function(){
  const mes = el('df-mes')?.value || '';
  const ano = el('df-ano')?.value || String(new Date().getFullYear());
  const sem = el('df-semana')?.value || '1';
  const refMes = el('df-ref-mes')?.value || mes;
  const refAno = el('df-ref-ano')?.value || ano;
  const total = DF.linhas.reduce((a, l) => a + (Number(DF.valores[l.nome]) || 0), 0);
  if (!DF.timb){
    try { const b = await fetch('icons/cabecalho_ad_brasil.png').then(r => r.blob());
      DF.timb = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
    } catch(e){ DF.timb = ''; }
  }
  const timb = DF.timb ? `<img src="${DF.timb}" style="width:100%;display:block;margin:0 auto 10px" alt="">` : '';
  const pgEstilo = 'width:186mm;min-height:258mm;margin:0 auto 18px;background:#fff;color:#111;font-family:Arial,sans-serif;padding:10mm 8mm;box-shadow:0 2px 14px rgba(0,0,0,.25);page-break-after:always;display:flex;flex-direction:column';
  /* Paginação por conselho — cada conselho começa em página própria e nunca
     divide folha com outro; conselho maior que a capacidade continua na página
     seguinte (numerada dentro do próprio conselho). */
  const porPagina = 9;
  const grupos = [];
  DF.linhas.forEach(c => {
    const g = grupos[grupos.length - 1];
    if (g && g.cons === c.conselho) g.itens.push(c);
    else grupos.push({ cons: c.conselho, itens: [c] });
  });
  const pagDados = [];
  grupos.forEach(g => {
    const sub = g.itens.reduce((a, x) => a + (Number(DF.valores[x.nome]) || 0), 0);
    for (let i = 0; i < g.itens.length; i += porPagina)
      pagDados.push({ cons: g.cons, itens: g.itens.slice(i, i + porPagina), continua: i > 0, ultima: i + porPagina >= g.itens.length, subtotal: sub });
  });
  const totalPags = 1 + pagDados.length;
  const extPag = ['uma','duas','três','quatro','cinco','seis','sete','oito','nove','dez','onze','doze'][totalPags - 2] || (totalPags - 1);
  const rodape = n => `<p style="margin-top:auto;padding-top:14px;text-align:center;font-size:9px;color:#666">${n ? `Página ${n} de ${pagDados.length} — ` : 'Recibo — '}Combustível dos líderes · ${esc(mes)}/${esc(ano)} · ${sem}ª semana de lançamento</p><p style="margin-top:3px;text-align:center;font-size:8.5px;color:#999;letter-spacing:1.5px">SGE — AD BRASIL · Rorainópolis/RR</p>`;
  const pag1 = `<div class="df-pagina" style="${pgEstilo}">
      ${timb}
      <h2 style="text-align:center;font-size:16px;font-weight:800;letter-spacing:2px;margin:14px 0 4px">RECIBO DE CAMPO</h2>
      <p style="text-align:center;font-size:10px;color:#666;margin-bottom:26px">Despesa fixa — Combustível dos líderes de congregação</p>
      <p style="text-align:justify;font-size:13px;line-height:2.1">Declaro, para fins de prestação de contas na Tesouraria da <b>AD BRASIL — RORAINÓPOLIS</b>, localizada à Rua Pr. Manoel Batista, 102, Centro, Rorainópolis/RR, que foi realizado o repasse do <b>combustível dos líderes</b> referente ao mês de <b>${esc(String(refMes).toUpperCase())} de ${esc(refAno)}</b>, no valor total de <b>${brl(total)} (${dfExtenso(total).toUpperCase()})</b>, lançados na <b>${sem}ª semana</b> do mês de ${esc(mes)} de ${esc(ano)}, conforme demonstrativo anexo em ${totalPags - 1} (${extPag}) ${totalPags - 1 === 1 ? 'página' : 'páginas'}.</p>
      <table style="width:118mm;margin:20px auto 0;border-collapse:collapse;font-size:11px">
        <thead><tr style="background:#1e3a5f;color:#fff">
          <th style="padding:6px 10px;border:1px solid #1e3a5f;text-align:left;font-size:9px;letter-spacing:1px">CONSELHO</th>
          <th style="padding:6px 10px;border:1px solid #1e3a5f;text-align:right;font-size:9px;letter-spacing:1px">VALOR</th>
        </tr></thead>
        <tbody>${grupos.map((g, i) => { const t = g.itens.reduce((a, x) => a + (Number(DF.valores[x.nome]) || 0), 0); return `<tr style="background:${i % 2 ? '#f8fafc' : '#fff'}"><td style="padding:5px 10px;border:1px solid #cbd5e1;font-weight:700">${esc(g.cons)}</td><td style="padding:5px 10px;border:1px solid #cbd5e1;text-align:right;font-weight:700;white-space:nowrap">${t ? brl(t) : '<span style="color:#94a3b8">—</span>'}</td></tr>`; }).join('')}</tbody>
        <tfoot><tr style="background:#fef3c7;font-weight:800"><td style="padding:6px 10px;border:1px solid #cbd5e1">TOTAL DO REPASSE</td><td style="padding:6px 10px;border:1px solid #cbd5e1;text-align:right;white-space:nowrap">${brl(total)}</td></tr></tfoot>
      </table>
      <p style="margin-top:34px;font-size:12px;text-align:center">Rorainópolis/RR, ______ de ______________________ de ${esc(ano)}.</p>
      <div style="margin-top:60px;text-align:center;width:80mm;margin-left:auto;margin-right:auto"><div style="border-top:1px solid #111;padding-top:6px;font-size:10px">Tesoureiro do Campo<br>AD BRASIL — Rorainópolis</div></div>
      ${rodape(0)}
    </div>`;
  const paginas = [pag1];
  pagDados.forEach((pg, pi) => {
    const ultimaGeral = pi === pagDados.length - 1;
    const linhasHtml = pg.itens.map(c => {
      const idx = DF.linhas.filter(x => x.conselho === c.conselho).indexOf(c) + 1;
      const v = Number(DF.valores[c.nome]) || 0;
      return `<tr style="background:${idx % 2 ? '#fff' : '#f8fafc'}">
        <td style="padding:6px 4px;border:1px solid #cbd5e1;text-align:center;width:7mm;background:#f1f5f9;color:#475569;font-weight:700;font-size:10px">${idx}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:700">${esc(c.nome)}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;white-space:nowrap;font-weight:700">${v ? brl(v) : '<span style="color:#94a3b8">—</span>'}</td>
        <td style="padding:16px 6px;border:1px solid #cbd5e1;width:78mm"></td>
        <td style="padding:16px 6px;border:1px solid #cbd5e1;width:28mm;text-align:center;color:#64748b;letter-spacing:1px;font-size:10px">____/____/____</td>
      </tr>`;
    }).join('');
    paginas.push(`<div class="df-pagina" style="${pgEstilo}${ultimaGeral ? 'page-break-after:auto' : ''}">
      ${timb}
      <h3 style="text-align:center;font-size:13px;font-weight:800;letter-spacing:1px;margin:6px 0 2px">RECEBIMENTO — COMBUSTÍVEL DOS LÍDERES</h3>
      <p style="text-align:center;font-size:12px;font-weight:800;letter-spacing:.5px;color:#1e3a5f;margin:2px 0 6px">${esc(pg.cons).toUpperCase()}${pg.continua ? ' (continuação)' : ''}</p>
      <p style="text-align:center;font-size:10px;color:#666;margin-bottom:14px">Competência <b>${esc(refMes)}/${esc(refAno)}</b> · lançado na ${sem}ª semana de ${esc(mes)}/${esc(ano)} · declaro ter recebido o valor ao lado</p>
      <table style="width:100%;border-collapse:collapse;font-size:11px">
        <thead><tr style="background:#1e3a5f;color:#fff">
          <th style="padding:7px 4px;border:1px solid #1e3a5f;font-size:9px;letter-spacing:1px">Nº</th>
          <th style="padding:7px 8px;border:1px solid #1e3a5f;text-align:left;font-size:9px;letter-spacing:1px">CONGREGAÇÃO</th>
          <th style="padding:7px 8px;border:1px solid #1e3a5f;text-align:right;font-size:9px;letter-spacing:1px">VALOR</th>
          <th style="padding:7px 6px;border:1px solid #1e3a5f;font-size:9px;letter-spacing:1px">ASSINATURA DO LÍDER</th>
          <th style="padding:7px 6px;border:1px solid #1e3a5f;font-size:9px;letter-spacing:1px">DATA</th>
        </tr></thead>
        <tbody>${linhasHtml}</tbody>
        ${(pg.ultima || ultimaGeral) ? `<tfoot>
          ${pg.ultima ? `<tr style="background:#f1f5f9;font-weight:700"><td colspan="2" style="padding:8px;border:1px solid #cbd5e1">TOTAL — ${esc(pg.cons).toUpperCase()}</td><td style="padding:8px;border:1px solid #cbd5e1;text-align:right">${brl(pg.subtotal)}</td><td colspan="2" style="padding:8px;border:1px solid #cbd5e1"></td></tr>` : ''}
          ${ultimaGeral ? `<tr style="background:#fef3c7;font-weight:800"><td colspan="2" style="padding:8px;border:1px solid #cbd5e1">TOTAL DO REPASSE</td><td style="padding:8px;border:1px solid #cbd5e1;text-align:right">${brl(total)}</td><td colspan="2" style="padding:8px;border:1px solid #cbd5e1"></td></tr>` : ''}
        </tfoot>` : ''}
      </table>
      ${rodape(pi + 1)}
    </div>`);
  });
  const docHtml = paginas.join('');
  DF.docHtml = docHtml;
  el('fin-sub').innerHTML = `
    <div class="border rounded-2xl overflow-hidden" style="background:#334155;border-color:var(--border-color)">
      <div class="flex items-center justify-between gap-2 px-3 py-2.5" style="background:var(--bg-card)">
        <span class="text-[11px] font-bold" style="color:var(--text-main)">Relatório · ${esc(mes)}/${esc(ano)} · ${sem}ª semana</span>
        <div class="flex gap-1.5">
          <button onclick="dfImprimir()" class="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-[10px] font-bold cursor-pointer"><i class="fa-solid fa-print mr-1"></i>Imprimir</button>
          <button onclick="dfRenderTela()" class="px-3 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer" style="border-color:var(--border-color);color:var(--text-main)"><i class="fa-solid fa-pen mr-1"></i>Editar</button>
        </div>
      </div>
      <div class="p-3 overflow-y-auto" style="max-height:75vh">${docHtml}</div>
    </div>`;
};

/* Impressão em iframe isolado — window.print() na página principal sai em
   branco no Android porque depende de @media print esconder o app inteiro. */
window.dfImprimir = function(){
  if (!DF.docHtml) return;
  let fr = el('df-print-frame');
  if (fr) fr.remove();
  fr = document.createElement('iframe');
  fr.id = 'df-print-frame';
  fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0';
  document.body.appendChild(fr);
  const d = fr.contentWindow.document;
  d.open();
  d.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Combustível dos Líderes</title>'
    + '<style>@page{size:A4;margin:8mm}body{margin:0;background:#fff;color:#111;font-family:Arial,sans-serif}'
    + '.df-pagina{page-break-after:always;box-shadow:none !important}.df-pagina:last-child{page-break-after:auto}'
    + '*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>'
    + DF.docHtml + '</body></html>');
  d.close();
  setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch(e){ toast('Impressão indisponível neste aparelho.'); } }, 350);
};

/* ===================== PRESTAÇÃO CONVENCIONAL ===================== */
const PC_CHAVE = 'sge_prestconv_saidas_v1';
const PC_GRUPOS = [
  { nome: 'Convencionais',          match: ['fundo convencional'],                          cor: '#f59e0b', icone: 'fa-landmark' },
  { nome: 'Missões',                match: ['missõe', 'missoe', 'missão'],                  cor: '#fb923c', icone: 'fa-globe' },
  { nome: 'S.O.S Baixo Rio Branco', match: ['rio branco', 's.o.s'],                          cor: '#38bdf8', icone: 'fa-hands-helping' },
  { nome: 'Auxílio Presidencial 5%',match: ['auxílio presidencial', 'auxilio presidencial'], cor: '#a78bfa', icone: 'fa-user-tie' },
];
const PC = { ano: String(new Date().getFullYear()), mes: MESES_ORD[new Date().getMonth()], saidas: [], recibos: {}, totais: {} };

function _pcItensDetalhe(det){
  if (!det) return [];
  if (typeof det === 'string'){ try { det = JSON.parse(det); } catch(e){ return []; } }
  return Array.isArray(det) ? det : Object.entries(det).map(([descricao, valor]) => ({ descricao, valor }));
}
const _pcSaidasMes = () => PC.saidas.filter(s => String(s.ano) === PC.ano && String(s.mes) === PC.mes);
const _pcId = () => 'pc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function _pcLinhaSaida(s = {}){
  const opts = PC_GRUPOS.map(g => `<option value="${g.nome}" ${s.grupo === g.nome || (!s.grupo && g.nome === 'Convencionais') ? 'selected' : ''}>${g.nome}</option>`).join('');
  return `<div class="rounded-xl border p-2 space-y-1.5" data-saida data-id="${esc(s.id || '')}" style="border-color:var(--border-color);background:var(--bg-input)">
    <div class="flex items-center gap-1.5">
    <select data-grupo class="flex-1 min-w-0 px-2 py-2 rounded-lg border text-[11px]" style="background:var(--bg-card);border-color:var(--border-color);color:var(--text-main)">${opts}</select>
    <input data-data type="date" value="${esc(s.data || new Date().toISOString().slice(0,10))}" class="w-[7.6rem] shrink-0 px-2 py-2 rounded-lg border text-[11px]" style="background:var(--bg-card);border-color:var(--border-color);color:var(--text-main)">
    </div>
    <div class="flex items-center gap-1.5">
    <input data-descricao type="text" readonly value="${esc(s.descricao || '')}" placeholder="Histórico — toque p/ escrever" title="Toque para abrir o editor de histórico" onclick="pcAbrirDescricao(this)" class="flex-1 min-w-0 px-2.5 py-2 rounded-lg border text-[11px] cursor-pointer" style="background:var(--bg-card);border-color:var(--border-color);color:var(--text-main)">
    <input data-valor type="text" inputmode="decimal" value="${Number(s.valor) > 0 ? moeda(s.valor).replace('R$ ','') : ''}" placeholder="0,00" oninput="rcmMascaraValor(this)" class="w-[5.6rem] shrink-0 px-2 py-2 rounded-lg border text-[11px] font-bold text-right" style="background:var(--bg-card);border-color:var(--border-color);color:var(--text-main)">
    <button type="button" onclick="this.closest('[data-saida]').remove()" class="w-8 h-8 shrink-0 rounded-lg text-red-400 cursor-pointer flex items-center justify-center" style="background:rgba(239,68,68,.12)"><i class="fa-solid fa-trash-can text-[10px]"></i></button>
    </div>
  </div>`;
}

/* Setas ◀ ▶ estilo envio de caixa: trocam o mês e viram o ano.
   (Antes eram <select> inline chamando a const privada PC — ReferenceError silencioso.) */
window.pcNavMes = function(dir){
  let i = MESES_ORD.indexOf(PC.mes); if (i < 0) i = new Date().getMonth();
  let a = +PC.ano || new Date().getFullYear(); i += dir;
  if (i < 0){ i = 11; a--; } if (i > 11){ i = 0; a++; }
  PC.ano = String(a); PC.mes = MESES_ORD[i];
  pcRenderTela();
};

/* Histórico da saída: campo da linha é estreito no celular — tocar abre editor em modal. */
let _pcDescAlvo = null;
window.pcAbrirDescricao = function(inp){
  _pcDescAlvo = inp;
  let ov = el('pc-desc-overlay');
  if (!ov){ ov = document.createElement('div'); ov.id = 'pc-desc-overlay'; document.body.appendChild(ov); }
  ov.innerHTML = `<div style="background:var(--bg-surface);border:1px solid var(--border-color);color:var(--text-main);border-radius:16px;padding:16px;max-width:480px;margin:0 auto" class="space-y-3">
    <div class="flex items-center justify-between">
      <p class="font-bold text-sm">Histórico da saída</p>
      <button type="button" onclick="pcFecharDescricao()" class="w-7 h-7 rounded-lg border text-xs cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-xmark"></i></button>
    </div>
    <textarea id="pc-desc-txt" rows="4" class="w-full px-3 py-2 rounded-xl border text-sm" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)" placeholder="Descreva a saída — o texto inteiro entra no recibo.">${esc(inp.value || '')}</textarea>
    <div class="flex gap-2">
      <button type="button" onclick="pcFecharDescricao()" class="flex-1 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer" style="border-color:var(--border-color);color:var(--text-main)">Cancelar</button>
      <button type="button" onclick="pcConfirmarDescricao()" class="flex-1 py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer" style="background:var(--color-primary,#b45309)">Aplicar</button>
    </div>
  </div>`;
  ov.style.cssText = 'position:fixed;inset:0;z-index:90;overflow-y:auto;background:rgba(0,0,0,.6);padding:16px;display:flex;align-items:center';
  ov.onclick = e => { if (e.target === ov) pcFecharDescricao(); };
  setTimeout(() => el('pc-desc-txt')?.focus(), 60);
};
window.pcFecharDescricao = function(){ el('pc-desc-overlay')?.remove(); _pcDescAlvo = null; };
window.pcConfirmarDescricao = function(){
  if (_pcDescAlvo) _pcDescAlvo.value = (el('pc-desc-txt')?.value || '').trim();
  pcFecharDescricao();
};

window.pcRenderTela = async function(){
  el('fin-sub').innerHTML = `<div class="py-10 text-center opacity-60 text-xs"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Carregando prestação convencional…</div>`;
  PC.totais = {}; PC_GRUPOS.forEach(g => PC.totais[g.nome] = 0);
  let pcErro = '';
  try {
    const res = await api('carregar_movimento_financeiro', { ano: PC.ano, mes: PC.mes }, sessao()?.token);
    /* A API devolve as semanas do mês em `movimentos` (cada linha com `aba`).
       Igual ao desktop: só as 5 SEMANAS somam — 'FECHAMENTO DO MÊS' não entra.
       Fallback: totais por aba (`saidas_repasses_detalhadas`). */
    const _ehSemana = r => !r.aba || !/fechamento/i.test(String(r.aba));
    const linhas = (res?.movimentos || res?.registros || res?.dados || res?.linhas || []).filter(_ehSemana);
    let det = linhas.flatMap(r => _pcItensDetalhe(r.detalhes_saidas_repasses));
    if (!det.length){
      const tots = Array.isArray(res?.totais) ? res.totais.filter(_ehSemana) : [res?.totais];
      det = tots.flatMap(t => _pcItensDetalhe(t?.saidas_repasses_detalhadas).concat(_pcItensDetalhe(t?.detalhes_saidas_repasses)));
    }
    det.forEach(d => {
      const nome = String(d.descricao || d.nome || d.categoria || d.item || '').toLowerCase();
      const g = PC_GRUPOS.find(x => x.match.some(a => nome.includes(a)));
      if (g) PC.totais[g.nome] += Number(d.valor || d.valor_total || 0);
    });
    /* Sem linhas no servidor = mês não importado; não confundir com falha de carga. */
    if (!linhas.length && !(res?.totais || []).length) pcErro = 'Mês sem movimento importado no servidor.';
  } catch(e) {
    pcErro = 'Falha ao carregar o movimento do mês — ' + (e?.message || 'verifique a conexão') + '. Toque em recarregar.';
  }
  try {
    const r = await api('obter_config_sge', { chave: PC_CHAVE }, sessao()?.token);
    const j = JSON.parse(r?.valor || '{}'); PC.saidas = Array.isArray(j.saidas) ? j.saidas : []; PC.recibos = (j.recibos && typeof j.recibos === 'object') ? j.recibos : {};
  } catch(e) { PC.saidas = []; }
  const lista = _pcSaidasMes();
  const totS = lista.reduce((a, s) => a + Number(s.valor || 0), 0);
  const totE = Object.values(PC.totais).reduce((a, v) => a + v, 0);
  el('fin-sub').innerHTML = `
    <div class="space-y-3 pb-24">
      <div class="flex items-center gap-2">
        <button onclick="pcNavMes(-1)" title="Mês anterior" class="w-9 h-9 shrink-0 rounded-xl border cursor-pointer" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><i class="fa-solid fa-chevron-left text-[10px]"></i></button>
        <span class="flex-1 text-center text-sm font-extrabold" style="color:var(--color-primary)">${PC.mes} · ${PC.ano}</span>
        <button onclick="pcNavMes(1)" title="Próximo mês" class="w-9 h-9 shrink-0 rounded-xl border cursor-pointer" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><i class="fa-solid fa-chevron-right text-[10px]"></i></button>
        <button onclick="pcRenderTela()" title="Recarregar" class="w-9 h-9 shrink-0 rounded-xl border cursor-pointer" style="border-color:var(--border-color);color:var(--text-main)"><i class="fa-solid fa-rotate"></i></button>
      </div>
      ${pcErro ? `<div class="rounded-xl border px-3 py-2.5 text-[10px] font-bold flex items-center gap-2" style="background:rgba(245,158,11,.08);border-color:rgba(245,158,11,.4);color:#fbbf24"><i class="fa-solid fa-triangle-exclamation"></i>${esc(pcErro)}</div>` : ''}
      <div class="grid grid-cols-2 gap-2">
        ${PC_GRUPOS.map(g => `<div class="rounded-xl border p-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
          <p class="text-[9px] font-extrabold flex items-center gap-1" style="color:${g.cor}"><i class="fa-solid ${g.icone}"></i> ${g.nome}</p>
          <p class="text-[8px] opacity-40 mb-0.5">entrada automática</p>
          <p class="text-sm font-black" style="color:${g.cor}">${moeda(PC.totais[g.nome])}</p>
        </div>`).join('')}
      </div>
      <div class="rounded-2xl border p-3" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex items-center justify-between mb-2">
          <p class="text-[10px] font-extrabold uppercase tracking-widest opacity-60">Saídas / despesas</p>
          <button onclick="pcAddSaida()" class="px-2.5 py-1.5 rounded-lg bg-red-500/15 text-red-400 border border-red-500/30 text-[10px] font-bold cursor-pointer"><i class="fa-solid fa-plus mr-1"></i>Saída</button>
        </div>
        <div id="pc-saidas" class="space-y-2">${lista.length ? lista.map(_pcLinhaSaida).join('') : _pcLinhaSaida()}</div>
        <div class="flex items-center justify-between mt-3 pt-3 border-t" style="border-color:var(--border-color)">
          <button onclick="pcSalvarSaidas()" class="px-4 py-2 rounded-xl text-white text-[11px] font-bold cursor-pointer" style="background:#dc2626"><i class="fa-solid fa-check mr-1"></i>Salvar</button>
          <p class="text-[11px] font-black text-red-400">Saídas: ${moeda(totS)}</p>
        </div>
      </div>
      <div class="grid grid-cols-3 gap-2">
        ${[['Entradas', totE, '#34d399'], ['Saídas', totS, '#f87171'], ['Líquido', totE - totS, (totE - totS) >= 0 ? '#34d399' : '#f87171']].map(([rot, v, c]) =>
          `<div class="rounded-xl border px-2 py-1.5 text-center" style="border-color:var(--border-color);background:var(--bg-input)"><p class="text-[8px] uppercase font-bold opacity-60">${rot}</p><p class="text-[11px] font-extrabold" style="color:${c}">${moeda(v)}</p></div>`).join('')}
      </div>
      <div class="rounded-2xl border p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex items-center justify-between">
          <p class="text-[10px] font-extrabold uppercase tracking-widest flex items-center gap-1.5" style="color:#f59e0b"><i class="fa-solid fa-receipt"></i> Dados do recibo</p>
          <p class="text-[8px] opacity-40">fixos do mês</p>
        </div>
        <div class="grid grid-cols-3 gap-2" id="pc-recibo-campos">${_pcReciboCampos()}</div>
        <p id="pc-dup-aviso" class="hidden text-[10px] font-bold px-2 py-1 rounded-lg" style="background:rgba(220,38,38,.12);color:#f87171"></p>
        <button type="button" onclick="pcSalvarReciboTela()" class="w-full py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer" style="background:#15803d"><i class="fa-solid fa-check mr-1"></i>Salvar dados do recibo</button>
      </div>
      <div class="flex items-center gap-2">
        <button onclick="pcGerarRecibo()" class="flex-1 py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer" style="background:#b45309"><i class="fa-solid fa-file-pdf mr-1"></i>Gerar Recibo</button>
      </div>
    </div>`;
};

/* Campos do recibo na tela (Data, Bloco e Nº por fundo): editáveis, com autosave
   e trava de recibo duplicado — número já usado em outro mês não é gravado. */
const _PC_CAMPOS_RECIBO = () => [
  { tipo: 'data', rotulo: 'Data' },
  { tipo: 'bloco', rotulo: 'Bloco' },
  ...PC_GRUPOS.map((g, i) => g.nome === 'Auxílio Presidencial 5%' ? null : { tipo: 'num', idx: i, rotulo: 'Nº ' + (g.nome === 'Convencionais' ? 'Convencional' : g.nome === 'S.O.S Baixo Rio Branco' ? 'S.O.S' : g.nome) }).filter(Boolean),
];
function _pcReciboCampos(){
  const m = _pcMetaMes();
  return _PC_CAMPOS_RECIBO().map(c => {
    const ehData = c.tipo === 'data';
    const v = c.tipo === 'num' ? (m.nums[PC_GRUPOS[c.idx].nome] || '') : c.tipo === 'bloco' ? m.bloco : ehData ? (m.data ? m.data.slice(8,10) + '/' + m.data.slice(5,7) + '/' + m.data.slice(0,4) : '') : m.numero;
    return `<label class="flex flex-col gap-0.5 min-w-0">
      <span class="text-[7px] font-black uppercase tracking-widest opacity-50 truncate">${c.rotulo}</span>
      <input type="text" inputmode="numeric" maxlength="${ehData ? 10 : 8}" value="${esc(v)}" placeholder="${ehData ? 'dd/mm/aaaa' : '—'}"
        data-tipo="${c.tipo}" data-idx="${c.idx ?? -1}" oninput="${ehData ? 'pcMascaraDataRecibo(this);' : ''}pcCampoRecibo(this)"
        class="w-full px-1 py-2 rounded-lg border text-[12px] text-center font-bold"
        style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
    </label>`;
  }).join('');
}
function _pcReciboDuplicado(tipo, idx, valor){
  const chaveAtual = PC.ano + '-' + PC.mes;
  for (const [k, r] of Object.entries(PC.recibos || {})){
    if (k === chaveAtual || !r) continue;
    const alvo = tipo === 'numero' ? r.numero : tipo === 'num' ? (r.nums || {})[PC_GRUPOS[idx].nome] : null;
    if (alvo && String(alvo).trim() === valor) return k.split('-').reverse().join('/');
  }
  return null;
}
window.pcCampoRecibo = function(inp){
  /* Só limpa o estado de erro visual — a gravação é explícita, no botão Salvar. */
  inp.style.borderColor = 'var(--border-color)';
  const av = el('pc-dup-aviso');
  if (av){ av.textContent = ''; av.classList.add('hidden'); }
};

/* Botão Salvar: trava de duplicado — número já usado em outro mês marca o
   campo em vermelho, avisa e nada é gravado. */
window.pcSalvarReciboTela = async function(){
  const m = _pcMetaMes();
  const av = el('pc-dup-aviso');
  let dupMsg = '';
  document.querySelectorAll('#pc-recibo-campos input[data-tipo]').forEach(inp => {
    const tipo = inp.dataset.tipo, idx = Number(inp.dataset.idx || -1);
    const v = inp.value.trim();
    const dup = (tipo === 'numero' || tipo === 'num') && v ? _pcReciboDuplicado(tipo, idx, v) : null;
    inp.style.borderColor = dup ? '#dc2626' : 'var(--border-color)';
    if (dup && !dupMsg) dupMsg = `Nº ${v} já usado em ${dup}`;
    else if (!dup){
      if (tipo === 'numero') m.numero = v;
      else if (tipo === 'data') m.data = _pcBrParaIso(v);
      else if (tipo === 'bloco') m.bloco = v;
      else m.nums[PC_GRUPOS[idx].nome] = v;
    }
  });
  if (dupMsg){
    if (av){ av.textContent = `⚠ ${dupMsg} — escolha outro`; av.classList.remove('hidden'); }
    SGEG.toast?.(`Recibo duplicado: ${dupMsg}. Corrija e salve de novo.`, 'aviso');
    return; /* trava: nada é gravado */
  }
  if (av){ av.textContent = ''; av.classList.add('hidden'); }
  try {
    await _pcMesclarNuvem();
    const r = await api('salvar_config_sge', { chave: PC_CHAVE, valor: JSON.stringify({ saidas: PC.saidas, recibos: PC.recibos }) }, sessao()?.token);
    if (r && r.sucesso === false){ SGEG.toast?.(r.mensagem || 'Falha ao salvar.', 'erro'); return; }
    SGEG.toast?.('Dados do recibo salvos.', 'sucesso');
  } catch(e){ SGEG.toast?.('Falha ao salvar os dados do recibo.', 'erro'); }
};

window.pcAddSaida = function(){ el('pc-saidas').insertAdjacentHTML('beforeend', _pcLinhaSaida()); };

window.pcSalvarSaidas = async function(){
  const novas = [...document.querySelectorAll('#pc-saidas [data-saida]')].map(l => ({
    id: l.dataset.id || _pcId(), ano: PC.ano, mes: PC.mes,
    grupo: l.querySelector('[data-grupo]')?.value || 'Convencionais',
    data: l.querySelector('[data-data]')?.value || '',
    descricao: (l.querySelector('[data-descricao]')?.value || '').trim(),
    valor: parseValor(l.querySelector('[data-valor]')?.value) || 0,
  })).filter(s => s.descricao || s.valor > 0);
  /* Mescla anti-perda: relê a nuvem e preserva saídas lançadas em outro
     aparelho depois que esta tela carregou (id desconhecido localmente). */
  const ehMes = s => String(s.ano) === PC.ano && String(s.mes) === PC.mes;
  try {
    const r0 = await api('obter_config_sge', { chave: PC_CHAVE }, sessao()?.token);
    const j0 = JSON.parse(r0?.valor || '{}');
    const remoto = Array.isArray(j0.saidas) ? j0.saidas : PC.saidas;
    const conhecidos = new Set(PC.saidas.filter(ehMes).map(s => s.id));
    const usados = new Set(novas.map(n => n.id));
    const preservar = remoto.filter(s => ehMes(s) && s.id && !conhecidos.has(s.id) && !usados.has(s.id));
    PC.saidas = [...remoto.filter(s => !ehMes(s)), ...novas, ...preservar];
    if (j0.recibos && typeof j0.recibos === 'object') PC.recibos = j0.recibos;
    if (preservar.length) toast(preservar.length + ' saída(s) de outro aparelho preservada(s).');
  } catch(e) {
    PC.saidas = [...PC.saidas.filter(s => !ehMes(s)), ...novas];
  }
  const r = await api('salvar_config_sge', { chave: PC_CHAVE, valor: JSON.stringify({ saidas: PC.saidas, recibos: PC.recibos }) }, sessao()?.token);
  toast(r?.erro ? 'Erro: ' + r.erro : 'Saídas salvas.');
  pcRenderTela();
};

const _PC_CAB = `<div style="text-align:center;border-bottom:2px solid #111;padding-bottom:8px">
  <img src="icons/cenader_logo.jpg" style="max-width:160px;margin:0 auto;display:block" onerror="this.style.display='none'">
  <p style="font-weight:800;font-size:12px;margin:6px 0 0">CONVENÇÃO ESTADUAL DAS ASSEMBLÉIA DE DEUS NO ESTADO DE RORAIMA</p>
  <p style="font-size:9px;color:#444;margin:1px 0">Rua Cecilia Brasil, 459 – Centro – Boa Vista/RR</p>
  <p style="font-size:9px;color:#444;margin:1px 0">Presidente – Pastor Isamar Pessoa Ramalho</p>
</div>`;

/* Meta do recibo por competência: Nº, data (dd/mm), bloco e Nº por fundo — fica salvo na nuvem.
   Fluxo: preencher → Salvar → Imprimir/PDF só quando for prestar contas. */
function _pcMetaMes(){
  const k = PC.ano + '-' + PC.mes;
  const m = PC.recibos[k] || (PC.recibos[k] = {});
  if (!m.nums || typeof m.nums !== 'object') m.nums = {};
  m.numero = m.numero || ''; m.data = m.data || ''; m.bloco = m.bloco || '';
  return m;
}
const _pcBrParaIso = br => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(br || '').trim()); return (m && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12) ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const _pcDataExtenso = iso => {
  if (!iso) return '____ de ____________ de ______';
  const [a, m, d] = String(iso).split('-').map(Number);
  const MESES_MIN = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  return (a && m && d) ? `${String(d).padStart(2, '0')} de ${MESES_MIN[m - 1]} de ${a}` : '';
};

/* Máscara dd/mm/aaaa no campo de data do recibo + atualização ao vivo no documento. */
window.pcMascaraDataRecibo = function(inp){
  const d = inp.value.replace(/\D/g, '').slice(0, 8);
  inp.value = d.length > 4 ? d.slice(0, 2) + '/' + d.slice(2, 4) + '/' + d.slice(4) : d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d;
  const doc = el('pc-data-doc');
  if (doc) doc.textContent = _pcDataExtenso(_pcBrParaIso(inp.value));
};

window.pcLerMetaRecibo = function(){
  /* Os campos saíram da prévia — a edição é só na tela (botão Salvar). */
  return _pcMetaMes();
};

/* Mescla anti-perda: relê a nuvem antes de gravar. Saídas remotas vencem
   (mais novas); recibos remotos vencem, exceto o mês em edição, que mantém
   o valor local recém-preenchido. */
async function _pcMesclarNuvem(){
  const k = PC.ano + '-' + PC.mes;
  const mLocal = PC.recibos?.[k];
  try {
    const r0 = await api('obter_config_sge', { chave: PC_CHAVE }, sessao()?.token);
    const j0 = JSON.parse(r0?.valor || '{}');
    if (Array.isArray(j0.saidas)) PC.saidas = j0.saidas;
    if (j0.recibos && typeof j0.recibos === 'object') PC.recibos = { ...j0.recibos };
    if (mLocal) PC.recibos[k] = mLocal;
  } catch(e){}
}

window.pcSalvarRecibo = async function(silencioso){
  pcLerMetaRecibo();
  await _pcMesclarNuvem();
  const r = await api('salvar_config_sge', { chave: PC_CHAVE, valor: JSON.stringify({ saidas: PC.saidas, recibos: PC.recibos }) }, sessao()?.token);
  if (!silencioso) toast(r?.erro ? 'Erro: ' + r.erro : 'Dados do recibo salvos.');
  return !r?.erro;
};

window.pcFecharRecibo = function(){ pcSalvarRecibo(true); el('pc-recibo-overlay')?.remove(); };

window.pcImprimirRecibo = async function(){
  const m = pcLerMetaRecibo();
  if (!m.data){ toast('Preencha a data do recibo na tela antes de imprimir.'); return; }
  await pcSalvarRecibo(true);
  window.print();
};

window.pcGerarRecibo = function(){
  const lista = _pcSaidasMes();
  const saidasDo = g => lista.filter(s => (s.grupo || 'Convencionais') === g.nome);
  const totS = g => saidasDo(g).reduce((a, s) => a + Number(s.valor || 0), 0);
  const totGE = PC_GRUPOS.reduce((a, g) => a + PC.totais[g.nome], 0);
  const totGS = PC_GRUPOS.reduce((a, g) => a + totS(g), 0);
  const m = _pcMetaMes();
  const mm = String(MESES_ORD.indexOf(PC.mes) + 1).padStart(2, '0');
  const rot = g => g.nome === 'Convencionais' ? 'Convencional' : g.nome === 'Auxílio Presidencial 5%' ? 'Auxílio Pastoral' : g.nome;
  const linhaF = (g, i) => `<tr>
    <td style="border:1px solid #9ca3af;padding:4px 6px;font-size:10px">${rot(g)}</td>
    <td style="border:1px solid #9ca3af;padding:4px 6px;font-size:10px;text-align:right">${moeda(PC.totais[g.nome])}</td>
    <td style="border:1px solid #9ca3af;padding:4px 6px;font-size:10px;text-align:right">${totS(g) > 0 ? '-' + moeda(totS(g)) : '-'}</td>
    <td style="border:1px solid #9ca3af;padding:4px 6px;font-size:10px;text-align:right;font-weight:700">${moeda(PC.totais[g.nome] - totS(g))}</td>
    <td style="border:1px solid #9ca3af;padding:4px 6px;font-size:10px;text-align:center">${g.nome === 'Auxílio Presidencial 5%' ? '—' : `<span id="pc-bloco-doc-${i}">${esc(m.bloco)}</span>`}</td>
    <td style="border:1px solid #9ca3af;padding:4px 6px;font-size:10px;text-align:center">${g.nome === 'Auxílio Presidencial 5%' ? '—' : `<b><span id="pc-num-doc-${i}">${esc(m.nums[g.nome] || '')}</span></b>`}</td></tr>`;
  const linhaH = s => `<p style="font-size:11px;margin:4px 0">R$ ${Number(s.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} – ${esc(s.descricao)};</p>`;
  let ov = el('pc-recibo-overlay');
  if (!ov){ ov = document.createElement('div'); ov.id = 'pc-recibo-overlay'; document.body.appendChild(ov); }
  ov.innerHTML = `
    <style>@media print{ @page{size:A4;margin:12mm} body *{visibility:hidden!important} #pc-recibo-doc, #pc-recibo-doc *{visibility:visible!important} #pc-recibo-doc{position:absolute!important;left:0;top:0;width:100%} .pc-page2{page-break-before:always} }</style>
    <div style="position:sticky;top:8px;z-index:5;max-width:640px;margin:0 auto 10px;background:#111827f2;backdrop-filter:blur(8px);border:1px solid #374151;border-radius:14px;padding:9px 12px;display:flex;align-items:center;gap:10px">
      <div style="flex:1;min-width:0">
        <p style="font-weight:700;font-size:13px;color:#f9fafb">Prévia do Recibo — A4</p>
        <p style="font-size:10px;color:#9ca3af">Movimento ${PC.mes} – ${PC.ano} · Nº/bloco editados na tela</p>
      </div>
      <button onclick="pcFecharRecibo()" style="width:30px;height:30px;border-radius:8px;border:1px solid #4b5563;background:#1f2937;color:#9ca3af;cursor:pointer;font-size:13px">✕</button>
    </div>
    <div id="pc-recibo-doc" style="font-family:Arial,sans-serif">
    <div style="background:#fff;color:#111;padding:22px 20px;max-width:600px;margin:0 auto 14px;box-shadow:0 6px 24px rgba(0,0,0,.45)">
      ${_PC_CAB}
      <p style="text-align:center;font-weight:800;font-size:13px;margin:12px 0 10px">Relatório de entradas e saídas</p>
      <p style="font-size:11px;text-align:justify;line-height:1.5">Declaro para fins de prestação de contas junto a Tesouraria da CONVENÇAO ESTADUAL DAS ASSEMBLÉIAS DE DEUS NO ESTADO DE RORAIMA – CEDADER, localizado a Rua Cecilia Brasil, 459 – Centro, Boa Vista – RR, CEP: 69.301-080, que foram realizados pagamentos com os saldos do auxílio pastoral, missões e convencional pelo campo de Rorainópolis em ${mm}/${PC.ano}, conforme segue:</p>
      <p style="font-size:11px;margin:10px 0">Boa Vista – RR, <span id="pc-data-doc">${_pcDataExtenso(m.data)}</span></p>
      <p style="font-size:11px;font-weight:700;margin:10px 0 4px">Movimento ${PC.mes} - ${PC.ano}</p>
      <table style="width:100%;border-collapse:collapse">
        <tr style="background:#f3f4f6"><th style="border:1px solid #9ca3af;padding:4px;font-size:9px;text-align:left">Fundo</th><th style="border:1px solid #9ca3af;padding:4px;font-size:9px">Entradas</th><th style="border:1px solid #9ca3af;padding:4px;font-size:9px">Saídas</th><th style="border:1px solid #9ca3af;padding:4px;font-size:9px">Saldo Líq.</th><th style="border:1px solid #9ca3af;padding:4px;font-size:9px">Bloco</th><th style="border:1px solid #9ca3af;padding:4px;font-size:9px">Nº</th></tr>
        ${PC_GRUPOS.map(linhaF).join('')}
        <tr style="background:#f9fafb"><td style="border:1px solid #9ca3af;padding:4px 6px;font-size:10px;font-weight:800">Total</td><td style="border:1px solid #9ca3af;padding:4px 6px;font-size:10px;text-align:right;font-weight:800">${moeda(totGE)}</td><td style="border:1px solid #9ca3af;padding:4px 6px;font-size:10px;text-align:right;font-weight:800">${totGS > 0 ? '-' + moeda(totGS) : '-'}</td><td style="border:1px solid #9ca3af;padding:4px 6px;font-size:10px;text-align:right;font-weight:800">${moeda(totGE - totGS)}</td><td colspan="2" style="border:1px solid #9ca3af"></td></tr>
      </table>
    </div>
      <div class="pc-page2" style="background:#fff;color:#111;padding:22px 20px;max-width:600px;margin:0 auto 14px;box-shadow:0 6px 24px rgba(0,0,0,.45)">
        ${_PC_CAB}
        <p style="font-size:12px;font-weight:800;margin:12px 0 6px">Histórico de Saídas:</p>
        ${lista.length ? lista.map(linhaH).join('') : '<p style="font-size:11px;color:#666">Nenhuma saída lançada.</p>'}
        <div style="text-align:center;margin-top:44px;font-size:11px;line-height:1.7">
          <p style="font-weight:800">CARLOS DANIEL ALMEIDA DE ALENCAR</p>
          <p>Gestor Financeiro – AD Brasil Campo Rorainópolis</p>
          <p style="margin-top:16px;font-weight:700">CONTADOR – CRC-RR 002134/O</p>
        </div>
      </div>
    </div>
    <div style="position:sticky;bottom:0;z-index:5;max-width:640px;margin:10px auto 0;background:#111827f2;backdrop-filter:blur(8px);border:1px solid #374151;border-radius:14px;padding:10px 12px">
      <p style="font-size:9px;color:#9ca3af;margin:0 0 8px;text-align:center">Nº, data, bloco e números por fundo são editados na tela (botão Salvar).</p>
      <div style="display:flex;gap:8px">
        <button onclick="pcImprimirRecibo()" style="flex:1;padding:11px;border-radius:10px;border:none;background:#b45309;color:#fff;font-weight:700;font-size:12px;cursor:pointer"><i class="fa-solid fa-print mr-1"></i>Imprimir / PDF</button>
        <button onclick="pcFecharRecibo()" style="width:44px;padding:11px;border-radius:10px;border:none;background:#374151;color:#fff;font-weight:700;font-size:12px;cursor:pointer" title="Fechar">✕</button>
      </div>
    </div>`;
  ov.style.cssText = 'position:fixed;inset:0;z-index:80;overflow-y:auto;background:rgba(15,23,42,.92);padding:10px 10px calc(10px + env(safe-area-inset-bottom))';
  ov.onclick = e => { if (e.target === ov) pcFecharRecibo(); };
};

})();
