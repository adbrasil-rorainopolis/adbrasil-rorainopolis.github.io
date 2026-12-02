/* ============================================================================
   SGE Mobile — Gestão Unificada
   Port fiel do engine desktop: core/sge_bi.py + core/sge_fluxo_caixa.py
   Depende de: api(), sessao(), toast(), brl(), $, MESES, Chart.js, jspdf
   ============================================================================ */
(function(){
'use strict';

/* ---------- Constantes (paridade com sge_bi.py / sge_fluxo_caixa.py) ---------- */
const ORDEM_MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const SEMANAS_CANONICAS = ['1ª SEMANA','2ª SEMANA','3ª SEMANA','4ª SEMANA','5ª SEMANA'];

const CONTAS_ENTRADAS_BI = [
  'Dízimos','Oferta Extra Ordinária',
  'Oferta Ordinária do Culto de Assembleia Geral - 2º. Feira',
  'Oferta Ordinária - 3ª. Feira',
  'Oferta Ordinária - Assembleia Geral - Culto de Milagres - 4º. Feira',
  'Oferta Ordinária - 5º Feira','Oferta Ordinária - 6º Feira','Oferta Ordinária - Sabado',
  'Oferta da EBD','Oferta da EBD Missionária','Oferta do Culto de Missões',
  'Oferta Missionária','Oferta Missionária do Circulo de Oração',
  'Oferta do Circulo de Oração - 6º Feira','Oferta do Circulo de Oração - Sábado',
  'Oferta do Culto do Circulo de Oração','Oferta do Culto da UMAD',
  'Oferta Ordinária do Culto de Domingo Noite - Outros Departamentos',
];
const CONTAS_SAIDAS_BI = [
  'Despesas Convencionais','Repasse da Oferta de Missões','S.O.S Baixo Rio Branco 1%',
  'Auxílio lideres de Congregação','Caixa da Oferta do Circulo de Oração',
  'Materiais de Bens Duráveis ou Utensílios','Energia','Telefone e Internet',
  'Alimentação para Eventos','Água e Esgoto','INSS, Taxas e Impostos Diversos',
  'Divulgação de Eventos, Propaganda e Rádio','Locação de Imóveis','Manutenção de Veículo',
  'Frete ou Aluguel de Veiculo','Combustivel e Lubrificantes','Passagens','Presentes',
  'Medicação','Construção, Reforma ou Ampliação','Material de Som','Material de Expediente',
  'Material de Limpeza','Atendimento Social','Aquisição de Imoveis','Hospedagem',
  'Vestuário ou Ornamentação','Lanche EBD ou Santa Ceia',
];
const CONTAS_AGRUPADAS_BI = {
  'Despesas Convencionais': ['Fundo Convencional','Auxílio Presidencial 5%','Prebenda','Prebenda pastores auxiliares'],
};
const CONTAS_MISSOES = new Set(['oferta da ebd missionária','oferta do culto de missões','oferta missionária','oferta missionária do circulo de oração']);
const CATEGORIAS_DESPESAS = ['Administrativo','Operacional','Encargos','Manutenção'];
const FATOR_RETENCAO_CAIXA = 0.54;
const LIMIAR_SEMAFORO_AMARELO = 0.15;
const EPS = 0.004;
/* Mobile = viewer: nenhum dado é gravado (despesas, quitação, ciclo). */
const SOMENTE_LEITURA = true;
const _bloqueado = () => ({ sucesso: false, mensagem: 'Aplicativo em modo somente leitura.' });

/* ---------- Helpers ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const moeda = v => brl(num(v));
const cf = s => String(s ?? '').toLowerCase();
const cfq = s => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
function perfilConsultor(){ const p = String(sessao()?.usuario?.perfil || '').trim().toLowerCase(); return p === 'consultor' || p === 'membro'; }
function perfilAdmin(){ return String(sessao()?.usuario?.perfil || '').trim().toLowerCase() === 'administrador'; }
function variacaoPct(atual, base){ if (base === null || base === undefined || Math.abs(num(base)) < EPS) return null; return +(((num(atual) - num(base)) / Math.abs(num(base))) * 100).toFixed(1); }
function mediaArr(vals){ return vals.length ? vals.reduce((a,b)=>a+b,0) / vals.length : 0; }
/* np.polyfit(x, y, 1) equivalente: retorna [slope, intercept] */
function polyfit1(xs, ys){
  const n = xs.length; if (!n) return [0, 0];
  const mx = mediaArr(xs), my = mediaArr(ys);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++){ sxy += (xs[i]-mx)*(ys[i]-my); sxx += (xs[i]-mx)**2; }
  const slope = sxx ? sxy/sxx : 0;
  return [slope, my - slope*mx];
}
function tituloSemana(s){ const t = String(s||'').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); }

function indiceMes(nome){
  const s = String(nome ?? '').trim();
  if (/^\d{1,2}$/.test(s)){ const n = parseInt(s, 10); if (n >= 1 && n <= 12) return n; }
  const i = ORDEM_MESES.findIndex(m => cf(m) === cf(s));
  return i < 0 ? 1 : i + 1;
}
function nomeMes(v){
  const s = String(v ?? '').trim();
  if (/^\d{1,2}$/.test(s)){ const n = parseInt(s, 10); if (n >= 1 && n <= 12) return ORDEM_MESES[n - 1]; }
  const i = ORDEM_MESES.findIndex(m => cf(m) === cf(s));
  return i < 0 ? s : ORDEM_MESES[i];
}
function gerarListaPeriodos(anoIni, mesIni, anoFim, mesFim){
  let vIni = (+anoIni) * 12 + indiceMes(mesIni), vFim = (+anoFim) * 12 + indiceMes(mesFim);
  if (vIni > vFim) [vIni, vFim] = [vFim, vIni];
  const out = [];
  for (let v = vIni; v <= vFim; v++){ const d = v - 1; out.push([Math.floor(d / 12), ORDEM_MESES[d % 12]]); }
  return out;
}
function normalizarFiltroSemanas(semanas){
  if (!semanas || !semanas.length) return ['FECHAMENTO DO MÊS'];
  const limpas = [];
  for (const s of semanas){
    const up = String(s).trim().toUpperCase();
    if (up.includes('TODAS') || up.includes('CONSOLIDADO') || up.includes('FECHAMENTO')) return ['FECHAMENTO DO MÊS'];
    for (const n of ['1','2','3','4','5']) if (up.includes(n)){ const aba = `${n}º. SEMANA`; if (!limpas.includes(aba)) limpas.push(aba); break; }
  }
  return limpas.length ? limpas : ['FECHAMENTO DO MÊS'];
}
function valorContaAnalitica(nome, contas, dizimos, ofertas){
  const nn = cf(nome);
  if (nn === 'dízimos' || nn === 'dizimos') return num(dizimos);
  if (nn === 'ofertas' || nn === 'oferta') return num(ofertas);
  const comps = new Set((CONTAS_AGRUPADAS_BI[nome] || [nome]).map(cf));
  let soma = 0;
  for (const [k, v] of Object.entries(contas || {})) if (comps.has(cf(k))) soma += num(v);
  return soma;
}

/* ---------- Camada de dados ---------- */
const _cacheMov = {};       // `${ano}_${mes}` -> Promise<dados|null>
let _cachePeriodos = null, _cacheMapaConselhos = null;

async function carregarMovimento(ano, mes){
  const chave = `${ano}_${String(mes).toLowerCase()}`;
  if (!_cacheMov[chave]) _cacheMov[chave] = (async () => {
    try {
      const res = await api('carregar_movimento_financeiro', { ano: String(ano), mes: String(mes) }, sessao()?.token);
      const movs = res.movimentos || [], tots = res.totais || [];
      if (!movs.length) return null;
      const mapaTotais = {}; let arquivo = 'Supabase Nuvem';
      for (const t of tots){
        arquivo = t.arquivo_origem || arquivo;
        mapaTotais[t.aba || ''] = {
          dizimos: num(t.dizimos), ofertas: num(t.ofertas), total_entradas: num(t.total_entradas),
          total_despesas: num(t.total_despesas), saldo_mes_anterior: num(t.saldo_mes_anterior), saldo_campo: num(t.saldo_campo),
          entradas_detalhadas: t.entradas_detalhadas || {}, saidas_repasses_detalhadas: t.saidas_repasses_detalhadas || {},
          despesas_operacionais_detalhadas: t.despesas_operacionais_detalhadas || {},
        };
      }
      const abas = {};
      for (const m of movs){
        const aba = m.aba || '';
        arquivo = m.arquivo_origem || arquivo;
        if (!abas[aba]) abas[aba] = { registros: [], totais: mapaTotais[aba] || {}, colunas_entradas: [], colunas_saidas_1: [], colunas_saidas_2: [] };
        abas[aba].registros.push({
          numero: String(m.numero_item ?? ''), conselho: String(m.conselho ?? ''), congregacao: String(m.congregacao ?? ''),
          dizimos: num(m.dizimos), ofertas: num(m.ofertas), total_entradas: num(m.total_entradas), total_despesas: num(m.total_despesas),
          saldo_mes_anterior: num(m.saldo_mes_anterior), saldo_do_campo: num(m.saldo_campo),
          detalhes_entradas: m.detalhes_entradas || {}, detalhes_saidas_repasses: m.detalhes_saidas_repasses || {},
          detalhes_despesas_operacionais: m.detalhes_despesas_operacionais || {},
        });
      }
      return { ano: String(ano), mes: String(mes), arquivo_origem: arquivo, abas, escopo_resumo: res.escopo_resumo || '' };
    } catch(e){ return null; }
  })();
  return _cacheMov[chave];
}
async function listarPeriodos(){
  if (!_cachePeriodos) _cachePeriodos = api('listar_periodos_financeiros', null, sessao()?.token)
    .then(r => (r.periodos || r.dados || []).map(p => ({ ano: String(p.ano), mes: nomeMes(p.mes) }))).catch(() => []);
  return _cachePeriodos;
}
async function mapaConselhos(){
  if (!_cacheMapaConselhos) _cacheMapaConselhos = api('listar_congregacoes', null, sessao()?.token).then(res => {
    /* conselho canônico: une grafias do banco ("CONSELHO 1", "conselho 1") na
       grafia oficial — evita grupos duplicados nos seletores. */
    const consCanon = {};
    for (const oficial of ORDEM_OFICIAL_CONSELHOS) consCanon[chaveNormalizada(oficial)] = oficial;
    const mapa = {}, porConselho = {}, consReal = {};
    for (const c of (res.dados || [])){
      const nome = String(c.nome || '').trim(), conselho = String(c.conselho || '').trim();
      if (!nome || !conselho) continue;
      const ck = chaveNormalizada(conselho);
      const consOficial = consCanon[ck] || consReal[ck] || conselho;
      consReal[ck] = consOficial;
      /* congregação canônica: prefere a grafia oficial quando reconhecida;
         deduplica por chave normalizada dentro do conselho. */
      const nk = chaveNormalizada(nome);
      const oficialCong = (MAPA_OFICIAL_CONGS[consOficial] || []).find(n => chaveNormalizada(n) === nk);
      const nomeFinal = oficialCong || nome;
      const lst = (porConselho[consOficial] = porConselho[consOficial] || []);
      const chaves = (lst._chaves = lst._chaves || new Set());
      if (chaves.has(nk)) continue;
      chaves.add(nk);
      lst.push(nomeFinal);
      mapa[nomeFinal] = consOficial;
      if (nomeFinal !== nome) mapa[nome] = consOficial;
    }
    return { mapa, porConselho };
  }).catch(() => ({ mapa: {}, porConselho: {} }));
  return _cacheMapaConselhos;
}
function chaveNormalizada(v){
  let t = String(v || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  t = t.replace(/\b(p\.?p\.?|ponto\s*de\s*pregacao)\b/g, '').replace(/[^a-z0-9]/g, '');
  return t.replace(/\d+/g, m => String(parseInt(m, 10)));
}
/* Réplica de padronizar_nome_congregacao (sge_financeiro.py): une grafias
   históricas (2023–2025) no nome canônico atual, evitando linhas duplicadas. */
const ALIAS_CONGS_G = {
  'rosa de sharon': 'Rosa de Saron', 'park amazonia': 'Park das Orquídeas',
  'vicinal 25': 'P.P. Vicinal 25 - Videira', 'vicinal 44 -': 'Vicinal 44 - Atos 2',
  'vicinal 2 - boa esperança': 'Boa Esperança', 'anauá': 'P.P. - Vicinal 02 - Anauá',
  'p.p. - anauá': 'P.P. - Vicinal 02 - Anauá', 'p.p. - vicinal 05': 'P.P. - Vicinal 05 - Deus Forte',
  'p.p - vicinal 1 -': 'P.P - Vicinal 01 - Só o Senhor é Deus',
};

/* Ordem oficial do campo — mesma sequência de MAPA_CONSELHOS_CONGREGACOES
   (modulos/constantes.py). Listas de conselhos/congregações NUNCA usam
   ordem alfabética nem a ordem em que a API devolve. */
const MAPA_OFICIAL_CONGS = {"Assembleia Geral": ["Assembleia Geral", "Obreiros"], "Conselho 1": ["Sede", "Filadélfia", "P.P - Cidade Nova", "Vicinal 06 - Monte Sinai", "P.P. - Vicinal Pesqueiro", "P.P. - BR 174 - El Shaday", "Vicinal 11 - Nova Canaã", "Vicinal 11 - Monte Moriá"], "Conselho 2": ["Nova Aliança", "Jesus é Rei", "P.P. Vicinal 25 - Videira", "Vicinal 13 - Galileia", "P.P. - Vicinal 41 - Ebenezer", "Vicinal 42 - Manancial", "Vicinal 43 - Leão de Judá", "Vicinal 44 - Atos 2"], "Conselho 3": ["Monte Carmelo", "Maranata", "Boa Esperança", "P.P. - Vicinal 02 - Anauá", "Vicinal 34 - Monte Gerezim", "P.P. - Vicinal 04 - Monte Sião", "Vicinal 09 - Monte Horebe", "P.P. - BR 174 - Nova Jerusalem"], "Conselho 4": ["Novo Horizonte", "Jardim Floresta", "Park das Orquídeas", "P.P. - Bairro dos Trabalhadores", "Vicinal 19 - Lirios dos Vales", "Vicinal 10 - Betel", "Vicinal 10 - Peniel", "Vicinal 12 - Getsêmani", "Vicinal 14 - Deus é Fiel"], "Conselho 5": ["Rosa de Saron", "Novo Éden", "El Dourado", "P.P. - Chacaras União", "P.P - Vicinal 01 - Só o Senhor é Deus", "Vicinal 01 - Monte das Oliveiras", "Vicinal 03 - Monte Hermom", "P.P. - Vicinal 05 - Deus Forte"]};
const ORDEM_OFICIAL_CONSELHOS = Object.keys(MAPA_OFICIAL_CONGS);
const _ORDEM_CONGS_IDX = (() => {
  const idx = {};
  ORDEM_OFICIAL_CONSELHOS.forEach((cons, ci) => (MAPA_OFICIAL_CONGS[cons] || []).forEach((nome, ni) => {
    const k = chaveNormalizada(nome); if (!(k in idx)) idx[k] = ci * 1000 + ni;
  }));
  return idx;
})();
function ordemConselhoIdxG(cons){ if (chaveNormalizada(cons) === 'obreiros') return 0.5; const i = ORDEM_OFICIAL_CONSELHOS.indexOf(cons); return i >= 0 ? i : 99; }
function ordemCongregacaoIdxG(nome, conselho){
  const k = chaveNormalizada(nome);
  if (conselho && MAPA_OFICIAL_CONGS[conselho]){
    const ci = ORDEM_OFICIAL_CONSELHOS.indexOf(conselho);
    const ni = (MAPA_OFICIAL_CONGS[conselho] || []).findIndex(n => chaveNormalizada(n) === k);
    if (ni >= 0) return ci * 1000 + ni;
  }
  return (k in _ORDEM_CONGS_IDX) ? _ORDEM_CONGS_IDX[k] : 99000;
}
function ordenarConselhosG(lista){ return (lista || []).slice().sort((a, b) => ordemConselhoIdxG(a) - ordemConselhoIdxG(b) || String(a).localeCompare(String(b), 'pt-BR')); }
function ordenarCongregacoesG(lista){ return (lista || []).slice().sort((a, b) => ordemCongregacaoIdxG(a) - ordemCongregacaoIdxG(b) || String(a).localeCompare(String(b), 'pt-BR')); }
let _cacheCanonCongs = null;
async function canonCongregacoes(){
  if (_cacheCanonCongs) return _cacheCanonCongs;
  const { mapa } = await mapaConselhos();
  const canon = {};
  for (const nome of Object.keys(mapa)) canon[chaveNormalizada(nome)] = nome;
  for (const [alias, nomeCanon] of Object.entries(ALIAS_CONGS_G)) if (!canon[chaveNormalizada(alias)]) canon[chaveNormalizada(alias)] = nomeCanon;
  _cacheCanonCongs = canon;
  return canon;
}
function nomeCanonicoCong(canon, nome){
  const k = chaveNormalizada(nome);
  if (canon[k]) return canon[k];
  const cand = Object.keys(canon).filter(ck => k && (k.includes(ck) || ck.includes(k)));
  return cand.length === 1 ? canon[cand[0]] : String(nome || '').trim();
}
async function identificarConselho(nomeCong, numOrdem){
  const n = parseInt(String(numOrdem ?? '').trim(), 10);
  if (Number.isFinite(n)){
    if (n >= 1 && n <= 2) return 'Assembleia Geral';
    if (n <= 10) return 'Conselho 1'; if (n <= 18) return 'Conselho 2';
    if (n <= 26) return 'Conselho 3'; if (n <= 35) return 'Conselho 4'; if (n <= 43) return 'Conselho 5';
  }
  const { mapa } = await mapaConselhos();
  const alvo = chaveNormalizada(nomeCong);
  for (const [nome, conselho] of Object.entries(mapa)) if (chaveNormalizada(nome) === alvo) return conselho;
  return 'Conselho Geral';
}
/* Escopo: a API já limita os dados no servidor (movimentos, totais,
   congregações). Aqui ficam os filtros de exibição da Análise do Mês —
   conselho/congregação escolhidos pelo usuário, dentro do escopo dele.
   Persistido por usuário (CPF) em localStorage. */
const filtrosEscopo = () => {
  const f = G.filtroMensal || {};
  const cons = f.conselho && f.conselho !== 'Todos' ? f.conselho : null;
  const cong = f.congregacao && f.congregacao !== 'Todas' ? f.congregacao : null;
  return [cons, cong];
};
const _mmFiltroKey = () => 'sge_mm_filtro_' + String(sessao()?.usuario?.cpf || 'anon').replace(/\D/g, '');
function _mmFiltroLer(){ try { const o = JSON.parse(localStorage.getItem(_mmFiltroKey()) || '{}'); return { conselho: o.conselho || 'Todos', congregacao: o.congregacao || 'Todas', ano: o.ano || '', mes: o.mes || '' }; } catch { return { conselho: 'Todos', congregacao: 'Todas', ano: '', mes: '' }; } }
function _mmFiltroGravar(){ try { localStorage.setItem(_mmFiltroKey(), JSON.stringify({ conselho: G.filtroMensal?.conselho || 'Todos', congregacao: G.filtroMensal?.congregacao || 'Todas', ano: G.mensalSel?.ano || '', mes: G.mensalSel?.mes || '' })); } catch {} }
function _mmFiltroInit(){ if (!G.filtroMensal) G.filtroMensal = _mmFiltroLer(); }

/* Popula os selects de escopo (prefixo: 'mm' na aba Análise, 'fx' na aba Fluxo).
   As opções já vêm restritas ao escopo do usuário — a API filtra a lista. */
async function _popularFiltrosEscopo(pfx){
  const selC = el(`${pfx}-conselho`); if (!selC) return;
  const { porConselho } = await mapaConselhos();
  const conselhos = ordenarConselhosG(Object.keys(porConselho));
  selC.innerHTML = '<option value="Todos">Todos os conselhos</option>' + conselhos.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  if (!conselhos.includes(G.filtroMensal.conselho)) G.filtroMensal.conselho = 'Todos';
  selC.value = G.filtroMensal.conselho;
  _popularCongsEscopo(pfx);
}
function _popularCongsEscopo(pfx){
  const cong = el(`${pfx}-congregacao`); if (!cong) return;
  mapaConselhos().then(({ porConselho }) => {
    const cons = el(`${pfx}-conselho`)?.value || 'Todos';
    const lista = cons === 'Todos' ? Object.values(porConselho).flat() : (porConselho[cons] || []);
    const unicas = ordenarCongregacoesG([...new Set(lista)]);
    cong.innerHTML = '<option value="Todas">Todas as congregações</option>' + unicas.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (!unicas.includes(G.filtroMensal.congregacao)) G.filtroMensal.congregacao = 'Todas';
    cong.value = G.filtroMensal.congregacao;
  });
}
window.gestaoEscopoConselho = (pfx, recarregar) => {
  G.filtroMensal.conselho = el(`${pfx}-conselho`)?.value || 'Todos';
  G.filtroMensal.congregacao = 'Todas';
  _popularCongsEscopo(pfx); _mmFiltroGravar(); recarregar();
};
window.gestaoEscopoCongregacao = (pfx, recarregar) => {
  G.filtroMensal.congregacao = el(`${pfx}-congregacao`)?.value || 'Todas';
  _mmFiltroGravar(); recarregar();
};
const _filtroEscopoUI = pfx => `
      <div class="flex flex-wrap items-center gap-1.5 min-w-0"><i class="fa-solid fa-layer-group text-[10px] opacity-50"></i>
        ${selHtml(`${pfx}-conselho`, [['Todos', 'Todos os conselhos']], G.filtroMensal.conselho, `gestaoEscopoConselho('${pfx}', gestaoMensalCarregar)`, 'flex-1 min-w-28')}
        ${selHtml(`${pfx}-congregacao`, [['Todas', 'Todas']], G.filtroMensal.congregacao, `gestaoEscopoCongregacao('${pfx}', gestaoMensalCarregar)`, 'flex-1 min-w-28')}</div>`;
/* ---------- Ciclo financeiro (localStorage — paridade com JSON por estação) ---------- */
const CHAVE_CICLO = 'sge_ciclo_config';
function _cicloMapa(){ try { return JSON.parse(localStorage.getItem(CHAVE_CICLO) || '{}'); } catch { return {}; } }
let _cicloNuvemPromise = null;
/* O ciclo é configurado no desktop e publicado em app_config — sem este merge
   o mobile ficava preso no padrão de 4 semanas (a 5ª nunca aparecia). */
async function sincronizarCicloNuvem(force = false){
  if (_cicloNuvemPromise && !force) return _cicloNuvemPromise;
  _cicloNuvemPromise = (async () => {
    try {
      const res = await api('obter_config_sge', { chave: CHAVE_CICLO }, sessao()?.token);
      const nuvem = res?.valor ? JSON.parse(res.valor) : null;
      if (!nuvem || typeof nuvem !== 'object') return;
      const local = _cicloMapa();
      let mudou = false;
      for (const [k, v] of Object.entries(nuvem)){
        if (v && typeof v === 'object' && JSON.stringify(local[k]) !== JSON.stringify(v)){ local[k] = v; mudou = true; }
      }
      if (mudou) localStorage.setItem(CHAVE_CICLO, JSON.stringify(local));
    } catch(e){}
  })();
  return _cicloNuvemPromise;
}
function obterCiclo(ano, mes){
  const cfg = _cicloMapa()[`${ano}_${mes}`] || {};
  const total = parseInt(cfg.total_semanas, 10) === 5 ? 5 : 4;
  const fech = Math.max(1, Math.min(total, parseInt(cfg.semana_fechamento ?? total, 10) || total));
  return { total_semanas: total, semana_fechamento: fech };
}
function cicloPodeGravar(){
  const p = String(sessao()?.usuario?.perfil || '').trim().toLowerCase();
  return p === 'administrador';
}
async function _cicloTemLancamentoSemana5(ano, mes){
  const eSem5 = s => parseInt((String(s || '').match(/\d+/) || ['0'])[0], 10) === 5;
  try {
    const p = await api('listar_prestacoes_semanais', null, sessao()?.token);
    if ((p?.dados || []).some(r => String(r.ano) === String(ano) && String(r.mes) === String(mes) && eSem5(r.semana))) return true;
  } catch(e){}
  try {
    const r = await api('listar_relatorios_caixa', null, sessao()?.token);
    if ((r?.dados || []).some(x => String(x.ano) === String(ano) && String(x.mes) === String(mes) && eSem5(x.semana))) return true;
  } catch(e){}
  return false;
}
/* Grava local + nuvem (app_config) — o desktop lê o mesmo mapa, então a
   mudança reflete nos dois lados. Trava: não volta p/ 4 com dados na 5ª. */
async function salvarCiclo(ano, mes, totalSemanas, semanaFech){
  const total = parseInt(totalSemanas, 10) === 5 ? 5 : 4;
  const fech = Math.max(1, Math.min(total, parseInt(semanaFech ?? total, 10) || total));
  if (total === 4 && await _cicloTemLancamentoSemana5(ano, mes))
    throw new Error(`Não é possível voltar para 4 semanas: ${mes}/${ano} já tem lançamentos na 5ª semana.`);
  const dados = _cicloMapa();
  dados[`${ano}_${mes}`] = { total_semanas: total, semana_fechamento: fech };
  localStorage.setItem(CHAVE_CICLO, JSON.stringify(dados));
  await api('salvar_config_sge', { chave: CHAVE_CICLO, valor: JSON.stringify(dados) }, sessao()?.token);
  return dados[`${ano}_${mes}`];
}

/* ---------- Despesas fixas (localStorage — paridade com SQLite por estação) ---------- */
const CHAVE_DESP = 'sge_despesas_fixas';
const _agoraStr = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
function _despLer(){ try { return JSON.parse(localStorage.getItem(CHAVE_DESP) || '[]'); } catch { return []; } }
function _despGravar(l){ localStorage.setItem(CHAVE_DESP, JSON.stringify(l)); }
const _quitada = d => Object.values(d.quitacao || {}).some(Boolean);
function listarDespesas(ano, mes){
  return _despLer().filter(d => String(d.ano) === String(ano) && cf(d.mes) === cf(mes))
    .sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)) || String(a.descricao).localeCompare(String(b.descricao)));
}
function adicionarDespesa(ano, mes, descricao, categoria, valor){
  if (SOMENTE_LEITURA) return _bloqueado();
  descricao = String(descricao || '').trim();
  if (!descricao) return { sucesso: false, mensagem: 'Informe a descrição da despesa.' };
  if (!CATEGORIAS_DESPESAS.includes(categoria)) categoria = 'Operacional';
  const v = num(valor);
  if (v < 0) return { sucesso: false, mensagem: 'Valor previsto não pode ser negativo.' };
  const l = _despLer(); const id = crypto.randomUUID().replace(/-/g, '');
  l.push({ id, ano: String(ano), mes: String(mes), descricao, categoria, valor_previsto: v, quitacao: {}, criado_em: _agoraStr(), atualizado_em: _agoraStr() });
  _despGravar(l); return { sucesso: true, id, mensagem: 'Despesa fixa adicionada.' };
}
function atualizarDespesa(id, descricao, categoria, valor){
  if (SOMENTE_LEITURA) return _bloqueado();
  descricao = String(descricao || '').trim();
  if (!descricao) return { sucesso: false, mensagem: 'Informe a descrição da despesa.' };
  if (!CATEGORIAS_DESPESAS.includes(categoria)) categoria = 'Operacional';
  const l = _despLer(); const d = l.find(x => x.id === id);
  if (!d) return { sucesso: false, mensagem: 'Despesa não encontrada.' };
  d.descricao = descricao; d.categoria = categoria; d.valor_previsto = num(valor); d.atualizado_em = _agoraStr();
  _despGravar(l); return { sucesso: true, mensagem: 'Despesa atualizada.' };
}
function removerDespesa(id){
  if (SOMENTE_LEITURA) return _bloqueado();
  const l = _despLer(); const i = l.findIndex(x => x.id === id);
  if (i < 0) return { sucesso: false, mensagem: 'Despesa não encontrada.' };
  l.splice(i, 1); _despGravar(l); return { sucesso: true, mensagem: 'Despesa removida.' };
}
function alternarQuitacao(id, semana, marcado){
  if (SOMENTE_LEITURA) return _bloqueado();
  const s = parseInt(semana, 10);
  if (!(s >= 1 && s <= 5)) return { sucesso: false, mensagem: 'Semana fora do intervalo (1 a 5).' };
  const l = _despLer(); const d = l.find(x => x.id === id);
  if (!d) return { sucesso: false, mensagem: 'Despesa não encontrada.' };
  if (marcado) d.quitacao[String(s)] = true; else delete d.quitacao[String(s)];
  d.atualizado_em = _agoraStr(); _despGravar(l);
  return { sucesso: true, quitacao: d.quitacao, quitada: _quitada(d) };
}

/* ============================================================================
   ENGINE — _resumo_mes_bi
   ============================================================================ */
