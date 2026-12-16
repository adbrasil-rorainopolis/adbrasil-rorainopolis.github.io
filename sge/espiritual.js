/* ============================================================
   SGE Mobile — Secretaria & Espiritual
   Relatório Espiritual mensal do campo: dashboard + lançamento.
   ============================================================ */
(function(){
'use strict';
const el = id => document.getElementById(id);

const ESP_MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const ESP_GRUPOS = [
  { t: 'Cultos', i: 'fa-church', c: [['cultos_doutrina','Doutrina'],['cultos_publico','Público'],['cultos_ar_livre','Ar Livre'],['cultos_em_lares','Em Lares'],['cultos_ebd','E.B.D.']] },
  { t: 'Mov. Pentecostal', i: 'fa-fire', c: [['pent_tarde_avivamento','Tarde Avivamento'],['pent_consagracao_geral','Consagração Geral'],['pent_campanhas_oracao','Campanhas Oração'],['pent_vigilias','Vigílias'],['pent_milagres','Milagres'],['pent_curas_divinas','Curas Divinas'],['pent_renovacoes','Renovações']] },
  { t: 'Decisões', i: 'fa-heart', c: [['dec_senhores','Senhores'],['dec_senhoras','Senhoras'],['dec_adolescentes','Adolescentes'],['dec_jovens','Jovens'],['dec_criancas','Crianças']] },
  { t: 'Reconciliações', i: 'fa-handshake-angle', c: [['rec_senhores','Senhores'],['rec_senhoras','Senhoras'],['rec_adolescentes','Adolescentes'],['rec_jovens','Jovens'],['rec_criancas','Crianças']] },
  { t: 'Batismo Esp. Santo', i: 'fa-dove', c: [['bes_senhores','Senhores'],['bes_senhoras','Senhoras'],['bes_adolescentes','Adolescentes'],['bes_jovens','Jovens'],['bes_criancas','Crianças']] },
  { t: 'Batismo nas Águas', i: 'fa-water', c: [['bag_senhores','Senhores'],['bag_senhoras','Senhoras'],['bag_adolescentes','Adolescentes'],['bag_jovens','Jovens']] },
  { t: 'Evangelismo · Visitas', i: 'fa-person-walking', c: [['ev_hospitais','Hospitais/Pessoas'],['ev_casa_em_casa','Casa em Casa'],['ev_presidios','Presídios'],['ev_desviados','Desviados']] },
  { t: 'Evangelismo · Outros', i: 'fa-bullhorn', c: [['ev_abordadas','Pessoas Abordadas'],['ev_folhetos','Folhetos'],['ev_pontos_pregacao','Pontos Pregação'],['ev_cruzadas','Cruzadas']] },
  { t: 'Jovens e Adolescentes', i: 'fa-users', c: [['jovens_masc','Jovens Masc.'],['jovens_fem','Jovens Fem.'],['adol_masc','Adol. Masc.'],['adol_fem','Adol. Fem.']] },
  { t: 'Cerimônias', i: 'fa-ring', c: [['cer_bodas','Bodas Ouro/Prata'],['cer_anivers15','Anivers. 15 Anos'],['cer_noivados','Noivados'],['cer_casamentos','Casamentos'],['cer_apres_criancas','Apres. Crianças'],['cer_obitos','Óbitos/Fúnebre']] },
  { t: 'Doações', i: 'fa-gift', c: [['doa_cestas','Cestas Básicas'],['doa_roupas','Peças de Roupas'],['doa_reformas','Reformas de Casas'],['doa_casas','Casas Construídas']] },
];
const _som = (r, ks) => ks.reduce((t, k) => t + (+r[k] || 0), 0);
const ESP_METRICAS = [
  ['cultos', 'Cultos', 'fa-church', '#38bdf8', r => _som(r, ['cultos_doutrina','cultos_publico','cultos_ar_livre','cultos_em_lares','cultos_ebd'])],
  ['pentecostal', 'Pentecostal', 'fa-fire', '#fb923c', r => _som(r, ['pent_tarde_avivamento','pent_consagracao_geral','pent_campanhas_oracao','pent_vigilias','pent_milagres','pent_curas_divinas','pent_renovacoes'])],
  ['decisoes', 'Decisões', 'fa-heart', '#f472b6', r => _som(r, ['dec_senhores','dec_senhoras','dec_adolescentes','dec_jovens','dec_criancas'])],
  ['reconciliacoes', 'Reconciliações', 'fa-handshake-angle', '#34d399', r => _som(r, ['rec_senhores','rec_senhoras','rec_adolescentes','rec_jovens','rec_criancas'])],
  ['bat_es', 'Bat. Esp. Santo', 'fa-dove', '#a78bfa', r => _som(r, ['bes_senhores','bes_senhoras','bes_adolescentes','bes_jovens','bes_criancas'])],
  ['bat_aguas', 'Bat. nas Águas', 'fa-water', '#818cf8', r => _som(r, ['bag_senhores','bag_senhoras','bag_adolescentes','bag_jovens'])],
  ['visitas', 'Visitas', 'fa-person-walking', '#fbbf24', r => _som(r, ['ev_hospitais','ev_casa_em_casa','ev_presidios','ev_desviados'])],
  ['ev_outros', 'Alcance Evang.', 'fa-bullhorn', '#f59e0b', r => _som(r, ['ev_abordadas','ev_folhetos','ev_pontos_pregacao','ev_cruzadas'])],
  ['jovens', 'Jovens', 'fa-users', '#22d3ee', r => _som(r, ['jovens_masc','jovens_fem'])],
  ['adolescentes', 'Adolescentes', 'fa-user-group', '#2dd4bf', r => _som(r, ['adol_masc','adol_fem'])],
  ['cerimonias', 'Cerimônias', 'fa-ring', '#e879f9', r => _som(r, ['cer_bodas','cer_anivers15','cer_noivados','cer_casamentos','cer_apres_criancas','cer_obitos'])],
  ['doacoes', 'Doações', 'fa-gift', '#f97316', r => _som(r, ['doa_cestas','doa_roupas','doa_reformas','doa_casas'])],
];
const ESP = { meses: [], selMes: 'todos', selInd: 'cultos', formato: 'bar', grafico: null, carregou: false, carregando: false, view: 'campo' };

/* ============ FICHAS — 41 congregações + Campo + 5 pastores de conselho ============
   As 47 fichas compartilham os mesmos 53 campos de ESP_GRUPOS. Persistem no
   store app_config.sge_esp_congregacoes_v1 ({ "AAAA-MM": { nome: {conselho,...} } }),
   o mesmo lido pelo desktop. "Campo Rorainópolis" é a ficha do campo todo e os
   "Pastor do Conselho N" cobrem os movimentos do conselho (vigílias, cruzadas). */
const ESP_CONS_MAP = {
  'Conselho 1': ['Sede', 'Filadélfia', 'P.P - Cidade Nova', 'Vicinal 06 - Monte Sinai', 'P.P. - Vicinal Pesqueiro', 'P.P. - BR 174 - El Shaday', 'Vicinal 11 - Nova Canaã', 'Vicinal 11 - Monte Moriá'],
  'Conselho 2': ['Nova Aliança', 'Jesus é Rei', 'P.P. Vicinal 25 - Videira', 'Vicinal 13 - Galileia', 'P.P. - Vicinal 41 - Ebenezer', 'Vicinal 42 - Manancial', 'Vicinal 43 - Leão de Judá', 'Vicinal 44 - Atos 2'],
  'Conselho 3': ['Monte Carmelo', 'Maranata', 'Boa Esperança', 'P.P. - Vicinal 02 - Anauá', 'Vicinal 34 - Monte Gerezim', 'P.P. - Vicinal 04 - Monte Sião', 'Vicinal 09 - Monte Horebe', 'P.P. - BR 174 - Nova Jerusalem'],
  'Conselho 4': ['Novo Horizonte', 'Jardim Floresta', 'Park das Orquídeas', 'P.P. - Bairro dos Trabalhadores', 'Vicinal 19 - Lirios dos Vales', 'Vicinal 10 - Betel', 'Vicinal 10 - Peniel', 'Vicinal 12 - Getsêmani', 'Vicinal 14 - Deus é Fiel'],
  'Conselho 5': ['Rosa de Saron', 'Novo Éden', 'El Dourado', 'P.P. - Chacaras União', 'P.P - Vicinal 01 - Só o Senhor é Deus', 'Vicinal 01 - Monte das Oliveiras', 'Vicinal 03 - Monte Hermom', 'P.P. - Vicinal 05 - Deus Forte'],
};
const ESP_CONSELHOS = Object.keys(ESP_CONS_MAP);
/* Ordem da fila de lançamento: Campo, depois Pastor + congregações de cada conselho. */
const ESP_FICHAS = [
  { nome: 'Campo Rorainópolis', conselho: 'Campo', tipo: 'campo' },
  ...ESP_CONSELHOS.flatMap(c => [
    { nome: `Pastor do ${c}`, conselho: c, tipo: 'pastor' },
    ...ESP_CONS_MAP[c].map(n => ({ nome: n, conselho: c, tipo: 'cong' })),
  ]),
];
const _espChaves = ESP_GRUPOS.flatMap(g => g.c.map(c => c[0]));
const ESPC = { dados: {}, carregou: false, carregando: false, idx: 0, mesKey: '', salvando: false };
const _espcKey = (ano, mm) => `${ano}-${String(mm).padStart(2, '0')}`;
const _espcRec = nome => (ESPC.dados[ESPC.mesKey] || {})[nome] || {};
const _espcTot = nome => _espChaves.reduce((t, k) => t + (+_espcRec(nome)[k] || 0), 0);
const _espcTotGrupo = (g, nome) => g.c.reduce((t, [k]) => t + (+_espcRec(nome)[k] || 0), 0);
const _espcTotCampo = () => ESP_FICHAS.reduce((t, f) => t + _espcTot(f.nome), 0);
const _espcLancadas = () => ESP_FICHAS.filter(f => _espcTot(f.nome) > 0).length;

function espPodeEditar(){
  if (sgeEhAdmin()) return true;
  const ac = sgeAcessos();
  if (!ac.configurado) return false;
  return (ac.permissoes || []).some(p => p.modulo === 'secretaria'
    && (p.aba === '*' || p.aba === 'espiritual') && (p.acao === '*' || p.acao === 'operar'));
}

window.renderSecretaria = function(){
  const D = $('dash-conteudo');
  if (!sgeAbaPermitida('secretaria', 'espiritual')){
    D.innerHTML = `
      <div class="flex items-center gap-3 pb-4 border-b mb-4" style="border-color:var(--border-color)">
        <div class="flex-1"><h2 class="font-cinzel font-bold text-base">Secretaria & Espiritual</h2></div>
        <button onclick="mudarVisao('dashboard')" class="w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer shrink-0" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-arrow-left"></i></button>
      </div>
      <div class="rounded-2xl border p-8 text-center" style="background:var(--bg-card);border-color:var(--border-color)">
        <i class="fa-solid fa-lock text-2xl opacity-30 mb-3 block"></i>
        <p class="text-xs" style="color:var(--text-muted)">A aba Espiritual não está liberada para o seu perfil.</p>
      </div>`;
    return;
  }
  D.innerHTML = `
    <div class="flex items-center gap-3 pb-4 border-b mb-4" style="border-color:var(--border-color)">
      <div class="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0" style="background:rgba(244,114,182,.12)"><i class="fa-solid fa-dove text-lg text-pink-400"></i></div>
      <div class="flex-1 min-w-0"><h2 class="font-cinzel font-bold text-base leading-tight">Relatório Espiritual</h2>
        <p class="text-[10px]" style="color:var(--text-muted)">Movimento mensal do campo · Setor 14</p></div>
      <button onclick="ajudaAbrir('secretaria')" title="Como usar — ajuda do módulo" class="w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer shrink-0 text-[13px] font-extrabold" style="border-color:var(--border-color);color:var(--color-primary)" >?</button>
      <button onclick="espCarregar(true)" class="w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer shrink-0" style="border-color:var(--border-color);color:var(--text-muted)" title="Atualizar"><i class="fa-solid fa-rotate"></i></button>
      <button onclick="mudarVisao('dashboard')" class="w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer shrink-0" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-arrow-left"></i></button>
      ${espPodeEditar() ? `<button id="esp-btn-novo" onclick="espAbrirForm()" class="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer shrink-0 text-white" style="background:var(--color-primary)" title="Lançar mês"><i class="fa-solid fa-plus"></i></button>` : ''}
    </div>
    <div class="flex gap-1.5 mb-3">
      <button id="esp-view-btn-campo" onclick="espView('campo')" class="flex-1 py-2 rounded-xl text-[11px] font-extrabold cursor-pointer" style="background:var(--color-primary);color:#fff"><i class="fa-solid fa-chart-column mr-1"></i>Campo</button>
      <button id="esp-view-btn-ficha" onclick="espView('ficha')" class="flex-1 py-2 rounded-xl text-[11px] font-extrabold cursor-pointer" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-file-pen mr-1"></i>Fichas</button>
    </div>
    <div id="esp-view-campo">
    <div id="espm-prog"></div>
    <div id="espm-meses" class="flex gap-1.5 overflow-x-auto pb-1 mb-3" style="scrollbar-width:none"></div>
    <div id="espm-kpis" class="grid grid-cols-3 gap-1.5 mb-3"></div>
    <div class="rounded-2xl border p-3 mb-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <div id="espm-inds" class="flex gap-1.5 overflow-x-auto pb-1 mb-2" style="scrollbar-width:none"></div>
      <div class="flex items-center justify-between mb-2">
        <p id="espm-graf-titulo" class="text-[10px] font-extrabold uppercase tracking-wide opacity-60"></p>
        <div class="flex rounded-lg border overflow-hidden shrink-0" style="border-color:var(--border-color)">
          <button id="espm-fmt-bar" onclick="espFormato('bar')" class="px-2.5 py-1.5 cursor-pointer text-[10px]" style="background:var(--color-primary);color:#fff"><i class="fa-solid fa-chart-column"></i></button>
          <button id="espm-fmt-line" onclick="espFormato('line')" class="px-2.5 py-1.5 cursor-pointer text-[10px]" style="background:var(--bg-input);color:var(--text-main)"><i class="fa-solid fa-chart-line"></i></button>
        </div>
      </div>
      <div class="relative h-52"><canvas id="espm-grafico"></canvas>
        <p id="espm-graf-vazio" class="hidden absolute inset-0 flex items-center justify-center text-[11px] opacity-50 text-center px-4">Sem dados no período selecionado.</p>
      </div>
    </div>
    <div class="rounded-2xl border p-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <p class="text-[9px] font-extrabold uppercase tracking-wide opacity-60 mb-2">Meses lançados</p>
      <div id="espm-tabela" class="space-y-1.5"></div>
    </div>
    </div>
    <div id="esp-view-ficha" class="hidden"></div>
    <div id="espm-ajuda" class="hidden fixed inset-0 z-[80] items-center justify-center p-5" style="background:rgba(0,0,0,.78);display:none">
      <div class="rounded-2xl w-full max-w-[430px] max-h-[85vh] flex flex-col" style="background:var(--bg-card);border:1px solid var(--border-color)">
        <div class="flex items-center gap-2 px-4 py-3 border-b shrink-0" style="border-color:var(--border-color)">
          <i class="fa-solid fa-circle-question" style="color:var(--color-primary)"></i>
          <span class="text-xs font-bold flex-1">Ajuda — Relatório Espiritual</span>
          <button onclick="espFecharAjuda()" class="w-7 h-7 rounded-lg cursor-pointer text-xs" style="background:var(--bg-input);color:var(--text-muted)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="p-4 space-y-4 text-[11px] leading-relaxed overflow-y-auto" style="color:var(--text-main)">
          <div>
            <p class="font-bold text-[11px] mb-1" style="color:var(--color-primary)"><i class="fa-solid fa-dove mr-1.5"></i>O que é esta tela?</p>
            <p class="opacity-80">É o <b>Relatório Espiritual mensal do campo</b> — o mesmo formulário de papel que a secretaria preenchia, digitalizado. Cada mês guarda ~50 indicadores: cultos, decisões, batismos, evangelismo, jovens e ação social. Jan–Ago/2026 já vieram importados dos relatórios físicos.</p>
          </div>
          <div>
            <p class="font-bold text-[11px] mb-1.5" style="color:var(--color-primary)"><i class="fa-solid fa-calculator mr-1.5"></i>Os 6 cards — o que cada um soma</p>
            <div class="space-y-1.5 opacity-80">
              <p><b style="color:#38bdf8">Cultos</b> — Doutrina + Público + Ar Livre + Em Lares + E.B.D.</p>
              <p><b style="color:#f472b6">Decisões</b> — Senhores + Senhoras + Adolescentes + Jovens + Crianças</p>
              <p><b style="color:#34d399">Reconcil.</b> — as mesmas 5 faixas de pessoas reconciliadas</p>
              <p><b style="color:#818cf8">Batismos</b> — Espírito Santo (5 faixas) + Nas Águas (4 faixas)</p>
              <p><b style="color:#fbbf24">Evangel.</b> — Visitas (Hospitais + Casa em Casa + Presídios + Desviados) + Alcance (Abordadas + Folhetos + Pontos + Cruzadas)</p>
              <p><b style="color:#f97316">Doações</b> — Cestas + Roupas + Reformas + Casas Construídas</p>
            </div>
            <p class="opacity-60 mt-1.5">Com "Todos os meses" marcado, os cards mostram o <b>acumulado do ano</b>; num mês específico, só aquele mês.</p>
          </div>
          <div>
            <p class="font-bold text-[11px] mb-1.5" style="color:var(--color-primary)"><i class="fa-solid fa-chart-column mr-1.5"></i>O gráfico — 12 indicadores mais detalhados</p>
            <div class="space-y-1.5 opacity-80">
              <p><b style="color:#fb923c">Pentecostal</b> — Tarde Aviv. + Consagração + Campanhas + Vigílias + Milagres + Curas + Renovações</p>
              <p><b style="color:#a78bfa">Bat. Esp. Santo</b> e <b style="color:#818cf8">Bat. nas Águas</b> — separados (nos cards aparecem somados)</p>
              <p><b style="color:#fbbf24">Visitas</b> e <b style="color:#f59e0b">Alcance Evang.</b> — separados (nos cards aparecem somados)</p>
              <p><b style="color:#22d3ee">Jovens</b> / <b style="color:#2dd4bf">Adolescentes</b> — masculino + feminino de cada faixa</p>
              <p><b style="color:#e879f9">Cerimônias</b> — Bodas + 15 anos + Noivados + Casamentos + Apres. Crianças + Óbitos</p>
            </div>
            <p class="opacity-60 mt-1.5">Jovens, Adolescentes e Cerimônias ficam <b>fora</b> dos cards — são demografia/eventos, não movimento. Toque num chip pra trocar o indicador; ▮/∿ alterna colunas e linhas.</p>
          </div>
          <div>
            <p class="font-bold text-[11px] mb-1" style="color:var(--color-primary)"><i class="fa-solid fa-arrow-trend-up mr-1.5"></i>Selos ▲/▼ nos meses</p>
            <p class="opacity-80">Variação contra o <b>mês anterior</b>: <b style="color:#34d399">▲50%</b> cresceu · <b style="color:#f87171">▼20%</b> caiu · <b>=</b> empatou. O primeiro mês não tem selo.</p>
          </div>
          <div>
            <p class="font-bold text-[11px] mb-1" style="color:var(--color-primary)"><i class="fa-solid fa-file-lines mr-1.5"></i>Espelho e PDF</p>
            <p class="opacity-80">Toque num mês pra abrir o <b>espelho</b> — o relatório idêntico ao papel oficial, com todas as tabelas e totais. O botão <b>PDF</b> lá dentro exporta o documento pronto.</p>
          </div>
          <div>
            <p class="font-bold text-[11px] mb-1" style="color:var(--color-primary)"><i class="fa-solid fa-pen mr-1.5"></i>Quem lança e edita</p>
            <p class="opacity-80">O <b>+</b> e o lápis só aparecem pra <b>Administrador</b> e quem tem <b>Secretaria → Espiritual: Operar</b>. Consultor e Membro só visualizam.</p>
          </div>
          <div class="rounded-xl px-3 py-2.5" style="background:var(--color-primary-light);border:1px solid var(--border-color)">
            <p class="opacity-90"><i class="fa-solid fa-lightbulb mr-1.5" style="color:var(--color-primary)"></i><b>Dica:</b> pra conferir de onde veio um número, abra o espelho do mês — cada card é a soma das linhas da tabela correspondente no formulário oficial.</p>
          </div>
        </div>
      </div>
    </div>`;
  espCarregar();
};

window.espAjuda = function(){ const m = el('espm-ajuda'); if (m) { m.classList.remove('hidden'); m.style.display = 'flex'; } };
window.espFecharAjuda = function(){ const m = el('espm-ajuda'); if (m) { m.classList.add('hidden'); m.style.display = 'none'; } };

window.espCarregar = async function(forcar){
  if (ESP.carregando) return;
  if (ESP.carregou && !forcar) { espRender(); return; }
  ESP.carregando = true;
  const kb = el('espm-kpis');
  if (kb && !ESP.meses.length) kb.innerHTML = `<div class="col-span-3 rounded-xl border p-6 text-center" style="border-color:var(--border-color)">
    <i class="fa-solid fa-circle-notch fa-spin text-lg opacity-40 mb-2 block"></i>
    <p class="text-[10px] opacity-50">Carregando relatório espiritual…</p></div>`;
  try {
    const r = await api('listar_relatorio_espiritual', {}, sessao()?.token);
    if (!r?.ok) { toast(r?.erro || 'Falha ao carregar.'); if (kb) kb.innerHTML = `<div class="col-span-3 rounded-xl border p-6 text-center" style="border-color:var(--border-color)"><p class="text-[11px] opacity-60">${r?.erro || 'Falha ao carregar.'}</p></div>`; return; }
    ESP.meses = (r.meses || []).slice().sort((a, b) => (a.ano + String(a.mes_num).padStart(2, '0')).localeCompare(b.ano + String(b.mes_num).padStart(2, '0')));
    ESP.carregou = true;
    espRender();
  } catch(e) {
    toast(e.message || 'Falha ao carregar.');
    if (kb) kb.innerHTML = `<div class="col-span-3 rounded-xl border p-6 text-center" style="border-color:var(--border-color)"><p class="text-[11px] opacity-60">${e.message || 'Sem conexão com a nuvem.'}</p></div>`;
  } finally { ESP.carregando = false; }
  // Banner de progresso do mês — alimenta o topo do panorama (background)
  if (espPodeEditar() && !ESPC.carregou && !ESPC.carregando) espcCarregar();
};

/* Banner "Lançamento do mês" no topo do panorama: X/47 fichas + atalho. */
function espcBanner(){
  const elb = el('espm-prog');
  if (!elb || !espPodeEditar() || !ESPC.carregou) { if (elb) elb.innerHTML = ''; return; }
  const h = new Date();
  const mk = _espcKey(h.getFullYear(), h.getMonth() + 1);
  const dd = ESPC.dados[mk] || {};
  const lanc = ESP_FICHAS.filter(f => _espChaves.some(k => +(dd[f.nome] || {})[k] > 0)).length;
  const tot = ESP_FICHAS.reduce((t, f) => t + _espChaves.reduce((x, k) => x + (+((dd[f.nome] || {})[k]) || 0), 0), 0);
  const completo = lanc === ESP_FICHAS.length;
  elb.innerHTML = `<div class="rounded-2xl border p-3 mb-3 flex items-center gap-3 cursor-pointer" style="background:var(--bg-card);border-color:${completo ? 'rgba(34,197,94,.4)' : 'var(--border-color)'}" onclick="espView('ficha')">
    <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background:${completo ? 'rgba(34,197,94,.15)' : 'rgba(217,119,6,.12)'}">
      <i class="fa-solid ${completo ? 'fa-circle-check text-emerald-500' : 'fa-file-pen'} text-sm" style="color:${completo ? '' : 'var(--color-primary)'}"></i></div>
    <div class="flex-1 min-w-0">
      <p class="text-[11px] font-extrabold">Lançamento de ${ESP_MESES[h.getMonth()]}</p>
      <p class="text-[9px]" style="color:var(--text-muted)">${completo ? `Completo — ${tot} registros consolidados` : `${lanc} de ${ESP_FICHAS.length} fichas lançadas · toque pra continuar`}</p>
    </div>
    <i class="fa-solid fa-chevron-right text-[10px] opacity-40"></i>
  </div>`;
}

function _espFiltrados(){
  if (ESP.selMes === 'todos') return ESP.meses;
  return ESP.meses.filter(m => m.id === ESP.selMes);
}

window.espSelMes = function(id){ ESP.selMes = id; espRender(); };
window.espSelInd = function(id){ ESP.selInd = id; espRender(); };

window.espFormato = function(f){
  ESP.formato = f;
  const b = el('espm-fmt-bar'), l = el('espm-fmt-line');
  if (b) { b.style.background = f === 'bar' ? 'var(--color-primary)' : 'var(--bg-input)'; b.style.color = f === 'bar' ? '#fff' : 'var(--text-main)'; }
  if (l) { l.style.background = f === 'line' ? 'var(--color-primary)' : 'var(--bg-input)'; l.style.color = f === 'line' ? '#fff' : 'var(--text-main)'; }
  espRender();
};

const _chip = (id, rotulo, sel, fn, cor) => `
  <button onclick="${fn}('${id}')" class="shrink-0 px-3 py-1.5 rounded-full text-[10px] font-bold cursor-pointer border transition"
    style="${sel ? `background:${cor || 'var(--color-primary)'};color:#fff;border-color:transparent` : 'background:var(--bg-input);color:var(--text-muted);border-color:var(--border-color)'}">${rotulo}</button>`;

window.espRender = function(){
  // Filtro de mês: chips tocáveis
  const mb = el('espm-meses');
  if (mb) mb.innerHTML =
    _chip('todos', 'Todos os meses', ESP.selMes === 'todos', 'espSelMes') +
    ESP.meses.map(m => _chip(m.id, m.mes.slice(0, 3) + '/' + m.ano.slice(2), ESP.selMes === m.id, 'espSelMes')).join('');
  const filtrados = _espFiltrados();

  // KPIs
  const kpis = [
    ['Cultos', ESP_METRICAS[0][4], 'fa-church', '#38bdf8'], ['Decisões', ESP_METRICAS[2][4], 'fa-heart', '#f472b6'],
    ['Reconcil.', ESP_METRICAS[3][4], 'fa-handshake-angle', '#34d399'],
    ['Batismos', r => ESP_METRICAS[4][4](r) + ESP_METRICAS[5][4](r), 'fa-water', '#818cf8'],
    ['Evangel.', r => ESP_METRICAS[6][4](r) + ESP_METRICAS[7][4](r), 'fa-bullhorn', '#fbbf24'],
    ['Doações', ESP_METRICAS[11][4], 'fa-gift', '#f97316'],
  ];
  const kb = el('espm-kpis');
  if (kb) kb.innerHTML = kpis.map(([rot, fn, ico, cor]) => {
    const v = filtrados.reduce((t, r) => t + fn(r), 0);
    return `<div class="rounded-xl border p-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex items-center gap-1"><i class="fa-solid ${ico} text-[8px]" style="color:${cor}"></i>
        <span class="text-[8px] font-extrabold uppercase tracking-wide" style="color:${cor}">${rot}</span></div>
      <p class="text-lg font-extrabold mt-0.5">${v.toLocaleString('pt-BR')}</p></div>`;
  }).join('');

  // Chips de indicador
  const ib = el('espm-inds');
  if (ib) ib.innerHTML = ESP_METRICAS.map(([id, rot, , cor]) => _chip(id, rot, ESP.selInd === id, 'espSelInd', cor)).join('');
  const met = ESP_METRICAS.find(m => m[0] === ESP.selInd) || ESP_METRICAS[0];
  const gt = el('espm-graf-titulo'); if (gt) gt.textContent = met[1];

  // Gráfico
  const ctx = el('espm-grafico')?.getContext('2d');
  const vazio = el('espm-graf-vazio');
  if (ctx && typeof Chart !== 'undefined') {
    if (ESP.grafico) ESP.grafico.destroy();
    ESP.grafico = null;
    const dados = filtrados.map(m => met[4](m));
    if (vazio) vazio.classList.toggle('hidden', filtrados.length > 0);
    if (filtrados.length) ESP.grafico = new Chart(ctx, {
      type: ESP.formato,
      data: { labels: filtrados.map(m => m.mes.slice(0, 3)),
        datasets: [{ label: met[1], data: dados,
          backgroundColor: ESP.formato === 'bar' ? 'rgba(244,114,182,.7)' : 'rgba(244,114,182,.15)',
          borderColor: '#f472b6', borderWidth: 2, fill: ESP.formato === 'line', tension: .35, pointRadius: 3 }] },
      options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
    });
  }

  // Cards dos meses (com comparativo vs mês anterior)
  const tb = el('espm-tabela');
  if (tb) tb.innerHTML = filtrados.length ? filtrados.map(m => {
    const idx = ESP.meses.findIndex(x => x.id === m.id);
    const prev = idx > 0 ? ESP.meses[idx - 1] : {};
    const stats = [
      [ESP_METRICAS[0][4](m), ESP_METRICAS[0][4](prev), '#38bdf8', 'cultos'],
      [ESP_METRICAS[2][4](m), ESP_METRICAS[2][4](prev), '#f472b6', 'decisões'],
      [ESP_METRICAS[3][4](m), ESP_METRICAS[3][4](prev), '#34d399', 'reconcil.'],
      [ESP_METRICAS[4][4](m) + ESP_METRICAS[5][4](m), ESP_METRICAS[4][4](prev) + ESP_METRICAS[5][4](prev), '#818cf8', 'batismos'],
      [ESP_METRICAS[6][4](m) + ESP_METRICAS[7][4](m), ESP_METRICAS[6][4](prev) + ESP_METRICAS[7][4](prev), '#fbbf24', 'evangelismo'],
    ];
    return `<div class="rounded-xl border px-3 py-2.5 cursor-pointer" style="border-color:var(--border-color)" onclick="espAbrirEspelho('${m.id}')">
      <div class="flex items-center gap-2">
        <p class="flex-1 text-[12px] font-extrabold">${m.mes} <span class="opacity-50 font-semibold">${m.ano}</span></p>
        <i class="fa-solid fa-file-lines text-[10px] opacity-40"></i>
        ${espPodeEditar() ? `<button onclick="event.stopPropagation();espAbrirForm('${m.id}')" class="w-7 h-7 rounded-lg border text-[10px] cursor-pointer shrink-0" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-pen"></i></button>` : ''}
      </div>
      <div class="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-[9px]" style="color:var(--text-muted)">
        ${stats.map(([v, ant, cor, rot]) => `<span><b style="color:${cor}">${v}</b> ${rot} ${_espDelta(v, ant)}</span>`).join('')}
      </div>
    </div>`;
  }).join('') : `<div class="rounded-xl border border-dashed p-6 text-center" style="border-color:var(--border-color)">
      <i class="fa-solid fa-inbox text-xl opacity-30 mb-2 block"></i>
      <p class="text-[11px] opacity-50">Nenhum mês lançado neste período.</p>
      ${espPodeEditar() ? `<button onclick="espAbrirForm()" class="mt-3 px-4 py-2 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:var(--color-primary)">Lançar agora</button>` : ''}
    </div>`;
};

/* Comparativo mês a mês: badge ▲/▼ vs mês anterior. */
function _espDelta(v, ant){
  if (!ant || ant <= 0) return '';
  const d = Math.round((v - ant) / ant * 100);
  if (d === 0) return '<span class="opacity-40">=</span>';
  return d > 0 ? `<b style="color:#34d399">▲${d}%</b>` : `<b style="color:#f87171">▼${Math.abs(d)}%</b>`;
}

/* Espelho fiel do relatório físico na tela. */
const _espLinha = (rot, v) => `<tr><td class="py-0.5 pr-2">${rot}</td><td class="py-0.5 text-right font-bold w-12">${String(v).padStart(2, '0')}</td></tr>`;
const _espTotal = v => `<tr class="border-t" style="border-color:#94a3b8"><td class="py-0.5 pr-2 font-extrabold">TOTAL</td><td class="py-0.5 text-right font-extrabold">${String(v).padStart(2, '0')}</td></tr>`;
const _espBloco = (titulo, linhas, total) => `<div class="border border-slate-400">
  <p class="px-2 py-1 text-[9px] font-extrabold uppercase bg-slate-100 text-slate-700 border-b border-slate-400">${titulo}</p>
  <table class="w-full text-[10px] text-slate-800">${linhas.map(([r, v]) => _espLinha(r, v)).join('')}${total !== null ? _espTotal(total) : ''}</table></div>`;

window.espAbrirEspelho = function(id){
  const m = ESP.meses.find(x => x.id === id);
  if (!m) return;
  const tot = ks => _som(m, ks);
  const K = { cultos: ['cultos_doutrina','cultos_publico','cultos_ar_livre','cultos_em_lares','cultos_ebd'],
    pent: ['pent_tarde_avivamento','pent_consagracao_geral','pent_campanhas_oracao','pent_vigilias','pent_milagres','pent_curas_divinas','pent_renovacoes'],
    dec: ['dec_senhores','dec_senhoras','dec_adolescentes','dec_jovens','dec_criancas'],
    rec: ['rec_senhores','rec_senhoras','rec_adolescentes','rec_jovens','rec_criancas'],
    bes: ['bes_senhores','bes_senhoras','bes_adolescentes','bes_jovens','bes_criancas'],
    bag: ['bag_senhores','bag_senhoras','bag_adolescentes','bag_jovens'],
    vis: ['ev_hospitais','ev_casa_em_casa','ev_presidios','ev_desviados'],
    out: ['ev_abordadas','ev_folhetos','ev_pontos_pregacao','ev_cruzadas'],
    cer: ['cer_bodas','cer_anivers15','cer_noivados','cer_casamentos','cer_apres_criancas','cer_obitos'],
    doa: ['doa_cestas','doa_roupas','doa_reformas','doa_casas'] };
  el('esp-espelho')?.remove();
  document.body.insertAdjacentHTML('beforeend', `
    <div id="esp-espelho" class="fixed inset-0 z-[99] flex items-end justify-center" style="background:rgba(0,0,0,.6);backdrop-filter:blur(3px)">
      <div class="w-full max-w-md rounded-t-3xl max-h-[94vh] flex flex-col bg-slate-50" style="border:1px solid var(--border-color)">
        <div class="flex items-center gap-2.5 p-3 border-b border-slate-300 shrink-0">
          <button onclick="document.getElementById('esp-espelho').remove()" class="w-8 h-8 rounded-xl border border-slate-300 text-xs cursor-pointer shrink-0 text-slate-600"><i class="fa-solid fa-arrow-left"></i></button>
          <p class="flex-1 text-[12px] font-extrabold text-slate-800">Espelho — ${m.mes}/${m.ano}</p>
          <button onclick="espExportarPdf('${m.id}')" class="px-3 h-8 rounded-xl text-[10px] font-bold text-white cursor-pointer shrink-0" style="background:#0284c7"><i class="fa-solid fa-file-pdf mr-1"></i>PDF</button>
          <button onclick="document.getElementById('esp-espelho').remove()" class="w-8 h-8 rounded-xl border border-slate-300 text-xs cursor-pointer shrink-0 text-slate-600"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="overflow-y-auto p-3">
          <div class="bg-white border-2 border-slate-500 text-slate-900 p-3 space-y-2 text-[10px]">
            <div class="text-center leading-tight">
              <p class="text-[11px] font-extrabold">IGREJA EVANGÉLICA ASSEMBLEIA DE DEUS</p>
              <p class="text-[8px]">Sede Nacional · Presidente: Pastor Isamar Pessoa Ramalho</p>
              <p class="text-[9px] font-bold">AD BRASIL RORAINÓPOLIS - SETOR 14</p>
            </div>
            <p class="text-center text-[11px] font-extrabold border-y-2 border-slate-500 py-1">RELATÓRIO ESPIRITUAL</p>
            <table class="w-full text-[9px] border border-slate-400">
              <tr><td class="border border-slate-400 px-1.5 py-0.5"><b>CAMPO:</b> ${m.campo || 'RORAINÓPOLIS'}</td><td class="border border-slate-400 px-1.5 py-0.5 w-20"><b>SETOR:</b> ${m.setor || '14'}</td></tr>
              <tr><td class="border border-slate-400 px-1.5 py-0.5"><b>MÊS:</b> ${String(m.mes || '').toUpperCase()}</td><td class="border border-slate-400 px-1.5 py-0.5"><b>ANO:</b> ${m.ano}</td></tr>
              <tr><td class="border border-slate-400 px-1.5 py-0.5" colspan="2"><b>ENDEREÇO:</b> ${m.endereco || '—'}</td></tr>
            </table>
            <p class="text-center text-[10px] font-extrabold border-y-2 border-slate-500 py-0.5">MOVIMENTO ESPIRITUAL</p>
            <div class="grid grid-cols-2 gap-2">
              ${_espBloco('Cultos', [['Doutrina',m.cultos_doutrina],['Público',m.cultos_publico],['Ar Livre',m.cultos_ar_livre],['Em Lares',m.cultos_em_lares],['E.B.D.',m.cultos_ebd]], tot(K.cultos))}
              ${_espBloco('Pentecostal/Outros', [['Tarde Aviv.',m.pent_tarde_avivamento],['Consagração',m.pent_consagracao_geral],['Camp. Oração',m.pent_campanhas_oracao],['Vigílias',m.pent_vigilias],['Milagres',m.pent_milagres],['Curas Divinas',m.pent_curas_divinas],['Renovações',m.pent_renovacoes]], null)}
            </div>
            <div class="grid grid-cols-2 gap-2">
              ${_espBloco('Decisões', [['Senhores',m.dec_senhores],['Senhoras',m.dec_senhoras],['Adolescentes',m.dec_adolescentes],['Jovens',m.dec_jovens],['Crianças',m.dec_criancas]], tot(K.dec))}
              ${_espBloco('Reconciliações', [['Senhores',m.rec_senhores],['Senhoras',m.rec_senhoras],['Adolescentes',m.rec_adolescentes],['Jovens',m.rec_jovens],['Crianças',m.rec_criancas]], tot(K.rec))}
            </div>
            <p class="text-center text-[10px] font-extrabold border-y-2 border-slate-500 py-0.5">BATISMOS</p>
            <div class="grid grid-cols-2 gap-2">
              ${_espBloco('Espírito Santo', [['Senhores',m.bes_senhores],['Senhoras',m.bes_senhoras],['Adolescentes',m.bes_adolescentes],['Jovens',m.bes_jovens],['Crianças',m.bes_criancas]], tot(K.bes))}
              ${_espBloco('Nas Águas', [['Senhores',m.bag_senhores],['Senhoras',m.bag_senhoras],['Adolescentes',m.bag_adolescentes],['Jovens',m.bag_jovens]], tot(K.bag))}
            </div>
            <p class="text-center text-[10px] font-extrabold border-y-2 border-slate-500 py-0.5">EVANGELISMO</p>
            <div class="grid grid-cols-2 gap-2">
              ${_espBloco('Visitas', [['Hospitais/Pessoas',m.ev_hospitais],['Casa em Casa',m.ev_casa_em_casa],['Presídios',m.ev_presidios],['Desviados',m.ev_desviados]], tot(K.vis))}
              ${_espBloco('Outros', [['Pessoas Abordadas',m.ev_abordadas],['Folhetos',m.ev_folhetos],['Pontos Pregação',m.ev_pontos_pregacao],['Cruzadas Evang.',m.ev_cruzadas]], tot(K.out))}
            </div>
            <p class="text-center text-[10px] font-extrabold border-y-2 border-slate-500 py-0.5">DEPARTAMENTO DE JOVENS E ADOLESCENTES</p>
            <div class="grid grid-cols-2 gap-2">
              ${_espBloco('Jovens', [['Masculino',m.jovens_masc],['Feminino',m.jovens_fem]], (+m.jovens_masc||0)+(+m.jovens_fem||0))}
              ${_espBloco('Adolescentes', [['Masculino',m.adol_masc],['Feminino',m.adol_fem]], (+m.adol_masc||0)+(+m.adol_fem||0))}
            </div>
            <p class="text-center text-[10px] font-extrabold border-y-2 border-slate-500 py-0.5">MOVIMENTO SOCIAL</p>
            <div class="grid grid-cols-2 gap-2">
              ${_espBloco('Cerimônias', [['Bodas Ouro/Prata',m.cer_bodas],['Anivers. 15 Anos',m.cer_anivers15],['Noivados',m.cer_noivados],['Casamentos',m.cer_casamentos],['Apres. Crianças',m.cer_apres_criancas],['Óbitos/Fúnebre',m.cer_obitos]], tot(K.cer))}
              ${_espBloco('Doações', [['Cestas Básicas',m.doa_cestas],['Peças de Roupas',m.doa_roupas],['Reformas de Casas',m.doa_reformas],['Casas Construídas',m.doa_casas]], tot(K.doa))}
            </div>
          </div>
        </div>
      </div>
    </div>`);
  el('esp-espelho').addEventListener('click', e => { if (e.target.id === 'esp-espelho') el('esp-espelho').remove(); });
};

/* Exporta o espelho em PDF (jsPDF + autotable já carregados). */
window.espExportarPdf = function(id){
  const m = ESP.meses.find(x => x.id === id);
  if (!m) return;
  if (typeof window.jspdf === 'undefined') { toast('Biblioteca de PDF não carregou.'); return; }
  const doc = new window.jspdf.jsPDF();
  const cx = doc.internal.pageSize.getWidth() / 2;
  let y = 12;
  doc.setFontSize(12); doc.setFont(undefined, 'bold');
  doc.text('IGREJA EVANGELICA ASSEMBLEIA DE DEUS', cx, y, { align: 'center' }); y += 5;
  doc.setFontSize(8); doc.setFont(undefined, 'normal');
  doc.text('Sede Nacional - Presidente: Pastor Isamar Pessoa Ramalho', cx, y, { align: 'center' }); y += 4;
  doc.setFont(undefined, 'bold');
  doc.text('AD BRASIL RORAINOPOLIS - SETOR 14', cx, y, { align: 'center' }); y += 7;
  doc.setFontSize(11);
  doc.text('RELATORIO ESPIRITUAL', cx, y, { align: 'center' }); y += 5;
  doc.setFontSize(8); doc.setFont(undefined, 'normal');
  doc.text(`CAMPO: ${m.campo || 'RORAINOPOLIS'}    SETOR: ${m.setor || '14'}    MES: ${String(m.mes).toUpperCase()}    ANO: ${m.ano}`, cx, y, { align: 'center' }); y += 4;
  doc.text(`ENDERECO: ${m.endereco || '—'}`, cx, y, { align: 'center' }); y += 2;
  const tab = (titulo, linhas, total) => {
    doc.autoTable({ startY: y + 2, head: [[titulo, '']], body: linhas.concat(total !== null ? [['TOTAL', total]] : []),
      theme: 'grid', styles: { fontSize: 7.5, cellPadding: 1.2 }, headStyles: { fillColor: [226, 232, 240], textColor: 20, fontStyle: 'bold', halign: 'center' },
      columnStyles: { 1: { halign: 'right', cellWidth: 18 } }, margin: { left: 14, right: 14 },
      didParseCell: d => { if (d.row.raw[0] === 'TOTAL') d.cell.styles.fontStyle = 'bold'; } });
    y = doc.lastAutoTable.finalY;
  };
  const L = (r, v) => [r, String(v).padStart(2, '0')];
  tab('CULTOS', [L('Doutrina',m.cultos_doutrina),L('Publico',m.cultos_publico),L('Ar Livre',m.cultos_ar_livre),L('Em Lares',m.cultos_em_lares),L('E.B.D.',m.cultos_ebd)], _som(m,['cultos_doutrina','cultos_publico','cultos_ar_livre','cultos_em_lares','cultos_ebd']));
  tab('MOVIMENTO PENTECOSTAL', [L('Tarde de Avivamento',m.pent_tarde_avivamento),L('Consagracao Geral',m.pent_consagracao_geral),L('Campanhas de Oracao',m.pent_campanhas_oracao),L('Vigilias',m.pent_vigilias),L('Milagres',m.pent_milagres),L('Curas Divinas',m.pent_curas_divinas),L('Renovacoes',m.pent_renovacoes)], null);
  tab('DECISOES', [L('Senhores',m.dec_senhores),L('Senhoras',m.dec_senhoras),L('Adolescentes',m.dec_adolescentes),L('Jovens',m.dec_jovens),L('Criancas',m.dec_criancas)], _som(m,['dec_senhores','dec_senhoras','dec_adolescentes','dec_jovens','dec_criancas']));
  tab('RECONCILIACOES', [L('Senhores',m.rec_senhores),L('Senhoras',m.rec_senhoras),L('Adolescentes',m.rec_adolescentes),L('Jovens',m.rec_jovens),L('Criancas',m.rec_criancas)], _som(m,['rec_senhores','rec_senhoras','rec_adolescentes','rec_jovens','rec_criancas']));
  tab('BATISMO - ESPIRITO SANTO', [L('Senhores',m.bes_senhores),L('Senhoras',m.bes_senhoras),L('Adolescentes',m.bes_adolescentes),L('Jovens',m.bes_jovens),L('Criancas',m.bes_criancas)], _som(m,['bes_senhores','bes_senhoras','bes_adolescentes','bes_jovens','bes_criancas']));
  tab('BATISMO - NAS AGUAS', [L('Senhores',m.bag_senhores),L('Senhoras',m.bag_senhoras),L('Adolescentes',m.bag_adolescentes),L('Jovens',m.bag_jovens)], _som(m,['bag_senhores','bag_senhoras','bag_adolescentes','bag_jovens']));
  tab('EVANGELISMO - VISITAS', [L('Hospitais/Pessoas',m.ev_hospitais),L('Casa em Casa',m.ev_casa_em_casa),L('Presidios',m.ev_presidios),L('Desviados',m.ev_desviados)], _som(m,['ev_hospitais','ev_casa_em_casa','ev_presidios','ev_desviados']));
  tab('EVANGELISMO - OUTROS', [L('Pessoas Abordadas',m.ev_abordadas),L('Folhetos Distribuidos',m.ev_folhetos),L('Pontos de Pregacao',m.ev_pontos_pregacao),L('Cruzadas Evangelisticas',m.ev_cruzadas)], _som(m,['ev_abordadas','ev_folhetos','ev_pontos_pregacao','ev_cruzadas']));
  tab('DEPARTAMENTO - JOVENS', [L('Masculino',m.jovens_masc),L('Feminino',m.jovens_fem)], (+m.jovens_masc||0)+(+m.jovens_fem||0));
  tab('DEPARTAMENTO - ADOLESCENTES', [L('Masculino',m.adol_masc),L('Feminino',m.adol_fem)], (+m.adol_masc||0)+(+m.adol_fem||0));
  tab('MOVIMENTO SOCIAL - CERIMONIAS', [L('Bodas Ouro/Prata',m.cer_bodas),L('Anivers. 15 Anos',m.cer_anivers15),L('Noivados',m.cer_noivados),L('Casamentos',m.cer_casamentos),L('Apres. Criancas',m.cer_apres_criancas),L('Obitos/Funebre',m.cer_obitos)], _som(m,['cer_bodas','cer_anivers15','cer_noivados','cer_casamentos','cer_apres_criancas','cer_obitos']));
  tab('MOVIMENTO SOCIAL - DOACOES', [L('Cestas Basicas',m.doa_cestas),L('Pecas de Roupas',m.doa_roupas),L('Reformas de Casas',m.doa_reformas),L('Casas Construidas',m.doa_casas)], _som(m,['doa_cestas','doa_roupas','doa_reformas','doa_casas']));
  y = doc.lastAutoTable.finalY + 14;
  doc.setFontSize(8);
  doc.line(25, y, 85, y); doc.line(125, y, 185, y);
  doc.text('Secretario(a) do Campo', 55, y + 4, { align: 'center' });
  doc.text('Pastor(a) do Campo', 155, y + 4, { align: 'center' });
  doc.save(`Relatorio Espiritual_${m.mes}_${m.ano}.pdf`);
  toast('PDF de ' + m.mes + '/' + m.ano + ' gerado.');
};

window.espAbrirForm = function(id){
  el('esp-sheet')?.remove();
  const reg = id ? ESP.meses.find(m => m.id === id) : null;
  const hoje = new Date();
  document.body.insertAdjacentHTML('beforeend', `
    <div id="esp-sheet" class="fixed inset-0 z-[99] flex items-end justify-center" style="background:rgba(0,0,0,.6);backdrop-filter:blur(3px)">
      <div class="w-full max-w-md rounded-t-3xl max-h-[92vh] flex flex-col" style="background:var(--bg-card);border:1px solid var(--border-color)">
        <div class="flex items-center gap-2.5 p-4 border-b shrink-0" style="border-color:var(--border-color)">
          <button onclick="document.getElementById('esp-sheet').remove()" class="w-8 h-8 rounded-xl border text-xs cursor-pointer shrink-0" style="border-color:var(--border-color)"><i class="fa-solid fa-arrow-left"></i></button>
          <p class="flex-1 text-[13px] font-extrabold">${reg ? 'Editar ' + reg.mes + '/' + reg.ano : 'Lançar relatório do mês'}</p>
          <button onclick="document.getElementById('esp-sheet').remove()" class="w-8 h-8 rounded-xl border text-xs cursor-pointer shrink-0" style="border-color:var(--border-color)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="px-4 pt-3 shrink-0">
          <p class="text-[9px] font-extrabold uppercase tracking-wide opacity-60 mb-1.5">Mês do relatório</p>
          <div class="flex gap-1.5 overflow-x-auto pb-1" style="scrollbar-width:none" id="esp-f-meses">
            ${ESP_MESES.map((m, i) => {
              const mm = i + 1, sel = reg ? reg.mes_num === mm : hoje.getMonth() === i;
              return `<button data-mes="${mm}" onclick="espSelMesForm(${mm})" class="esp-mes-chip shrink-0 px-3 py-1.5 rounded-full text-[10px] font-bold cursor-pointer border"
                style="${sel ? 'background:var(--color-primary);color:#fff;border-color:transparent' : 'background:var(--bg-input);color:var(--text-muted);border-color:var(--border-color)'}">${m.slice(0, 3)}</button>`;
            }).join('')}
          </div>
          <input type="hidden" id="esp-f-mes" value="${reg ? reg.mes_num : hoje.getMonth() + 1}">
          <div class="flex gap-1.5 mt-2" id="esp-f-anos">
            ${[hoje.getFullYear() - 1, hoje.getFullYear(), hoje.getFullYear() + 1].map(y => {
              const sel = String(reg ? +reg.ano : hoje.getFullYear()) === String(y);
              return `<button data-ano="${y}" onclick="espSelAnoForm(${y})" class="esp-ano-chip flex-1 px-3 py-1.5 rounded-full text-[10px] font-bold cursor-pointer border"
                style="${sel ? 'background:var(--color-primary);color:#fff;border-color:transparent' : 'background:var(--bg-input);color:var(--text-muted);border-color:var(--border-color)'}">${y}</button>`;
            }).join('')}
          </div>
          <input type="hidden" id="esp-f-ano" value="${reg ? reg.ano : hoje.getFullYear()}">
        </div>
        <div class="overflow-y-auto p-4 space-y-3">
          ${ESP_GRUPOS.map(g => `
            <div class="rounded-xl border p-3" style="border-color:var(--border-color)">
              <p class="text-[10px] font-extrabold uppercase tracking-wide mb-2" style="color:var(--color-primary)"><i class="fa-solid ${g.i} mr-1"></i>${g.t}</p>
              <div class="grid grid-cols-3 gap-1.5">
                ${g.c.map(([k, rot]) => `<label class="space-y-0.5"><span class="block text-[8px] font-bold uppercase opacity-60 truncate">${rot}</span>
                  <input data-esp="${k}" type="number" min="0" inputmode="numeric" value="${reg ? (+reg[k] || 0) : 0}"
                    class="w-full px-1.5 py-2 rounded-lg border text-xs text-center font-bold" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"></label>`).join('')}
              </div>
            </div>`).join('')}
        </div>
        <div class="p-4 border-t shrink-0" style="border-color:var(--border-color)">
          <button onclick="espSalvar()" class="w-full py-3 rounded-xl text-[12px] font-extrabold text-white cursor-pointer" style="background:var(--color-primary)"><i class="fa-solid fa-floppy-disk mr-1"></i>Salvar relatório</button>
        </div>
      </div>
    </div>`);
  el('esp-sheet').addEventListener('click', e => { if (e.target.id === 'esp-sheet') el('esp-sheet').remove(); });
};

window.espSelMesForm = function(mm){
  el('esp-f-mes').value = mm;
  document.querySelectorAll('#esp-f-meses .esp-mes-chip').forEach(c => {
    const sel = +c.dataset.mes === mm;
    c.style.background = sel ? 'var(--color-primary)' : 'var(--bg-input)';
    c.style.color = sel ? '#fff' : 'var(--text-muted)';
    c.style.borderColor = sel ? 'transparent' : 'var(--border-color)';
  });
};
window.espSelAnoForm = function(y){
  el('esp-f-ano').value = y;
  document.querySelectorAll('#esp-f-anos .esp-ano-chip').forEach(c => {
    const sel = +c.dataset.ano === y;
    c.style.background = sel ? 'var(--color-primary)' : 'var(--bg-input)';
    c.style.color = sel ? '#fff' : 'var(--text-muted)';
    c.style.borderColor = sel ? 'transparent' : 'var(--border-color)';
  });
};

/* ============ VISÃO FICHA — lançamento corrido por congregação/pastor ============ */
window.espView = function(v){
  ESP.view = v;
  const vc = el('esp-view-campo'), vf = el('esp-view-ficha');
  if (vc) vc.classList.toggle('hidden', v === 'ficha');
  if (vf) vf.classList.toggle('hidden', v !== 'ficha');
  const bc = el('esp-view-btn-campo'), bf = el('esp-view-btn-ficha');
  const on = 'background:var(--color-primary);color:#fff', off = 'background:var(--bg-input);color:var(--text-muted)';
  if (bc) bc.style.cssText = v === 'campo' ? on : off;
  if (bf) bf.style.cssText = v === 'ficha' ? on : off;
  const bn = el('esp-btn-novo');
  if (bn) bn.style.display = v === 'ficha' ? 'none' : '';
  if (v === 'ficha') espcCarregar();
};

window.espcCarregar = async function(forcar){
  if (ESPC.carregando) return;
  if (!ESPC.mesKey) {
    const h = new Date();
    ESPC.mesKey = _espcKey(h.getFullYear(), h.getMonth() + 1);
  }
  if (ESPC.carregou && !forcar) { espcRender(); return; }
  ESPC.carregando = true;
  const vf = el('esp-view-ficha');
  if (vf && !Object.keys(ESPC.dados).length)
    vf.innerHTML = `<div class="rounded-2xl border p-8 text-center" style="border-color:var(--border-color)">
      <i class="fa-solid fa-circle-notch fa-spin text-lg opacity-40 mb-2 block"></i>
      <p class="text-[10px] opacity-50">Carregando fichas…</p></div>`;
  try {
    const r = await api('listar_esp_congregacoes', {}, sessao()?.token);
    if (!r?.ok) { toast(r?.erro || 'Falha ao carregar fichas.'); ESPC.carregando = false; return; }
    ESPC.dados = r.dados || {};
    ESPC.carregou = true;
    espcRender();
  } catch(e) { toast(e.message || 'Sem conexão com a nuvem.'); }
  finally { ESPC.carregando = false; }
  espcBanner();
};

window.espcNavMes = function(d){
  const [a, m] = ESPC.mesKey.split('-').map(Number);
  const dt = new Date(a, m - 1 + d, 1);
  ESPC.mesKey = _espcKey(dt.getFullYear(), dt.getMonth() + 1);
  ESPC.idx = 0;
  espcRender();
};
window.espcNavCong = function(d){ espcIrCong((ESPC.idx + d + ESP_FICHAS.length) % ESP_FICHAS.length); };
window.espcIrCong = function(i){ ESPC.idx = i; espcRender(); };

window.espcRender = function(){
  const vf = el('esp-view-ficha');
  if (!vf) return;
  const podeEdit = espPodeEditar();
  const [ano, mm] = ESPC.mesKey.split('-');
  const f = ESP_FICHAS[ESPC.idx];
  const rec = _espcRec(f.nome);
  const tot = _espcTot(f.nome);
  const lancadas = _espcLancadas();
  // Lista rápida (sheet) para pular de congregação
  const lista = [
    { rot: 'CAMPO', itens: [ESP_FICHAS[0]] },
    { rot: 'PASTORES DE CONSELHO', itens: ESP_FICHAS.filter(x => x.tipo === 'pastor') },
    ...ESP_CONSELHOS.map(c => ({ rot: c.toUpperCase(), itens: ESP_CONS_MAP[c].map(n => ({ nome: n, conselho: c, tipo: 'cong' })) })),
  ];
  vf.innerHTML = `
    <div class="flex items-center gap-1.5 mb-2.5">
      <button onclick="espcNavMes(-1)" class="w-9 h-9 rounded-xl border text-xs cursor-pointer shrink-0" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-chevron-left"></i></button>
      <p class="flex-1 text-center text-[12px] font-extrabold rounded-xl border py-2" style="border-color:var(--border-color);background:var(--bg-card)">${ESP_MESES[+mm - 1]} / ${ano}</p>
      <button onclick="espcNavMes(1)" class="w-9 h-9 rounded-xl border text-xs cursor-pointer shrink-0" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-chevron-right"></i></button>
    </div>
    <div class="rounded-2xl border p-3 mb-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex items-center gap-2">
        <button onclick="espcNavCong(-1)" class="w-10 h-10 rounded-xl border text-sm cursor-pointer shrink-0" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-chevron-left"></i></button>
        <div class="flex-1 text-center min-w-0" onclick="espcAbrirLista()">
          <p class="text-[14px] font-extrabold truncate ${f.tipo !== 'cong' ? 'text-pink-500' : ''}">${f.tipo === 'campo' ? '<i class="fa-solid fa-flag mr-1"></i>' : f.tipo === 'pastor' ? '<i class="fa-solid fa-user-tie mr-1"></i>' : ''}${f.nome}</p>
          <p class="text-[8px] uppercase tracking-widest opacity-50">${f.conselho}</p>
          <p class="text-[9px] font-extrabold mt-0.5 ${tot ? 'text-emerald-600' : 'text-amber-500'}">${tot ? `✔ lançada — ${tot} registros` : 'aguardando lançamento'}</p>
        </div>
        <button onclick="espcNavCong(1)" class="w-10 h-10 rounded-xl border text-sm cursor-pointer shrink-0" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-chevron-right"></i></button>
      </div>
      <div class="flex gap-[3px] mt-2.5">
        ${ESP_FICHAS.map((x, i) => `<span class="flex-1 h-1 rounded-full" style="background:${i === ESPC.idx ? 'var(--color-primary)' : _espcTot(x.nome) > 0 ? '#22c55e' : 'var(--bg-input)'}"></span>`).join('')}
      </div>
      <p class="text-[9px] text-center mt-1.5" style="color:var(--text-muted)">${lancadas} de ${ESP_FICHAS.length} fichas lançadas</p>
    </div>
    ${ESP_GRUPOS.map(g => {
      const tg = _espcTotGrupo(g, f.nome);
      return `<div class="rounded-2xl border p-3 mb-2" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex items-center justify-between mb-1.5">
          <p class="text-[9px] font-extrabold uppercase tracking-wide" style="color:var(--color-primary)"><i class="fa-solid ${g.i} mr-1"></i>${g.t}</p>
          ${tg ? `<p class="text-[10px] font-extrabold" style="color:var(--color-primary)">${tg}</p>` : ''}
        </div>
        ${g.c.map(([k, rot]) => `<div class="flex items-center gap-2.5 py-0.5">
          <label class="flex-1 text-[11.5px] font-semibold">${rot}</label>
          <input data-espc="${k}" type="number" min="0" inputmode="numeric" value="${+rec[k] || 0}" ${podeEdit ? '' : 'disabled'}
            class="w-[72px] px-1.5 py-2 rounded-lg border text-sm text-center font-extrabold ${+rec[k] > 0 ? 'border-emerald-300' : ''}"
            style="background:${+rec[k] > 0 ? 'rgba(34,197,94,.08)' : 'var(--bg-input)'};border-color:${+rec[k] > 0 ? '#bbf7d0' : 'var(--border-color)'};color:var(--text-main)">
        </div>`).join('')}
      </div>`;
    }).join('')}
    <div class="sticky bottom-2 rounded-2xl border p-2.5 flex items-center gap-2.5 shadow-lg" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex-1 text-center"><p class="text-lg font-extrabold leading-none" id="espc-tot">${tot}</p><p class="text-[8px] uppercase opacity-50 mt-0.5">total da ficha</p></div>
      ${podeEdit ? `
      <button onclick="espcLimpar()" class="px-3 py-2.5 rounded-xl border text-[11px] font-bold cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)">Limpar</button>
      <button onclick="espcSalvarEProxima()" id="espc-btn-salvar" class="px-4 py-2.5 rounded-xl text-[11px] font-extrabold text-white cursor-pointer" style="background:linear-gradient(135deg,var(--color-primary),var(--color-primary-hover))">Salvar ➜</button>` : ''}
    </div>
    ${podeEdit ? `<button onclick="espcConsolidar()" class="w-full mt-2.5 py-3 rounded-2xl text-[11px] font-extrabold cursor-pointer border-2 border-dashed" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-layer-group mr-1.5"></i>Consolidar relatório do campo (${_espcTotCampo()})</button>` : ''}
    <div id="espc-lista" class="hidden fixed inset-0 z-[99] items-end justify-center" style="background:rgba(0,0,0,.6);backdrop-filter:blur(3px)">
      <div class="w-full max-w-md rounded-t-3xl max-h-[70vh] flex flex-col" style="background:var(--bg-card);border:1px solid var(--border-color)">
        <div class="flex items-center gap-2.5 p-3.5 border-b shrink-0" style="border-color:var(--border-color)">
          <p class="flex-1 text-[12px] font-extrabold">Pular para a ficha</p>
          <button onclick="document.getElementById('espc-lista').classList.add('hidden');document.getElementById('espc-lista').style.display='none'" class="w-8 h-8 rounded-xl border text-xs cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="overflow-y-auto p-2.5">
          ${lista.map(sec => `<p class="text-[8.5px] font-extrabold uppercase tracking-widest opacity-50 px-2 pt-3 pb-1">${sec.rot}</p>` +
            sec.itens.map(x => {
              const i = ESP_FICHAS.findIndex(y => y.nome === x.nome);
              const t = _espcTot(x.nome);
              return `<div onclick="espcIrCong(${i});document.getElementById('espc-lista').classList.add('hidden');document.getElementById('espc-lista').style.display='none'"
                class="flex items-center gap-2.5 px-2.5 py-2 rounded-xl cursor-pointer ${i === ESPC.idx ? 'font-extrabold' : 'font-semibold'}"
                style="${i === ESPC.idx ? 'background:var(--color-primary-light);color:var(--color-primary)' : ''}">
                <span class="flex-1 text-[12px] truncate">${x.tipo === 'pastor' ? '<i class="fa-solid fa-user-tie mr-1 opacity-40"></i>' : ''}${x.nome}</span>
                <span class="text-[9px] font-extrabold ${t ? 'text-emerald-600' : 'opacity-40'}">${t ? '✔ ' + t : '—'}</span>
              </div>`;
            }).join('')).join('')}
        </div>
      </div>
    </div>`;
  if (podeEdit) {
    vf.querySelectorAll('input[data-espc]').forEach(inp => {
      inp.addEventListener('input', () => {
        const v = Math.max(0, Math.trunc(+inp.value) || 0);
        if (!ESPC.dados[ESPC.mesKey]) ESPC.dados[ESPC.mesKey] = {};
        if (!ESPC.dados[ESPC.mesKey][f.nome]) ESPC.dados[ESPC.mesKey][f.nome] = { conselho: f.conselho };
        ESPC.dados[ESPC.mesKey][f.nome][inp.dataset.espc] = v;
        inp.classList.toggle('border-emerald-300', v > 0);
        inp.style.background = v > 0 ? 'rgba(34,197,94,.08)' : 'var(--bg-input)';
        inp.style.borderColor = v > 0 ? '#bbf7d0' : 'var(--border-color)';
        const tEl = el('espc-tot'); if (tEl) tEl.textContent = _espcTot(f.nome);
      });
      inp.addEventListener('keydown', e => {
        const inps = [...vf.querySelectorAll('input[data-espc]')];
        const i = inps.indexOf(inp);
        if (e.key === 'Enter') { e.preventDefault(); (inps[i + 1] || inps[0]).focus(); }
      });
      inp.addEventListener('focus', () => inp.select());
    });
  }
};

window.espcAbrirLista = function(){
  const l = el('espc-lista');
  if (l) { l.classList.remove('hidden'); l.style.display = 'flex'; }
};

window.espcLimpar = function(){
  const f = ESP_FICHAS[ESPC.idx];
  if (ESPC.dados[ESPC.mesKey]) delete ESPC.dados[ESPC.mesKey][f.nome];
  espcRender();
};

window.espcSalvarEProxima = async function(){
  if (ESPC.salvando) return;
  const f = ESP_FICHAS[ESPC.idx];
  const rec = _espcRec(f.nome);
  const btn = el('espc-btn-salvar');
  ESPC.salvando = true;
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>'; }
  try {
    const r = await api('salvar_esp_congregacao', { mes: ESPC.mesKey, congregacao: f.nome, registro: { ...rec, conselho: f.conselho } }, sessao()?.token);
    if (!r?.ok) { toast(r?.erro || 'Falha ao salvar ficha.'); return; }
    toast(`✔ ${f.nome} — ${_espcTot(f.nome)} registros`);
    let alvo = -1;
    for (let i = 1; i <= ESP_FICHAS.length; i++) {
      const j = (ESPC.idx + i) % ESP_FICHAS.length;
      if (_espcTot(ESP_FICHAS[j].nome) === 0) { alvo = j; break; }
    }
    espcIrCong(alvo >= 0 ? alvo : (ESPC.idx + 1) % ESP_FICHAS.length);
  } catch(e) { toast(e.message || 'Falha ao salvar.'); }
  finally { ESPC.salvando = false; }
};

/* Consolida as 47 fichas no relatório oficial do campo (relatorio_espiritual) —
   o mesmo registro que alimenta o dashboard, o espelho e o PDF. */
window.espcConsolidar = async function(){
  const [ano, mm] = ESPC.mesKey.split('-');
  const dados = {};
  ESP_FICHAS.forEach(f => {
    const rec = _espcRec(f.nome);
    _espChaves.forEach(k => { dados[k] = (dados[k] || 0) + (+rec[k] || 0); });
  });
  if (!Object.values(dados).some(v => v > 0)) { toast('Nenhuma ficha lançada em ' + ESP_MESES[+mm - 1] + '/' + ano + '.'); return; }
  if (!confirm(`Consolidar ${ESP_MESES[+mm - 1]}/${ano}?\n\nSoma das ${ESP_FICHAS.length} fichas → relatório oficial do campo.\nIsso sobrescreve o relatório do mês.`)) return;
  try {
    const r = await api('salvar_relatorio_espiritual', { ano, mes_num: +mm, dados }, sessao()?.token);
    if (!r?.ok) { toast(r?.erro || 'Falha ao consolidar.'); return; }
    toast(`✔ Relatório do campo de ${ESP_MESES[+mm - 1]}/${ano} consolidado!`);
    ESP.carregou = false;
  } catch(e) { toast(e.message || 'Falha ao consolidar.'); }
};

window.espSalvar = async function(){
  const mesNum = +el('esp-f-mes')?.value || 0, ano = el('esp-f-ano')?.value || '';
  if (!mesNum || !ano) { toast('Informe mês e ano.'); return; }
  const dados = {};
  document.querySelectorAll('#esp-sheet [data-esp]').forEach(i => { dados[i.dataset.esp] = Math.max(0, Math.trunc(+i.value) || 0); });
  try {
    const r = await api('salvar_relatorio_espiritual', { ano, mes_num: mesNum, dados }, sessao()?.token);
    if (!r?.ok) { toast(r?.erro || 'Falha ao salvar.'); return; }
    toast('Relatório de ' + ESP_MESES[mesNum - 1] + '/' + ano + ' salvo.');
    el('esp-sheet')?.remove();
    ESP.carregou = false;
    await espCarregar(true);
  } catch(e) { toast(e.message || 'Falha ao salvar.'); }
};

})();