async function resumoMes(ano, mesNome, conselhoF, congF){
  const [dados, canonCongs] = await Promise.all([carregarMovimento(ano, mesNome), canonCongregacoes()]);
  if (!dados || !dados.abas) return null;
  const conselhosAlvo = new Set((Array.isArray(conselhoF) ? conselhoF : [conselhoF]).filter(c => c && !['Todos','Todas','Todos os Conselhos','Selecione...'].includes(String(c).trim())).map(cf));
  const congsAlvo = new Set((Array.isArray(congF) ? congF : [congF]).filter(c => c && !['Todas','Todos','Todas as Congregações','Selecione...'].includes(String(c).trim())).map(cf));
  const temEscopo = conselhosAlvo.size > 0 || congsAlvo.size > 0;

  const semanas = [], porCongregacao = {}, porConselho = {};
  let totEnt = 0, totDiz = 0, totOf = 0, totDesp = 0, totMiss = 0, saldoCampo = 0, saldoAnt = 0;

  for (let n = 1; n <= 5; n++){
    let aba = null;
    for (const [k, v] of Object.entries(dados.abas)){
      const nm = String(k).trim().toUpperCase();
      if (nm.startsWith(`${n}º`) || nm.startsWith(`${n}ª`)){ aba = v; break; }
    }
    const tot = (aba || {}).totais || {}, regs = (aba || {}).registros || [];
    let regsProcessar = regs, ent, diz, ofe, desp;
    if (temEscopo && regs.length){
      const filtrados = [];
      for (const r of regs){
        const nomeC = nomeCanonicoCong(canonCongs, r.congregacao) || 'Não informada';
        const cons = String(r.conselho || '').trim() || await identificarConselho(nomeC, r.numero);
        if (conselhosAlvo.size && !conselhosAlvo.has(cf(cons))) continue;
        if (congsAlvo.size && !congsAlvo.has(cf(nomeC))) continue;
        filtrados.push(r);
      }
      ent = filtrados.reduce((a, r) => a + num(r.total_entradas), 0);
      diz = filtrados.reduce((a, r) => a + num(r.dizimos), 0);
      ofe = filtrados.reduce((a, r) => a + num(r.ofertas), 0);
      desp = filtrados.reduce((a, r) => a + num(r.total_despesas), 0);
      regsProcessar = filtrados;
    } else {
      ent = num(tot.total_entradas); diz = num(tot.dizimos); ofe = num(tot.ofertas); desp = num(tot.total_despesas);
      if (!Object.keys(tot).length && regs.length){
        ent = regs.reduce((a, r) => a + num(r.total_entradas), 0);
        diz = regs.reduce((a, r) => a + num(r.dizimos), 0);
        ofe = regs.reduce((a, r) => a + num(r.ofertas), 0);
        desp = regs.reduce((a, r) => a + num(r.total_despesas), 0);
      }
    }
    if (num(tot.saldo_campo)) saldoCampo = num(tot.saldo_campo);
    if (num(tot.saldo_mes_anterior)) saldoAnt = num(tot.saldo_mes_anterior);
    const temDados = regsProcessar.some(r => Math.abs(num(r.total_entradas)) > EPS || Math.abs(num(r.total_despesas)) > EPS) || Math.abs(ent) > EPS || Math.abs(desp) > EPS;
    semanas.push({ semana: SEMANAS_CANONICAS[n-1], entradas: ent, dizimos: diz, ofertas: ofe, despesas: desp, saldo: ent - desp, saldo_mes_anterior: num(tot.saldo_mes_anterior), saldo_campo: num(tot.saldo_campo), tem_dados: temDados });
    for (const r of regsProcessar){
      const nomeC = nomeCanonicoCong(canonCongs, r.congregacao) || 'Não informada';
      const cons = String(r.conselho || '').trim() || await identificarConselho(nomeC, r.numero);
      for (const [kE, vE] of Object.entries(r.detalhes_entradas || {})) if (/miss/i.test(String(kE).split(/\s[-—–:]\s/)[0])) totMiss += num(vE);
      for (const [mapa, chave] of [[porCongregacao, nomeC], [porConselho, cons || 'Não informado']]){
        const acc = mapa[chave] = mapa[chave] || { entradas: 0, dizimos: 0, ofertas: 0, despesas: 0 };
        acc.entradas += num(r.total_entradas); acc.dizimos += num(r.dizimos); acc.ofertas += num(r.ofertas); acc.despesas += num(r.total_despesas);
      }
    }
    totEnt += ent; totDiz += diz; totOf += ofe; totDesp += desp;
  }
  if (!temEscopo){
    const totFech = (dados.abas['FECHAMENTO DO MÊS'] || {}).totais || {};
    if (Object.keys(totFech).length){
      totEnt = num(totFech.total_entradas) || totEnt; totDiz = num(totFech.dizimos) || totDiz;
      totOf = num(totFech.ofertas) || totOf; totDesp = num(totFech.total_despesas) || totDesp;
      if (num(totFech.saldo_campo)) saldoCampo = num(totFech.saldo_campo);
      if (num(totFech.saldo_mes_anterior)) saldoAnt = num(totFech.saldo_mes_anterior);
    }
  }
  const semanasComDados = semanas.filter(s => s.tem_dados).length;
  let saldoInicialMes = (semanas.find(s => s.tem_dados && Math.abs(s.saldo_mes_anterior) > EPS) || {}).saldo_mes_anterior || 0;
  if (Math.abs(saldoCampo) > EPS){
    const resultado = totEnt - totDesp;
    if (Math.abs(saldoInicialMes + resultado - saldoCampo) > 0.5) saldoInicialMes = saldoCampo - resultado;
  }
  return {
    ano: String(ano), mes: mesNome, entradas: totEnt, dizimos: totDiz, ofertas: totOf,
    ofertas_missionarias: totMiss, escopo_restrito: temEscopo,
    despesas: totDesp, saldo_liquido: totEnt - totDesp, saldo_campo: saldoCampo,
    saldo_mes_anterior: saldoAnt, saldo_inicial_mes: saldoInicialMes,
    semanas, semanas_com_dados: semanasComDados,
    media_semanal_entradas: semanasComDados ? totEnt / semanasComDados : 0,
    media_semanal_despesas: semanasComDados ? totDesp / semanasComDados : 0,
    por_congregacao: porCongregacao, por_conselho: porConselho, tem_dados: semanasComDados > 0,
    escopo_resumo: dados.escopo_resumo || '',
  };
}

/* ============================================================================
   ENGINE — consultar_cruzamento_dados
   ============================================================================ */
async function consultarCruzamento(anoIni, mesIni, anoFim, mesFim, { conselho = 'Todos', congregacao = 'Todas', contas = null, semanas = null } = {}){
  const periodos = gerarListaPeriodos(anoIni, mesIni, anoFim, mesFim);
  const semanasAlvo = normalizarFiltroSemanas(semanas);
  const filtroSemanas = semanasAlvo[0] !== 'FECHAMENTO DO MÊS';
  const contasAlvo = (contas || []).map(c => String(c).trim()).filter(c => c && !c.startsWith('['));
  const temContas = contasAlvo.length > 0;
  const listaCons = Array.isArray(conselho) ? conselho : [conselho];
  const conselhosAlvo = new Set(listaCons.map(c => String(c).trim()).filter(c => !['', 'Todos', 'Todas', 'Selecione...'].includes(c)).map(cf));
  const filtraCong = !['Todas', 'Todos', 'Selecione...', ''].includes(congregacao);

  const series = [], linhas = [];
  const totais = { entradas: 0, dizimos: 0, ofertas: 0, despesas: 0, saldo_liquido: 0, conta_selecionada_total: 0,
    contas_detalhe: {}, contas_detalhe_entradas: {}, contas_detalhe_despesas: {}, por_conselho: {}, por_congregacao: {},
    contas_individuais: Object.fromEntries(contasAlvo.map(c => [c, 0])) };
  const visaoSemanal = periodos.length === 1;
  const [dadosMeses, canonCongs] = await Promise.all([
    Promise.all(periodos.map(([a, m]) => carregarMovimento(a, m))),
    canonCongregacoes(),
  ]);

  for (let pi = 0; pi < periodos.length; pi++){
    const [ano, mes] = periodos[pi], dadosMes = dadosMeses[pi];
    if (!dadosMes || !dadosMes.abas) continue;
    const abas = dadosMes.abas;
    const matchAba = semChave => {
      for (const [k, v] of Object.entries(abas))
        if (k.toUpperCase().includes(semChave.toUpperCase()) || k.toUpperCase().includes(semChave.replace('º.', 'ª').toUpperCase())) return v;
      return null;
    };

    const processarReg = async (reg, acc) => {
      const cNome = nomeCanonicoCong(canonCongs, reg.congregacao);
      const cCons = reg.conselho || await identificarConselho(cNome, reg.numero);
      if (conselhosAlvo.size && !conselhosAlvo.has(cf(cCons))) return null;
      if (filtraCong && cf(congregacao) !== cf(cNome)) return null;
      const entR = num(reg.total_entradas), dizR = num(reg.dizimos), ofR = num(reg.ofertas), despR = num(reg.total_despesas);
      const detE = reg.detalhes_entradas || {}, detS1 = reg.detalhes_saidas_repasses || {}, detS2 = reg.detalhes_despesas_operacionais || {};
      const todas = { ...detE, ...detS1, ...detS2 };
      let valConta = 0; const indiv = {};
      if (temContas) for (const cAlvo of contasAlvo){
        const v = valorContaAnalitica(cAlvo, todas, dizR, ofR);
        valConta += v; indiv[cAlvo] = v;
        acc.indiv[cAlvo] = (acc.indiv[cAlvo] || 0) + v;
        totais.contas_individuais[cAlvo] = (totais.contas_individuais[cAlvo] || 0) + v;
      }
      for (const [k, v] of Object.entries(detE)){ totais.contas_detalhe_entradas[k] = (totais.contas_detalhe_entradas[k] || 0) + num(v); totais.contas_detalhe[k] = (totais.contas_detalhe[k] || 0) + num(v); }
      for (const [k, v] of Object.entries({ ...detS1, ...detS2 })){ totais.contas_detalhe_despesas[k] = (totais.contas_detalhe_despesas[k] || 0) + num(v); totais.contas_detalhe[k] = (totais.contas_detalhe[k] || 0) + num(v); }
      for (const [k, v] of Object.entries(todas)) acc.contas[k] = (acc.contas[k] || 0) + num(v);
      const valCons = temContas ? valConta : entR;
      totais.por_conselho[cCons] = (totais.por_conselho[cCons] || 0) + valCons;
      totais.por_congregacao[cNome] = (totais.por_congregacao[cNome] || 0) + valCons;
      return { cCons, cNome, entR, dizR, ofR, despR, valConta, todas, indiv };
    };

    if (visaoSemanal){
      const iterar = filtroSemanas ? semanasAlvo : ['1º. SEMANA','2º. SEMANA','3º. SEMANA','4º. SEMANA','5º. SEMANA'];
      for (const semChave of iterar){
        const abaC = matchAba(semChave); if (!abaC) continue;
        const acc = { ent: 0, diz: 0, of: 0, desp: 0, conta: 0, contas: {}, indiv: Object.fromEntries(contasAlvo.map(c => [c, 0])) };
        const rotulo = semChave.replace('º.', 'ª');
        for (const reg of (abaC.registros || [])){
          const r = await processarReg(reg, acc); if (!r) continue;
          acc.ent += r.entR; acc.diz += r.dizR; acc.of += r.ofR; acc.desp += r.despR; acc.conta += r.valConta;
          linhas.push({ ano: String(ano), mes, semana: rotulo, periodo: `${mes.slice(0,3)} • ${rotulo}`, conselho: r.cCons, congregacao: r.cNome,
            dizimos: r.dizR, ofertas: r.ofR, entradas: r.entR, despesas: r.despR, saldo: r.entR - r.despR,
            valor_conta_especifica: r.valConta, contas_individuais: r.indiv, detalhes: r.todas });
        }
        totais.entradas += acc.ent; totais.dizimos += acc.diz; totais.ofertas += acc.of; totais.despesas += acc.desp;
        totais.saldo_liquido += acc.ent - acc.desp; totais.conta_selecionada_total += acc.conta;
        series.push({ ano: String(ano), mes, semana: rotulo, periodo: rotulo, entradas: acc.ent, dizimos: acc.diz, ofertas: acc.of,
          despesas: acc.desp, saldo: acc.ent - acc.desp, valor_conta_especifica: acc.conta, contas: acc.contas, contas_individuais: acc.indiv, parcial: false });
      }
    } else {
      let aProcessar = [];
      if (filtroSemanas){
        for (const sc of semanasAlvo){ const a = matchAba(sc); if (a) aProcessar.push([sc, a]); }
      } else {
        const fech = Object.entries(abas).find(([k]) => k.toUpperCase().includes('FECHAMENTO'));
        aProcessar = fech ? [fech] : Object.entries(abas);
      }
      const acc = { ent: 0, diz: 0, of: 0, desp: 0, conta: 0, contas: {}, indiv: Object.fromEntries(contasAlvo.map(c => [c, 0])) };
      const mapaCongs = {};
      for (const [, abaC] of aProcessar){
        for (const reg of (abaC.registros || [])){
          const r = await processarReg(reg, acc); if (!r) continue;
          acc.ent += r.entR; acc.diz += r.dizR; acc.of += r.ofR; acc.desp += r.despR; acc.conta += r.valConta;
          const cg = mapaCongs[r.cNome] = mapaCongs[r.cNome] || { ano: String(ano), mes,
            semana: filtroSemanas ? semanasAlvo.join('+').replace(/º\./g, 'ª') : 'Consolidado',
            periodo: `${mes.slice(0,3)}/${String(ano).slice(2)}`, conselho: r.cCons, congregacao: r.cNome,
            dizimos: 0, ofertas: 0, entradas: 0, despesas: 0, saldo: 0, valor_conta_especifica: 0, contas_individuais: {}, detalhes: {} };
          cg.dizimos += r.dizR; cg.ofertas += r.ofR; cg.entradas += r.entR; cg.despesas += r.despR;
          cg.saldo += r.entR - r.despR; cg.valor_conta_especifica += r.valConta;
          for (const [k, v] of Object.entries(r.todas)) cg.detalhes[k] = (cg.detalhes[k] || 0) + num(v);
          for (const [k, v] of Object.entries(r.indiv)) cg.contas_individuais[k] = (cg.contas_individuais[k] || 0) + v;
        }
      }
      linhas.push(...Object.values(mapaCongs));
      totais.entradas += acc.ent; totais.dizimos += acc.diz; totais.ofertas += acc.of; totais.despesas += acc.desp;
      totais.saldo_liquido += acc.ent - acc.desp; totais.conta_selecionada_total += acc.conta;

      let rotulo = `${mes.slice(0,3)}/${String(ano).slice(2)}`;
      if (filtroSemanas && semanasAlvo.length === 1) rotulo += ` (${semanasAlvo[0].slice(0,2)}ª)`;
      const hoje = new Date(); let parcial = false;
      if (+ano === hoje.getFullYear() && indiceMes(mes) === hoje.getMonth() + 1){
        const ciclo = obterCiclo(ano, mes);
        let movidas = 0;
        for (const [k, v] of Object.entries(abas)){
          if (!String(k).toUpperCase().includes('SEMANA')) continue;
          const regs = v.registros || [], tot = v.totais || {};
          if (regs.some(r => Math.abs(num(r.total_entradas)) > EPS || Math.abs(num(r.total_despesas)) > EPS)
              || Math.abs(num(tot.total_entradas)) > EPS || Math.abs(num(tot.total_despesas)) > EPS) movidas++;
        }
        parcial = movidas < ciclo.total_semanas;
      }
      series.push({ ano: String(ano), mes, semana: filtroSemanas ? semanasAlvo.join('+').replace(/º\./g, 'ª') : 'Consolidado',
        periodo: rotulo, entradas: acc.ent, dizimos: acc.diz, ofertas: acc.of, despesas: acc.desp, saldo: acc.ent - acc.desp,
        valor_conta_especifica: acc.conta, contas: acc.contas, contas_individuais: acc.indiv, parcial });
    }
  }

  const validos = series.filter(s => (Math.abs(s.entradas) > EPS || Math.abs(s.despesas) > EPS) && !s.parcial);
  const n = Math.max(validos.length, 1);
  const mEnt = validos.reduce((a, s) => a + s.entradas, 0), mDesp = validos.reduce((a, s) => a + s.despesas, 0);
  totais.pontos_total = series.length; totais.pontos_com_dados = validos.length;
  totais.media_entradas = mEnt / n; totais.media_despesas = mDesp / n; totais.media_saldo = (mEnt - mDesp) / n;
  totais.margem_operacional_pct = totais.entradas > 0 ? (totais.entradas - totais.despesas) / totais.entradas * 100 : 0;
  totais.pct_dizimos = totais.entradas > 0 ? totais.dizimos / totais.entradas * 100 : 0;
  totais.pct_ofertas = totais.entradas > 0 ? totais.ofertas / totais.entradas * 100 : 0;
  totais.missoes = Object.entries(totais.contas_detalhe_entradas).reduce((a, [k, v]) => a + (CONTAS_MISSOES.has(cf(k)) ? num(v) : 0), 0);

  /* Ordem oficial das congregações dentro de cada período (não alfabética) */
  const _ordLinha = r => [+String(r.ano || 0).slice(0, 4), indiceMes(r.mes) || 0, parseInt(String(r.semana || ''), 10) || 9, ordemCongregacaoIdxG(r.congregacao)];
  linhas.sort((a, b) => { const ka = _ordLinha(a), kb = _ordLinha(b); for (let i = 0; i < 4; i++){ if (ka[i] !== kb[i]) return ka[i] - kb[i]; } return 0; });

  return { periodos: series.map(s => s.periodo), series, linhas, totais,
    contas_selecionadas: temContas ? contasAlvo : [], semanas_selecionadas: semanasAlvo, filtro_semanas_ativo: filtroSemanas };
}

/* média de referência (paridade com obter_gestao_unificada_web) */
async function mediaReferencia(filtros, dados){
  try {
    const agora = new Date();
    const semanasAlvo = normalizarFiltroSemanas(filtros.semanas);
    const ativo = semanasAlvo[0] !== 'FECHAMENTO DO MÊS' && semanasAlvo.length < 5;
    const idxAtual = agora.getFullYear() * 12 + agora.getMonth();
    const idxFim = ativo ? idxAtual : idxAtual - 1;
    let idxIni, janela;
    if (agora.getFullYear() >= 2027){ idxIni = idxFim - 11; janela = 'ultimos_12_meses'; }
    else { idxIni = agora.getFullYear() * 12; janela = 'ano_vigente'; }
    if (idxFim - idxIni < 1){ idxIni = idxFim - 11; janela = 'ultimos_12_meses'; }
    let rotulo = janela === 'ultimos_12_meses' ? 'Média últimos 12 meses' : 'Média do ano';
    if (ativo && semanasAlvo.length === 1) rotulo += ` (${semanasAlvo[0][0]}ª semana)`;
    const ref = await consultarCruzamento(
      Math.floor(idxIni / 12), ORDEM_MESES[idxIni % 12], Math.floor(idxFim / 12), ORDEM_MESES[idxFim % 12],
      { conselho: filtros.conselho, congregacao: filtros.congregacao, contas: filtros.contas, semanas: ativo ? filtros.semanas : null });
    const chave = (filtros.contas || []).length ? 'valor_conta_especifica' : 'entradas';
    const vals = (ref.series || []).filter(s => Math.abs(num(s.entradas)) > EPS || Math.abs(num(s.despesas)) > EPS).map(s => num(s[chave]));
    const mediaMensal = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const pontos = (dados.series || []).length;
    const mesesSel = gerarListaPeriodos(filtros.ano_ini, filtros.mes_ini, filtros.ano_fim, filtros.mes_fim).length;
    return { valor: pontos > 0 ? mediaMensal * mesesSel / pontos : mediaMensal, valor_mensal: mediaMensal, rotulo, janela };
  } catch(e){ return null; }
}

/* ============================================================================
   ENGINE — analisar_mes_detalhado
   ============================================================================ */
const _mediaCampos = rs => Object.fromEntries(['entradas','dizimos','ofertas','despesas','saldo_liquido'].map(c => [c, rs.length ? rs.reduce((a, r) => a + r[c], 0) / rs.length : 0]));

/* Todos os meses importados anteriores ao mês analisado (multi-ano), em ordem
   cronológica. Reutiliza os resumos já carregados do ano vigente. */
async function historicoMesesFechados(anoI, mesIdx, consF, congF, resumosAno){
  const idxLim = anoI * 12 + (mesIdx - 1);
  const lista = [];
  try {
    const periodos = await listarPeriodos();
    const vistos = new Set();
    await Promise.all(periodos.map(async p => {
      const a = +p.ano, m = indiceMes(p.mes);
      if (!Number.isFinite(a) || m < 1 || m > 12) return;
      const idx = a * 12 + m - 1;
      if (idx >= idxLim || vistos.has(idx)) return;
      vistos.add(idx);
      const r = (a === anoI && resumosAno) ? resumosAno[m] : await resumoMes(a, ORDEM_MESES[m - 1], consF, congF);
      if (r && r.tem_dados) lista.push({ idx, ano: a, mesIdx: m, r });
    }));
  } catch(e){}
  if (!lista.length && resumosAno){
    for (const [i, r] of Object.entries(resumosAno)){
      if (+i < mesIdx && r.tem_dados) lista.push({ idx: anoI * 12 + +i - 1, ano: anoI, mesIdx: +i, r });
    }
  }
  lista.sort((a, b) => a.idx - b.idx);
  return lista;
}

/* Perfil intra-mensal histórico: participação média de cada posição de semana
   no total do mês. Só entram meses com o mesmo ciclo e todas as semanas com
   movimento — meses parciais distorceriam a distribuição. */
function perfilSemanalHistorico(histResumos, cicloAlvo, campo){
  const soma = [0, 0, 0, 0, 0]; let usados = 0;
  for (const h of histResumos){
    if (obterCiclo(h.ano, ORDEM_MESES[h.mesIdx - 1]).total_semanas !== cicloAlvo) continue;
    const sems = h.r.semanas.slice(0, cicloAlvo);
    if (sems.filter(s => s.tem_dados).length < cicloAlvo) continue;
    const total = sems.reduce((a, s) => a + num(s[campo]), 0);
    if (total <= EPS) continue;
    usados++;
    sems.forEach((s, k) => { soma[k] += num(s[campo]) / total; });
  }
  return { perfil: usados ? soma.map(v => v / usados) : null, meses: usados };
}

async function analisarMes(ano, mes){
  const anoI = parseInt(ano, 10);
  if (!Number.isFinite(anoI)) return { sucesso: false, mensagem: 'Ano inválido para análise mensal.' };
  const mesIdx = indiceMes(String(mes || '').trim() || 'Janeiro'), mesNome = ORDEM_MESES[mesIdx - 1];
  const [consF, congF] = filtrosEscopo();

  const resumos = {};
  await Promise.all(ORDEM_MESES.map(async (m, i) => { const r = await resumoMes(anoI, m, consF, congF); if (r) resumos[i + 1] = r; }));
  const atual = resumos[mesIdx];
  if (!atual || !atual.tem_dados) return { sucesso: false, mensagem: `Nenhum movimento financeiro importado para ${mesNome}/${anoI}.` };

  let anterior, rotuloAnt;
  if (mesIdx > 1){ anterior = resumos[mesIdx - 1]; rotuloAnt = `${ORDEM_MESES[mesIdx - 2]}/${anoI}`; }
  else { anterior = await resumoMes(anoI - 1, 'Dezembro', consF, congF); rotuloAnt = `Dezembro/${anoI - 1}`; }
  const mesmoMesLY = await resumoMes(anoI - 1, mesNome, consF, congF);

  const mesesAte = Object.entries(resumos).filter(([i, r]) => +i <= mesIdx && r.tem_dados).map(([, r]) => r);
  const mesesHist = Object.entries(resumos).filter(([i, r]) => +i < mesIdx && r.tem_dados).map(([, r]) => r);
  const mediaMensalAno = _mediaCampos(mesesAte), mediaMensalAnt = _mediaCampos(mesesHist);
  const semAno = mesesAte.reduce((a, r) => a + r.semanas_com_dados, 0);
  const mediaSemAnoEnt = semAno ? mesesAte.reduce((a, r) => a + r.entradas, 0) / semAno : 0;
  const mediaSemAnoDesp = semAno ? mesesAte.reduce((a, r) => a + r.despesas, 0) / semAno : 0;

  const ciclo = obterCiclo(anoI, mesNome);
  const semanasTotal = ciclo.total_semanas;
  const semanasCicloDados = atual.semanas.slice(0, semanasTotal).filter(s => s.tem_dados).length;
  atual.semanas.forEach((s, i) => { s.fora_ciclo = i + 1 > semanasTotal; });
  const faltantes = Math.max(0, semanasTotal - semanasCicloDados);

  const semanasAtualDados = semanasCicloDados > 0 ? atual.semanas.slice(0, semanasCicloDados) : [];
  const entAtualP = semanasAtualDados.reduce((a, s) => a + s.entradas, 0);
  const despAtualP = semanasAtualDados.reduce((a, s) => a + s.despesas, 0);
  const dizAtualP = semanasAtualDados.reduce((a, s) => a + s.dizimos, 0);
  const ofAtualP = semanasAtualDados.reduce((a, s) => a + s.ofertas, 0);
  let entAntP = 0, despAntP = 0, dizAntP = 0, ofAntP = 0;
  let vEquivEnt = null, vEquivDesp = null, vEquivDiz = null, vEquivOf = null, vEquivRes = null;
  if (anterior && semanasCicloDados > 0){
    const sAnt = anterior.semanas.slice(0, semanasCicloDados);
    entAntP = sAnt.reduce((a, s) => a + s.entradas, 0); despAntP = sAnt.reduce((a, s) => a + s.despesas, 0);
    dizAntP = sAnt.reduce((a, s) => a + s.dizimos, 0); ofAntP = sAnt.reduce((a, s) => a + s.ofertas, 0);
    vEquivEnt = variacaoPct(entAtualP, entAntP); vEquivDesp = variacaoPct(despAtualP, despAntP);
    vEquivDiz = variacaoPct(dizAtualP, dizAntP); vEquivOf = variacaoPct(ofAtualP, ofAntP);
    vEquivRes = variacaoPct(entAtualP - despAtualP, entAntP - despAntP);
  }

  /* Mesma base parcial para média anual e mesmo mês do ano anterior:
     compara as N primeiras semanas de cada período, nunca parcial × cheio. */
  let vMediaEquiv = null, vYoyEquiv = null;
  if (semanasCicloDados > 0){
    if (mesesHist.length){
      const baseM = mediaArr(mesesHist.map(r => r.semanas.slice(0, semanasCicloDados).reduce((a, s) => a + num(s.entradas), 0)));
      vMediaEquiv = variacaoPct(entAtualP, baseM);
    }
    if (mesmoMesLY){
      const baseY = mesmoMesLY.semanas.slice(0, semanasCicloDados).reduce((a, s) => a + num(s.entradas), 0);
      vYoyEquiv = variacaoPct(entAtualP, baseY);
    }
  }

  /* ---- Histórico multi-ano (2023+ importado) para as projeções ---- */
  const histResumos = await historicoMesesFechados(anoI, mesIdx, consF, congF, resumos);
  const idxObsSem = atual.semanas.slice(0, semanasTotal).map((s, i) => s.tem_dados ? i : -1).filter(i => i >= 0);
  const razoes = histResumos.filter(h => num(h.r.entradas) > EPS).map(h => num(h.r.despesas) / num(h.r.entradas));
  const razaoDespEnt = razoes.length ? mediaArr(razoes) : 1;

  /* Fechamento do mês: combina o ritmo do próprio mês com o escalonamento pelo
     perfil semanal histórico — se as semanas já fechadas costumam concentrar
     X% do total mensal, o acumulado projeta o fechamento por essa proporção. */
  const estimarFechamento = (parcial, mediaSemMes, campo) => {
    const estimRitmo = parcial + mediaSemMes * faltantes;
    const { perfil, meses: nPerfil } = perfilSemanalHistorico(histResumos, semanasTotal, campo);
    if (!perfil || parcial <= EPS) return { valor: estimRitmo, fonte: 'ritmo semanal do mês' };
    const cumObs = idxObsSem.reduce((a, k) => a + perfil[k], 0);
    if (cumObs < 0.02) return { valor: estimRitmo, fonte: 'ritmo semanal do mês' };
    const estimPerfil = parcial / cumObs;
    const w = Math.min(0.7, nPerfil / 10);
    return { valor: w * estimPerfil + (1 - w) * estimRitmo, fonte: `perfil histórico (${nPerfil} meses)` };
  };
  const estFechEnt = estimarFechamento(entAtualP, num(atual.media_semanal_entradas), 'entradas');
  const estFechDesp = estimarFechamento(despAtualP, num(atual.media_semanal_despesas), 'despesas');
  const entradasProj = estFechEnt.valor;
  const caixaDisp = atual.saldo_inicial_mes + entradasProj;
  const despesasProj = Math.max(despAtualP, Math.min(Math.max(estFechDesp.valor, entradasProj * razaoDespEnt), Math.max(caixaDisp, despAtualP)));

  const projecao = {
    mes_em_andamento: faltantes > 0, semanas_restantes: faltantes,
    fechamento_entradas: +entradasProj.toFixed(2), fechamento_despesas: +despesasProj.toFixed(2),
    base_semanal_usada: estFechEnt.fonte, razao_desp_ent: +razaoDespEnt.toFixed(4),
  };
  projecao.fechamento_saldo = +(projecao.fechamento_entradas - projecao.fechamento_despesas).toFixed(2);

  const equiv = { rotulo: rotuloAnt, semanas_equivalentes: semanasCicloDados,
    entradas_parcial_atual: +entAtualP.toFixed(2), despesas_parcial_atual: +despAtualP.toFixed(2),
    dizimos_parcial_atual: +dizAtualP.toFixed(2), ofertas_parcial_atual: +ofAtualP.toFixed(2),
    entradas_parcial_anterior: +(anterior && semanasCicloDados > 0 ? entAntP : 0).toFixed(2),
    despesas_parcial_anterior: +(anterior && semanasCicloDados > 0 ? despAntP : 0).toFixed(2),
    dizimos_parcial_anterior: +dizAntP.toFixed(2), ofertas_parcial_anterior: +ofAntP.toFixed(2),
    resultado_parcial_anterior: +(anterior && semanasCicloDados > 0 ? entAntP - despAntP : 0).toFixed(2),
    var_entradas_equiv: vEquivEnt, var_despesas_equiv: vEquivDesp, var_dizimos_equiv: vEquivDiz,
    var_ofertas_equiv: vEquivOf, var_resultado_equiv: vEquivRes };

  /* Próximo mês: taxa semanal combinando três estimadores —
     sazonalidade (mesmo mês em anos anteriores, peso por recência),
     tendência (regressão dos últimos ≤12 meses) e média móvel de 3 meses. */
  const pMesIdxNum = mesIdx < 12 ? mesIdx + 1 : 1;
  const [pNome, pAno] = [ORDEM_MESES[pMesIdxNum - 1], pMesIdxNum === 1 ? anoI + 1 : anoI];
  const taxaSemMes = (h, campo) => num(h.r[campo]) / Math.max(1, num(h.r.semanas_com_dados));
  const projTaxaSemanal = campo => {
    const taxas = histResumos.map(h => taxaSemMes(h, campo));
    const n = taxas.length;
    if (!n) return null;
    const janela = taxas.slice(-12);
    const [a, b] = polyfit1(janela.map((_, i) => i), janela);
    const tendencia = Math.max(0, a * janela.length + b);
    const movel = mediaArr(taxas.slice(-3));
    /* Índice sazonal do mês-alvo: razão entre a taxa do mesmo mês e a média
       do próprio ano — remove a deriva de nível (crescimento) e isola o
       efeito do mês. Aplicado sobre o nível recente (média 6m). */
    const idxSazonais = [];
    for (const h of histResumos.filter(h => h.mesIdx === pMesIdxNum)){
      const doAno = histResumos.filter(x => x.ano === h.ano);
      if (doAno.length < 6) continue;
      const mediaAno = mediaArr(doAno.map(x => taxaSemMes(x, campo)));
      if (mediaAno > EPS) idxSazonais.push(taxaSemMes(h, campo) / mediaAno);
    }
    let sazonal = null;
    if (idxSazonais.length){
      const nivel = mediaArr(taxas.slice(-6));
      const pesos = idxSazonais.map((_, i) => i + 1);
      const idxS = idxSazonais.reduce((acc, v, i) => acc + v * pesos[i], 0) / pesos.reduce((acc, v) => acc + v, 0);
      sazonal = Math.max(0, nivel * Math.min(1.6, Math.max(0.5, idxS)));
    }
    let taxa;
    if (sazonal !== null && idxSazonais.length >= 2) taxa = 0.5 * sazonal + 0.3 * tendencia + 0.2 * movel;
    else if (sazonal !== null) taxa = 0.35 * sazonal + 0.4 * tendencia + 0.25 * movel;
    else taxa = n >= 3 ? 0.7 * tendencia + 0.3 * movel : movel;
    return { taxa: Math.max(0, taxa), nSazonal: idxSazonais.length };
  };
  const semanasProx = obterCiclo(pAno, pNome).total_semanas;
  const projEnt = projTaxaSemanal('entradas');
  const projDespT = projTaxaSemanal('despesas');
  const taxaProx = projEnt ? projEnt.taxa : num(atual.media_semanal_entradas);
  const projEntProx = taxaProx * semanasProx;
  const projDespProx = projDespT ? projDespT.taxa * semanasProx : projEntProx * razaoDespEnt;
  const nHist = histResumos.length;
  const movel3 = nHist ? mediaArr(histResumos.slice(-3).map(h => num(h.r.entradas))) : 0;
  /* Confiança: volume de histórico, presença de sazonalidade e dispersão (CV)
     da taxa semanal — séries estáveis e com vários anos geram alta confiança. */
  const taxasEnt = histResumos.map(h => taxaSemMes(h, 'entradas'));
  const mediaT = mediaArr(taxasEnt);
  const cv = mediaT > EPS ? Math.sqrt(mediaArr(taxasEnt.map(v => (v - mediaT) ** 2))) / mediaT : 9;
  const confianca = nHist >= 12 && (projEnt?.nSazonal || 0) >= 2 && cv < 0.35 ? 'alta' : nHist >= 6 ? 'moderada' : 'baixa';
  Object.assign(projecao, {
    proximo_mes_entradas: +projEntProx.toFixed(2), proximo_mes_despesas: +projDespProx.toFixed(2),
    proximo_mes_saldo: +(projEntProx - projDespProx).toFixed(2), proximo_mes_rotulo: `${pNome}/${pAno}`,
    semanas_proximo_mes: semanasProx, taxa_semanal_projetada: +taxaProx.toFixed(2),
    media_movel_3m_entradas: +movel3.toFixed(2),
    confianca, meses_historico: nHist, meses_sazonais: projEnt?.nSazonal || 0,
  });

  const comparativos = {
    mes_anterior: { rotulo: rotuloAnt, dados: anterior,
      var_entradas: anterior ? variacaoPct(atual.entradas, anterior.entradas) : null,
      var_dizimos: anterior ? variacaoPct(atual.dizimos, anterior.dizimos) : null,
      var_ofertas: anterior ? variacaoPct(atual.ofertas, anterior.ofertas) : null,
      var_despesas: anterior ? variacaoPct(atual.despesas, anterior.despesas) : null,
      var_saldo: anterior ? variacaoPct(atual.saldo_liquido, anterior.saldo_liquido) : null },
    media_anual: { media_mensal: mediaMensalAno, media_mensal_anteriores: mediaMensalAnt,
      media_semanal_entradas: mediaSemAnoEnt, media_semanal_despesas: mediaSemAnoDesp, semanas_contabilizadas: semAno,
      var_entradas: variacaoPct(atual.entradas, mediaMensalAno.entradas),
      var_despesas: variacaoPct(atual.despesas, mediaMensalAno.despesas),
      var_entradas_anteriores: variacaoPct(atual.entradas, mediaMensalAnt.entradas),
      var_semanal_entradas: variacaoPct(atual.media_semanal_entradas, mediaSemAnoEnt),
      var_entradas_equiv: vMediaEquiv },
    mesmo_mes_ano_anterior: { rotulo: `${mesNome}/${anoI - 1}`, dados: mesmoMesLY,
      var_entradas: mesmoMesLY ? variacaoPct(atual.entradas, mesmoMesLY.entradas) : null,
      var_despesas: mesmoMesLY ? variacaoPct(atual.despesas, mesmoMesLY.despesas) : null,
      var_entradas_equiv: vYoyEquiv },
    mes_anterior_equiv: equiv,
  };

  const insights = []; const ins = (tipo, texto) => insights.push({ tipo, texto });
  const nEq = equiv.semanas_equivalentes;
  const rotEq = rot => `${nEq === 1 ? '1ª' : `${nEq} primeiras`} semana${nEq === 1 ? '' : 's'} de ${rot}`;
  let vEnt, rotCmpEnt, vDesp, rotCmpDesp;
  /* Mês em andamento: parcial × parcial (semanas equivalentes); sem base
     equivalente, omite a comparação em vez de cair no parcial × mês cheio. */
  if (projecao.mes_em_andamento){
    vEnt = equiv.var_entradas_equiv; rotCmpEnt = rotEq(rotuloAnt);
    if (vEnt === null && anterior) ins('info', `Comparativo de entradas com ${rotuloAnt} ainda indisponível — semanas iniciais do mês anterior sem dados.`);
  } else { vEnt = comparativos.mes_anterior.var_entradas; rotCmpEnt = rotuloAnt; }
  if (vEnt !== null){
    if (vEnt > 3) ins('positivo', `Entradas ${vEnt >= 0 ? '+' : ''}${vEnt.toFixed(1)}% acima de ${rotCmpEnt}.`);
    else if (vEnt < -3) ins('atencao', `Entradas ${vEnt.toFixed(1)}% abaixo de ${rotCmpEnt}.`);
    else ins('neutro', `Entradas estáveis em relação a ${rotCmpEnt} (${vEnt >= 0 ? '+' : ''}${vEnt.toFixed(1)}%).`);
  }
  if (projecao.mes_em_andamento){ vDesp = equiv.var_despesas_equiv; rotCmpDesp = rotEq(rotuloAnt); }
  else { vDesp = comparativos.mes_anterior.var_despesas; rotCmpDesp = rotuloAnt; }
  if (vDesp !== null){
    if (vDesp > 8) ins('atencao', `Despesas +${vDesp.toFixed(1)}% acima de ${rotCmpDesp} — verifique saídas extraordinárias.`);
    else if (vDesp < -8) ins('positivo', `Despesas ${vDesp.toFixed(1)}% abaixo de ${rotCmpDesp}.`);
  }
  const vAno = projecao.mes_em_andamento ? vMediaEquiv : comparativos.media_anual.var_entradas;
  const rotAno = projecao.mes_em_andamento ? `média do mesmo período dos meses de ${anoI}` : `média mensal de ${anoI}`;
  if (vAno !== null){
    if (vAno >= 5) ins('positivo', `Mês +${vAno.toFixed(1)}% acima da ${rotAno}.`);
    else if (vAno <= -5) ins('atencao', `Mês ${vAno.toFixed(1)}% abaixo da ${rotAno}.`);
  }
  const vYoy = projecao.mes_em_andamento ? vYoyEquiv : comparativos.mesmo_mes_ano_anterior.var_entradas;
  const rotYoy = projecao.mes_em_andamento ? rotEq(`${mesNome}/${anoI - 1}`) : `${mesNome}/${anoI - 1}`;
  if (vYoy !== null) ins(vYoy >= 0 ? 'positivo' : 'atencao', `Comparado a ${rotYoy}, as entradas variaram ${vYoy >= 0 ? '+' : ''}${vYoy.toFixed(1)}%.`);
  if (atual.saldo_liquido < 0) ins('negativo', `Resultado do mês negativo: ${moeda(atual.saldo_liquido)} — despesas superaram entradas.`);
  else if (atual.despesas > 0 && atual.entradas > 0 && atual.saldo_liquido / atual.entradas < 0.05) ins('atencao', 'Margem de saldo líquido abaixo de 5% das entradas — folga financeira apertada.');
  const semanasOk = atual.semanas.filter(s => s.tem_dados);
  if (semanasOk.length){
    const melhor = semanasOk.reduce((a, b) => b.entradas > a.entradas ? b : a);
    const pior = semanasOk.reduce((a, b) => b.entradas < a.entradas ? b : a);
    ins('neutro', `Melhor semana: ${tituloSemana(melhor.semana)} (${moeda(melhor.entradas)}). Menor: ${tituloSemana(pior.semana)} (${moeda(pior.entradas)}).`);
  }
  if (atual.entradas > 0) ins('neutro', `Dízimos representam ${(atual.dizimos / atual.entradas * 100).toFixed(1)}% das entradas; ofertas ${(atual.ofertas / atual.entradas * 100).toFixed(1)}%.`);
  if (Object.keys(atual.por_congregacao).length){
    const [nomeD, dD] = Object.entries(atual.por_congregacao).reduce((a, b) => b[1].entradas > a[1].entradas ? b : a);
    ins('neutro', `Congregação destaque em entradas: ${nomeD} (${moeda(dD.entradas)}).`);
  }
  if (projecao.mes_em_andamento) ins('info', `Mês em andamento (${semanasCicloDados}/${semanasTotal} fechamentos): projeção de fechamento em ${moeda(projecao.fechamento_entradas)} de entradas e ${moeda(projecao.fechamento_saldo)} de saldo líquido.`);
  const semanasFora = atual.semanas.filter(s => s.fora_ciclo && s.tem_dados);
  if (semanasFora.length) ins('atencao', `Há movimento lançado em semana fora do ciclo configurado (${semanasTotal} fechamentos): ${semanasFora.map(s => s.semana).join(', ')}.`);
  ins('info', `Projeção para o próximo mês: ${moeda(projecao.proximo_mes_entradas)} de entradas (confiança ${projecao.confianca}, base ${nHist} meses).`);

  // Visão restrita (congregação/conselho filtrado ou escopo limitado do usuário):
  // oculta cards de despesa/resultado/caixa e os feedbacks ligados a eles.
  const escopoRestrito = !!(atual.escopo_restrito || atual.escopo_resumo);
  const insightsVis = escopoRestrito ? insights.filter(i => !/despesa|resultado|saldo|caixa|margem|d[eé]ficit|super[aá]vit/i.test(i.texto)) : insights;

  return { sucesso: true, periodo: { ano: String(anoI), mes: mesNome, mes_indice: mesIdx },
    atual, comparativos, projecao, ciclo, insights: insightsVis, escopo_resumo: atual.escopo_resumo || '',
    escopo_restrito: escopoRestrito,
    serie_anual: Object.entries(resumos).sort((a, b) => +a[0] - +b[0]).map(([i, r]) => ({ mes: ORDEM_MESES[+i - 1], mes_indice: +i, entradas: r.entradas, despesas: r.despesas, saldo: r.saldo_liquido, semanas_com_dados: r.semanas_com_dados })) };
}

/* ============================================================================
   ENGINE — calcular_fluxo_caixa
   ============================================================================ */
function semanaCorrente(resumo, totalSemanas){
  if (!resumo) return 1;
  for (let i = 0; i < Math.min(totalSemanas, resumo.semanas.length); i++) if (!resumo.semanas[i].tem_dados) return i + 1;
  return totalSemanas;
}
function saldoSemanaAnterior(resumo, semanaAtual){
  if (!resumo) return 0;
  if (semanaAtual <= 1) return num(resumo.saldo_mes_anterior);
  const ant = resumo.semanas[semanaAtual - 2] || {};
  const acum = num(ant.saldo_campo);
  if (Math.abs(acum) < EPS && !ant.tem_dados) return 0;
  return Math.abs(acum) > EPS ? acum : num(ant.saldo);
}
async function mediaSemanalAno(anoI, mesIdx, consF, congF){
  let ent = 0, sem = 0;
  for (let i = 1; i <= mesIdx; i++){
    const r = await resumoMes(anoI, ORDEM_MESES[i - 1], consF, congF);
    if (r && r.tem_dados){ ent += r.entradas; sem += r.semanas_com_dados; }
  }
  return sem ? ent / sem : 0;
}
async function mediaSemanaPosicao(anoI, mesIdx, semanaAtual, consF, congF){
  /* Média ponderada por recência da mesma posição de semana em todo o
     histórico importado (multi-ano) — meses recentes pesam mais. */
  const vals = [];
  const idxLim = anoI * 12 + (mesIdx - 1);
  try {
    const periodos = await listarPeriodos();
    const vistos = new Set();
    await Promise.all(periodos.map(async p => {
      const a = +p.ano, m = indiceMes(p.mes);
      if (!Number.isFinite(a) || m < 1 || m > 12) return;
      const idx = a * 12 + m - 1;
      if (idx >= idxLim || vistos.has(idx)) return;
      vistos.add(idx);
      const r = await resumoMes(a, ORDEM_MESES[m - 1], consF, congF);
      const sems = (r || {}).semanas || [];
      if (semanaAtual <= sems.length && sems[semanaAtual - 1].tem_dados)
        vals.push({ idx, v: num(sems[semanaAtual - 1].entradas) });
    }));
  } catch(e){}
  if (!vals.length) return [0, 0];
  vals.sort((a, b) => a.idx - b.idx);
  const pesos = vals.map((_, i) => i + 1);
  const media = vals.reduce((acc, x, i) => acc + x.v * pesos[i], 0) / pesos.reduce((a, b) => a + b, 0);
  return [media, vals.length];
}
async function calcularFluxo(ano, mes){
  const anoI = parseInt(ano, 10);
  if (!Number.isFinite(anoI)) return { sucesso: false, mensagem: 'Ano inválido.' };
  const mesIdx = indiceMes(String(mes || '').trim() || 'Janeiro'), mesNome = ORDEM_MESES[mesIdx - 1];
  const [consF, congF] = filtrosEscopo();
  const ciclo = obterCiclo(anoI, mesNome);
  const totalSemanas = ciclo.total_semanas;
  const resumo = await resumoMes(anoI, mesNome, consF, congF);
  const semanaAtual = semanaCorrente(resumo, totalSemanas);
  const saldoAnt = saldoSemanaAnterior(resumo, semanaAtual);
  const deficitAnt = Math.min(0, saldoAnt);
  const brutoNec = deficitAnt < 0 ? +(Math.abs(deficitAnt) / FATOR_RETENCAO_CAIXA).toFixed(2) : 0;

  const semanas = (resumo || {}).semanas || [];
  let receitaRealizada = 0;
  if (resumo && semanaAtual <= semanas.length && semanas[semanaAtual - 1].tem_dados) receitaRealizada = num(semanas[semanaAtual - 1].entradas);
  const mediaSemMes = num((resumo || {}).media_semanal_entradas);
  const [mediaPos, nPos] = await mediaSemanaPosicao(anoI, mesIdx, semanaAtual, consF, congF);
  const mediaSemAno = resumo ? await mediaSemanalAno(anoI, mesIdx, consF, congF) : 0;
  let receitaProj, origem;
  if (mediaPos){ receitaProj = mediaPos; origem = 'posicao'; }
  else if (mediaSemMes){ receitaProj = mediaSemMes; origem = 'mes'; }
  else { receitaProj = mediaSemAno; origem = 'ano'; }
  const rGerentes = receitaRealizada || receitaProj;

  const despesas = listarDespesas(anoI, mesNome).map(d => ({ ...d, quitada: _quitada(d), paga_semana_atual: !!d.quitacao?.[String(semanaAtual)] }));
  const dPago = +despesas.filter(d => d.quitada).reduce((a, d) => a + d.valor_previsto, 0).toFixed(2);
  const dPend = +despesas.filter(d => !d.quitada).reduce((a, d) => a + d.valor_previsto, 0).toFixed(2);
  const sLiquido = +(rGerentes - brutoNec - dPend).toFixed(2);
  const base = dPend + dPago, limiar = LIMIAR_SEMAFORO_AMARELO * Math.max(base, brutoNec);
  const semaforo = sLiquido >= 0 ? 'verde' : (limiar > 0 && Math.abs(sLiquido) <= limiar ? 'amarelo' : 'vermelho');
  const porCat = {};
  for (const d of despesas) if (!d.quitada) porCat[d.categoria] = (porCat[d.categoria] || 0) + d.valor_previsto;
  const catMaior = Object.entries(porCat).sort((a, b) => b[1] - a[1])[0]?.[0] || '';

  const hoje = new Date();
  const mesFechado = (anoI * 12 + mesIdx) < (hoje.getFullYear() * 12 + hoje.getMonth() + 1) || (resumo && num(resumo.semanas_com_dados) >= totalSemanas);
  let fechamentoReal = {};
  if (mesFechado && resumo){
    const resultado = num(resumo.entradas) - num(resumo.despesas);
    let caixaFinal = num(resumo.saldo_campo);
    if (Math.abs(caixaFinal) < EPS) caixaFinal = num(resumo.saldo_inicial_mes) + resultado;
    fechamentoReal = { entradas_mes: +num(resumo.entradas).toFixed(2), despesas_mes: +num(resumo.despesas).toFixed(2),
      resultado_mes: +resultado.toFixed(2), caixa_final: +caixaFinal.toFixed(2), saldo_inicial: +num(resumo.saldo_inicial_mes).toFixed(2) };
  }
  return { sucesso: true, periodo: { ano: String(anoI), mes: mesNome, mes_indice: mesIdx }, ciclo, semana_atual: semanaAtual,
    mes_fechado: mesFechado, fechamento_real: fechamentoReal,
    saldo_semana_anterior: +saldoAnt.toFixed(2), deficit_anterior: +deficitAnt.toFixed(2), bruto_necessario: brutoNec,
    receita_realizada_semana: +receitaRealizada.toFixed(2), receita_projetada_semana: +receitaProj.toFixed(2),
    receita_origem: receitaRealizada ? 'realizada' : origem, meses_historico_posicao: nPos,
    receita_gerentes: +rGerentes.toFixed(2), despesas, despesas_pendentes: dPend, despesas_quitadas: dPago,
    total_despesas: +(dPend + dPago).toFixed(2),
    pct_despesas_pendentes: (dPend + dPago) ? +(dPend / (dPend + dPago) * 100).toFixed(1) : 0,
    categoria_maior_pendencia: catMaior, saldo_liquido: sLiquido, semaforo };
}

/* ============================================================================
   UI — shell + 5 abas
   ============================================================================ */
const G = {
  /* Abre direto na Análise do Mês (visão do dia a dia: KPIs, gráficos e
     "Copiar situação" já carregados) em vez do Cruzamento, que pede filtros. */
  aba: 'mensal', dados: null, mensal: null, fluxo: null,
  periodos: [], graf: null, grafMS: null, grafME: null,
  modelo: 'bar', dimensao: 'tempo', editando: null, filtrosAberto: true, contasAberto: false, contasEntradasAberto: false, contasSaidasAberto: false,
  filtroMensal: null,
};
const ABAS = [
  ['mensal', 'Análise do Mês', 'fa-calendar-week', '#8b5cf6'],
  ['cruzamento', 'Comparativos & Gráficos', 'fa-code-compare', '#f59e0b'],
  ['estudo', 'Estudo Anual', 'fa-chart-column', '#0ea5e9'],
  ['relatorios', 'Relatórios', 'fa-file-pdf', '#ef4444'],
];
const el = id => document.getElementById(id);
const card = (titulo, valor, cor = '', det = '') => `
  <div class="border rounded-xl p-3" style="background:var(--bg-card);border-color:var(--border-color)">
    <p class="text-[10px] font-bold uppercase opacity-60">${titulo}</p>
    <p class="mt-1 text-base font-black tabular-nums ${cor}">${valor}</p>
    ${det ? `<p class="text-[10px] opacity-50 mt-0.5">${det}</p>` : ''}
  </div>`;
const linhaInd = (nome, valor, max) => {
  const pct = max > 0 ? Math.max(2, Math.min(100, num(valor) / max * 100)) : 2;
  return `<div><div class="flex justify-between gap-3 text-xs mb-1"><span class="truncate">${esc(nome || 'Não informado')}</span><strong>${moeda(valor)}</strong></div>
    <div class="h-1.5 rounded-full overflow-hidden" style="background:var(--bg-surface)"><div class="h-full bg-amber-500 rounded-full" style="width:${pct}%"></div></div></div>`;
};
const seloVar = (v, invertido = false) => {
  if (v === null || v === undefined || isNaN(v)) return '<span class="text-[10px] opacity-50">sem base</span>';
  const bom = invertido ? v <= 0 : v >= 0;
  return `<span class="${bom ? 'text-emerald-500' : 'text-red-500'} text-[10px] font-bold">● ${v >= 0 ? '+' : ''}${num(v).toFixed(1).replace('.', ',')}%</span>`;
};
const selHtml = (id, opts, val, onchange, cls) => `<select id="${id}" ${onchange ? `onchange="${onchange}"` : ''} class="px-2 py-1.5 rounded-lg border text-xs ${cls || ''}" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;

window.renderGestao = function(){
  el('dash-conteudo').innerHTML = `
    <div class="space-y-3">
      <div class="flex items-center gap-3 pb-3 border-b" style="border-color:var(--border-color)">
        <div class="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0" style="background:rgba(245,158,11,.12)"><i class="fa-solid fa-chart-pie text-lg text-amber-500"></i></div>
        <div class="flex-1 min-w-0"><h2 class="font-bold text-sm">Gestão Unificada</h2><p class="text-[10px] opacity-60">BI financeiro, projeções e relatórios — mesmos cálculos do desktop</p></div>
      </div>
      <div class="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" style="scrollbar-width:none">
        ${ABAS.filter(([id]) => sgeAbaPermitida('gestao', id)).map(([id, nome, ico, cor]) => `<button onclick="gestaoAba('${id}')" id="gnav-${id}" class="gestao-nav shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold border cursor-pointer whitespace-nowrap" style="border-color:var(--border-color)"><i class="fa-solid ${ico}" style="color:${cor}"></i>${nome}</button>`).join('')}
      </div>
      <div id="gestao-corpo"><div class="flex items-center justify-center gap-2.5 py-16 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando módulo…</div></div>
    </div>`;
  gestaoAba(G.aba);
};

window.gestaoAba = async function(aba){
  if (!['usuarios', 'dispositivos'].includes(aba) && !sgeAbaPermitida('gestao', aba)) {
    const primeira = (ABAS.find(([id]) => sgeAbaPermitida('gestao', id)) || [])[0];
    if (!primeira) { el('gestao-corpo').innerHTML = '<p class="text-center text-xs py-10" style="color:var(--text-muted)">Nenhuma aba liberada para o seu perfil.</p>'; return; }
    aba = primeira;
  }
  G.aba = aba;
  document.querySelectorAll('.gestao-nav').forEach(b => {
    const ativo = b.id === `gnav-${aba}`;
    b.style.background = ativo ? 'var(--color-primary-light)' : 'var(--bg-card)';
    b.style.borderColor = ativo ? 'var(--color-primary)' : 'var(--border-color)';
  });
  if (aba === 'usuarios') return renderAbaUsuarios();
  if (aba === 'dispositivos') return renderAbaDispositivos();
  if (!G.periodos.length) G.periodos = await listarPeriodos();
  if (aba === 'cruzamento' || aba === 'relatorios') renderAbaCruzamento();
  else if (aba === 'mensal') renderAbaMensal();
  else if (aba === 'estudo') renderAbaEstudo();
};

/* ===================== ABAS — Comparativos & Gráficos + Relatórios ===================== */
function _filtrosUI(){
  const ord = [...G.periodos].sort((a, b) => (+b.ano) - (+a.ano) || indiceMes(b.mes) - indiceMes(a.mes));
  const ult = ord[0] || { ano: new Date().getFullYear(), mes: ORDEM_MESES[new Date().getMonth()] };
  const anos = [...new Set(G.periodos.map(p => String(p.ano)))].sort().map(a => [a, a]);
  if (!anos.length) anos.push([String(ult.ano), String(ult.ano)]);
  const mesesOpts = ORDEM_MESES.map(m => [m, m]);
  const f = G.filtros || { ano_ini: ult.ano, mes_ini: ult.mes, ano_fim: ult.ano, mes_fim: ult.mes, conselho: 'Todos', congregacao: 'Todas', semanas: [], contas: [] };
  G.filtros = f;
  const nContas = f.contas.length, nSem = f.semanas.length;
  return `
    <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
      <button onclick="G_filtrosToggle()" class="w-full flex items-center justify-between text-xs font-bold cursor-pointer">
        <span class="flex items-center gap-2"><i class="fa-solid fa-filter text-amber-500"></i>Filtros do cruzamento</span>
        <i class="fa-solid ${G.filtrosAberto ? 'fa-chevron-up' : 'fa-chevron-down'} opacity-60"></i>
      </button>
      <p class="text-[10px] opacity-60">${f.mes_ini}/${f.ano_ini} a ${f.mes_fim}/${f.ano_fim} • ${f.conselho}${f.congregacao !== 'Todas' ? ' • ' + f.congregacao : ''} • ${nContas ? nContas + ' conta(s)' : 'Todas as contas'}${nSem ? ' • ' + nSem + ' semana(s)' : ''}</p>
      <div id="gestao-filtros-corpo" class="${G.filtrosAberto ? '' : 'hidden'} space-y-2.5">
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Modo de análise</span>
          <select id="gestao-dimensao" onchange="gestaoDimensao(this.value)" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            <option value="tempo" ${G.dimensao==='tempo'?'selected':''}>Evolução por período</option>
            <option value="anual" ${G.dimensao==='anual'?'selected':''}>Comparativo anual</option>
            <option value="anual_mes" ${G.dimensao==='anual_mes'?'selected':''}>Anual mês a mês</option>
            <option value="comparar" ${G.dimensao==='comparar'?'selected':''}>Comparar meses</option>
            <option value="tabela" ${G.dimensao==='tabela'?'selected':''}>Tabela anual lado a lado</option>
            <option value="conselho" ${G.dimensao==='conselho'?'selected':''}>Comparar conselhos</option>
            <option value="congregacao" ${G.dimensao==='congregacao'?'selected':''}>Comparar congregações</option>
          </select></div>
        <div id="gf-cmp-wrap" class="${G.dimensao==='comparar' ? '' : 'hidden'} space-y-1.5">
          <span class="text-[10px] font-bold uppercase opacity-60 block">Meses a comparar (até 4)</span>
          <div id="gf-cmp-slots" class="flex flex-wrap gap-1.5"></div>
          <div class="flex items-center gap-2"><button onclick="gestaoAddSlot()" class="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-plus mr-1"></i>Mês</button><span id="gf-cmp-status" class="text-[10px] opacity-60"></span></div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">De</span><div class="flex gap-1.5">${selHtml('gf-ano-ini', anos, f.ano_ini)}${selHtml('gf-mes-ini', mesesOpts, f.mes_ini)}</div></div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Até</span><div class="flex gap-1.5">${selHtml('gf-ano-fim', anos, f.ano_fim)}${selHtml('gf-mes-fim', mesesOpts, f.mes_fim)}</div></div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Conselho</span><select id="gf-conselho" onchange="gestaoMudaConselho()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="Todos">Todos</option></select></div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Congregação</span><select id="gf-congregacao" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="Todas">Todas</option></select></div>
        </div>
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Semanas específicas</span>
          <div class="flex flex-wrap gap-1.5">${[1,2,3,4,5].map(n => `<button onclick="gestaoToggleSemana(${n})" class="gsem px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer" data-sem="${n}" style="border-color:var(--border-color)">${n}ª</button>`).join('')}
            <span class="text-[10px] opacity-50 self-center">vazio = fechamento do mês</span></div></div>
        <div>
          <button onclick="G_contasToggle()" class="w-full flex items-center justify-between px-2.5 py-2 rounded-lg border text-[11px] font-bold cursor-pointer" style="border-color:var(--border-color)">
            <span id="gestao-contas-titulo"><i class="fa-solid fa-list-check mr-1.5 text-amber-500"></i>Contas analisadas ${nContas ? `(${nContas} selecionadas)` : '(todas)'}</span>
            <i class="fa-solid ${G.contasAberto ? 'fa-chevron-up' : 'fa-chevron-down'} opacity-60"></i></button>
          <div id="gestao-contas-corpo" class="${G.contasAberto ? '' : 'hidden'} mt-2 border rounded-xl p-2 space-y-1" style="border-color:var(--border-color)">
            <input id="gf-busca-conta" oninput="gestaoBuscaConta()" placeholder="Buscar conta…" class="w-full px-2.5 py-1.5 rounded-lg border text-xs mb-1" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            <button onclick="G_contasGrupoToggle('entradas', this)" class="w-full flex items-center justify-between text-[10px] font-bold uppercase opacity-60 pt-1 cursor-pointer"><span>Entradas (${CONTAS_ENTRADAS_BI.length})</span><i class="fa-solid ${G.contasEntradasAberto ? 'fa-chevron-up' : 'fa-chevron-down'}"></i></button>
            <div id="gestao-contas-entradas" class="${G.contasEntradasAberto ? '' : 'hidden'} space-y-0.5">
            ${CONTAS_ENTRADAS_BI.map(c => `<label class="gconta flex items-start gap-2 p-1.5 rounded-lg cursor-pointer" data-nome="${esc(cfq(c))}"><input type="checkbox" onchange="gestaoContaMudou()" class="gestao-conta-cb mt-0.5 accent-amber-500" value="${esc(c)}" ${f.contas.includes(c) ? 'checked' : ''}><span class="text-[11px] leading-snug">${esc(c)}</span></label>`).join('')}
            </div>
            <button onclick="G_contasGrupoToggle('saidas', this)" class="w-full flex items-center justify-between text-[10px] font-bold uppercase opacity-60 pt-1 cursor-pointer"><span>Saídas (${CONTAS_SAIDAS_BI.length})</span><i class="fa-solid ${G.contasSaidasAberto ? 'fa-chevron-up' : 'fa-chevron-down'}"></i></button>
            <div id="gestao-contas-saidas" class="${G.contasSaidasAberto ? '' : 'hidden'} space-y-0.5">
            ${CONTAS_SAIDAS_BI.map(c => `<label class="gconta flex items-start gap-2 p-1.5 rounded-lg cursor-pointer" data-nome="${esc(cfq(c))}"><input type="checkbox" onchange="gestaoContaMudou()" class="gestao-conta-cb mt-0.5 accent-red-500" value="${esc(c)}" ${f.contas.includes(c) ? 'checked' : ''}><span class="text-[11px] leading-snug">${esc(c)}</span></label>`).join('')}
            </div>
          </div>
        </div>
        <button onclick="gestaoCarregar()" class="w-full py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#b45309,#d97706)"><i class="fa-solid fa-bolt mr-1.5"></i>Cruzar dados financeiros</button>
      </div>
    </div>`;
}
function _aplicarFiltrosVisivel(){
  el('gestao-filtros-corpo')?.classList.toggle('hidden', !G.filtrosAberto);
  const ico = document.querySelector('#gestao-corpo .fa-chevron-up, #gestao-corpo .fa-chevron-down');
  if (ico){ ico.classList.toggle('fa-chevron-up', G.filtrosAberto); ico.classList.toggle('fa-chevron-down', !G.filtrosAberto); }
}
window.G_filtrosToggle = () => { G.filtrosAberto = !G.filtrosAberto; _aplicarFiltrosVisivel(); };
window.G_contasToggle = () => { G.contasAberto = !G.contasAberto; el('gestao-contas-corpo')?.classList.toggle('hidden', !G.contasAberto); };
window.gestaoToggleSemana = n => {
  const i = G.filtros.semanas.indexOf(`${n}º. SEMANA`);
  if (i >= 0) G.filtros.semanas.splice(i, 1); else G.filtros.semanas.push(`${n}º. SEMANA`);
  document.querySelectorAll('.gsem').forEach(b => {
    const on = G.filtros.semanas.includes(`${b.dataset.sem}º. SEMANA`);
    b.style.background = on ? 'rgba(245,158,11,.18)' : 'transparent';
    b.style.borderColor = on ? '#f59e0b' : 'var(--border-color)';
  });
};
window.G_contasGrupoToggle = (grupo, btn) => {
  const aberto = grupo === 'entradas' ? (G.contasEntradasAberto = !G.contasEntradasAberto) : (G.contasSaidasAberto = !G.contasSaidasAberto);
  el(`gestao-contas-${grupo}`)?.classList.toggle('hidden', !aberto);
  const ico = btn?.querySelector('i.fa-solid');
  if (ico){ ico.classList.toggle('fa-chevron-up', aberto); ico.classList.toggle('fa-chevron-down', !aberto); }
};
window.gestaoContaMudou = () => {
  const cbs = [...document.querySelectorAll('.gestao-conta-cb')];
  cbs.forEach(c => { const l = c.closest('.gconta'); if (l) l.style.background = c.checked ? 'var(--color-primary-light)' : ''; });
  const n = cbs.filter(c => c.checked).length;
  const t = el('gestao-contas-titulo');
  if (t) t.innerHTML = `<i class="fa-solid fa-list-check mr-1.5 text-amber-500"></i>Contas analisadas ${n ? `(${n} selecionadas)` : '(todas)'}`;
};
window.gestaoBuscaConta = () => {
  const q = cfq(el('gf-busca-conta').value);
  if (q){ G.contasEntradasAberto = true; G.contasSaidasAberto = true;
    el('gestao-contas-entradas')?.classList.remove('hidden');
    el('gestao-contas-saidas')?.classList.remove('hidden'); }
  document.querySelectorAll('.gconta').forEach(l => l.classList.toggle('hidden', q && !l.dataset.nome.includes(q)));
};
window.gestaoMudaConselho = async () => {
  const sel = el('gf-conselho'), cong = el('gf-congregacao');
  const { porConselho } = await mapaConselhos();
  const lista = sel.value === 'Todos' ? Object.values(porConselho).flat() : (porConselho[sel.value] || []);
  cong.innerHTML = '<option value="Todas">Todas</option>' + ordenarCongregacoesG([...new Set(lista)]).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
};
function _lerFiltros(){
  const f = G.filtros;
  f.ano_ini = el('gf-ano-ini')?.value ?? f.ano_ini; f.mes_ini = el('gf-mes-ini')?.value ?? f.mes_ini;
  f.ano_fim = el('gf-ano-fim')?.value ?? f.ano_fim; f.mes_fim = el('gf-mes-fim')?.value ?? f.mes_fim;
  f.conselho = el('gf-conselho')?.value || 'Todos'; f.congregacao = el('gf-congregacao')?.value || 'Todas';
  f.contas = [...document.querySelectorAll('.gestao-conta-cb:checked')].map(c => c.value);
  return f;
}
async function _popularConselhos(){
  const { porConselho } = await mapaConselhos();
  const sel = el('gf-conselho'); if (!sel) return;
  sel.innerHTML = '<option value="Todos">Todos</option>' + ordenarConselhosG(Object.keys(porConselho)).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  sel.value = G.filtros.conselho || 'Todos';
  await gestaoMudaConselho();
  el('gf-congregacao').value = G.filtros.congregacao || 'Todas';
}

function renderAbaCruzamento(){
  const corpo = el('gestao-corpo');
  const isCruz = G.aba === 'cruzamento', isRel = G.aba === 'relatorios';
  corpo.innerHTML = _filtrosUI() + (isCruz ? `
      <div id="gestao-kpis" class="grid grid-cols-2 gap-2.5"></div>
      <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex flex-wrap justify-between items-center gap-2 mb-3">
          <div><h3 class="font-bold text-sm">Análise visual</h3><span id="gestao-periodo-label" class="text-[10px] opacity-60"></span></div>
          <div class="flex items-center gap-2 text-xs">
            <div id="gestao-formato-wrap" class="flex rounded-lg border overflow-hidden" style="border-color:var(--border-color)">
              <button id="gfmt-bar" onclick="gestaoModelo('bar')" class="px-2.5 py-1.5 cursor-pointer" title="Colunas"><i class="fa-solid fa-chart-column"></i></button>
              <button id="gfmt-line" onclick="gestaoModelo('line')" class="px-2.5 py-1.5 cursor-pointer" title="Linhas"><i class="fa-solid fa-chart-line"></i></button>
            </div>
            <label id="gestao-media-wrap" class="flex items-center gap-1 text-[10px] font-bold opacity-80"><input type="checkbox" id="gestao-media-cb" onchange="gestaoGrafico()" class="accent-amber-500">Média</label>
          </div>
        </div>
        <div id="gestao-grafico-wrap" class="relative h-64"><canvas id="gestao-canvas"></canvas><p id="gestao-graf-aviso" class="hidden absolute inset-0 flex items-center justify-center text-[11px] opacity-60 text-center px-4">Gráficos indisponíveis — a biblioteca de gráficos não carregou.</p></div>
        <div id="gestao-tabela-wrap" class="hidden overflow-x-auto"><table class="w-full text-left text-xs whitespace-nowrap"><thead style="background:var(--bg-surface)"><tr id="gestao-tabela-head"></tr></thead><tbody id="gestao-tabela-body" class="divide-y" style="border-color:var(--border-color)"></tbody></table></div>
      </div>
      <div id="gestao-comparativos" class="grid grid-cols-3 gap-2.5"></div>
      <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)">
        <h3 class="font-bold text-sm mb-3">Ranking de conselhos</h3><div id="gestao-ranking" class="space-y-3"></div>
      </div>
      <div class="border rounded-xl overflow-x-auto" style="border-color:var(--border-color)">
        <table class="w-full text-left text-xs whitespace-nowrap"><thead class="sticky top-0" style="background:var(--bg-surface)"><tr><th class="p-3">Período</th><th class="p-3">Semana</th><th class="p-3">Conselho</th><th class="p-3">Congregação</th><th class="p-3">Entradas</th><th class="p-3">Dízimos</th><th class="p-3">Ofertas</th><th class="p-3">Despesas</th><th class="p-3" id="gestao-th-valor">Saldo</th></tr></thead>
        <tbody id="gestao-tbody" class="divide-y" style="border-color:var(--border-color)"><tr><td colspan="9" class="p-8 text-center opacity-60">Configure os filtros e cruze os dados.</td></tr></tbody></table>
      </div>` : '')
    + (isRel ? `
      <div class="border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3" style="background:var(--bg-card);border-color:var(--border-color)">
        <div class="flex-1 min-w-48"><h3 class="font-bold text-sm">Relatório oficial da Gestão Unificada</h3><p id="rel-resumo" class="text-xs opacity-70 mt-1">Cruze os dados para visualizar o conteúdo do PDF.</p></div>
        <button onclick="gestaoExportarPDF()" class="px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold cursor-pointer"><i class="fa-solid fa-file-pdf mr-1.5"></i>Gerar PDF</button>
      </div>
      <div id="rel-kpis" class="grid grid-cols-2 gap-2.5"></div>
      <div class="border rounded-xl overflow-x-auto" style="border-color:var(--border-color)">
        <table class="w-full text-left text-xs whitespace-nowrap"><thead class="sticky top-0" style="background:var(--bg-surface)"><tr><th class="p-3">Período</th><th class="p-3">Congregação</th><th class="p-3">Entradas</th><th class="p-3">Despesas</th><th class="p-3">Saldo</th></tr></thead>
        <tbody id="rel-tbody" class="divide-y" style="border-color:var(--border-color)"><tr><td colspan="5" class="p-8 text-center opacity-60">Sem dados para pré-visualização.</td></tr></tbody></table>
      </div>` : '')
    + (isRel && consPodeVer() ? `
      <div class="border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3" style="background:var(--bg-card);border-color:#c9a227">
        <div class="flex-1 min-w-48"><h3 class="font-bold text-sm"><i class="fa-solid fa-layer-group mr-1.5" style="color:#c9a227"></i>Relatório consolidado por congregações</h3><p class="text-xs opacity-70 mt-1">Selecione congregações ou conselhos e consolide as entradas do período.</p></div>
        <button onclick="consTela()" class="px-4 py-2.5 text-white rounded-xl text-xs font-bold cursor-pointer" style="background:#1a2b4a"><i class="fa-solid fa-chart-pie mr-1.5"></i>Abrir</button>
      </div>` : '');
  _popularConselhos();
  gestaoModoUI();
  if (G.dados) renderizarCruzamento(G.dados);
  else if (!isCruz) gestaoCarregar();
}

window.gestaoModelo = m => { G.modelo = m; gestaoGrafico(); };
window.gestaoDimensao = d => { G.dimensao = d; gestaoModoUI(); gestaoCarregar(false); };
function gestaoModoUI(){
  const modo = G.dimensao, anual = ['anual', 'anual_mes', 'tabela'].includes(modo);
  el('gf-cmp-wrap')?.classList.toggle('hidden', modo !== 'comparar');
  ['gf-mes-ini', 'gf-mes-fim'].forEach(id => { const s = el(id); if (s) s.disabled = anual; });
  el('gestao-formato-wrap')?.classList.toggle('hidden', modo === 'tabela');
  if (modo === 'comparar') gestaoRenderSlots();
}
function gestaoRenderSlots(){
  const wrap = el('gf-cmp-slots'); if (!wrap) return;
  if (!G.cmpSlots?.length){
    const ord = [...G.periodos].sort((a, b) => (+b.ano) - (+a.ano) || indiceMes(b.mes) - indiceMes(a.mes));
    G.cmpSlots = ord.slice(0, 2).map(p => ({ ano: String(p.ano), mes: p.mes }));
    if (!G.cmpSlots.length) G.cmpSlots = [{ ano: String(new Date().getFullYear()), mes: ORDEM_MESES[new Date().getMonth()] }];
  }
  const anos = [...new Set(G.periodos.map(p => String(p.ano)))].sort().map(a => [a, a]);
  wrap.innerHTML = G.cmpSlots.map((s, i) => `
    <span class="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg border" style="border-color:var(--border-color);background:var(--bg-input)">
      ${selHtml(`gf-cmp-ano-${i}`, anos, s.ano, 'gestaoSlotMudou()', 'min-w-0')}
      ${selHtml(`gf-cmp-mes-${i}`, ORDEM_MESES.map(m => [m, m]), s.mes, 'gestaoSlotMudou()', 'min-w-0')}
      ${G.cmpSlots.length > 1 ? `<button onclick="gestaoDelSlot(${i})" class="px-1 text-red-400 cursor-pointer" title="Remover"><i class="fa-solid fa-xmark"></i></button>` : ''}
    </span>`).join('');
}
window.gestaoSlotMudou = () => {
  G.cmpSlots = (G.cmpSlots || []).map((s, i) => ({ ano: el(`gf-cmp-ano-${i}`)?.value || s.ano, mes: el(`gf-cmp-mes-${i}`)?.value || s.mes }));
  gestaoGrafico();
};
window.gestaoAddSlot = () => { if ((G.cmpSlots || []).length >= 4) return toast('Máximo de 4 meses.'); G.cmpSlots.push({ ...(G.cmpSlots.at(-1) || {}) }); gestaoRenderSlots(); gestaoGrafico(); };
window.gestaoDelSlot = i => { (G.cmpSlots || []).splice(i, 1); gestaoRenderSlots(); gestaoGrafico(); };
window.gestaoCarregar = async function(colapsar){
  const f = _lerFiltros();
  if (colapsar !== false && G.filtrosAberto){ G.filtrosAberto = false; _aplicarFiltrosVisivel(); }
  const tb = el('gestao-tbody'); if (tb) tb.innerHTML = '<tr><td colspan="9" class="p-8 text-center opacity-60"><i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Cruzando dados…</td></tr>';
  try {
    const anual = ['anual', 'anual_mes', 'tabela'].includes(G.dimensao);
    const dados = await consultarCruzamento(f.ano_ini, anual ? 'Janeiro' : f.mes_ini, f.ano_fim, anual ? 'Dezembro' : f.mes_fim, f);
    dados.filtros = { ...f };
    dados.media_referencia = await mediaReferencia(f, dados);
    G.dados = dados;
    renderizarCruzamento(dados);
    if (G.aba !== 'cruzamento') toast('Dados atualizados.');
  } catch(e){
    if (tb) tb.innerHTML = `<tr><td colspan="9" class="p-8 text-center text-red-500">${esc(e.message || 'Falha ao carregar.')}</td></tr>`;
  }
};

function renderizarCruzamento(dados){
  const t = dados.totais || {}, linhas = dados.linhas || [], series = dados.series || [];
  const consultor = perfilConsultor();
  const ofLiq = num(t.ofertas) - num(t.missoes);
  const setHtml = (id, html) => { const e = el(id); if (e) e.innerHTML = html; };
  const nContasK = (dados.contas_selecionadas || []).length;
  const cardConta = nContasK ? card('Contas selecionadas', moeda(t.conta_selecionada_total), 'text-amber-500', nContasK === 1 ? dados.contas_selecionadas[0] : `${nContasK} contas no filtro`) : '';
  const f = dados.filtros || {};
  const filtraCong = !!(f.congregacao && !['Todas', 'Todos', 'Selecione...', ''].includes(String(f.congregacao).trim()));
  const verDesp = (typeof sgeEhAdmin === 'function' && sgeEhAdmin()) && !filtraCong;
  setHtml('gestao-kpis', verDesp
    ? cardConta + card('Entradas', moeda(t.entradas)) + card('Dízimos', moeda(t.dizimos), 'text-sky-500') + card('Ofertas', moeda(t.ofertas), 'text-amber-500') + card('Despesas', moeda(t.despesas), 'text-red-500') + card('Resultado', moeda(t.saldo_liquido), num(t.saldo_liquido) >= 0 ? 'text-emerald-500' : 'text-red-500')
    : cardConta + card('Entradas', moeda(t.entradas)) + card('Dízimos', moeda(t.dizimos), 'text-sky-500') + card('Ofertas', moeda(ofLiq), 'text-amber-500', 'Ofertas gerais (sem Missões)') + card('Ofertas Missionárias', moeda(t.missoes), 'text-purple-400'));
  const pl = el('gestao-periodo-label'); if (pl) pl.textContent = `${f.mes_ini}/${f.ano_ini} a ${f.mes_fim}/${f.ano_fim}`;
  const conselhos = Object.entries(t.por_conselho || {}).sort((a, b) => b[1] - a[1]);
  setHtml('gestao-ranking', conselhos.slice(0, 8).map(([n, v]) => linhaInd(n, v, conselhos[0]?.[1] || 1)).join('') || '<p class="text-xs opacity-60">Sem dados.</p>');

  const validos = series.filter(p => (num(p.entradas) > 0 || num(p.despesas) > 0) && !p.parcial);
  const at = validos.at(-1) || {}, ant = validos.at(-2) || {};
  setHtml('gestao-comparativos', (verDesp ? [['Entradas','entradas'],['Despesas','despesas'],['Resultado','saldo']] : [['Entradas','entradas'],['Dízimos','dizimos'],['Ofertas','ofertas']]).map(([tt, k]) => {
    const v = variacaoPct(at[k], ant[k]);
    return `<div class="border rounded-xl p-3 min-w-0" style="background:var(--bg-card);border-color:var(--border-color)"><p class="text-[10px] font-bold uppercase opacity-60 truncate">${tt}</p><p class="mt-1 text-sm font-black tabular-nums whitespace-nowrap ${v === null ? 'opacity-60' : v >= 0 ? 'text-emerald-500' : 'text-red-500'}">${v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`}</p><p class="text-[10px] opacity-60 mt-1 truncate">${esc(at.periodo || '-')} vs ${esc(ant.periodo || '-')}</p></div>`;
  }).join(''));

  const nContas = nContasK;
  const thV = el('gestao-th-valor');
  if (thV) thV.textContent = nContas ? (nContas === 1 ? dados.contas_selecionadas[0] : `${nContas} contas sel.`) : 'Saldo';
  const tb = el('gestao-tbody');
  if (tb) tb.innerHTML = linhas.map(i => {
    const val = nContas ? i.valor_conta_especifica : i.saldo;
    return `<tr><td class="p-3">${esc(i.periodo)}</td><td class="p-3 opacity-70">${esc(i.semana)}</td><td class="p-3">${esc(i.conselho)}</td><td class="p-3 font-semibold">${esc(i.congregacao)}</td><td class="p-3 text-emerald-500">${moeda(i.entradas)}</td><td class="p-3">${moeda(i.dizimos)}</td><td class="p-3">${moeda(i.ofertas)}</td><td class="p-3 text-red-500">${moeda(i.despesas)}</td><td class="p-3 font-bold">${moeda(val)}</td></tr>`;
  }).join('') || '<tr><td colspan="9" class="p-8 text-center opacity-60">Nenhum movimento financeiro encontrado.</td></tr>';

  setHtml('rel-kpis', card('Entradas', moeda(t.entradas)) + card('Saídas', moeda(t.despesas), 'text-red-500') + card('Registros', String(linhas.length), 'text-sky-500') + card('Contas selecionadas', String(nContas), 'text-amber-500'));
  const rs = el('rel-resumo'); if (rs) rs.textContent = `${f.mes_ini}/${f.ano_ini} a ${f.mes_fim}/${f.ano_fim} • ${f.conselho || 'Todos'} • ${linhas.length} registro(s).`;
  const rtb = el('rel-tbody');
  if (rtb){
    const grupos = {};
    for (const i of linhas) (grupos[i.conselho || 'Sem conselho'] ||= []).push(i);
    const conselhosOrd = ordenarConselhosG(Object.keys(grupos));
    const multiplos = conselhosOrd.length > 1;
    rtb.innerHTML = linhas.length ? conselhosOrd.map(cons => {
      const ls = grupos[cons];
      const sub = { entradas: 0, despesas: 0, saldo: 0 };
      for (const i of ls){ sub.entradas += num(i.entradas); sub.despesas += num(i.despesas); sub.saldo += num(i.saldo); }
      return `
      <tr style="background:var(--bg-input)"><td colspan="5" class="py-1.5 px-3 text-[9px] font-black uppercase tracking-wider" style="color:var(--color-primary)"><i class="fa-solid fa-layer-group mr-1.5 opacity-60"></i>${esc(cons)}</td></tr>
      ${ls.map(i => `<tr><td class="p-3">${esc(i.periodo)}</td><td class="p-3 font-semibold">${esc(i.congregacao)}</td><td class="p-3 text-emerald-500">${moeda(i.entradas)}</td><td class="p-3 text-red-500">${moeda(i.despesas)}</td><td class="p-3 font-bold ${num(i.saldo) < 0 ? 'text-red-500' : ''}">${moeda(i.saldo)}</td></tr>`).join('')}
      ${multiplos ? `<tr style="border-top:2px solid var(--border-color);background:rgba(148,163,184,.06)"><td colspan="2" class="p-3 text-[9px] font-bold uppercase opacity-70">Subtotal ${esc(cons)}</td><td class="p-3 text-emerald-500 font-bold tabular-nums">${moeda(sub.entradas)}</td><td class="p-3 text-red-500 font-bold tabular-nums">${moeda(sub.despesas)}</td><td class="p-3 font-black tabular-nums ${sub.saldo < 0 ? 'text-red-500' : 'text-emerald-500'}">${moeda(sub.saldo)}</td></tr>` : ''}`;
    }).join('')
      : '<tr><td colspan="5" class="p-8 text-center opacity-60">Sem dados.</td></tr>';
  }
  gestaoGrafico();
}

window.gestaoGrafico = function(){
  if (typeof Chart === 'undefined'){
    el('gestao-graf-aviso')?.classList.remove('hidden');
    return;
  }
  el('gestao-graf-aviso')?.classList.add('hidden');
  const cb = el('gestao-media-cb');
  const modo = G.dimensao;
  if (cb){ const off = modo !== 'tempo'; cb.disabled = off; if (off) cb.checked = false; el('gestao-media-wrap')?.classList.toggle('opacity-45', off); }
  const gw = el('gestao-grafico-wrap'), tw = el('gestao-tabela-wrap');
  if (modo === 'tabela'){ gw?.classList.add('hidden'); tw?.classList.remove('hidden'); gestaoTabelaAnual(); return; }
  gw?.classList.remove('hidden'); tw?.classList.add('hidden');
  if (modo === 'comparar'){ gestaoCompararMeses(); return; }
  if (!G.dados) return;
  const t = G.dados.totais || {}, sel = G.dados.contas_selecionadas || [];
  const todasEnt = sel.length === CONTAS_ENTRADAS_BI.length && CONTAS_ENTRADAS_BI.every(c => sel.includes(c));
  const cores = ['#10b981','#ef4444','#f59e0b','#0ea5e9','#8b5cf6','#ec4899','#14b8a6','#f97316'];
  let labels = [], datasets = [];
  if (modo === 'tempo'){
    const s = G.dados.series || [];
    labels = s.map(i => i.periodo);
    const total = !sel.length || todasEnt;
    datasets = [{ label: total ? 'Total geral de entradas' : 'Total das contas selecionadas', data: s.map(i => num(total ? i.entradas : i.valor_conta_especifica)), borderColor: cores[0], backgroundColor: cores[0] + '99', tension: .28 }];
    const mref = G.dados.media_referencia || {};
    if (cb?.checked && num(mref.valor) > 0) datasets.push({ type: 'line', label: `${mref.rotulo || 'Média'} · ${moeda(mref.valor)}`, data: s.map(() => num(mref.valor)), borderColor: '#f59e0b', borderDash: [8, 5], borderWidth: 2, pointRadius: 0, fill: false, order: -1 });
  } else if (modo === 'anual'){
    const s = G.dados.series || [], chave = sel.length && !todasEnt ? 'valor_conta_especifica' : 'entradas';
    const anosUni = [...new Set(s.map(p => String(p.ano)))].sort();
    labels = anosUni;
    const f = G.dados.filtros || {};
    const rotulo = f.congregacao && f.congregacao !== 'Todas' ? f.congregacao : (f.conselho && f.conselho !== 'Todos' ? f.conselho : (sel.length && !todasEnt ? 'Contas selecionadas' : 'Campo (total)'));
    datasets = [{ label: rotulo, data: anosUni.map(ano => s.filter(x => String(x.ano) === ano && !x.parcial).reduce((a, x) => a + num(x[chave]), 0)), backgroundColor: anosUni.map((_, i) => cores[i % 8] + 'cc'), borderColor: anosUni.map((_, i) => cores[i % 8]), borderWidth: 1 }];
  } else if (modo === 'anual_mes'){
    const s = G.dados.series || [], chave = sel.length && !todasEnt ? 'valor_conta_especifica' : 'entradas';
    const anosUni = [...new Set(s.map(p => String(p.ano)))].sort();
    labels = ORDEM_MESES.map(m => m.slice(0, 3));
    datasets = anosUni.map((ano, i) => ({ label: ano, data: ORDEM_MESES.map(m => { const p = s.find(x => String(x.ano) === ano && x.mes === m && !x.parcial); return p ? num(p[chave]) : null; }), borderColor: cores[i % 8], backgroundColor: cores[i % 8] + '99', tension: .28 }));
  } else {
    const mapa = modo === 'conselho' ? t.por_conselho || {} : t.por_congregacao || {};
    const rank = Object.entries(mapa).sort((a, b) => b[1] - a[1]).slice(0, modo === 'conselho' ? 12 : 20);
    labels = rank.map(i => i[0]);
    datasets = [{ label: sel.length ? 'Contas selecionadas' : 'Entradas totais', data: rank.map(i => num(i[1])), backgroundColor: rank.map((_, i) => cores[i % 8] + 'cc'), borderColor: rank.map((_, i) => cores[i % 8]), borderWidth: 1 }];
  }
  ['gfmt-bar', 'gfmt-line'].forEach((id, i) => { const b = el(id); if (b){ const on = ['bar','line'][i] === G.modelo; b.style.background = on ? '#d97706' : 'var(--bg-input)'; b.style.color = on ? '#fff' : 'var(--text-main)'; } });
  const ctx = el('gestao-canvas')?.getContext('2d'); if (!ctx) return;
  if (G.graf) G.graf.destroy();
  const cat = ['conselho', 'congregacao'].includes(G.dimensao);
  G.graf = new Chart(ctx, { type: G.modelo, data: { labels, datasets },
    options: { responsive: true, maintainAspectRatio: false, indexAxis: cat ? 'y' : 'x', interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, usePointStyle: true } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${moeda(c.raw)}` } } },
      scales: cat ? { x: { beginAtZero: true, ticks: { callback: v => Number(v).toLocaleString('pt-BR', { notation: 'compact' }) } }, y: { ticks: { autoSkip: false } } }
                  : { y: { beginAtZero: true, ticks: { callback: v => Number(v).toLocaleString('pt-BR', { notation: 'compact' }) } }, x: { ticks: { maxRotation: 35 } } } } });
};

/* Comparar meses — busca cada slot (máx. 4) e plota Entradas × Despesas × Resultado */
window.gestaoCompararMeses = async function(){
  const status = el('gf-cmp-status');
  const slots = (G.cmpSlots || []).slice(0, 4);
  if (!slots.length){ const ctx0 = el('gestao-canvas')?.getContext('2d'); if (ctx0 && G.graf){ G.graf.destroy(); G.graf = null; } return; }
  if (status) status.textContent = 'carregando…';
  const f = G.filtros || {};
  const res = [];
  for (const s of slots){
    try {
      const d = await consultarCruzamento(s.ano, s.mes, s.ano, s.mes, { conselho: f.conselho, congregacao: f.congregacao, contas: f.contas, semanas: f.semanas });
      res.push({ rotulo: `${s.mes.slice(0, 3)}/${String(s.ano).slice(2)}`, t: d.totais || {} });
    } catch { res.push({ rotulo: `${s.mes.slice(0, 3)}/${String(s.ano).slice(2)}`, t: {} }); }
  }
  if (status) status.textContent = '';
  if (G.dimensao !== 'comparar') return;
  const sel = (f.contas || []).length, consultor = perfilConsultor();
  const cores = ['#10b981','#ef4444','#f59e0b','#0ea5e9','#8b5cf6','#ec4899','#14b8a6','#f97316'];
  const datasets = [
    { label: 'Entradas', data: res.map(r => num(r.t.entradas)), backgroundColor: cores[0] + 'cc', borderColor: cores[0], borderWidth: 1 },
    { label: 'Despesas', data: res.map(r => num(r.t.despesas)), backgroundColor: cores[1] + 'cc', borderColor: cores[1], borderWidth: 1 },
  ];
  if (!consultor) datasets.push({ label: 'Resultado', data: res.map(r => num(r.t.entradas) - num(r.t.despesas)), backgroundColor: cores[2] + 'cc', borderColor: cores[2], borderWidth: 1 });
  if (sel) datasets.push({ label: 'Contas selecionadas', data: res.map(r => num(r.t.conta_selecionada_total)), backgroundColor: cores[3] + 'cc', borderColor: cores[3], borderWidth: 1 });
  const ctx = el('gestao-canvas')?.getContext('2d'); if (!ctx) return;
  if (G.graf) G.graf.destroy();
  G.graf = new Chart(ctx, { type: 'bar', data: { labels: res.map(r => r.rotulo), datasets },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, usePointStyle: true } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${moeda(c.raw)}` } } },
      scales: { y: { beginAtZero: true, ticks: { callback: v => Number(v).toLocaleString('pt-BR', { notation: 'compact' }) } }, x: { ticks: { maxRotation: 35 } } } } });
};

/* Tabela anual lado a lado — meses × anos com Δ anual e total */
function gestaoTabelaAnual(){
  const head = el('gestao-tabela-head'), body = el('gestao-tabela-body');
  if (!head || !body) return;
  const s = (G.dados?.series) || [], sel = G.dados?.contas_selecionadas || [];
  const chave = sel.length ? 'valor_conta_especifica' : 'entradas';
  const anos = [...new Set(s.map(p => String(p.ano)))].sort();
  head.innerHTML = `<th class="p-3">Mês</th>` + anos.map(a => `<th class="p-3 text-right">${a}</th>`).join('') + (anos.length > 1 ? '<th class="p-3 text-right">Δ ano</th>' : '');
  const tot = Object.fromEntries(anos.map(a => [a, 0]));
  const linhasHtml = ORDEM_MESES.map(m => {
    const cells = anos.map(a => {
      const p = s.find(x => String(x.ano) === a && x.mes === m);
      const v = p && !p.parcial ? num(p[chave]) : null;
      if (v !== null) tot[a] += v;
      return `<td class="p-3 text-right ${v === null ? 'opacity-40' : ''}">${v === null ? '—' : moeda(v)}</td>`;
    }).join('');
    let delta = '';
    if (anos.length > 1){
      /* Δ anual = último ano × ano anterior (YoY) — mesmo critério do desktop. */
      const va = s.find(x => String(x.ano) === anos[anos.length - 2] && x.mes === m), vb = s.find(x => String(x.ano) === anos[anos.length - 1] && x.mes === m);
      const d = (va && vb && !va.parcial && !vb.parcial && Math.abs(num(va[chave])) > EPS) ? (num(vb[chave]) - num(va[chave])) / Math.abs(num(va[chave])) * 100 : null;
      delta = `<td class="p-3 text-right font-bold ${d === null ? 'opacity-40' : d >= 0 ? 'text-emerald-500' : 'text-red-500'}">${d === null ? '—' : `${d >= 0 ? '+' : ''}${d.toFixed(1)}%`}</td>`;
    }
    return `<tr><td class="p-3 font-semibold">${m}</td>${cells}${delta}</tr>`;
  }).join('');
  const td = (anos.length > 1 && Math.abs(tot[anos[anos.length - 2]]) > EPS)
    ? ((tot[anos[anos.length - 1]] - tot[anos[anos.length - 2]]) / Math.abs(tot[anos[anos.length - 2]]) * 100) : null;
  body.innerHTML = linhasHtml + `<tr class="font-bold" style="background:var(--bg-surface)"><td class="p-3">TOTAL</td>${anos.map(a => `<td class="p-3 text-right">${moeda(tot[a])}</td>`).join('')}${anos.length > 1 ? `<td class="p-3 text-right ${td === null ? 'opacity-40' : td >= 0 ? 'text-emerald-500' : 'text-red-500'}">${td === null ? '—' : (td >= 0 ? '+' : '') + td.toFixed(1) + '%'}</td>` : ''}</tr>`;
}

window.gestaoExportarPDF = async function(){
  if (!G.dados){ toast('Cruze os dados primeiro.'); return; }
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const t = G.dados.totais || {}, f = G.dados.filtros || {};
    doc.setFontSize(16); doc.text('SGE — Relatório Gestão Unificada', 14, 15);
    doc.setFontSize(10);
    doc.text(`Período: ${f.mes_ini}/${f.ano_ini} a ${f.mes_fim}/${f.ano_fim}   Conselho: ${f.conselho}   Congregação: ${f.congregacao}`, 14, 22);
    doc.text(`Entradas: ${moeda(t.entradas)}   Dízimos: ${moeda(t.dizimos)}   Ofertas: ${moeda(t.ofertas)}   Despesas: ${moeda(t.despesas)}   Saldo: ${moeda(t.saldo_liquido)}`, 14, 28);
    doc.autoTable({
      startY: 34, head: [['Período', 'Semana', 'Conselho', 'Congregação', 'Entradas', 'Dízimos', 'Ofertas', 'Despesas', 'Saldo']],
      body: (G.dados.linhas || []).map(i => [i.periodo, i.semana, i.conselho, i.congregacao, moeda(i.entradas), moeda(i.dizimos), moeda(i.ofertas), moeda(i.despesas), moeda(i.saldo)]),
      styles: { fontSize: 7 }, headStyles: { fillColor: [180, 83, 9] },
    });
    doc.save(`gestao-unificada_${f.mes_ini}-${f.ano_ini}_a_${f.mes_fim}-${f.ano_fim}.pdf`);
    toast('PDF gerado.');
  } catch(e){ toast('Falha ao gerar PDF: ' + e.message); }
};

/* ===================== ABA 2 — Análise do Mês ===================== */
function renderAbaMensal(){
  _mmFiltroInit();
  const ord = [...G.periodos].sort((a, b) => (+b.ano) - (+a.ano) || indiceMes(b.mes) - indiceMes(a.mes));
  const ult = ord[0] || { ano: new Date().getFullYear(), mes: ORDEM_MESES[new Date().getMonth()] };
  const anos = [...new Set(G.periodos.map(p => String(p.ano)))].sort().map(a => [a, a]);
  if (!anos.length) anos.push([String(ult.ano), String(ult.ano)]);
  const f0 = _mmFiltroLer();
  const m = G.mensalSel || { ano: f0.ano || ult.ano, mes: ORDEM_MESES.includes(f0.mes) ? f0.mes : ult.mes };
  G.mensalSel = m;
  el('gestao-corpo').innerHTML = `
    <div class="border rounded-2xl p-3 flex flex-wrap items-center gap-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex-1 min-w-36"><h3 class="font-bold text-sm flex items-center gap-2"><i class="fa-solid fa-calendar-week text-violet-400"></i>Análise do Mês</h3><p class="text-[10px] opacity-60 mt-0.5">Comparativos, projeções e feedbacks automáticos.</p></div>
      <div class="flex items-center gap-1 flex-nowrap shrink-0">
        <button onclick="gestaoNavMes(-1)" title="Mês anterior" class="px-2 py-1.5 rounded-lg border text-xs font-bold cursor-pointer" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><i class="fa-solid fa-chevron-left"></i></button>
        ${selHtml('mm-ano', anos, m.ano, 'gestaoMensalSel()')}${selHtml('mm-mes', ORDEM_MESES.map(x => [x, x]), m.mes, 'gestaoMensalSel()')}
        <button onclick="gestaoNavMes(1)" title="Próximo mês" class="px-2 py-1.5 rounded-lg border text-xs font-bold cursor-pointer" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><i class="fa-solid fa-chevron-right"></i></button>
      </div>
      ${_filtroEscopoUI('mm')}
      ${(() => { const c = obterCiclo(m.ano, m.mes);
        return `<span class="text-[10px] font-bold uppercase opacity-60">Ciclo</span>` + (cicloPodeGravar()
          ? selHtml('mm-ciclo-sel', [['4', '4 semanas'], ['5', '5 semanas']], String(c.total_semanas), 'gestaoMudarCiclo()')
          : `<span id="mm-ciclo-lbl" class="px-2 py-1.5 rounded-lg border text-xs font-bold" style="border-color:var(--border-color)" title="Ciclo de fechamentos configurado no desktop">${c.total_semanas} semanas</span>`); })()}
      <button onclick="gestaoMensalCarregar()" class="px-4 py-2 bg-violet-600 text-white rounded-lg text-xs font-bold cursor-pointer"><i class="fa-solid fa-chart-line mr-1"></i>Analisar</button>
      <button onclick="gestaoCopiarSituacao()" class="px-4 py-2 text-white rounded-lg text-xs font-bold cursor-pointer" style="background:#059669" title="Copiar resumo da situação para colar no WhatsApp"><i class="fa-brands fa-whatsapp mr-1"></i>Copiar</button>
    </div>
    <div id="mm-escopo-selo"></div>
    <div id="mm-alertas"></div>
    <div id="mm-kpis" class="grid grid-cols-2 gap-2.5"></div>
    <div id="mm-medias" class="grid grid-cols-2 gap-2.5"></div>
    <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)"><h3 class="font-bold text-sm mb-2">Semanas do mês</h3><span id="mm-semanas-label" class="text-[10px] opacity-60"></span><div class="relative h-56 mt-2"><canvas id="mm-graf-semanas"></canvas></div></div>
    <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)"><h3 class="font-bold text-sm mb-2">Evolução do ano e projeção</h3><span id="mm-evo-label" class="text-[10px] opacity-60"></span><div class="relative h-56 mt-2"><canvas id="mm-graf-evo"></canvas></div></div>
    <div id="mm-projecoes" class="grid grid-cols-1 gap-2.5"></div>
    <div><h3 class="font-bold text-sm mb-2 flex items-center gap-2"><i class="fa-solid fa-lightbulb text-amber-500"></i>Feedbacks automáticos</h3><div id="mm-insights" class="grid grid-cols-1 gap-2.5"></div></div>
    <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)"><h3 class="font-bold text-sm mb-3">Top congregações do mês</h3><div id="mm-ranking" class="space-y-3"></div></div>
    <div class="border rounded-xl overflow-x-auto" style="border-color:var(--border-color)">
      <table class="w-full text-left text-xs whitespace-nowrap"><thead class="sticky top-0" style="background:var(--bg-surface)"><tr><th class="p-3">Semana</th><th class="p-3">Entradas</th><th class="p-3">Dízimos</th><th class="p-3">Ofertas</th><th class="p-3">Despesas</th><th class="p-3">Resultado</th><th class="p-3">Acumulado</th></tr></thead>
      <tbody id="mm-tbody" class="divide-y" style="border-color:var(--border-color)"></tbody></table>
    </div>`;
  _popularFiltrosEscopo('mm');
  gestaoMensalCarregar();
}
window.gestaoMensalSel = () => { G.mensalSel = { ano: el('mm-ano').value, mes: el('mm-mes').value }; gestaoMensalCarregar(); };
/* Setas ◀ ▶ de mês — mesmo padrão do prestconv/envio de caixa. */
window.gestaoNavMes = dir => {
  let i = ORDEM_MESES.indexOf(G.mensalSel?.mes); if (i < 0) i = new Date().getMonth();
  let a = parseInt(G.mensalSel?.ano, 10) || new Date().getFullYear();
  i += dir; if (i < 0){ i = 11; a--; } else if (i > 11){ i = 0; a++; }
  G.mensalSel = { ano: String(a), mes: ORDEM_MESES[i] };
  const sa = el('mm-ano'), sm = el('mm-mes');
  if (sa && ![...sa.options].some(o => o.value === String(a))) sa.add(new Option(String(a), String(a)));
  if (sa) sa.value = String(a);
  if (sm) sm.value = ORDEM_MESES[i];
  gestaoMensalCarregar();
};
window.gestaoCiclo = () => { toast('Ciclo de fechamentos é configurado no desktop — app somente leitura.'); };
/* Troca o ciclo do mês selecionado (4/5 semanas) — grava na nuvem e o
   desktop lê o mesmo mapa. Servidor também barra quem não pode gravar. */
window.gestaoMudarCiclo = async function(){
  const sel = el('mm-ciclo-sel'); if (!sel) return;
  const total = parseInt(sel.value, 10) || 4;
  const m = G.mensalSel;
  const cAtual = obterCiclo(m.ano, m.mes);
  sel.disabled = true;
  try {
    const c = await salvarCiclo(m.ano, m.mes, total, Math.min(total, cAtual.semana_fechamento || total));
    toast(`${m.mes}/${m.ano} configurado com ${c.total_semanas} fechamentos.`);
  } catch(e){ toast(e.message || 'Falha ao salvar o ciclo.'); }
  sel.disabled = false;
  gestaoMensalCarregar();
};

/* Consolida Missões p/ a mensagem WhatsApp — paridade com
   sge_missoes.resumo_whatsapp_missoes (desktop). */
async function gestaoMissoesResumo(ano, mes){
  try {
    const idx = ORDEM_MESES.indexOf(mes);
    if (idx < 0) return null;
    const periodos = await listarPeriodos();
    const tem = (a, m) => periodos.some(p => String(p.ano) === String(a) && p.mes === m);
    const mesesAno = ORDEM_MESES.slice(0, idx + 1).filter(m2 => tem(ano, m2));
    const resumosAno = await Promise.all(mesesAno.map(m2 => resumoMes(ano, m2)));
    const serie = mesesAno.map((m2, i) => ({ mes: m2, total: num(resumosAno[i]?.ofertas_missionarias) }));
    const mesAtual = num(serie.find(s => s.mes === mes)?.total);
    const ant = serie.filter(s => s.mes !== mes && s.total > 0.004);
    const totalAnt = ant.reduce((a2, s) => a2 + s.total, 0);
    const parcial = mesAtual + totalAnt;
    let proj = null;
    const resumoAtual = resumosAno[mesesAno.indexOf(mes)] || {};
    const ciclo = obterCiclo(ano, mes);
    const semDados = Math.max(1, num(resumoAtual.semanas_com_dados));
    if (mesAtual > 0.004 && semDados < ciclo.total_semanas) proj = mesAtual * ciclo.total_semanas / semDados;
    let metaTotal = 0;
    try {
      const cfg = await api('obter_config_sge', { chave: 'missoes_metas_anuais' }, sessao()?.token);
      const mAno = (cfg?.valor ? JSON.parse(cfg.valor) : {})[String(ano)] || {};
      metaTotal = num(mAno.total_missoes)
        || ['ebd_missionaria', 'culto_missoes', 'oferta_missionaria', 'circulo_oracao_mis'].reduce((a2, k) => a2 + num(mAno[k]), 0);
    } catch(e){}
    const anosDisp = [...new Set(periodos.map(p => String(p.ano)))].filter(a2 => String(a2) < String(ano)).sort().slice(-3);
    const anosFech = [];
    for (const aFech of anosDisp){
      const mesesF = periodos.filter(p => String(p.ano) === String(aFech)).map(p => p.mes);
      const resumosF = await Promise.all(mesesF.map(m2 => resumoMes(aFech, m2)));
      const t = resumosF.reduce((a2, r) => a2 + num(r?.ofertas_missionarias), 0);
      if (t > 0.004) anosFech.push({ ano: aFech, total: t });
    }
    const ultimo = anosFech.length ? anosFech[anosFech.length - 1].total : 0;
    return { mes_atual: mesAtual, anteriores: ant, total_anteriores: totalAnt, parcial_ano: parcial,
      projecao_mes: proj, meta_ano: metaTotal || null,
      alcance_pct: metaTotal > 0 ? parcial * 100 / metaTotal : null,
      anos_fechados: anosFech,
      var_vs_ultimo_ano: ultimo > 0 ? (parcial - ultimo) * 100 / ultimo : null };
  } catch(e){ return null; }
}

/* Resumo didático da situação do mês para colar no WhatsApp — mesma montagem
   do botão "Copiar Situação" da Análise Mensal no desktop. */
window.gestaoCopiarSituacao = async function(){
  const res = G.mensal;
  if (!res?.sucesso){ toast('Carregue a análise do mês primeiro.'); return; }
  const a = res.atual || {}, comp = res.comparativos || {}, ant = comp.mes_anterior || {};
  const anual = comp.media_anual || {}, yoy = comp.mesmo_mes_ano_anterior || {};
  const equiv = comp.mes_anterior_equiv || {}, proj = res.projecao || {}, ciclo = res.ciclo || {};
  const verDin = (typeof sgeEhAdmin === 'function' && sgeEhAdmin()) && !res.escopo_restrito;
  /* Saldo negativo em destaque: (R$ X)! — facilita a leitura rápida de
     déficit/caixa negativo quando colado no WhatsApp. */
  const sinal = v => num(v) < 0 ? `(${moeda(Math.abs(num(v)))}) ❗ *NEGATIVO*` : moeda(v);
  const L = [];
  const per = `${res.periodo?.mes || ''}/${res.periodo?.ano || ''}`.toUpperCase();
  L.push(`📊 *SITUAÇÃO FINANCEIRA — ${per}*`);
  L.push('⛪ AD Brasil · Campo de Rorainópolis');
  if (res.escopo_resumo) L.push(`_Visão limitada ao seu escopo: ${res.escopo_resumo}_`);
  L.push('');
  L.push('💰 *RESUMO DO MÊS*');
  L.push(`🟢 Entradas: *${moeda(a.entradas)}*`);
  L.push(`   ▸ Dízimos ${moeda(a.dizimos)} · Ofertas ${moeda(a.ofertas)}`);
  if (verDin){
    const r = num(a.saldo_liquido);
    const cx = num(a.saldo_campo);
    L.push(`🔴 Despesas: *${moeda(a.despesas)}*`);
    L.push(`${r >= 0 ? '📈' : '📉'} Resultado: *${sinal(r)}* ${r >= 0 ? '(superávit)' : '⚠️ (déficit)'}`);
    L.push(`🏦 Caixa acumulado: *${sinal(cx)}*`);
    if (r < 0 || cx < 0){
      const partes = [];
      if (r < 0) partes.push(`as despesas superaram as entradas em *${moeda(Math.abs(r))}*`);
      if (cx < 0) partes.push(`o caixa acumulado está negativo em *${moeda(Math.abs(cx))}*`);
      L.push('');
      L.push('🚨 *ALERTA — AUSTERIDADE MÁXIMA*');
      L.push(`No período, ${partes.join(' e ')}.`);
      L.push('Recomenda-se *austeridade máxima*: suspender gastos não essenciais, adiar despesas programadas e priorizar apenas obrigações inadiáveis até o caixa voltar ao positivo.');
    }
  }
  const sems = a.semanas || [];
  if (sems.length){
    const ultSemComDados = sems.reduce((m, s, i) => s.tem_dados ? i : m, -1);
    L.push('');
    L.push(`📅 *POR SEMANA* — ciclo de ${ciclo.total_semanas || sems.length} fechamentos (${a.semanas_com_dados || 0} com movimento)`);
    for (const [i, s] of sems.entries()){
      const tag = s.fora_ciclo ? ' _(fora do ciclo)_'
        : (s.tem_dados ? '' : (proj.mes_em_andamento && i > ultSemComDados ? ' _(próxima prestação)_' : ' _(sem movimento)_'));
      L.push(`▫️ ${s.semana} — ${moeda(s.entradas)}${tag}`);
    }
  }
  const medalhas = ['🥇', '🥈', '🥉', '4º', '5º'];
  const rank = Object.entries(a.por_congregacao || {}).sort((x, y) => (y[1].entradas || 0) - (x[1].entradas || 0)).slice(0, 5);
  if (rank.length){
    L.push('');
    L.push('🏆 *TOP CONGREGAÇÕES DO MÊS*');
    rank.forEach(([n, d], i) => L.push(`${medalhas[i]} ${n} — ${moeda(d.entradas)}`));
  }
  const compar = [];
  const varEq = proj.mes_em_andamento ? (equiv.var_entradas_equiv ?? null) : ant.var_entradas;
  const rotEq = proj.mes_em_andamento
    ? (equiv.semanas_equivalentes ? `${equiv.semanas_equivalentes === 1 ? '1ª' : `${equiv.semanas_equivalentes} primeiras`} sem. de ${equiv.rotulo}` : null)
    : ant.rotulo;
  if (varEq !== null && varEq !== undefined && rotEq)
    compar.push(`${varEq >= 0 ? '↗️' : '↘️'} vs ${rotEq}: ${varEq >= 0 ? '+' : ''}${num(varEq).toFixed(1)}% nas entradas`);
  const vYoyW = proj.mes_em_andamento ? (yoy.var_entradas_equiv ?? null) : yoy.var_entradas;
  if (yoy.dados && vYoyW !== null && vYoyW !== undefined)
    compar.push(`${num(vYoyW) >= 0 ? '↗️' : '↘️'} vs ${yoy.rotulo}: ${num(vYoyW) >= 0 ? '+' : ''}${num(vYoyW).toFixed(1)}%${proj.mes_em_andamento ? ' (mesmo período do ano anterior)' : ' (mesmo mês do ano anterior)'}`);
  if (num(a.media_semanal_entradas) > 0)
    compar.push(`📏 Média semanal do mês: ${moeda(a.media_semanal_entradas)}${anual.media_semanal_entradas ? ` · média do ano ${moeda(anual.media_semanal_entradas)}` : ''}`);
  if (compar.length){ L.push(''); L.push('📊 *COMPARATIVOS*'); L.push(...compar); }
  const projs = [];
  if (proj.mes_em_andamento){
    projs.push(`📅 Fechamento de ${res.periodo?.mes} — ciclo de ${ciclo.total_semanas || '?'} fechamentos`);
    projs.push(`   ▸ Entradas estimadas: ~${moeda(proj.fechamento_entradas)}`);
    if (proj.semanas_restantes) projs.push(`   ▸ Restam ${proj.semanas_restantes} semana${proj.semanas_restantes > 1 ? 's' : ''} no ciclo`);
  }
  if (projs.length){ L.push(''); L.push('🔮 *PROJEÇÕES*'); L.push(''); L.push(...projs); }
  const ins = (res.insights || []).slice(0, 4);
  if (ins.length){
    L.push(''); L.push('📌 *PONTOS DO MÊS*'); L.push('');
    ins.forEach(i => {
      const ic = i.tipo === 'positivo' ? '✅' : i.tipo === 'negativo' ? '🔴' : i.tipo === 'atencao' ? '⚠️' : 'ℹ️';
      L.push(`${ic} ${i.texto || ''}`);
    });
  }
  L.push('');
  const agora = new Date();
  L.push(`_Gerado pelo SGE em ${agora.toLocaleDateString('pt-BR')} às ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}_`);
  const txt = L.join('\n');
  try { await navigator.clipboard.writeText(txt); toast('Situação copiada — cole no WhatsApp.'); }
  catch(e){ toast('Não foi possível copiar para a área de transferência.'); }
};
window.gestaoMensalCarregar = async function(){
  const k = el('mm-kpis'); if (k) k.innerHTML = '<div class="col-span-2 border rounded-xl p-6 text-center opacity-60 text-xs" style="border-color:var(--border-color)"><i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Calculando…</div>';
  await sincronizarCicloNuvem();
  const res = await analisarMes(G.mensalSel.ano, G.mensalSel.mes);
  if (G.aba !== 'mensal') return;
  if (!res.sucesso){
    G.mensal = null;
    if (k) k.innerHTML = `<div class="col-span-2 border rounded-xl p-6 text-center text-red-500 text-xs" style="border-color:var(--border-color)">${esc(res.mensagem)}</div>`;
    return;
  }
  G.mensal = res;
  _mmFiltroGravar();
  const selo = el('mm-escopo-selo');
  if (selo) selo.innerHTML = res.escopo_resumo ? `<div class="rounded-xl px-3 py-2 text-[10px] font-bold flex items-center gap-2" style="background:var(--color-primary-light);color:var(--color-primary)"><i class="fa-solid fa-lock"></i>Visão limitada ao seu escopo: ${esc(res.escopo_resumo)}</div>` : '';
  const a = res.atual, comp = res.comparativos, ant = comp.mes_anterior, anual = comp.media_anual, yoy = comp.mesmo_mes_ano_anterior, proj = res.projecao, equiv = comp.mes_anterior_equiv;
  /* Faixa de alertas do mês — aparece logo abaixo dos filtros, antes dos KPIs. */
  const alBox = el('mm-alertas');
  if (alBox){
    const hoje = new Date();
    const ehAtual = String(hoje.getFullYear()) === String(res.periodo?.ano) && ORDEM_MESES[hoje.getMonth()] === res.periodo?.mes;
    const tot = res.ciclo?.total_semanas || 5;
    const comDados = Math.min(a.semanas_com_dados || 0, tot);
    const lista = [];
    if (!a.tem_dados) lista.push(['fa-circle-info', '#38bdf8', `${res.periodo?.mes}/${res.periodo?.ano} ainda sem movimento.`]);
    else {
      if (ehAtual && comDados < tot) lista.push(['fa-hourglass-half', '#f59e0b', `${semanaCorrente(a, tot)}ª semana em andamento — ${comDados}/${tot} fechamentos com movimento.`]);
      if (num(a.saldo_liquido) < 0) lista.push(['fa-triangle-exclamation', '#ef4444', `Mês fechando no negativo: ${moeda(a.saldo_liquido)}.`]);
      const vAlEnt = proj.mes_em_andamento ? (equiv.var_entradas_equiv ?? null) : ant.var_entradas;
      const rotAlEnt = proj.mes_em_andamento ? `${equiv.semanas_equivalentes === 1 ? '1ª' : `${equiv.semanas_equivalentes} primeiras`} sem. de ${esc(equiv.rotulo || ant.rotulo || 'mês anterior')}` : esc(ant.rotulo || 'mês anterior');
      if (vAlEnt !== null && num(vAlEnt) <= -15) lista.push(['fa-arrow-trend-down', '#f59e0b', `Entradas ${num(vAlEnt).toFixed(1)}% abaixo de ${rotAlEnt}.`]);
    }
    alBox.innerHTML = lista.length ? `<div class="border rounded-xl px-3 py-2 space-y-1" style="background:var(--bg-card);border-color:var(--border-color)">${lista.map(([ic, cor, txt]) => `<div class="text-[10px] font-bold flex items-center gap-1.5" style="color:${cor}"><i class="fa-solid ${ic}"></i>${txt}</div>`).join('')}</div>` : '';
  }
  const selCiclo = el('mm-ciclo-sel'); if (selCiclo) selCiclo.value = String(res.ciclo.total_semanas);
  const lblCiclo = el('mm-ciclo-lbl'); if (lblCiclo) lblCiclo.textContent = `${res.ciclo.total_semanas} semanas`;
  const temEquiv = proj.mes_em_andamento && num(equiv.semanas_equivalentes) > 0;
  const sub = temEquiv ? `vs ${equiv.semanas_equivalentes === 1 ? '1ª' : `${equiv.semanas_equivalentes} primeiras`} sem. de ${esc(equiv.rotulo)}` : `vs ${esc(ant.rotulo || '-')}`;
  /* Mês em andamento: só compara parcial × parcial — sem equivalente, oculta
     a variação em vez de cair no enganoso parcial × mês cheio. */
  const pick = (chave, fb) => proj.mes_em_andamento ? (equiv[chave] ?? false) : fb;
  const saldoIni = num(a.saldo_inicial_mes ?? a.saldo_mes_anterior), caixa = num(a.saldo_campo);
  const temCaixa = Math.abs(caixa) > EPS || Math.abs(saldoIni) > EPS;
  const restrito = !!res.escopo_restrito;
  const verDespM = (typeof sgeEhAdmin === 'function' && sgeEhAdmin()) && !restrito;
  const kcard = (t2, v, varr, cor, inv = false, det = '') => `<div class="border rounded-xl p-3" style="background:var(--bg-card);border-color:var(--border-color)"><div class="flex items-start justify-between gap-2"><p class="text-[10px] font-bold uppercase opacity-60">${t2}</p>${varr === false ? '' : seloVar(varr, inv)}</div><p class="mt-1 text-base font-black tabular-nums ${cor}">${v}</p>${det ? `<p class="text-[10px] opacity-50 mt-1">${det}</p>` : ''}</div>`;
  el('mm-kpis').innerHTML =
    kcard('Entradas', moeda(a.entradas), pick('var_entradas_equiv', ant.var_entradas), 'text-emerald-500', false, sub)
    + kcard('Dízimos', moeda(a.dizimos), pick('var_dizimos_equiv', ant.var_dizimos), 'text-sky-500', false, sub)
    + kcard('Ofertas', moeda(a.ofertas), pick('var_ofertas_equiv', ant.var_ofertas), 'text-amber-500', false, sub)
    + (verDespM
      ? kcard('Despesas', moeda(a.despesas), pick('var_despesas_equiv', ant.var_despesas), 'text-red-500', true, sub)
      + kcard('Resultado', moeda(a.saldo_liquido), pick('var_resultado_equiv', ant.var_saldo), num(a.saldo_liquido) >= 0 ? 'text-emerald-500' : 'text-red-500', false, sub)
      + kcard('Caixa da Semana', moeda(caixa), false, caixa >= 0 ? 'text-emerald-500' : 'text-red-500', false, temCaixa ? `Inicial: ${moeda(saldoIni)}` : '')
      : kcard('Ofertas Missionárias', moeda(a.ofertas_missionarias), false, 'text-violet-400', false, sub));
  const mmAnt = anual.media_mensal_anteriores || anual.media_mensal || {};
  const mcard = (t2, v, det, cor = 'text-sky-400') => `<div class="border rounded-xl p-3" style="background:var(--bg-card);border-color:var(--border-color)"><p class="text-[10px] font-bold uppercase opacity-60">${t2}</p><p class="mt-1 text-sm font-bold tabular-nums ${cor}">${v}</p><p class="text-[10px] opacity-50 mt-1">${det}</p></div>`;
  el('mm-medias').innerHTML =
    mcard('Média semanal do mês', moeda(a.media_semanal_entradas), `${seloVar(anual.var_semanal_entradas)} vs média do ano (${moeda(anual.media_semanal_entradas)})`)
    + mcard('Média mensal do ano', moeda(mmAnt.entradas), `${seloVar(proj.mes_em_andamento ? (anual.var_entradas_equiv ?? null) : (anual.var_entradas_anteriores ?? anual.var_entradas))} ${proj.mes_em_andamento ? 'mesmo período vs média (fechados)' : 'mês atual vs média (fechados)'}`)
    + (verDespM ? mcard('Média semanal desp. (ano)', moeda(anual.media_semanal_despesas), `${anual.semanas_contabilizadas || 0} semanas contabilizadas`, 'text-red-400') : '')
    + mcard(yoy.dados ? `Mesmo mês em ${+res.periodo.ano - 1}` : 'Comparativo anual', yoy.dados ? moeda(yoy.dados.entradas) : 'Sem dados', yoy.dados ? `${seloVar(proj.mes_em_andamento ? (yoy.var_entradas_equiv ?? null) : yoy.var_entradas)} entradas vs ${res.periodo.mes}/${res.periodo.ano}` : `Nenhum registro em ${esc(yoy.rotulo || '-')}`);

  const cardsProj = [];
  if (proj.mes_em_andamento) cardsProj.push(`<div class="border rounded-xl p-4" style="background:var(--bg-card);border-color:var(--border-color)"><div class="flex items-center gap-2 text-xs font-bold"><i class="fa-solid fa-hourglass-half text-violet-400"></i>Fechamento projetado do mês</div><p class="text-lg font-bold mt-2 text-emerald-500 tabular-nums">${moeda(proj.fechamento_entradas)}</p><p class="text-[10px] opacity-60 mt-1">${proj.semanas_restantes} sem. restantes × ${esc(proj.base_semanal_usada)} • despesas prev. ${moeda(proj.fechamento_despesas)}${perfilConsultor() ? '' : ` • saldo ${moeda(proj.fechamento_saldo)}`}</p></div>`);
  cardsProj.push(`<div class="border rounded-xl p-4" style="background:var(--bg-card);border-color:var(--border-color)"><div class="flex items-center gap-2 text-xs font-bold"><i class="fa-solid fa-arrow-trend-up text-sky-400"></i>Projeção próximo mês (${esc(proj.proximo_mes_rotulo || '-')})</div><p class="text-lg font-bold mt-2 text-sky-400 tabular-nums">${moeda(proj.proximo_mes_entradas)}</p><p class="text-[10px] opacity-60 mt-1">taxa semanal ${moeda(proj.taxa_semanal_projetada)} × ${proj.semanas_proximo_mes} semanas • confiança ${esc(proj.confianca)} (base ${proj.meses_historico} meses${proj.meses_sazonais ? ` • sazonal ${proj.meses_sazonais} ano(s)` : ''}) • média móvel 3m ${moeda(proj.media_movel_3m_entradas)}</p></div>`);
  el('mm-projecoes').innerHTML = cardsProj.join('');

  const icoTipo = { positivo: ['fa-circle-check', 'text-emerald-500'], atencao: ['fa-triangle-exclamation', 'text-amber-500'], negativo: ['fa-circle-xmark', 'text-red-500'], neutro: ['fa-circle-info', 'text-sky-400'], info: ['fa-lightbulb', 'text-violet-400'] };
  el('mm-insights').innerHTML = (res.insights || []).map(i => { const [ico, cor] = icoTipo[i.tipo] || icoTipo.neutro; return `<div class="border rounded-xl p-3 flex gap-2.5 text-xs" style="background:var(--bg-card);border-color:var(--border-color)"><i class="fa-solid ${ico} ${cor} mt-0.5 shrink-0"></i><span>${esc(i.texto)}</span></div>`; }).join('');

  const ranking = Object.entries(a.por_congregacao || {}).sort((x, y) => y[1].entradas - x[1].entradas);
  el('mm-ranking').innerHTML = ranking.map(([n, d]) => linhaInd(n, d.entradas, num(ranking[0]?.[1]?.entradas) || 1)).join('') || '<p class="text-xs opacity-60">Sem dados.</p>';
  el('mm-semanas-label').textContent = `${res.periodo.mes}/${res.periodo.ano} • ${a.semanas_com_dados} semana(s) com movimento • ciclo de ${res.ciclo.total_semanas} fechamentos`;
  el('mm-evo-label').textContent = `Entradas por mês em ${res.periodo.ano}`;
  el('mm-tbody').innerHTML = (a.semanas || []).map(s => `<tr class="${s.tem_dados ? '' : 'opacity-45'}"><td class="p-3 font-semibold">${esc(s.semana)}${s.fora_ciclo ? ' <span class="text-[9px] text-amber-500 font-bold">(fora do ciclo)</span>' : s.tem_dados ? '' : ' <span class="text-[9px] opacity-70">(sem movimento)</span>'}</td><td class="p-3 text-emerald-500 tabular-nums">${moeda(s.entradas)}</td><td class="p-3 tabular-nums">${moeda(s.dizimos)}</td><td class="p-3 tabular-nums">${moeda(s.ofertas)}</td><td class="p-3 text-red-500 tabular-nums">${moeda(s.despesas)}</td><td class="p-3 font-bold tabular-nums ${num(s.saldo) >= 0 ? 'text-emerald-500' : 'text-red-500'}">${moeda(s.saldo)}</td><td class="p-3 font-bold tabular-nums ${num(s.saldo_campo) >= 0 ? 'text-sky-400' : 'text-red-400'}">${moeda(s.saldo_campo)}</td></tr>`).join('')
    + (a.tem_dados ? `<tr style="background:var(--bg-surface)"><td class="p-3 font-black">TOTAL DO MÊS</td><td class="p-3 font-black text-emerald-500 tabular-nums">${moeda(a.entradas)}</td><td class="p-3 font-bold tabular-nums">${moeda(a.dizimos)}</td><td class="p-3 font-bold tabular-nums">${moeda(a.ofertas)}</td><td class="p-3 font-black text-red-500 tabular-nums">${moeda(a.despesas)}</td><td class="p-3 font-black tabular-nums ${num(a.saldo_liquido) >= 0 ? 'text-emerald-500' : 'text-red-500'}">${moeda(a.saldo_liquido)}</td><td class="p-3 font-black tabular-nums ${num(a.saldo_campo) >= 0 ? 'text-sky-400' : 'text-red-400'}">${moeda(a.saldo_campo)}</td></tr>` : '');
  graficosMensal(res);
};
function graficosMensal(res){
  if (typeof Chart === 'undefined') return;
  const a = res.atual, anual = res.comparativos?.media_anual || {}, proj = res.projecao || {};
  const ctxS = el('mm-graf-semanas')?.getContext('2d');
  if (ctxS){
    const sems = a.semanas || [], media = num(anual.media_semanal_entradas);
    if (G.grafMS) G.grafMS.destroy();
    const ehAdmG = typeof sgeEhAdmin === 'function' && sgeEhAdmin();
    const dsS = [{ type: 'bar', label: 'Entradas', data: sems.map(s => s.entradas), backgroundColor: '#10b981bb', borderColor: '#10b981', borderWidth: 1, borderRadius: 6 }];
    if (!res.escopo_restrito && ehAdmG) dsS.push({ type: 'bar', label: 'Despesas', data: sems.map(s => s.despesas), backgroundColor: '#ef4444bb', borderColor: '#ef4444', borderWidth: 1, borderRadius: 6 });
    dsS.push({ type: 'line', label: 'Média semanal do ano', data: sems.map(() => media), borderColor: '#f59e0b', borderDash: [6, 4], borderWidth: 2, pointRadius: 0, fill: false });
    G.grafMS = new Chart(ctxS, { data: { labels: sems.map(s => s.semana), datasets: dsS },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, usePointStyle: true } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${moeda(c.raw)}` } } }, scales: { y: { beginAtZero: true, ticks: { callback: v => Number(v).toLocaleString('pt-BR', { notation: 'compact' }) } } } } });
  }
  const ctxE = el('mm-graf-evo')?.getContext('2d');
  if (ctxE){
    const serie = res.serie_anual || [], labels = serie.map(p => p.mes.slice(0, 3));
    const ent = serie.map(p => p.entradas), desp = serie.map(p => p.despesas);
    const labelsP = [...labels], entP = serie.map(() => null), despP = serie.map(() => null);
    if (proj.proximo_mes_entradas !== undefined && serie.length){
      labelsP.push((proj.proximo_mes_rotulo || 'Próx.').slice(0, 3));
      if (proj.mes_em_andamento && proj.fechamento_entradas !== undefined){
        entP[serie.length - 1] = proj.fechamento_entradas; despP[serie.length - 1] = proj.fechamento_despesas;
        if (serie.length >= 2){ entP[serie.length - 2] = serie.at(-2).entradas; despP[serie.length - 2] = serie.at(-2).despesas; }
      } else { entP[serie.length - 1] = serie.at(-1).entradas; despP[serie.length - 1] = serie.at(-1).despesas; }
      entP.push(proj.proximo_mes_entradas); despP.push(proj.proximo_mes_despesas);
    }
    if (G.grafME) G.grafME.destroy();
    const ehAdmE = typeof sgeEhAdmin === 'function' && sgeEhAdmin();
    G.grafME = new Chart(ctxE, { type: 'line', data: { labels: labelsP, datasets: [
      { label: 'Entradas', data: ent, borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,.12)', tension: .3, fill: true, pointRadius: 3 },
      ...(ehAdmE ? [{ label: 'Despesas', data: desp, borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,.08)', tension: .3, fill: true, pointRadius: 3 }] : []),
      { label: 'Projeção entradas', data: entP, borderColor: '#8b5cf6', borderDash: [6, 4], borderWidth: 2, pointRadius: 4, pointStyle: 'rectRot', fill: false },
      ...(ehAdmE ? [{ label: 'Projeção despesas', data: despP, borderColor: '#f59e0b', borderDash: [6, 4], borderWidth: 2, pointRadius: 4, pointStyle: 'rectRot', fill: false }] : []) ] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, usePointStyle: true } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${moeda(c.raw)}` } } }, scales: { y: { beginAtZero: true, ticks: { callback: v => Number(v).toLocaleString('pt-BR', { notation: 'compact' }) } } } } });
  }
}

/* ===================== ABA 6 — Gestão de Usuários (Administrador) ===================== */
const GU_STATUS = {
  pendente:         { rot: 'Pendente',          cor: '#f59e0b', ico: 'fa-clock' },
  email_confirmado: { rot: 'Aguarda aprovação', cor: '#38bdf8', ico: 'fa-envelope-circle-check' },
  aprovado:         { rot: 'Aprovado',          cor: '#10b981', ico: 'fa-circle-check' },
  bloqueado:        { rot: 'Bloqueado',         cor: '#ef4444', ico: 'fa-ban' },
  inativo:          { rot: 'Inativo',           cor: '#94a3b8', ico: 'fa-circle-pause' },
  recusado:         { rot: 'Recusado',          cor: '#f43f5e', ico: 'fa-circle-xmark' },
};
const GU_FILTROS = [['Todos','Todos'], ['Email_Confirmado','Aguardando'], ['Pendente','Pendentes'], ['Aprovado','Aprovados'], ['Bloqueado','Bloqueados'], ['Inativo','Inativos'], ['Recusado','Recusados']];
const GU_LINK_BASE = 'https://adbrasil-rorainopolis.github.io/sge/';
const GU = { lista: null, filtro: 'Todos', busca: '', sub: 'usuarios', catalogo: null, acessos: null, linkCong: '' };
const guApi = (action, payload) => api(action, payload, sessao()?.token);
const guBadge = st => { const m = GU_STATUS[cf(st)] || { rot: st || '-', cor: '#64748b', ico: 'fa-circle' };
  return `<span class="px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider" style="color:${m.cor};background:${m.cor}1c;border:1px solid ${m.cor}55"><i class="fa-solid ${m.ico} mr-0.5"></i>${m.rot}</span>`; };
const guFmtData = v => { const s = String(v || '').trim(); if (!s) return '-'; const d = new Date(s); return isNaN(d) ? s.slice(0, 10) : d.toLocaleDateString('pt-BR'); };

/* ---------- Aba Dispositivos (concorrência — paridade com o desktop) ---------- */
async function renderAbaDispositivos(){
  const corpo = el('gestao-corpo');
  corpo.innerHTML = `<div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando aparelhos…</div>`;
  try {
    const res = await guApi('listar_dispositivos_admin', {});
    GU.disp = res.dados || [];
  } catch (e) {
    corpo.innerHTML = `<div class="text-center py-10 text-xs" style="color:var(--color-danger)">${esc(e.message || 'Falha ao listar aparelhos.')}</div>`;
    return;
  }
  const cfg = { online: ['#10b981', 'Online'], ausente: ['#f59e0b', 'Ausente'], offline: ['#64748b', 'Desconectado'] };
  const fmtHb = s => { const d = new Date(String(s || '')); return isNaN(d) ? (s || '-') : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const idadeSeg = s => { const t = new Date(String(s || '')).getTime(); return t ? Math.max(0, (Date.now() - t) / 1000) : Infinity; };
  // Status calculado no cliente: não depende da versão da Edge nem de fuso —
  // timestamps com Z/+00:00 são UTC; sem fuso, hora local do aparelho.
  const stDe = d => { const s = idadeSeg(d.ultimo_heartbeat); return s <= 90 ? 'online' : s <= 300 ? 'ausente' : 'offline'; };
  const fmtRel = s => { const seg = idadeSeg(s); if (!isFinite(seg)) return 'sem sinal';
    const x = Math.round(seg);
    if (x < 10) return 'agora'; if (x < 60) return `há ${x}s`;
    if (x < 3600) return `há ${Math.floor(x / 60)}min`;
    if (x < 86400) return `há ${Math.floor(x / 3600)}h`; return `há ${Math.floor(x / 86400)}d`; };
  const qtd = st => (GU.disp || []).filter(d => stDe(d) === st).length;
  const chip = (st, n) => `<span class="px-2 py-1 rounded-lg text-[9px] font-extrabold" style="color:${cfg[st][0]};background:${cfg[st][0]}1c;border:1px solid ${cfg[st][0]}55"><i class="fa-solid fa-circle text-[5px] mr-1 align-middle"></i>${n} ${cfg[st][1].toLowerCase()}</span>`;
  corpo.innerHTML = `
    <div class="space-y-2">
      <div class="flex items-center gap-1.5 mb-1 flex-wrap">
        <div class="flex-1 flex items-center gap-1.5 flex-wrap">${chip('online', qtd('online'))}${chip('ausente', qtd('ausente'))}${chip('offline', qtd('offline'))}</div>
        <button onclick="renderAbaDispositivos()" class="px-3 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer" style="border-color:var(--border-color);color:var(--text-main)"><i class="fa-solid fa-rotate mr-1"></i>Atualizar</button>
      </div>
      <p class="text-[9px] opacity-40">${GU.disp.length} aparelho(s) conhecidos • atualiza sozinho a cada 30s</p>
      ${GU.disp.map(d => {
        const st = stDe(d);
        const [cor, rot] = cfg[st];
        const ehPwa = String(d.machine_id || '').startsWith('pwa-');
        const nome = d.nome_dispositivo || d.hostname || 'Aparelho';
        const pulso = st === 'online' ? 'gu-pulse' : '';
        return `<div class="border rounded-2xl p-3 flex items-center gap-3 cursor-pointer transition-all" style="border-color:var(--border-color);background:var(--bg-card)" onclick="guRenomearDisp('${esc(d.machine_id)}')">
          <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 relative" style="background:${cor}1c"><i class="fa-solid ${ehPwa ? 'fa-mobile-screen' : 'fa-desktop'}" style="color:${cor}"></i><span class="${pulso} absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full" style="background:${cor}"></span></div>
          <div class="flex-1 min-w-0">
            <p class="text-[11px] font-bold truncate">${esc(nome)}</p>
            <p class="text-[9px] opacity-60 truncate">${esc(d.usuario_logado || '-')} • ${esc(d.perfil || '')} • ${esc(d.modulo_ativo || 'SGE')}</p>
            <p class="text-[9px] opacity-40 truncate font-mono">${esc(String(d.machine_id || '').slice(0, 18))}… · ${fmtHb(d.ultimo_heartbeat)}</p>
          </div>
          <div class="text-right shrink-0">
            <span class="text-[9px] font-bold block" style="color:${cor}"><i class="fa-solid fa-circle text-[6px] mr-0.5 ${st === 'online' ? 'gu-pulse' : ''}"></i>${rot}</span>
            <span class="text-[8px] opacity-40 font-mono">${fmtRel(d.ultimo_heartbeat)}</span>
          </div>
        </div>`;
      }).join('') || '<div class="text-center py-10 text-xs opacity-50">Nenhum aparelho registrado ainda.</div>'}
      <p class="text-[9px] opacity-40 text-center pt-1">Toque num aparelho para dar um nome amigável a ele.</p>
    </div>`;
  // Auto-atualização a cada 30s enquanto a aba Aparelhos estiver aberta.
  const corpoRef = corpo;
  if (window._guTimerDisp) clearInterval(window._guTimerDisp);
  window._guTimerDisp = setInterval(() => {
    // O nó morre junto da view; ACESSOS.aba/G.aba marcam a aba ativa em cada navegador.
    const ativa = document.body.contains(corpoRef)
      && (G?.aba === 'dispositivos' || window.ACESSOS?.aba === 'dispositivos');
    if (ativa) renderAbaDispositivos();
    else { clearInterval(window._guTimerDisp); window._guTimerDisp = null; }
  }, 30000);
}
window.guRenomearDisp = async function(machineId){
  const atual = (GU.disp || []).find(d => d.machine_id === machineId);
  const nome = prompt('Nome do aparelho (ex.: Celular do Pastor):', atual?.nome_dispositivo || atual?.hostname || '');
  if (nome === null) return;
  try {
    const res = await guApi('renomear_dispositivo_admin', { machine_id: machineId, nome: nome.trim() });
    toast(res.mensagem || 'Aparelho renomeado.');
    renderAbaDispositivos();
  } catch (e) { toast(e.message || 'Falha ao renomear.'); }
};

function renderAbaUsuarios(){
  const corpo = el('gestao-corpo');
  corpo.innerHTML = `
    <div class="flex gap-1.5 mb-3">
      <button onclick="guSub('usuarios')" id="gu-tab-usuarios" class="flex-1 py-2 rounded-xl text-[11px] font-bold border cursor-pointer"><i class="fa-solid fa-users-gear mr-1.5"></i>Usuários</button>
      <button onclick="guSub('link')" id="gu-tab-link" class="flex-1 py-2 rounded-xl text-[11px] font-bold border cursor-pointer"><i class="fa-solid fa-link mr-1.5"></i>Link de cadastro</button>
    </div>
    <div id="gu-corpo"><div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando…</div></div>`;
  guSub(GU.sub);
}

window.guSub = function(sub){
  GU.sub = sub;
  ['usuarios','link'].forEach(s => { const b = el(`gu-tab-${s}`); if (!b) return;
    const on = s === sub;
    b.style.background = on ? 'rgba(244,63,94,.12)' : 'var(--bg-card)';
    b.style.borderColor = on ? '#f43f5e' : 'var(--border-color)';
    b.style.color = on ? '#f43f5e' : 'var(--text-muted)';
  });
  if (sub === 'link') return guRenderLink();
  if (GU.lista) return guRenderLista();
  guCarregar();
};

async function guCarregar(){
  const corpo = el('gu-corpo'); if (!corpo) return;
  corpo.innerHTML = `<div class="flex items-center justify-center gap-2.5 py-14 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando usuários…</div>`;
  try {
    const res = await guApi('listar_usuarios_admin', {});
    GU.lista = res.dados || [];
    guRenderLista();
  } catch (e) {
    corpo.innerHTML = `<div class="border rounded-2xl p-5 text-center" style="border-color:var(--border-color);background:var(--bg-card)">
      <i class="fa-solid fa-triangle-exclamation text-amber-500 text-xl"></i>
      <p class="text-xs mt-2 opacity-75">${esc(e.message || 'Falha ao carregar usuários.')}</p>
      <button onclick="guCarregar()" class="mt-3 px-4 py-2 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:#f43f5e">Tentar novamente</button></div>`;
  }
}
window.guCarregar = guCarregar;

function guRenderLista(){
  const corpo = el('gu-corpo'); if (!corpo) return;
  const lista = GU.lista || [];
  const conta = k => lista.filter(u => cf(u.status) === k).length;
  const kpis = `
    <div class="grid grid-cols-4 gap-2 mb-3">
      ${[['Aguardando', conta('email_confirmado'), '#38bdf8'], ['Pendentes', conta('pendente'), '#f59e0b'],
         ['Aprovados', conta('aprovado'), '#10b981'], ['Bloq./Inat.', conta('bloqueado') + conta('inativo') + conta('recusado'), '#ef4444']]
        .map(([r, v, c]) => `<div class="border rounded-xl p-2 text-center" style="background:var(--bg-card);border-color:var(--border-color)">
          <p class="text-[9px] font-bold uppercase opacity-60">${r}</p><p class="text-base font-black tabular-nums" style="color:${c}">${v}</p></div>`).join('')}
    </div>`;
  const chips = `<div class="flex gap-1.5 overflow-x-auto pb-1.5 -mx-1 px-1" style="scrollbar-width:none">
    ${GU_FILTROS.map(([v, t]) => `<button onclick="guFiltro('${v}')" class="shrink-0 px-2.5 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer" style="border-color:${GU.filtro === v ? '#f43f5e' : 'var(--border-color)'};background:${GU.filtro === v ? 'rgba(244,63,94,.12)' : 'var(--bg-card)'};color:${GU.filtro === v ? '#f43f5e' : 'var(--text-muted)'}">${t}</button>`).join('')}
  </div>`;
  const busca = `<div class="flex gap-2 mb-2.5">
    <div class="flex-1 flex items-center gap-2 px-3 rounded-xl border" style="background:var(--bg-input);border-color:var(--border-color)">
      <i class="fa-solid fa-magnifying-glass text-[11px] opacity-50"></i>
      <input id="gu-busca" value="${esc(GU.busca)}" oninput="guBuscar()" placeholder="Nome, CPF, e-mail…" class="flex-1 bg-transparent py-2 text-xs outline-none" style="color:var(--text-main)">
    </div>
    <button onclick="guNovoUsuario()" class="px-3 rounded-xl border cursor-pointer" style="border-color:rgba(5,150,105,.5);color:#10b981;background:rgba(5,150,105,.1)" title="Cadastro manual"><i class="fa-solid fa-user-plus text-xs"></i></button>
    <button onclick="guCarregar()" class="px-3 rounded-xl border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)" title="Atualizar"><i class="fa-solid fa-rotate text-xs"></i></button>
  </div>`;

  const q = cfq(GU.busca);
  const visiveis = lista.filter(u => {
    if (GU.filtro !== 'Todos' && cf(u.status) !== cf(GU.filtro)) return false;
    return !q || cfq(`${u.cpf} ${u.nome} ${u.email} ${u.telefone}`).includes(q);
  });
  const cards = visiveis.length ? visiveis.map(u => `
    <button onclick="guAbrir('${u.cpf}')" class="w-full text-left border rounded-2xl p-3 cursor-pointer" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex items-start gap-3">
        <div class="w-9 h-9 rounded-full flex items-center justify-center shrink-0 font-black text-xs" style="background:${(GU_STATUS[cf(u.status)] || {}).cor || '#64748b'}1c;color:${(GU_STATUS[cf(u.status)] || {}).cor || '#64748b'}">${esc((u.nome || '?').trim().charAt(0).toUpperCase())}</div>
        <div class="flex-1 min-w-0">
          <p class="text-xs font-bold truncate">${esc(u.nome)}${u.tesoureiro ? ' <i class="fa-solid fa-coins text-[9px] text-amber-500" title="Tesoureiro"></i>' : ''}</p>
          <p class="text-[10px] opacity-60 font-mono">${esc(u.cpf)}</p>
          <div class="flex items-center gap-1.5 mt-1.5 flex-wrap">${guBadge(u.status)}<span class="text-[9px] font-bold uppercase tracking-wider opacity-55">${esc(u.perfil || 'Consultor')}</span></div>
        </div>
        <i class="fa-solid fa-chevron-right text-[10px] opacity-40 mt-3"></i>
      </div>
    </button>`).join('')
    : `<div class="border rounded-2xl p-8 text-center text-xs opacity-60" style="border-color:var(--border-color)">Nenhum usuário neste filtro.</div>`;

  const grafCard = `
    <div class="border rounded-2xl overflow-hidden mb-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <button onclick="guToggleGraf()" class="w-full flex items-center justify-between px-3.5 py-2.5 cursor-pointer">
        <span class="text-[9px] font-bold uppercase tracking-wider opacity-60 flex items-center gap-1.5"><i class="fa-solid fa-chart-line" style="color:#38bdf8"></i>Evolução de cadastros — usuários ao longo do tempo</span>
        <i id="gu-graf-icone" class="fa-solid ${GU.grafAberto ? 'fa-chevron-up' : 'fa-chevron-down'} text-[9px] opacity-50"></i>
      </button>
      <div id="gu-graf-corpo" class="${GU.grafAberto ? '' : 'hidden'} px-3 pb-3"><div class="h-44"><canvas id="gu-graf-canvas"></canvas></div></div>
    </div>`;

  corpo.innerHTML = kpis + grafCard + chips + busca + `<div class="space-y-2">${cards}</div>
    <p class="text-[9px] opacity-45 text-center pt-2">Toque no usuário para aprovar, bloquear, configurar acessos ou redefinir senha.</p>`;
  if (GU.grafAberto) guRenderGrafEvo();
}

window.guToggleGraf = function(){
  GU.grafAberto = !GU.grafAberto;
  el('gu-graf-corpo')?.classList.toggle('hidden', !GU.grafAberto);
  const ic = el('gu-graf-icone'); if (ic) ic.className = `fa-solid ${GU.grafAberto ? 'fa-chevron-up' : 'fa-chevron-down'} text-[9px] opacity-50`;
  if (GU.grafAberto) guRenderGrafEvo();
};

async function guRenderGrafEvo(){
  if (GU.evo === undefined){
    try { const r = await guApi('evolucao_usuarios', {}); GU.evo = r?.ok ? r : null; }
    catch { GU.evo = null; }
  }
  const cv = el('gu-graf-canvas');
  if (!cv || !GU.evo || typeof Chart === 'undefined') return;
  const rotulos = GU.evo.meses.map(m => { const [a, mm] = m.split('-'); return `${MESES[Number(mm) - 1]?.slice(0, 3) || mm}/${String(a).slice(2)}`; });
  window._guGraf?.destroy();
  window._guGraf = new Chart(cv, { type: 'bar',
    data: { labels: rotulos, datasets: [
      { type: 'line', label: 'Acumulado', data: GU.evo.acumulado, borderColor: '#38bdf8', backgroundColor: 'rgba(56,189,248,.12)', fill: true, tension: .35, pointRadius: 3, yAxisID: 'y1' },
      { label: 'Novos', data: GU.evo.novos, backgroundColor: 'rgba(245,158,11,.75)', borderRadius: 4, yAxisID: 'y' },
      { label: 'Aprovados', data: GU.evo.aprovados, backgroundColor: 'rgba(52,211,153,.75)', borderRadius: 4, yAxisID: 'y' } ] },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { boxWidth: 9, font: { size: 9 } } } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0, font: { size: 8 } } },
                y1: { position: 'right', beginAtZero: true, grid: { display: false }, ticks: { precision: 0, font: { size: 8 } } },
                x: { ticks: { font: { size: 8 } } } } } });
}

window.guFiltro = v => { GU.filtro = v; guRenderLista(); };
window.guBuscar = () => { GU.busca = el('gu-busca')?.value || ''; guRenderLista(); setTimeout(() => { const i = el('gu-busca'); if (i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); };

/* ---------- Detalhe / ações do usuário ---------- */
window.guAbrir = function(cpf){
  const u = (GU.lista || []).find(x => x.cpf === cpf); if (!u) return;
  const st = cf(u.status);
  const linhaInfo = (rot, val) => `<div class="flex justify-between gap-3 py-1.5 border-b" style="border-color:var(--border-color)"><span class="text-[10px] uppercase font-bold opacity-55">${rot}</span><span class="text-[11px] font-semibold text-right">${esc(val || '-')}</span></div>`;
  const podeAprovar = st === 'email_confirmado', podeRecusar = st === 'email_confirmado' || st === 'pendente';
  const podeAprovarSemEmail = st === 'pendente';
  const podeBloquear = st === 'aprovado', podeReativar = st === 'bloqueado' || st === 'inativo';
  const podeReenviar = st === 'pendente';
  const acaoBtn = (onclick, rot, ico, cor) => `<button onclick="${onclick}" class="flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:${cor}"><i class="fa-solid ${ico}"></i>${rot}</button>`;
  const acaoBtnSec = (onclick, rot, ico, cor) => `<button onclick="${onclick}" class="flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-[11px] font-bold cursor-pointer border" style="border-color:${cor}66;color:${cor};background:${cor}14"><i class="fa-solid ${ico}"></i>${rot}</button>`;

  document.body.insertAdjacentHTML('beforeend', `
    <div id="gu-sheet" class="fixed inset-0 z-[95] flex items-end justify-center" style="background:rgba(0,0,0,.55)" onclick="if(event.target===this)guFechar()">
      <div class="w-full max-w-lg rounded-t-3xl p-4 max-h-[92dvh] flex flex-col" style="background:var(--bg-card)">
        <div class="overflow-y-auto flex-1 pb-6">
        <div class="w-10 h-1 rounded-full mx-auto mb-3" style="background:var(--border-color)"></div>
        <div class="flex items-center gap-3 mb-3">
          <div class="w-11 h-11 rounded-full flex items-center justify-center font-black" style="background:${(GU_STATUS[st] || {}).cor || '#64748b'}1c;color:${(GU_STATUS[st] || {}).cor || '#64748b'}">${esc((u.nome || '?').charAt(0).toUpperCase())}</div>
          <div class="flex-1 min-w-0"><p class="font-bold text-sm truncate">${esc(u.nome)}</p><div class="mt-1">${guBadge(u.status)}</div></div>
          <button onclick="guFechar()" class="w-8 h-8 rounded-full border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="border rounded-xl px-3 mb-3" style="border-color:var(--border-color)">
          ${linhaInfo('CPF', u.cpf)}${linhaInfo('E-mail', u.email)}${linhaInfo('Telefone', u.telefone)}
          ${linhaInfo('Perfil', u.perfil || 'Consultor')}${linhaInfo('Cadastro', guFmtData(u.criado))}
          ${u.aprovado_em ? linhaInfo(`Decisão (${u.aprovado_por || 'admin'})`, guFmtData(u.aprovado_em)) : ''}
          ${u.motivo ? linhaInfo('Motivo', u.motivo) : ''}
          ${linhaInfo('Abrangência', u.resumo_acessos)}
          ${u.tesoureiro ? linhaInfo('Tesoureiro de', u.congregacao_tesoureiro || 'sim') : ''}
        </div>
        ${podeAprovar ? `<div class="rounded-xl p-3 mb-3 border" style="background:rgba(5,150,105,.08);border-color:rgba(5,150,105,.35)">
          <p class="text-[10px] opacity-70 mb-2">Defina hierarquia, escopo e módulos — a <b>aprovação é o último passo</b>, para o usuário já nascer com o acesso certo.</p>
          <button onclick="guAcessos('${u.cpf}',true)" class="w-full py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#059669,#10b981)"><i class="fa-solid fa-user-check mr-1"></i>Configurar acessos e aprovar</button>
        </div>` : ''}
        ${podeAprovarSemEmail ? `<div class="rounded-xl p-3 mb-3 border" style="background:rgba(245,158,11,.08);border-color:rgba(245,158,11,.35)">
          <p class="text-[10px] opacity-70 mb-2">E-mail ainda <b>não confirmado</b> — se foi digitado errado, corrija e reenvie o código, ou aprove direto pela administração.</p>
          <div class="grid grid-cols-2 gap-2">
            <button onclick="guCorrigirEmail('${u.cpf}')" class="py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#d97706,#f59e0b)"><i class="fa-solid fa-envelope-open-text mr-1"></i>Corrigir e-mail</button>
            <button onclick="guAcessos('${u.cpf}',true)" class="py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#059669,#10b981)"><i class="fa-solid fa-user-check mr-1"></i>Aprovar sem e-mail</button>
          </div>
        </div>` : ''}
        <div class="grid grid-cols-2 gap-2">
          ${podeReativar ? acaoBtn(`guStatus('${u.cpf}','Aprovado')`, 'Reativar', 'fa-rotate-left', '#059669') : ''}
          ${podeRecusar ? acaoBtnSec(`guStatus('${u.cpf}','Recusado')`, 'Recusar', 'fa-xmark', '#f43f5e') : ''}
          ${podeBloquear ? acaoBtnSec(`guStatus('${u.cpf}','Bloqueado')`, 'Bloquear', 'fa-ban', '#ef4444') : ''}
          ${podeBloquear ? acaoBtnSec(`guStatus('${u.cpf}','Inativo')`, 'Inativar', 'fa-circle-pause', '#94a3b8') : ''}
          ${podeReenviar ? acaoBtnSec(`guReenviar('${u.cpf}')`, 'Reenviar código', 'fa-envelope', '#38bdf8') : ''}
          ${acaoBtnSec(`guAcessos('${u.cpf}')`, 'Acessos & escopo', 'fa-shield-halved', '#8b5cf6')}
          ${acaoBtnSec(`guSenha('${u.cpf}')`, 'Redefinir senha', 'fa-key', '#f59e0b')}
        </div>
        </div>
      </div>
    </div>`);
};
window.guFechar = () => el('gu-sheet')?.remove();

window.guStatus = async function(cpf, status){
  const u = (GU.lista || []).find(x => x.cpf === cpf);
  let motivo = '', perfil = el('gu-perfil')?.value || '';
  if (status === 'Recusado' || status === 'Bloqueado' || status === 'Inativo'){
    const resp = prompt(`Motivo para marcar ${u?.nome || cpf} como ${status}:`);
    if (resp === null) return;
    motivo = resp;
  } else if (!confirm(`${status === 'Aprovado' && cf(u?.status) === 'email_confirmado' ? 'Aprovar' : 'Reativar'} o cadastro de ${u?.nome || cpf}?`)) return;
  try {
    const res = await guApi('alterar_status_usuario', { cpf, status, perfil, motivo });
    toast(res.mensagem || 'Status atualizado.');
    guFechar(); guCarregar();
  } catch (e) { toast(e.message || 'Falha ao alterar status.'); }
};

window.guCorrigirEmail = async function(cpf){
  const u = (GU.lista || []).find(x => x.cpf === cpf);
  const novo = prompt(`E-mail atual: ${u?.email || '-'}\nDigite o e-mail correto para ${u?.nome || cpf}:`, u?.email || '');
  if (novo === null) return;
  const email = novo.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return toast('E-mail inválido.');
  try {
    const res = await guApi('corrigir_email_admin', { cpf, email, reenviar: true });
    toast(res.mensagem || 'E-mail corrigido.');
    guFechar(); guCarregar();
  } catch (e) { toast(e.message || 'Falha ao corrigir e-mail.'); }
};

window.guNovoUsuario = function(){
  document.body.insertAdjacentHTML('beforeend', `
    <div id="gu-sheet" class="fixed inset-0 z-[95] flex items-end justify-center" style="background:rgba(0,0,0,.55)" onclick="if(event.target===this)guFechar()">
      <div class="w-full max-w-lg rounded-t-3xl p-4 max-h-[92dvh] flex flex-col" style="background:var(--bg-card)">
        <div class="overflow-y-auto flex-1 pb-6">
        <div class="w-10 h-1 rounded-full mx-auto mb-3" style="background:var(--border-color)"></div>
        <div class="flex items-center gap-2 mb-3">
          <i class="fa-solid fa-user-plus text-emerald-400"></i>
          <p class="font-bold text-sm flex-1">Cadastro manual</p>
          <button onclick="guFechar()" class="w-8 h-8 rounded-full border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="space-y-2.5">
          <input id="gu-nu-nome" placeholder="Nome completo *" class="w-full px-3 py-2.5 rounded-xl border text-xs outline-none" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          <div class="grid grid-cols-2 gap-2.5">
            <input id="gu-nu-cpf" placeholder="CPF *" inputmode="numeric" class="px-3 py-2.5 rounded-xl border text-xs outline-none" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            <input id="gu-nu-nasc" placeholder="Nascimento DD/MM/AAAA" inputmode="numeric" class="px-3 py-2.5 rounded-xl border text-xs outline-none" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          </div>
          <input id="gu-nu-email" type="email" placeholder="E-mail *" class="w-full px-3 py-2.5 rounded-xl border text-xs outline-none" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          <div class="grid grid-cols-2 gap-2.5">
            <input id="gu-nu-tel" placeholder="Telefone" inputmode="tel" class="px-3 py-2.5 rounded-xl border text-xs outline-none" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            <input id="gu-nu-senha" placeholder="Senha inicial * (8+ c/ maiúsc., núm. e especial)" class="px-3 py-2.5 rounded-xl border text-xs outline-none" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          </div>
          <select id="gu-nu-perfil" class="w-full px-3 py-2.5 rounded-xl border text-xs outline-none" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
            <option value="Consultor">Consultor</option><option value="Operador">Operador</option><option value="Administrador">Administrador</option><option value="Membro">Membro Comum</option>
          </select>
          <label class="flex items-center gap-2.5 rounded-xl border px-3 py-2.5 cursor-pointer" style="border-color:var(--border-color)">
            <input id="gu-nu-aprovar" type="checkbox" checked class="w-4 h-4 accent-emerald-500">
            <span class="text-[11px] font-bold">Aprovar imediatamente <span class="opacity-55 font-normal">(desmarque p/ enviar código por e-mail)</span></span>
          </label>
          <button onclick="guSalvarNovo()" class="w-full py-3 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#059669,#10b981)"><i class="fa-solid fa-user-plus mr-1.5"></i>Cadastrar usuário</button>
        </div>
        </div>
      </div>
    </div>`);
};

window.guSalvarNovo = async function(){
  const v = id => el(id)?.value.trim() || '';
  const dados = { nome: v('gu-nu-nome'), cpf: v('gu-nu-cpf'), data_nascimento: v('gu-nu-nasc'),
    email: v('gu-nu-email'), telefone: v('gu-nu-tel'), senha: el('gu-nu-senha')?.value || '',
    perfil: v('gu-nu-perfil') || 'Consultor', aprovar: el('gu-nu-aprovar')?.checked !== false };
  if (!dados.nome || !dados.email) return toast('Preencha nome e e-mail.');
  if (!guSenhaForte(dados.senha)) return toast('Senha fraca: use 8+ caracteres com maiúscula, minúscula, número e caractere especial.');
  try {
    const res = await guApi('cadastro_manual_admin', dados);
    toast(res.mensagem || 'Usuário cadastrado.');
    if (res.ok !== false) { guFechar(); guCarregar(); }
  } catch (e) { toast(e.message || 'Falha ao cadastrar.'); }
};

window.guReenviar = async function(cpf){
  try {
    const res = await api('reenviar_codigo_cadastro', { cpf });
    toast(res.mensagem || 'Código reenviado.');
  } catch (e) { toast(e.message || 'Falha ao reenviar.'); }
};

/* Política de senha forte (mesma regra do cadastro externo e da API):
   8+ caracteres, maiúscula, minúscula, número e caractere especial. */
const guSenhaForte = s => typeof s === 'string' && s.length >= 8
  && /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s) && /[^A-Za-z0-9]/.test(s);

window.guSenha = async function(cpf){
  const u = (GU.lista || []).find(x => x.cpf === cpf);
  const senha = prompt(`Nova senha para ${u?.nome || cpf}.\nRegra: 8+ caracteres, com maiúscula, minúscula, número e caractere especial:`);
  if (senha === null) return;
  if (!guSenhaForte(senha.trim())) return toast('Senha fraca: use 8+ caracteres com maiúscula, minúscula, número e caractere especial.');
  try {
    const res = await guApi('redefinir_senha_admin', { cpf, nova_senha: senha.trim() });
    toast(res.mensagem || 'Senha redefinida.');
  } catch (e) { toast(e.message || 'Falha ao redefinir senha.'); }
};

/* ---------- Sheet de acessos & escopo ---------- */
window.guAcessos = async function(cpf, aprovar){
  try {
    if (!GU.catalogo) GU.catalogo = await guApi('catalogo_acessos_admin', {});
    GU.acessos = await guApi('obter_acessos_admin', { cpf });
    GU.acessos.cpf = cpf;
    GU.aprovar = !!aprovar;
    GU.selCongs = new Set(GU.acessos.congregacoes || []);
    /* Migração visual: regras legadas financeiro/dizimistas.* viram dizimistas/<aba> */
    const mapDiz = p => (p.modulo === 'financeiro' && String(p.aba || '').startsWith('dizimistas'))
      ? { ...p, modulo: 'dizimistas', aba: p.aba === 'dizimistas' ? '*' : p.aba.slice('dizimistas.'.length) }
      : p;
    GU.selMods = new Set((GU.acessos.permissoes || []).map(p => mapDiz(p).modulo));
    GU.selDev = new Set(GU.acessos.dispositivos || []);
    GU.matriz = {};
    (GU.acessos.permissoes || []).map(mapDiz).forEach(p => {
      if (p.aba === '*') return;
      const mm = GU.matriz[p.modulo] = GU.matriz[p.modulo] || {};
      mm[p.aba] = (mm[p.aba] || new Set()).add(p.acao);
    });
  } catch (e) { return toast(e.message || 'Falha ao carregar acessos.'); }
  const a = GU.acessos, cat = GU.catalogo;
  const chip = (grupo, val, marcado) => `<button type="button" onclick="guToggle(this)" data-grupo="${grupo}" data-valor="${esc(val)}" data-on="${marcado ? 1 : 0}" class="gu-chip px-2.5 py-2 rounded-lg text-[10px] font-bold border cursor-pointer" style="border-color:${marcado ? '#8b5cf6' : 'var(--border-color)'};background:${marcado ? 'rgba(139,92,246,.15)' : 'var(--bg-card)'};color:${marcado ? '#a78bfa' : 'var(--text-muted)'}"><i class="fa-solid fa-check mr-1 gu-chip-ck${marcado ? '' : ' hidden'}"></i>${esc(val)}</button>`;
  const secao = (rot, hint, inner) => `<div class="border rounded-xl p-3" style="border-color:var(--border-color)">
    <p class="text-[10px] font-bold uppercase opacity-60 mb-0.5">${rot}</p>
    <p class="text-[9px] opacity-50 mb-2">${hint}</p>${inner}</div>`;
  guFechar();
  document.body.insertAdjacentHTML('beforeend', `
    <div id="gu-sheet" class="fixed inset-0 z-[95] flex items-end justify-center" style="background:rgba(0,0,0,.55)" onclick="if(event.target===this)guFechar()">
      <div class="w-full max-w-lg rounded-t-3xl p-4 max-h-[92dvh] flex flex-col" style="background:var(--bg-card)">
        <div class="overflow-y-auto flex-1 pb-2">
        <div class="w-10 h-1 rounded-full mx-auto mb-3" style="background:var(--border-color)"></div>
        <div class="flex items-center gap-2 mb-1">
          <i class="fa-solid ${GU.aprovar ? 'fa-user-check text-emerald-400' : 'fa-shield-halved text-violet-400'}"></i>
          <p class="font-bold text-sm flex-1">${GU.aprovar ? 'Aprovar ' : 'Acessos de '}${esc(a.nome || cpf)}</p>
          <button onclick="guFechar()" class="w-8 h-8 rounded-full border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <p class="text-[10px] opacity-60 mb-3">${GU.aprovar ? 'Defina hierarquia e escopo — o usuário só é aprovado ao tocar em Gravar no fim.' : 'Toque nos itens para marcar/desmarcar o que este usuário pode ver e operar.'}</p>
        <div class="space-y-3">
          ${secao('Papel (hierarquia)', 'Membro pacote padrão • Consultor lê • Operador lança/edita • Administrador acesso total',
            `<select id="gu-ac-papel" class="w-full px-3 py-2.5 rounded-xl border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
              ${['Membro','Consultor','Operador','Administrador'].map(p => `<option value="${p}" ${a.perfil === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>`)}
          ${secao('Tesouraria', 'Se marcado, o usuário lança o Relatório de Caixa da congregação fixa',
            `<label class="flex items-center gap-2 text-xs font-bold cursor-pointer"><input type="checkbox" id="gu-ac-tes" ${a.tesoureiro ? 'checked' : ''} onchange="guTesoureiro()" class="w-4 h-4 accent-amber-500"> É tesoureiro (Relatório de Caixa)</label>
            <div id="gu-ac-tes-cong" class="mt-2 ${a.tesoureiro ? '' : 'hidden'}">
              <select id="gu-ac-tes-sel" class="w-full px-3 py-2.5 rounded-xl border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
                <option value="">— selecione a congregação —</option>
                ${ordenarConselhosG([...new Set((cat.congregacoes || []).map(c => c.conselho || 'Sem conselho'))]).map(g =>
                  `<optgroup label="${esc(g)}">${ordenarCongregacoesG((cat.congregacoes || []).filter(c => (c.conselho || 'Sem conselho') === g).map(c => c.nome)).map(n => `<option value="${esc(n)}" ${n === a.congregacao_tesoureiro ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>`
                ).join('')}
              </select></div>`)}
          ${secao('Conselhos visíveis', 'Nada marcado = todos • marque para limitar e filtrar as congregações',
            `<div class="flex flex-wrap gap-1.5">${(cat.conselhos || []).map(c => chip('conselhos', c, a.conselhos.includes(c))).join('') || '<span class="text-[10px] opacity-50">Nenhum conselho cadastrado</span>'}</div>`)}
          ${secao('Congregações visíveis', 'Nada marcado = todas • marque conselhos acima para filtrar',
            `<div id="gu-congs-box"></div><p id="gu-congs-count" class="text-[9px] opacity-40 mt-1.5"></p>`)}
          ${secao('Módulos liberados', 'Nada marcado = acesso legado (todos os módulos)',
            `<div class="flex flex-wrap gap-1.5 mb-2">${(cat.modulos || []).map(m => chip('modulos', m.id, GU.selMods.has(m.id))).join('')}</div>
             <p class="text-[9px] opacity-50 mb-1.5">Por aba: <b>Ver</b>/<b>Operar</b> • aba sem marcação fica oculta • módulo sem aba marcada libera todas</p>
             <div id="gu-matriz-box"></div>`)}
          ${secao('Aparelhos autorizados', 'Vazio = entra de qualquer aparelho • com itens, o login só funciona nos listados',
            `<div id="gu-devs-box" class="flex flex-wrap gap-1.5 mb-2"></div>
             <div class="flex gap-1.5">
               <input id="gu-dev-add" placeholder="ID do aparelho (aparece no menu ⚙ do aparelho)" class="flex-1 px-3 py-2 rounded-xl border text-[10px]" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
               <button type="button" onclick="guAddDev()" class="px-3 py-2 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:#0ea5e9"><i class="fa-solid fa-plus"></i></button>
             </div>`)}
        </div>
        </div>
        <div class="pt-3 pb-2" style="border-top:1px solid var(--border-color)">
          <button onclick="guSalvarAcessos('${cpf}')" class="w-full py-3 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,${GU.aprovar ? '#059669,#10b981' : '#7c3aed,#8b5cf6'})"><i class="fa-solid ${GU.aprovar ? 'fa-user-check' : 'fa-floppy-disk'} mr-1.5"></i>${GU.aprovar ? 'Gravar e aprovar usuário' : 'Gravar acessos'}</button>
        </div>
      </div>
    </div>`);
  guRenderCongs();
  guRenderMatriz();
  guRenderDevs();
};
window.guToggle = btn => {
  const on = btn.dataset.on !== '1';
  btn.dataset.on = on ? '1' : '0';
  btn.style.borderColor = on ? '#8b5cf6' : 'var(--border-color)';
  btn.style.background = on ? 'rgba(139,92,246,.15)' : 'var(--bg-card)';
  btn.style.color = on ? '#a78bfa' : 'var(--text-muted)';
  btn.querySelector('.gu-chip-ck')?.classList.toggle('hidden', !on);
  if (btn.dataset.grupo === 'congregacoes') {
    on ? GU.selCongs?.add(btn.dataset.valor) : GU.selCongs?.delete(btn.dataset.valor);
  }
  if (btn.dataset.grupo === 'conselhos') guRenderCongs();
  if (btn.dataset.grupo === 'modulos') {
    on ? GU.selMods?.add(btn.dataset.valor) : (GU.selMods?.delete(btn.dataset.valor), delete (GU.matriz || {})[btn.dataset.valor]);
    guRenderMatriz();
  }
};
/* Matriz granular por módulo: abas/sub-abas × ações (paridade com o wizard desktop) */
window.guRenderMatriz = () => {
  const box = el('gu-matriz-box'); if (!box || !GU.catalogo) return;
  const acoes = GU.catalogo.acoes || [{ id: 'ver', rotulo: 'Ver' }, { id: 'operar', rotulo: 'Operar' }];
  const pill = (mod, aba, ac) => {
    const on = !!(GU.matriz?.[mod]?.[aba]?.has(ac.id));
    return `<button type="button" onclick="guMatrizTog('${mod}','${aba}','${ac.id}')" class="px-2 py-1 rounded-md text-[9px] font-bold border cursor-pointer" style="border-color:${on ? '#8b5cf6' : 'var(--border-color)'};background:${on ? 'rgba(139,92,246,.15)' : 'var(--bg-card)'};color:${on ? '#a78bfa' : 'var(--text-muted)'}">${ac.id === 'ver' ? 'Ver' : 'Operar'}</button>`;
  };
  const linha = (mod, abaId, rotulo, sub) => `<div class="flex items-center justify-between gap-2 py-1${sub ? ' pl-3 ml-1 border-l-2' : ''}"${sub ? ' style="border-color:var(--border-color)"' : ''}>
    <span class="text-[10px] font-semibold">${sub ? '<i class="fa-solid fa-turn-down fa-rotate-90 mr-1 opacity-40"></i>' : ''}${esc(rotulo)}</span>
    <span class="flex gap-1 shrink-0">${acoes.map(ac => pill(mod, abaId, ac)).join('')}</span></div>`;
  const mods = (GU.catalogo.modulos || []).filter(m => GU.selMods?.has(m.id));
  box.innerHTML = mods.map(m => `
    <div class="mb-2.5"><p class="text-[9px] font-black uppercase tracking-wide mb-1" style="color:#8b5cf6">${esc(m.rotulo)}</p>
    ${(m.abas || []).length
      ? (m.abas || []).map(a => linha(m.id, a.id, a.rotulo, false) + (a.subabas || []).map(s => linha(m.id, s.id, s.rotulo, true)).join('')).join('')
      : '<p class="text-[9px] opacity-40 py-0.5">Acesso integral às abas</p>'}</div>`
  ).join('') || '<span class="text-[10px] opacity-50">Marque módulos acima para configurar as abas.</span>';
};
window.guMatrizTog = (mod, aba, ac) => {
  GU.matriz = GU.matriz || {};
  const m = GU.matriz[mod] = GU.matriz[mod] || {};
  const s = m[aba] = m[aba] || new Set();
  s.has(ac) ? s.delete(ac) : s.add(ac);
  if (!s.size) delete m[aba];
  guRenderMatriz();
};
/* Congregações filtradas pelos conselhos marcados (seleção persistida em GU.selCongs) */
window.guRenderCongs = () => {
  const box = el('gu-congs-box'); if (!box || !GU.catalogo) return;
  const cons = new Set([...document.querySelectorAll('.gu-chip[data-grupo="conselhos"][data-on="1"]')].map(b => b.dataset.valor));
  const lista = (GU.catalogo.congregacoes || []).filter(c => !cons.size || cons.has(c.conselho));
  const chipCong = c => {
    const on = GU.selCongs?.has(c.nome);
    return `<button type="button" onclick="guToggle(this)" data-grupo="congregacoes" data-valor="${esc(c.nome)}" data-on="${on ? 1 : 0}" class="gu-chip px-2.5 py-2 rounded-lg text-[10px] font-bold border cursor-pointer" style="border-color:${on ? '#8b5cf6' : 'var(--border-color)'};background:${on ? 'rgba(139,92,246,.15)' : 'var(--bg-card)'};color:${on ? '#a78bfa' : 'var(--text-muted)'}"><i class="fa-solid fa-check mr-1 gu-chip-ck${on ? '' : ' hidden'}"></i>${esc(c.nome)}</button>`;
  };
  const grupos = {};
  lista.forEach(c => { const g = c.conselho || 'Sem conselho'; (grupos[g] = grupos[g] || []).push(c); });
  box.innerHTML = ordenarConselhosG(Object.keys(grupos).filter(g => g !== 'Sem conselho')).concat(grupos['Sem conselho'] ? ['Sem conselho'] : []).map(g =>
    `<div class="mb-2.5"><p class="text-[9px] font-black uppercase tracking-wide mb-1" style="color:#8b5cf6">${esc(g)}</p><div class="flex flex-wrap gap-1.5">${ordenarCongregacoesG(grupos[g].map(c => c.nome)).map(n => chipCong(grupos[g].find(c => c.nome === n))).join('')}</div></div>`
  ).join('') || '<span class="text-[10px] opacity-50">Nenhuma congregação nesse conselho.</span>';
  const cnt = el('gu-congs-count');
  if (cnt) cnt.textContent = `${lista.length} congregações${cons.size ? ' (filtradas por conselho)' : ''}`;
};
window.guTesoureiro = () => el('gu-ac-tes-cong')?.classList.toggle('hidden', !el('gu-ac-tes')?.checked);
/* Aparelhos autorizados (whitelist de device_ids por usuário) */
window.guRenderDevs = () => {
  const box = el('gu-devs-box'); if (!box) return;
  box.innerHTML = [...(GU.selDev || [])].map(d =>
    `<button type="button" onclick="guDelDev('${esc(d)}')" title="Toque para remover • ${esc(d)}" class="px-2.5 py-1.5 rounded-lg text-[9px] font-mono font-bold border cursor-pointer" style="border-color:#38bdf855;background:rgba(56,189,248,.1);color:#7dd3fc"><i class="fa-solid fa-mobile-screen mr-1"></i>${esc(d.slice(0, 14))}… <i class="fa-solid fa-xmark ml-1 opacity-60"></i></button>`
  ).join('') || '<span class="text-[10px] opacity-50">Livre — entra de qualquer aparelho.</span>';
};
window.guAddDev = () => {
  const inp = el('gu-dev-add'); const v = (inp?.value || '').trim();
  if (!v) return;
  GU.selDev = GU.selDev || new Set();
  GU.selDev.add(v); inp.value = ''; guRenderDevs();
};
window.guDelDev = d => { GU.selDev?.delete(d); guRenderDevs(); };
window.guSalvarAcessos = async function(cpf){
  const marcados = g => [...document.querySelectorAll(`.gu-chip[data-grupo="${g}"][data-on="1"]`)].map(b => b.dataset.valor);
  const tes = !!el('gu-ac-tes')?.checked;
  const papel = el('gu-ac-papel')?.value || 'Consultor';
  // Paridade com o wizard desktop: linha-marcador (mod,'*','*') + linhas granulares
  // + aba-pai 'ver' automática quando uma sub-aba ('dizimistas.x') está marcada.
  const permissoes = [];
  [...(GU.selMods || [])].forEach(mod => {
    permissoes.push({ modulo: mod, aba: '*', acao: '*' });
    Object.entries(GU.matriz?.[mod] || {}).forEach(([aba, acs]) =>
      [...acs].forEach(ac => permissoes.push({ modulo: mod, aba, acao: ac })));
    const emitidas = new Set(permissoes.filter(p => p.modulo === mod).map(p => p.aba));
    permissoes.filter(p => p.modulo === mod && p.aba.includes('.')).forEach(p => {
      const pai = p.aba.split('.')[0];
      if (!emitidas.has(pai)) { permissoes.push({ modulo: mod, aba: pai, acao: 'ver' }); emitidas.add(pai); }
    });
  });
  try {
    const res = await guApi('salvar_acessos_admin', {
      cpf, papel,
      conselhos: marcados('conselhos'), congregacoes: [...(GU.selCongs || [])],
      permissoes,
      dispositivos: [...(GU.selDev || [])],
      tesoureiro: tes, congregacao_tesoureiro: tes ? (el('gu-ac-tes-sel')?.value || '') : '',
    });
    if (GU.aprovar) {
      const alvo = (GU.lista || []).find(x => x.cpf === cpf);
      const semEmail = cf(alvo?.status) === 'pendente';
      const r2 = await guApi('alterar_status_usuario', { cpf, status: 'Aprovado', perfil: papel, motivo: semEmail ? 'Aprovado sem confirmação de e-mail' : '', aprovar_sem_email: semEmail });
      toast(r2.mensagem || 'Usuário aprovado com acessos definidos.');
    } else {
      toast(res.mensagem || 'Acessos gravados.');
    }
    GU.aprovar = false;
    guFechar(); guCarregar();
  } catch (e) { toast(e.message || 'Falha ao gravar acessos.'); }
};

/* ---------- Gerador de link de cadastro ---------- */
async function guRenderLink(){
  const corpo = el('gu-corpo'); if (!corpo) return;
  try { if (!GU.catalogo) GU.catalogo = await guApi('catalogo_acessos_admin', {}); }
  catch (e) { corpo.innerHTML = `<p class="text-xs text-center opacity-60 py-10">${esc(e.message)}</p>`; return; }
  const congs = (GU.catalogo.congregacoes || []).map(c => c.nome);
  corpo.innerHTML = `
    <div class="border rounded-2xl p-4 space-y-3" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background:rgba(56,189,248,.12)"><i class="fa-solid fa-link text-sky-400"></i></div>
        <div><p class="text-xs font-bold">Link do aplicativo SGE</p><p class="text-[10px] opacity-60">Envie pelo WhatsApp — a pessoa instala o app e se cadastra na tela de login. Você aprova aqui.</p></div>
      </div>
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Congregação de origem (opcional)</span>
        <select id="gu-link-cong" onchange="guLinkMuda()" class="w-full px-3 py-2.5 rounded-xl border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
          <option value="">— Link genérico (sem congregação) —</option>
          ${congs.map(c => `<option value="${esc(c)}" ${c === GU.linkCong ? 'selected' : ''}>${esc(c)}</option>`).join('')}
        </select></div>
      <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Link gerado</span>
        <input id="gu-link-txt" readonly value="${esc(GU_LINK_BASE)}" class="w-full px-3 py-2.5 rounded-xl border text-[11px] font-mono" style="background:var(--bg-input);border-color:var(--border-color);color:#38bdf8"></div>
      <div class="grid grid-cols-3 gap-2">
        <button onclick="guLinkCopiar()" class="py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:#7c3aed"><i class="fa-solid fa-copy mr-1"></i>Copiar</button>
        <button onclick="guLinkWhats()" class="py-2.5 rounded-xl text-[11px] font-bold text-white cursor-pointer" style="background:#059669"><i class="fa-brands fa-whatsapp mr-1"></i>WhatsApp</button>
        <button onclick="window.open(el('gu-link-txt').value,'_blank')" class="py-2.5 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:var(--border-color);color:var(--text-muted)"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i>Abrir</button>
      </div>
      <p class="text-[9px] opacity-45 leading-relaxed">O link abre o app na tela de login — a pessoa toca em "Cadastre-se" e preenche lá dentro. O seletor de congregação marca a origem do convite; a vinculação definitiva é feita na aprovação.</p>
    </div>`;
  guLinkMuda();
}
window.guLinkMuda = () => {
  GU.linkCong = el('gu-link-cong')?.value || '';
  const txt = el('gu-link-txt'); if (txt) txt.value = GU_LINK_BASE + (GU.linkCong ? `?c=${encodeURIComponent(GU.linkCong)}` : '');
};
window.guLinkCopiar = async () => {
  const v = el('gu-link-txt')?.value || GU_LINK_BASE;
  try { await navigator.clipboard.writeText(v); toast('Link copiado!'); }
  catch { const i = el('gu-link-txt'); i?.select(); document.execCommand('copy'); toast('Link copiado!'); }
};
window.guLinkWhats = () => {
  const v = el('gu-link-txt')?.value || GU_LINK_BASE;
  window.open(`https://wa.me/?text=${encodeURIComponent('Instale o SGE AD Brasil e cadastre-se na tela de login pelo link: ' + v)}`, '_blank');
};

/* ============================================================
   MÓDULO ACESSOS — ferramentas administrativas desacopladas da
   Gestão Unificada. Reutiliza renderAbaUsuarios/renderAbaDispositivos
   (escrevem no #gestao-corpo deste módulo). Só admin chega aqui.
   ============================================================ */
window.ACESSOS = { aba: 'usuarios' };

window.renderAcessos = function(){
  el('dash-conteudo').innerHTML = `
    <div class="space-y-3">
      <div class="flex items-center gap-3 pb-3 border-b" style="border-color:var(--border-color)">
        <div class="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0" style="background:rgba(244,63,94,.12)"><i class="fa-solid fa-user-shield text-lg" style="color:#f43f5e"></i></div>
        <div class="flex-1 min-w-0"><h2 class="font-bold text-sm">Acessos e permissões</h2><p class="text-[10px] opacity-60">Ferramentas administrativas — usuários, papéis e aparelhos</p></div>
        <button onclick="ajudaAbrir('acessos')" title="Como usar — ajuda do módulo" class="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer text-[13px] font-extrabold" style="border-color:var(--border-color);color:var(--color-primary)">?</button>
        <button onclick="mudarVisao('dashboard')" class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 cursor-pointer" style="background:var(--bg-input)"><i class="fa-solid fa-arrow-left text-sm" style="color:var(--text-muted)"></i></button>
      </div>
      <div class="flex gap-1.5">
        <button onclick="acessosAba('usuarios')" id="acessos-nav-usuarios" class="acessos-nav flex-1 py-2 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-users-gear mr-1.5"></i>Usuários</button>
        <button onclick="acessosAba('dispositivos')" id="acessos-nav-dispositivos" class="acessos-nav flex-1 py-2 rounded-xl text-[11px] font-bold border cursor-pointer" style="border-color:var(--border-color)"><i class="fa-solid fa-tower-broadcast mr-1.5"></i>Aparelhos</button>
      </div>
      <div id="gestao-corpo"><div class="flex items-center justify-center gap-2.5 py-16 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando…</div></div>
    </div>`;
  acessosAba(ACESSOS.aba);
};

window.acessosAba = function(aba){
  ACESSOS.aba = aba;
  document.querySelectorAll('.acessos-nav').forEach(b => {
    const ativo = b.id === `acessos-nav-${aba}`;
    b.style.background = ativo ? 'rgba(244,63,94,.12)' : 'var(--bg-card)';
    b.style.borderColor = ativo ? '#f43f5e' : 'var(--border-color)';
  });
  if (aba === 'usuarios') return renderAbaUsuarios();
  if (aba === 'dispositivos') return renderAbaDispositivos();
};

/* ============================================================================
   ABA — ESTUDO ANUAL (exercício × exercício)
   Mesmo estudo do desktop/PDF: dois anos lado a lado por conselho ou
   congregação, Obreiros sempre em linha própria.
   ============================================================================ */
if (!G.estudo) G.estudo = { anoA: '', anoB: '', modo: 'conselho', limite: 12, conselho: 'Todos', congregacao: 'Todas', linhas: null, graf: null, grafEvo: null };

function _estudoAnos(){
  const anos = [...new Set((G.periodos || []).map(p => String(p.ano)))].sort();
  const atual = String(new Date().getFullYear());
  if (!anos.includes(atual)) anos.push(atual);
  return anos.sort();
}

function renderAbaEstudo(){
  const e = G.estudo;
  const anos = _estudoAnos();
  if (!e.anoA) e.anoA = anos.filter(a => +a < new Date().getFullYear()).at(-1) || anos[0] || '';
  if (!e.anoB) e.anoB = anos.at(-1) || '';
  el('gestao-corpo').innerHTML = `
    <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
      <div class="flex items-center gap-2 text-xs font-bold"><i class="fa-solid fa-chart-column text-sky-400"></i>Estudo comparativo de arrecadação</div>
      <p class="text-[10px] opacity-60">Dois exercícios lado a lado. Conselho/Congregação restringem o escopo; "até o mês" limita os dois anos na mesma régua.</p>
      <div class="grid grid-cols-2 gap-2">
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano base</span>${selHtml('es-ano-a', anos.map(a => [a, a]), e.anoA, 'gestaoEstudoLer()', 'w-full')}</div>
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano comparado</span>${selHtml('es-ano-b', anos.map(a => [a, a]), e.anoB, 'gestaoEstudoLer()', 'w-full')}</div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Agrupar por</span>${selHtml('es-modo', [['conselho', 'Conselho'], ['congregacao', 'Congregação'], ['listagem', 'Todas as congregações']], e.modo, 'gestaoEstudoLer()', 'w-full')}</div>
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Até o mês</span>${selHtml('es-limite', ORDEM_MESES.map((m, i) => [String(i + 1), m]), String(e.limite), 'gestaoEstudoLer()', 'w-full')}</div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Conselho</span><select id="es-conselho" onchange="gestaoEstudoConselho()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="Todos">Todos</option></select></div>
        <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Congregação</span><select id="es-congregacao" onchange="gestaoEstudoLer()" class="w-full px-2 py-1.5 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)"><option value="Todas">Todas</option></select></div>
      </div>
      <div class="flex gap-2">
        <button onclick="gestaoEstudoCarregar()" class="flex-1 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:linear-gradient(135deg,#0369a1,#0ea5e9)"><i class="fa-solid fa-bolt mr-1.5"></i>Comparar exercícios</button>
        <button onclick="gestaoEstudoCopiar()" class="px-4 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer" style="background:#059669" title="Copiar tabelas para colar no WhatsApp"><i class="fa-brands fa-whatsapp"></i></button>
      </div>
    </div>
    <div id="es-resultado"><div class="border rounded-2xl p-8 text-center text-[11px] opacity-60" style="background:var(--bg-card);border-color:var(--border-color)"><i class="fa-solid fa-chart-column mb-2 block text-lg text-sky-400"></i>Escolha os anos e toque em "Comparar exercícios".</div></div>`;
  _popularEscopoEstudo();
  if (e.linhas) _renderEstudoResultado();
}

async function _popularEscopoEstudo(){
  const sel = el('es-conselho'); if (!sel) return;
  const { porConselho } = await mapaConselhos();
  sel.innerHTML = '<option value="Todos">Todos</option>' + ordenarConselhosG(Object.keys(porConselho)).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  sel.value = G.estudo.conselho || 'Todos';
  await gestaoEstudoConselho(true);
}

window.gestaoEstudoConselho = async function(silencioso){
  const e = G.estudo;
  e.conselho = el('es-conselho')?.value || 'Todos';
  const cong = el('es-congregacao'); if (!cong) return;
  const { porConselho } = await mapaConselhos();
  const lista = e.conselho === 'Todos' ? Object.values(porConselho).flat() : (porConselho[e.conselho] || []);
  const unicas = ordenarCongregacoesG([...new Set(lista)]);
  cong.innerHTML = '<option value="Todas">Todas</option>' + unicas.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  if (!unicas.includes(e.congregacao)) e.congregacao = 'Todas';
  cong.value = e.congregacao;
  if (!silencioso && e.linhas) gestaoEstudoCarregar();
};

window.gestaoEstudoLer = function(){
  const e = G.estudo;
  e.anoA = el('es-ano-a')?.value || e.anoA;
  e.anoB = el('es-ano-b')?.value || e.anoB;
  e.modo = el('es-modo')?.value || e.modo;
  e.limite = parseInt(el('es-limite')?.value, 10) || 12;
  e.congregacao = el('es-congregacao')?.value || 'Todas';
  /* 'listagem' lista todas as congregações — o filtro individual não se aplica. */
  const selCong = el('es-congregacao');
  if (selCong) { selCong.disabled = e.modo === 'listagem'; selCong.style.opacity = e.modo === 'listagem' ? '0.45' : ''; }
  if (e.linhas) _renderEstudoResultado();
};

let _estudoReqId = 0;
window.gestaoEstudoCarregar = async function(){
  const e = G.estudo;
  gestaoEstudoLer();
  if (!e.anoA || !e.anoB) { toast('Escolha os dois anos para comparar.'); return; }
  const reqId = ++_estudoReqId;
  const res = el('es-resultado');
  if (res) res.innerHTML = '<div class="border rounded-2xl p-10 text-center text-xs opacity-60" style="background:var(--bg-card);border-color:var(--border-color)"><div class="spin inline-block mr-2"></div>Cruzando os dois exercícios…</div>';
  try {
    const dados = await consultarCruzamento(
      Math.min(+e.anoA, +e.anoB), 'Janeiro', Math.max(+e.anoA, +e.anoB), 'Dezembro',
      { conselho: e.conselho, congregacao: e.modo === 'listagem' ? 'Todas' : e.congregacao });
    if (reqId !== _estudoReqId) return;
    e.linhas = dados.linhas || [];
    _renderEstudoResultado();
  } catch (erro) {
    if (res) res.innerHTML = `<div class="border rounded-2xl p-8 text-center text-xs text-red-500" style="border-color:var(--border-color)">${esc(erro?.message || 'Falha ao carregar o estudo.')}</div>`;
  }
};

function _grupoEstudo(item, modo){
  if (modo === 'congregacao' || modo === 'listagem') return item.congregacao || 'Não informado';
  return cfq(item.congregacao) === 'obreiros' ? 'Obreiros' : (item.conselho || 'Não informado');
}

function _agregarEstudo(){
  const e = G.estudo, mapa = {}, evo = { [e.anoA]: {}, [e.anoB]: {} };
  for (const item of (e.linhas || [])){
    const idxMes = indiceMes(item.mes);
    if (idxMes < 1 || idxMes > e.limite) continue;
    const ano = String(item.ano);
    if (ano !== String(e.anoA) && ano !== String(e.anoB)) continue;
    const g = _grupoEstudo(item, e.modo);
    const cel = mapa[g] = mapa[g] || { nome: g, conselho: item.conselho, a: 0, b: 0 };
    if (ano === String(e.anoA)) cel.a += num(item.entradas); else cel.b += num(item.entradas);
    evo[ano][idxMes] = (evo[ano][idxMes] || 0) + num(item.entradas);
  }
  const ord = e.modo === 'conselho'
    ? (x, y) => ordemConselhoIdxG(x.nome) - ordemConselhoIdxG(y.nome)
    : (x, y) => ordemCongregacaoIdxG(x.nome, x.conselho) - ordemCongregacaoIdxG(y.nome, y.conselho);
  return { grupos: Object.values(mapa).sort(ord), evo };
}

function _renderEstudoResultado(){
  const e = G.estudo, res = el('es-resultado');
  if (!res || !e.linhas) return;
  const { grupos, evo } = _agregarEstudo();
  const totA = grupos.reduce((s, g) => s + g.a, 0), totB = grupos.reduce((s, g) => s + g.b, 0);
  const listagem = e.modo === 'listagem';
  const rotulo = `Jan–${ORDEM_MESES[e.limite - 1].slice(0, 3)}`;
  const escopo = `${e.conselho === 'Todos' ? 'Campo inteiro' : e.conselho}${!listagem && e.congregacao !== 'Todas' ? ' · ' + e.congregacao : ''}`;
  const tdCons = g => listagem ? `<td class="p-2.5 opacity-70">${esc(g?.conselho || '—')}</td>` : '';
  const colunas = listagem ? 6 : 5;
  const linha = (nome, a, b, total, g) => {
    const v = variacaoPct(b, a), dif = b - a;
    return `<tr${total ? ' class="font-bold" style="background:var(--bg-input)"' : ''}>
      <td class="p-2.5 ${total ? '' : 'font-semibold'}">${esc(nome)}</td>${tdCons(total ? { conselho: '' } : g)}
      <td class="p-2.5 text-right tabular-nums">${moeda(a)}</td>
      <td class="p-2.5 text-right tabular-nums">${moeda(b)}</td>
      <td class="p-2.5 text-right tabular-nums ${dif >= 0 ? 'text-emerald-500' : 'text-red-500'}">${dif >= 0 ? '+' : ''}${moeda(dif)}</td>
      <td class="p-2.5 text-right">${seloVar(v)}</td></tr>`;
  };
  res.innerHTML = `
    <div class="grid grid-cols-3 gap-2.5">
      ${card('Entradas ' + e.anoA, moeda(totA), 'text-sky-500')}
      ${card('Entradas ' + e.anoB, moeda(totB), 'text-amber-500')}
      ${card('Variação', variacaoPct(totB, totA) === null ? '—' : `● ${variacaoPct(totB, totA) >= 0 ? '+' : '−'}${Math.abs(variacaoPct(totB, totA)).toFixed(1).replace('.', ',')}%`, (variacaoPct(totB, totA) ?? 0) >= 0 ? 'text-emerald-500' : 'text-red-500', rotulo + ' · ' + escopo)}
    </div>
    <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)">
      <h3 class="font-bold text-sm mb-1">Variação por ${e.modo === 'conselho' ? 'conselho' : 'congregação'}</h3>
      <p class="text-[10px] opacity-60 mb-3">${e.anoA} × ${e.anoB} · ${rotulo}</p>
      <div class="relative" style="height:${Math.max(288, grupos.length * (listagem ? 24 : 42))}px"><canvas id="es-graf"></canvas></div>
    </div>
    <div class="border rounded-2xl p-4" style="background:var(--bg-card);border-color:var(--border-color)">
      <h3 class="font-bold text-sm mb-1">Evolução mensal</h3>
      <p class="text-[10px] opacity-60 mb-3">${escopo} · ${rotulo}</p>
      <div class="relative h-56"><canvas id="es-evo"></canvas></div>
    </div>
    <div class="border rounded-2xl overflow-auto" style="border-color:var(--border-color)">
      <table class="w-full text-left text-xs whitespace-nowrap">
        <thead style="background:var(--bg-surface)"><tr><th class="p-2.5">${listagem ? 'Congregação' : 'Grupo'}</th>${listagem ? '<th class="p-2.5">Conselho</th>' : ''}<th class="p-2.5 text-right">${esc(e.anoA)}</th><th class="p-2.5 text-right">${esc(e.anoB)}</th><th class="p-2.5 text-right">Dif.</th><th class="p-2.5 text-right">Var.</th></tr></thead>
        <tbody class="divide-y" style="border-color:var(--border-color)">
          ${grupos.map(g => linha(g.nome, g.a, g.b, false, g)).join('') || `<tr><td colspan="${colunas}" class="p-8 text-center opacity-60">Sem dados nos exercícios escolhidos.</td></tr>`}
          ${grupos.length ? linha('CAMPO — TOTAL', totA, totB, true) : ''}
        </tbody>
      </table>
    </div>`;
  if (typeof Chart === 'undefined') return;
  const corA = '#38bdf8', corB = '#f59e0b';
  const tt = c => `${c.dataset.label}: ${moeda(c.raw)}`;
  if (e.graf) e.graf.destroy();
  const ctx = el('es-graf')?.getContext('2d');
  if (ctx && grupos.length) e.graf = new Chart(ctx, { type: 'bar',
    data: { labels: grupos.map(g => g.nome), datasets: [
      { label: String(e.anoA), data: grupos.map(g => g.a), backgroundColor: corA + '99', borderColor: corA, borderWidth: 1, borderRadius: 4 },
      { label: String(e.anoB), data: grupos.map(g => g.b), backgroundColor: corB + '99', borderColor: corB, borderWidth: 1, borderRadius: 4 }]},
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, usePointStyle: true } }, tooltip: { callbacks: { label: tt } } },
      scales: { x: { beginAtZero: true, ticks: { callback: v => Number(v).toLocaleString('pt-BR', { notation: 'compact' }) } }, y: { ticks: { autoSkip: false } } } }});
  if (e.grafEvo) e.grafEvo.destroy();
  const ctxE = el('es-evo')?.getContext('2d');
  if (ctxE) e.grafEvo = new Chart(ctxE, { type: 'line',
    data: { labels: ORDEM_MESES.slice(0, e.limite).map(m => m.slice(0, 3)), datasets: [e.anoA, e.anoB].map(ano => ({
      label: String(ano), data: ORDEM_MESES.slice(0, e.limite).map((_, i) => evo[String(ano)]?.[i + 1] ?? null),
      borderColor: ano === e.anoA ? corA : corB, backgroundColor: (ano === e.anoA ? corA : corB) + '33', borderWidth: 2, tension: .28, pointRadius: 3 }))},
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, usePointStyle: true } }, tooltip: { callbacks: { label: tt } } },
      scales: { y: { beginAtZero: true, ticks: { callback: v => Number(v).toLocaleString('pt-BR', { notation: 'compact' }) } } } }});
}

/* Copia a tabela do estudo em texto monoespaçado (``` do WhatsApp). */
window.gestaoEstudoCopiar = async function(){
  const e = G.estudo;
  if (!e.linhas) { toast('Carregue o estudo primeiro.'); return; }
  const { grupos } = _agregarEstudo();
  if (!grupos.length) { toast('Sem dados para copiar.'); return; }
  const totA = grupos.reduce((s, g) => s + g.a, 0), totB = grupos.reduce((s, g) => s + g.b, 0);
  const fmt = v => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
  const fmtPct = (a, b) => a > EPS ? `${(b - a) / a * 100 >= 0 ? '+' : ''}${((b - a) / a * 100).toFixed(1).replace('.', ',')}%` : '—';
  /* WhatsApp não tem cor em texto — emoji carrega a cor da seta.
     O prefixo R$ também evita que valores virem links de telefone. */
  const setaEmoji = (a, b) => a > EPS ? `${(b - a) >= 0 ? '🟢' : '🔴'} ${fmtPct(a, b)}` : '—';
  const setaMono = (a, b) => a > EPS ? `● ${fmtPct(a, b)}` : '—';
  const listagem = e.modo === 'listagem';
  const L = [];
  L.push(`📊 *ESTUDO COMPARATIVO — ${e.anoA} × ${e.anoB}*`);
  L.push('⛪ AD Brasil · Campo de Rorainópolis');
  L.push(`_Escopo: ${e.conselho === 'Todos' ? 'campo inteiro' : e.conselho}${!listagem && e.congregacao !== 'Todas' ? ' · ' + e.congregacao : ''} · jan–${ORDEM_MESES[e.limite - 1].toLowerCase()}_`);
  L.push('');
  if (e.modo === 'conselho') {
    const largNome = Math.max(15, ...grupos.map(g => g.nome.length), 13);
    const linhaTab = (nome, a, b) => `${nome.padEnd(largNome)} ${fmt(a).padStart(12)} ${fmt(b).padStart(12)} ${setaMono(a, b).padStart(8)}`;
    L.push('```' + `${'Grupo'.padEnd(largNome)} ${String(e.anoA).padStart(12)} ${String(e.anoB).padStart(12)} ${'Var.'.padStart(8)}`);
    L.push('─'.repeat(largNome + 35));
    grupos.forEach(g => L.push(linhaTab(g.nome, g.a, g.b)));
    L.push('─'.repeat(largNome + 35));
    L.push(linhaTab('CAMPO — TOTAL', totA, totB) + '```');
  } else {
    /* Lista por seções de conselho — a tabela monoespaçada quebra linha
       no celular com dezenas de congregações de nome longo. */
    const porCons = new Map();
    grupos.forEach(g => { const c = g.conselho || 'Sem conselho'; if (!porCons.has(c)) porCons.set(c, []); porCons.get(c).push(g); });
    for (const [cons, itens] of porCons) {
      const sA = itens.reduce((s, g) => s + g.a, 0), sB = itens.reduce((s, g) => s + g.b, 0);
      L.push(`*${cons.toUpperCase()}* — ${fmt(sA)} → ${fmt(sB)} (${setaEmoji(sA, sB)})`);
      itens.forEach(g => { L.push(`▪ ${g.nome}: ${fmt(g.a)} → ${fmt(g.b)} (${setaEmoji(g.a, g.b)})`); L.push(''); });
    }
    L.push(`*CAMPO — TOTAL:* ${fmt(totA)} → ${fmt(totB)} (${setaEmoji(totA, totB)})`);
  }
  L.push('');
  L.push('_Fonte: movimento financeiro oficial · SGE AD Brasil_');
  try { await navigator.clipboard.writeText(L.join('\n')); toast('Estudo copiado — cole no WhatsApp.'); }
  catch (err) { toast('Não foi possível copiar para a área de transferência.'); }
};

/* ===================== Relatório consolidado por congregações (CPF mestre) ===================== */
const CONS_CPF_MESTRE = '04421351229';
const consPodeVer = () => String(sessao()?.usuario?.cpf || '').replace(/\D/g, '') === CONS_CPF_MESTRE;
const MES_ABREV = { Janeiro:'Jan', Fevereiro:'Fev', 'Março':'Mar', Abril:'Abr', Maio:'Mai', Junho:'Jun',
  Julho:'Jul', Agosto:'Ago', Setembro:'Set', Outubro:'Out', Novembro:'Nov', Dezembro:'Dez' };

window.consTela = async function(){
  const corpo = el('gestao-corpo');
  corpo.innerHTML = `<div class="flex items-center justify-center gap-2.5 py-16 text-xs" style="color:var(--text-muted)"><div class="spin"></div>Carregando congregações…</div>`;
  const { mapa, porConselho } = await mapaConselhos();
  G.consMapa = mapa; G.consPorConselho = porConselho; G.consSel = new Set(); G.cons = null;
  const anos = [...new Set(G.periodos.map(p => String(p.ano)))].sort();
  const anoIni = anos[0] || String(new Date().getFullYear()), anoFim = anos[anos.length - 1] || anoIni;
  corpo.innerHTML = `
    <div class="space-y-3">
      <div class="flex items-center gap-3">
        <button onclick="gestaoAba('relatorios')" class="w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer shrink-0" style="border-color:var(--border-color)"><i class="fa-solid fa-arrow-left text-xs"></i></button>
        <div class="flex-1 min-w-0"><h3 class="font-bold text-sm">Relatório consolidado</h3><p class="text-[10px] opacity-60">Entradas somadas de congregações selecionadas</p></div>
      </div>
      <div class="border rounded-2xl p-3 space-y-2.5" style="background:var(--bg-card);border-color:var(--border-color)">
        <input id="cons-busca" oninput="consFiltrar()" placeholder="Buscar congregação…" class="w-full px-3 py-2 rounded-lg border text-xs" style="background:var(--bg-input);border-color:var(--border-color);color:var(--text-main)">
        <div class="grid grid-cols-2 gap-2">
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano inicial</span>${selHtml('cons-ano-ini', anos.map(a => [a, a]), anoIni)}</div>
          <div><span class="text-[10px] font-bold uppercase opacity-60 block mb-1">Ano final</span>${selHtml('cons-ano-fim', anos.map(a => [a, a]), anoFim)}</div>
        </div>
        <div class="flex items-center justify-between text-[11px] font-bold">
          <span id="cons-cont" class="opacity-70">0 selecionada(s)</span>
          <div class="flex gap-2">
            <button onclick="consMarcar(true)" class="px-2.5 py-1 rounded-lg border cursor-pointer" style="border-color:var(--border-color)">Todas</button>
            <button onclick="consMarcar(false)" class="px-2.5 py-1 rounded-lg border cursor-pointer" style="border-color:var(--border-color)">Limpar</button>
          </div>
        </div>
        <div id="cons-lista" class="max-h-64 overflow-y-auto space-y-1 border rounded-xl p-2" style="border-color:var(--border-color)">
          ${ordenarConselhosG(Object.keys(porConselho)).map(cons => `
            <div class="cons-grupo" data-cons="${esc(cons)}">
              <button onclick="consToggleConselho(this)" class="w-full text-left text-[11px] font-black uppercase py-1.5 flex items-center gap-2 cursor-pointer" style="color:var(--color-primary)"><i class="fa-solid fa-diocese text-[9px]"></i>${esc(cons)}</button>
              ${(porConselho[cons] || []).map(n => `
                <label class="cons-row flex items-center gap-2 py-1 pl-4 text-xs cursor-pointer" data-nome="${esc(n)}" data-chave="${esc(chaveNormalizada(n))}">
                  <input type="checkbox" class="cons-item accent-amber-500" data-nome="${esc(n)}" onchange="consContar()"><span class="truncate">${esc(n)}</span>
                </label>`).join('')}
            </div>`).join('')}
        </div>
        <button onclick="consGerar()" class="w-full py-2.5 text-white rounded-xl text-xs font-bold cursor-pointer" style="background:#1a2b4a"><i class="fa-solid fa-chart-pie mr-1.5"></i>Visualizar consolidado</button>
      </div>
      <div id="cons-res"></div>
    </div>`;
};

window.consContar = function(){
  const n = document.querySelectorAll('.cons-item:checked').length;
  const c = el('cons-cont'); if (c) c.textContent = `${n} selecionada(s)`;
};
window.consMarcar = function(v){
  document.querySelectorAll('.cons-item').forEach(c => { c.checked = v; });
  consContar();
};
window.consToggleConselho = function(btn){
  const grp = btn?.closest('.cons-grupo');
  if (!grp) return;
  const itens = [...grp.querySelectorAll('.cons-item')];
  const marcar = itens.some(c => !c.checked);
  itens.forEach(c => { c.checked = marcar; });
  consContar();
};
window.consFiltrar = function(){
  const q = chaveNormalizada(el('cons-busca')?.value || '');
  document.querySelectorAll('.cons-row').forEach(r => {
    r.classList.toggle('hidden', !!q && !String(r.dataset.chave || '').includes(q));
  });
  document.querySelectorAll('.cons-grupo').forEach(g => {
    g.classList.toggle('hidden', ![...g.querySelectorAll('.cons-row')].some(r => !r.classList.contains('hidden')));
  });
};

window.consGerar = async function(){
  const sel = [...document.querySelectorAll('.cons-item:checked')].map(c => c.dataset.nome);
  if (!sel.length) { toast('Selecione ao menos uma congregação.'); return; }
  const anoIni = num(el('cons-ano-ini')?.value), anoFim = num(el('cons-ano-fim')?.value);
  if (!anoIni || !anoFim || anoFim < anoIni) { toast('Período inválido.'); return; }
  const res = el('cons-res');
  const spin = t => { res.innerHTML = `<div class="flex items-center justify-center gap-2.5 py-10 text-xs" style="color:var(--text-muted)"><div class="spin"></div>${esc(t)}</div>`; };
  spin('Consolidando entradas…');
  res.scrollIntoView({ behavior: 'smooth', block: 'start' });
  let dados = null;
  const r = await api('obter_consolidado_congregacoes',
    { congregacoes: sel, ano_ini: anoIni, ano_fim: anoFim }, sessao()?.token);
  if (r && !r.erro) dados = r.dados;
  else if (r && String(r.erro || '').includes('não reconhecida')) dados = await _consAgregarCliente(sel, anoIni, anoFim, spin);
  else if (r && String(r.erro || '').includes('Ação') && String(r.erro || '').includes('reconhecida')) dados = await _consAgregarCliente(sel, anoIni, anoFim, spin);
  else { res.innerHTML = `<p class="text-center text-xs py-8 text-red-500">${esc(r?.erro || 'Falha ao consolidar.')}</p>`; return; }
  if (!dados) { res.innerHTML = '<p class="text-center text-xs py-8 text-red-500">Falha ao consolidar.</p>'; return; }
  G.cons = dados; G.consSel = sel; G.consAnos = [anoIni, anoFim];
  consRender();
};

/* Fallback: agrega no aparelho via carregar_movimento_financeiro (ação já
   publicada). Só conta a aba FECHAMENTO DO MÊS — ela já soma as semanas, e
   somar as semanais junto duplicaria os valores. */
async function _consAgregarCliente(sel, anoIni, anoFim, spin){
  const alvo = {};
  for (const n of sel) alvo[chaveNormalizada(n)] = n;
  const periodos = (G.periodos || []).filter(p => +p.ano >= anoIni && +p.ano <= anoFim);
  const mensal = {}, mensalDiz = {}, mensalOfe = {}, porCong = {}, enc = new Set();
  const LOTE = 6;
  for (let i = 0; i < periodos.length; i += LOTE){
    spin(`Consolidando entradas… ${Math.min(i + LOTE, periodos.length)}/${periodos.length} meses`);
    const lote = await Promise.all(periodos.slice(i, i + LOTE).map(p =>
      api('carregar_movimento_financeiro', { ano: p.ano, mes: p.mes }, sessao()?.token).catch(() => null)));
    for (let j = 0; j < lote.length; j++){
      const r = lote[j]; if (!r || r.erro) continue;
      const a = String(periodos[i + j].ano), m = periodos[i + j].mes;
      for (const l of (r.movimentos || [])){
        if (!String(l.aba || '').toLowerCase().includes('fechamento')) continue;
        const oficial = alvo[chaveNormalizada(l.congregacao)];
        if (!oficial) continue;
        enc.add(oficial);
        const diz = num(l.dizimos), ofe = num(l.ofertas), tot = num(l.total_entradas) || (diz + ofe);
        (mensal[a] = mensal[a] || {})[m] = (mensal[a][m] || 0) + tot;
        (mensalDiz[a] = mensalDiz[a] || {})[m] = (mensalDiz[a][m] || 0) + diz;
        (mensalOfe[a] = mensalOfe[a] || {})[m] = (mensalOfe[a][m] || 0) + ofe;
        (porCong[oficial] = porCong[oficial] || {})[a] = (porCong[oficial][a] || 0) + tot;
      }
    }
  }
  return { meses_ordem: ORDEM_MESES, mensal, mensal_dizimos: mensalDiz, mensal_ofertas: mensalOfe,
    por_congregacao: porCong, congregacoes_encontradas: [...enc] };
}

function _consTitulo(){
  const sel = G.consSel || [], porCons = G.consPorConselho || {};
  const conselhos = [...new Set(sel.map(n => G.consMapa?.[n] || 'Outros'))];
  if (conselhos.length === 1) {
    const cons = conselhos[0];
    const todas = porCons[cons] || [];
    const completas = todas.length && todas.every(n => sel.includes(n));
    return completas ? `Entradas — ${cons}` : `Entradas — ${cons} (seleção parcial)`;
  }
  return `Entradas — Seleção de ${sel.length} congregações`;
}

function _consLeitura(nome, serie, anos){
  const vals = anos.map(a => num(serie[a]));
  const total = vals.reduce((a, b) => a + b, 0);
  if (!total) return `<b>${esc(nome)}:</b> sem entradas registradas no período.`;
  const melhor = anos[vals.indexOf(Math.max(...vals))];
  const ultimos = anos.slice(-2), antigos = anos.slice(0, -2);
  const mUlt = ultimos.reduce((a, x) => a + num(serie[x]), 0) / Math.max(ultimos.length, 1);
  const mAnt = antigos.length ? antigos.reduce((a, x) => a + num(serie[x]), 0) / antigos.length : 0;
  let tend = 'Comportamento estável ao longo do período.';
  if (mAnt > 0 && mUlt > mAnt * 1.15) tend = `Em alta — média dos últimos anos ${((mUlt / mAnt - 1) * 100).toFixed(0)}% acima dos anos anteriores.`;
  else if (mAnt > 0 && mUlt < mAnt * 0.85) tend = `Em queda — média dos últimos anos ${((1 - mUlt / mAnt) * 100).toFixed(0)}% abaixo dos anos anteriores.`;
  return `<b>${esc(nome)}:</b> arrecadou ${moeda(total)} no período. Melhor ano: <b>${melhor}</b> (${moeda(serie[melhor])}). ${tend}`;
}

function consRender(){
  const d = G.cons || {}, res = el('cons-res');
  const anos = Object.keys(d.mensal || {}).sort();
  if (!anos.length) { res.innerHTML = '<p class="text-center text-xs py-8 opacity-60">Nenhuma entrada encontrada para a seleção no período.</p>'; return; }
  const mesesOrdem = d.meses_ordem || ORDEM_MESES;
  // Linha do tempo só com meses que têm movimento (igual ao desktop).
  const eixo = [];
  for (const a of anos) for (const m of mesesOrdem) if ((d.mensal[a] || {})[m] !== undefined) eixo.push({ a, m });
  const serieTot = eixo.map(p => d.mensal[p.a][p.m]);
  const total = serieTot.reduce((a, b) => a + b, 0), media = total / Math.max(serieTot.length, 1);
  const iMax = serieTot.indexOf(Math.max(...serieTot)), iMin = serieTot.indexOf(Math.min(...serieTot));
  const rot = p => `${MES_ABREV[p.m] || p.m}/${String(p.a).slice(2)}`;
  const totAno = a => mesesOrdem.reduce((s, m) => s + num(d.mensal[a]?.[m]), 0);
  const melhorAno = [...anos].sort((x, y) => totAno(y) - totAno(x))[0];
  const congs = Object.keys(d.por_congregacao || {}).sort((a, b) =>
    anos.reduce((s, x) => s + num(d.por_congregacao[b]?.[x]), 0) - anos.reduce((s, x) => s + num(d.por_congregacao[a]?.[x]), 0));
  const CORES = ['#1a2b4a', '#c9a227', '#2f6b4f', '#8b5cf6', '#ef4444', '#0ea5e9', '#f59e0b', '#10b981'];

  res.innerHTML = `
    <div class="border rounded-2xl p-4 space-y-4" style="background:var(--bg-card);border-color:#c9a227">
      <div><h3 class="font-bold text-sm" style="color:#1a2b4a">${esc(_consTitulo())}</h3>
        <p class="text-[10px] opacity-60">${esc(eixo.length ? `${rot(eixo[0])} a ${rot(eixo[eixo.length - 1])} · ${congs.length} congregação(ões)` : '')}</p></div>
      <div class="grid grid-cols-2 gap-2.5">
        ${card('Total acumulado', moeda(total), 'text-emerald-600')}
        ${card('Média mensal', moeda(media))}
        ${card('Melhor mês', moeda(serieTot[iMax]), '', eixo[iMax] ? rot(eixo[iMax]) : '')}
        ${card('Melhor ano', `${melhorAno}`, '', moeda(totAno(melhorAno)))}
      </div>
      <div><h4 class="text-[11px] font-bold uppercase opacity-60 mb-1.5">Evolução mensal</h4><div class="relative h-52"><canvas id="cons-c1"></canvas></div></div>
      <div><h4 class="text-[11px] font-bold uppercase opacity-60 mb-1.5">Total por ano</h4><div class="relative h-44"><canvas id="cons-c2"></canvas></div></div>
      <div class="border rounded-xl overflow-x-auto" style="border-color:var(--border-color)">
        <table class="w-full text-left text-[11px] whitespace-nowrap"><thead style="background:var(--bg-surface)"><tr><th class="p-2">Mês</th>${anos.map(a => `<th class="p-2 text-right">${a}</th>`).join('')}</tr></thead>
        <tbody class="divide-y" style="border-color:var(--border-color)">
          ${mesesOrdem.map(m => { const l = mesesOrdem.indexOf(m); const tem = anos.some(a => d.mensal[a]?.[m] !== undefined);
            return tem ? `<tr><td class="p-2 font-bold">${m}</td>${anos.map(a => `<td class="p-2 text-right tabular-nums">${d.mensal[a]?.[m] !== undefined ? moeda(d.mensal[a][m]) : '—'}</td>`).join('')}</tr>` : ''; }).join('')}
          <tr class="font-black" style="background:var(--bg-surface)"><td class="p-2">TOTAL</td>${anos.map(a => `<td class="p-2 text-right tabular-nums">${moeda(totAno(a))}</td>`).join('')}</tr>
          <tr class="font-bold" style="color:#c9a227"><td class="p-2">Média</td>${anos.map(a => { const n = Object.keys(d.mensal[a] || {}).length; return `<td class="p-2 text-right tabular-nums">${n ? moeda(totAno(a) / n) : '—'}</td>`; }).join('')}</tr>
        </tbody></table>
      </div>
      <div><h4 class="text-[11px] font-bold uppercase opacity-60 mb-1.5">Por congregação</h4><div class="relative" style="height:${Math.max(160, congs.length * 26)}px"><canvas id="cons-c3"></canvas></div></div>
      <div class="border rounded-xl overflow-x-auto" style="border-color:var(--border-color)">
        <table class="w-full text-left text-[11px] whitespace-nowrap"><thead style="background:var(--bg-surface)"><tr><th class="p-2">Congregação</th>${anos.map(a => `<th class="p-2 text-right">${a}</th>`).join('')}<th class="p-2 text-right">Total</th></tr></thead>
        <tbody class="divide-y" style="border-color:var(--border-color)">
          ${congs.map(n => `<tr><td class="p-2 font-bold">${esc(n)}</td>${anos.map(a => `<td class="p-2 text-right tabular-nums">${d.por_congregacao[n]?.[a] !== undefined ? moeda(d.por_congregacao[n][a]) : '—'}</td>`).join('')}<td class="p-2 text-right font-black tabular-nums">${moeda(anos.reduce((s, a) => s + num(d.por_congregacao[n]?.[a]), 0))}</td></tr>`).join('')}
        </tbody></table>
      </div>
      <div class="space-y-1.5"><h4 class="text-[11px] font-bold uppercase opacity-60">Leitura por congregação</h4>
        ${congs.map(n => `<p class="text-[11px] leading-relaxed opacity-80">${_consLeitura(n, d.por_congregacao[n] || {}, anos)}</p>`).join('')}
      </div>
      <button onclick="consImprimir()" class="w-full py-2.5 border rounded-xl text-xs font-bold cursor-pointer" style="border-color:#1a2b4a;color:#1a2b4a"><i class="fa-solid fa-file-pdf mr-1.5"></i>Imprimir / Salvar PDF</button>
    </div>`;

  if (typeof Chart === 'undefined') return;
  G.consGraf?.forEach(c => { try { c.destroy(); } catch (e) {} });
  G.consGraf = [];
  const grid = { color: 'rgba(128,128,128,.15)' }, tick = { font: { size: 9 } };
  G.consGraf.push(new Chart(el('cons-c1'), { type: 'line',
    data: { labels: eixo.map(rot), datasets: [
      { label: 'Entradas', data: serieTot, borderColor: '#1a2b4a', backgroundColor: 'rgba(26,43,74,.12)', fill: true, tension: .3, pointRadius: 2 },
      { label: 'Média', data: eixo.map(() => media), borderColor: '#c9a227', borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5 } ] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: true, labels: { boxWidth: 10, font: { size: 9 } } } },
      scales: { x: { ticks: { ...tick, maxRotation: 60, autoSkip: true, maxTicksLimit: 12 }, grid }, y: { ticks: tick, grid } } } }));
  G.consGraf.push(new Chart(el('cons-c2'), { type: 'bar',
    data: { labels: anos, datasets: [{ label: 'Total', data: anos.map(totAno), backgroundColor: '#1a2b4a', borderRadius: 4 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: tick, grid }, y: { ticks: tick, grid } } } }));
  G.consGraf.push(new Chart(el('cons-c3'), { type: 'bar',
    data: { labels: congs, datasets: anos.map((a, i) => ({ label: a, data: congs.map(n => num(d.por_congregacao[n]?.[a])), backgroundColor: CORES[i % CORES.length], borderRadius: 3 })) },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: true, labels: { boxWidth: 10, font: { size: 9 } } } },
      scales: { x: { ticks: tick, grid }, y: { ticks: { ...tick, autoSkip: false }, grid } } } }));
}

window.consImprimir = function(){
  const d = G.cons || {};
  const anos = Object.keys(d.mensal || {}).sort();
  if (!anos.length) { toast('Gere a visualização antes de imprimir.'); return; }
  const mesesOrdem = d.meses_ordem || ORDEM_MESES;
  const totAno = a => mesesOrdem.reduce((s, m) => s + num(d.mensal[a]?.[m]), 0);
  const congs = Object.keys(d.por_congregacao || {}).sort((a, b) =>
    anos.reduce((s, x) => s + num(d.por_congregacao[b]?.[x]), 0) - anos.reduce((s, x) => s + num(d.por_congregacao[a]?.[x]), 0));
  const eixo = [];
  for (const a of anos) for (const m of mesesOrdem) if ((d.mensal[a] || {})[m] !== undefined) eixo.push({ a, m });
  const total = eixo.reduce((s, p) => s + d.mensal[p.a][p.m], 0), media = total / Math.max(eixo.length, 1);
  const imgs = (G.consGraf || []).map(c => { try { return c.toBase64Image(); } catch (e) { return ''; } });
  const hoje = new Date().toLocaleDateString('pt-BR');
  const win = window.open('', '_blank');
  if (!win) { toast('Permita pop-ups para imprimir o relatório.'); return; }
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(_consTitulo())}</title><style>
    body{font-family:Georgia,serif;color:#333;font-size:12px;margin:24px}
    h1{font-size:20px;color:#1a2b4a;margin:0} h2{font-size:13px;color:#1a2b4a;border-bottom:1px solid #c9a227;padding-bottom:4px;margin:18px 0 8px}
    .sub{color:#666;font-size:11px;margin-top:4px} .kpis{display:flex;gap:8px;margin:14px 0}
    .kpi{flex:1;border:1px solid #ddd;border-top:3px solid #c9a227;padding:8px}
    .kpi b{font-size:14px;color:#1a2b4a;display:block;margin-top:2px} .kpi span{font-size:9px;color:#777;text-transform:uppercase}
    table{border-collapse:collapse;width:100%;font-size:10px;margin:6px 0}
    th{background:#1a2b4a;color:#fff;padding:4px 5px;text-align:left} td{border:1px solid #ddd;padding:3px 5px}
    td.r,th.r{text-align:right} tr.tot td{background:#f3ead0;font-weight:bold}
    img{width:100%;margin:6px 0} .leitura p{margin:4px 0;font-size:11px}
    .rod{margin-top:18px;padding-top:8px;border-top:1px solid #ccc;font-size:9px;color:#888}
  </style></head><body>
    <h1>${esc(_consTitulo())}</h1>
    <p class="sub">${esc((G.consSel || []).join(' · '))} — Gerado em ${hoje} pelo SGE AD Brasil</p>
    <div class="kpis">
      <div class="kpi"><span>Total acumulado</span><b>${moeda(total)}</b></div>
      <div class="kpi"><span>Média mensal</span><b>${moeda(media)}</b></div>
      <div class="kpi"><span>Meses c/ movimento</span><b>${eixo.length}</b></div>
      <div class="kpi"><span>Congregações</span><b>${congs.length}</b></div>
    </div>
    <h2>Entradas por mês</h2>
    <table><tr><th>Mês</th>${anos.map(a => `<th class="r">${a}</th>`).join('')}</tr>
      ${mesesOrdem.filter(m => anos.some(a => d.mensal[a]?.[m] !== undefined)).map(m =>
        `<tr><td>${m}</td>${anos.map(a => `<td class="r">${d.mensal[a]?.[m] !== undefined ? moeda(d.mensal[a][m]) : '—'}</td>`).join('')}</tr>`).join('')}
      <tr class="tot"><td>TOTAL</td>${anos.map(a => `<td class="r">${moeda(totAno(a))}</td>`).join('')}</tr>
      <tr class="tot"><td>MÉDIA</td>${anos.map(a => { const n = Object.keys(d.mensal[a] || {}).length; return `<td class="r">${n ? moeda(totAno(a) / n) : '—'}</td>`; }).join('')}</tr>
    </table>
    ${imgs[0] ? `<h2>Evolução mensal</h2><img src="${imgs[0]}">` : ''}
    ${imgs[1] ? `<h2>Total por ano</h2><img src="${imgs[1]}">` : ''}
    <h2>Por congregação</h2>
    <table><tr><th>Congregação</th>${anos.map(a => `<th class="r">${a}</th>`).join('')}<th class="r">Total</th></tr>
      ${congs.map(n => `<tr><td>${esc(n)}</td>${anos.map(a => `<td class="r">${d.por_congregacao[n]?.[a] !== undefined ? moeda(d.por_congregacao[n][a]) : '—'}</td>`).join('')}<td class="r"><b>${moeda(anos.reduce((s, a) => s + num(d.por_congregacao[n]?.[a]), 0))}</b></td></tr>`).join('')}
    </table>
    ${imgs[2] ? `<img src="${imgs[2]}">` : ''}
    <h2>Leitura por congregação</h2>
    <div class="leitura">${congs.map(n => `<p>${_consLeitura(n, d.por_congregacao[n] || {}, anos)}</p>`).join('')}</div>
    <div class="rod">SGE AD Brasil — Gestão Unificada · Relatório consolidado de entradas (dízimos + ofertas) · ${hoje}</div>
    <script>window.onload=function(){setTimeout(function(){window.print()},400)}<\/script>
  </body></html>`);
  win.document.close();
};

/* API de depuração/testes */
window.SGEG = { consultarCruzamento, resumoMes, analisarMes, calcularFluxo, carregarMovimento,
  listarPeriodos, mapaConselhos, obterCiclo, sincronizarCicloNuvem, salvarCiclo, cicloPodeGravar, gestaoMissoesResumo, listarDespesas, adicionarDespesa,
  atualizarDespesa, removerDespesa, alternarQuitacao, mediaReferencia, ordenarConselhosG,
  ordenarCongregacoesG, ordemCongregacaoIdxG, ordemConselhoIdxG, G };

})();
