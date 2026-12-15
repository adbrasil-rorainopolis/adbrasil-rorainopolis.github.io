/* ============================================================
   SIA — Assistente do SGE (acesso restrito: Carlos Daniel)
   Motor NLU determinístico portado de prototipos/assistente-ia/
   sge_assistente.py. Só leitura: consulta via api() existente.
   Depende de: api(), sessao(), brl(), toast(), $ — index.html
   ============================================================ */
(function () {
'use strict';

const SIA_NOME = 'SIA';
const LS_ATIVO = 'sia_ativo_v1';
const LS_SOM = 'sia_som_v1';     // som vem DESLIGADO por padrão
const DONOS = ['carlos daniel']; // nomes (normalizados) autorizados

/* ---------- helpers ---------- */
const _norm = s => (String(s ?? '')
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim());

const _normC = s => _norm(s)
  .replace(/\bp\s*\.?\s*p\.?\b|\bponto\s*de\s*pregacao\b/g, ' ')
  .replace(/[^a-z0-9]/g, '');

const _moeda = v => (typeof brl === 'function' ? brl(+v || 0)
  : 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const _num = v => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };

/* parecido com difflib.SequenceMatcher.ratio (suficiente p/ fuzzy) */
function _ratio(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return (2 * dp[m][n]) / (m + n);
}
function _closeMatch(alvo, lista, cutoff) {
  let best = null, bs = 0;
  for (const c of lista) { const r = _ratio(alvo, c); if (r >= (cutoff ?? 0.8) && r > bs) { best = c; bs = r; } }
  return best;
}

/* ---------- meses / período ---------- */
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
  'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MAPA_MESES = {};
MESES.forEach((m, i) => { MAPA_MESES[_norm(m)] = i + 1; MAPA_MESES[_norm(m).slice(0, 3)] = i + 1; });
const MESES_RE = '(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)';
const _mesEstrito = nome => MAPA_MESES[_norm(nome).replace(/\s/g, '')] || null;

const UNID_ANO = { um: 1, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
const _anosPorExtenso = t => t
  .replace(/\bdois mil e vinte e ([a-z]+)\b/g, (m, u) => String(2020 + (UNID_ANO[u] || 0)))
  .replace(/\bdois mil e vinte\b/g, '2020');

/* ---------- tempo humano: semana / quinzena / dia ---------- */
const _ORDINAIS = { primeiro: 1, primeira: 1, segundo: 2, segunda: 2, terceiro: 3, terceira: 3, quarto: 4, quarta: 4, quinto: 5, quinta: 5, sexto: 6, sexta: 6 };
const _ordNum = w => _ORDINAIS[w] || (+w || 0);
const _semNum = s => { const m = String(s ?? '').match(/(\d+)/); return m ? +m[1] : null; };
const _passaSemana = (per, r) => !per.semanas || per.semanas.has(_semNum(r.semana));
const _descPer = per => per.descricao + (per.semana_desc ? ' · ' + per.semana_desc : '') + (per.grao_dia ? ' · ' + per.grao_dia : '');
const _semAtual = hoje => Math.min(5, Math.ceil(hoje.getDate() / 7));

/* padrões novos — rodam ANTES dos clássicos pra ter prioridade */
function _periodosHumanos(t, anoRef, hoje) {
  const aHoje = hoje.getFullYear(), mHoje = hoje.getMonth() + 1;
  /* intervalo multi-ano: 'entre 2023 e 2026', 'de 2023 a 2026', '2023 ate 2026',
     'nos anos de 2023 a 2026' — a estrutura ano_ini/ano_fim já carrega meses cruzados */
  let mAno = t.match(/\b(?:entre\s+(?:os\s+anos\s+(?:de\s+)?)?|de\s+|anos?\s+(?:de\s+)?|periodo\s+(?:de\s+)?)?(20\d\d)\s*(?:a|ate|até|e|-)\s*(20\d\d)\b/);
  if (!mAno) mAno = t.match(/\bentre\s+(?:os\s+anos\s+(?:de\s+)?)?(20\d\d)\s+e\s+(20\d\d)\b/);
  if (mAno) {
    const ai = Math.min(+mAno[1], +mAno[2]), af = Math.max(+mAno[1], +mAno[2]);
    if (af - ai >= 1) {
      return { ano_ini: ai, mes_ini: 1, ano_fim: af, mes_fim: 12, descricao: `${ai} a ${af}`, multi_ano: true };
    }
  }
  /* 'desde 2023' / 'a partir de 2023' → do início do ano até o mês atual */
  mAno = t.match(/\b(?:desde|a partir de)\s+(?:o ano de\s+|inicio de\s+)?(20\d\d)\b/);
  if (mAno && +mAno[1] < aHoje) {
    return { ano_ini: +mAno[1], mes_ini: 1, ano_fim: aHoje, mes_fim: mHoje, descricao: `desde ${mAno[1]}`, multi_ano: true };
  }
  let m = t.match(new RegExp('\\bentre\\s+' + MESES_RE + '\\s+e\\s+' + MESES_RE + '\\s*(?:de\\s*)?(20\\d\\d)?'));
  if (m) {
    const mi = _mesEstrito(m[1]), mf = _mesEstrito(m[2]);
    if (mi && mf) { const a = m[3] ? +m[3] : anoRef;
      return { ano_ini: a, mes_ini: mi, ano_fim: a, mes_fim: mf, descricao: `${MESES[mi - 1]}/${a} a ${MESES[mf - 1]}/${a}` }; }
  }
  /* 'desde março', 'de janeiro até hoje', 'jan ate agora' → MES..mês atual */
  m = t.match(new RegExp('\\b(?:desde|a partir de|de)\\s+' + MESES_RE + '\\b.{0,25}\\b(ate hoje|ate agora|ate aqui|pra ca|hoje)?'));
  if (m && _mesEstrito(m[1]) && (m[2] || /\bdesde\b|\ba partir de\b/.test(t))) {
    const mi = _mesEstrito(m[1]);
    return { ano_ini: aHoje, mes_ini: mi, ano_fim: aHoje, mes_fim: mHoje, descricao: `${MESES[mi - 1]} a ${MESES[mHoje - 1]} de ${aHoje}` };
  }
  /* ordinal + bimestre/semestre/quadrimestre */
  m = t.match(/(\d|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|sext[oa])\s*(?:a|o|º|ª|°)?\s*(bimestre|semestre|quadrimestre)\s*(?:de\s*)?(20\d\d)?/);
  if (m) {
    const n = _ordNum(m[1]), tam = { bimestre: 2, semestre: 6, quadrimestre: 4 }[m[2]];
    const a = m[3] ? +m[3] : anoRef;
    const mi = (n - 1) * tam + 1;
    if (n >= 1 && mi + tam - 1 <= 12) return { ano_ini: a, mes_ini: mi, ano_fim: a, mes_fim: mi + tam - 1, descricao: `${n}º ${m[2]} de ${a}` };
  }
  if (/\b(esse|este|nesse|neste)\s+(semestre|bimestre|trimestre|quadrimestre)\b|\b(semestre|bimestre|trimestre|quadrimestre)\s+atual\b/.test(t)) {
    const mUni = t.match(/\b(semestre|bimestre|trimestre|quadrimestre)\b/)[1];
    const tam = { semestre: 6, bimestre: 2, trimestre: 3, quadrimestre: 4 }[mUni];
    const n = Math.ceil(mHoje / tam), mi = (n - 1) * tam + 1;
    return { ano_ini: aHoje, mes_ini: mi, ano_fim: aHoje, mes_fim: Math.min(12, mi + tam - 1), descricao: `${n}º ${mUni} de ${aHoje}` };
  }
  /* 'último trimestre/semestre/bimestre' (sem ordinal) → últimos N meses fechados */
  m = t.match(/\bultim[oa]\s+(trimestre|semestre|bimestre|quadrimestre)\b/);
  if (m) {
    const n = { trimestre: 3, semestre: 6, bimestre: 2, quadrimestre: 4 }[m[1]];
    const fim = aHoje * 12 + mHoje, ini = fim - n + 1;
    return { ano_ini: Math.floor((ini - 1) / 12), mes_ini: ((ini - 1) % 12) + 1, ano_fim: Math.floor((fim - 1) / 12), mes_fim: ((fim - 1) % 12) + 1, descricao: `último ${m[1]}` };
  }
  if (/\b(inicio|comeco)\s+d[oe]\s+ano\b/.test(t)) return { ano_ini: anoRef, mes_ini: 1, ano_fim: anoRef, mes_fim: 3, descricao: `início de ${anoRef}` };
  if (/\b(fim|final)\s+d[oe]\s+ano\b|\bfim\s+de\s+ano\b/.test(t)) return { ano_ini: anoRef, mes_ini: 10, ano_fim: anoRef, mes_fim: 12, descricao: `fim de ${anoRef}` };
  /* YTD: 'até hoje', 'ano inteiro', 'o ano todo', 'acumulado do ano' */
  if (/\b(ate hoje|ate agora|ate aqui|ano inteiro|o ano todo|esse ano todo|ano todo|acumulado d[oe] ano|desde o comeco|desde janeiro)\b/.test(t)) {
    return { ano_ini: aHoje, mes_ini: 1, ano_fim: aHoje, mes_fim: mHoje, descricao: `acumulado de ${aHoje} (jan a ${MESES[mHoje - 1].slice(0, 3)})` };
  }
  m = t.match(/\bultimos?\s+(\d+)\s+dias\b/);
  if (m) {
    return { ano_ini: aHoje, mes_ini: mHoje, ano_fim: aHoje, mes_fim: mHoje, descricao: `${MESES[mHoje - 1]}/${aHoje}`, grao_dia: `últimos ${m[1]} dias` };
  }
  if (/\b(hoje|ontem|anteontem|antes de ontem)\b/.test(t)) {
    const dia = /anteontem|antes de ontem/.test(t) ? 'anteontem' : (/ontem/.test(t) ? 'ontem' : 'hoje');
    return { ano_ini: aHoje, mes_ini: mHoje, ano_fim: aHoje, mes_fim: mHoje, descricao: `${MESES[mHoje - 1]}/${aHoje}`, grao_dia: dia };
  }
  /* semana passada / retrasada / atual / culto de domingo */
  const semAtual = _semAtual(hoje);
  if (/\b(semana retrasada)\b/.test(t)) {
    if (semAtual > 2) return { ano_ini: aHoje, mes_ini: mHoje, ano_fim: aHoje, mes_fim: mHoje, descricao: `${MESES[mHoje - 1]}/${aHoje}`, semanas: new Set([semAtual - 2]), semana_desc: `Semana ${semAtual - 2}` };
    const v = aHoje * 12 + mHoje - 1, a = Math.floor((v - 1) / 12), mz = ((v - 1) % 12) + 1;
    return { ano_ini: a, mes_ini: mz, ano_fim: a, mes_fim: mz, descricao: `${MESES[mz - 1]}/${a}`, semanas: new Set([3, 4, 5]), semana_desc: 'semana retrasada' };
  }
  if (/\b(semana passada|semana anterior|ultima semana|domingo passado|culto de domingo|ultimo culto|ultimo domingo)\b/.test(t)) {
    if (semAtual > 1) return { ano_ini: aHoje, mes_ini: mHoje, ano_fim: aHoje, mes_fim: mHoje, descricao: `${MESES[mHoje - 1]}/${aHoje}`, semanas: new Set([semAtual - 1]), semana_desc: `Semana ${semAtual - 1}` };
    const v = aHoje * 12 + mHoje - 1, a = Math.floor((v - 1) / 12), mz = ((v - 1) % 12) + 1;
    return { ano_ini: a, mes_ini: mz, ano_fim: a, mes_fim: mz, descricao: `${MESES[mz - 1]}/${a}`, semanas: new Set([4, 5]), semana_desc: 'última semana' };
  }
  if (/\b(essa|esta|nessa|nesta)\s+semana\b|\bsemana\s+(atual|corrente)\b/.test(t)) {
    return { ano_ini: aHoje, mes_ini: mHoje, ano_fim: aHoje, mes_fim: mHoje, descricao: `${MESES[mHoje - 1]}/${aHoje}`, semanas: new Set([semAtual]), semana_desc: `Semana ${semAtual}` };
  }
  return null;
}

/* semana/quinzena pedida junto de um período clássico: '2ª semana de outubro' */
function _aplicarSemana(t, per, hoje) {
  if (!per || per.semanas) return;
  let m = t.match(/(\d|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa])\s*(?:a|o|ª|º|°)?\s*semana/);
  if (m) {
    const n = _ordNum(m[1]);
    if (n >= 1 && n <= 5) { per.semanas = new Set([n]); per.semana_desc = `Semana ${n}`; }
    return;
  }
  if (/\b(primeir[oa]|1\s*(?:ª|a)?)\s*quinzena\b|\bquinzena\s*1\b/.test(t)) { per.semanas = new Set([1, 2]); per.semana_desc = '1ª quinzena'; return; }
  if (/\b(segund[oa]|2\s*(?:ª|a)?)\s*quinzena\b|\bquinzena\s*2\b|\bfim\s+do\s+mes\b|\bfinal\s+do\s+mes\b/.test(t)) { per.semanas = new Set([3, 4, 5]); per.semana_desc = '2ª quinzena'; }
}

function _extrairPeriodo(t, anos) {
  const hoje = new Date();
  const anoRef = anos.length ? Math.max(...anos) : hoje.getFullYear();
  t = _anosPorExtenso(t);
  const per = _periodosHumanos(t, anoRef, hoje) || _extrairPeriodoBase(t, anos);
  if (per) _aplicarSemana(t, per, hoje);
  return per;
}

function _extrairPeriodoBase(t, anos) {
  const hoje = new Date();
  const anoRef = anos.length ? Math.max(...anos) : hoje.getFullYear();
  t = _anosPorExtenso(t);
  let m = t.match(new RegExp(MESES_RE + '\\s*(?:de\\s*|/)?\\s*(20\\d\\d)?\\s*(?:\\ba\\b|ate)\\s+' + MESES_RE + '\\s*(?:de\\s*|/)?\\s*(20\\d\\d)?'));
  if (m) {
    const mi = _mesEstrito(m[1]), mf = _mesEstrito(m[3]);
    if (mi && mf) {
      const af = m[4] ? +m[4] : anoRef, ai = m[2] ? +m[2] : af;
      return { ano_ini: ai, mes_ini: mi, ano_fim: af, mes_fim: mf, descricao: `${MESES[mi - 1]}/${ai} a ${MESES[mf - 1]}/${af}` };
    }
  }
  m = t.match(/\b([a-z]+)\s*(?:de\s*|\/)\s*(20\d\d)\b/);
  if (m && _mesEstrito(m[1])) {
    const mi = _mesEstrito(m[1]), a = +m[2];
    return { ano_ini: a, mes_ini: mi, ano_fim: a, mes_fim: mi, descricao: `${MESES[mi - 1]}/${a}` };
  }
  m = t.match(new RegExp('\\b(?:em|no mes de|mes de|de)\\s+' + MESES_RE + '\\b'));
  if (m && _mesEstrito(m[1])) {
    const mi = _mesEstrito(m[1]);
    return { ano_ini: anoRef, mes_ini: mi, ano_fim: anoRef, mes_fim: mi, descricao: `${MESES[mi - 1]}/${anoRef}` };
  }
  m = t.match(new RegExp('\\b' + MESES_RE + '\\b'));
  if (m && _mesEstrito(m[1])) {
    const mi = _mesEstrito(m[1]);
    return { ano_ini: anoRef, mes_ini: mi, ano_fim: anoRef, mes_fim: mi, descricao: `${MESES[mi - 1]}/${anoRef}` };
  }
  m = t.match(/(\d|primeiro|segundo|terceiro|quarto)\s*.\s*trimestre\s*(?:de\s*)?(20\d\d)?/);
  if (m) {
    const mapa = { primeiro: 1, segundo: 2, terceiro: 3, quarto: 4 };
    const tri = mapa[m[1]] || (+m[1] || 1), a = m[2] ? +m[2] : anoRef;
    const mi = (tri - 1) * 3 + 1;
    return { ano_ini: a, mes_ini: mi, ano_fim: a, mes_fim: mi + 2, descricao: `${tri}º trimestre de ${a}` };
  }
  m = t.match(/ultimos?\s+(\d+)\s+meses/);
  if (m) {
    const n = +m[1], fim = hoje.getFullYear() * 12 + (hoje.getMonth() + 1), ini = fim - n + 1;
    const ai = Math.floor((ini - 1) / 12), mi = ((ini - 1) % 12) + 1;
    const af = Math.floor((fim - 1) / 12), mf = ((fim - 1) % 12) + 1;
    return { ano_ini: ai, mes_ini: mi, ano_fim: af, mes_fim: mf, descricao: `últimos ${n} meses` };
  }
  if (/\bmes\s+retrasado\b/.test(t)) {
    const v = hoje.getFullYear() * 12 + hoje.getMonth() - 1; // 2 meses atrás
    const a = Math.floor((v - 1) / 12), mz = ((v - 1) % 12) + 1;
    return { ano_ini: a, mes_ini: mz, ano_fim: a, mes_fim: mz, descricao: `${MESES[mz - 1]}/${a}` };
  }
  if (/\bmes\s+(passado|anterior)\b/.test(t)) {
    const v = hoje.getFullYear() * 12 + hoje.getMonth(); // mês anterior
    const a = Math.floor((v - 1) / 12), mz = ((v - 1) % 12) + 1;
    return { ano_ini: a, mes_ini: mz, ano_fim: a, mes_fim: mz, descricao: `${MESES[mz - 1]}/${a}` };
  }
  if (/\b(este|esse|nesse|neste)\s+mes\b|\bmes\s+atual\b|\bmes\s+corrente\b|\besses?\s+dias\b|\bneste\s+momento\b/.test(t)) {
    const a = hoje.getFullYear(), mz = hoje.getMonth() + 1;
    return { ano_ini: a, mes_ini: mz, ano_fim: a, mes_fim: mz, descricao: `${MESES[mz - 1]}/${a}` };
  }
  if (/\bano\s+retrasado\b/.test(t)) {
    const a = hoje.getFullYear() - 2;
    return { ano_ini: a, mes_ini: 1, ano_fim: a, mes_fim: 12, descricao: `ano de ${a}` };
  }
  if (/\bano\s+(passado|anterior)\b/.test(t)) {
    const a = hoje.getFullYear() - 1;
    return { ano_ini: a, mes_ini: 1, ano_fim: a, mes_fim: 12, descricao: `ano de ${a}` };
  }
  if (/\b(este|esse|nesse|neste)\s+ano\b/.test(t)) {
    return { ano_ini: anoRef, mes_ini: 1, ano_fim: anoRef, mes_fim: 12, descricao: `ano de ${anoRef}` };
  }
  m = t.match(/\b(20\d\d)\b/);
  if (m) {
    const a = +m[1];
    return { ano_ini: a, mes_ini: 1, ano_fim: a, mes_fim: 12, descricao: `ano de ${a}` };
  }
  return null;
}
const _periodoPadrao = anos => {
  const a = anos.length ? Math.max(...anos) : new Date().getFullYear();
  return { ano_ini: a, mes_ini: 1, ano_fim: a, mes_fim: 12, descricao: `ano de ${a}`, implicito: true };
};
function _listaMeses(per) {
  const out = [];
  let v = per.ano_ini * 12 + per.mes_ini - 1;
  const fim = per.ano_fim * 12 + per.mes_fim - 1;
  while (v <= fim) { out.push([Math.floor(v / 12), (v % 12) + 1]); v++; }
  return out;
}

/* ---------- métricas ---------- */
const _conta = (json, rotulo, sinonimos, fonte) => ({ fonte: fonte || 'json_entradas', chaves: [json], rotulo, sinonimos });
const METRICAS = {
  oferta_missionaria: _conta('Oferta Missionária', 'Oferta Missionária', ['oferta missionaria', 'ofertas missionarias', 'oferta missionaria do culto', 'missionaria']),
  missoes_agregado: { fonte: 'json_entradas', chaves: ['Oferta Missionária', 'Oferta do Culto de Missões', 'Oferta da EBD Missionária', 'Oferta Missionária do Circulo de Oração'], rotulo: 'Ofertas de Missões (todas as contas)', sinonimos: ['ofertas de missoes', 'oferta de missoes', 'arrecadacao de missoes', 'tudo de missoes', 'total de missoes', 'para missoes', 'pra missoes', 'de missoes', 'das missoes', 'da obra missionaria', 'pro missional'] },
  culto_missoes: _conta('Oferta do Culto de Missões', 'Oferta do Culto de Missões', ['oferta do culto de missoes', 'culto de missoes']),
  ebd: _conta('Oferta da EBD', 'Oferta da EBD', ['oferta da ebd', 'oferta ebd', 'ebd']),
  ebd_missionaria: _conta('Oferta da EBD Missionária', 'Oferta da EBD Missionária', ['ebd missionaria', 'oferta da ebd missionaria']),
  umad: _conta('Oferta do Culto da UMAD', 'Oferta do Culto da UMAD', ['oferta da umad', 'culto da umad', 'umad']),
  circulo_oracao: { fonte: 'json_entradas', chaves: ['Oferta do Culto do Circulo de Oração', 'Oferta do Circulo de Oração - Sábado', 'Oferta do Circulo de Oração - 6º Feira'], rotulo: 'Ofertas do Círculo de Oração', sinonimos: ['circulo de oracao', 'oferta do circulo de oracao'] },
  oferta_extra: _conta('Oferta Extra Ordinária', 'Oferta Extra Ordinária', ['oferta extra ordinaria', 'extra ordinaria']),
  dizimos: { fonte: 'coluna', coluna: 'dizimos', rotulo: 'Dízimos', sinonimos: ['dizimos', 'dizimo', 'decimos', 'dizimaram', 'dizimou', 'dizimar'] },
  ofertas: { fonte: 'coluna', coluna: 'ofertas', rotulo: 'Ofertas (total)', sinonimos: ['ofertas', 'oferta', 'total de ofertas', 'ofertaram', 'ofertou', 'ofertar'] },
  entradas: { fonte: 'coluna', coluna: 'total_entradas', rotulo: 'Total de Entradas', sinonimos: ['entradas', 'arrecadado', 'arrecadacao', 'total arrecadado', 'receita', 'receitas', 'faturamento', 'entrou', 'entraram', 'total geral', 'valor total', 'rendeu', 'renderam', 'rendimento', 'arrecadou', 'arrecadaram'] },
  despesas: { fonte: 'coluna', coluna: 'total_despesas', rotulo: 'Total de Despesas', sinonimos: ['despesas', 'despesa', 'gastos', 'gasto', 'saidas', 'saida'] },
  saldo: { fonte: 'coluna', coluna: 'saldo_campo', rotulo: 'Saldo do Campo', sinonimos: ['saldo', 'saldo do campo', 'saldo final'] },
};
const SINONIMOS_ORD = Object.entries(METRICAS)
  .flatMap(([mid, m]) => (m.sinonimos || []).map(s => [s, mid]))
  .sort((a, b) => b[0].length - a[0].length);
const ROTULO_M = { ofertas: 'ofertas', dizimos: 'dízimos', despesas: 'despesas', entradas: 'total de entradas', saldo: 'saldo do campo', oferta_missionaria: 'oferta missionária', ebd: 'oferta da EBD', culto_missoes: 'oferta do culto de missões', missoes_agregado: 'ofertas de missões' };

/* ---------- congregações / conselhos ---------- */
const CONSELHOS = ['Assembleia Geral', 'Conselho 1', 'Conselho 2', 'Conselho 3', 'Conselho 4', 'Conselho 5'];
const ALIAS_CONG = { sede: 'Sede', 'sede central': 'Sede', set: 'Sede', sete: 'Sede', cedi: 'Sede', assembleia: 'Assembleia Geral', 'assembleia geral': 'Assembleia Geral', obreiros: 'Obreiros', filadelfia: 'Filadélfia' };

/* ---------- MAPA_UI — dicionário do app ----------
   Toda tela, aba, relatório e configuração visível no front-end, com os
   nomes que uma pessoa usaria pra falar dela. Serve pra:
   (a) deep-link com aba ('abre o cartão do campo' → Financeiro > Contas do Campo)
   (b) localizar ('onde fica o livro de dizimistas?')
   (c) fallback: não entendeu a pergunta, mas entendeu ONDE você quer ir  */
const MAPA_UI = [
  /* --- módulos --- */
  { mod: 'dashboard', nome: 'Panorama Geral', desc: 'tela inicial — versículo, saudação e resumos do seu perfil',
    chaves: ['panorama', 'panorama geral', 'inicio', 'tela inicial', 'home', 'versiculo', 'versiculo do momento', 'resumo do campo', 'cartao de congregacoes', 'tela principal', 'pagina inicial', 'tela de entrada', 'visao geral', 'o painel', 'painel principal', 'dashboard', 'comeco', 'tela de inicio', 'resumo geral', 'minha tela inicial', 'voltar pro inicio', 'voltar ao inicio', 'pagina do versiculo'] },
  { mod: 'gestao', nome: 'Gestão Unificada', desc: 'cruzamentos, análise do mês e relatórios gerenciais',
    chaves: ['gestao', 'gestao unificada', 'inteligencia financeira', 'gestao financeira', 'administracao', 'gestao do campo', 'area de gestao', 'parte de gestao', 'analise gerencial', 'painel gerencial', 'modulo de gestao', 'gerenciamento', 'administrar', 'gestao da igreja'] },
  { mod: 'financeiro', nome: 'Financeiro & Tesouraria', desc: 'caixa, movimento e prestação de contas',
    chaves: ['financeiro', 'tesouraria', 'caixa da igreja', 'modulo financeiro', 'o caixa', 'parte financeira', 'controle de caixa', 'movimento financeiro', 'financeiro do campo', 'financeiro da igreja', 'o financeiro', 'area financeira', 'setor financeiro', 'caixa do campo', 'dinheiro da igreja', 'fluxo do caixa', 'a tesouraria', 'departamento financeiro'] },
  { mod: 'dizimistas', nome: 'Dizimistas (módulo)', desc: 'rol, frequência, lançamentos e livro de dizimistas',
    chaves: ['modulo de dizimistas', 'modulo dizimistas', 'area de dizimistas', 'tela de dizimistas', 'os dizimistas', 'a tela dos dizimistas', 'parte dos dizimistas', 'controle de dizimistas', 'gestao de dizimistas', 'dizimistas modulo', 'os irmãos dizimistas'] },
  { mod: 'secretaria', nome: 'Secretaria & Espiritual', desc: 'relatório espiritual do campo',
    chaves: ['secretaria', 'relatorio espiritual', 'espiritual', 'batismo', 'batismos', 'batizados', 'relatorio de batismo', 'novos convertidos', 'alunos ebd', 'alunos da ebd', 'alunos de ebd', 'criancas da ebd', 'a secretaria', 'secretaria do campo', 'secretaria da igreja', 'parte espiritual', 'relatorio de membresia', 'membresia', 'atas', 'ata', 'documentos da secretaria', 'cartas de transferencia', 'carta de transferencia', 'certificado de batismo', 'certificados', 'rol de membros', 'estatistica espiritual', 'estatisticas'] },
  { mod: 'missoes', nome: 'Missões', desc: 'hub de missões e pontos de pregação',
    chaves: ['missoes', 'hub de missoes', 'missionario', 'missionarios', 'pontos de pregacao', 'ponto de pregacao', 'evangelismo', 'evangelizacao', 'obra missionaria', 'campanha missionaria', 'area de missoes', 'departamento de missoes', 'pregacao', 'campo missionario', 'frente missionaria'] },
  /* --- missões: abas (missoesAba) --- */
  { mod: 'missoes', aba: 'arrecadacao', nome: 'Arrecadação (Missões)', desc: 'arrecadação missionária por congregação e semana',
    chaves: ['arrecadacao de missoes', 'arrecadacao missionaria', 'arrecadacao das missoes', 'a arrecadacao de missoes', 'mapa missionario'] },
  { mod: 'missoes', aba: 'historico', nome: 'Histórico (Missões)', desc: 'histórico da arrecadação missionária',
    chaves: ['historico de missoes', 'historico missionario', 'historico das missoes', 'o historico de missoes'] },
  { mod: 'missoes', aba: 'metas', nome: 'Metas Anuais (Missões)', desc: 'metas anuais de arrecadação missionária',
    chaves: ['metas anuais', 'metas de missoes', 'metas missionarias', 'meta do ano', 'meta anual', 'as metas', 'meta de missoes', 'metas anuais de missoes'] },
  { mod: 'contabil', nome: 'Módulo Contábil', desc: 'demonstrativos e DRE — administradores',
    chaves: ['contabil', 'contabilidade', 'dre', 'balanco', 'demonstrativo', 'demonstracao do resultado', 'livro caixa', 'razao contabil', 'o contabil', 'a contabilidade', 'parte contabil', 'demonstrativos', 'balancete', 'livro razao', 'razao', 'livro diario', 'escrituracao', 'resultado do exercicio', 'dre do campo'] },
  { mod: 'acessos', nome: 'Acessos & Permissões', desc: 'usuários, permissões e dispositivos autorizados',
    chaves: ['acessos', 'permissoes', 'gestao de usuarios', 'usuarios do sistema', 'lista de usuarios', 'dispositivos autorizados', 'aparelhos conectados', 'controle de acesso', 'matriz de permissoes', 'permissoes de usuario', 'usuarios e senhas', 'cadastro de usuarios', 'quem acessa', 'aparelhos liberados', 'dispositivos', 'liberar acesso', 'bloquear acesso', 'senhas do sistema', 'acesso dos irmaos', 'quem pode acessar'] },
  { mod: 'comunidade', nome: 'Comunidade', desc: 'mural e avisos da comunidade',
    chaves: ['comunidade', 'mural', 'avisos', 'postagens', 'feed', 'a comunidade', 'mural de avisos', 'quadro de avisos', 'recados', 'noticias', 'comunicados', 'publicacoes', 'postar aviso', 'aviso da igreja'] },
  { mod: 'membro_financeiro', nome: 'Meu Financeiro (Portal do Membro)', desc: 'contribuições pessoais do membro logado',
    chaves: ['meu financeiro', 'minhas contribuicoes', 'meus dizimos', 'portal do membro', 'modo membro', 'minhas ofertas', 'minha contribuicao', 'minha area', 'meu perfil financeiro', 'minhas doacoes', 'quanto eu dei', 'quanto eu dizimei', 'meu extrato', 'meu historico'] },
  { mod: 'membro_estudos', nome: 'Estudos (Portal do Membro)', chaves: ['estudos', 'licoes ebd', 'licao', 'licoes', 'estudo biblico', 'estudo', 'licao da ebd', 'licoes da ebd', 'revista da ebd', 'a revista', 'revista', 'estudo da semana', 'estudo da licao', 'comentario da licao', 'licao dominical'], desc: 'lições e estudos do membro' },
  /* --- financeiro: abas (finAba) --- */
  { mod: 'financeiro', aba: 'relatorio', nome: 'Envio de Caixa', desc: 'fechamento e envio do relatório semanal da congregação',
    chaves: ['envio de caixa', 'relatorio de caixa', 'enviar relatorio', 'fechamento semanal', 'prestacao semanal', 'novo relatorio', 'relatorio semanal', 'prestacao de contas semanal', 'enviar caixa', 'fechar a semana', 'fechamento de caixa', 'envio semanal', 'relatorio da congregacao', 'relatorio da semana', 'mandar relatorio', 'fechar caixa', 'envio da congregacao', 'lancar a semana', 'fechamento da congregacao', 'reporte semanal', 'rc', 'o envio', 'envio de relatorio', 'fazer o envio', 'prestar contas', 'prestacao de conta'] },
  { mod: 'financeiro', aba: 'prestacao', nome: 'Conferência de Caixa', desc: 'recebimento central — confere o que cada congregação enviou',
    chaves: ['conferencia de caixa', 'conferencia', 'recebimento de caixa', 'conferir caixa', 'recebidos das congregacoes', 'recebimento central', 'a conferencia', 'conferir semana', 'receber caixa', 'o recebimento', 'fechamento das congregacoes', 'conferencia semanal', 'conferir relatorio', 'receber relatorio', 'receber os relatorios', 'conferir o caixa', 'conferir lancamentos', 'aprovar caixa', 'recebimento da congregacao', 'semana da congregacao', 'o que a congregacao mandou', 'revisar caixa', 'revisar a semana', 'o cadeado', 'bloquear semana', 'desbloquear semana', 'trancar semana', 'abrir semana', 'fechar semana'] },
  { mod: 'financeiro', aba: 'movfin', nome: 'Movimento do Campo', desc: 'grade semanal por congregação',
    chaves: ['movimento do campo', 'grade semanal', 'grade de movimento', 'movimento por congregacao', 'movimento semanal', 'movimento financeiro do campo', 'a grade', 'grade do campo', 'grade das congregacoes', 'movimento geral', 'movimento das congregacoes', 'mapa do movimento', 'quadro de movimento', 'semana por congregacao', 'movimento por semana'] },
  { mod: 'financeiro', aba: 'despesas', nome: 'Contas do Campo', desc: 'contas a pagar, cartão, combustível e extrato de despesas',
    chaves: ['contas do campo', 'despesas do campo', 'despesa do campo', 'contas a pagar', 'programacao de despesas', 'programacao de gastos', 'despesas programadas', 'despesas fixas', 'cartao do campo', 'cartao de credito do campo', 'cartao de credito', 'extrato de despesas', 'contas mensais', 'contas fixas', 'contas para pagar', 'previsao de despesas', 'gastos fixos', 'o cartao', 'fatura do cartao', 'limite do cartao', 'despesa fixa', 'compromissos mensais', 'compromissos do campo', 'o que tem pra pagar', 'o que falta pagar', 'contas do mes', 'gastos do campo', 'programacao do campo', 'contas fixas do campo', 'cartao da igreja'] },
  { mod: 'financeiro', aba: 'prebenda', nome: 'Prebenda Pastoral', desc: 'prebendas dos pastores — acesso restrito',
    chaves: ['prebenda', 'prebenda pastoral', 'salario do pastor', 'prebendas', 'sustento pastoral', 'prebenda do pastor', 'prebenda dos pastores', 'pagamento dos pastores', 'salario pastoral', 'sustento do pastor', 'pagamento do pastor', 'auxilio pastoral', 'honorarios do pastor', 'o que o pastor recebe'] },
  { mod: 'financeiro', aba: 'orcamentos', nome: 'Eventos Diversos', desc: 'orçamentos e eventos do campo com receitas e despesas próprias',
    chaves: ['eventos diversos', 'orcamentos', 'orcamento', 'festividade', 'festividades', 'evento', 'eventos', 'orcamento de evento', 'orcamento do evento', 'orcamento da festa', 'eventos do campo', 'festa', 'festas', 'congresso', 'congressos', 'aniversario da igreja', 'aniversario da congregacao', 'jubileu', 'culto de acao de gracas', 'evento especial', 'caixa de evento', 'caixa do evento', 'receita do evento', 'despesa do evento', 'gastos do evento', 'prestacao do evento', 'congresso ebd', 'festividade da congregacao'] },
  { mod: 'financeiro', aba: 'prestconv', nome: 'Prestação Convencional', desc: 'convencional, missões, S.O.S e auxílio + recibo',
    chaves: ['prestacao convencional', 'convencional', 'prestacao de convencao', 'recibo de convencao', 'sos auxilio', 'repasse convencional', 'a convencional', 'prestacao da convencao', 'relatorio convencional', 'recibo convencional', 'relatorio para convencao', 'envio para convencao', 'mandar pra convencao', 'repasse pra convencao', 'repasses convencionais', 'convencao repasse', 'sos repasse', 'sos 1 por cento', 'auxilio presidencial', '5 por cento', 'fundo convencional', 'prestacao do convencional'] },
  /* --- dizimistas: abas (finAba, módulo dizimistas) --- */
  { mod: 'dizimistas', aba: 'rol', nome: 'Rol de Dizimistas', desc: 'cadastro dos irmãos — conselho, congregação, telefone e espelho de contribuições',
    chaves: ['rol de dizimistas', 'rol', 'cadastro de dizimistas', 'cadastro de irmaos', 'cadastro de membros', 'editar membro', 'telefone do membro', 'espelho de contribuicoes', 'historico de congregacoes', 'ficha do membro', 'o rol', 'rol dos irmaos', 'rol de membros', 'ficha do dizimista', 'dados do membro', 'dados do dizimista', 'cadastrar membro', 'cadastrar dizimista', 'novo membro', 'novo dizimista', 'inativar membro', 'desligar membro', 'mudar membro de congregacao', 'transferir membro', 'endereco do membro', 'zap do membro', 'contato do membro', 'aniversario do membro', 'a ficha', 'ficha cadastral'] },
  { mod: 'dizimistas', aba: 'frequencia', nome: 'Frequência', desc: 'assiduidade — Fiel, Irregular, Novo, Ausente, Nunca contribuiu',
    chaves: ['frequencia', 'assiduidade', 'classificacao de dizimistas', 'fieis e ausentes', 'frequencia dos irmaos', 'frequencia de dizimistas', 'a frequencia', 'quem e fiel', 'fieis', 'irregulares', 'ausentes', 'nunca contribuiu', 'assiduidade dos dizimistas', 'classificacao dos irmaos', 'quem falta', 'faltosos', 'fidelidade'] },
  { mod: 'dizimistas', aba: 'analise', nome: 'Análise por Congregação', desc: 'fotografia dos dizimistas por congregação — mensal ou anual',
    chaves: ['analise por congregacao', 'analise de dizimistas', 'fotografia de dizimistas', 'dizimistas por congregacao', 'analise de congregacao', 'foto dos dizimistas', 'dizimistas de cada congregacao', 'raio x dos dizimistas', 'panorama dos dizimistas'] },
  { mod: 'dizimistas', aba: 'semanal', nome: 'Lançamentos Semanais', desc: 'dízimos e ofertas por irmão e semana — a grade de lançamento',
    chaves: ['lancamentos semanais', 'grade de lancamentos', 'lancar dizimo', 'lanco dizimo', 'lancar um dizimo', 'cadastrar dizimo', 'grade de dizimos', 'lancar oferta', 'lanco oferta', 'fazer lancamento', 'faco lancamento', 'lancar lancamento', 'onde lanco', 'semanal', 'lancamento semanal', 'grade semanal de dizimos', 'a grade de lancamento', 'lancar o dizimo', 'lancar dizimo do irmao', 'lancamento de dizimo', 'dar entrada no dizimo', 'registrar dizimo', 'registrar oferta', 'digitar dizimo', 'digitar oferta', 'planilha de lancamento', 'grade do mes', 'lancamentos do mes', 'lancamento do culto', 'lanco o dizimo', 'lanco o dizimo do irmao', 'lanco o dizimo do irma',
    'lanco a oferta', 'lanco o lancamento', 'lanco dizimo do irmao', 'lanco dizimo do irma',
    'registro o dizimo', 'registro a oferta', 'registro oferta'] },
  { mod: 'dizimistas', aba: 'mapa', nome: 'Mapa de Arrecadação', desc: 'dízimos por congregação e semana (PIX × espécie)',
    chaves: ['mapa de arrecadacao', 'mapa de dizimos', 'arrecadacao por congregacao', 'pix especie por congregacao', 'mapa da arrecadacao', 'arrecadacao semanal', 'pix ou especie', 'dizimo em pix', 'dizimo em especie', 'pix por congregacao', 'mapa semanal'] },
  { mod: 'dizimistas', aba: 'livro', nome: 'Livro de Dizimistas', desc: 'documento oficial mensal/anual exportável em PDF',
    chaves: ['livro de dizimistas', 'livro oficial', 'livro dourado', 'livro de dizimo', 'livro mensal', 'livro anual', 'o livro', 'livro dos dizimistas', 'livro de ouro', 'livro dos irmãos', 'documento oficial dos dizimistas', 'livro do mes', 'imprimir livro', 'livro em pdf'] },
  /* --- gestão: abas (gestaoAba) --- */
  { mod: 'gestao', aba: 'mensal', nome: 'Análise do Mês', desc: 'radiografia de um mês — totais por conta e rankings',
    chaves: ['analise do mes', 'radiografia do mes', 'resumo do mes', 'mes em detalhe', 'analise mensal', 'o mes em detalhe', 'detalhamento do mes', 'foto do mes', 'como foi o mes', 'resultado do mes', 'fechamento do mes', 'totais do mes'] },
  { mod: 'gestao', aba: 'cruzamento', nome: 'Cruzamentos & Gráficos', desc: 'gráficos cruzando período, conselho, congregação e contas',
    chaves: ['cruzamento', 'cruzamentos', 'comparativos graficos', 'grafico gerencial', 'comparativo anual', 'evolucao no tempo', 'graficos', 'grafico', 'os graficos', 'comparativo', 'comparar periodos', 'comparacao grafica', 'cruzamento de dados', 'evolucao grafica', 'tendencia grafica', 'grafico de barras', 'grafico de linhas'] },
  { mod: 'gestao', aba: 'relatorios', nome: 'Relatórios Gerenciais', desc: 'documentos oficiais em PDF do período',
    chaves: ['relatorios gerenciais', 'relatorio gerencial', 'apresentacao executiva', 'relatorios oficiais', 'pdf gerencial', 'os relatorios', 'relatorios do campo', 'documentos gerenciais', 'exportar relatorio', 'relatorio oficial', 'relatorio do mes', 'relatorio do ano', 'imprimir relatorio', 'baixar relatorio', 'relatorio em pdf'] },
  { mod: 'gestao', aba: 'estudo', nome: 'Estudo Financeiro', desc: 'estudo e projeções do campo',
    chaves: ['estudo financeiro', 'estudo do campo', 'projecoes', 'projecao do campo', 'estudo de projecao', 'previsao financeira'] },
  { mod: 'gestao', aba: 'fluxo', nome: 'Fluxo de Caixa', desc: 'fluxo de caixa do campo',
    chaves: ['fluxo de caixa', 'fluxo', 'fluxo financeiro', 'o fluxo', 'fluxo do campo', 'entradas e saidas', 'giro do caixa', 'movimento de caixa', 'fluxo mensal'] },
  { mod: 'gestao', aba: 'usuarios', nome: 'Usuários do Sistema', desc: 'usuários e permissões',
    chaves: ['usuarios gestao', 'lista de usuarios do sistema', 'usuarios do app', 'cadastrar usuario', 'novo usuario', 'permissoes de usuario', 'editar usuario'] },
  { mod: 'gestao', aba: 'dispositivos', nome: 'Dispositivos', desc: 'aparelhos autorizados no sistema',
    chaves: ['dispositivos gestao', 'aparelhos autorizados', 'celulares autorizados', 'aparelhos liberados', 'liberar aparelho', 'autorizar dispositivo', 'autorizar aparelho'] },
  /* --- especiais (fora de mudarVisao) --- */
  { mod: '_perfil', nome: 'Meu Perfil', desc: 'dados da conta e senha',
    chaves: ['meu perfil', 'perfil', 'minha conta', 'meus dados', 'trocar senha', 'mudar senha', 'alterar senha', 'minha senha', 'dados da conta', 'editar perfil', 'trocar meu nome', 'mudar meu nome', 'cpf', 'meu cpf', 'meu cadastro', 'meu usuario', 'sair da conta', 'fazer logout', 'deslogar', 'trocar de usuario', 'minha senha nova', 'esqueci a senha', 'recuperar senha'] },
  { mod: '_tema', nome: 'Tema & Aparência', desc: 'cores, fundo e aparência do app',
    chaves: ['tema', 'aparencia', 'modo escuro', 'modo claro', 'cor do app', 'fundo da tela', 'personalizar', 'mudar tema', 'mudar cor', 'cor de fundo', 'tema escuro', 'tema claro', 'dark mode', 'mudar aparencia', 'cores do app', 'plano de fundo', 'wallpaper', 'mudar o fundo', 'trocar o tema', 'personalizacao'] },
  { mod: '_ajuda', nome: 'Central de Ajuda', desc: 'o "Como usar" de cada tela',
    chaves: ['ajuda', 'central de ajuda', 'como usar', 'tutorial', 'como funciona o app', 'socorro', 'ajuda do app', 'me ajuda', 'preciso de ajuda', 'como funciona', 'instrucoes', 'manual', 'o que faz essa tela', 'como mexer', 'aprender a usar', 'guia', 'guia de uso', 'duvida', 'duvidas'] },
];

const _normChave = k => _norm(k);
function _buscarUI(t) {
  /* índice de n-gramas: chave mais longa que casa como frase inteira */
  return _ngramLookup(t, _IDX_UI);
}
/* Frase que é "só um nome de tela" — sem verbo de consulta ('mapa de arrecadação',
   'metas de missões', 'relatório espiritual de novembro') → navegar, não confundir
   com pergunta de dados ('arrecadação' não pode virar métrica de entradas). */
const _VERBOS_CONSULTA = /\b(quanto|quanto foi|total|media|maior|menor|top|ranking|quem|quais|list\w+|detalh\w+|compar\w*|extrato|saldo|somou|somam|entro\w+|gast\w+|pag\w+|dizim\w*|contribu\w*|arrecadou|arrecadamos|arrecadaram|arrecadado|rend\w*|cresceu|variacao|proporcao|previsao|projeta|media|como|imprim\w+|exporta\w+|gera|gerar|baix\w+|manda|envia|pdf|csv|excel)\b/;
const _STOP_UI = /^(de|do|da|dos|das|o|a|os|as|em|no|na|pra|pro|para|e|um|uma|me|ve|ver|mostr\w*|quero|queria|quer|pode|poderia|favor|pfv|pf|por)$/;
function _uiDominante(t) {
  if (_VERBOS_CONSULTA.test(t)) return null;
  const w = t.split(' ');
  let best = null, bestLen = 0;
  for (let i = 0; i < w.length; i++) {
    let acc = '';
    for (let jGer = i; jGer < Math.min(i + 8, w.length); jGer++) {
      acc = acc ? acc + ' ' + w[jGer] : w[jGer];
      if (jGer - i + 1 > bestLen && _IDX_UI.has(acc)) { best = _IDX_UI.get(acc); bestLen = jGer - i + 1; }
    }
  }
  if (!best) return null;
  const conteudo = w.filter(x => !_STOP_UI.test(x) && !_mesEstrito(x) && !/^\d{4}$/.test(x));
  return bestLen >= Math.max(1, Math.ceil(conteudo.length * 0.6)) ? best : null;
}
const _nomeModulo = mod => ({ dashboard: 'Panorama Geral', gestao: 'Gestão Unificada', financeiro: 'Financeiro & Tesouraria', dizimistas: 'Dizimistas', secretaria: 'Secretaria & Espiritual', missoes: 'Missões', contabil: 'Módulo Contábil', acessos: 'Acessos', comunidade: 'Comunidade', membro_financeiro: 'Portal do Membro', membro_estudos: 'Portal do Membro', _perfil: 'o menu ⚙', _tema: 'o menu ⚙', _ajuda: 'o menu ⚙' }[mod] || mod);

const Catalogo = {
  nomes: [], porChave: {}, ok: false,
  registrar(nome) {
    nome = String(nome || '').trim(); if (!nome) return;
    const ch = _normC(nome); if (!ch || this.porChave[ch]) return;
    this.porChave[ch] = nome;
    this.nomes.push([nome, ch]);
    this.nomes.sort((a, b) => b[1].length - a[1].length);
  },
  async carregar() {
    if (this.ok) return;
    try {
      const r = await api('listar_congregacoes', null, _tk());
      for (const c of (r?.dados || [])) this.registrar(c.nome);
    } catch (e) { /* segue sem catálogo */ }
    this.ok = true;
  },
  localizar(t) {
    const q = _normC(t); if (!q) return null;
    for (const [nome, chave] of this.nomes) if (chave.length >= 4 && q.includes(chave)) return nome;
    for (const [alias, oficial] of Object.entries(ALIAS_CONG)) {
      if (new RegExp('(?<![a-z0-9])' + _norm(alias).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z0-9])').test(t))
        return this.porChave[_normC(oficial)] || oficial;
    }
    const palavras = t.split(' '), chaves = Object.keys(this.porChave);
    let melhor = null, score = 0;
    for (const tam of [3, 2, 1]) {
      for (let i = 0; i + tam <= palavras.length; i++) {
        const g = _normC(palavras.slice(i, i + tam).join(' '));
        if (g.length < 4) continue;
        const p = _closeMatch(g, chaves, g.length >= 7 ? 0.84 : 0.88);
        if (p) { const r = _ratio(g, p); if (r > score) { melhor = this.porChave[p]; score = r; } }
      }
      if (melhor) break;
    }
    return melhor;
  },
};

const _localizarConselho = t => {
  const m = t.match(/\bconselho\s*(\d)\b/);
  if (m) return `Conselho ${m[1]}`;
  if (t.includes('assembleia geral')) return 'Assembleia Geral';
  const q = _normC(t);
  for (const c of CONSELHOS) { const ch = _normC(c); if (ch && q.includes(ch)) return c; }
  return null;
};

const ALIAS_CONTAS = {
  /* água/luz/telefone */
  'conta de agua': 'Água e Esgoto', agua: 'Água e Esgoto', esgoto: 'Água e Esgoto', saneamento: 'Água e Esgoto', encanamento: 'Água e Esgoto',
  'conta de luz': 'Energia', luz: 'Energia', energia: 'Energia', eletricidade: 'Energia', 'energia eletrica': 'Energia', forca: 'Energia',
  telefone: 'Telefone e Internet', internet: 'Telefone e Internet', celular: 'Telefone e Internet', telefonia: 'Telefone e Internet', wifi: 'Telefone e Internet',
  /* locomoção e veículo */
  aluguel: 'Locação de Imóveis', locacao: 'Locação de Imóveis', 'aluguel de imovel': 'Locação de Imóveis', 'aluguel do imovel': 'Locação de Imóveis',
  frete: 'Frete ou Aluguel de Veiculo', 'aluguel de veiculo': 'Frete ou Aluguel de Veiculo', 'aluguel de carro': 'Frete ou Aluguel de Veiculo', 'carro alugado': 'Frete ou Aluguel de Veiculo',
  combustivel: 'Combustivel e Lubrificantes', combustiveis: 'Combustivel e Lubrificantes', gasolina: 'Combustivel e Lubrificantes',
  alcool: 'Combustivel e Lubrificantes', etanol: 'Combustivel e Lubrificantes', diesel: 'Combustivel e Lubrificantes',
  oleo: 'Combustivel e Lubrificantes', lubrificante: 'Combustivel e Lubrificantes', lubrificantes: 'Combustivel e Lubrificantes',
  abastecimento: 'Combustivel e Lubrificantes', abastecer: 'Combustivel e Lubrificantes', 'posto de gasolina': 'Combustivel e Lubrificantes',
  'manutencao de veiculo': 'Manutenção de Veículo', 'manutencao do veiculo': 'Manutenção de Veículo', oficina: 'Manutenção de Veículo',
  pneu: 'Manutenção de Veículo', pneus: 'Manutenção de Veículo', revisao: 'Manutenção de Veículo', 'conserto do carro': 'Manutenção de Veículo',
  passagens: 'Passagens', passagem: 'Passagens', viagem: 'Passagens', viagens: 'Passagens', 'passagem aerea': 'Passagens',
  hospedagem: 'Hospedagem', hotel: 'Hospedagem', pousada: 'Hospedagem', estadia: 'Hospedagem',
  /* materiais */
  'material de limpeza': 'Material de Limpeza', limpeza: 'Material de Limpeza', 'produtos de limpeza': 'Material de Limpeza', sabao: 'Material de Limpeza', desinfetante: 'Material de Limpeza',
  som: 'Material de Som', 'material de som': 'Material de Som', 'equipamento de som': 'Material de Som', 'caixa de som': 'Material de Som',
  instrumento: 'Material de Som', instrumentos: 'Material de Som', 'equipamentos de som': 'Material de Som',
  expediente: 'Material de Expediente', 'material de expediente': 'Material de Expediente', papelaria: 'Material de Expediente', impressao: 'Material de Expediente', xerox: 'Material de Expediente',
  'bens duraveis': 'Materiais de Bens Duráveis ou Utensílios', utensilios: 'Materiais de Bens Duráveis ou Utensílios', moveis: 'Materiais de Bens Duráveis ou Utensílios',
  cadeira: 'Materiais de Bens Duráveis ou Utensílios', cadeiras: 'Materiais de Bens Duráveis ou Utensílios', ventilador: 'Materiais de Bens Duráveis ou Utensílios',
  'ar condicionado': 'Materiais de Bens Duráveis ou Utensílios', bebedouro: 'Materiais de Bens Duráveis ou Utensílios', geladeira: 'Materiais de Bens Duráveis ou Utensílios',
  /* pessoal e tributos */
  'prebenda pastores': 'Prebenda pastores auxiliares', prebenda: 'Prebenda', 'pastores auxiliares': 'Prebenda pastores auxiliares',
  inss: 'INSS, Taxas e Impostos Diversos', imposto: 'INSS, Taxas e Impostos Diversos', impostos: 'INSS, Taxas e Impostos Diversos',
  taxa: 'INSS, Taxas e Impostos Diversos', taxas: 'INSS, Taxas e Impostos Diversos', tributo: 'INSS, Taxas e Impostos Diversos', iptu: 'INSS, Taxas e Impostos Diversos',
  medicacao: 'Medicação', remedio: 'Medicação', remedios: 'Medicação', medicamento: 'Medicação', medicamentos: 'Medicação', farmacia: 'Medicação',
  vestuario: 'Vestuário ou Ornamentação', ornamentacao: 'Vestuário ou Ornamentação', uniforme: 'Vestuário ou Ornamentação', uniformes: 'Vestuário ou Ornamentação', roupas: 'Vestuário ou Ornamentação',
  /* eventos e obra */
  alimentacao: 'Alimentação para Eventos', 'alimentacao para eventos': 'Alimentação para Eventos', refeicao: 'Alimentação para Eventos', refeicoes: 'Alimentação para Eventos', comida: 'Alimentação para Eventos',
  lanche: 'Lanche EBD ou Santa Ceia', lanches: 'Lanche EBD ou Santa Ceia', ceia: 'Lanche EBD ou Santa Ceia', 'santa ceia': 'Lanche EBD ou Santa Ceia',
  divulgacao: 'Divulgação de Eventos, Propaganda e Rádio', propaganda: 'Divulgação de Eventos, Propaganda e Rádio', radio: 'Divulgação de Eventos, Propaganda e Rádio',
  anuncio: 'Divulgação de Eventos, Propaganda e Rádio', banner: 'Divulgação de Eventos, Propaganda e Rádio', panfleto: 'Divulgação de Eventos, Propaganda e Rádio', panfletos: 'Divulgação de Eventos, Propaganda e Rádio',
  construcao: 'Construção, Reforma ou Ampliação', reforma: 'Construção, Reforma ou Ampliação', ampliacao: 'Construção, Reforma ou Ampliação',
  obra: 'Construção, Reforma ou Ampliação', obras: 'Construção, Reforma ou Ampliação', pedreiro: 'Construção, Reforma ou Ampliação', 'material de construcao': 'Construção, Reforma ou Ampliação',
  imovel: 'Aquisição de Imoveis', imoveis: 'Aquisição de Imoveis', 'aquisicao de imovel': 'Aquisição de Imoveis', 'compra de imovel': 'Aquisição de Imoveis', terreno: 'Aquisição de Imoveis',
  /* sociais e repasses */
  'atendimento social': 'Atendimento Social', 'cesta basica': 'Atendimento Social', assistencia: 'Atendimento Social', 'acao social': 'Atendimento Social',
  'auxilio presidencial': 'Auxílio Presidencial 5%', presidencial: 'Auxílio Presidencial 5%',
  'auxilio lideres': 'Auxílio lideres de Congregação', 'auxilio lider': 'Auxílio lideres de Congregação', 'lideres de congregacao': 'Auxílio lideres de Congregação',
  'fundo convencional': 'Fundo Convencional', convencional: 'Fundo Convencional',
  presentes: 'Presentes', presente: 'Presentes', lembranca: 'Presentes', lembrancinhas: 'Presentes', brinde: 'Presentes', brindes: 'Presentes',
  'repasse de missoes': 'Repasse da Oferta de Missões', 'repasse missoes': 'Repasse da Oferta de Missões',
  'repassado pra missoes': 'Repasse da Oferta de Missões', 'repassado para missoes': 'Repasse da Oferta de Missões',
  'repasse pra missoes': 'Repasse da Oferta de Missões', 'repasse para missoes': 'Repasse da Oferta de Missões',
  'repassado pra convencao': 'Fundo Convencional', 'repassado para convencao': 'Fundo Convencional',
  'repasse pra convencao': 'Fundo Convencional', 'repasse para convencao': 'Fundo Convencional',
  'sos baixo rio branco': 'S.O.S Baixo Rio Branco 1%', 'baixo rio branco': 'S.O.S Baixo Rio Branco 1%',
};

/* ============ DICIONÁRIO SIA — correlações do app ============
   Vocabulário expandido da rotina do campo. Organização:

   DIC_CONTAS    — por conta canônica:
                   termos = palavras/frases seguras que casam sozinhas
                   ctx    = termos ambíguos que SÓ casam com contexto
                            ("força" não casa, "conta de força" casa)
   DIC_CTX_CONTA — padrões de contexto aplicados a cada termo ambíguo
                   ("conta de X", "gasto com X", "pagamento de X"…)
   DIC_METRICAS  — sinônimos extras das métricas do movimento
   DIC_CONG      — apelidos de congregações além do catálogo do banco
   O gerador multiplica termo × padrão → milhares de formas de fala
   cobertas sem manutenção manual. Lookup por índice de n-gramas. */

const DIC_CTX_CONTA = [
  'conta de', 'conta do', 'conta da', 'contas de', 'gasto com', 'gasto de',
  'gasto em', 'gastos com', 'despesa de', 'despesa com', 'despesas com',
  'pagamento de', 'pagamento do', 'pagamento da', 'valor de', 'valor do',
  'valor da', 'total de', 'quanto de', 'quanto foi de', 'quanto foi o',
  'quanto foi a', 'fatura de', 'fatura do', 'fatura da', 'boleto de',
  'boleto do', 'boleto da', 'referente a', 'referente ao', 'custo de',
  'custo com', 'lancamento de', 'lancamento do', 'saida de', 'saida com',
];

const DIC_CONTAS = [
  /* utilidades */
  { chave: 'Água e Esgoto', termos: [
    'sabesp', 'companhia de saneamento', 'companhia de agua', 'concessionaria de agua',
    'tarifa de agua', 'consumo de agua', 'hidrometro', 'fatura de agua', 'boleto de agua',
    'agua da igreja', 'agua do templo', 'conta da agua'] },
  { chave: 'Energia', termos: [
    'cpfl', 'energisa', 'equatorial', 'enel', 'companhia de energia', 'concessionaria de energia',
    'fatura de luz', 'boleto de luz', 'tarifa de energia', 'consumo de energia', 'consumo de luz',
    'medidor de luz', 'relogio de luz', 'kwh', 'luz da igreja', 'luz do templo', 'energia da igreja',
    'energia do templo', 'conta da luz', 'conta da energia', 'energia eletrica da igreja'],
    ctx: ['forca', 'voltagem', 'eletricidade', 'eletrica', 'eletrico', 'iluminacao externa'] },
  { chave: 'Telefone e Internet', termos: [
    'vivo', 'claro', 'tim', 'oi fibra', 'plano de celular', 'recarga de celular', 'recarga',
    'linha telefonica', 'plano de internet', 'fibra otica', 'provedor de internet',
    'fatura do telefone', 'conta do telefone', 'internet da igreja', 'internet do templo',
    'dados moveis', 'pacote de dados', 'banda larga'],
    ctx: ['sinal', 'ligacao', 'ligacoes', 'minutos'] },

  /* veículos e viagem */
  { chave: 'Locação de Imóveis', termos: [
    'aluguel do templo', 'aluguel da igreja', 'aluguel do salao', 'aluguel da casa',
    'aluguel do ponto', 'locacao do imovel', 'locacao do templo', 'mensalidade do aluguel',
    'aluguel mensal', 'aluguel do salao de festas'],
    ctx: ['locacao', 'inquilino', 'locatario', 'locador'] },
  { chave: 'Combustivel e Lubrificantes', termos: [
    'posto de combustivel', 'posto', 'abastecer o carro', 'abastecimento do veiculo',
    'encher o tanque', 'tanque cheio', 'litro de gasolina', 'gasolina aditivada',
    'gasolina comum', 'gasolina do carro', 'gasolina do pastor', 'combustivel do carro',
    'combustivel do veiculo', 'oleo diesel', 'diesel s10', 'sv10'],
    ctx: ['tanque', 'abastecimento', 'abastecer', 'litros de gasolina'] },
  { chave: 'Manutenção de Veículo', termos: [
    'troca de oleo', 'filtro de oleo', 'filtro de ar', 'alinhamento', 'balanceamento',
    'freio do carro', 'pastilha de freio', 'correia dentada', 'bateria do carro',
    'mecanico', 'servico de mecanica', 'funilaria', 'pintura do carro', 'borracharia',
    'mecanica', 'revisao do carro', 'revisao do veiculo', 'servico do carro',
    'conserto do carro', 'reparo do carro', 'reparo do veiculo', 'moto',
    'manutencao da moto', 'oleo de moto'],
    ctx: ['manutencao do carro', 'conserto do veiculo', 'reparo', 'mecanico', 'oficina mecanica'] },
  { chave: 'Passagens', termos: [
    'passagem de onibus', 'passagem de aviao', 'bilhete', 'bilhete aereo', 'rodoviaria',
    'passagem rodoviaria', 'uber', 'taxi', 'aplicativo de transporte', '99 app',
    'tarifa de transporte', 'conducao', 'vale transporte', 'passagem de barco', 'barca',
    'lancha', 'voos', 'voo', 'passagem aerea de ida'],
    ctx: ['ida e volta', 'trecho', 'balsa'] },
  { chave: 'Hospedagem', termos: [
    'hotelaria', 'pernoite', 'diaria de hotel', 'diaria', 'airbnb', 'albergue', 'acomodacao',
    'hospedaria', 'quarto de hotel', 'casa de hospedagem', 'pensionato'],
    ctx: ['pernoitar', 'hospedar'] },

  /* materiais */
  { chave: 'Material de Limpeza', termos: [
    'agua sanitaria', 'sabao em po', 'detergente', 'amaciante', 'alcool em gel', 'alcool 70',
    'desinfetante', 'vassoura', 'rodo', 'pano de chao', 'esponja', 'luva de limpeza',
    'saco de lixo', 'lixeira', 'inseticida', 'cloro', 'hipoclorito', 'limpador', 'multiuso',
    'sapolio', 'limpa vidro', 'lustra moveis', 'cera', 'palha de aco', 'bombril',
    'balde', 'mop', 'produtos de limpeza', 'material limpeza', 'artigos de limpeza'],
    ctx: ['limpeza do templo', 'faxina', 'higiene'] },
  { chave: 'Material de Som', termos: [
    'mesa de som', 'amplificador', 'microfone', 'microfone sem fio', 'cabo p10', 'cabo xlr',
    'pedestal de microfone', 'retorno', 'monitor de retorno', 'violao', 'teclado',
    'guitarra', 'baixo', 'contra baixo', 'bateria musical', 'cavaco', 'cavaquinho',
    'pandeiro', 'tamborim', 'orgao', 'acordeon', 'sanfona', 'saxofone', 'flauta',
    'violino', 'berimbau', 'potencia', 'cabeçote', 'cabecote', 'caixa acustica', 'falante',
    'driver', 'twitter', 'corneta', 'equalizador', 'interface de audio', 'fone de ouvido',
    'sistema de som', 'sonorizacao', 'sonoplastia', 'mixer', 'cabo de audio',
    'fonte do teclado', 'capa do teclado', 'estante de partitura', 'reparo de instrumento',
    'conserto de instrumento', 'afinacao', 'corda de violao', 'cordas', 'palheta',
    'instrumento musical', 'instrumentos musicais', 'equipamento de audio'],
    ctx: ['som', 'audio', 'pa', 'amplificacao'] },
  { chave: 'Material de Expediente', termos: [
    'papel a4', 'papel sulfite', 'resma', 'resma de papel', 'caneta', 'lapis', 'borracha',
    'apontador', 'grampeador', 'grampo', 'clipe', 'clipes', 'envelope', 'pasta', 'arquivo',
    'fichario', 'caderno', 'agenda', 'bloco de notas', 'toner', 'cartucho de impressora',
    'tinta de impressora', 'impressora', 'computador', 'notebook', 'carimbo', 'tesoura',
    'regua', 'corretivo', 'fita adesiva', 'durex', 'cola', 'marca texto', 'pincel de quadro',
    'quadro branco', 'flip chart', 'copia', 'xerox', 'digitalizacao', 'scanner', 'papelaria',
    'material de escritorio', 'material de secretaria', 'suprimentos de escritorio'],
    ctx: ['expediente', 'escritorio', 'secretaria material', 'impressao de papel'] },
  { chave: 'Materiais de Bens Duráveis ou Utensílios', termos: [
    'cadeira de plastico', 'mesa', 'banco', 'ventilador de teto', 'ventilador de parede',
    'split', 'bebedouro', 'geladeira', 'freezer', 'purificador', 'filtro de agua',
    'liquidificador', 'fogao', 'microondas', 'sofa', 'estante', 'armario', 'guarda roupas',
    'cortina', 'tapete', 'cama', 'beliche', 'espelho', 'lampada', 'lampadas', 'refletor',
    'luminaria', 'chuveiro', 'torneira', 'vaso sanitario', 'privada', 'pia', 'tanque de lavar',
    'portao', 'porta', 'janela', 'fechadura', 'cadeado', 'tranca', 'extintor',
    'extintor de incendio', 'cadeira plastica', 'mesas', 'moveis do templo', 'utensilio',
    'utensilios', 'eletrodomestico', 'eletrodomesticos'],
    ctx: ['mobilia', 'mobiliario', 'patrimonio movel'] },

  /* pessoal e tributos */
  { chave: 'Prebenda pastores auxiliares', termos: [
    'prebenda dos auxiliares', 'sustento dos auxiliares', 'pagamento dos pastores auxiliares',
    'prebenda auxiliar'] },
  { chave: 'Prebenda', termos: [
    'sustento do pastor', 'salario pastoral', 'auxilio pastoral', 'honorarios pastorais',
    'prebenda do pastor', 'pagamento do pastor', 'que o pastor recebe', 'salario do pastor',
    'sustento pastoral', 'prebenda pastoral'],
    ctx: ['sustento', 'honorario', 'honorarios'] },
  { chave: 'INSS, Taxas e Impostos Diversos', termos: [
    'iptu', 'ipva', 'licenciamento', 'dpvat', 'multa', 'multa de transito', 'multa transito',
    'licenca', 'alvara', 'certidao', 'cartorio', 'despachante', 'taxa de licenciamento',
    'imposto de renda', 'simples nacional', 'das', 'gps', 'fgts', 'contribuicao sindical',
    'documento do carro', 'documentacao', 'tributos', 'imposto municipal', 'imposto estadual'],
    ctx: ['imposto', 'taxa', 'tributo', 'taxas'] },
  { chave: 'Medicação', termos: [
    'farmacia', 'remedio', 'medicamento', 'dipirona', 'paracetamol', 'antibiotico',
    'vitamina', 'colirio', 'xarope', 'analgesico', 'antiinflamatorio', 'insulina',
    'remedio de pressao', 'kit medico', 'curativo', 'bandagem', 'gaze', 'esparadrapo',
    'termometro', 'medicamentos', 'remedios'],
    ctx: ['farmaceutico', 'drogaria'] },
  { chave: 'Vestuário ou Ornamentação', termos: [
    'uniforme do grupo', 'camiseta', 'camisa', 'abada', 'colete', 'terno', 'vestido',
    'gravata', 'ornamentacao do templo', 'flores', 'arranjo de flores', 'decoracao',
    'enfeite', 'enfeites', 'tapete do altar', 'cortina do altar', 'pano do altar',
    'paramentacao', 'bordado', 'estola', 'roupa de trabalho', 'roupas do grupo',
    'ornamentacao da igreja'],
    ctx: ['vestimenta', 'aderecos', 'enfeitar'] },

  /* eventos e alimentação */
  { chave: 'Alimentação para Eventos', termos: [
    'churrasco', 'carne', 'linguica', 'frango', 'arroz', 'feijao', 'farofa', 'vinagrete',
    'salada', 'refrigerante', 'refri', 'coca', 'guarana', 'suco', 'agua mineral',
    'lanche coletivo', 'jantar do evento', 'almoco', 'cafe da manha', 'cafezinho', 'bolo',
    'doces', 'salgados', 'coxinha', 'pastel', 'esfiha', 'hot dog', 'cachorro quente',
    'pipoca', 'churros', 'caldo', 'sopa', 'janta', 'mercado', 'mercadinho', 'atacadao',
    'compras do evento', 'mercearia', 'mantimentos', 'provisao', 'provisoes',
    'alimentacao do evento', 'comida do evento', 'comidas', 'vigilia alimentacao'],
    ctx: ['alimentacao', 'refeicao do evento', 'rango', 'comes e bebes'] },
  { chave: 'Lanche EBD ou Santa Ceia', termos: [
    'lanche da ebd', 'lanche da crianca', 'lanche das criancas', 'merenda', 'lanche dos alunos',
    'suco para ebd', 'biscoito', 'bolacha', 'salgadinho', 'fruta', 'frutas', 'suco em po',
    'tang', 'paozinho', 'pao', 'manteiga', 'margarina', 'mortadela', 'presunto', 'queijo',
    'leite', 'achocolatado', 'nescau', 'toddy', 'vinho da ceia', 'suco de uva',
    'pao da ceia', 'elementos da ceia', 'lanche ebd'],
    ctx: ['merenda escolar', 'ceia', 'lanche dominical'] },
  { chave: 'Divulgação de Eventos, Propaganda e Rádio', termos: [
    'cartaz', 'folder', 'folheto', 'convite', 'convites', 'impressao de banner', 'faixa',
    'faixa de divulgacao', 'outdoor', 'placa', 'adesivo', 'carro de som', 'locucao',
    'spot de radio', 'radio comunitaria', 'marketing', 'midia', 'design', 'artes graficas',
    'grafica', 'impressao de convites', 'panfletagem', 'divulgacao do evento',
    'publicidade', 'propaganda do evento'],
    ctx: ['divulgacao', 'promocao', 'anunciar'] },

  /* obra e patrimônio */
  { chave: 'Construção, Reforma ou Ampliação', termos: [
    'cimento', 'areia', 'brita', 'tijolo', 'bloco', 'tijolo de vedacao', 'concreto',
    'vergalhao', 'ferro', 'aco', 'telha', 'telhas', 'madeira', 'viga', 'vigas', 'coluna',
    'laje', 'argamassa', 'cal', 'tinta', 'tinta latex', 'pintura', 'pintor', 'pedreiro',
    'servente', 'meio oficial', 'eletricista', 'hidraulica', 'encanador', 'esquadria',
    'vidro', 'vidracaria', 'chaveiro', 'impermeabilizante', 'manta asfaltica', 'reboco',
    'contrapiso', 'piso', 'ceramica', 'porcelanato', 'revestimento', 'massa corrida',
    'gesso', 'drywall', 'forro', 'forro de pvc', 'fiacao', 'fio', 'cabo eletrico',
    'disjuntor', 'tomada', 'interruptor', 'cano', 'joelho', 'conexao', 'registro',
    'ralo', 'caixa de gordura', 'fossa', 'muro', 'cerca', 'portao de ferro', 'serralheria',
    'solda', 'telhado', 'estrutura', 'obra do templo', 'reforma do templo',
    'ampliacao do templo', 'construcao do templo', 'obra da igreja', 'reforma da igreja',
    'obra da congregacao', 'material de obra', 'mao de obra', 'empreiteiro', 'arquiteto',
    'engenheiro', 'projeto da obra', 'material de construcao'],
    ctx: ['obra', 'construcao', 'reforma', 'ampliacao', 'edificacao'] },
  { chave: 'Aquisição de Imoveis', termos: [
    'compra de terreno', 'escritura', 'registro de imovel', 'escritura publica',
    'emolumentos', 'sinal do terreno', 'entrada do terreno', 'parcela do terreno',
    'financiamento', 'financiamento do imovel', 'prestacao do imovel',
    'prestacao do terreno', 'compra do imovel', 'aquisicao do terreno', 'lote',
    'terreno da igreja', 'imovel da igreja'],
    ctx: ['aquisicao', 'compra do terreno'] },

  /* sociais, repasses e contribuições institucionais */
  { chave: 'Atendimento Social', termos: [
    'cesta', 'cestas', 'cesta de alimentos', 'doacao de cestas', 'auxilio social',
    'assistencia social', 'acao social', 'projeto social', 'creche', 'abrigo',
    'misericordia', 'obras sociais', 'agasalho', 'doacao de roupas', 'sopa dos pobres',
    'marmita', 'marmitas', 'cesta do mes', 'cestas basicas'],
    ctx: ['atendimento', 'social'] },
  { chave: 'Auxílio Presidencial 5%', termos: [
    'auxilio do presidente', 'taxa presidencial', 'contribuicao presidencial',
    '5 por cento', 'cinco por cento', 'auxilio presidencia'],
    ctx: ['presidencial', 'presidencia'] },
  { chave: 'Auxílio lideres de Congregação', termos: [
    'auxilio dos lideres', 'ajuda aos lideres', 'sustento dos lideres',
    'lider de congregacao', 'lideres de congregacao', 'auxilio do lider',
    'ajuda ao lider', 'auxilio lideranca'],
    ctx: ['lideranca', 'lider'] },
  { chave: 'Fundo Convencional', termos: [
    'convencao', 'campanha convencional', 'contribuicao a convencao', 'oferta convencional',
    'taxa convencional', 'fundo da convencao', 'repasse a convencao',
    'repasse convencional', 'contribuicao convencional'],
    ctx: ['convencional'] },
  { chave: 'Repasse da Oferta de Missões', termos: [
    'repasse missionario', 'repasse de missoes', 'repasse para obra missionaria',
    'envio de missoes', 'enviado para missoes', 'repassado a missoes',
    'repasse das missoes', 'missao repasse'],
    ctx: ['repasse missoes', 'missoes repasse'] },
  { chave: 'S.O.S Baixo Rio Branco 1%', termos: [
    'sos', 's o s', 'sos rio branco', 'repasse sos', 'contribuicao sos',
    'sos baixo rio', '1 por cento', 'um por cento'],
    ctx: ['sos 1', 'sos auxilio'] },
  { chave: 'Presentes', termos: [
    'lembrancinha', 'lembrancinha de natal', 'brinde', 'mimo', 'kit de presente',
    'homenagem', 'placa de homenagem', 'trofeu', 'medalha', 'floricultura', 'buque',
    'presente de natal', 'presente de aniversario'],
    ctx: ['presentinho', 'agrado'] },
];

/* termos seguros casam sozinhos; termos ambíguos só com padrão de contexto */
for (const g of DIC_CONTAS) {
  for (const termo of (g.termos || [])) {
    const a = _norm(termo);
    if (a && !ALIAS_CONTAS[a]) ALIAS_CONTAS[a] = g.chave;
  }
  for (const termo of (g.ctx || [])) {
    const base = _norm(termo);
    if (!base) continue;
    for (const p of DIC_CTX_CONTA) {
      const a = _norm(p + ' ' + base);
      if (!ALIAS_CONTAS[a]) ALIAS_CONTAS[a] = g.chave;
    }
  }
}

/* sinônimos extras das métricas — fala real do dia a dia */
const DIC_METRICAS = {
  dizimos: ['o dizimo', 'dizimo dos irmaos', 'o que dizimaram', 'o que foi dizimado',
    'dinheiro do dizimo', '10 por cento', 'a decima parte', 'decima parte', 'dizimo do povo',
    'dizimo do mes', 'dizimo da semana', 'total de dizimos', 'quanto de dizimo'],
  ofertas: ['as ofertas', 'oferta alcada', 'oferta alcada', 'o que ofertaram', 'coleta',
    'coletas', 'levantamento de oferta', 'oferta do culto', 'oferta dos cultos',
    'oferta do mes', 'oferta da semana', 'total de ofertas', 'quanto de oferta',
    'oferta geral', 'ofertas do culto'],
  entradas: ['o que entrou', 'o que arrecadamos', 'receita do campo', 'quanto entrou',
    'o que veio', 'quanto veio', 'quanto recebemos', 'arrecadacao do mes',
    'arrecadacao da semana', 'arrecadacao do culto', 'arrecadacao dos cultos',
    'entradas do mes', 'entradas da semana', 'quanto arrecadou', 'quanto arrecadamos',
    'total arrecadado', 'arrecadado no mes', 'arrecadado na semana', 'receita total',
    'faturamento do mes', 'o que a igreja arrecadou', 'quanto a igreja arrecadou',
    'valor arrecadado', 'dinheiro que entrou', 'movimento de entrada'],
  despesas: ['o que saiu', 'o que gastamos', 'quanto gastamos', 'quanto foi de despesa',
    'contas pagas', 'o que pagamos', 'quanto pagamos', 'debitos', 'pagamentos',
    'gastos do mes', 'gastos da semana', 'despesas do mes', 'despesas da semana',
    'quanto a igreja gastou', 'o que a igreja gastou', 'quanto saiu', 'valor gasto',
    'dinheiro que saiu', 'movimento de saida', 'custo do mes', 'custos'],
  saldo: ['o que sobrou', 'quanto sobrou', 'caixa atual', 'o que ficou', 'quanto temos',
    'quanto tem em caixa', 'posicao do caixa', 'dinheiro em caixa', 'o que tem no caixa',
    'saldo atual', 'saldo do mes', 'saldo da semana', 'saldo em caixa', 'caixa do campo',
    'quanto a igreja tem', 'dinheiro que sobrou', 'reserva', 'reserva do campo'],
  oferta_missionaria: ['missionaria', 'oferta pra missoes', 'oferta para missoes',
    'oferta dos missionarios', 'oferta dos missionario', 'oferta missionaria do culto',
    'arrecadacao missionaria'],
  missoes_agregado: ['arrecadacao de missoes', 'total de missoes', 'tudo de missoes',
    'missoes total', 'ofertas de missoes', 'oferta de missoes'],
  ebd: ['escola biblica', 'escola dominical', 'oferta da escola', 'oferta ebd', 'ebd'],
  circulo_oracao: ['circulo', 'culto do circulo', 'oferta do circulo', 'co'],
  umad: ['umadebrad', 'mocidade', 'culto da mocidade', 'oferta da mocidade', 'culto umad'],
};

for (const [mid, lista] of Object.entries(DIC_METRICAS)) {
  if (METRICAS[mid]) METRICAS[mid].sinonimos = [...new Set([...(METRICAS[mid].sinonimos || []), ...lista])];
}

/* apelidos de congregações além do catálogo dinâmico */
Object.assign(ALIAS_CONG, {
  matriz: 'Sede', 'igreja matriz': 'Sede', 'templo central': 'Sede', 'a sede': 'Sede',
  'sede do campo': 'Sede', 'central': 'Sede', 'templo da sede': 'Sede',
  'assembleia geral': 'Assembleia Geral', 'assembleia': 'Assembleia Geral',
});

/* ============ índices de n-gramas — lookup O(1) ============ */
const _IDX_CONTAS = new Map();
const _IDX_METRICAS = new Map();
const _IDX_UI = new Map();
const _idxAdd = (map, alias, val) => { const n = _norm(alias); if (n && !map.has(n)) map.set(n, val); };

function _ngramLookup(t, mapa) {
  /* retorna o valor do alias mais longo que casa como frase inteira no texto */
  const w = t.split(' ');
  let best = null, bestLen = 0;
  for (let i = 0; i < w.length; i++) {
    let acc = '';
    for (let j = i; j < Math.min(i + 8, w.length); j++) {
      acc = acc ? acc + ' ' + w[j] : w[j];
      if (j - i + 1 > bestLen && mapa.has(acc)) { best = mapa.get(acc); bestLen = j - i + 1; }
    }
  }
  return best;
}

function _reconstruirIndices() {
  /* repovoa SINONIMOS_ORD in-place (sinônimos gerados pelo DIC_METRICAS) */
  SINONIMOS_ORD.length = 0;
  SINONIMOS_ORD.push(...Object.entries(METRICAS)
    .flatMap(([mid, m]) => (m.sinonimos || []).map(s => [s, mid]))
    .sort((a, b) => b[0].length - a[0].length));
  _IDX_CONTAS.clear(); _IDX_METRICAS.clear(); _IDX_UI.clear();
  for (const [a, c] of Object.entries(ALIAS_CONTAS)) _idxAdd(_IDX_CONTAS, a, c);
  for (const [s, m] of SINONIMOS_ORD) _idxAdd(_IDX_METRICAS, s, m);
  for (const e of MAPA_UI) for (const k of (e.chaves || [])) _idxAdd(_IDX_UI, k, e);
}
_reconstruirIndices();

/* catálogo de contas descoberto nos JSONs baixados (vai enchendo a cada fetch) */
const CATALOG_CONTAS = {}; // norm -> {chave, fonte}
function _absorverContas(rows) {
  for (const r of rows) {
    for (const [campo, fonte] of [['detalhes_entradas', 'entradas'], ['detalhes_saidas_repasses', 'saidas'], ['detalhes_despesas_operacionais', 'saidas']]) {
      const d = _parseJson(r[campo]);
      for (const k of Object.keys(d)) {
        const nk = _norm(k);
        if (nk && !CATALOG_CONTAS[nk]) {
          CATALOG_CONTAS[nk] = { chave: k, fonte };
          if (!_IDX_CONTAS.has(nk)) _IDX_CONTAS.set(nk, k);
        }
      }
    }
  }
}
function _localizarContaLivre(t) {
  /* índice de n-gramas: cobre ALIAS_CONTAS (milhares de formas geradas)
     + catálogo dinâmico com match de frase mais longa — O(1) por termo */
  const hit = _ngramLookup(t, _IDX_CONTAS);
  if (hit) {
    const cat = CATALOG_CONTAS[_norm(hit)];
    return { chave: hit, rotulo: hit, fonte: cat ? cat.fonte : 'saidas' };
  }
  for (const nk of Object.keys(CATALOG_CONTAS).sort((a, b) => b.length - a.length)) {
    if ((nk.length >= 5 && t.replace(/\s/g, '').includes(nk)) ||
        new RegExp('(?<![a-z0-9])' + nk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z0-9])').test(t)) {
      const c = CATALOG_CONTAS[nk];
      return { chave: c.chave, rotulo: c.chave, fonte: c.fonte };
    }
  }
  const m = t.match(/\b(?:conta|despesa|gasto|pagamento|valor)\s+(?:de|da|do|com|para)\s+([a-z ]{2,30}?)(?:\s+(?:em|de|da|do|no|na|para|por|congregac|mes|ano|a)\b|\s*$)/);
  if (m) {
    const cand = _norm(m[1]);
    if (cand.length >= 3) {
      const p = _closeMatch(cand.replace(/\s/g, ''), Object.keys(CATALOG_CONTAS), 0.72) ||
                _closeMatch(cand, Object.keys(CATALOG_CONTAS), 0.72);
      if (p) { const c = CATALOG_CONTAS[p]; return { chave: c.chave, rotulo: c.chave, fonte: c.fonte }; }
    }
  }
  return null;
}

function _metricaFuzzy(t) {
  let melhor = null, score = 0;
  const palavras = t.split(' ');
  for (const [sin, mid] of SINONIMOS_ORD) {
    const sw = sin.split(' ');
    for (let tam = Math.min(sw.length, 3); tam >= 1; tam--) {
      for (let i = 0; i + tam <= palavras.length; i++) {
        const g = palavras.slice(i, i + tam).join(' ');
        if (g.length < 4) continue;
        const r = _ratio(g, sin);
        if (r >= 0.80 && r > score) { melhor = mid; score = r; }
      }
    }
  }
  return melhor;
}

/* ---------- NLU ---------- */
const PALAVRAS_CONVERSA = new Set(('oi ola ei e ai hey hello hi opa alo bom boa dia dias tarde noite tudo bem beleza blz como vai voce vc esta por aqui obrigado obrigada valeu thanks tchau adeus ate mais flw ok legal show otimo certo entendi hmm hum uhum que tal so soando eae eai fala salve firmeza suave tranquilo de boa top perfeito maravilha amem gloria paz joia massa irado animal certinho combinado fechou show de bola otima otimo bom trabalho grato grata agradeco deus abencoe maranata comigo tambem contigo idem verdade certeza isso mesmo exato exatamente belezinha so alegria que bom alegria benção bencao deus e fiel graças gracas sia assistente').split(' '));

/* palavras que indicam despedida ou agradecimento — subtipo da saudação */
const PALAVRAS_AGRADECIMENTO = new Set('obrigado obrigada valeu thanks grato grata agradeco amem gloria deus abencoe show perfeito otimo maravilha'.split(' '));
const PALAVRAS_DESPEDIDA = new Set('tchau adeus flw falou fui ate mais ate logo ate breve xau bjo beijo abraco'.split(' '));

/* tira a 'embalagem' social do começo da frase — 'por favor verifica pra mim X' → 'X' */
const RE_PREFIXO = /^(?:por favor|sera que|me faz o favor de|faz o favor(?:\s+de)?|voce pode|pode me|consegue me|quero saber|gostaria de saber|queria saber|preciso saber|me ajuda(?:\s+com)?|veja|ve|olha|verifica(?:\s+pra mim)?|verifica ai|confere(?:\s+pra mim)?|confere ai|checa(?:\s+ai)?|procura(?:\s+pra mim)?|pesquisa(?:\s+pra mim)?|consulta|me diz|me diga|me fala|me mostra|me conta|me traz|me de|me da|sabe me dizer|sabe dizer|me informa|queria ver|quero ver|da pra ver|tem como ver|pode ver|pode conferir|da uma olhada|joga ai|manda ai|traz ai|puxa ai|cata ai|abre ai|fala ai|ve ai|sabe quanto|sabe como|tu sabe|voce sabe|vc sabe|me explica|explica|so pra saber|pergunta:|rapidinho|favor verificar|favor conferir|saber|desejo saber|preciso ver|me responde|responde ai|manda ver|bora ver|vamos ver|e ai|ai|tal|entao|bora|vamos la|xereta|psiu)\s+/;
const RE_SUFIXO = /(?:\s+(?:ai|por favor|pra mim|por gentileza|tal|valeu|obrigad[oa]|ok|beleza|pfv|pf|favor|porfa|por favo+))+\s*$/;
const _limparPrefixos = t => { let out = t; for (let i = 0; i < 2; i++) { out = out.replace(RE_PREFIXO, '').replace(RE_SUFIXO, ''); } return out.trim(); };

/* ---- correção fuzzy de digitação ----
   Usuário digita rápido no celular: 'dizimo', 'disimo', 'novembor', 'ofeta'.
   O parser usa regex exatas — um erro de letra quebrava tudo. Aqui corrigimos
   tokens desconhecidos contra o vocabulário do domínio (cutoff alto, e nunca
   mexemos em números nem em tokens curtos). */
const VOCAB_FUZZY = (
  'dizimo dizimos dizimista dizimistas oferta ofertas missionaria extraordinaria ordinaria entrada entradas saida saidas despesa despesas saldo extrato total media maior menor ranking quem quando quanto janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro semana mes ano hoje ontem fechamento prestacao convencional envio caixa conferencia movimento campo conselho congregacao sede filadelfia obreiros assembleia membro membros rol livro frequencia analise prebenda contas fixas combustivel energia agua telefone cartao pix especie repasse repasses operacional operacionais relatorio relatorios mapa arrecadacao arrecadou arrecadado historico metas anuais ebd culto circulo oracao alabastro previsao projecao comparativo compara comparação crescimento queda anomalia curva extrato abrir abre mostra mostrar listar lista detalha detalhar imprimir exportar baixar copiar gerar onde fica como vencimento vence pagar pago pendente pendentes atraso atrasada dizimou dizimar contribuiu contribuicao dizimaram pararam parou novo novos aniversariantes aniversario cadastro telefone endereco'
).split(' ');
const VOCAB_SET = new Set(VOCAB_FUZZY);
const _NAO_CORRIGE = new Set(('de do da dos das em no na nos nas o a os as um uma uns umas e ou pra pro para com sem sob sobre entre ate apos me te se lhe nos vos meu minha seu sua que qual quais como onde quando porque pois mas nem ja so la ai aqui isso esse essa este esta ser ter foi era sao esta estao ta to tava sim nao nada tudo cada muito pouco mais menos bem mal hoje ontem amanha agora depois antes sempre nunca').split(' '));
function _nomesMembrosCache() {
  /* primeiro nome de cada membro em cache — protegidos contra fuzzy
     (senão 'marcos' viraria 'marco' o mês, 'joana' viraria sei lá o quê) */
  try {
    const ms = _cache.membros?.dados || _cache.membros || [];
    const s = new Set();
    (Array.isArray(ms) ? ms : []).forEach(m => {
      String(m.nome || '').toLowerCase().split(/\s+/).forEach(p => { if (p.length >= 4) s.add(_norm(p)); });
    });
    return s;
  } catch (e) { return new Set(); }
}
function _corrigirDigitacao(t) {
  const protegidos = _nomesMembrosCache();
  return t.split(/\s+/).map(tok => {
    const limpo = tok.replace(/[?!.,;:]+$/, '');
    if (limpo.length < 4) return tok;
    if (/\d/.test(limpo)) return tok;
    if (VOCAB_SET.has(limpo) || _NAO_CORRIGE.has(limpo) || protegidos.has(limpo)) return tok;
    let best = null, br = 0;
    for (const v of VOCAB_FUZZY) {
      if (Math.abs(v.length - limpo.length) > 2) continue;
      const r = _ratio(limpo, v);
      if (r > br) { br = r; best = v; }
    }
    /* plural/singular nunca é typo — 'conta'→'contas' quebraria patterns do parser */
    if (best && (limpo + 's' === best || best + 's' === limpo || limpo + 'es' === best || best + 'es' === limpo)) return tok;
    /* cutoff: pega erro real de 1 letra (disimo→dizimo 0.83) sem invadir nomes */
    if (best && br >= 0.82) return tok.replace(limpo, best);
    return tok;
  }).join(' ');
}

/* normalização pra matemática: desacentua e limpa, mas PRESERVA % . , + * / ( ) -
   — o _norm comum destrói os símbolos que são a própria expressão */
const _normMath = s => (String(s ?? '')
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9\s%.,+*/()\-]/g, ' ').replace(/\s+/g, ' ').trim());

async function interpretar(texto) {
  const tOrig = _norm(texto);
  const t = _corrigirDigitacao(_limparPrefixos(tOrig));
  const tMath = _normMath(texto);
  const intencao = { tipo: 'total_periodo', metrica: null, congregacao: null, conselho: null, periodo: null, confianca: 0, pergunta: texto };
  if (!t) { intencao.tipo = 'vazio'; return intencao; }

  /* ===== COMPREENSÃO UNIVERSAL — bloco novo ===== */
  /* calculadora natural: 'quanto é 15% de 2400', '350 mais 280 menos 90',
     '1240 dividido por 5', 'quanto dá 200 vezes 3' — antes de tudo, porque
     'quanto' ativa métricas se deixar passar */
  {
    const mCalc = tMath.match(/(?:quanto\s+(?:e|da|vai\s+dar|resulta|seria)\s+|calcule?\s+|calcula\s+(?:pra mim\s+)?|me\s+calcula\s+|some?\s+|)(\d[\d.,]*\s*(?:%|por\s*cento)?\s*(?:de|mais|menos|vezes|x|\*|\/|dividido\s+por|multiplicado\s+por|sobre|\+|\-)[\s\d.,%()maisenosvetizdporsubla*\-\/+]*\d[\d.,]*)\s*\??\s*$/)
             || tMath.match(/^(\d[\d.,]*\s*(?:%|por\s*cento)\s+de\s+\d[\d.,]*)\s*\??\s*$/);
    if (mCalc && /\d/.test(mCalc[1])) {
      intencao.tipo = 'calculadora'; intencao.expr = mCalc[1]; intencao.confianca = 0.92; return intencao;
    }
  }
  /* hora local: 'que horas são', 'me diz as horas' — instantâneo, nem passa na IA */
  if (/^(?:que\s+horas\s+(?:sao|eh|e|serao)(?:\s+agora)?|me\s+(?:diz|diga|fala)\s+(?:as\s+)?horas|horas\s+agora|que\s+hora\s+(?:e|eh)|sabe\s+(?:as\s+)?horas|tem\s+hora(?:i|s)?\s*(?:ai)?)\s*[!.?]*$/.test(t) || (/\bque\s+horas\s+(?:sao|e|eh)\b/.test(t) && t.split(' ').length <= 6)) {
    intencao.tipo = 'hora_info'; intencao.confianca = 0.95; return intencao;
  }
  /* datas & calendário: 'que dia da semana cai 25/12', 'quantos dias faltam
     pro natal', 'que dia é hoje', 'quando cai a páscoa' */
  if (/\b(que\s+dia\s+(da\s+semana\s+)?(cai|caira|sera|e|eh|vai\s+ser)|quantos\s+dias\s+(faltam|falta|tem|restam)|dia\s+da\s+semana|que\s+dia\s+(e|eh)\s+hoje|que\s+data\s+(e|eh)\s+hoje|quando\s+(cai|e|sera|eh)|daqui\s+quantos\s+dias|faltam\s+quantos\s+dias)\b/.test(t) && t.split(' ').length <= 14) {
    intencao.tipo = 'data_info'; intencao.confianca = 0.9; return intencao;
  }
  /* bíblia offline: 'o que diz joão 3:16', 'versículo sobre dízimo',
     'me fala um versículo', 'salmo 23' */
  if (/\b(versiculo|versículo|palavra\s+(de\s+deus|do\s+senhor)|o\s+que\s+(diz|esta\s+escrito|ta\s+escrito)|salmo\s*\d|salmos\s*\d|\b(?:genesis|exodo|levitico|numeros|deuteronomio|josue|juizes|rute|samuel|reis|cronicas|esdras|neemias|ester|jo\b|salmos?|proverbios|eclesiastes|cantares|isaias|jeremias|lamentacoes|ezequiel|daniel|oseias|joel|amos|obadias|jonas|miqueias|naum|habacuque|sofonias|ageu|zacarias|malaquias|mateus|marcos|lucas|joao|atos|romanos|corintios|galatas|efesios|filipenses|colossenses|tessalonicenses|timoteo|tito|filemom|hebreus|tiago|pedro|judas?|apocalipse)\s+\d+[:.,]\s*\d+|passagem\s+biblica|texto\s+biblico|leitura\s+biblica)\b/.test(t) && t.split(' ').length <= 16) {
    intencao.tipo = 'biblia'; intencao.confianca = 0.88; return intencao;
  }
  /* cordialidade: agradecimentos, elogios, despedidas carinhosas */
  if (/^(?:muito\s+)?obrigad[oa](\s+mesmo)?|valeu(?:\s+mesmo)?|brigad[ao]|agradecid[oa]|show|perfeito|otimo|excelente|maravilha|sensacional|voce\s+e\s+(demais|incrivel|otima|boa)|boa\s+(sia|assistente)|mandou\s+bem|arra\w+|top\s*demais|massa|bacana|que\s+(legal|bom)|amei|adoro\s+voce|tmj|tamu\s+junto|de\s+nada\s*\??$|por\s+nada/.test(t.replace(/[!?\s]+/g, ' ').trim()) && t.split(' ').length <= 7) {
    intencao.tipo = 'agradecimento'; intencao.confianca = 0.9; return intencao;
  }
  /* personalidade: 'quem é você', 'qual seu nome', 'pra que você serve' */
  if (t.split(' ').length <= 8 && /\b(quem\s+(e|eh)\s+voce|quem\s+es\s+tu|qual\s+(o\s+)?seu\s+nome|como\s+voce\s+se\s+chama|pra\s+que\s+voce\s+serve|o\s+que\s+voce\s+e|voce\s+e\s+(um\s+|uma\s+)?(robo|ia|inteligencia|humano|pessoa)|voce\s+existe|ta\s+vivo|voce\s+dorme|voce\s+e\s+de\s+verdade)\b/.test(t)) {
    intencao.tipo = 'quem_sou'; intencao.confianca = 0.92; return intencao;
  }
  /* tutoriais: 'como faço pra lançar um dízimo', 'como fecho a semana',
     'me ensina a imprimir a prestação' — passo a passo, não só apontar tela */
  if (/^(?:como\s+(?:eu\s+)?(?:faço|faco|faz|lanco|lanço|fecho|imprimo|gero|cadastro|envio|exporto|baixo|confiro|lançar|fechar|imprimir|gerar|cadastrar|enviar|exportar|baixar|conferir)|como\s+é\s+que\s+(?:faz|faço|lanco)|me\s+(?:ensina|explica|mostra)\s+(?:a|como)|me\s+ensina\s+a)\b/.test(t) && t.split(' ').length <= 16) {
    intencao.tipo = 'tutorial'; intencao.confianca = 0.85; return intencao;
  }


  /* bloco 9/10 — comandos de voz e resposta vêm ANTES de cancelar
     ('desfaz', 'para de ler', 'pausa' seriam engolidos como cancelamento) */
  if (/^(fala\w*\s+(mais\s+)?(devagar|rapido|normal)|mais\s+(devagar|rapido)|devagar|rapido demais|velocidade normal|ritmo normal|fala normal)\s*[!.?]*$/.test(t)) {
    intencao.tipo = 'voz_ritmo';
    intencao.ritmo = /demais/.test(t) || /devagar/.test(t) ? 'lento' : (/rapido/.test(t) ? 'rapido' : 'normal');
    intencao.confianca = 0.9; return intencao;
  }
  if (t.split(' ').length <= 5 && /\b(pausa|pausa a leitura|pausa ai|para de ler|segura ai|congela|continua lendo|continua a leitura|pode continuar|retoma|volta a ler)\b/.test(t)) {
    intencao.tipo = 'voz_pausa'; intencao.confianca = 0.88; return intencao;
  }
  if (t.split(' ').length <= 6 && /\b(repete (so )?o (numero|valor|resultado)|fala (so )?o (numero|valor)|so o numero|diz o valor|qual era o valor|qual o valor mesmo|quanto era)\b/.test(t)) {
    intencao.tipo = 'repete_num'; intencao.confianca = 0.9; return intencao;
  }
  if (t.split(' ').length <= 5 && /\b(aumenta a letra|letra maior|fonte maior|aumenta a fonte|diminui a letra|letra menor|fonte menor|diminui a fonte|letra normal|fonte normal|tamanho normal da letra)\b/.test(t)) {
    intencao.tipo = 'fonte';
    intencao.fonte_dir = /menor/.test(t) ? -1 : (/normal/.test(t) ? 0 : 1);
    intencao.confianca = 0.9; return intencao;
  }
  if (t.split(' ').length <= 6 && /\b(desfaz essa resposta|desfaz isso|marca como errada|ta errado|esta errado|isso ta errado|resposta errada|tava errado|ignora essa resposta)\b/.test(t)) {
    intencao.tipo = 'desfaz'; intencao.confianca = 0.9; return intencao;
  }
  if (t.split(' ').length <= 6 && /\b(mostra a confianca|mostra confianca|esconde a confianca|esconde confianca|confianca visivel|nivel de confianca|ver a confianca)\b/.test(t)) {
    intencao.tipo = 'conf_visivel';
    intencao.conf_on = !/esconde/.test(t);
    intencao.confianca = 0.9; return intencao;
  }
  if (t.split(' ').length <= 7 && /\b(o que eu mais pergunto|minhas estatisticas|estatisticas de uso|uso do assistente|metricas de uso|minhas metricas|o que eu pergunto mais|historico de uso)\b/.test(t)) {
    intencao.tipo = 'stats_uso'; intencao.confianca = 0.9; return intencao;
  }

  /* comandos de fluxo: repetir / cancelar */
  if (/^(repete|repetir|repete ai|repete isso|de novo|fala de novo|manda de novo|denovo|diz de novo|fala isso de novo|mais uma vez|como assim|como e|o que|o que voce disse|nao entendi|han|hein|como)\s*[!.?]*$/.test(t)) { intencao.tipo = 'repete'; intencao.confianca = 0.95; return intencao; }
  /* 'volta' / 'a pergunta anterior' → navega o histórico (antes do cancelar — lá 'volta' era sinônimo de desistir) */
  if (/^(volta|voltar|volta ai|a pergunta anterior|pergunta anterior|a anterior|antes disso|a de antes|a pergunta de antes|voltar pra anterior|voltar a anterior|o que eu perguntei antes)\s*[!.?]*$/.test(t)) {
    intencao.tipo = 'volta'; intencao.confianca = 0.95; return intencao;
  }
  if (t.split(' ').length <= 4 && /^(para|parar|pode parar|para ai|para por ai|cancela|cancelar|deixa|deixa quieto|deixa pra la|deixa isso|esquece|esquece tudo|esquece isso|para de falar|quieto|chega|chega disso|anula|volta|desfaz|apaga|limpa|zera|recomeca|reinicia|novo assunto|muda de assunto|outra coisa|mudando de assunto|trocando de assunto)\b/.test(t)) {
    intencao.tipo = 'cancelar'; intencao.confianca = 0.95; return intencao;
  }
  /* 'copia esse valor' → último valor respondido vai pro clipboard */
  if (/^(?:copia\w*|me\s+copia|anota\w*|pode\s+copiar|manda\s+copiar|passa\s+pra\s+area\s+de\s+transferencia)\b/.test(t) && t.split(' ').length <= 6) {
    intencao.tipo = 'copiar'; intencao.confianca = 0.95; return intencao;
  }
  /* modo resumo liga/desliga — respostas só com o essencial */
  if (/^(modo resumo|sempre resumido|respostas curtas|resposta curta|ativa (o )?resumido|fala curta|fala pouco|seja breve)\s*[!.?]*$/.test(t)) {
    intencao.tipo = 'modo'; intencao.modo_resumo = true; intencao.confianca = 0.95; return intencao;
  }
  if (/^(modo completo|respostas completas|resposta completa|para de resumir|desativa (o )?resumido|fala completa|fala tudo|detalha tudo|volta ao normal)\s*[!.?]*$/.test(t)) {
    intencao.tipo = 'modo'; intencao.modo_resumo = false; intencao.confianca = 0.95; return intencao;
  }
  /* 'o que você sabe fazer' / 'me ajuda' → menu de capacidades */
  if (t.split(' ').length <= 8 && /\b(o que voce (sabe|faz|consegue|entende)|o que tu sabe|me ajuda|me ajude|ajuda|suas funcoes|capacidades|o que da pra fazer|o que da pra perguntar|o que (eu )?posso perguntar|o que posso pedir|como voce funciona|quais as opcoes)\b/.test(t)) {
    intencao.tipo = 'capacidades'; intencao.confianca = 0.95; return intencao;
  }
  /* 'me dá um exemplo' → tutorial com perguntas reais */
  if (t.split(' ').length <= 8 && /\b(exemplo|exemplos|me da\w* um exemplo|me mostra um exemplo|como (eu )?pergunto|como eu falo|ensina|me ensina|dicas|como usar voce|tutorial)\b/.test(t)) {
    intencao.tipo = 'exemplo'; intencao.confianca = 0.95; return intencao;
  }
  /* 'recapitula o que perguntei' → resumo da conversa */
  if (/\b(recapitul\w*|resume a conversa|o que eu perguntei|que (eu )?perguntei|o que ja perguntei|o que eu ja te perguntei|resumo da conversa|meu historico|lembra o que perguntei)\b/.test(t)) {
    intencao.tipo = 'recap'; intencao.confianca = 0.95; return intencao;
  }
  /* glossário SGE — 'o que é saldo do campo', 'explica repasse', 'significado de prebenda' */
  /* roda no texto original — 'explica' é prefixo de conversa e some do `t` */
  const mGlos = tOrig.match(/^(?:o que (?:e|eh|significa|quer dizer|seria|sao|e mesmo)|explica\w*|me explica|me diz o que (?:e|eh)|significado d[aeo]s?|pra que serve(?:m)?|o que seria)\s+(.+?)\s*[?.!]*$/);
  if (mGlos) {
    const def = _glossario(mGlos[1]);
    if (def) { intencao.tipo = 'glossario'; intencao.glossario = def; intencao.confianca = 0.9; return intencao; }
    /* termo sem definição → segue o fluxo normal (pode ser pergunta de dados) */
  }
  /* ---------- bloco 8 — inteligência analítica (tipo aqui; slots adiante) ---------- */
  if (/\b(anomalia|anomalo|anomala|algo estranho|algo fora do normal|atipic[oa]s?|irregular|inconsistencia|algo errado|valor estranho|numero estranho|fora do padrao|tinha algo errado|tinha algo estranho)\b/.test(t)) {
    intencao.tipo = 'anomalia'; intencao.confianca = 0.82;
  } else if (/\b(foge da curva|fogem da curva|fora da curva|mes mais fora|mes atipico|desvio padrao|fora do padrao)\b/.test(t)) {
    intencao.tipo = 'fora_curva'; intencao.confianca = 0.85;
  } else if (/\b(em queda|decaindo|em declinio|declinio|piorando|vem caindo|em baixa|caindo)\b/.test(t) && /\b(congreg\w*|igreja|campo|qual|quais|quem)\b/.test(t)) {
    intencao.tipo = 'queda'; intencao.confianca = 0.82;
  } else if (/\b(aumentou (muito )?o dizimo|subiu (muito )?o dizimo|dizimo (aumentou|subiu|cresceu|mudou)|mudou (muito )?o dizimo|maior aumento de dizimo|quem aumentou (o )?dizimo|irmao que aumentou)\b/.test(t)) {
    intencao.tipo = 'variacao_membro'; intencao.confianca = 0.82;
  } else if (/\b(meses? (ainda )?nao fechados?|nao fecharam|faltam? fechar|fechamento pendente|pendentes? de fechamento|faltando fechamento|sem fechamento)\b/.test(t)) {
    intencao.tipo = 'pendencias_fechamento'; intencao.confianca = 0.85;
  } else if (/\bmes\b/.test(t) && !/\bano\b/.test(t) &&
      /\b(previsao|projecao|como vai fechar|vai fechar|fechamento previsto|expectativa de fechamento|como (esta|ta) indo|como fecha)\b/.test(t)) {
    intencao.tipo = 'projecao'; intencao.confianca = 0.82;
  } else if (/\b(ano passado acumulado|acumulado.*ano (passado|anterior)|ano anterior|mesmo periodo.*ano|yoy|ano a ano|em relacao ao ano passado|versus ano passado|contra o ano passado|comparado ao ano passado|no ano passado)\b/.test(t)) {
    intencao.tipo = 'yoy'; intencao.confianca = 0.82;
  } else if (/\b(melhor mes do ano|melhores meses do ano|sazonalidade|mes mais forte|mes mais fraco|historicamente)\b/.test(t)) {
    intencao.tipo = 'sazonalidade'; intencao.confianca = 0.82;
  } else if (/\b(o que mudou (esse|neste|nesse|no) mes|diferenca (desse|deste|do) mes|mudou (esse|neste|nesse) mes|comparado ao mes (anterior|passado)|mes atual vs mes anterior|em relacao ao mes passado|mudanca do mes)\b/.test(t)) {
    intencao.tipo = 'diff_mes'; intencao.confianca = 0.85;
  } else if (/\b(conselho (que )?(mais )?cresce|cresce mais rapido|maior crescimento|taxa de crescimento|crescimento dos conselhos)\b/.test(t)) {
    intencao.tipo = 'crescimento'; intencao.confianca = 0.85;
  }
  intencao.media = /\bmedia\b|\bpor mes\b|\bem media\b/.test(t);
  intencao.resumido = /\b(so o valor|so o numero|apenas o valor|so o resultado|bem direto|direto ao ponto|so isso mesmo)\b/.test(t);

  const palavras = t.match(/[a-z]+/g) || [];
  if (palavras.length && palavras.every(w => PALAVRAS_CONVERSA.has(w))) {
    let sub = 'cumprimento';
    if (palavras.some(w => PALAVRAS_AGRADECIMENTO.has(w))) sub = 'agradecimento';
    else if (palavras.some(w => PALAVRAS_DESPEDIDA.has(w))) sub = 'despedida';
    intencao.tipo = 'saudacao'; intencao.subtipo = sub; intencao.confianca = 0.9;
    return intencao;
  }

  await Catalogo.carregar();

  /* deep-link: 'abre o lançamento de outubro da Sede', 'abre a semana 2' → grade já filtrada */
  if (/^(?:abre|abrir|abro|mostr\w*|me\s+mostra|leva|me\s+leva|vai|va|ir)\s+(?:o\s+|a\s+|os\s+|as\s+|pra\s+|pro\s+|na\s+|no\s+)?(?:grade\s+de\s+|planilha\s+de\s+)?(?:lancamentos?|semanais?|semana|grade|planilha)\b/.test(t) &&
      !/\b(envio|conferencia|caixa|relatorio|prestacao|livro)\b/.test(t)) {
    intencao.tipo = 'acao'; intencao.acao = 'abrir';
    intencao.tela = MAPA_UI.find(x => x.nome === 'Lançamentos Semanais')
      || { mod: 'dizimistas', aba: 'semanal', nome: 'Lançamentos Semanais' };
    intencao.abrir_filtros = true;
    intencao.congregacao = Catalogo.localizar(t);
    intencao.periodo = _extrairPeriodo(t, await _anosDisponiveis());
    const mSem = t.match(/\bsemana\s*(\d)\b/);
    if (mSem) intencao.abrir_semana = 'Semana ' + mSem[1];
    intencao.confianca = 0.92; return intencao;
  }

  /* 'abre o cadastro do irmão X' / 'abre a ficha da Maria' → rol filtrado pelo nome */
  const mAbreCad = t.match(/^(?:abre|abrir|mostr\w*|me\s+mostra|ver|ve|consulta|me\s+leva|leva)\s+(?:o\s+|a\s+|os\s+|as\s+)?(?:no\s+|na\s+)?(?:cadastro|ficha|perfil|dados)\s*(?:d[aeo]s?\s+)?(?:irmao|irma|membro|dizimista|obreiro)?\s*([a-z]+(?:\s+[a-z]+){0,4})?/);
  if (mAbreCad) {
    let nome = (mAbreCad[1] || '').replace(/\s+(?:em|de|do|da|no|na|e)\b.*$/, '').trim();
    if (/^(membros?|irmaos?|dizimistas?|congregados?|todos?|geral|campo|igreja|sede)$/.test(nome)) nome = '';
    intencao.tipo = 'acao'; intencao.acao = 'abrir';
    intencao.tela = MAPA_UI.find(x => x.nome === 'Rol de Dizimistas')
      || { mod: 'dizimistas', aba: 'rol', nome: 'Rol de Dizimistas' };
    if (nome) intencao.membro_busca = nome;
    intencao.confianca = 0.9; return intencao;
  }

  /* ação de navegação: "abre o financeiro", "vai pra gestão", "abre a tela de membros" */
  const mAbrir = t.match(/^(?:abre|abra|abrir|vai|va|leva(?:-me)?|me leva|ir pra|ir para)\s+(?:a\s+|o\s+|pra\s+|para\s+|no\s+|na\s+)?(?:tela\s+(?:de|do|da)\s+|modulo\s+(?:de|do|da)\s+)?([a-z]+)/);
  if (mAbrir) {
    const TELAS = { financeiro: 'financeiro', gestao: 'gestao', dashboard: 'dashboard', inicio: 'dashboard', panorama: 'dashboard',
      dizimistas: 'dizimistas', secretaria: 'secretaria', missoes: 'missoes', contabil: 'contabil', membros: 'dizimistas', caixa: 'financeiro' };
    const mod = TELAS[_norm(mAbrir[1])];
    if (mod) { intencao.tipo = 'acao'; intencao.acao = 'abrir'; intencao.tela = mod; intencao.confianca = 0.95; return intencao; }
    /* não é módulo — pode ser uma ABA ou tela do dicionário: 'abre o livro de dizimistas' */
    const ui = _buscarUI(t);
    if (ui) { intencao.tipo = 'acao'; intencao.acao = 'abrir'; intencao.tela = ui; intencao.confianca = 0.9; return intencao; }
  }

  /* 'onde fica/está/acho/encontro', 'onde eu lanço', 'como chego', 'cadê' → localizar no mapa */
  if (/\b(onde\s+(?:eu|que|se|a gente)\s*[a-z]+|onde\s+(fica|esta|e|acho|encontro|vejo|mexe|lanc\w*|registr\w*|coloco|insiro|pago|envio|cadastr\w*|configur\w*|edit\w*|consult\w*|confiro)|como\s+(chego|vou|acesso|fac[oa]?\s+pra|abro)|cade|me diz onde|em que (tela|aba|menu|lugar))\b/.test(t)) {
    const ui = _buscarUI(t);
    if (ui) { intencao.tipo = 'localizar_ui'; intencao.ui = ui; intencao.confianca = 0.85; }
  }

  /* frase "só nome de tela" (sem verbo de consulta): 'mapa de arrecadação',
     'metas anuais de missões', 'relatório espiritual de novembro' → aponta a tela */
  if (intencao.tipo === 'total_periodo') {
    const ui2 = _uiDominante(t);
    if (ui2) { intencao.tipo = 'localizar_ui'; intencao.ui = ui2; intencao.confianca = 0.86; return intencao; }
  }

  /* comparação entre duas pessoas: 'quem dizimou mais, maria ou joao' */
  const mCmp = t.match(/\b(?:dizim\w*|contribu\w*|ofert\w*|contribuiu|deu|doou)\s+(?:mais\s+|menos\s+)?[:,]?\s*([a-z]+(?:\s+[a-z]+){0,3}?)\s+(?:e|ou|vs\.?|versus)\s+([a-z]+(?:\s+[a-z]+){0,3}?)(?:\s+em\b|\s+de\b|\s+no\b|\s*$)/);
  if (mCmp && intencao.tipo === 'total_periodo') {
    const n1 = mCmp[1].trim(), n2 = mCmp[2].trim();
    const ehPessoa = n => n && !_mesEstrito(n) && !Catalogo.nomes.some(([, ch]) => _normC(n) === ch) &&
      !/^(mais|menos|quem|qual|e|ou|o|a|sede|campo|igreja|congregacao|conselho|mes|ano)$/.test(n);
    if (ehPessoa(n1) && ehPessoa(n2)) {
      intencao.tipo = 'compara_membros'; intencao.membro_busca = n1; intencao.membro_busca2 = n2; intencao.confianca = 0.85;
    }
  }

  /* consultas de cadastro: rol, novos, inativos, aniversariantes, contato */
  if (intencao.tipo === 'total_periodo') {
    if (/\baniversari\w*\b|\bfaz(em|endo)?\s+aniversario\b|\b(niver|niversario)\b/.test(t)) {
      intencao.tipo = 'cadastro_membros'; intencao.cad_sub = 'aniversario';
    } else if (/\b(telefone|contato|celular|numero|zap|whatsapp|endereco|fone)\b/.test(t) &&
        /\b(d[eo]|do|da|pelo|pela)\s+(membro|irmao|irma|irm\w+|dizimista|obreiro|[a-z]{3,})/.test(t)) {
      intencao.tipo = 'contato_membro';
      const mTel = t.match(/\b(?:do|da|de|pelo|pela)\s+(?:membro|irmao|irma|irm\w+|dizimista|obreiro)?\s*([a-z]+(?:\s+[a-z]+){0,4})/);
      if (mTel) intencao.membro_busca = mTel[1].replace(/\s+(?:em|de|do|da|no|na|e)\b.*$/, '').trim();
    } else if (/\b(membros?\s+(novos?|inativos?|desligados)|novos?\s+membros?|irmaos?\s+(novos?|inativos?)|quem\s+(entrou|saiu|chegou|foi inativado|parou de congregar)|cadastrad\w+\s+(recente|esse|neste|no|em)|inativados?)\b/.test(t)) {
      intencao.tipo = 'cadastro_membros';
      intencao.cad_sub = /\binativ\w*|desligad|saiu|parou de congregar/.test(t) ? 'inativos' : 'novos';
    } else if (!/\b(dizim\w*|ofert\w*|contribu\w*|arrecad\w*)\b/.test(t) && (/\b(list\w+|mostr\w+|exib\w+|quero ver|me mostr\w+|me list\w+)\s*(de\s+|do\s+|da\s+|dos\s+|das\s+|o\s+|os\s+|a\s+|as\s+|todos\s+(os|as)\s+)?(membros?|irmaos?|congregados?)\b/.test(t) ||
        /\b(rol|lista|lista de|relacao)\s+(de\s+|dos?\s+)?(membros?|irmaos?|congregados?)\b/.test(t) ||
        /\btodos?\s+(os|as)\s+(membros?|irmaos?|congregados?)\b/.test(t) ||
        /\b(quem|quais)\s+(sao|e)\s+(os\s+)?(membros?|irmaos?|congregados?)\b/.test(t))) {
      intencao.tipo = 'cadastro_membros'; intencao.cad_sub = 'rol';
    } else if (/\bpra\s+(onde|qual\s+congregac\w+)|\bpro\s+qual\s+(congregac\w+|lugar)|\bdestino\s+(dos?\s+)?(dizimos?|contribuic\w*|ofertas?)\b/.test(t)) {
      /* 'o irmão X dizima pra onde?' → destinos dos lançamentos do membro */
      intencao.destino_pessoa = true;
      const mDest2 = t.match(/\b(?:do|da|de)\s+(?:irmao|irma|irm\w+|membro|dizimista|obreiro)?\s*([a-z]+(?:\s+[a-z]+){0,4})/)
        || t.match(/\b(?:irmao|irma|irm\w+|membro|dizimista|obreiro)\s+([a-z]+(?:\s+[a-z]+){0,4})/);
      if (mDest2) intencao.membro_busca = mDest2[1].replace(/\s+(?:em|de|do|da|no|na|dizim\w*|ofert\w*|contribu\w*|pra|para|pro|e)\b.*$/, '').trim();
      if (intencao.membro_busca) intencao.tipo = 'dizimos_membro';
    }
  }

  /* tipos já resolvidos acima (compara_membros, cadastro, contato, ações…) não podem ser sobrescritos */
  const _tipoEspecial = ['acao', 'abrir_app', 'repete', 'cancelar', 'desambiguacao', 'localizar_ui',
    'compara_membros', 'cadastro_membros', 'contato_membro', 'dizimos_membro',
    'anomalia', 'fora_curva', 'queda', 'variacao_membro', 'pendencias_fechamento',
    'projecao', 'yoy', 'sazonalidade', 'diff_mes', 'crescimento'].includes(intencao.tipo);
  if (!_tipoEspecial && (/\b(quantos|quantas|total de|numero de)\s+(membros|dizimistas|congregados)\b/.test(t) ||
      /\b(membros|dizimistas)\b.*\b(tem|existem|ha|cadastrados|ativos)\b/.test(t))) {
    intencao.tipo = 'membros'; intencao.metrica = 'membros';
  } else if (!_tipoEspecial && (/\bquem (mais |menos )?(dizim\w*|contribu\w*|ofert\w*)\b/.test(t) ||
      /\b(que|quais)\s+(mais|menos)\s+(dizim\w*|contribu\w*|ofert\w*)\b/.test(t) ||
      /\b(irm\w+|irmaos?|dizimistas?|membros?|obreiros?)\s+(que\s+)?(mais|menos)\s+(dizim\w*|contribu\w*|ofert\w*|fieis|assiduos?)\b/.test(t) ||
      /\brol\s+de\s+dizimistas?\b/.test(t) ||
      /\btodos?\s+(os|as)\s+(dizimistas?|contribuintes?)\b/.test(t) ||
      /\b(list\w+|mostr\w+|exib\w+)\s+(de\s+|do\s+|da\s+|dos\s+|das\s+|o\s+|os\s+|a\s+|as\s+|todos\s+(os|as)\s+)?dizimistas?\b/.test(t) ||
      /\b(quem|quais)\s+(sao|e)\s+(os\s+)?dizimistas?\b/.test(t) ||
      /\bquem (parou|deixou|esta sem|nao esta|ta sem)\b/.test(t) ||
      /\b(dizimistas?\s+)?(mais\s+fieis|mais\s+assiduos?|fidelidade\s+dos\s+dizimistas)\b/.test(t) ||
      /\b(novos?\s+dizimistas|dizimistas\s+novos)\b/.test(t) ||
      /\b(parou|pararam|deixou|deixaram)\s*(de\s+)?(dizim\w*|contribu\w*|ofert\w*)\b/.test(t) ||
      /\bdizimistas?\s+(ausentes|inativos?|sumiram|irregulares|inconstantes)\b/.test(t) ||
      /\b(maiores\s+dizimistas|dizimistas\s+irregulares|de vez em quando)\b/.test(t) ||
      (/\btop\s+\d+\b/.test(t) && !/\bcontas?\b/.test(t)))) {
    /* análise de PESSOAS — tem que vir antes do ranking de congregações */
    intencao.tipo = 'dizimistas_analise';
    if (/\b(parou|pararam|deixou|deixaram|ausentes|inativos?|sumiu|sumiram|esta sem|nao esta|ta sem)\b/.test(t)) intencao.diz_sub = 'ausentes';
    else if (/\b(novos?)\b/.test(t)) intencao.diz_sub = 'novos';
    else if (/\bmenos\b/.test(t)) intencao.diz_sub = 'menos';
    else if (/\b(irregulares|inconstantes|de vez em quando|faltosos?|que faltam|nao sao fieis|nao e fiel)\b/.test(t)) intencao.diz_sub = 'irregulares';
    else intencao.diz_sub = 'fieis';
    intencao.listar_todos = /\b(todos|todas|rol|lista|listar|liste|mostra|mostre|quais)\b/.test(t);
    const mTop = t.match(/\b(?:top|primeiros?|maiores?)\s+(\d{1,2})\b/) || t.match(/\b(\d{1,2})\s+(?:maiores|primeiros|melhores|principais)\s+(?:dizimistas|contribuintes)/);
    if (mTop) intencao.diz_top = +mTop[1];
    intencao.metrica = 'dizimos';
  } else if (!_tipoEspecial && (/\b(programa\w*\s+de\s+(despesas?|gastos?|contas)|despesas?\s+fixas?|contas\s+(do|da)\s+(campo|mes)|contas\s+a\s+pagar|contas\s+(pra|para)\s+pagar|previs\w+\s+de\s+despesas?|despesas?\s+(do|da)\s+campo|despesas?\s+programadas?|extrato\s+de\s+despesas|o\s+que\s+(tenho|tem|temos)\s+(pra|para)\s+pagar|contas?\s+mensais?|como\s+(ta|esta|vai)\s+o\s+cartao|falta\s+(pra|para)?\s*pagar|contas?\s+pendentes?|pendente\s+pra\s+pagar|ainda\s+falta\s+pagar)\b/.test(t) ||
      (/\bcartao\b/.test(t) && /\b(campo|igreja|credito|debito|fatura|despesa|conta)\b/.test(t)))) {
    /* Contas do Campo — programação de despesas fixas + cartão (aba 'despesas') */
    intencao.tipo = 'despesas_fixas';
    intencao.so_cartao = /\bcartao\b/.test(t);
  } else if (!_tipoEspecial && (/\branking\b/.test(t) || /\bquais congregac/.test(t) ||
      /\bcongregac\w*\s+(que\s+)?(mais|menos)\b/.test(t) ||
      /\b(mais|menos)\s+(ofert|dizim|arrecad|contribu)/.test(t) ||
      /\b(maiores|menores)\s+(ofertantes|dizimistas|arrecadadoras)\b/.test(t))) {
    intencao.tipo = 'ranking';
  } else if (!_tipoEspecial && (/\b(compar\w*|versus|vs\b|contra|em relacao|diferenca entre)\b/.test(t) ||
      /\b(cresceu|crescimento|variacao|variacao percentual|evoluiu|evolucao|melhorou|piorou|aumentou|diminuiu|caiu|subiu)\b/.test(t) ||
      /\b(projecao|projetar|previsao|vai fechar|fecha o ano|fechar o ano|tendencia|ritmo)\b/.test(t))) {
    intencao.tipo = 'comparativo';
    if (/\b(projecao|projetar|previsao|vai fechar|fecha o ano|fechar o ano|tendencia|ritmo)\b/.test(t)) intencao.comp_sub = 'projecao';
    else if (/\b(ano passado|ano anterior|mesmo periodo|mesma epoca)\b/.test(t)) intencao.comp_sub = 'ano_anterior';
  } else if (!_tipoEspecial && (/\b(extrato|consolidad\w*|resumo|prestac\w*\s*de\s*contas|relatorio)\b/.test(t) ||
      /\b(tudo|toda)\s+(da|de|do|sobre)\b|\b(visao geral|panorama|raio ?x)\b/.test(t))) {
    /* 'tudo da sede em outubro', 'visão geral da filadélfia' → extrato completo */
    intencao.tipo = 'extrato';
  }

  {
    const midHit = _ngramLookup(t, _IDX_METRICAS);
    if (midHit && (intencao.metrica === null || intencao.tipo !== 'membros')) intencao.metrica = midHit;
  }
  if (intencao.metrica === null && intencao.tipo !== 'membros') {
    if (/\b(arrecad|entrad|entro|receit|recebeu|rend)\w*/.test(t)) intencao.metrica = 'entradas';
  }
  if (intencao.metrica === null && !['membros', 'saudacao'].includes(intencao.tipo)) {
    intencao.metrica = _metricaFuzzy(t);
  }

  intencao.congregacao = Catalogo.localizar(t);
  intencao.conselho = _localizarConselho(t);
  if (!intencao.congregacao) {
    const m = t.match(/\b(?:congregac\w*|igreja)\s+([a-z0-9][a-z0-9 ]{2,30}?)(?:\s+(?:de|em|no|na|nos|do|da|conselho|mes|ano|a|ate|e)\b|\s*$)/);
    if (m) {
      const cand = m[1].trim();
      const generico = new Set('este esta isso esse essa ano mes todas todos cada qual quais que do da de em no na por para com'.split(' '));
      if (cand && !_mesEstrito(cand) && !generico.has(cand)) intencao.congregacao_nao_reconhecida = cand;
    }
  }

  /* dízimo/contribuição de pessoa física */
  if (['total_periodo', 'extrato'].includes(intencao.tipo) &&
      [null, 'dizimos', 'ofertas', 'entradas'].includes(intencao.metrica)) {
    const mPes = t.match(/\b(?:dizim\w*|ofert\w*|contribuic\w*|lancamento\w*|pagamento\w*|extrato|historico)\s+(?:do|da|de|a|o|ao|pelo|pela)\s+([a-z]+(?:\s+[a-z]+){0,4})/)
      || t.match(/\b(?:do|da|de|pelo|pela)\s+(?:membro|dizimista|obreiro|irm\w+|irmao|irma)\s+([a-z]+(?:\s+[a-z]+){0,4})/)
      || t.match(/\b(?:a|o)\s+([a-z]+(?:\s+[a-z]+){0,3})\s+(?:dizim\w*|ofert\w*|contribu\w*|pag\w*|lanc\w*)\b/);
    if (mPes) {
      let nome = mPes[1]
        .replace(/^(?:dizim\w*|ofert\w*|contribuic\w*|lancamento\w*|pagamento\w*|extrato|historico)\s+(?:do|da|de|a|o|ao|pelo|pela)\s+/, '')
        .replace(/^(?:membro|dizimista|obreiro|irm\w+|irmao|irma)\s+/, '')
        .replace(/\s+(?:em|de|do|da|no|na|nos|mes|ano|a|ate|e|entre|desde|para|pra|pro)(?:\s.*)?$/, '').trim();
      const chaveC = _normC(nome);
      const ehCong = chaveC && Catalogo.nomes.some(([, ch]) => chaveC === ch || (ch.length >= 4 && ch.includes(chaveC) && chaveC.length >= 4));
      const genericoPes = new Set('mes ano semana conselho campo igreja congregacao membro dizimista total cada passado proximo este esse atual hoje ontem todo todos geral dia janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split(' '));
      const pw = nome.split(' ');
      const institucional = pw.length && ['igreja', 'congregacao', 'conselho', 'sede', 'campo', 'assembleia', 'setor'].includes(pw[0]);
      if (nome && !ehCong && !institucional && nome !== intencao.congregacao_nao_reconhecida &&
          !pw.every(w => genericoPes.has(w))) {
        intencao.tipo = 'dizimos_membro';
        intencao.membro_busca = nome;
        if (intencao.metrica === null) intencao.metrica = 'dizimos';
      }
    }
  }

  /* conta livre tem precedência quando a frase fala de gasto/conta/despesa
     específica — "gasto com combustível" não pode virar "total de despesas" */
  if (['total_periodo', 'extrato'].includes(intencao.tipo)) {
    const conta = _localizarContaLivre(t);
    if (conta && (intencao.metrica === null ||
        /\b(conta|contas|gasto|gastos|gastei|gastou|despesa|despesas|pagamento|pago|pagamos|pagou|custo|custos|valor|quanto|gastamos|saida com)\b/.test(t))) {
      intencao.conta = conta; intencao.metrica = 'conta_livre';
    }
  }

  /* ---------- bloco 4: financeiro mais fundo ----------
     Refina consultas comuns em análises: maior item, top contas, % de conta,
     saldo por congregação, contas zeradas, crescimento, ticket médio,
     proporção dízimo×oferta e detalhe de entradas. */
  if (['total_periodo', 'extrato', 'comparativo'].includes(intencao.tipo)) {
    /* ---------- bloco 6: 'relatório do conselho 2', 'gera o relatório do campo' ----------
       documento multi-congregação com entradas/saídas/saldo por congregação */
    if (intencao.tipo === 'extrato' && /\brelatorio\b/.test(t) &&
        (intencao.conselho || /\bconselho\b|\brelatorio\s+(geral|completo|do\s+campo|da\s+igreja|de\s+congregac\w+|de\s+cada\s+congregac\w+)\b/.test(t))) {
      intencao.tipo = 'relatorio_conselho';
      if (/\b(gera|gerar|imprim\w*|pdf|exporta\w*|mand\w*|baix\w*|faz|fazer)\b/.test(t)) intencao.acao = 'pdf';
    }
    const mMaior = t.match(/\b(maior|menor|mais alta|mais baixa|mais car[ao])\s+(despesa|entrada|conta|saida|gasto|lancamento|receita|oferta|dizimo)\b/) ||
                   t.match(/\b(despesa|entrada|conta|saida|gasto|lancamento)\s+(maior|menor|mais alta|mais car[ao])\b/);
    if (intencao.tipo === 'relatorio_conselho') { /* já resolvido acima */ }
    else if (mMaior) {
      intencao.tipo = 'maior_item';
      const alvo2 = mMaior[2] || '';
      intencao.maior_lado = /entrada|oferta|receita|dizimo/.test(alvo2) ? 'entradas' : (/lancamento/.test(alvo2) ? 'ambos' : 'saidas');
      intencao.maior_menor = /menor|baix/.test(mMaior[1]);
    } else if (/\b(top\s*\d+|maiores|principais|ranking\s+(de|das)|lista\s+de)\s+contas?\b/.test(t) ||
        /\bcontas?\s+(que\s+)?(mais\s+)?(gastam|custam|pesam|comem)\b|\bcontas?\s+(maiores|principais)\b/.test(t)) {
      intencao.tipo = 'ranking_contas';
      intencao.rc_lado = /entrada|receita|oferta|dizimo|arrecad/.test(t) ? 'entradas' : 'saidas';
      const mN = t.match(/\b(?:top|primeiras?|maiores)\s+(\d{1,2})\b/); intencao.rc_n = mN ? +mN[1] : 5;
    } else if (intencao.conta && /\b(representa|representou|equivale|pesa|percentual|porcentagem|quanto|quanto e)\b[\w\s]{0,30}\b(do total|das despesas|das saidas|das entradas|no total|da arrecadacao)\b/.test(t)) {
      intencao.tipo = 'pct_conta';
    } else if (/\bsaldo\b.{0,30}\b(por congrega\w+|de cada congrega\w+|acumulado|por igreja)\b/.test(t) ||
               /\bcongrega\w+\s+(com\s+)?(maior|mais)\s+saldo\b|\b(quem|qual)\s+(tem|ta com|esta com)\s+(o\s+)?maior\s+saldo\b/.test(t)) {
      intencao.tipo = 'ranking_saldo';
    } else if (/\bcontas?\s+(zeradas?|sem (lancamento|gasto|despesa|uso|movimento)|vazias?|em branco)\b/.test(t) ||
               /\b(quais?\s+contas?|o\s+que)\s+(nao\s+)?(teve|tivemos|houve|ficou)\s+(gasto|despesa|lancamento|zerada)\b/.test(t)) {
      intencao.tipo = 'contas_zeradas';
    } else if (/\b(conta|despesa|gasto)\s+(que\s+)?(mais\s+)?(cresceu|aumentou|subiu|disparou)\b/.test(t) ||
               /\b(qual|que)\s+(conta|despesa|gasto)\s+(mais\s+)?(cresceu|aumentou|subiu)\b/.test(t)) {
      intencao.tipo = 'conta_crescimento';
    } else if (/\b(dizimo|oferta|contribuicao)\s+medi[ao]\s+(por\s+)?(pessoa|irmao|irma|membro|dizimista|semana)\b|\bmedi[ao]\s+(por|de|da|do)\s+(pessoa|irmao|semana)\b|\bticket\s+medio\b|\boferta\s+media\s+por\s+semana\b/.test(t)) {
      intencao.tipo = 'ticket_medio';
      intencao.tk_sub = /semana/.test(t) ? 'semana' : 'pessoa';
    } else if (/\bdizim\w*\s+(vs\.?|versus|contra|x)\s+ofert\w*\b|\bofert\w*\s+(vs\.?|versus|contra)\s+dizim\w*\b|\bproporcao\s+(de|entre|dos)\s+(dizimo|oferta)\b|\bquanto\s+(veio|foi|entrou)\s+de\s+dizim\w*\s+(e|x|vs)\s+ofert\w*\b|\bdizim\w*\s+e\s+ofert\w*\s+(juntos|separados|comparado)\b/.test(t)) {
      intencao.tipo = 'proporcao';
    } else if (/\b(convencional|convencao)\b/.test(t) && /\b(entradas?|saidas?|repasses?|lancamentos?|list\w+|mostr\w+|detalh\w+|discrimin\w+|quais|o que (entra|sai))\b/.test(t)) {
      /* 'lista as entradas da prestação convencional', 'o que entra na convencional'
         → a discriminação de entradas (ou saídas) que compõe o documento. */
      intencao.tipo = (/\bsaidas?\b|\brepasses?\b/.test(t) && !/\bentradas?\b/.test(t)) ? 'detalhe_saidas' : 'detalhe_entradas';
      intencao.conta = null; if (intencao.metrica === 'conta_livre') intencao.metrica = null;
    } else if (/\b(detalh\w*|quebr\w*|composicao|divisao|de\s+onde\s+(veio|vem|vieram)|list\w+|listagem|mostr\w+|quais)\s+(d[aeo]s?\s+)?(entradas?|receitas?|arrecada\w+)\b/.test(t) ||
               /\bentradas?\s+(detalhadas|por tipo|por categoria|especificadas|discriminadas)\b/.test(t)) {
      intencao.tipo = 'detalhe_entradas';
    /* ---------- bloco 5: cultos e repasses ---------- */
    } else if (/\b(detalh\w*|quebr\w*|composicao|divisao)\s+(d[aeo]s?\s+)?(saidas?|repasses?|despesas?|gastos?)\b/.test(t) ||
               /\b(saidas?|repasses?)\s+(detalhad\w+|por tipo|por categoria|discriminad\w+)\b|\bpra\s+onde\s+(foi|vai|vao)\s+(o\s+)?dinheiro\b/.test(t)) {
      intencao.tipo = 'detalhe_saidas';
    } else if (/\b(semana|culto|domingo)\s+(que\s+)?(mais|maior|melhor)\s+(arrecad\w*|entro|rende|rendeu)\b|\b(melhor|maior)\s+(culto|semana|domingo)\b|\barrecada\w+\s+(por|de|cada)\s+semana\b/.test(t)) {
      intencao.tipo = 'arrecadacao_semana';
    } else if (/\bcongrega\w+\s+(que\s+)?(mais\s+)?repass\w*\b|\brepasses?\s+(por|de|cada|das?)\s+congrega\w+\b|\b(quem|qual)\s+(mais\s+)?repassa\b/.test(t)) {
      intencao.tipo = 'ranking_repasses';
    } else if (/\brepasses?\s+(vs\.?|x|versus|contra)\s+(despesas?|gastos?|operacionais?|contas?)\b/.test(t)) {
      intencao.tipo = 'repasse_vs_op';
    } else if (!intencao.conta && /\brepasses?\b/.test(t)) {
      /* "e os repasses?", "repasses de outubro" → quebra das saídas */
      intencao.tipo = 'detalhe_saidas';
    }
  }

  const anos = await _anosDisponiveis();
  intencao.periodo = _extrairPeriodo(t, anos) || _periodoPadrao(anos);

  /* ações de saída: pdf / compartilhar / exportar log de aprendizado */
  if (/\b(log de aprendiz|exporta(r|e)? o log|baixa(r|e)? o log|me manda o log|ver o log|mostra o log)\b/.test(t)) {
    intencao.acao = 'log';
  } else if (/\b(csv|xlsx?|excel|planilha)\b|\bexporta\w*\s+(a\s+|o\s+)?(tabela|lista|dados|grade|planilha)\b|\b(?:compartilh\w*|manda\w*|envi\w*|baix\w*)\s+(a\s+|o\s+)?(tabela|grade|lista)\b/.test(t)) {
    intencao.acao = 'csv';
  } else if (/\b(em\s+pdf|num\s+pdf|gera(r|e)?\s+(um\s+|o\s+)?pdf|exporta(r|e)?\b|imprim\w+|baixa(r|e)?\s+(o\s+|esse\s+|isso\s+)?(em\s+)?pdf)\b/.test(t)) {
    intencao.acao = 'pdf';
  } else if (/\b(compartilh\w+|manda(r|e)?\s+pra\s+mim|envia(r|e)?\s+pra\s+mim|whatsapp|zap|wpp)\b/.test(t)) {
    intencao.acao = 'compartilhar';
  }
  intencao.whats = /\b(whats\w*|wpp|zap)\b/.test(t);

  let score = 0.35;
  if (intencao.metrica) score += 0.35;
  if (intencao.congregacao || intencao.conselho || ['ranking', 'membros'].includes(intencao.tipo)) score += 0.2;
  if (intencao.periodo && !intencao.periodo.implicito) score += 0.1;
  intencao.confianca = Math.round(Math.min(score, 0.99) * 100) / 100;

  if (intencao.metrica === null && intencao.tipo === 'total_periodo') intencao.tipo = 'indefinido';

  /* último recurso antes do 'não entendi': a frase cita algum lugar do app? */
  if (intencao.tipo === 'indefinido' && !intencao.ui) {
    const ui = _buscarUI(t);
    if (ui) { intencao.tipo = 'localizar_ui'; intencao.ui = ui; }
  }
  return intencao;
}

/* ---------- dados (via api existente) ---------- */
const _tk = () => (typeof sessao === 'function' ? sessao()?.token : null);
const _cache = { mov: {}, anos: null, membros: null, lanc: {} };

async function _anosDisponiveis() {
  if (_cache.anos) return _cache.anos;
  try {
    const r = await api('listar_periodos_financeiros', null, _tk());
    _cache.anos = [...new Set((r?.periodos || []).map(p => +p.ano).filter(Boolean))].sort();
  } catch (e) { _cache.anos = []; }
  return _cache.anos;
}

const _parseJson = raw => {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw) || {}; } catch (e) { return {}; }
};

const _TTL = 10 * 60 * 1000; /* cache com validade de 10 min */
async function _movMes(ano, mesIdx) {
  const chave = `${ano}-${mesIdx}`;
  const hit = _cache.mov[chave];
  if (hit && hit.dados && (Date.now() - hit.em) < _TTL) return hit.dados;
  try {
    const r = await api('carregar_movimento_financeiro', { ano: String(ano), mes: MESES[mesIdx - 1] }, _tk());
    const rows = r?.movimentos || [];
    _absorverContas(rows);
    _cache.mov[chave] = { em: Date.now(), dados: rows };
    return rows;
  } catch (e) {
    _cache.offline = true;              /* marca p/ aviso "modo offline" na resposta */
    if (hit) return hit.dados;          /* último cache, mesmo vencido */
    _cache.mov[chave] = { em: Date.now(), dados: [] };
    return [];
  }
}

/* linhas de fechamento no período (o consolidado oficial — nunca soma semanas) */
async function _linhasMovimento(per) {
  const meses = _listaMeses(per);
  const partes = await Promise.all(meses.map(([a, m]) => _movMes(a, m)));
  const out = [];
  meses.forEach(([a, m], i) => {
    for (const r of (partes[i] || [])) {
      if (!/FECHAMENTO/i.test(String(r.aba || ''))) continue;
      Catalogo.registrar(r.congregacao);
      out.push({ ano: a, mes_idx: m, aba: r.aba, congregacao: r.congregacao || '', conselho: r.conselho || '',
        dizimos: _num(r.dizimos), ofertas: _num(r.ofertas), total_entradas: _num(r.total_entradas),
        total_despesas: _num(r.total_despesas), saldo_campo: _num(r.saldo_campo),
        det_e: _parseJson(r.detalhes_entradas), det_s: _parseJson(r.detalhes_saidas_repasses),
        det_d: _parseJson(r.detalhes_despesas_operacionais) });
    }
  });
  return out;
}

const _congBate = (valor, alvo) => {
  if (!alvo) return true;
  return _normC(valor) === _normC(alvo);
};
const _consBate = (valor, alvo) => {
  if (!alvo) return true;
  return _normC(valor) === _normC(alvo) || _normC(valor).includes(_normC(alvo));
};
const _valorMetrica = (mid, l) => {
  const m = METRICAS[mid]; if (!m) return 0;
  if (m.fonte === 'coluna') return l[m.coluna] || 0;
  const d = m.fonte === 'json_entradas' ? l.det_e : { ...l.det_s, ...l.det_d };
  return (m.chaves || []).reduce((s, k) => {
    const hit = Object.keys(d).find(kk => _norm(kk) === _norm(k));
    return s + (hit ? _num(d[hit]) : 0);
  }, 0);
};
const _valorConta = (l, chave) => {
  for (const d of [l.det_e, l.det_s, l.det_d]) {
    const hit = Object.keys(d).find(k => _norm(k) === _norm(chave));
    if (hit) return _num(d[hit]);
  }
  return 0;
};

async function _membrosAtivos() {
  if (_cache.membros && (Date.now() - _cache.membros.em) < _TTL) return _cache.membros.dados;
  try {
    const r = await api('listar_membros', null, _tk());
    _cache.membros = { em: Date.now(), dados: r?.dados || [] };
  } catch (e) {
    _cache.offline = true;
    if (!_cache.membros) _cache.membros = { em: Date.now(), dados: [] };
  }
  return _cache.membros.dados;
}
const _membroAtivo = m => !String(m.excluido_em ?? '').trim() && !String(m.data_inativacao ?? '').trim();

async function _lancamentosAno(ano) {
  const hit = _cache.lanc[ano];
  if (hit && (Date.now() - hit.em) < _TTL) return hit.dados;
  try {
    const r = await api('listar_lancamentos', { ano: String(ano) }, _tk());
    _cache.lanc[ano] = { em: Date.now(), dados: r?.dados || [] };
  } catch (e) {
    _cache.offline = true;
    if (!hit) _cache.lanc[ano] = { em: Date.now(), dados: [] };
  }
  return _cache.lanc[ano].dados;
}

/* ---------- executores ---------- */
async function _execTotalPeriodo(intencao) {
  const per = intencao.periodo;
  const conta = intencao.conta;
  const mid = conta ? 'conta_livre' : (intencao.metrica || 'entradas');
  const rotulo = conta ? conta.rotulo : (METRICAS[mid]?.rotulo || mid);
  const linhas = (await _linhasMovimento(per)).filter(l =>
    _congBate(l.congregacao, intencao.congregacao) && _consBate(l.conselho, intencao.conselho));

  const alvo = intencao.congregacao || intencao.conselho || 'todo o campo';
  if (!linhas.length) {
    return { sucesso: true, tipo: 'sem_dados',
      texto: `Não encontrei lançamentos de ${rotulo} para ${alvo} em ${per.descricao}.`,
      fala: 'Não encontrei dados para esse período.', tabela: null, grafico: null };
  }

  const porMes = {};
  if (mid === 'saldo') {
    const porMesCong = {};
    for (const l of linhas) {
      const k = `${l.ano}-${l.mes_idx}-${l.congregacao}`;
      porMesCong[k] = l.saldo_campo;
    }
    for (const k of Object.keys(porMesCong)) {
      const [a, m] = k.split('-').map(Number);
      porMes[`${a}-${m}`] = (porMes[`${a}-${m}`] || 0) + porMesCong[k];
    }
  } else {
    for (const l of linhas) {
      const k = `${l.ano}-${l.mes_idx}`;
      porMes[k] = (porMes[k] || 0) + (conta ? _valorConta(l, conta.chave) : _valorMetrica(mid, l));
    }
  }
  const mesesPeriodo = _listaMeses(per);
  const mesesComDados = new Set(linhas.map(l => `${l.ano}-${l.mes_idx}`));
  const faltantes = mesesPeriodo.filter(([a, m]) => !mesesComDados.has(`${a}-${m}`));
  const mesesOrd = Object.keys(porMes).sort();
  const labels = mesesPeriodo.map(([a, m]) => `${MESES[m - 1].slice(0, 3)}/${String(a).slice(2)}`);
  const dados = mesesPeriodo.map(([a, m]) => mesesComDados.has(`${a}-${m}`) ? Math.round((porMes[`${a}-${m}`] || 0) * 100) / 100 : null);

  const escopo = intencao.congregacao ? ` da congregação ${intencao.congregacao}`
    : (intencao.conselho ? ` do ${intencao.conselho}` : ' de todo o campo');
  const nota = per.implicito ? ' (período assumido)' : '';
  const total = mid === 'saldo'
    ? (porMes[mesesOrd[mesesOrd.length - 1]] || 0)
    : Object.values(porMes).reduce((s, v) => s + v, 0);

  let texto = mid === 'saldo'
    ? `O ${rotulo}${escopo} em ${per.descricao}${nota} era de **${_moeda(total)}**.`
    : `O total de ${rotulo}${escopo} em ${per.descricao}${nota} foi de **${_moeda(total)}**.`;
  if (mesesOrd.length > 1 && mid !== 'saldo') {
    const best = mesesOrd.reduce((a, b) => porMes[a] > porMes[b] ? a : b);
    const worst = mesesOrd.reduce((a, b) => porMes[a] < porMes[b] ? a : b);
    const [ba, bm] = best.split('-').map(Number), [pa, pm] = worst.split('-').map(Number);
    texto += ` Melhor mês: ${MESES[bm - 1]}/${ba} (${_moeda(porMes[best])}). Menor: ${MESES[pm - 1]}/${pa} (${_moeda(porMes[worst])}).`;
  }
  if (intencao.media && mesesOrd.length) {
    texto += ` Média por mês com lançamento: **${_moeda(total / mesesOrd.length)}** (${mesesOrd.length} meses).`;
  }
  if (per.semanas || per.grao_dia) texto += ` _O fechamento financeiro é mensal — exibindo o mês inteiro._`;
  if (faltantes.length) texto += ` _Sem lançamentos em: ${faltantes.map(([a, m]) => `${MESES[m - 1].slice(0, 3)}/${a}`).join(', ')}._`;
  texto += ` _(${linhas.length} lançamentos somados.)_`;

  const tabela = { colunas: ['Período', rotulo], linhas: mesesPeriodo.map(([a, m]) =>
    [`${MESES[m - 1]}/${a}`, mesesComDados.has(`${a}-${m}`) ? _moeda(porMes[`${a}-${m}`] || 0) : '—']) };
  tabela.linhas.push([mid === 'saldo' ? 'ÚLTIMO SALDO' : 'TOTAL', _moeda(total)]);

  /* quebra por grupo: campo → por conselho; conselho → por congregação */
  let grafico = mesesOrd.length > 1 ? { tipo: 'linha', titulo: `${rotulo} — ${per.descricao}`, labels, datasets: [{ label: rotulo, dados }] } : null;
  if (!intencao.congregacao && mid !== 'saldo') {
    const nomeGrupo = intencao.conselho ? (l => (l.congregacao || '').trim() || '—')
                                        : (l => (l.conselho || '').trim() || '—');
    const porGrupo = {};
    for (const l of linhas) { const g = nomeGrupo(l); porGrupo[g] = (porGrupo[g] || 0) + (conta ? _valorConta(l, conta.chave) : _valorMetrica(mid, l)); }
    const grupos = Object.entries(porGrupo).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
    if (grupos.length > 1) {
      const rotGrupo = intencao.conselho ? 'congregação' : 'conselho';
      texto += `\n**Por ${rotGrupo}:** ` + grupos.map(([g, v]) => `${g} ${_moeda(v)}`).join(' · ');
      tabela.linhas.push(['', '']);
      for (const [g, v] of grupos) tabela.linhas.push([g.toUpperCase(), _moeda(v)]);
      grafico = { tipo: 'barra', titulo: `${rotulo} por ${rotGrupo} — ${per.descricao}`, labels: grupos.map(x => x[0]), datasets: [{ label: rotulo, dados: grupos.map(x => Math.round(x[1] * 100) / 100) }] };
    }
  }

  let perFala = per.descricao;
  if (per.ano_ini === per.ano_fim && per.mes_ini === 1 && per.mes_fim === 12 && perFala.startsWith('ano de')) perFala = String(per.ano_fim);
  return { sucesso: true, tipo: 'total_periodo', texto,
    fala: `${rotulo}${escopo} em ${perFala}: ${_moeda(total)}.`,
    total: Math.round(total * 100) / 100, tabela, grafico };
}

async function _execExtrato(intencao) {
  const per = intencao.periodo;
  const linhas = (await _linhasMovimento(per)).filter(l =>
    _congBate(l.congregacao, intencao.congregacao) && _consBate(l.conselho, intencao.conselho));
  const alvo = intencao.congregacao || intencao.conselho || 'todo o campo';
  if (!linhas.length) {
    return { sucesso: true, tipo: 'sem_dados', texto: `Sem dados de ${alvo} em ${per.descricao}.`, fala: 'Sem dados para o período.', tabela: null, grafico: null };
  }
  const entradas = {}, saidas = {}, ordemMes = {};
  let totE = 0, totS = 0;
  for (const l of linhas) {
    for (const [k, v] of Object.entries(l.det_e)) { entradas[k] = (entradas[k] || 0) + _num(v); }
    for (const [k, v] of Object.entries({ ...l.det_s, ...l.det_d })) { saidas[k] = (saidas[k] || 0) + _num(v); }
    totE += l.total_entradas; totS += l.total_despesas;
    ordemMes[`${l.ano}-${l.mes_idx}`] = l.saldo_campo;
  }
  const chavesMes = Object.keys(ordemMes).sort();
  const saldo = chavesMes.length ? ordemMes[chavesMes[chavesMes.length - 1]] : null;
  const linhasEnt = Object.entries(entradas).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, 'Entrada', _moeda(v)]);
  const linhasSai = Object.entries(saidas).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, 'Saída', _moeda(v)]);
  const rodape = [['TOTAL DE ENTRADAS', '', _moeda(totE)], ['TOTAL DE SAÍDAS', '', _moeda(totS)]];
  if (saldo !== null) rodape.push(['SALDO (último fechamento)', '', _moeda(saldo)]);
  const tabela = { colunas: ['Conta', 'Tipo', 'Valor'], linhas: [...linhasEnt, ...linhasSai, ...rodape] };
  const texto = `Extrato${intencao.congregacao ? ' da congregação ' + intencao.congregacao : (intencao.conselho ? ' do ' + intencao.conselho : ' de todo o campo')} em ${per.descricao}: **${linhas.length}** fechamentos, **${_moeda(totE)}** em entradas e **${_moeda(totS)}** em saídas.`
    + (per.semanas || per.grao_dia ? ' _O fechamento financeiro é mensal — exibindo o mês inteiro._' : '');
  const meses = chavesMes;
  const grafico = meses.length > 1 ? { tipo: 'linha', titulo: `Saldo — ${per.descricao}`, labels: meses.map(k => { const [a, m] = k.split('-'); return `${MESES[+m - 1].slice(0, 3)}/${String(a).slice(2)}`; }), datasets: [{ label: 'Saldo do campo', dados: meses.map(k => Math.round(ordemMes[k] * 100) / 100) }] } : null;
  return { sucesso: true, tipo: 'extrato', texto, fala: `Extrato de ${alvo}: ${_moeda(totE)} de entradas, ${_moeda(totS)} de saídas.`, tabela, grafico,
    titulo: `Extrato financeiro — ${alvo} — ${per.descricao}` };
}

async function _execRanking(intencao) {
  const per = intencao.periodo;
  const mid = intencao.metrica || 'entradas';
  const rotulo = METRICAS[mid]?.rotulo || mid;
  const linhas = await _linhasMovimento(per);
  const porCong = {};
  for (const l of linhas) {
    if (!_consBate(l.conselho, intencao.conselho)) continue;
    const nome = (l.congregacao || '').trim() || '(sem nome)';
    porCong[nome] = (porCong[nome] || 0) + _valorMetrica(mid, l);
  }
  const itens = Object.entries(porCong).filter(([, v]) => v);
  if (!itens.length) {
    return { sucesso: true, tipo: 'sem_dados', texto: `Sem dados de ${rotulo} em ${per.descricao}.`, fala: 'Sem dados para o período.', tabela: null, grafico: null };
  }
  const menor = /\b(menos|menor)\b/.test(_norm(intencao.pergunta));
  const ranking = itens.sort((a, b) => menor ? a[1] - b[1] : b[1] - a[1]).slice(0, 10);
  const texto = `**Ranking de ${rotulo} em ${per.descricao}:**\n` +
    ranking.map(([n, v], i) => `${i + 1}º **${n}** — ${_moeda(v)}`).join('\n');
  const tabela = { colunas: ['#', 'Congregação', rotulo], linhas: ranking.map(([n, v], i) => [i + 1, n, _moeda(v)]) };
  const grafico = { tipo: 'barra', titulo: `${rotulo} por congregação`, labels: ranking.map(x => x[0]), datasets: [{ label: rotulo, dados: ranking.map(x => Math.round(x[1] * 100) / 100) }] };
  const [n1, v1] = ranking[0];
  return { sucesso: true, tipo: 'ranking', texto, fala: `Em primeiro lugar: ${n1} com ${_moeda(v1)}.`, tabela, grafico,
    titulo: `Ranking de ${rotulo} por congregação — ${per.descricao}` };
}

async function _execMembros(intencao) {
  const ms = (await _membrosAtivos()).filter(_membroAtivo);
  const filtrados = ms.filter(m =>
    _congBate(m.congregacao, intencao.congregacao) && _consBate(m.conselho, intencao.conselho));
  const alvo = intencao.congregacao || intencao.conselho || 'todo o campo';
  const porCong = {};
  for (const m of filtrados) porCong[m.congregacao || '—'] = (porCong[m.congregacao || '—'] || 0) + 1;
  const itens = Object.entries(porCong).sort((a, b) => b[1] - a[1]);
  const texto = `Há **${filtrados.length}** membros ativos ${intencao.congregacao || intencao.conselho ? `em ${alvo}` : 'no sistema cadastrados'}.`;
  const tabela = itens.length ? { colunas: ['Congregação', 'Ativos'], linhas: itens.map(([n, v]) => [n, v]) } : null;
  const grafico = itens.length > 1 ? { tipo: 'barra', titulo: 'Membros ativos por congregação', labels: itens.map(x => x[0]), datasets: [{ label: 'Ativos', dados: itens.map(x => x[1]) }] } : null;
  return { sucesso: true, tipo: 'membros', texto, fala: `Existem ${filtrados.length} membros ativos.`, tabela, grafico };
}

async function _execDizimosMembro(intencao) {
  const busca = _norm(intencao.membro_busca || '');
  const ms = (await _membrosAtivos()).filter(_membroAtivo);
  const candidatos = ms.filter(m => {
    const n = _norm(m.nome);
    return busca && (n.includes(busca) || busca.split(' ').every(w => n.includes(w)));
  });
  if (!candidatos.length) {
    return { sucesso: true, tipo: 'sem_dados', texto: `Não encontrei membro com nome parecido com "${intencao.membro_busca}".`, fala: 'Membro não encontrado.', tabela: null, grafico: null };
  }
  if (candidatos.length > 1) {
    const lista = candidatos.slice(0, 12).map(m => `dízimos de ${m.nome}`);
    return { sucesso: true, tipo: 'desambiguacao',
      texto: `Encontrei **${candidatos.length}** membros parecidos. Qual deles?`,
      fala: `Encontrei ${candidatos.length} membros. Toque no nome na tela.`,
      sugestoes: lista, tabela: null, grafico: null };
  }
  const mem = candidatos[0];
  const memId = String(mem.id ?? '').replace(/\D/g, '');
  const per = intencao.periodo;
  const anos = new Set(); for (const [a] of _listaMeses(per)) anos.add(a);
  const lancs = [];
  for (const a of anos) {
    for (const r of await _lancamentosAno(a)) {
      if (String(r.id ?? '').replace(/\D/g, '') !== memId) continue;
      const mi = MESES.findIndex(m => _norm(m) === _norm(r.mes)) + 1;
      if (!mi) continue;
      const ym = (+r.ano || a) * 12 + mi;
      if (ym >= per.ano_ini * 12 + per.mes_ini && ym <= per.ano_fim * 12 + per.mes_fim && _passaSemana(per, r)) lancs.push(r);
    }
  }
  if (!lancs.length) {
    return { sucesso: true, tipo: 'sem_dados',
      texto: `**${mem.nome}** (${mem.congregacao || '—'}) não tem lançamentos em ${_descPer(per)}.`,
      fala: 'Sem lançamentos no período.', tabela: null, grafico: null };
  }
  const _mi = m => MESES.findIndex(x => _norm(x) === _norm(m));
  lancs.sort((a, b) => (+a.ano - +b.ano) || (_mi(a.mes) - _mi(b.mes)) || String(a.semana).localeCompare(String(b.semana)));

  /* 'o irmão X dizima pra onde?' — resumo por congregação destino */
  if (intencao.destino_pessoa) {
    const porDest = {};
    for (const r of lancs) {
      const d = r.destino_congregacao || r.destino_conselho || mem.congregacao || '—';
      (porDest[d] ||= { n: 0, v: 0 }); porDest[d].n++; porDest[d].v += _num(r.valor);
    }
    const partes = Object.entries(porDest).sort((a, b) => b[1].v - a[1].v);
    const texto = `**${mem.nome}** lançou em ${_descPer(per)} para: ` +
      partes.map(([d, s]) => `**${d}** (${s.n}×, ${_moeda(s.v)})`).join(' · ') + '.';
    return { sucesso: true, tipo: 'dizimos_membro', texto,
      fala: `${mem.nome} dizima principalmente para ${partes[0][0]}.`,
      tabela: { colunas: ['Destino', 'Lançamentos', 'Total'], linhas: partes.map(([d, s]) => [d, s.n, _moeda(s.v)]) }, grafico: null };
  }
  const total = lancs.reduce((s, r) => s + _num(r.valor), 0);
  /* fidelidade: em quantos meses do período ele contribuiu */
  const mesesPeriodo = _listaMeses(per);
  const mesesContrib = new Set(lancs.map(r => `${(+r.ano || 0)}-${_mi(r.mes)}`));
  const fidel = mesesPeriodo.length ? Math.round(mesesContrib.size / mesesPeriodo.length * 100) : 0;
  const destinos = [...new Set(lancs.map(r => r.destino_congregacao || r.destino_conselho).filter(Boolean))];
  const tabela = { colunas: ['Mês', 'Semana', 'Valor', 'Status', 'Destino'],
    linhas: lancs.map(r => [`${r.mes}/${r.ano}`, r.semana, _moeda(r.valor), r.status || '—', r.destino_congregacao || r.destino_conselho || mem.congregacao || '—']) };
  const texto = `**${mem.nome}** (${mem.congregacao || '—'}) tem **${lancs.length}** lançamentos em ${_descPer(per)}, totalizando **${_moeda(total)}**.`
    + ` Fidelidade: contribuiu em **${mesesContrib.size} de ${mesesPeriodo.length} meses** (${fidel}%).`
    + (destinos.length ? ` Destino: ${destinos.join(', ')}.` : '');
  const grafico = { tipo: 'barra', titulo: `Lançamentos — ${mem.nome}`, labels: lancs.map(r => `${String(r.mes).slice(0, 3)}·${r.semana}`), datasets: [{ label: 'Valor', dados: lancs.map(r => _num(r.valor)) }] };
  return { sucesso: true, tipo: 'dizimos_membro', texto,
    fala: `${mem.nome} tem ${lancs.length} lançamentos, total ${_moeda(total)}. Contribuiu em ${mesesContrib.size} de ${mesesPeriodo.length} meses.`, tabela, grafico,
    titulo: `Extrato de fidelidade — ${mem.nome} — ${per.descricao}` };
}

/* ---------- comparativo / tendências / projeção ---------- */
function _todasCongregacoes(t) {
  const q = _normC(t); const out = [];
  for (const [nome, chave] of Catalogo.nomes) {
    if (chave.length >= 4 && q.includes(chave) && !out.includes(nome)) out.push(nome);
  }
  for (const [alias, oficial] of Object.entries(ALIAS_CONG)) {
    if (new RegExp('(?<![a-z0-9])' + _norm(alias).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z0-9])').test(t)) {
      const nome = Catalogo.porChave[_normC(oficial)] || oficial;
      if (!out.includes(nome)) out.push(nome);
    }
  }
  return out;
}

async function _serieMeses(per, congregacao, conselho, conta, mid) {
  const linhas = (await _linhasMovimento(per)).filter(l =>
    _congBate(l.congregacao, congregacao) && _consBate(l.conselho, conselho));
  const porMes = {};
  for (const l of linhas) {
    const k = `${l.ano}-${l.mes_idx}`;
    porMes[k] = (porMes[k] || 0) + (conta ? _valorConta(l, conta.chave) : _valorMetrica(mid, l));
  }
  return { linhas, porMes };
}
const _rotComp = (conta, mid) => conta ? conta.rotulo : (METRICAS[mid]?.rotulo || mid);
const _mesLabel = k => { const [a, m] = k.split('-').map(Number); return `${MESES[m - 1].slice(0, 3)}/${String(a).slice(2)}`; };
const _varPct = (a, b) => b ? ((a - b) / Math.abs(b) * 100) : null;
const _fmtVar = v => v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}%`;

async function _execComparativo(intencao) {
  const per = intencao.periodo;
  const conta = intencao.conta;
  const mid = conta ? 'conta_livre' : (['entradas', 'ofertas', 'dizimos', 'despesas', 'saldo'].includes(intencao.metrica) ? intencao.metrica : 'entradas');
  const rotulo = _rotComp(conta, mid);
  const t = _norm(intencao.pergunta || '');
  const alvos = _todasCongregacoes(t);
  if (!alvos.length && intencao.congregacao) alvos.push(intencao.congregacao);
  const alvo = alvos[0] || null;
  const escopo = alvo ? ` de ${alvo}` : (intencao.conselho ? ` do ${intencao.conselho}` : ' de todo o campo');

  /* projeção: "vai fechar o ano com quanto", "tendência", "ritmo" */
  if (intencao.comp_sub === 'projecao') {
    const { linhas, porMes } = await _serieMeses(per, alvo, intencao.conselho, conta, mid);
    if (!linhas.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem dados de ${rotulo}${escopo} em ${per.descricao}.`, fala: 'Sem dados.', tabela: null, grafico: null };
    const mesesComDados = Object.keys(porMes);
    const total = Object.values(porMes).reduce((s, v) => s + v, 0);
    const media = total / mesesComDados.length;
    const mesesPer = _listaMeses(per).length;
    const projecao = media * mesesPer;
    const chaves = mesesComDados.sort();
    const texto = `Projeção de ${rotulo}${escopo} para ${per.descricao}: **${_moeda(projecao)}**`
      + ` — média de ${_moeda(media)}/mês em ${mesesComDados.length} meses fechados (${_moeda(total)} até agora).`
      + ` _Projeção linear pela média atual, sem sazonalidade._`;
    const labels = chaves.map(_mesLabel); labels.push('projeção');
    const dados = chaves.map(k => Math.round(porMes[k] * 100) / 100); dados.push(Math.round(projecao * 100) / 100);
    const grafico = { tipo: 'barra', titulo: `${rotulo} — realizado + projeção`, labels, datasets: [{ label: rotulo, dados }] };
    const tabela = { colunas: ['Mês', rotulo], linhas: chaves.map(k => [_mesLabel(k), _moeda(porMes[k])]) };
    tabela.linhas.push(['MÉDIA MENSAL', _moeda(media)], [`PROJEÇÃO ${mesesPer} MESES`, _moeda(projecao)]);
    return { sucesso: true, tipo: 'comparativo', texto,
      fala: `Projeção de ${rotulo}: ${_moeda(projecao)}, média ${_moeda(media)} por mês.`, tabela, grafico };
  }

  /* dois alvos explícitos: "compara a sede com a filadélfia" */
  if (alvos.length >= 2) {
    const [a1, a2] = alvos;
    const s1 = await _serieMeses(per, a1, intencao.conselho, conta, mid);
    const s2 = await _serieMeses(per, a2, intencao.conselho, conta, mid);
    if (!s1.linhas.length && !s2.linhas.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem dados de ${a1} nem ${a2} em ${per.descricao}.`, fala: 'Sem dados.', tabela: null, grafico: null };
    const t1 = Object.values(s1.porMes).reduce((s, v) => s + v, 0);
    const t2 = Object.values(s2.porMes).reduce((s, v) => s + v, 0);
    const dif = _varPct(t1, t2);
    const maior = t1 >= t2 ? a1 : a2;
    const texto = `**${a1}**: ${_moeda(t1)} · **${a2}**: ${_moeda(t2)} (${rotulo}, ${per.descricao}).`
      + ` ${maior} está na frente — diferença de ${_moeda(Math.abs(t1 - t2))} (${_fmtVar(dif)} de ${a1} sobre ${a2}).`;
    const chaves = [...new Set([...Object.keys(s1.porMes), ...Object.keys(s2.porMes)])].sort();
    const tabela = { colunas: ['Mês', a1, a2], linhas: chaves.map(k => [_mesLabel(k), _moeda(s1.porMes[k] || 0), _moeda(s2.porMes[k] || 0)]) };
    tabela.linhas.push(['TOTAL', _moeda(t1), _moeda(t2)]);
    const grafico = { tipo: 'linha', titulo: `${rotulo} — ${a1} × ${a2}`, labels: chaves.map(_mesLabel),
      datasets: [{ label: a1, dados: chaves.map(k => Math.round((s1.porMes[k] || 0) * 100) / 100) },
                 { label: a2, dados: chaves.map(k => Math.round((s2.porMes[k] || 0) * 100) / 100) }] };
    return { sucesso: true, tipo: 'comparativo', texto,
      fala: `${a1}: ${_moeda(t1)}. ${a2}: ${_moeda(t2)}. ${maior} na frente.`, tabela, grafico };
  }

  /* um alvo (ou campo) contra o mesmo período do ano anterior */
  const perA = { ano_ini: per.ano_ini - 1, mes_ini: per.mes_ini, ano_fim: per.ano_fim - 1, mes_fim: per.mes_fim,
    descricao: `${MESES[per.mes_ini - 1]}/${per.ano_ini - 1}${per.mes_fim !== per.mes_ini || per.ano_fim !== per.ano_ini ? ' a ' + MESES[per.mes_fim - 1] + '/' + (per.ano_fim - 1) : ''}` };
  const sA = await _serieMeses(perA, alvo, intencao.conselho, conta, mid);
  const sB = await _serieMeses(per, alvo, intencao.conselho, conta, mid);
  if (!sA.linhas.length && !sB.linhas.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem dados de ${rotulo}${escopo} nos dois períodos.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const tA = Object.values(sA.porMes).reduce((s, v) => s + v, 0);
  const tB = Object.values(sB.porMes).reduce((s, v) => s + v, 0);
  const difAno = _varPct(tB, tA);
  const direcao = tB > tA ? 'cresceu' : (tB < tA ? 'caiu' : 'ficou estável');
  const texto = `${rotulo}${escopo}: **${_moeda(tB)}** em ${per.descricao} vs **${_moeda(tA)}** no mesmo período de ${per.ano_ini - 1} — ${direcao} **${_fmtVar(difAno)}** (${_moeda(Math.abs(tB - tA))}).`
    + (!tA ? ' _Sem base no ano anterior pra comparar percentual._' : '');
  const chavesB = Object.keys(sB.porMes).sort();
  const tabela = { colunas: ['Mês', `${per.ano_ini - 1}`, `${per.ano_ini}`],
    linhas: chavesB.map(k => { const [a, m] = k.split('-').map(Number); const kA = `${a - 1}-${m}`; return [_mesLabel(k), sA.porMes[kA] != null ? _moeda(sA.porMes[kA]) : '—', _moeda(sB.porMes[k])]; }) };
  tabela.linhas.push(['TOTAL', _moeda(tA), _moeda(tB)]);
  const grafico = { tipo: 'linha', titulo: `${rotulo} — ${per.ano_ini - 1} × ${per.ano_ini}`, labels: chavesB.map(_mesLabel),
    datasets: [{ label: String(per.ano_ini - 1), dados: chavesB.map(k => { const [a, m] = k.split('-').map(Number); return Math.round((sA.porMes[`${a - 1}-${m}`] || 0) * 100) / 100; }) },
               { label: String(per.ano_ini), dados: chavesB.map(k => Math.round(sB.porMes[k] * 100) / 100) }] };
  return { sucesso: true, tipo: 'comparativo', texto,
    fala: `${rotulo}: ${_moeda(tB)} contra ${_moeda(tA)} no ano anterior. ${direcao}.`, tabela, grafico };
}

/* ---------- análise pastoral de dizimistas ---------- */
async function _execDizimistasAnalise(intencao) {
  const per = intencao.periodo;
  const sub = intencao.diz_sub || 'fieis';
  const ms = (await _membrosAtivos()).filter(_membroAtivo);
  const porId = {};
  for (const m of ms) {
    const id = String(m.id ?? '').replace(/\D/g, '');
    if (id && _congBate(m.congregacao, intencao.congregacao) && _consBate(m.conselho, intencao.conselho)) porId[id] = m;
  }
  const anos = new Set(); for (const [a] of _listaMeses(per)) anos.add(a);
  const stats = {};
  let maxYm = -1;
  for (const a of anos) {
    for (const r of await _lancamentosAno(a)) {
      const id = String(r.id ?? '').replace(/\D/g, '');
      const m = porId[id]; if (!m) continue;
      const mi = MESES.findIndex(x => _norm(x) === _norm(r.mes)) + 1; if (!mi) continue;
      const ym = (+r.ano || a) * 12 + mi;
      if (ym > maxYm) maxYm = ym;
      const st = stats[id] ||= { m, meses: new Set(), total: 0, ultimo: -1, primeiro: Infinity };
      st.meses.add(ym);
      if (_passaSemana(per, r)) st.total += _num(r.valor);
      if (ym > st.ultimo) st.ultimo = ym;
      if (ym < st.primeiro) st.primeiro = ym;
    }
  }
  const escopo = intencao.congregacao || intencao.conselho || 'todo o campo';
  const descYm = ym => ym > 0 ? `${MESES[(ym % 12 || 12) - 1]}/${Math.floor((ym - 1) / 12)}` : '—';
  const mesesPer = _listaMeses(per).length;
  const ini = per.ano_ini * 12 + per.mes_ini, fim = per.ano_fim * 12 + per.mes_fim;
  /* meses dentro da janela — 'fieis jan a jul' não pode contar outubro */
  for (const s of Object.values(stats)) {
    s.mesesPer = [...s.meses].filter(y => y >= ini && y <= fim).length;
    s.totalPer = 0;
  }
  for (const a of anos) {
    for (const r of await _lancamentosAno(a)) {
      const id = String(r.id ?? '').replace(/\D/g, '');
      const s = stats[id]; if (!s) continue;
      const mi = MESES.findIndex(x => _norm(x) === _norm(r.mes)) + 1; if (!mi) continue;
      const ym = (+r.ano || a) * 12 + mi;
      if (ym >= ini && ym <= fim && _passaSemana(per, r)) s.totalPer += _num(r.valor);
    }
  }
  const lim = intencao.diz_top || (intencao.listar_todos ? 40 : 15);
  let itens, colunas, linhas, titulo;
  if (sub === 'ausentes') {
    /* contribuía antes mas está há 2+ meses sem lançar (recorte: último mês com dados) */
    const limite = maxYm - 1;
    itens = Object.values(stats).filter(s => s.ultimo > 0 && s.ultimo <= limite - 1)
      .sort((a, b) => a.ultimo - b.ultimo).slice(0, lim);
    titulo = `Dizimistas que pararam de contribuir — ${escopo}`;
    colunas = ['Nome', 'Congregação', 'Último lanç.', 'Total no ano'];
    linhas = itens.map(s => [s.m.nome, s.m.congregacao || '—', descYm(s.ultimo), _moeda(s.total)]);
  } else if (sub === 'novos') {
    itens = Object.values(stats).filter(s => s.primeiro >= ini && s.primeiro <= fim)
      .sort((a, b) => b.primeiro - a.primeiro).slice(0, lim);
    titulo = `Novos dizimistas em ${_descPer(per)} — ${escopo}`;
    colunas = ['Nome', 'Congregação', 'Desde', 'Meses', 'Total'];
    linhas = itens.map(s => [s.m.nome, s.m.congregacao || '—', descYm(s.primeiro), s.meses.size, _moeda(s.total)]);
  } else if (sub === 'irregulares') {
    /* contribuiu no período, mas não em todos os meses — 'de vez em quando' */
    itens = Object.values(stats).filter(s => s.mesesPer > 0 && s.mesesPer < mesesPer)
      .sort((a, b) => (a.mesesPer - b.mesesPer) || (b.totalPer - a.totalPer)).slice(0, lim);
    titulo = `Dizimistas irregulares em ${_descPer(per)} — ${escopo}`;
    colunas = ['#', 'Nome', 'Congregação', `Meses (de ${mesesPer})`, 'Total'];
    linhas = itens.map((s, i) => [i + 1, s.m.nome, s.m.congregacao || '—', s.mesesPer, _moeda(s.totalPer)]);
  } else if (sub === 'menos') {
    itens = Object.values(stats).filter(s => s.mesesPer > 0)
      .sort((a, b) => (a.mesesPer - b.mesesPer) || (a.totalPer - b.totalPer)).slice(0, lim);
    titulo = `Dizimistas que menos contribuíram em ${_descPer(per)} — ${escopo}`;
    colunas = ['#', 'Nome', 'Congregação', `Meses (de ${mesesPer})`, 'Total'];
    linhas = itens.map((s, i) => [i + 1, s.m.nome, s.m.congregacao || '—', s.mesesPer, _moeda(s.totalPer)]);
  } else {
    itens = Object.values(stats).filter(s => s.mesesPer > 0)
      .sort((a, b) => (b.mesesPer - a.mesesPer) || (b.totalPer - a.totalPer)).slice(0, lim);
    titulo = intencao.diz_top
      ? `Top ${intencao.diz_top} dizimistas em ${_descPer(per)} — ${escopo}`
      : intencao.listar_todos
      ? `Dizimistas ${intencao.congregacao || intencao.conselho ? 'de ' + escopo : 'do campo'} em ${_descPer(per)}`
      : `Dizimistas mais fiéis em ${_descPer(per)} — ${escopo}`;
    colunas = ['#', 'Nome', 'Congregação', `Meses (de ${mesesPer})`, 'Total'];
    linhas = itens.map((s, i) => [i + 1, s.m.nome, s.m.congregacao || '—', s.mesesPer, _moeda(s.totalPer)]);
  }
  if (!itens.length) {
    return { sucesso: true, tipo: 'sem_dados',
      texto: sub === 'ausentes' ? `Nenhum dizimista parou de contribuir — todos lançaram no último mês com dados.` : `Sem dados de dizimistas ${intencao.congregacao || intencao.conselho ? 'em ' + escopo : ''} em ${per.descricao}.`,
      fala: 'Sem dados para essa análise.', tabela: null, grafico: null };
  }
  const texto = `**${titulo}:**\n` + itens.slice(0, intencao.listar_todos ? 30 : 10).map((s, i) =>
    sub === 'ausentes' ? `• **${s.m.nome}** — último: ${descYm(s.ultimo)}`
    : sub === 'novos' ? `• **${s.m.nome}** — desde ${descYm(s.primeiro)} (${_moeda(s.total)})`
    : `${i + 1}º **${s.m.nome}** — ${s.mesesPer}/${mesesPer} meses · ${_moeda(s.totalPer)}`).join('\n');
  const grafico = ['fieis', 'menos'].includes(sub) && itens.length > 1
    ? { tipo: 'barra', titulo: 'Meses contribuídos', labels: itens.slice(0, 10).map(s => s.m.nome.split(' ').slice(0, 2).join(' ')), datasets: [{ label: 'Meses', dados: itens.slice(0, 10).map(s => s.mesesPer) }] }
    : null;
  return { sucesso: true, tipo: 'dizimistas_analise', texto,
    fala: `${itens.length} dizimistas encontrados. Primeiro: ${itens[0].m.nome}.`,
    tabela: { colunas, linhas }, grafico };
}

/* ---------- ações (abrir tela / pdf / compartilhar / log) ---------- */
const LS_LOG = 'sia_log';
/* 91. log categorizado por tipo de falha */
const _CAT_LOG = { nao_entendi: 'interpretacao', confianca_baixa: 'interpretacao',
  sem_dados: 'dados', feedback_neg: 'feedback', feedback_pos: 'feedback', ok: 'uso' };
function _siaLog(tipo, dados) {
  try {
    if (dados && typeof dados.pergunta === 'string' && dados.pergunta.length > 140)
      dados = { ...dados, pergunta: dados.pergunta.slice(0, 140) };
    const arr = JSON.parse(localStorage.getItem(LS_LOG) || '[]');
    arr.push({ em: new Date().toISOString(), tipo, cat: _CAT_LOG[tipo] || 'uso', ...dados });
    localStorage.setItem(LS_LOG, JSON.stringify(arr.slice(-400)));
  } catch (e) {}
}

function _execAbrir(intencao) {
  const t = intencao.tela;
  const entrada = (t && typeof t === 'object') ? t : null;
  const mod = entrada ? entrada.mod : (t || 'dashboard');
  const nome = entrada ? entrada.nome : mod;
  setTimeout(() => {
    try { siaFechar(); } catch (e) {}
    try {
      if (mod === '_perfil') abrirMeuPerfil();
      else if (mod === '_tema') abrirModalTema();
      else if (mod === '_ajuda') (typeof ajudaAbrir === 'function' ? ajudaAbrir('dashboard') : toast('Ajuda disponível no botão ? de cada tela.'));
      else mudarVisao(mod);
    } catch (e) {}
    /* aba dentro do módulo — finAba cobre financeiro E dizimistas; gestaoAba cobre gestão */
    if (entrada?.aba) setTimeout(() => {
      try {
        /* deep-link com filtro — mobile: estado F antes do render da aba */
        const ehSemanal = entrada.nome === 'Lançamentos Semanais' || entrada.aba === 'semanal' || entrada.aba === 'lancamentos';
        const ehRol = entrada.nome === 'Rol de Dizimistas' || entrada.aba === 'rol' || entrada.aba === 'membros';
        const per = intencao.periodo;
        if (ehSemanal && typeof F !== 'undefined' && F.sem) {
          if (per && per.ano_ini === per.ano_fim && per.mes_ini === per.mes_fim) {
            F.sem.ano = String(per.ano_ini); F.sem.mes = MESES[per.mes_ini - 1];
          }
          if (intencao.congregacao) F.sem.congregacao = intencao.congregacao;
          if (intencao.abrir_semana) F.sem.semana = intencao.abrir_semana;
        }
        if (ehRol && intencao.membro_busca && typeof F !== 'undefined' && F.filtros) {
          F.filtros.busca = intencao.membro_busca;
          F.filtros.status = 'Todos'; F.filtros.conselho = 'Todos'; F.filtros.congregacao = 'Todas';
        }
        if (mod === 'gestao' && typeof gestaoAba === 'function') gestaoAba(entrada.aba);
        else if (mod === 'missoes' && typeof missoesAba === 'function') missoesAba(entrada.aba);
        else if (typeof finAba === 'function') finAba(entrada.aba);
        /* deep-link com filtro — desktop: inputs filtro-* criados pelo render da aba */
        if (ehSemanal) setTimeout(() => {
          try {
            const setV = (id, v) => { const e2 = document.getElementById(id); if (e2 && v) e2.value = v; };
            if (per && per.ano_ini === per.ano_fim && per.mes_ini === per.mes_fim) {
              setV('filtro-lanc-ano', String(per.ano_ini)); setV('filtro-lanc-mes', MESES[per.mes_ini - 1]);
            }
            if (intencao.abrir_semana) setV('filtro-lanc-semana', intencao.abrir_semana.replace(/Semana\s*/i, '') + 'ª Semana');
            if (intencao.congregacao) setV('filtro-lanc-congregacao', intencao.congregacao);
            if (typeof carregarTabelaLancamentos === 'function') carregarTabelaLancamentos();
          } catch (e) {}
        }, 500);
        if (ehRol && intencao.membro_busca) setTimeout(() => {
          try {
            const e2 = document.getElementById('filtro-membros-busca'); if (e2) e2.value = intencao.membro_busca;
            if (typeof carregarTabelaMembros === 'function') carregarTabelaMembros();
          } catch (e) {}
        }, 500);
      } catch (e) {}
    }, 450);
    if (typeof toast === 'function') toast(`Abrindo ${nome}…`);
  }, 900);
  const onde = entrada?.aba ? `**${_nomeModulo(mod)}** → **${entrada.nome}**` : `**${nome}**`;
  return { sucesso: true, tipo: 'acao', texto: `Abrindo ${onde} pra você.`, fala: `Abrindo ${nome}.`, tabela: null, grafico: null };
}

/* 'onde fica X?' — aponta o caminho no app e oferece abrir */
function _execLocalizarUI(e) {
  const onde = e.aba ? `**${_nomeModulo(e.mod)}** → **${e.nome}**` : `**${e.nome}**`;
  return { sucesso: true, tipo: 'localizar',
    texto: `${e.nome} fica em ${onde} — ${e.desc}. Quer que eu abra?`,
    fala: `${e.nome} fica em ${_nomeModulo(e.mod)}.`,
    sugestoes: [`abre ${e.chaves[0]}`], tabela: null, grafico: null };
}

/* Contas do Campo — programação de despesas fixas + cartão (dados reais) */
const _ehCartaoDesp = d => /cartao/i.test(d.forma || '') || /cart/i.test(d.categoria || '');
const _vencBr = v => { const m = String(v || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}` : (v || '—'); };
async function _execDespesasFixas(intencao) {
  const per = intencao.periodo;
  const a = per.ano_fim, m = per.mes_fim; /* a programação é por mês — usa o último do período */
  let ds = [];
  try {
    const r = await api('listar_despesas_fixas', { ano: String(a), mes: MESES[m - 1] }, _tk());
    ds = r?.ok ? (r.despesas || []) : [];
  } catch (e) { ds = []; }
  const ui = _buscarUI('contas do campo');
  const sugestaoAbrir = ui ? [`abre ${ui.chaves[0]}`] : [];
  if (intencao.so_cartao) ds = ds.filter(_ehCartaoDesp);
  const nomeMes = `${MESES[m - 1]}/${a}`;
  if (!ds.length) {
    return { sucesso: true, tipo: 'sem_dados',
      texto: `Não há ${intencao.so_cartao ? 'lançamentos de cartão' : 'despesas programadas'} em **${nomeMes}**. Isso se configura em **Financeiro → Contas do Campo**. Quer que eu abra?`,
      fala: 'Nada programado nesse mês.', sugestoes: sugestaoAbrir, tabela: null, grafico: null };
  }
  const hojeD = new Date(); hojeD.setHours(0, 0, 0, 0);
  const vencida = d => !d.pago_em && d.vencimento && new Date(String(d.vencimento).slice(0, 10) + 'T00:00:00') < hojeD;
  const pagas = ds.filter(d => d.pago_em), pend = ds.filter(d => !d.pago_em);
  const tot = ds.reduce((s, d) => s + _num(d.valor_previsto), 0);
  const totPago = pagas.reduce((s, d) => s + _num(d.valor_previsto), 0);
  const totPend = pend.reduce((s, d) => s + _num(d.valor_previsto), 0);
  const vencidas = pend.filter(vencida);
  /* ordenação igual à tela: pendentes por vencimento, pagas por último */
  const ord = d => (d.pago_em ? 1e12 : 0) + (() => { const mm = String(d.vencimento || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})/); return mm ? +(mm[1] + mm[2] + mm[3]) : 99991231; })();
  ds = [...ds].sort((x, y) => ord(x) - ord(y));
  const rotulo = intencao.so_cartao ? 'Cartão do campo' : 'Programação de despesas';
  let texto = `**${rotulo} — ${nomeMes}:** ${ds.length} lançamento(s), previsto **${_moeda(tot)}**.`
    + ` Pagas: ${pagas.length} (${_moeda(totPago)}) · Pendentes: ${pend.length} (${_moeda(totPend)})`
    + (vencidas.length ? ` — **${vencidas.length} vencida(s)!**` : '') + '.';
  const tabela = { colunas: ['Descrição', 'Vencimento', 'Previsto', 'Status'],
    linhas: ds.map(d => [d.descricao || '—', _vencBr(d.vencimento), _moeda(d.valor_previsto),
      d.pago_em ? '✔ paga' : (vencida(d) ? '⚠ vencida' : 'pendente')]) };
  return { sucesso: true, tipo: 'despesas_fixas', texto,
    fala: `${rotulo} de ${nomeMes}: ${pend.length} pendente(s), ${_moeda(totPend)} a pagar.`,
    sugestoes: [...sugestaoAbrir, 'e do mês passado?', 'extrato de despesas'], tabela, grafico: null };
}

/* ---------- cadastro de pessoas: rol / novos / inativos / aniversariantes / contato ---------- */
async function _buscarMembro(nome) {
  const busca = _norm(nome || '');
  const ms = (await _membrosAtivos()).filter(_membroAtivo);
  return ms.filter(m => {
    const n = _norm(m.nome);
    return busca && (n.includes(busca) || busca.split(' ').every(w => n.includes(w)));
  });
}
const _isoYM = d => { const s = String(d || ''); const m = s.match(/(\d{4})-(\d{2})/) || s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null; return m.length === 3 ? [+m[1], +m[2]] : [+m[3], +m[2]]; };
const _dataCadastro = m => m.data_cadastro || m.criado_em || m.created_at || m.cadastrado_em || '';
const _dataNasc = m => m.data_nascimento || m.nascimento || m.aniversario || '';
const _dataBr = iso => { const s = String(iso || '').slice(0, 10); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || '—'); };

async function _execCadastroMembros(intencao) {
  const per = intencao.periodo;
  const sub = intencao.cad_sub || 'rol';
  const todos = await _membrosAtivos();
  const escopo = intencao.congregacao || intencao.conselho || 'todo o campo';
  const noEscopo = m => _congBate(m.congregacao, intencao.congregacao) && _consBate(m.conselho, intencao.conselho);
  const ativos = todos.filter(_membroAtivo).filter(noEscopo);

  if (sub === 'rol') {
    if (!ativos.length) return { sucesso: true, tipo: 'sem_dados', texto: `Nenhum membro ativo em ${escopo}.`, fala: 'Sem membros ativos.', tabela: null, grafico: null };
    const nomes = ativos.map(m => m.nome).sort((a, b) => a.localeCompare(b));
    const texto = `**${ativos.length} membros ativos em ${escopo}:**\n` + nomes.slice(0, 30).map(n => `• ${n}`).join('\n')
      + (nomes.length > 30 ? `\n_…e mais ${nomes.length - 30}._` : '');
    return { sucesso: true, tipo: 'cadastro_membros', texto,
      fala: `${ativos.length} membros ativos em ${escopo}.`,
      tabela: { colunas: ['Nome', 'Congregação', 'Telefone'], linhas: nomes.map(n => { const m = ativos.find(x => x.nome === n); return [n, m.congregacao || '—', m.telefone || '—']; }) }, grafico: null };
  }

  if (sub === 'inativos') {
    const inativos = todos.filter(m => !_membroAtivo(m)).filter(noEscopo);
    if (!inativos.length) return { sucesso: true, tipo: 'sem_dados', texto: `Nenhum membro inativo/desligado em ${escopo}.`, fala: 'Ninguém inativo.', tabela: null, grafico: null };
    const texto = `**${inativos.length} membros inativos em ${escopo}:**\n` +
      inativos.slice(0, 30).map(m => `• **${m.nome}**${m.data_inativacao ? ' — inativado ' + _dataBr(m.data_inativacao) : ''}`).join('\n');
    return { sucesso: true, tipo: 'cadastro_membros', texto, fala: `${inativos.length} membros inativos.`,
      tabela: { colunas: ['Nome', 'Congregação', 'Inativado em'], linhas: inativos.map(m => [m.nome, m.congregacao || '—', _dataBr(m.data_inativacao)]) }, grafico: null };
  }

  if (sub === 'novos') {
    const comData = ativos.map(m => ({ m, ym: _isoYM(_dataCadastro(m)) })).filter(x => x.ym);
    if (!comData.length) {
      return { sucesso: true, tipo: 'sem_dados',
        texto: `O cadastro dos membros não registra a data de entrada — não dá pra listar "novos" por cadastro. Mas consigo mostrar **novos dizimistas** (quem começou a contribuir no período). Quer?`,
        fala: 'Sem data de cadastro no sistema.', sugestoes: ['novos dizimistas em 2026'], tabela: null, grafico: null };
    }
    const ini = per.ano_ini * 12 + per.mes_ini, fim = per.ano_fim * 12 + per.mes_fim;
    const novos = comData.filter(x => x.ym[0] * 12 + x.ym[1] >= ini && x.ym[0] * 12 + x.ym[1] <= fim)
      .sort((a, b) => (b.ym[0] * 12 + b.ym[1]) - (a.ym[0] * 12 + a.ym[1]));
    if (!novos.length) return { sucesso: true, tipo: 'sem_dados', texto: `Nenhum membro novo cadastrado em ${_descPer(per)} — ${escopo}.`, fala: 'Sem novos cadastros no período.', tabela: null, grafico: null };
    const texto = `**${novos.length} membros novos em ${_descPer(per)} — ${escopo}:**\n` +
      novos.slice(0, 30).map(x => `• **${x.m.nome}** — cadastrado ${_dataBr(_dataCadastro(x.m))}`).join('\n');
    return { sucesso: true, tipo: 'cadastro_membros', texto, fala: `${novos.length} novos membros.`,
      tabela: { colunas: ['Nome', 'Congregação', 'Cadastrado em'], linhas: novos.map(x => [x.m.nome, x.m.congregacao || '—', _dataBr(_dataCadastro(x.m))]) }, grafico: null };
  }

  if (sub === 'aniversario') {
    const comNasc = ativos.map(m => ({ m, ym: _isoYM(_dataNasc(m)) })).filter(x => x.ym);
    if (!comNasc.length) {
      return { sucesso: true, tipo: 'sem_dados',
        texto: `O cadastro dos membros não tem **data de nascimento** — não consigo listar aniversariantes. Isso se cadastra no Rol de Dizimistas.`,
        fala: 'Sem data de nascimento no cadastro.', tabela: null, grafico: null };
    }
    const mesesPer = new Set(_listaMeses(per).map(([, m]) => m));
    const anivers = comNasc.filter(x => mesesPer.has(x.ym[1])).sort((a, b) => a.ym[1] - b.ym[1]);
    if (!anivers.length) return { sucesso: true, tipo: 'sem_dados', texto: `Nenhum aniversariante em ${_descPer(per)} — ${escopo}.`, fala: 'Sem aniversariantes.', tabela: null, grafico: null };
    const texto = `**Aniversariantes em ${_descPer(per)} — ${escopo}:**\n` +
      anivers.map(x => `• **${x.m.nome}** — ${_dataBr(_dataNasc(x.m)).slice(0, 5)}`).join('\n');
    return { sucesso: true, tipo: 'cadastro_membros', texto, fala: `${anivers.length} aniversariantes.`,
      tabela: { colunas: ['Nome', 'Congregação', 'Nascimento'], linhas: anivers.map(x => [x.m.nome, x.m.congregacao || '—', _dataBr(_dataNasc(x.m))]) }, grafico: null };
  }
}

/* 'telefone do irmão X' — dados do cadastro */
async function _execContatoMembro(intencao) {
  const candidatos = await _buscarMembro(intencao.membro_busca);
  if (!candidatos.length) return { sucesso: true, tipo: 'sem_dados', texto: `Não encontrei membro parecido com "${intencao.membro_busca}".`, fala: 'Membro não encontrado.', tabela: null, grafico: null };
  if (candidatos.length > 1) {
    const lista = candidatos.slice(0, 12).map(m => `telefone de ${m.nome}`);
    return { sucesso: true, tipo: 'desambiguacao', texto: `Encontrei **${candidatos.length}** membros parecidos. Qual deles?`,
      fala: `Encontrei ${candidatos.length} membros.`, sugestoes: lista, tabela: null, grafico: null };
  }
  const m = candidatos[0];
  const tel = m.telefone || '';
  const texto = `**${m.nome}** — ${m.congregacao || '—'} (${m.conselho || '—'}).` +
    (tel ? ` Telefone: **${tel}**` : ' _Sem telefone cadastrado._');
  return { sucesso: true, tipo: 'cadastro_membros', texto, fala: tel ? `${m.nome}, telefone ${tel}.` : `${m.nome} não tem telefone cadastrado.`, tabela: null, grafico: null };
}

/* 'quem dizimou mais, maria ou joao?' */
async function _execComparaMembros(intencao) {
  const per = intencao.periodo;
  const ini = per.ano_ini * 12 + per.mes_ini, fim = per.ano_fim * 12 + per.mes_fim;
  const _mi = m => MESES.findIndex(x => _norm(x) === _norm(m));
  const totais = async nome => {
    const cand = await _buscarMembro(nome);
    if (!cand.length) return { erro: `Não encontrei "${nome}".` };
    if (cand.length > 1) return { cand };
    const mem = cand[0], id = String(mem.id ?? '').replace(/\D/g, '');
    let total = 0, n = 0;
    const anos = new Set(); for (const [a] of _listaMeses(per)) anos.add(a);
    for (const a of anos) for (const r of await _lancamentosAno(a)) {
      if (String(r.id ?? '').replace(/\D/g, '') !== id) continue;
      const mi = _mi(r.mes); if (!mi) continue;
      const ym = (+r.ano || a) * 12 + mi;
      if (ym >= ini && ym <= fim && _passaSemana(per, r)) { total += _num(r.valor); n++; }
    }
    return { mem, total, n };
  };
  const A = await totais(intencao.membro_busca), B = await totais(intencao.membro_busca2);
  for (const [X, nome] of [[A, intencao.membro_busca], [B, intencao.membro_busca2]]) {
    if (X.cand) return { sucesso: true, tipo: 'desambiguacao',
      texto: `Encontrei **${X.cand.length}** membros parecidos com "${nome}". Qual deles?`,
      fala: 'Ambíguo.', sugestoes: X.cand.slice(0, 10).map(m => `dízimos de ${m.nome}`), tabela: null, grafico: null };
    if (X.erro) return { sucesso: true, tipo: 'sem_dados', texto: X.erro, fala: X.erro, tabela: null, grafico: null };
  }
  const [a, b] = [A, B].sort((x, y) => y.total - x.total);
  const dif = a.total - b.total;
  const pct = b.total > 0 ? ` (+${Math.round(dif / b.total * 100)}%)` : '';
  const texto = `**${a.mem.nome}**: ${_moeda(a.total)} (${a.n} lançamento${a.n === 1 ? '' : 's'}) · **${b.mem.nome}**: ${_moeda(b.total)} (${b.n}) — em ${_descPer(per)}. ` +
    (a.total === b.total ? 'Empatados.' : `**${a.mem.nome.split(' ')[0]}** dizimou mais${pct} — ${_moeda(dif)} de diferença.`);
  return { sucesso: true, tipo: 'compara_membros', texto,
    fala: a.total === b.total ? 'Empatados.' : `${a.mem.nome} dizimou mais.`,
    tabela: { colunas: ['Nome', 'Lançamentos', 'Total'], linhas: [[a.mem.nome, a.n, _moeda(a.total)], [b.mem.nome, b.n, _moeda(b.total)]] },
    grafico: { tipo: 'barra', titulo: 'Comparação de dízimos', labels: [a.mem.nome.split(' ')[0], b.mem.nome.split(' ')[0]], datasets: [{ label: 'Total', dados: [a.total, b.total] }] } };
}

/* ---------- bloco 4: financeiro mais fundo ---------- */
const _linhasFiltradas = async (per, intencao) => (await _linhasMovimento(per)).filter(l =>
  _congBate(l.congregacao, intencao.congregacao) && _consBate(l.conselho, intencao.conselho));
const _escopoTxt = intencao => intencao.congregacao ? ` em ${intencao.congregacao}` : (intencao.conselho ? ` no ${intencao.conselho}` : ' em todo o campo');

/* achata os detalhes {chave: valor} das linhas filtradas num ranking [chave, total] */
function _itensDetalhe(linhas, lado) {
  const acc = {};
  for (const l of linhas) {
    const fontes = lado === 'entradas' ? [l.det_e] : lado === 'repasses' ? [l.det_s] : lado === 'operacionais' ? [l.det_d] : [l.det_s, l.det_d];
    for (const d of fontes) for (const [k, v] of Object.entries(d || {})) {
      const n = _num(v); if (Math.abs(n) > 0.004) acc[k] = (acc[k] || 0) + n;
    }
  }
  return Object.entries(acc).sort((a, b) => b[1] - a[1]);
}

/* 31. maior/menor lançamento, despesa ou entrada do período */
async function _execMaiorItem(intencao) {
  const per = intencao.periodo;
  const linhas = await _linhasFiltradas(per, intencao);
  const lado = intencao.maior_lado || 'ambos';
  const itens = [];
  for (const l of linhas) {
    const fontes = lado === 'entradas' ? [l.det_e] : lado === 'saidas' ? [l.det_s, l.det_d] : [l.det_e, l.det_s, l.det_d];
    for (const d of fontes) for (const [k, v] of Object.entries(d || {})) {
      const n = _num(v); if (Math.abs(n) > 0.004) itens.push({ chave: k, valor: n, cong: l.congregacao || '—', mes: MESES[l.mes_idx - 1], ano: l.ano });
    }
  }
  const rot = lado === 'entradas' ? 'entrada' : (lado === 'saidas' ? 'despesa' : 'lançamento');
  if (!itens.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem itens de ${rot} detalhados em ${_descPer(per)}${_escopoTxt(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  itens.sort((a, b) => intencao.maior_menor ? a.valor - b.valor : b.valor - a.valor);
  const top = itens.slice(0, 5), primeiro = top[0];
  const qual = intencao.maior_menor ? 'Menor' : 'Maior';
  const texto = `**${qual} ${rot} em ${_descPer(per)}${_escopoTxt(intencao)}:** ${primeiro.chave} — **${_moeda(primeiro.valor)}** (${primeiro.cong}, ${primeiro.mes}/${primeiro.ano}).` +
    (top.length > 1 ? `\nDepois: ` + top.slice(1).map(i => `${i.chave} ${_moeda(i.valor)}`).join(' · ') : '');
  return { sucesso: true, tipo: 'maior_item', texto,
    fala: `${qual}: ${primeiro.chave}, ${_moeda(primeiro.valor)}.`,
    tabela: { colunas: [rot === 'entrada' ? 'Entrada' : 'Item', 'Congregação', 'Mês', 'Valor'],
      linhas: top.map(i => [i.chave, i.cong, `${i.mes}/${i.ano}`, _moeda(i.valor)]) }, grafico: null };
}

/* 32. top N contas de despesa (ou entrada) */
async function _execRankingContas(intencao) {
  const per = intencao.periodo;
  const linhas = await _linhasFiltradas(per, intencao);
  const lado = intencao.rc_lado || 'saidas';
  const n = intencao.rc_n || 5;
  const itens = _itensDetalhe(linhas, lado).slice(0, n);
  const rot = lado === 'entradas' ? 'entradas' : 'despesas';
  if (!itens.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem contas de ${rot} detalhadas em ${_descPer(per)}${_escopoTxt(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const texto = `**Top ${itens.length} contas de ${rot} em ${_descPer(per)}${_escopoTxt(intencao)}:** ` +
    itens.map(([k, v], i) => `${i + 1}º ${k} ${_moeda(v)}`).join(' · ');
  return { sucesso: true, tipo: 'ranking_contas', texto,
    fala: `A maior conta é ${itens[0][0]}, ${_moeda(itens[0][1])}.`,
    tabela: { colunas: ['#', 'Conta', 'Total'], linhas: itens.map(([k, v], i) => [i + 1, k, _moeda(v)]) },
    grafico: { tipo: 'barra', titulo: `Top contas de ${rot}`, labels: itens.map(([k]) => k.length > 22 ? k.slice(0, 22) + '…' : k), datasets: [{ label: 'Total', dados: itens.map(([, v]) => v) }] } };
}

/* 33. quanto a conta X representa do total */
async function _execPctConta(intencao) {
  const per = intencao.periodo, conta = intencao.conta;
  const linhas = await _linhasFiltradas(per, intencao);
  const lado = conta?.fonte === 'entradas' ? 'entradas' : 'saidas';
  const itens = _itensDetalhe(linhas, lado);
  const total = itens.reduce((s, [, v]) => s + v, 0);
  const rot = lado === 'entradas' ? 'entradas' : 'despesas';
  if (!total || !conta) return { sucesso: true, tipo: 'sem_dados', texto: `Sem ${rot} detalhadas em ${_descPer(per)}${_escopoTxt(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const meu = (itens.find(([k]) => _norm(k) === _norm(conta.chave)) || [conta.chave, 0])[1];
  const pct = meu / total * 100;
  const texto = `**${conta.rotulo}** somou **${_moeda(meu)}** em ${_descPer(per)}${_escopoTxt(intencao)} — **${pct.toFixed(1)}%** do total de ${rot} detalhadas (${_moeda(total)}).` +
    (meu === 0 ? ` _Não encontrei lançamentos dessa conta no período._` : '');
  return { sucesso: true, tipo: 'pct_conta', texto,
    fala: `${conta.rotulo} representa ${pct.toFixed(1)}% do total.`,
    tabela: { colunas: ['Conta', 'Valor', '% do total'], linhas: [[conta.rotulo, _moeda(meu), pct.toFixed(1) + '%'], [`Total de ${rot}`, _moeda(total), '100%']] }, grafico: null };
}

/* 34. saldo acumulado por congregação */
async function _execRankingSaldo(intencao) {
  const per = intencao.periodo;
  /* ranking ENTRE congregações ignora congregação herdada — comparar exige todas */
  const linhas = await _linhasFiltradas(per, { ...intencao, congregacao: null });
  /* último saldo_campo de cada congregação no período (saldo é acumulado, não soma) */
  const ultimo = {};
  for (const l of linhas) {
    const g = (l.congregacao || '').trim() || '—', ym = l.ano * 12 + l.mes_idx;
    if (!ultimo[g] || ym >= ultimo[g].ym) ultimo[g] = { v: l.saldo_campo, ym, mes: MESES[l.mes_idx - 1], ano: l.ano };
  }
  const rank = Object.entries(ultimo).sort((a, b) => b[1].v - a[1].v);
  if (!rank.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem saldos em ${_descPer(per)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const ref = rank[0][1];
  const texto = `**Saldo acumulado por congregação** (referência ${ref.mes}/${ref.ano}): ` +
    rank.map(([g, s]) => `${g} ${_moeda(s.v)}`).join(' · ');
  return { sucesso: true, tipo: 'ranking_saldo', texto,
    fala: `${rank[0][0]} lidera com ${_moeda(rank[0][1].v)}.`,
    tabela: { colunas: ['Congregação', 'Saldo', 'Ref.'], linhas: rank.map(([g, s]) => [g, _moeda(s.v), `${s.mes}/${s.ano}`]) },
    grafico: { tipo: 'barra', titulo: 'Saldo por congregação', labels: rank.map(([g]) => g), datasets: [{ label: 'Saldo', dados: rank.map(([, s]) => s.v) }] } };
}

/* 35. contas zeradas no período */
async function _execContasZeradas(intencao) {
  const per = intencao.periodo;
  const linhas = await _linhasFiltradas(per, intencao);
  const usadas = new Set();
  for (const l of linhas) for (const d of [l.det_e, l.det_s, l.det_d])
    for (const [k, v] of Object.entries(d || {})) if (Math.abs(_num(v)) > 0.004) usadas.add(_norm(k));
  const conhecidas = [...new Set([...Object.values(ALIAS_CONTAS), ...Object.values(CATALOG_CONTAS).map(c => c.chave)])];
  const zeradas = conhecidas.filter(c => !usadas.has(_norm(c)));
  if (!conhecidas.length) return { sucesso: true, tipo: 'sem_dados', texto: `Ainda não conheço o catálogo de contas — nenhum detalhe carregado.`, fala: 'Sem catálogo.', tabela: null, grafico: null };
  if (!zeradas.length) return { sucesso: true, tipo: 'contas_zeradas',
    texto: `Em ${_descPer(per)}${_escopoTxt(intencao)}, **todas as ${conhecidas.length} contas conhecidas tiveram lançamento** — nenhuma zerada.`,
    fala: 'Nenhuma conta zerada.', tabela: null, grafico: null };
  const texto = `**${zeradas.length} contas sem lançamento em ${_descPer(per)}${_escopoTxt(intencao)}:**\n` +
    zeradas.slice(0, 25).map(c => `• ${c}`).join('\n') + (zeradas.length > 25 ? `\n_…e mais ${zeradas.length - 25}._` : '');
  return { sucesso: true, tipo: 'contas_zeradas', texto,
    fala: `${zeradas.length} contas zeradas.`,
    tabela: { colunas: ['Conta zerada'], linhas: zeradas.slice(0, 30).map(c => [c]) }, grafico: null };
}

/* 36. conta que mais cresceu no período */
async function _execContaCrescimento(intencao) {
  const per = intencao.periodo;
  const linhas = await _linhasFiltradas(per, intencao);
  const porConta = {};
  for (const l of linhas) for (const d of [l.det_s, l.det_d]) for (const [k, v] of Object.entries(d || {})) {
    const n = _num(v); if (Math.abs(n) < 0.005) continue;
    const ym = l.ano * 12 + l.mes_idx;
    (porConta[k] ||= {})[ym] = (porConta[k][ym] || 0) + n;
  }
  let melhor = null;
  for (const [k, m] of Object.entries(porConta)) {
    const yms = Object.keys(m).map(Number).sort((a, b) => a - b);
    if (yms.length < 2) continue;
    const ini = m[yms[0]], fim = m[yms[yms.length - 1]], dif = fim - ini;
    if (!melhor || dif > melhor.dif) melhor = { k, dif, ini, fim, meses: yms.length };
  }
  if (!melhor) return { sucesso: true, tipo: 'sem_dados', texto: `Nenhuma conta com 2+ meses pra comparar em ${_descPer(per)}${_escopoTxt(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const texto = melhor.dif > 0
    ? `A conta que mais cresceu em ${_descPer(per)}${_escopoTxt(intencao)} foi **${melhor.k}**: de ${_moeda(melhor.ini)} para ${_moeda(melhor.fim)} (**+${_moeda(melhor.dif)}**).`
    : `Nenhuma conta cresceu em ${_descPer(per)} — todas caíram ou ficaram estáveis. A que menos caiu: **${melhor.k}** (${_moeda(melhor.dif)}).`;
  return { sucesso: true, tipo: 'conta_crescimento', texto, fala: `${melhor.k}: ${_moeda(melhor.dif)}.`, tabela: null, grafico: null };
}

/* 37+38. dízimo médio por pessoa / oferta média por semana */
async function _execTicketMedio(intencao) {
  const per = intencao.periodo, sub = intencao.tk_sub || 'pessoa';
  const escopo = _escopoTxt(intencao);
  if (sub === 'semana') {
    /* ofertas do fechamento ÷ semanas com aba própria no movimento */
    const linhas = await _linhasFiltradas(per, intencao);
    let tot = 0;
    for (const l of linhas) tot += l.ofertas;
    const sems = new Set();
    for (const [a, m] of _listaMeses(per)) {
      for (const r of await _movMes(a, m)) {
        if (/FECHAMENTO/i.test(String(r.aba || ''))) continue;
        if (_congBate(r.congregacao, intencao.congregacao) && _consBate(r.conselho, intencao.conselho)) sems.add(`${a}-${m}-${r.aba}`);
      }
    }
    if (!tot) return { sucesso: true, tipo: 'sem_dados', texto: `Sem ofertas em ${_descPer(per)}${escopo}.`, fala: 'Sem dados.', tabela: null, grafico: null };
    const nSem = Math.max(1, sems.size);
    const media = tot / nSem;
    return { sucesso: true, tipo: 'ticket_medio',
      texto: `A oferta média por semana em ${_descPer(per)}${escopo} foi de **${_moeda(media)}** — ${_moeda(tot)} distribuídos em ${nSem} semana${nSem === 1 ? '' : 's'} com movimento.`,
      fala: `Média semanal: ${_moeda(media)}.`, tabela: null, grafico: null };
  }
  /* dízimo médio por dizimista — lançamentos semanais por pessoa */
  const ini = per.ano_ini * 12 + per.mes_ini, fim = per.ano_fim * 12 + per.mes_fim;
  const _mi = m => MESES.findIndex(x => _norm(x) === _norm(m));
  let total = 0; const pessoas = new Set(); let nLanc = 0;
  const anos = new Set(); for (const [a] of _listaMeses(per)) anos.add(a);
  for (const a of anos) for (const r of await _lancamentosAno(a)) {
    const mi = _mi(r.mes); if (!mi) continue;
    const ym = (+r.ano || a) * 12 + mi;
    if (ym < ini || ym > fim || !_passaSemana(per, r)) continue;
    if (!_congBate(r.congregacao, intencao.congregacao) || !_consBate(r.conselho, intencao.conselho)) continue;
    total += _num(r.valor); pessoas.add(String(r.id ?? r.nome ?? '?')); nLanc++;
  }
  if (!nLanc) return { sucesso: true, tipo: 'sem_dados', texto: `Sem lançamentos em ${_descPer(per)}${escopo}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const media = total / pessoas.size;
  const texto = `O valor médio por irmão em ${_descPer(per)}${escopo} foi de **${_moeda(media)}** — ${_moeda(total)} somados de ${pessoas.size} dizimistas (${nLanc} lançamentos).`;
  return { sucesso: true, tipo: 'ticket_medio', texto, fala: `Média por pessoa: ${_moeda(media)}.`, tabela: null, grafico: null };
}

/* 39. proporção dízimo × oferta */
async function _execProporcao(intencao) {
  const per = intencao.periodo;
  const linhas = await _linhasFiltradas(per, intencao);
  let d = 0, o = 0;
  for (const l of linhas) { d += l.dizimos; o += l.ofertas; }
  const tot = d + o;
  if (!tot) return { sucesso: true, tipo: 'sem_dados', texto: `Sem entradas em ${_descPer(per)}${_escopoTxt(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const pd = d / tot * 100, po = o / tot * 100;
  const quem = d > o ? 'o dízimo pesa mais' : (o > d ? 'a oferta pesa mais' : 'empatados');
  const texto = `Em ${_descPer(per)}${_escopoTxt(intencao)}: **dízimos ${_moeda(d)} (${pd.toFixed(1)}%)** × **ofertas ${_moeda(o)} (${po.toFixed(1)}%)** — ${quem}. Total de entradas: ${_moeda(tot)}.`;
  return { sucesso: true, tipo: 'proporcao', texto,
    fala: `Dízimo ${pd.toFixed(0)}%, oferta ${po.toFixed(0)}%.`,
    tabela: { colunas: ['Tipo', 'Valor', '%'], linhas: [['Dízimos', _moeda(d), pd.toFixed(1) + '%'], ['Ofertas', _moeda(o), po.toFixed(1) + '%'], ['Total', _moeda(tot), '100%']] },
    grafico: { tipo: 'barra', titulo: 'Dízimo × Oferta', labels: ['Dízimos', 'Ofertas'], datasets: [{ label: 'Total', dados: [d, o] }] } };
}

/* 40. detalhes de entradas — de onde veio o dinheiro */
async function _execDetalheEntradas(intencao) {
  const per = intencao.periodo;
  const linhas = await _linhasFiltradas(per, intencao);
  const itens = _itensDetalhe(linhas, 'entradas');
  if (!itens.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem detalhes de entradas em ${_descPer(per)}${_escopoTxt(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const total = itens.reduce((s, [, v]) => s + v, 0);
  const top = itens.slice(0, 15);
  const texto = `**De onde vieram as entradas em ${_descPer(per)}${_escopoTxt(intencao)}** (total ${_moeda(total)}): ` +
    top.map(([k, v]) => `${k} ${_moeda(v)} (${(v / total * 100).toFixed(1)}%)`).join(' · ') +
    (itens.length > 15 ? ` _…e mais ${itens.length - 15} itens menores._` : '');
  return { sucesso: true, tipo: 'detalhe_entradas', texto,
    fala: `Maior fonte: ${itens[0][0]}, ${_moeda(itens[0][1])}.`,
    tabela: { colunas: ['Tipo de entrada', 'Valor', '%'], linhas: top.map(([k, v]) => [k, _moeda(v), (v / total * 100).toFixed(1) + '%']) },
    grafico: { tipo: 'barra', titulo: 'Entradas por tipo', labels: top.slice(0, 8).map(([k]) => k.length > 22 ? k.slice(0, 22) + '…' : k), datasets: [{ label: 'Entradas', dados: top.slice(0, 8).map(([, v]) => v) }] } };
}

/* ---------- bloco 5: cultos e repasses ---------- */

/* 41. detalhe de saídas — repasses + despesas operacionais separados */
async function _execDetalheSaidas(intencao) {
  const per = intencao.periodo;
  const linhas = await _linhasFiltradas(per, intencao);
  const rep = _itensDetalhe(linhas, 'repasses');
  const op = _itensDetalhe(linhas, 'operacionais');
  if (!rep.length && !op.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem detalhes de saídas em ${_descPer(per)}${_escopoTxt(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const totRep = rep.reduce((s, [, v]) => s + v, 0), totOp = op.reduce((s, [, v]) => s + v, 0);
  const tot = totRep + totOp;
  let texto = `**Saídas em ${_descPer(per)}${_escopoTxt(intencao)}** — total ${_moeda(tot)}: `;
  if (rep.length) texto += `\n**Repasses (${_moeda(totRep)}):** ` + rep.slice(0, 10).map(([k, v]) => `${k} ${_moeda(v)} (${(v / tot * 100).toFixed(1)}%)`).join(' · ');
  if (op.length) texto += `\n**Despesas operacionais (${_moeda(totOp)}):** ` + op.slice(0, 10).map(([k, v]) => `${k} ${_moeda(v)} (${(v / tot * 100).toFixed(1)}%)`).join(' · ');
  const linhasTab = [
    ...rep.slice(0, 12).map(([k, v]) => ['Repasse', k, _moeda(v), (v / tot * 100).toFixed(1) + '%']),
    ...op.slice(0, 12).map(([k, v]) => ['Operacional', k, _moeda(v), (v / tot * 100).toFixed(1) + '%'])];
  return { sucesso: true, tipo: 'detalhe_saidas', texto,
    fala: `Repasses ${_moeda(totRep)}, operacionais ${_moeda(totOp)}.`,
    tabela: { colunas: ['Tipo', 'Item', 'Valor', '%'], linhas: linhasTab },
    grafico: { tipo: 'barra', titulo: 'Saídas', labels: ['Repasses', 'Operacionais'], datasets: [{ label: 'Saídas', dados: [totRep, totOp] }] } };
}

/* 42. arrecadação por semana/culto — melhor culto do período */
async function _execArrecadacaoSemana(intencao) {
  const per = intencao.periodo;
  const porSem = {}; /* chave ym+nº → {rotulo, valor} */
  for (const [a, m] of _listaMeses(per)) {
    for (const r of await _movMes(a, m)) {
      const aba = String(r.aba || '');
      if (/FECHAMENTO/i.test(aba)) continue;
      if (!_congBate(r.congregacao, intencao.congregacao) || !_consBate(r.conselho, intencao.conselho)) continue;
      const nSem = aba.match(/(\d+)/); const ns = nSem ? +nSem[1] : 0;
      const k = `${a * 12 + m}-${ns}`;
      (porSem[k] ||= { rotulo: `${MESES[m - 1].slice(0, 3)}/${a} · ${aba.replace(/_/g, ' ')}`, valor: 0 }).valor += _num(r.total_entradas) || (_num(r.dizimos) + _num(r.ofertas));
    }
  }
  const itens = Object.entries(porSem).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR', { numeric: true })).map(([, v]) => v);
  if (!itens.length) return { sucesso: true, tipo: 'sem_dados',
    texto: `O movimento de ${_descPer(per)}${_escopoTxt(intencao)} só tem o fechamento mensal — sem detalhe por semana/culto.`,
    fala: 'Sem detalhe semanal.', tabela: null, grafico: null };
  const ordVal = [...itens].sort((a, b) => b.valor - a.valor);
  const melhor = ordVal[0], pior = ordVal[ordVal.length - 1];
  const total = itens.reduce((s, i) => s + i.valor, 0);
  const texto = `**Arrecadação por semana em ${_descPer(per)}${_escopoTxt(intencao)}** — ${itens.length} semanas, ${_moeda(total)} no total.\n` +
    `Melhor: **${melhor.rotulo}** com ${_moeda(melhor.valor)} · menor: ${pior.rotulo} com ${_moeda(pior.valor)} · média ${_moeda(total / itens.length)}.`;
  return { sucesso: true, tipo: 'arrecadacao_semana', texto,
    fala: `Melhor semana: ${melhor.rotulo}, ${_moeda(melhor.valor)}.`,
    tabela: { colunas: ['Semana', 'Arrecadação'], linhas: itens.map(i => [i.rotulo, _moeda(i.valor)]) },
    grafico: { tipo: 'barra', titulo: 'Arrecadação por semana', labels: itens.map(i => i.rotulo), datasets: [{ label: 'Entradas', dados: itens.map(i => i.valor) }] } };
}

/* 43. repasses por congregação — quem mais repassou */
async function _execRankingRepasses(intencao) {
  const per = intencao.periodo;
  const linhas = await _linhasFiltradas(per, { ...intencao, congregacao: null });
  const porCong = {};
  for (const l of linhas) {
    const g = (l.congregacao || '').trim() || '—';
    for (const v of Object.values(l.det_s || {})) porCong[g] = (porCong[g] || 0) + _num(v);
  }
  const rank = Object.entries(porCong).filter(([, v]) => Math.abs(v) > 0.004).sort((a, b) => b[1] - a[1]);
  if (!rank.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem repasses em ${_descPer(per)}${_escopoTxt(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const total = rank.reduce((s, [, v]) => s + v, 0);
  const texto = `**Repasses por congregação em ${_descPer(per)}** (total ${_moeda(total)}): ` +
    rank.map(([g, v]) => `${g} ${_moeda(v)} (${(v / total * 100).toFixed(0)}%)`).join(' · ');
  return { sucesso: true, tipo: 'ranking_repasses', texto,
    fala: `${rank[0][0]} repassou mais: ${_moeda(rank[0][1])}.`,
    tabela: { colunas: ['Congregação', 'Repasses', '%'], linhas: rank.map(([g, v]) => [g, _moeda(v), (v / total * 100).toFixed(1) + '%']) },
    grafico: { tipo: 'barra', titulo: 'Repasses por congregação', labels: rank.map(([g]) => g), datasets: [{ label: 'Repasses', dados: rank.map(([, v]) => v) }] } };
}

/* 44. repasse × despesa operacional */
async function _execRepasseVsOp(intencao) {
  const per = intencao.periodo;
  const linhas = await _linhasFiltradas(per, intencao);
  let rep = 0, op = 0;
  for (const l of linhas) {
    for (const v of Object.values(l.det_s || {})) rep += _num(v);
    for (const v of Object.values(l.det_d || {})) op += _num(v);
  }
  const tot = rep + op;
  if (!tot) return { sucesso: true, tipo: 'sem_dados', texto: `Sem saídas detalhadas em ${_descPer(per)}${_escopoTxt(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const pr = rep / tot * 100, po = op / tot * 100;
  const texto = `Em ${_descPer(per)}${_escopoTxt(intencao)}: **repasses ${_moeda(rep)} (${pr.toFixed(1)}%)** × **despesas operacionais ${_moeda(op)} (${po.toFixed(1)}%)** — das saídas, ${rep > op ? 'o que mais sai é repasse' : 'o que mais sai é despesa operacional'}.`;
  return { sucesso: true, tipo: 'repasse_vs_op', texto,
    fala: `Repasse ${pr.toFixed(0)}%, operacional ${po.toFixed(0)}%.`,
    tabela: { colunas: ['Tipo', 'Valor', '%'], linhas: [['Repasses', _moeda(rep), pr.toFixed(1) + '%'], ['Operacionais', _moeda(op), po.toFixed(1) + '%'], ['Total', _moeda(tot), '100%']] },
    grafico: { tipo: 'barra', titulo: 'Repasse × Operacional', labels: ['Repasses', 'Operacionais'], datasets: [{ label: 'Saídas', dados: [rep, op] }] } };
}

const _plain = s => String(s || '').replace(/\*\*/g, '').replace(/_/g, '');

/* 58. 'copia esse valor' → último valor/resposta no clipboard */
async function _execCopiar() {
  const r = SIA_CTX.ultima_resp;
  if (!r) return { sucesso: true, tipo: 'acao', texto: 'Ainda não respondi nada nessa conversa pra copiar.', fala: 'Nada pra copiar ainda.', tabela: null, grafico: null };
  const vals = [..._plain(r.texto).matchAll(/R\$\s*[\d.,]+/g)].map(m => m[0]);
  const payload = vals.length ? (vals.length === 1 ? vals[0] : vals.join(' · ')) : _plain(r.texto);
  try {
    await navigator.clipboard.writeText(payload);
    return { sucesso: true, tipo: 'acao', texto: `Copiei **${payload.slice(0, 80)}${payload.length > 80 ? '…' : ''}** pra área de transferência.`, fala: 'Copiado.', tabela: null, grafico: null };
  } catch (e) {
    return { sucesso: true, tipo: 'acao', texto: `Não consegui acessar a área de transferência — o valor é **${payload.slice(0, 80)}**.`, fala: 'Não consegui copiar.', tabela: null, grafico: null };
  }
}

/* ---------- bloco 7: conversa e memória ---------- */
const LS_CTX = 'sia_ctx_v1';
/* 61. lembra o contexto entre sessões (24h) — fecha o app e a conversa continua */
function _ctxSalvar() {
  try {
    localStorage.setItem(LS_CTX, JSON.stringify({
      em: Date.now(), ultimo: SIA_CTX.ultimo, historico: SIA_CTX.historico,
      ultima_resp: SIA_CTX.ultima_resp, resumido: !!SIA_CTX.resumido }));
  } catch (e) {}
}
function _ctxRestaurar() {
  try {
    const d = JSON.parse(localStorage.getItem(LS_CTX) || 'null');
    if (d && Date.now() - d.em < 24 * 3600 * 1000) {
      SIA_CTX.ultimo = d.ultimo || null;
      SIA_CTX.historico = d.historico || [];
      SIA_CTX.ultima_resp = d.ultima_resp || null;
      SIA_CTX.resumido = !!d.resumido;
    }
  } catch (e) {}
}

/* 66. glossário SGE — 'o que é saldo do campo', 'explica repasse' */
const GLOSSARIO = [
  ['saldo do campo', 'o dinheiro que resta com cada congregação depois das despesas locais — entradas menos saídas, acumuladas no fechamento mensal.'],
  ['saldo', 'o que sobrou: total de entradas menos total de saídas da congregação, conselho ou campo no período.'],
  ['repasse', 'a parte da arrecadação que sai pra fora do campo — convenção nacional, fundo, missões, auxílio presidencial etc. Fica no detalhe de saídas do fechamento.'],
  ['despesa operacional', 'os gastos do dia a dia da igreja: água, energia, telefone, material, combustível, manutenção. Vai junto dos repasses nas saídas.'],
  ['dizimo', 'a décima parte (10%) da renda que o membro devolve à obra — lançado por irmão e por semana na grade de Lançamentos Semanais.'],
  ['oferta', 'contribuição voluntária além do dízimo — missionária, alabastro, campanhas, círculo de oração etc.'],
  ['oferta missionaria', 'oferta destinada à obra missionária — evangelismo, missões, congresso.'],
  ['alabastro', 'oferta com destino ao fundo Alabastro — construção e manutenção de templos.'],
  ['prebenda', 'ajuda de custo mensal paga a obreiros e pastores do campo.'],
  ['envio de caixa', 'fechamento semanal que cada congregação manda pra tesouraria central — o relatório de prestação de contas da semana.'],
  ['conferencia de caixa', 'conferência dos relatórios semanais enviados pelas congregações — onde a central aprova ou devolve o envio.'],
  ['movimento do campo', 'grade com todas as congregações semana a semana — PIX × espécie e totais.'],
  ['livro de dizimistas', 'documento oficial (mensal/anual) com os dízimos de cada irmão — exportável em PDF.'],
  ['conselho', 'agrupamento administrativo das congregações do campo — cada igreja pertence a um conselho.'],
  ['despesas fixas', 'programação de contas do mês — o que o campo precisa pagar (água, energia, telefone, locação, cartão).'],
  ['fidelidade', 'percentual de meses do período em que o dizimista contribuiu — 100% = não faltou nenhum mês.'],
  ['extrato', 'visão consolidada do período: total de entradas, de saídas e saldo — por congregação, conselho ou campo todo.'],
  ['arrecadacao', 'tudo que entrou no período: dízimos + ofertas + demais receitas.'],
  ['campo', 'o conjunto das congregações administradas por esta sede regional — da Sede até a última congregação.'],
  ['fechamento', 'consolidação mensal oficial do movimento financeiro de cada congregação — a linha "FECHAMENTO DO MÊS".'],
  ['assembleia geral', 'o conselho da Sede — a igreja matriz do campo.'],
  ['cartao do campo', 'despesas feitas no cartão de crédito da igreja — fatura rastreada nas contas do campo.'],
  ['sia', 'sou eu — a assistente do SGE. Consulto números, comparo períodos, gero relatórios e navego pelo app.'],
];
function _glossario(termo) {
  let q = _norm(termo || '').trim();
  q = q.replace(/^(?:o|a|os|as|do|da|dos|das|de|um|uma|meu|minha|nosso|nossa|esse|essa|isso)\s+/, '').trim();
  if (!q) return null;
  for (const [k, v] of GLOSSARIO) {
    const kk = _norm(k);
    if (q === kk || (kk.length >= 5 && q.includes(kk)) || (q.length >= 5 && kk.includes(q))) return { termo: k, def: v };
  }
  return null;
}

/* 67. 'o que você sabe fazer' / 'me ajuda' → menu de capacidades */
function _execCapacidades() {
  return { sucesso: true, tipo: 'acao',
    texto: `**O que eu sei fazer:**
• **Totais e médias** — "total de ofertas da Sede em 2026", "média de dízimos por mês"
• **Extratos e relatórios** — "extrato da Sede em outubro", "relatório do conselho 2"
• **Contas específicas** — "conta de energia em novembro", "gasto com combustível"
• **Pessoas** — "dízimos da Maria", "telefone do João", "quem mais dizimou"
• **Rankings e análises** — "maiores congregações", "maior despesa", "conta que mais cresceu", "dízimo vs oferta"
• **Cultos e repasses** — "melhor culto de outubro", "repasses por congregação"
• **Navegação** — "abre o envio de caixa", "onde eu lanço dízimo", "abre o cadastro do irmão João"
• **Ações** — "em pdf", "compartilha", "exporta a tabela em csv", "copia esse valor", "manda por whatsapp"
• **Conversa** — eu lembro do assunto: "e em novembro?", "e na Filadélfia?", "volta", "recapitula"
E explico termos do SGE: "o que é saldo do campo", "explica repasse".`,
    fala: 'Consulto totais, extratos, contas, pessoas e rankings; navego pelo app e gero relatórios.',
    sugestoes: ['extrato da Sede este ano', 'relatório do campo', 'o que é saldo do campo', 'me dá um exemplo'],
    tabela: null, grafico: null };
}

/* 68. 'me dá um exemplo' → tutorial com perguntas reais */
const EXEMPLOS_PERGUNTA = [
  'Total de entradas da Sede em 2026', 'Conta de energia em novembro', 'Dízimos da Maria este ano',
  'Quem mais dizimou em 2026', 'Relatório do conselho 2 em pdf', 'Extrato da Sede em outubro',
  'Ranking de ofertas por congregação', 'Maior despesa do campo em 2026', 'Abre o envio de caixa',
  'O que é saldo do campo', 'Oferta média por semana', 'Repasse vs despesa operacional'];
function _execExemplo() {
  const pool = [...EXEMPLOS_PERGUNTA], pega = [];
  while (pega.length < 4 && pool.length) pega.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return { sucesso: true, tipo: 'acao',
    texto: `Pode perguntar assim, por exemplo:\n` + pega.map(p => `• **"${p}"**`).join('\n') +
      `\n\nFala natural que eu entendo — giria, abreviações e datas faladas ("semana passada", "últimos 3 meses").`,
    fala: 'Exemplos de perguntas na tela.', sugestoes: pega, tabela: null, grafico: null };
}

/* 69. 'recapitula o que perguntei' → resumo da conversa */
function _execRecap() {
  const h = SIA_CTX.historico || [];
  if (!h.length) return { sucesso: true, tipo: 'acao',
    texto: 'Ainda não temos histórico nessa conversa — faça uma pergunta de dados primeiro.',
    fala: 'Sem histórico ainda.', tabela: null, grafico: null };
  return { sucesso: true, tipo: 'acao',
    texto: `Você perguntou até agora:\n` + h.slice(-8).map((e, i) => `${i + 1}. ${e.pergunta}`).join('\n') +
      `\n\nPode continuar de qualquer uma — "volta" retorna pra anterior.`,
    fala: `Você fez ${h.length} perguntas.`, sugestoes: ['volta', 'repete'], tabela: null, grafico: null };
}

/* 70. modo resumo — resposta fica só com a frase principal (o valor) */
function _resumirResp(resp) {
  if (!resp?.texto || resp.texto.length <= 200) return resp;
  const linha = resp.texto.split('\n')[0];
  const frase = linha.split(/\.\s+/)[0];
  resp.texto = frase.length >= 20 ? frase : linha.slice(0, 177) + '…';
  return resp;
}

/* ---------- bloco 8: inteligência analítica ---------- */
const _hojeYM = () => { const h = new Date(); return { a: h.getFullYear(), m: h.getMonth() + 1 }; };
const _zStat = vals => {
  const m = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
  return { media: m, sd: Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / (vals.length || 1)) };
};
const _midAn = i => i.conta ? 'conta_livre' : (i.metrica || 'entradas');
const _rotAn = i => i.conta ? i.conta.rotulo : (ROTULO_M[i.metrica] || METRICAS[i.metrica]?.rotulo || 'total de entradas');
const _valAn = (l, mid, conta) => conta ? _valorConta(l, conta.chave) : _valorMetrica(mid, l);
const _escopoAn = i => i.congregacao ? `da ${i.congregacao}` : (i.conselho ? `do ${i.conselho}` : 'do campo todo');
const _miLanc = m => MESES.findIndex(x => _norm(x) === _norm(m)) + 1;

/* congregação → {mês: valor} no ano — fechamento oficial, sempre campo todo
   (o escopo filtra no fim, pra média comparativa ser justa) */
async function _serieAnoCong(ano, intencao, mid, conta) {
  const partes = await Promise.all([...Array(12)].map((_, i) =>
    _linhasFiltradas({ ano_ini: ano, mes_ini: i + 1, ano_fim: ano, mes_fim: i + 1 },
      { ...intencao, congregacao: null, conselho: intencao.conselho })));
  const mapa = {};
  partes.forEach((linhas, i) => {
    for (const l of linhas) {
      if (!_congBate(l.congregacao, intencao.congregacao)) continue;
      const c = l.congregacao || '?';
      (mapa[c] ||= {})[i + 1] = (mapa[c][i + 1] || 0) + _valAn(l, mid, conta);
    }
  });
  return mapa;
}
/* meses com fechamento por congregação no ano */
async function _mesesFechadosCong(ano, intencao) {
  const partes = await Promise.all([...Array(12)].map((_, i) =>
    _linhasFiltradas({ ano_ini: ano, mes_ini: i + 1, ano_fim: ano, mes_fim: i + 1 },
      { ...intencao, congregacao: null, conselho: intencao.conselho })));
  const mapa = {};
  partes.forEach((linhas, i) => {
    for (const l of linhas) {
      if (!_congBate(l.congregacao, intencao.congregacao)) continue;
      (mapa[l.congregacao || '?'] ||= new Set()).add(i + 1);
    }
  });
  return mapa;
}
const _anoAlvo = intencao => {
  const { a } = _hojeYM();
  const p = intencao.periodo;
  return (p && !p.implicito) ? p.ano_ini : a;
};

/* 71. 'teve algo estranho em outubro?' → anomalias vs média anual da congregação */
async function _execAnomalia(intencao) {
  const per = intencao.periodo, ano = _anoAlvo(intencao);
  const mid = _midAn(intencao), rot = _rotAn(intencao), conta = intencao.conta;
  const mesAlvo = per && !per.implicito && per.ano_ini === per.ano_fim && per.mes_ini === per.mes_fim ? per.mes_ini : null;
  const mapa = await _serieAnoCong(ano, intencao, mid, conta);
  const achados = [];
  for (const [cong, mm] of Object.entries(mapa)) {
    const vals = Object.values(mm);
    if (vals.length < 3) continue;
    const { media, sd } = _zStat(vals);
    for (const mes of Object.keys(mm).map(Number)) {
      if (mesAlvo && mes !== mesAlvo) continue;
      const v = mm[mes], dz = sd ? (v - media) / sd : 0, pct = media ? (v - media) / media : 0;
      if (Math.abs(dz) >= 1.5 && Math.abs(pct) >= 0.3 && Math.abs(v - media) >= 50)
        achados.push({ cong, mes, v, media, dz, pct });
    }
  }
  const onde = mesAlvo ? `em ${MESES[mesAlvo - 1]}/${ano}` : `em ${ano}`;
  if (!achados.length) return { sucesso: true, tipo: 'anomalia',
    texto: `Nada fora do padrão ${onde} ${_escopoAn(intencao)} — ${rot} oscilou dentro do normal.`,
    fala: 'Nada fora do padrão.', tabela: null, grafico: null };
  achados.sort((a, b) => Math.abs(b.dz) - Math.abs(a.dz));
  return { sucesso: true, tipo: 'anomalia', titulo: `Anomalias — ${rot} — ${onde}`,
    texto: `Achei **${achados.length}** ponto(s) fora da curva em ${rot} ${onde}: ` +
      achados.slice(0, 4).map(x => `**${x.cong}** ${MESES[x.mes - 1].slice(0, 3)} ${_moeda(x.v)} (média ${_moeda(x.media)}, ${x.pct > 0 ? '+' : ''}${Math.round(x.pct * 100)}%)`).join(' · ') + '.',
    fala: `${achados.length} pontos fora da curva.`,
    tabela: { colunas: ['Congregação', 'Mês', rot, 'Média do ano', 'Desvio'],
      linhas: achados.slice(0, 12).map(x => [x.cong, `${MESES[x.mes - 1]}/${ano}`, _moeda(x.v), _moeda(x.media), `${x.pct > 0 ? '+' : ''}${Math.round(x.pct * 100)}%`]) },
    grafico: null };
}

/* 72. 'qual mês foge da curva?' → maior desvio padrão do ano no escopo */
async function _execForaCurva(intencao) {
  const ano = _anoAlvo(intencao), mid = _midAn(intencao), rot = _rotAn(intencao), conta = intencao.conta;
  const partes = await Promise.all([...Array(12)].map((_, i) =>
    _linhasFiltradas({ ano_ini: ano, mes_ini: i + 1, ano_fim: ano, mes_fim: i + 1 }, intencao)));
  const serie = partes.map((l, i) => ({ mes: i + 1, v: l.reduce((s, x) => s + _valAn(x, mid, conta), 0), tem: l.length > 0 })).filter(x => x.tem);
  if (serie.length < 3) return { sucesso: true, tipo: 'sem_dados', texto: `Poucos meses com dados em ${ano} ${_escopoAn(intencao)} pra medir o desvio.`, fala: 'Poucos dados.', tabela: null, grafico: null };
  const { media, sd } = _zStat(serie.map(x => x.v));
  const ranque = [...serie].sort((a, b) => Math.abs(b.v - media) / (sd || 1) - Math.abs(a.v - media) / (sd || 1));
  const top = ranque[0], dz = sd ? (top.v - media) / sd : 0, pct = media ? (top.v - media) / media : 0;
  return { sucesso: true, tipo: 'fora_curva', titulo: `Fora da curva — ${rot} — ${ano}`,
    texto: `O mês que mais foge da curva ${_escopoAn(intencao)} em ${ano} é **${MESES[top.mes - 1]}**: ${rot} de **${_moeda(top.v)}** contra média de ${_moeda(media)} (${pct > 0 ? '+' : ''}${Math.round(pct * 100)}%, ${Math.abs(dz).toFixed(1)} desvios).`,
    fala: `${MESES[top.mes - 1]} é o mês mais fora da curva.`,
    tabela: { colunas: ['Mês', rot, 'Desvio da média'], linhas: ranque.slice(0, 6).map(x => [`${MESES[x.mes - 1]}/${ano}`, _moeda(x.v), `${(sd ? ((x.v - media) / sd) : 0).toFixed(1)}σ`]) },
    grafico: { tipo: 'linha', titulo: `${rot} — ${ano}`, labels: serie.map(x => MESES[x.mes - 1].slice(0, 3)), datasets: [{ label: rot, dados: serie.map(x => x.v) }] } };
}

/* 73. 'congregação em queda' → 3+ meses seguidos decrescendo */
async function _execQueda(intencao) {
  const ano = _anoAlvo(intencao), mid = _midAn(intencao), rot = _rotAn(intencao), conta = intencao.conta;
  const mapa = await _serieAnoCong(ano, intencao, mid, conta);
  const achados = [];
  for (const [cong, mm] of Object.entries(mapa)) {
    const meses = Object.keys(mm).map(Number).sort((a, b) => a - b);
    let seq = 1, melhor = 1;
    for (let i = 1; i < meses.length; i++) {
      const a = meses[i - 1], b = meses[i];
      seq = (b === a + 1 && mm[b] < mm[a]) ? seq + 1 : 1;
      melhor = Math.max(melhor, seq);
    }
    /* conta a sequência final: queda ATIVA chegando até o último mês */
    let ativa = 1;
    for (let i = meses.length - 1; i > 0; i--) {
      if (meses[i] === meses[i - 1] + 1 && mm[meses[i]] < mm[meses[i - 1]]) ativa++;
      else break;
    }
    if (ativa >= 3) achados.push({ cong, seq: ativa, ult: meses[meses.length - 1], v: mm[meses[meses.length - 1]] });
    else if (melhor >= 3) achados.push({ cong, seq: melhor, ult: meses[meses.length - 1], v: mm[meses[meses.length - 1]], antiga: true });
  }
  if (!achados.length) return { sucesso: true, tipo: 'queda',
    texto: `Nenhuma congregação em queda em ${ano} — ninguém tem 3+ meses seguidos decaindo em ${rot}.`,
    fala: 'Nenhuma em queda.', tabela: null, grafico: null };
  achados.sort((a, b) => b.seq - a.seq);
  return { sucesso: true, tipo: 'queda', titulo: `Congregações em queda — ${rot} — ${ano}`,
    texto: `**${achados.length}** congregação(ões) com sequência de queda em ${rot}: ` +
      achados.slice(0, 5).map(x => `**${x.cong}** (${x.seq} meses${x.antiga ? ', sequência passada' : ' seguidos'})`).join(' · ') + '.',
    fala: `${achados.length} em queda.`,
    tabela: { colunas: ['Congregação', 'Meses em queda', 'Último mês', rot],
      linhas: achados.map(x => [x.cong, `${x.seq}${x.antiga ? ' (encerrada)' : ''}`, `${MESES[x.ult - 1]}/${ano}`, _moeda(x.v)]) }, grafico: null };
}

/* 74. 'irmão que aumentou muito o dízimo' → últimos 3 meses vs 3 anteriores */
async function _execVariacaoMembro(intencao) {
  const { a: aHoje, m: mHoje } = _hojeYM();
  const lancs = await _lancamentosAno(aHoje);
  const ymHoje = aHoje * 12 + mHoje, iniRecente = ymHoje - 3, iniAntiga = ymHoje - 6;
  const porP = {};
  for (const r of lancs) {
    const mi = _miLanc(r.mes); if (!mi) continue;
    const ym = (+r.ano || aHoje) * 12 + mi;
    const p = String(r.nome ?? r.id ?? '?');
    if (!_congBate(r.congregacao, intencao.congregacao) || !_consBate(r.conselho, intencao.conselho)) continue;
    if (ym > iniRecente && ym <= ymHoje) (porP[p] ||= [0, 0])[1] += _num(r.valor);
    else if (ym > iniAntiga && ym <= iniRecente) (porP[p] ||= [0, 0])[0] += _num(r.valor);
  }
  const arr = Object.entries(porP).filter(([, [a, b]]) => a > 0 && b > 0)
    .map(([p, [a, b]]) => ({ p, a, b, pct: (b - a) / a })).sort((x, y) => y.pct - x.pct);
  if (!arr.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem histórico suficiente de dizimistas nos últimos 6 meses ${_escopoAn(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const top = arr.slice(0, 8);
  return { sucesso: true, tipo: 'variacao_membro', titulo: 'Variação de dízimos — últimos 3 meses vs 3 anteriores',
    texto: `Quem mais aumentou o dízimo (3 últimos meses vs 3 anteriores): ` +
      top.slice(0, 4).map(x => `**${x.p}** ${_moeda(x.a)}→${_moeda(x.b)} (**+${Math.round(x.pct * 100)}%**)`).join(' · ') + '.',
    fala: `${arr[0].p} foi quem mais aumentou.`,
    tabela: { colunas: ['Irmão', '3 meses antes', '3 últimos meses', 'Variação'],
      linhas: top.map(x => [x.p, _moeda(x.a), _moeda(x.b), `${x.pct > 0 ? '+' : ''}${Math.round(x.pct * 100)}%`]) }, grafico: null };
}

/* 75. 'meses ainda não fechados' → fechamento faltante por congregação */
async function _execPendencias(intencao) {
  const { a: aHoje, m: mHoje } = _hojeYM();
  const ano = _anoAlvo(intencao);
  const mapa = await _mesesFechadosCong(ano, intencao);
  const lim = ano === aHoje ? mHoje - 1 : 12;
  if (lim < 1) return { sucesso: true, tipo: 'pendencias_fechamento', texto: `Ainda é ${MESES[mHoje - 1]}/${ano} — nenhum fechamento devido até aqui.`, fala: 'Nada devido ainda.', tabela: null, grafico: null };
  const falta = [], zeradas = [];
  for (const [cong, fech] of Object.entries(mapa)) {
    const faltam = [];
    for (let m = 1; m <= lim; m++) if (!fech.has(m)) faltam.push(m);
    if (!fech.size) zeradas.push(cong);
    else if (faltam.length) falta.push({ cong, faltam });
  }
  if (!falta.length && !zeradas.length) return { sucesso: true, tipo: 'pendencias_fechamento',
    texto: `Todos os fechamentos em dia até ${MESES[lim - 1]}/${ano} ${_escopoAn(intencao)} — nenhum mês pendente.`,
    fala: 'Tudo em dia.', tabela: null, grafico: null };
  falta.sort((a, b) => b.faltam.length - a.faltam.length);
  return { sucesso: true, tipo: 'pendencias_fechamento', titulo: `Fechamentos pendentes — ${ano}`,
    texto: (falta.length ? `**${falta.length}** congregação(ões) com meses sem fechamento até ${MESES[lim - 1]}: ` +
        falta.slice(0, 5).map(x => `**${x.cong}** (${x.faltam.map(m => MESES[m - 1].slice(0, 3)).join(', ')})`).join(' · ') + '.' : 'Nenhuma pendência parcial.') +
      (zeradas.length ? ` **${zeradas.length}** ainda não fecharam nenhum mês: ${zeradas.slice(0, 5).join(', ')}.` : ''),
    fala: `${falta.length + zeradas.length} congregações com pendências.`,
    tabela: { colunas: ['Congregação', 'Meses sem fechamento'],
      linhas: [...falta.map(x => [x.cong, x.faltam.map(m => MESES[m - 1]).join(', ')]),
               ...zeradas.map(c => [c, 'todos até ' + MESES[lim - 1]])] }, grafico: null };
}

/* 76. 'previsão de fechamento do mês atual' → parcial × ritmo dos meses fechados */
async function _execProjecao(intencao) {
  const { a: aHoje, m: mHoje } = _hojeYM();
  const mid = intencao.metrica || 'entradas', rot = _rotAn(intencao);
  const filtra = r => _congBate(r.congregacao, intencao.congregacao) && _consBate(r.conselho, intencao.conselho);
  const valRow = r => _num(mid === 'dizimos' ? r.dizimos : mid === 'ofertas' ? r.ofertas : mid === 'despesas' ? r.total_despesas : r.total_entradas);
  const semAtual = (await _movMes(aHoje, mHoje)).filter(r => !/FECHAMENTO/i.test(String(r.aba || '')) && filtra(r));
  const nSem = new Set(semAtual.map(r => String(r.aba))).size;
  const parcial = semAtual.reduce((s, r) => s + valRow(r), 0);
  if (!nSem) return { sucesso: true, tipo: 'sem_dados', texto: `Nenhuma semana de ${MESES[mHoje - 1]}/${aHoje} lançada ainda ${_escopoAn(intencao)}.`, fala: 'Sem dados do mês.', tabela: null, grafico: null };
  /* ritmo: média de semanas lançadas e valor médio por semana nos 3 meses fechados */
  let semsMed = 0, nRef = 0, mediaMesFech = 0;
  for (let i = 1; i <= 3 && mHoje - i >= 1; i++) {
    const rs = await _movMes(aHoje, mHoje - i);
    const ns = new Set(rs.filter(r => !/FECHAMENTO/i.test(String(r.aba || '')) && filtra(r)).map(r => String(r.aba))).size;
    const fech = (await _linhasFiltradas({ ano_ini: aHoje, mes_ini: mHoje - i, ano_fim: aHoje, mes_fim: mHoje - i }, intencao));
    const tot = fech.reduce((s, x) => s + _valorMetrica(mid === 'saldo' ? 'entradas' : mid, x), 0);
    if (ns) { semsMed += ns; nRef++; mediaMesFech += tot; }
  }
  const semsTotal = nRef ? semsMed / nRef : 5;
  mediaMesFech = nRef ? mediaMesFech / nRef : 0;
  const proj = parcial * (semsTotal / nSem);
  const pctMedia = mediaMesFech ? (proj - mediaMesFech) / mediaMesFech : 0;
  return { sucesso: true, tipo: 'projecao', titulo: `Projeção — ${MESES[mHoje - 1]}/${aHoje}`,
    texto: `Até agora ${MESES[mHoje - 1]} soma **${_moeda(parcial)}** em ${nSem} semana(s) ${_escopoAn(intencao)}. ` +
      `No ritmo dos últimos meses (~${semsTotal.toFixed(1)} semanas/mês), a projeção de fechamento de ${rot} é **${_moeda(proj)}**` +
      (mediaMesFech ? ` — ${pctMedia >= 0 ? '+' : ''}${Math.round(pctMedia * 100)}% vs média recente (${_moeda(mediaMesFech)}).` : '.'),
    fala: `Projeção do mês: ${_moeda(proj)}.`,
    tabela: { colunas: ['Parcial', 'Semanas', 'Projeção', 'Média recente'],
      linhas: [[_moeda(parcial), `${nSem} de ~${semsTotal.toFixed(1)}`, _moeda(proj), mediaMesFech ? _moeda(mediaMesFech) : '—']] }, grafico: null };
}

/* 77. 'comparado ao ano passado acumulado' → YoY mesmo recorte de meses */
async function _execYoY(intencao) {
  const per = intencao.periodo, { a: aHoje, m: mHoje } = _hojeYM();
  const ano = _anoAlvo(intencao);
  const mid = _midAn(intencao), rot = _rotAn(intencao), conta = intencao.conta;
  const meses = (per && !per.implicito)
    ? _listaMeses(per).filter(([a]) => a === ano).map(([, m]) => m)
    : [...Array(mHoje)].map((_, i) => i + 1);
  if (!meses.length) return { sucesso: true, tipo: 'sem_dados', texto: 'Período fora do ano escolhido.', fala: 'Sem dados.', tabela: null, grafico: null };
  const soma = async (a, ms) => {
    let s = 0, n = 0;
    for (const m of ms) {
      const l = await _linhasFiltradas({ ano_ini: a, mes_ini: m, ano_fim: a, mes_fim: m }, intencao);
      if (l.length) { s += l.reduce((t, x) => t + _valAn(x, mid, conta), 0); n++; }
    }
    return { s, n };
  };
  const A = await soma(ano, meses), B = await soma(ano - 1, meses);
  if (!A.n) return { sucesso: true, tipo: 'sem_dados', texto: `Sem dados em ${ano} ${_escopoAn(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const pct = B.s ? (A.s - B.s) / B.s : null;
  return { sucesso: true, tipo: 'yoy', titulo: `Ano a ano — ${rot} — ${ano} × ${ano - 1}`,
    texto: `Acumulado de ${rot} ${_escopoAn(intencao)} (${meses.length} meses): **${ano} → ${_moeda(A.s)}** vs **${ano - 1} → ${_moeda(B.s)}**` +
      (pct !== null ? ` — **${pct >= 0 ? '+' : ''}${Math.round(pct * 100)}%** ano a ano.` : ` — sem ${ano - 1} pra comparar.`),
    fala: pct !== null ? `${pct >= 0 ? 'Cresceu' : 'Caiu'} ${Math.abs(Math.round(pct * 100))} por cento.` : 'Sem ano anterior.',
    tabela: { colunas: ['Ano', rot, 'Variação'],
      linhas: [[ano - 1, _moeda(B.s), '—'], [ano, _moeda(A.s), pct !== null ? `${pct >= 0 ? '+' : ''}${Math.round(pct * 100)}%` : '—']] },
    grafico: { tipo: 'barra', titulo: `${ano - 1} × ${ano}`, labels: [String(ano - 1), String(ano)], datasets: [{ label: rot, dados: [B.s, A.s] }] } };
}

/* 78. 'melhor mês do ano historicamente' → média por nome de mês, todos os anos */
async function _execSazonalidade(intencao) {
  const anos = await _anosDisponiveis();
  const mid = _midAn(intencao), rot = _rotAn(intencao), conta = intencao.conta;
  const porMes = {};
  for (let m = 1; m <= 12; m++) {
    let s = 0, n = 0;
    for (const a of anos) {
      const l = await _linhasFiltradas({ ano_ini: a, mes_ini: m, ano_fim: a, mes_fim: m }, intencao);
      if (l.length) { s += l.reduce((t, x) => t + _valAn(x, mid, conta), 0); n++; }
    }
    if (n) porMes[m] = { media: s / n, n };
  }
  const ord = Object.entries(porMes).sort((a, b) => b[1].media - a[1].media);
  if (!ord.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem histórico pra medir sazonalidade ${_escopoAn(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  const [mTop] = ord[0], [mFundo] = ord[ord.length - 1];
  return { sucesso: true, tipo: 'sazonalidade', titulo: `Sazonalidade — ${rot}`,
    texto: `Historicamente ${_escopoAn(intencao)}, **${MESES[mTop - 1]}** é o melhor mês de ${rot} (média **${_moeda(ord[0][1].media)}** em ${ord[0][1].n} anos) e **${MESES[mFundo - 1]}** o mais fraco (${_moeda(ord[ord.length - 1][1].media)}).`,
    fala: `${MESES[mTop - 1]} é o melhor mês historicamente.`,
    tabela: { colunas: ['Mês', `Média de ${rot}`, 'Anos'],
      linhas: ord.map(([m, x]) => [MESES[m - 1], _moeda(x.media), x.n]) },
    grafico: { tipo: 'barra', titulo: `Média histórica por mês — ${rot}`, labels: ord.map(([m]) => MESES[m - 1].slice(0, 3)), datasets: [{ label: rot, dados: ord.map(([, x]) => x.media) }] } };
}

/* 79. 'o que mudou esse mês' → diff vs mês anterior por métrica e conta */
async function _execDiffMes(intencao) {
  const per = intencao.periodo, { a: aHoje, m: mHoje } = _hojeYM();
  let a = aHoje, m = mHoje;
  if (per && !per.implicito && per.mes_ini === per.mes_fim) { a = per.ano_ini; m = per.mes_ini; }
  const prev = m > 1 ? { a, m: m - 1 } : { a: a - 1, m: 12 };
  const [lA, lB] = await Promise.all([
    _linhasFiltradas({ ano_ini: a, mes_ini: m, ano_fim: a, mes_fim: m }, intencao),
    _linhasFiltradas({ ano_ini: prev.a, mes_ini: prev.m, ano_fim: prev.a, mes_fim: prev.m }, intencao)]);
  if (!lA.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem dados de ${MESES[m - 1]}/${a} ${_escopoAn(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  if (!lB.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem dados de ${MESES[prev.m - 1]}/${prev.a} pra comparar.`, fala: 'Sem mês anterior.', tabela: null, grafico: null };
  const soma = (l, k) => l.reduce((s, x) => s + _num(x[k]), 0);
  const mids = [['entradas', 'total_entradas'], ['dízimos', 'dizimos'], ['ofertas', 'ofertas'], ['despesas', 'total_despesas']];
  const deltas = mids.map(([rot, col]) => ({ rot, a: soma(lA, col), b: soma(lB, col) }))
    .map(x => ({ ...x, d: x.a - x.b, pct: x.b ? (x.a - x.b) / x.b : null }));
  const mudaram = deltas.filter(x => Math.abs(x.d) > 0.01);
  const contaDelta = {};
  const somaDet = l => { const o = {}; for (const x of l) for (const d of [x.det_e, x.det_s, x.det_d]) for (const [k, v] of Object.entries(d)) o[k] = (o[k] || 0) + _num(v); return o; };
  const dA = somaDet(lA), dB = somaDet(lB);
  for (const k of new Set([...Object.keys(dA), ...Object.keys(dB)])) {
    const d = (dA[k] || 0) - (dB[k] || 0);
    if (Math.abs(d) >= 1) contaDelta[k] = d;
  }
  const topC = Object.entries(contaDelta).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 5);
  return { sucesso: true, tipo: 'diff_mes', titulo: `O que mudou — ${MESES[m - 1]} × ${MESES[prev.m - 1]}`,
    texto: `**${MESES[m - 1]} × ${MESES[prev.m - 1]}** ${_escopoAn(intencao)}: ` +
      (mudaram.length ? mudaram.map(x => `${x.rot} ${x.d >= 0 ? '↑' : '↓'} ${_moeda(Math.abs(x.d))}${x.pct !== null ? ` (${x.pct >= 0 ? '+' : ''}${Math.round(x.pct * 100)}%)` : ''}`).join(' · ') : 'nada relevante mudou.') +
      (topC.length ? ` Maiores movimentos por conta: ${topC.map(([k, d]) => `**${k}** ${d >= 0 ? '+' : ''}${_moeda(d)}`).join(' · ')}.` : ''),
    fala: `${mudaram.length} métricas mudaram.`,
    tabela: { colunas: ['Métrica', MESES[prev.m - 1], MESES[m - 1], 'Variação'],
      linhas: deltas.map(x => [x.rot, _moeda(x.b), _moeda(x.a), `${x.d >= 0 ? '+' : ''}${_moeda(x.d)}${x.pct !== null ? ` (${Math.round(x.pct * 100)}%)` : ''}`]) }, grafico: null };
}

/* 80. 'qual conselho cresce mais rápido' → últimos 3 meses vs 3 anteriores por conselho */
async function _execCrescimento(intencao) {
  const { a: aHoje, m: mHoje } = _hojeYM();
  const ano = _anoAlvo(intencao);
  const mid = _midAn(intencao), rot = _rotAn(intencao), conta = intencao.conta;
  const lim = ano === aHoje ? mHoje : 12;
  const janelas = { rec: [Math.max(1, lim - 3), lim - 1], ant: [Math.max(1, lim - 6), Math.max(0, lim - 4)] };
  if (janelas.ant[1] < janelas.ant[0]) return { sucesso: true, tipo: 'sem_dados', texto: 'Poucos meses pra medir crescimento (preciso de 6).', fala: 'Sem dados.', tabela: null, grafico: null };
  const porCons = {};
  for (let m = janelas.ant[0]; m <= janelas.rec[1] && m >= 1; m++) {
    const l = await _linhasFiltradas({ ano_ini: ano, mes_ini: m, ano_fim: ano, mes_fim: m }, intencao);
    const lado = m >= janelas.rec[0] ? 'rec' : 'ant';
    for (const x of l) {
      const c = x.conselho || 'Sem conselho';
      (porCons[c] ||= { rec: 0, ant: 0 })[lado] += _valAn(x, mid, conta);
    }
  }
  const arr = Object.entries(porCons).filter(([, v]) => v.ant > 0 && v.rec > 0)
    .map(([c, v]) => ({ c, ...v, pct: (v.rec - v.ant) / v.ant })).sort((x, y) => y.pct - x.pct);
  if (!arr.length) return { sucesso: true, tipo: 'sem_dados', texto: `Sem dados suficientes por conselho ${_escopoAn(intencao)}.`, fala: 'Sem dados.', tabela: null, grafico: null };
  return { sucesso: true, tipo: 'crescimento', titulo: `Crescimento por conselho — ${rot} — ${ano}`,
    texto: `Crescimento de ${rot} (3 últimos meses × 3 anteriores, ${ano}): **${arr[0].c}** lidera com **${arr[0].pct >= 0 ? '+' : ''}${Math.round(arr[0].pct * 100)}%** (${_moeda(arr[0].ant)} → ${_moeda(arr[0].rec)}).`,
    fala: `${arr[0].c} é o que mais cresce.`,
    tabela: { colunas: ['Conselho', '3 meses antes', '3 últimos meses', 'Crescimento'],
      linhas: arr.map(x => [x.c, _moeda(x.ant), _moeda(x.rec), `${x.pct >= 0 ? '+' : ''}${Math.round(x.pct * 100)}%`]) },
    grafico: { tipo: 'barra', titulo: `Crescimento por conselho`, labels: arr.map(x => x.c), datasets: [{ label: '% crescimento', dados: arr.map(x => Math.round(x.pct * 100)) }] } };
}

/* ---------- bloco 9/10: voz, apresentação, robustez ---------- */
const LS_RATE = 'sia_rate';
const LS_FONTE = 'sia_fonte';
const LS_CONF = 'sia_conf';
const LS_USO = 'sia_uso';

/* 81. 'fala mais devagar' → ajusta o ritmo do TTS */
function _execVozRitmo(intencao) {
  const rates = { lento: 0.72, normal: 1.08, rapido: 1.45 };
  localStorage.setItem(LS_RATE, String(rates[intencao.ritmo] || rates.normal));
  const rot = { lento: 'lenta', normal: 'normal', rapido: 'rápida' }[intencao.ritmo] || 'normal';
  return { sucesso: true, tipo: 'voz_ritmo',
    fala: intencao.ritmo === 'lento' ? 'Falando mais devagar agora.' : intencao.ritmo === 'rapido' ? 'Falando mais rápido.' : 'Velocidade normal.',
    texto: `Velocidade da fala ajustada pra **${rot}**. Pede "fala mais devagar", "mais rápido" ou "velocidade normal" quando quiser.`,
    tabela: null, grafico: null };
}

/* 82. 'pausa a leitura' / 'continua lendo' */
function _execVozPausa(intencao) {
  const t = _norm(intencao.pergunta || '');
  const retomar = /continua|retoma|volta a ler|pode continuar/.test(t) && !/pausa|para|segura|congela/.test(t);
  try {
    if (retomar) speechSynthesis.resume();
    else { speechSynthesis.pause(); if (_audioAtual) _audioAtual.pause(); }
  } catch (e) {}
  return { sucesso: true, tipo: 'voz_pausa', fala: null,
    texto: retomar ? '▶️ Retomando a leitura.' : '⏸️ Leitura pausada — fala "continua lendo" pra retomar.',
    tabela: null, grafico: null };
}

/* 83. 'repete só o número' → fala só os valores da última resposta */
function _execRepeteNum() {
  const r = SIA_CTX.ultima_resp;
  if (!r) return { sucesso: true, tipo: 'repete_num', texto: 'Ainda não respondi nada pra repetir.', fala: null, tabela: null, grafico: null };
  const nums = [...String(r.fala || '') + ' ' + String(r.texto || '').split('\n')[0]]
    .join(' ').match(/R\$\s*[\d.,]+|\d+(?:[.,]\d+)?\s*%/g) || [];
  const fala = nums.length ? nums.slice(0, 4).join(' · ') : (r.fala || 'Sem valores na última resposta.');
  return { sucesso: true, tipo: 'repete_num', texto: `🔊 ${fala}`, fala, tabela: null, grafico: null };
}

/* 87. 'aumenta a letra' / 'diminui a letra' / 'letra normal' */
const _FONTES = [11, 12.5, 14, 15.5];
function _aplicarFonte() {
  document.documentElement.style.setProperty('--sia-fs', (+(localStorage.getItem(LS_FONTE)) || 12.5) + 'px');
}
function _execFonte(intencao) {
  const cur = +(localStorage.getItem(LS_FONTE) || '12.5');
  let idx = _FONTES.reduce((b, v, i) => Math.abs(v - cur) < Math.abs(_FONTES[b] - cur) ? i : b, 0);
  idx = intencao.fonte_dir === 0 ? 1 : Math.max(0, Math.min(_FONTES.length - 1, idx + intencao.fonte_dir));
  localStorage.setItem(LS_FONTE, String(_FONTES[idx]));
  _aplicarFonte();
  return { sucesso: true, tipo: 'fonte', fala: null,
    texto: `Letra ajustada pra **${_FONTES[idx]}px**. "Aumenta a letra" sobe mais um degrau, "letra normal" volta.`,
    tabela: null, grafico: null };
}

/* 97. 'desfaz essa resposta' → marca a última como errada no log */
function _execDesfaz() {
  const r = SIA_CTX.ultima_resp;
  if (!r) return { sucesso: true, tipo: 'desfaz', texto: 'Não tenho resposta anterior pra marcar como errada.', fala: null, tabela: null, grafico: null };
  _siaLog('feedback_neg', { pergunta: r.intencao?.pergunta || '', entendeu: r.tipo || '', desfeita: true });
  SIA_CTX.ultima_resp = null;
  try { _ctxSalvar(); } catch (e) {}
  return { sucesso: true, tipo: 'desfaz', fala: 'Anotado — resposta marcada como errada.',
    texto: 'Última resposta marcada como **errada** no log de melhoria — ela não vale mais como referência.',
    tabela: null, grafico: null };
}

/* 94. 'mostra a confiança' → exibe o % de certeza no fim das respostas */
function _execConfVisivel(intencao) {
  localStorage.setItem(LS_CONF, intencao.conf_on ? '1' : '0');
  return { sucesso: true, tipo: 'conf_visivel', fala: null,
    texto: intencao.conf_on ? 'Agora eu mostro o **nível de confiança** no fim das respostas.' : 'Confiança escondida — "mostra a confiança" liga de novo.',
    tabela: null, grafico: null };
}

/* 98. 'o que eu mais pergunto' → métricas de uso */
function _siaUso(tipo, pergunta) {
  try {
    const u = { tipos: {}, perguntas: [], ...JSON.parse(localStorage.getItem(LS_USO) || '{}') };
    u.tipos[tipo] = (u.tipos[tipo] || 0) + 1;
    if (pergunta) u.perguntas.push(_norm(pergunta));
    u.perguntas = u.perguntas.slice(-60);
    localStorage.setItem(LS_USO, JSON.stringify(u));
  } catch (e) {}
}
function _execStatsUso() {
  let u = { tipos: {}, perguntas: [] };
  try { u = { tipos: {}, perguntas: [], ...JSON.parse(localStorage.getItem(LS_USO) || '{}') }; } catch (e) {}
  const log = (() => { try { return JSON.parse(localStorage.getItem(LS_LOG) || '[]'); } catch (e) { return []; } })();
  const nErr = log.filter(l => ['nao_entendi', 'feedback_neg'].includes(l.tipo)).length;
  const total = Object.values(u.tipos).reduce((a, b) => a + b, 0);
  const top = Object.entries(u.tipos).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const freq = {}; for (const p of u.perguntas) freq[p] = (freq[p] || 0) + 1;
  const topP = Object.entries(freq).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (!total) return { sucesso: true, tipo: 'stats_uso', fala: 'Sem uso registrado ainda.',
    texto: 'Ainda não tenho uso registrado nesse aparelho — começa a perguntar que eu conto daqui pra frente.',
    tabela: null, grafico: null };
  return { sucesso: true, tipo: 'stats_uso', titulo: 'Seu uso do SIA',
    texto: `Você já fez **${total}** consultas. Mais usadas: ${top.slice(0, 3).map(([tp, n]) => `**${tp}** (${n}×)`).join(' · ')}.` +
      (topP.length ? ` Pergunta mais repetida: "${topP[0][0]}" (${topP[0][1]}×).` : '') +
      ` Falhas registradas no log: **${nErr}**.`,
    fala: `${total} consultas registradas.`,
    tabela: { colunas: ['Tipo de consulta', 'Vezes'], linhas: top.map(([tp, n]) => [tp, n]) }, grafico: null };
}

/* 90. som sutil de confirmação — bip curto antes da fala */
let _actx = null;
function _bip() {
  try {
    _actx = _actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = _actx.createOscillator(), g = _actx.createGain();
    o.type = 'sine'; o.frequency.value = 880;
    g.gain.setValueAtTime(0.05, _actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, _actx.currentTime + 0.16);
    o.connect(g); g.connect(_actx.destination);
    o.start(); o.stop(_actx.currentTime + 0.18);
  } catch (e) {}
}

/* 85. toque no gráfico → fullscreen */
function _graficoFull(g) {
  if (!g || typeof Chart === 'undefined') return;
  const ov = document.createElement('div'); ov.className = 'sia-full';
  const inner = document.createElement('div'); inner.className = 'sia-full-cv';
  const cv = document.createElement('canvas'); inner.appendChild(cv);
  const fechar = document.createElement('button'); fechar.type = 'button'; fechar.className = 'sia-full-x';
  fechar.innerHTML = '<i class="fa-solid fa-xmark"></i>';
  inner.appendChild(fechar); ov.appendChild(inner); document.body.appendChild(ov);
  const sair = () => ov.remove();
  fechar.onclick = sair; ov.onclick = e => { if (e.target === ov) sair(); };
  try {
    const cor = getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || '#b98c3f';
    new Chart(cv, { type: g.tipo === 'linha' ? 'line' : 'bar',
      data: { labels: g.labels, datasets: g.datasets.map(d => ({ label: d.label, data: d.dados, borderColor: cor, backgroundColor: cor + '55', tension: .3, fill: g.tipo === 'linha' })) },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: true } },
        scales: { x: { ticks: { font: { size: 13 }, color: '#fff' } }, y: { ticks: { font: { size: 13 }, color: '#fff' } } } } });
  } catch (e) {}
}

/* 92. expressões já usadas com sucesso viram sugestão quando não entendo */
function _simTokens(a, b) {
  const A = new Set(_norm(a).split(' ').filter(w => w.length > 3));
  const B = new Set(_norm(b).split(' ').filter(w => w.length > 3));
  if (!A.size || !B.size) return false;
  let hit = 0; B.forEach(w => { if (A.has(w)) hit++; });
  return hit / Math.max(A.size, B.size) >= 0.5;
}
function _aprendidas(tAtual) {
  let log = [];
  try { log = JSON.parse(localStorage.getItem(LS_LOG) || '[]'); } catch (e) {}
  const ok = log.filter(l => l.tipo === 'ok' && l.pergunta);
  const freq = {};
  for (const l of ok) freq[_norm(l.pergunta)] = (freq[_norm(l.pergunta)] || 0) + 1;
  const candidatas = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
  return candidatas.filter(p => _simTokens(p, tAtual)).slice(0, 3);
}
/* 99. sinônimos: termo que parece conta → sugere os nomes reais mais próximos */
function _sugerirContas(texto) {
  const t = _norm(texto);
  const termos = t.split(' ').filter(w => w.length > 4 && !_mesEstrito(w) &&
    !/quanto|total|gasto|gastou|paguei|conta|valor|foi|tinha|mostra|diz|esse|essa|este|este|desse|dessa/.test(w));
  const sugs = [];
  for (const termo of termos) {
    const chave = Object.keys(CATALOG_CONTAS).find(nk => nk.includes(termo));
    if (chave) { sugs.push(CATALOG_CONTAS[chave].chave); continue; }
    const prox = _closeMatch(termo, Object.keys(CATALOG_CONTAS).map(k => k.slice(0, 24)), 0.62);
    if (prox) { const nk = Object.keys(CATALOG_CONTAS).find(k => k.slice(0, 24) === prox); if (nk) sugs.push(CATALOG_CONTAS[nk].chave); }
    if (sugs.length >= 3) break;
  }
  return [...new Set(sugs)].slice(0, 3);
}

/* 60. relatório do conselho/campo — documento multi-congregação (entradas × saídas × saldo) */
async function _execRelatorioConselho(intencao) {
  const per = intencao.periodo;
  const linhas = await _linhasFiltradas(per, { ...intencao, congregacao: null });
  if (!linhas.length) return { sucesso: true, tipo: 'sem_dados',
    texto: `Sem dados ${_escopoTxt(intencao)} em ${_descPer(per)}.`, fala: 'Sem dados para o relatório.', tabela: null, grafico: null };
  const porCong = {};
  for (const l of linhas) {
    const g = (l.congregacao || '').trim() || '—';
    const a = porCong[g] ||= { ent: 0, sai: 0, saldo: 0 };
    a.ent += l.total_entradas; a.sai += l.total_despesas; a.saldo = l.saldo_campo;
  }
  const rank = Object.entries(porCong).sort((x, y) => y[1].ent - x[1].ent);
  const totE = rank.reduce((s, [, v]) => s + v.ent, 0), totS = rank.reduce((s, [, v]) => s + v.sai, 0);
  const escopo = intencao.conselho || 'Todo o campo';
  return { sucesso: true, tipo: 'relatorio_conselho',
    titulo: `Relatório financeiro — ${escopo} — ${per.descricao}`,
    texto: `**Relatório — ${escopo} · ${_descPer(per)}** — ${rank.length} congregações: ${_moeda(totE)} de entradas, ${_moeda(totS)} de saídas.`,
    fala: `Relatório do ${escopo}: ${rank.length} congregações, ${_moeda(totE)} de entradas.`,
    tabela: { colunas: ['Congregação', 'Entradas', 'Saídas', 'Saldo'],
      linhas: [...rank.map(([g, v]) => [g, _moeda(v.ent), _moeda(v.sai), _moeda(v.saldo)]), ['TOTAL', _moeda(totE), _moeda(totS), '—']] },
    grafico: { tipo: 'barra', titulo: `Entradas — ${escopo}`, labels: rank.map(([g]) => g), datasets: [{ label: 'Entradas', dados: rank.map(([, v]) => Math.round(v.ent * 100) / 100) }] },
    sugestoes: ['em pdf', 'compartilha', 'exporta a tabela em csv'] };
}

async function _siaGerarPdf(resp, intencao) {
  const JsPDF = window.jspdf && window.jspdf.jsPDF;
  if (!JsPDF) { resp.texto += '\n\n_Não consegui gerar o PDF — biblioteca não carregou._'; return; }
  try {
    const doc = new JsPDF({ unit: 'mm', format: 'a4' });
    const tituloDoc = _plain(resp.titulo || intencao.pergunta || 'Consulta');
    doc.setFontSize(13); doc.text('AD BRASIL — CAMPO DE RORAINÓPOLIS/RR', 14, 14);
    doc.setFontSize(11); doc.setTextColor(60);
    doc.text(doc.splitTextToSize(tituloDoc, 182), 14, 21);
    doc.setFontSize(8); doc.setTextColor(120);
    doc.text(`Emitido por ${SIA_NOME} · SGE · ${new Date().toLocaleString('pt-BR')}`, 14, 28);
    doc.setTextColor(0); doc.setFontSize(10);
    const corpo = doc.splitTextToSize(_plain(resp.texto), 182);
    doc.text(corpo, 14, 35);
    if (resp.tabela?.linhas?.length && doc.autoTable) {
      doc.autoTable({ head: [resp.tabela.colunas], body: resp.tabela.linhas.map(l => l.map(c => String(c))),
        startY: 35 + corpo.length * 4.6 + 4, styles: { fontSize: 8 },
        headStyles: { fillColor: [60, 60, 60] } });
    }
    doc.save(`sia_${resp.tipo || 'consulta'}.pdf`);
    resp.texto += '\n\n_PDF gerado — confira seus downloads._';
  } catch (e) { resp.texto += '\n\n_Falha ao gerar o PDF._'; }
}

/* 53. 'compartilha a tabela' / 'exporta em csv' → arquivo .csv (Excel abre direto) */
async function _siaExportCsv(resp) {
  if (!resp.tabela?.linhas?.length) { await _siaCompartilhar(resp, null); resp.texto += ' _(sem tabela — mandei o texto.)_'; return; }
  const csv = [resp.tabela.colunas, ...resp.tabela.linhas]
    .map(l => l.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  try {
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `sia_${resp.tipo || 'tabela'}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(a.href); } catch (e) {} }, 4000);
    resp.texto += '\n\n_Tabela exportada em CSV — confira seus downloads._';
  } catch (e) {
    try { await navigator.clipboard.writeText(csv); resp.texto += '\n\n_CSV copiado pra área de transferência — cole no Excel._'; }
    catch (e2) { resp.texto += '\n\n_Não consegui exportar a tabela._'; }
  }
}

/* 59. 'manda por whatsapp' → wa.me direto; senão share/clipboard */
async function _siaCompartilhar(resp, intencao) {
  const plain = _plain(resp.texto) + (resp.tabela?.linhas?.length
    ? '\n\n' + resp.tabela.colunas.join(' | ') + '\n' + resp.tabela.linhas.map(l => l.join(' | ')).join('\n') : '');
  if (intencao?.whats) {
    try {
      window.open('https://wa.me/?text=' + encodeURIComponent(plain), '_blank');
      resp.texto += '\n\n_Abri o WhatsApp com a mensagem pronta — é só escolher o contato._';
      return;
    } catch (e) { /* cai pro share genérico */ }
  }
  try {
    if (navigator.share) { await navigator.share({ title: `SGE · ${SIA_NOME}`, text: plain }); resp.texto += '\n\n_Compartilhado._'; }
    else { await navigator.clipboard.writeText(plain); resp.texto += '\n\n_Copiei pra área de transferência — cole onde quiser._'; }
  } catch (e) { /* usuário cancelou */ }
}

function _execExportLog() {
  let arr = []; try { arr = JSON.parse(localStorage.getItem(LS_LOG) || '[]'); } catch (e) {}
  if (!arr.length) {
    return { sucesso: true, tipo: 'acao', texto: 'O log de aprendizado está vazio — até agora entendi tudo (ou ninguém avaliou resposta ainda).', fala: 'Log vazio.', tabela: null, grafico: null };
  }
  const por = {}; for (const e of arr) por[e.tipo] = (por[e.tipo] || 0) + 1;
  const resumo = Object.entries(por).map(([k, v]) => `${k}: ${v}`).join(' · ');
  const payload = JSON.stringify(arr.slice(-200), null, 1).slice(0, 28000);
  (async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'SIA — log de aprendizado', text: payload });
      else await navigator.clipboard.writeText(payload);
      if (typeof toast === 'function') toast('Log exportado.');
    } catch (e) {}
  })();
  return { sucesso: true, tipo: 'acao',
    texto: `Log de aprendizado: **${arr.length}** registros (${resumo}). Exportei pra você me mandar.`,
    fala: `${arr.length} registros no log.`, tabela: null, grafico: null };
}

const SUGESTOES_PADRAO = [
  'Total de entradas da Sede em 2026',
  'Extrato da Sede em outubro de 2026',
  'Conta de água da Sede em julho',
  'Ranking de ofertas por congregação este ano',
];

const _nomeUsuario = () => {
  try { return (sessao()?.usuario?.nome || '').trim().split(' ')[0] || ''; } catch (e) { return ''; }
};
function _execSaudacao(intencao) {
  const sub = intencao.subtipo;
  const nome = _nomeUsuario();
  const texto = sub === 'agradecimento' ? `Por nada${nome ? ', ' + nome : ''}! Se precisar de mais algum número, é só perguntar.`
    : sub === 'despedida' ? `Até mais${nome ? ', ' + nome : ''}! Quando quiser consultar algo, é só me chamar.`
    : `Olá${nome ? ', ' + nome : ''}! Sou o **${SIA_NOME}**, assistente do SGE. Posso consultar ofertas, dízimos, despesas, saldos, contas, extratos e membros. É só perguntar.`;
  return { sucesso: true, tipo: 'saudacao', texto, fala: texto.replace(/\*+/g, ''), sugestoes: null, tabela: null, grafico: null };
}

const _escopoCurto = i => i.congregacao ? `da ${i.congregacao}` : (i.conselho ? `do ${i.conselho}` : 'de todo o campo');

function _chutesIndefinido(intencao) {
  const sug = [];
  const mid = intencao.metrica, cong = intencao.congregacao, cons = intencao.conselho, conta = intencao.conta;
  const esc = _escopoCurto(intencao);
  if (conta) { sug.push(`${conta.rotulo} ${esc} em 2026`, `${conta.rotulo} de todo o campo em 2026`); }
  if (mid && ROTULO_M[mid]) {
    const nm = ROTULO_M[mid];
    if (cong || cons) sug.push(`Total de ${nm} ${esc} em 2026`, `Extrato ${esc} em 2026`);
    else sug.push(`Total de ${nm} da Sede em 2026`, `Ranking de ${nm} por congregação este ano`);
  } else if (cong || cons) {
    sug.push(`Extrato ${esc} em 2026`, `Ofertas ${esc} este ano`, `Dízimos ${esc} em 2026`);
  }
  if (!sug.length) return SUGESTOES_PADRAO.slice(0, 4);
  return sug.slice(0, 4);
}

function _sugestoesContextuais(intencao) {
  const tipo = intencao.tipo, mid = intencao.metrica, esc = _escopoCurto(intencao);
  const sugs = [];
  if (intencao.conta) {
    const atual = _norm(intencao.conta.chave || '');
    const outras = [['energia', 'e a energia?'], ['agua e esgoto', 'e a conta de água?'], ['telefone e internet', 'e o telefone e internet?']];
    sugs.push(...outras.filter(([c]) => !atual.includes(c)).map(([, x]) => x).slice(0, 2));
    sugs.push(`extrato ${esc}`);
  } else if (tipo === 'total_periodo') {
    if (mid !== 'dizimos') sugs.push('e os dízimos?');
    if (mid !== 'ofertas') sugs.push('e as ofertas?');
    if (intencao.congregacao || intencao.conselho) sugs.push(`extrato ${esc}`);
    sugs.push(`ranking de ${ROTULO_M[mid] || 'ofertas'} este ano`);
  } else if (tipo === 'extrato') {
    sugs.push(`conta de água ${esc}`, `conta de energia ${esc}`, `ofertas ${esc} este ano`);
  } else if (tipo === 'ranking') {
    sugs.push(`${ROTULO_M[mid] || 'ofertas'} da Sede este ano`, 'e os dízimos?');
  } else if (tipo === 'membros') {
    sugs.push('membros da Sede', 'extrato da Sede em 2026');
  } else if (tipo === 'dizimos_membro') {
    sugs.push('e em outro mês?', intencao.congregacao ? `extrato ${esc} em 2026` : 'extrato da Sede em 2026');
  }
  return sugs.slice(0, 3);
}

function _execIndefinido(intencao, tentativa) {
  if (tentativa >= 3) {
    return { sucesso: false, tipo: 'indefinido',
      texto: 'Vamos de outro jeito: me diga **o quê** (ofertas, dízimos, conta de água, extrato, membros…), **de quem** (Sede, Filadélfia, Conselho 2…) e **quando** (mês/ano).',
      fala: 'Me diga o quê, de quem e quando.', sugestoes: SUGESTOES_PADRAO.slice(0, 3), tabela: null, grafico: null };
  }
  if (tentativa === 2) {
    return { sucesso: false, tipo: 'indefinido',
      texto: 'Ainda não consegui entender. Eu respondo sobre **ofertas, dízimos, despesas, saldos, contas analíticas, extratos e membros**.',
      fala: 'Ainda não entendi.', sugestoes: null, tabela: null, grafico: null };
  }
  /* 92/99. expressões aprendidas (log) e sinônimos de conta entram nos chutes */
  const aprendidas = _aprendidas(intencao.pergunta || '');
  const sinonimos = _sugerirContas(intencao.pergunta || '').map(c => `${c} em novembro`);
  const chutes = _chutesIndefinido(intencao);
  const padrao = chutes.every(s => SUGESTOES_PADRAO.includes(s));
  const extras = [...aprendidas, ...sinonimos].filter(s => !chutes.includes(s));
  if (extras.length) {
    return { sucesso: false, tipo: 'indefinido',
      texto: 'Não entendi essa — mas pelo que você já perguntou antes e pelas contas do campo, acho que quis algo assim:',
      fala: 'Não entendi — tenta uma das opções na tela.',
      sugestoes: [...extras, ...chutes].slice(0, 4), tabela: null, grafico: null };
  }
  /* se falhou mas a conversa tem um assunto ativo, oferece continuações dele —
     é o caso "conversei sobre energia e ela se perdeu" */
  const topico = SIA_CTX.ultimo && (SIA_CTX.ultimo.conta?.rotulo ||
    (SIA_CTX.ultimo.membro_busca) ||
    (SIA_CTX.ultimo.metrica && (ROTULO_M[SIA_CTX.ultimo.metrica] || METRICAS[SIA_CTX.ultimo.metrica]?.rotulo)));
  if (topico && SIA_CTX.ultimo) {
    const sugs = [];
    if (SIA_CTX.ultimo.conta) sugs.push(`média de ${SIA_CTX.ultimo.conta.rotulo}`, `${SIA_CTX.ultimo.conta.rotulo} por congregação`, `${SIA_CTX.ultimo.conta.rotulo} em 2026`);
    else if (SIA_CTX.ultimo.membro_busca) sugs.push(`dízimos de ${SIA_CTX.ultimo.membro_busca} este ano`, `ofertas de ${SIA_CTX.ultimo.membro_busca}`);
    else if (SIA_CTX.ultimo.metrica) sugs.push(`${topico} por congregação`, `média de ${topico}`, `extrato de ${topico}`);
    if (sugs.length) {
      return { sucesso: false, tipo: 'indefinido',
        texto: `Não entendi essa parte — mas ainda estamos falando de **${topico}**? Se sim, tenta assim:`,
        fala: `Não entendi — ainda falamos de ${topico}?`,
        sugestoes: sugs.slice(0, 3), tabela: null, grafico: null };
    }
  }
  return { sucesso: false, tipo: 'indefinido',
    texto: padrao
      ? 'Não entendi essa. Eu respondo sobre **ofertas, dízimos, despesas, saldos e membros**.'
      : 'Não entendi direito — mas acho que você quis algo assim. É uma dessas? Toque na opção ou reformule a pergunta:',
    fala: padrao ? 'Não entendi a pergunta.' : 'Acho que você quis uma dessas opções na tela. Confere?',
    sugestoes: padrao ? null : chutes, tabela: null, grafico: null };
}

/* ---------- contexto ---------- */
const RE_CONTINUACAO = /^\s*(e\b|e ai|agora|tambem|no |na |nos |em |de |do |da |para |mesmo|igual|ja |e o |e a |e os |e as |e mais|tem mais|e o resto|e os outros|e as outras|e tambem|detalha|detalha ai|abre isso|completa|continua|segue|mostra mais|me mostra mais|e por|e nas|e nos|e em|e com|e sem|e do|e da|e de|e nas congregacoes|e por congregacao|e por mes|e por ano|e no|e na|por congregacao|por mes|por ano|por semana|so isso|so isso\?|mais o que|e alem|alem|dividi|divide|quebra|separa)/;
/* memória RAM da conversa: ultimo = última intenção, historico = últimas 8 */
const SIA_CTX = { ultimo: null, falhas: 0, historico: [] };

function _mesclarContexto(intencao, ctx) {
  if (!ctx) return intencao;
  if (intencao.tipo === 'indefinido' && ctx.tipo) intencao.tipo = ctx.tipo;
  const tf = intencao.tipo;
  const slots = ['metrica'];
  /* escopo (congregação/conselho) NÃO herda quando a pergunta abre assunto
     novo com período próprio — "quem parou de dizimar em 2026" não pode
     ficar preso na congregação da pergunta anterior */
  const assuntoNovo = (intencao.conta && intencao.conta.chave !== ctx.conta?.chave) ||
    (intencao.membro_busca && _norm(intencao.membro_busca) !== _norm(ctx.membro_busca || '')) ||
    (intencao.metrica && ctx.metrica && intencao.metrica !== ctx.metrica) ||
    (intencao.diz_sub && ctx.diz_sub && intencao.diz_sub !== ctx.diz_sub) ||
    (intencao.cad_sub && ctx.cad_sub && intencao.cad_sub !== ctx.cad_sub) ||
    (intencao.listar_todos && !ctx.listar_todos);
  const perNovo = intencao.periodo && !intencao.periodo.implicito;
  if (!(assuntoNovo && perNovo)) slots.push('congregacao', 'conselho');
  if (tf === 'dizimos_membro') slots.push('membro_busca');
  if (tf === 'dizimistas_analise') slots.push('diz_sub', 'diz_top', 'listar_todos');
  if (tf === 'comparativo') slots.push('comp_sub');
  if (tf === 'cadastro_membros') slots.push('cad_sub');
  if (tf === 'compara_membros') slots.push('membro_busca', 'membro_busca2');
  if (tf === 'dizimos_membro' || tf === 'contato_membro') slots.push('membro_busca');
  if (tf === 'maior_item') slots.push('maior_lado', 'maior_menor');
  if (tf === 'ranking_contas') slots.push('rc_lado', 'rc_n');
  if (tf === 'pct_conta') slots.push('conta');
  if (tf === 'ticket_medio') slots.push('tk_sub');
  for (const s of slots) if (!intencao[s] && ctx[s]) intencao[s] = ctx[s];
  /* conta analítica: só herda quando a pergunta não abre um assunto de métrica
     novo — "e os repasses?" depois de falar de "energia" NÃO pode virar
     "repasses de energia". Herda em "e a média?", "em novembro?", "e na sede?" */
  if (!intencao.conta && ctx.conta &&
      (!intencao.metrica || intencao.metrica === 'conta_livre' || intencao.metrica === ctx.metrica)) {
    intencao.conta = ctx.conta;
  }
  /* período: herda só se o da pergunta é implícito; filtro de SEMANAS não
     atravessa pra pergunta que já trouxe entidade própria (recomeço) */
  const temProprio = !!(intencao.congregacao || intencao.conselho || intencao.conta ||
    intencao.membro_busca || intencao.metrica || intencao.diz_sub || intencao.cad_sub || intencao.listar_todos);
  if ((!intencao.periodo || intencao.periodo.implicito) && ctx.periodo) {
    if (!(temProprio && ctx.periodo.semanas)) intencao.periodo = ctx.periodo;
  }
  intencao.herdado = true;
  intencao.confianca = Math.max(intencao.confianca || 0, 0.7);
  return intencao;
}

/* ---------- orquestrador ---------- */
/* ============ CONHECIMENTO GERAL OFFLINE — executores novos ============ */

/* ---- calculadora natural: avalia expressão em português com segurança ---- */
function _avaliarExpressao(expr) {
  let e = _normMath(expr);
  /* porcentagem primeiro: '15% de 2400' ou '15 por cento de 2400' → (15/100)*2400 */
  e = e.replace(/(\d[\d.,]*)\s*(?:%|por\s*cento)\s*de\s*(\d[\d.,]*)/g, '(( $1 )/100)*( $2 )');
  e = e.replace(/(\d[\d.,]*)\s*(?:%|por\s*cento)\s*sobre\s*(\d[\d.,]*)/g, '(( $1 )/100)*( $2 )');
  e = e.replace(/\bdividido\s+por\b/g, '/').replace(/\bmultiplicado\s+por\b/g, '*');
  e = e.replace(/\bvezes\b/g, '*').replace(/\bx\b/g, '*');
  e = e.replace(/\bmais\b/g, '+').replace(/\bmenos\b/g, '-');
  e = e.replace(/\bsobre\b/g, '/');
  /* números pt-BR: 1.234,56 → 1234.56 */
  e = e.replace(/\d[\d.,]*/g, m => {
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(m)) return m.replace(/\./g, '').replace(',', '.');
    if (/^\d+,\d+$/.test(m)) return m.replace(',', '.');
    return m;
  });
  /* sanitização estrita: só dígitos, operadores, parênteses, pontos e espaços */
  if (!/^[\d\s+\-*/().,]+$/.test(e)) return { erro: true };
  if (!/\d/.test(e) || !/[+\-*/]/.test(e)) return { erro: true };
  try {
    const val = Function('"use strict"; return (' + e + ')')();
    if (typeof val !== 'number' || !isFinite(val)) return { erro: true };
    return { valor: val };
  } catch (err) { return { erro: true }; }
}
function _execCalc(intencao) {
  const r = _avaliarExpressao(intencao.expr || '');
  if (r.erro) {
    return { sucesso: false, tipo: 'indefinido',
      texto: 'Não consegui calcular essa expressão. Tenta assim: **quanto é 15% de 2400** ou **350 mais 280 menos 90**.',
      fala: 'Não consegui calcular.', sugestoes: ['quanto é 15% de 2400', '1240 dividido por 5'], tabela: null, grafico: null };
  }
  const v = r.valor;
  const inteiro = Math.abs(v - Math.round(v)) < 1e-9;
  const txt = v.toLocaleString('pt-BR', inteiro ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const exprBonita = String(intencao.expr).trim().replace(/\s+/g, ' ');
  return { sucesso: true, tipo: 'calculadora',
    texto: `**${exprBonita}** = **${txt}**`,
    fala: `Dá ${txt}.`,
    sugestoes: ['quanto é 10% desse valor', 'agora divide isso por 5'],
    tabela: null, grafico: null };
}

/* ---- datas & calendário ---- */
const _DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const _FERIADOS_FIXOS = { '01/01': 'Confraternização Universal', '21/04': 'Tiradentes', '01/05': 'Dia do Trabalho', '07/09': 'Independência do Brasil', '12/10': 'Nossa Senhora Aparecida', '02/11': 'Finados', '15/11': 'Proclamação da República', '25/12': 'Natal', '31/12': 'Véspera de ano novo', '24/12': 'Véspera de Natal' };
function _parseDataBr(t) {
  let m = t.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (m) return { dia: +m[1], mes: +m[2], ano: m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : null };
  m = t.match(/(\d{1,2})\s+(?:de\s+)?(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+(?:de\s+)?(\d{4}))?/);
  if (m) {
    const mi = MESES.findIndex(x => _norm(x) === _norm(m[2]));
    if (mi >= 0) return { dia: +m[1], mes: mi + 1, ano: m[3] ? +m[3] : null };
  }
  return null;
}
function _execDataInfo(intencao) {
  const t = _norm(intencao.pergunta);
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  if (/que (dia|data) (e|eh) hoje|data de hoje/.test(t)) {
    const s = `${hoje.toLocaleDateString('pt-BR')} — ${_DIAS_SEMANA[hoje.getDay()]}`;
    return { sucesso: true, tipo: 'data_info', texto: `Hoje é **${s}**, semana ${Math.min(5, Math.ceil(hoje.getDate() / 7))} do mês.`, fala: s, tabela: null, grafico: null };
  }
  const alvoNome = Object.entries(_FERIADOS_FIXOS).find(([k, v]) => t.includes(_norm(v).split('(')[0].trim()));
  let alvo = null, rotulo = '';
  if (/natal/.test(t) && !/\d/.test(t)) { alvo = { dia: 25, mes: 12, ano: null }; rotulo = 'o Natal'; }
  else if (/ano novo|virada|reveillon|ano-novo/.test(t)) { alvo = { dia: 1, mes: 1, ano: null }; rotulo = 'o ano novo'; }
  else if (/fim do ano|final do ano|acaba o ano|termino do ano/.test(t)) { alvo = { dia: 31, mes: 12, ano: null }; rotulo = 'o fim do ano'; }
  else if (/pascoa/.test(t)) { alvo = { dia: 5, mes: 4, ano: null }; rotulo = 'a Páscoa (domingo, data aproximada — varia a cada ano)'; }
  else if (/carnaval/.test(t)) { alvo = { dia: 17, mes: 2, ano: null }; rotulo = 'o Carnaval (data aproximada — varia a cada ano)'; }
  else if (/dia das maes/.test(t)) { alvo = { dia: 10, mes: 5, ano: null }; rotulo = 'o Dia das Mães (2º domingo de maio, aproximado)'; }
  else if (/dia dos pais/.test(t)) { alvo = { dia: 9, mes: 8, ano: null }; rotulo = 'o Dia dos Pais (2º domingo de agosto, aproximado)'; }
  else if (alvoNome) { const [dd, mm] = alvoNome[0].split('/').map(Number); alvo = { dia: dd, mes: mm, ano: null }; rotulo = alvoNome[1]; }
  else alvo = _parseDataBr(t);
  if (!alvo) {
    return { sucesso: false, tipo: 'indefinido',
      texto: 'Me diz a data que você quer — tipo **que dia da semana cai 25/12** ou **quantos dias faltam pro natal**.',
      fala: 'Me diz a data.', sugestoes: ['que dia da semana cai 25/12', 'quantos dias faltam pro natal'], tabela: null, grafico: null };
  }
  let ano = alvo.ano || hoje.getFullYear();
  let dt = new Date(ano, alvo.mes - 1, alvo.dia);
  if (!alvo.ano && dt < hoje) { dt = new Date(ano + 1, alvo.mes - 1, alvo.dia); ano = ano + 1; }
  const dataBr = `${String(alvo.dia).padStart(2, '0')}/${String(alvo.mes).padStart(2, '0')}/${ano}`;
  const diaSem = _DIAS_SEMANA[dt.getDay()];
  const diffDias = Math.round((dt - hoje) / 864e5);
  const partes = [`**${dataBr}** cai numa **${diaSem}**`];
  let fala = `${dataBr} cai numa ${diaSem}.`;
  if (diffDias === 0) { partes.push('— é **hoje**!'); fala = `É hoje — ${diaSem}.`; }
  else if (diffDias > 0) { partes.push(`— faltam **${diffDias} dias**`); fala += ` Faltam ${diffDias} dias.`; }
  if (rotulo) partes.push(`(${rotulo})`);
  return { sucesso: true, tipo: 'data_info',
    texto: partes.join(' '), fala,
    sugestoes: ['que dia é hoje', 'quantos dias faltam pra virada'], tabela: null, grafico: null };
}

/* ---- bíblia offline: referências pedidas + temas ---- */
const BIBLIA_REFS = {
  'malaquias 3:10': 'Trazei todos os dízimos à casa do tesouro, para que haja mantimento na minha casa, e depois fazei prova de mim — diz o Senhor dos Exércitos — se eu não vos abrir as janelas do céu, e não derramar sobre vós uma bênção tal, que dela vos advenha a maior abastança.',
  'malaquias 3:8': 'Roubará o homem a Deus? Todavia vós me roubais, e dizeis: Em que te roubamos? Nos dízimos e nas ofertas alçadas.',
  'joao 3:16': 'Porque Deus amou o mundo de tal maneira que deu o seu Filho unigênito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna.',
  'salmos 23:1': 'O Senhor é o meu pastor; nada me faltará.',
  'salmos 91:1': 'Aquele que habita no esconderijo do Altíssimo, à sombra do Onipotente descansará.',
  'proverbios 3:9': 'Honra ao Senhor com os teus bens, e com a primeira parte de todos os teus ganhos.',
  'proverbios 3:10': 'E se encherão os teus celeiros abundantemente, e transbordarão de mosto os teus lagares.',
  'mateus 6:33': 'Mas buscai primeiro o Reino de Deus, e a sua justiça, e todas essas coisas vos serão acrescentadas.',
  'mateus 6:21': 'Porque onde estiver o teu tesouro, aí estará também o teu coração.',
  'filipenses 4:13': 'Posso todas as coisas naquele que me fortalece.',
  'filipenses 4:19': 'E o meu Deus, segundo as suas riquezas, suprirá todas as vossas necessidades em glória, por Cristo Jesus.',
  '2corintios 9:7': 'Cada um contribua segundo propôs no seu coração; não com tristeza, ou por necessidade; porque Deus ama ao que dá com alegria.',
  '2corintios 9:6': 'E digo isto: Que o que semeia pouco, pouco também ceifará; e o que semeia em abundância, em abundância ceifará.',
  'lucas 16:10': 'Quem é fiel no mínimo, também é fiel no muito; quem é injusto no mínimo, também é injusto no muito.',
  'salmos 1:1': 'Bem-aventurado o homem que não anda segundo o conselho dos ímpios, nem se detém no caminho dos pecadores, nem se assenta na roda dos escarnecedores.',
  'josué 1:9': 'Não te mandei eu? Esforça-te, e tem bom ânimo; não temas, nem te espantes; porque o Senhor teu Deus é contigo, por onde quer que andares.',
  'isaias 40:31': 'Mas os que esperam no Senhor renovarão as forças, subirão com asas como águias; correrão, e não se cansarão; caminharão, e não se fatigarão.',
  'jeremias 29:11': 'Porque eu bem sei os pensamentos que penso de vós — diz o Senhor — pensamentos de paz, e não de mal, para vos dar o fim que esperais.',
  'hebreus 11:1': 'Ora, a fé é o firme fundamento das coisas que se esperam, e a prova das coisas que se não veem.',
  'romanos 8:28': 'E sabemos que todas as coisas contribuem juntamente para o bem daqueles que amam a Deus, daqueles que são chamados segundo o seu propósito.',
  'salmos 37:5': 'Entrega o teu caminho ao Senhor; confia nele, e ele tudo fará.',
  'proverbios 21:5': 'Os pensamentos do diligente tendem só para a abundância, mas os de todo o apressado, tão-somente para a pobreza.',
  '1corintios 14:40': 'Mas tudo seja feito com decência e ordem.',
  '1pedro 4:10': 'Cada um administre aos outros o dom como o recebeu, como bons despenseiros da multiforme graça de Deus.',
  'genesis 28:22': 'E de tudo quanto me deres, certamente te darei o dízimo.',
  'levitico 27:30': 'Também todas as primícias da terra, do grão e do fruto das árvores, são do Senhor; santos são ao Senhor.',
};
const BIBLIA_TEMAS = {
  dizimo: ['malaquias 3:10', 'malaquias 3:8', 'genesis 28:22', 'levitico 27:30'],
  oferta: ['2corintios 9:7', '2corintios 9:6', 'proverbios 3:9'],
  gratidao: ['salmos 37:5', 'filipenses 4:19', 'mateus 6:33'],
  fe: ['hebreus 11:1', 'isaias 40:31', 'filipenses 4:13'],
  protecao: ['salmos 91:1', 'salmos 23:1', 'josué 1:9'],
  direcao: ['proverbios 3:9', 'salmos 37:5', 'mateus 6:33'],
  trabalho: ['proverbios 21:5', '1corintios 14:40'],
  esperanca: ['jeremias 29:11', 'isaias 40:31'],
  fidelidade: ['lucas 16:10', '1pedro 4:10', 'malaquias 3:10'],
  mordomia: ['1pedro 4:10', 'lucas 16:10', 'mateus 6:21'],
  prosperidade: ['proverbios 3:9', 'proverbios 3:10', 'malaquias 3:10'],
};
const _rotuloRef = ref => {
  const m = ref.match(/^(.+?)\s+(\d+):(\d+)$/);
  if (!m) return ref;
  const livros = { joao: 'João', salmos: 'Salmos', malaquias: 'Malaquias', proverbios: 'Provérbios', mateus: 'Mateus', filipenses: 'Filipenses', lucas: 'Lucas', josué: 'Josué', isaias: 'Isaías', jeremias: 'Jeremias', hebreus: 'Hebreus', romanos: 'Romanos', genesis: 'Gênesis', levitico: 'Levítico', '1corintios': '1 Coríntios', '2corintios': '2 Coríntios', '1pedro': '1 Pedro' };
  return `${livros[m[1]] || m[1]} ${m[2]}:${m[3]}`;
};
function _execBiblia(intencao) {
  const t = _norm(intencao.pergunta);
  let ref = null;
  const mRef = t.match(/((?:[12]\s*(?:corintios|pedro|tessalonicenses|timoteo|samuel|reis|cronicas)|genesis|exodo|levitico|numeros|deuteronomio|josue|juizes|rute|esdras|neemias|ester|salmos?|proverbios|eclesiastes|isaias|jeremias|ezequiel|daniel|oseias|joel|amos|jonas|miqueias|naum|habacuque|sofonias|ageu|zacarias|malaquias|mateus|marcos|lucas|joao|atos|romanos|galatas|efesios|filipenses|colossenses|tito|filemom|hebreus|tiago|judas|apocalipse))\s+(\d+)(?:[:.,]\s*(\d+))?/);
  if (mRef) {
    const livro = mRef[1].replace(/\s+/g, '');
    const cap = mRef[2], vers = mRef[3] || '1';
    ref = `${livro} ${cap}:${vers}`;
  }
  if (ref && BIBLIA_REFS[ref]) {
    return { sucesso: true, tipo: 'biblia',
      texto: `**${_rotuloRef(ref)}** — "${BIBLIA_REFS[ref]}"`,
      fala: BIBLIA_REFS[ref],
      sugestoes: ['versículo sobre dízimo', 'versículo sobre fé'], tabela: null, grafico: null };
  }
  if (ref) {
    return { sucesso: true, tipo: 'biblia',
      texto: `**${_rotuloRef(ref)}** ainda não está na minha base offline — ela é enxuta por enquanto. Mas posso te dar versículos por **tema**: dízimo, fé, gratidão, proteção, direção…`,
      fala: 'Essa referência ainda não está na minha base — tenta por tema.',
      sugestoes: ['versículo sobre proteção', 'versículo sobre gratidão'], tabela: null, grafico: null };
  }
  const tema = Object.keys(BIBLIA_TEMAS).find(k => t.includes(k) || t.includes(k + 's') || (k === 'dizimo' && /dizim/.test(t)) || (k === 'fe' && /\bfé\b/.test(intencao.pergunta.toLowerCase())));
  if (tema || /versiculo|palavra|biblia/.test(t)) {
    const pool = BIBLIA_TEMAS[tema] || Object.values(BIBLIA_TEMAS).flat();
    const pick = pool[(new Date().getDate() + new Date().getMinutes()) % pool.length];
    const extra = tema ? '' : ' Se quiser um tema específico: dízimo, fé, gratidão, proteção, direção, esperança, fidelidade, mordomia…';
    return { sucesso: true, tipo: 'biblia',
      texto: `**${_rotuloRef(pick)}** — "${BIBLIA_REFS[pick]}"${extra}`,
      fala: BIBLIA_REFS[pick],
      sugestoes: ['versículo sobre dízimo', 'outro versículo'], tabela: null, grafico: null };
  }
  return { sucesso: false, tipo: 'indefinido', texto: 'Pede assim: **o que diz Malaquias 3:10** ou **versículo sobre fé**.', fala: 'Pede uma referência ou um tema.', tabela: null, grafico: null };
}

/* ---- cordialidade ---- */
function _execQuemSou() {
  const txt = `Sou o **${SIA_NOME}** — o assistente do SGE. Fui feito pra conversar sobre o caixa do campo (ofertas, dízimos, contas, saldos, extratos), ajudar com o app (te ensino os fluxos passo a passo), e agora também calculo, conto datas, leio versículos e entendo mesmo com erro de digitação. Não pesquiso na internet — meu mundo é o SGE e o que já trago comigo.`;
  return { sucesso: true, tipo: 'saudacao', texto: txt, fala: `Sou o ${SIA_NOME}, o assistente do SGE.`,
    sugestoes: ['o que você sabe fazer', 'me dá um versículo', 'me ensina a fechar a semana'], tabela: null, grafico: null };
}

function _execAgradecimento() {
  const h = new Date().getHours();
  const pool = [
    'Por nada! Tô aqui sempre que precisar.',
    'Imagina! Qualquer coisa é só chamar.',
    'Disponha — pra isso eu existo.',
    'De nada! Bom trabalho por aí.',
    'Sempre às ordens. Pode contar comigo.',
  ];
  const txt = pool[(h + new Date().getMinutes()) % pool.length];
  return { sucesso: true, tipo: 'saudacao', texto: txt, fala: txt,
    sugestoes: ['o que você sabe fazer', 'me dá um versículo'], tabela: null, grafico: null };
}

/* ---- tutoriais: passo a passo dos fluxos principais ---- */
const TUTORIAIS = [
  { re: /lanc\w*\s+(um\s+)?(o\s+)?dizimo|lancar\s+dizimo|lancamento\s+de\s+dizimo/, titulo: 'Lançar o dízimo de um irmão', passos: ['Abra **Dizimistas** no menu', 'Toque em **Lançamentos Semanais**', 'Escolha a semana e a congregação', 'Toque na célula do irmão e digite o valor', 'Salve — a grade recalcula os totais sozinha'], ui: 'lancamentos semanais' },
  { re: /fech\w*\s+(a\s+|o\s+)?semana|fechamento\s+semanal|envia\w*\s+(o\s+)?caixa/, titulo: 'Fechar a semana (envio de caixa)', passos: ['Abra **Financeiro** → **Envio de Caixa**', 'Confira os lançamentos da semana', 'Toque em **Fechar e Enviar**', 'A central confere na Conferência de Caixa'], ui: 'envio de caixa' },
  { re: /imprim\w*\s+(a\s+)?prestacao|prestacao\s+convencional/, titulo: 'Imprimir a Prestação Convencional', passos: ['Abra **Financeiro** → **Prestação Convencional**', 'Escolha o mês', 'Toque em **Impressão de Relatórios**', 'Marque os relatórios desejados e gere a prévia em PDF'], ui: 'prestacao convencional' },
  { re: /lanc\w*\s+(uma\s+)?(a\s+)?despesa|lancar\s+saida|lancar\s+conta/, titulo: 'Lançar uma despesa/saída', passos: ['Abra **Financeiro** → **Envio de Caixa**', 'Na semana aberta, seção de saídas', 'Escolha a rubrica, descreva e informe o valor', 'Confirme o lançamento'], ui: 'envio de caixa' },
  { re: /cadastr\w*\s+(um\s+)?dizimista|cadastro\s+de\s+dizimista/, titulo: 'Cadastrar um dizimista', passos: ['Abra **Dizimistas** → **Rol de Dizimistas**', 'Toque em **Novo dizimista**', 'Preencha nome, congregação e dados', 'Salve — ele já aparece na grade de lançamentos'], ui: 'rol de dizimistas' },
  { re: /quem\s+(parou|deixou)\s+de\s+dizimar|ve\w+\s+quem\s+nao\s+dizim/, titulo: 'Ver quem parou de dizimar', passos: ['Abra **Dizimistas** → **Análise de Dizimistas**', 'Use o filtro de fidelidade/evasão', 'Ou me pergunte direto: *quem parou de dizimar*'], ui: 'analise de dizimistas' },
];
function _execTutorial(intencao) {
  const t = _norm(intencao.pergunta);
  const tut = TUTORIAIS.find(x => x.re.test(t));
  if (!tut) {
    return { sucesso: true, tipo: 'tutorial',
      texto: 'Posso te ensinar os fluxos principais passo a passo. É só pedir, por exemplo:',
      fala: 'Pede um fluxo que eu te ensino.',
      sugestoes: ['como faço pra lançar um dízimo', 'como fecho a semana', 'como imprimo a prestação', 'como cadastro um dizimista'],
      tabela: null, grafico: null };
  }
  const passosTxt = tut.passos.map((p, i) => `${i + 1}. ${p}`).join('\n');
  return { sucesso: true, tipo: 'tutorial',
    texto: `**${tut.titulo}**\n${passosTxt}`,
    fala: `${tut.titulo}: ${tut.passos[0]}. O passo a passo completo tá na tela.`,
    sugestoes: [`abre ${tut.ui}`, 'o que você sabe fazer'],
    tabela: null, grafico: null };
}

/* ================= IA (Gemini via Edge Function) =================
   A chave mora no cofre do Supabase — o app só chama api('perguntar_ia').
   Redigir: regras extraem os números, a IA apresenta com naturalidade.
   Geral: o que as regras não cobrem a IA responde como assistente livre. */

function _iaOnline() {
  try { return navigator.onLine !== false; } catch (e) { return true; }
}

/* chamada única e silenciosa — qualquer falha vira null e o fluxo cai
   nas regras sem o usuário perceber */
async function _iaChamar(modo, pergunta, extra) {
  if (!_iaOnline()) return null;
  try {
    const tk = typeof _tk === 'function' ? _tk() : null;
    const ctrl = new AbortController();
    const prazo = setTimeout(() => ctrl.abort(), 9000);
    let r;
    try {
      r = await api('perguntar_ia', {
        modo, pergunta: String(pergunta || '').slice(0, 1200),
        dados: extra?.dados || '', resposta_base: extra?.base || '',
        historico: extra?.historico || '',
      }, tk);
    } finally { clearTimeout(prazo); }
    if (r && r.ok && r.texto) return r.texto;
    return null;
  } catch (e) { return null; }
}

/* histórico leve pra fluidez: últimas 3 trocas, cortadas */
function _iaHistorico() {
  try {
    const h = (SIA_CTX.historicoResp || []).slice(-3);
    return h.map(x => `Usuário: ${x.p}\nSIA: ${x.r}`).join('\n');
  } catch (e) { return ''; }
}

/* quais respostas passam pela redação da IA: as de dados financeiros
   curtas. Extratos longos/documentos ficam estruturados como estão —
   ali o formato de relatório é melhor que prosa */
function _iaDeveRedigir(resp, intencao) {
  if (!resp || !resp.sucesso || !resp.texto) return false;
  if (resp.ia) return false;
  if ((resp.texto || '').length > 620) return false;
  if (['saudacao', 'tutorial', 'data_info', 'hora_info', 'biblia', 'calculadora', 'glossario',
       'capacidades', 'exemplo', 'recap', 'acao', 'sem_dados', 'vazio'].includes(resp.tipo)) return false;
  return /R\$/.test(resp.texto) || !!resp.tabela;
}

function _iaDadosCompactos(resp) {
  const partes = [];
  if (resp.tabela?.linhas?.length) {
    partes.push('Tabela (' + resp.tabela.colunas.join(' | ') + '):');
    for (const l of resp.tabela.linhas.slice(0, 10)) partes.push('  ' + l.join(' | '));
    if (resp.tabela.linhas.length > 10) partes.push(`  …e mais ${resp.tabela.linhas.length - 10} linhas`);
  }
  if (resp.titulo) partes.push('Título da consulta: ' + resp.titulo);
  return partes.join('\n').slice(0, 3200);
}

const _iaLimpo = s => String(s || '').replace(/\*\*/g, '').replace(/_/g, '').replace(/\n/g, ' ').slice(0, 400);

async function perguntar(texto) {
  /* 61. restaura o contexto persistido na primeira pergunta da sessão */
  if (!SIA_CTX._restaurado) { SIA_CTX._restaurado = true; _ctxRestaurar(); }
  /* escolha numerada: 'o 2', 'o primeiro' → pega da lista de desambiguação anterior */
  const mOrd = _norm(texto).match(/^(?:o|a)?\s*(primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|\d+)\s*(?:º|ª|°)?\s*[!.?]*$/);
  if (mOrd && SIA_CTX.pendentes?.length) {
    const MAP = { primeiro: 1, primeira: 1, segundo: 2, segunda: 2, terceiro: 3, terceira: 3, quarto: 4, quarta: 4, quinto: 5, quinta: 5 };
    const n = MAP[mOrd[1]] || parseInt(mOrd[1], 10);
    if (n >= 1 && n <= SIA_CTX.pendentes.length) texto = SIA_CTX.pendentes[n - 1];
  }

  let intencao = await interpretar(texto);
  const t = _norm(texto);
  /* continuação: conectivo, pergunta curta, ou pergunta cujo tipo/slots já
     casou o interpretar mas está incompleta (herda só o que falta) */
  const ehCont = RE_CONTINUACAO.test(t) || t.split(' ').length <= 6;
  const achouAlgo = !!(intencao.metrica || intencao.congregacao || intencao.conselho || intencao.conta ||
    intencao.membro_busca || (intencao.periodo && !intencao.periodo.implicito) ||
    ['ranking', 'extrato', 'membros', 'comparativo', 'dizimistas_analise', 'despesas_fixas', 'cadastro_membros',
     'maior_item', 'ranking_contas', 'pct_conta', 'ranking_saldo', 'contas_zeradas',
     'conta_crescimento', 'ticket_medio', 'proporcao', 'detalhe_entradas',
     'detalhe_saidas', 'arrecadacao_semana', 'ranking_repasses', 'repasse_vs_op',
     'copiar', 'relatorio_conselho',
     'anomalia', 'fora_curva', 'queda', 'variacao_membro', 'pendencias_fechamento',
     'projecao', 'yoy', 'sazonalidade', 'diff_mes', 'crescimento'].includes(intencao.tipo));
  if (SIA_CTX.ultimo && ehCont && (achouAlgo || RE_CONTINUACAO.test(t) || intencao.media) &&
      !['saudacao', 'vazio'].includes(intencao.tipo)) {
    intencao = _mesclarContexto(intencao, SIA_CTX.ultimo);
  }

  let resposta;
  try {
    /* 'exporta isso em csv', 'manda por whatsapp' sem contexto próprio → opera
       sobre a última resposta de dados (não vale pra ação 'log') */
    if (['csv', 'pdf', 'compartilhar'].includes(intencao.acao) &&
        ['indefinido', 'vazio'].includes(intencao.tipo) && SIA_CTX.ultima_resp) {
      resposta = { ...SIA_CTX.ultima_resp };
    } else if (intencao.tipo === 'repete') {
      resposta = SIA_CTX.ultima_resp
        ? { ...SIA_CTX.ultima_resp }
        : { sucesso: true, tipo: 'sem_dados', texto: 'Ainda não respondi nada nessa conversa pra repetir.', fala: 'Nada pra repetir ainda.', tabela: null, grafico: null };
    } else if (intencao.tipo === 'cancelar') {
      /* 62. 'esquece tudo' → reset total, inclusive o contexto persistido */
      SIA_CTX.ultimo = null; SIA_CTX.pendentes = null; SIA_CTX.falhas = 0; SIA_CTX.historico = [];
      SIA_CTX.ultima_resp = null; try { localStorage.removeItem(LS_CTX); } catch (e) {}
      try { speechSynthesis.cancel(); } catch (e) {}
      resposta = { sucesso: true, tipo: 'saudacao', texto: 'Feito — parei e limpei o contexto. Pode perguntar outra coisa.', fala: 'Pronto.', tabela: null, grafico: null };
    } else if (intencao.tipo === 'volta') {
      /* 63. 'volta' / 'a pergunta anterior' → reexecuta a pergunta anterior */
      const h = SIA_CTX.historico || [];
      if (h.length < 2) {
        resposta = { sucesso: true, tipo: 'saudacao', texto: 'Não tem pergunta anterior pra voltar.', fala: 'Sem pergunta anterior.', tabela: null, grafico: null };
      } else {
        h.pop();                    /* tira a atual */
        const anterior = h.pop();   /* a anterior roda de novo */
        SIA_CTX.ultimo = h.length ? h[h.length - 1] : null;
        return perguntar(anterior.pergunta);
      }
    }
    else if (intencao.tipo === 'calculadora') resposta = _execCalc(intencao);
    else if (intencao.tipo === 'hora_info') {
      const ag = new Date();
      const hh = String(ag.getHours()).padStart(2, '0'), mm = String(ag.getMinutes()).padStart(2, '0');
      const per = ag.getHours() < 12 ? 'da manhã' : ag.getHours() < 18 ? 'da tarde' : 'da noite';
      resposta = { sucesso: true, tipo: 'hora_info',
        texto: `Agora são **${hh}:${mm}** ${per} — ${ag.toLocaleDateString('pt-BR')}.`,
        fala: `Agora são ${hh} horas e ${mm} minutos.`,
        sugestoes: ['que dia é hoje', 'quantos dias faltam pro fim do ano'], tabela: null, grafico: null };
    }
    else if (intencao.tipo === 'data_info') resposta = _execDataInfo(intencao);
    else if (intencao.tipo === 'biblia') resposta = _execBiblia(intencao);
    else if (intencao.tipo === 'agradecimento') resposta = _execAgradecimento();
    else if (intencao.tipo === 'quem_sou') resposta = _execQuemSou();
    else if (intencao.tipo === 'tutorial') resposta = _execTutorial(intencao);
    else if (intencao.tipo === 'capacidades') resposta = _execCapacidades();
    else if (intencao.tipo === 'exemplo') resposta = _execExemplo();
    else if (intencao.tipo === 'recap') resposta = _execRecap();
    else if (intencao.tipo === 'glossario') resposta = { sucesso: true, tipo: 'glossario',
      texto: `**${intencao.glossario.termo}** — ${intencao.glossario.def}`,
      fala: intencao.glossario.def,
      sugestoes: ['o que você sabe fazer', 'me dá um exemplo'], tabela: null, grafico: null };
    else if (intencao.tipo === 'modo') {
      SIA_CTX.resumido = intencao.modo_resumo;
      resposta = { sucesso: true, tipo: 'acao',
        texto: SIA_CTX.resumido ? 'Feito — respostas curtas a partir de agora. "Modo completo" volta ao normal.' : 'Pronto — voltei pras respostas completas.',
        fala: 'Pronto.', tabela: null, grafico: null };
    }
    else if (intencao.acao === 'log') resposta = _execExportLog();
    else if (intencao.tipo === 'copiar') resposta = await _execCopiar();
    else if (intencao.tipo === 'acao') resposta = _execAbrir(intencao);
    else if (intencao.tipo === 'vazio') resposta = _execIndefinido(intencao, SIA_CTX.falhas);
    else if (intencao.tipo === 'saudacao') resposta = _execSaudacao(intencao);
    else if (intencao.tipo === 'indefinido') resposta = _execIndefinido(intencao, ++SIA_CTX.falhas);
    else if (intencao.tipo === 'extrato') resposta = await _execExtrato(intencao);
    else if (intencao.tipo === 'ranking') resposta = await _execRanking(intencao);
    else if (intencao.tipo === 'membros') resposta = await _execMembros(intencao);
    else if (intencao.tipo === 'dizimos_membro') resposta = await _execDizimosMembro(intencao);
    else if (intencao.tipo === 'dizimistas_analise') resposta = await _execDizimistasAnalise(intencao);
    else if (intencao.tipo === 'comparativo') resposta = await _execComparativo(intencao);
    else if (intencao.tipo === 'despesas_fixas') resposta = await _execDespesasFixas(intencao);
    else if (intencao.tipo === 'localizar_ui') resposta = _execLocalizarUI(intencao.ui);
    else if (intencao.tipo === 'cadastro_membros') resposta = await _execCadastroMembros(intencao);
    else if (intencao.tipo === 'contato_membro') resposta = await _execContatoMembro(intencao);
    else if (intencao.tipo === 'compara_membros') resposta = await _execComparaMembros(intencao);
    else if (intencao.tipo === 'maior_item') resposta = await _execMaiorItem(intencao);
    else if (intencao.tipo === 'ranking_contas') resposta = await _execRankingContas(intencao);
    else if (intencao.tipo === 'pct_conta') resposta = await _execPctConta(intencao);
    else if (intencao.tipo === 'ranking_saldo') resposta = await _execRankingSaldo(intencao);
    else if (intencao.tipo === 'contas_zeradas') resposta = await _execContasZeradas(intencao);
    else if (intencao.tipo === 'conta_crescimento') resposta = await _execContaCrescimento(intencao);
    else if (intencao.tipo === 'ticket_medio') resposta = await _execTicketMedio(intencao);
    else if (intencao.tipo === 'proporcao') resposta = await _execProporcao(intencao);
    else if (intencao.tipo === 'detalhe_entradas') resposta = await _execDetalheEntradas(intencao);
    else if (intencao.tipo === 'detalhe_saidas') resposta = await _execDetalheSaidas(intencao);
    else if (intencao.tipo === 'arrecadacao_semana') resposta = await _execArrecadacaoSemana(intencao);
    else if (intencao.tipo === 'ranking_repasses') resposta = await _execRankingRepasses(intencao);
    else if (intencao.tipo === 'repasse_vs_op') resposta = await _execRepasseVsOp(intencao);
    else if (intencao.tipo === 'relatorio_conselho') resposta = await _execRelatorioConselho(intencao);
    else if (intencao.tipo === 'anomalia') resposta = await _execAnomalia(intencao);
    else if (intencao.tipo === 'fora_curva') resposta = await _execForaCurva(intencao);
    else if (intencao.tipo === 'queda') resposta = await _execQueda(intencao);
    else if (intencao.tipo === 'variacao_membro') resposta = await _execVariacaoMembro(intencao);
    else if (intencao.tipo === 'pendencias_fechamento') resposta = await _execPendencias(intencao);
    else if (intencao.tipo === 'projecao') resposta = await _execProjecao(intencao);
    else if (intencao.tipo === 'yoy') resposta = await _execYoY(intencao);
    else if (intencao.tipo === 'sazonalidade') resposta = await _execSazonalidade(intencao);
    else if (intencao.tipo === 'diff_mes') resposta = await _execDiffMes(intencao);
    else if (intencao.tipo === 'crescimento') resposta = await _execCrescimento(intencao);
    else if (intencao.tipo === 'voz_ritmo') resposta = _execVozRitmo(intencao);
    else if (intencao.tipo === 'voz_pausa') resposta = _execVozPausa(intencao);
    else if (intencao.tipo === 'repete_num') resposta = _execRepeteNum();
    else if (intencao.tipo === 'fonte') resposta = _execFonte(intencao);
    else if (intencao.tipo === 'desfaz') resposta = _execDesfaz();
    else if (intencao.tipo === 'conf_visivel') resposta = _execConfVisivel(intencao);
    else if (intencao.tipo === 'stats_uso') resposta = _execStatsUso();
    else resposta = await _execTotalPeriodo(intencao);
  } catch (e) {
    resposta = { sucesso: false, tipo: 'erro', texto: 'Deu erro ao consultar os dados — tenta de novo.', fala: 'Erro na consulta.', tabela: null, grafico: null };
  }

  /* pós-ações: gerar pdf / exportar csv / compartilhar a resposta obtida */
  if (resposta.sucesso && intencao.acao === 'pdf') await _siaGerarPdf(resposta, intencao);
  else if (resposta.sucesso && intencao.acao === 'csv') await _siaExportCsv(resposta);
  else if (resposta.sucesso && intencao.acao === 'compartilhar') await _siaCompartilhar(resposta, intencao);

  /* log de aprendizado: falhas e baixa confiança viram insumo pra melhoria */
  if (intencao.tipo === 'indefinido' || intencao.tipo === 'vazio') _siaLog('nao_entendi', { pergunta: texto });
  else if (resposta.tipo === 'sem_dados') _siaLog('sem_dados', { pergunta: texto, entendeu: intencao.tipo });
  else if (resposta.sucesso && (+intencao.confianca || 0) < 0.5) _siaLog('confianca_baixa', { pergunta: texto, conf: intencao.confianca, entendeu: intencao.tipo });
  /* sucessos entram no log — expressões aprendidas viram sugestão depois (item 92) */
  if (resposta.sucesso && !['acao', 'repete', 'repete_num', 'cancelar', 'voz_ritmo', 'voz_pausa', 'fonte',
    'desfaz', 'conf_visivel', 'stats_uso', 'volta', 'capacidades', 'exemplo', 'recap', 'glossario', 'modo',
    'saudacao', 'desambiguacao', 'localizar_ui'].includes(resposta.tipo)) {
    _siaLog('ok', { pergunta: texto, entendeu: resposta.tipo });
    _siaUso(resposta.tipo, texto);
  } else if (resposta.sucesso === false) {
    _siaUso('falha:' + resposta.tipo, texto);
  }
  /* 93. fonte clicável: resposta carrega de onde veio o dado */
  if (resposta.sucesso && !resposta.fonte) {
    const FM = { dizimos_membro: 'lançamentos semanais', variacao_membro: 'lançamentos semanais',
      membros: 'rol de dizimistas', cadastro_membros: 'rol de dizimistas', contato_membro: 'rol de dizimistas',
      compara_membros: 'rol de dizimistas' };
    const ft = FM[resposta.tipo] || FM[intencao.tipo];
    if (ft || resposta.tabela || resposta.grafico)
      resposta.fonte = { rotulo: ft || 'movimento financeiro', cmd: 'abre o ' + (ft || 'movimento financeiro') };
  }
  /* 94. confiança visível opcional */
  if (localStorage.getItem(LS_CONF) === '1' && resposta.texto && !['acao'].includes(resposta.tipo)) {
    const pct = Math.round((+intencao.confianca || 0) * 100);
    resposta.texto += `\n\n_🎯 confiança: ${pct}%_`;
  }
  /* 96/100. modo offline (cache velho serviu) + fumaça de base vazia */
  if (_cache.offline) {
    resposta.texto = (resposta.texto || '') + '\n\n_⚠️ sem internet — mostrando dados do último cache._';
    _cache.offline = false;
  } else if (resposta.tipo === 'sem_dados' && !SIA_CTX._fumaca && intencao.periodo?.implicito) {
    SIA_CTX._fumaca = true;
    try {
      const { a } = _hojeYM();
      const tudo = await _linhasFiltradas({ ano_ini: a, mes_ini: 1, ano_fim: a, mes_fim: 12 }, {});
      if (!tudo.length) resposta.texto += '\n\n_⚠️ a base inteira está vazia — confere se o app sincronizou os dados._';
    } catch (e) {}
  }

  if (intencao.subtipo === 'despedida') { SIA_CTX.ultimo = null; SIA_CTX.pendentes = null; SIA_CTX.historico = []; }
  if (resposta.tipo === 'desambiguacao' && resposta.sugestoes?.length) SIA_CTX.pendentes = resposta.sugestoes;
  else if (resposta.tipo !== 'desambiguacao') SIA_CTX.pendentes = null;

  if (['indefinido', 'saudacao', 'desambiguacao', 'repete', 'cancelar', 'acao', 'copiar', 'localizar_ui',
       'volta', 'capacidades', 'exemplo', 'recap', 'glossario', 'modo',
       'voz_ritmo', 'voz_pausa', 'repete_num', 'fonte', 'desfaz', 'conf_visivel', 'stats_uso'].includes(intencao.tipo) || !resposta.sucesso) {
    /* não guarda contexto de falhas */
  } else {
    SIA_CTX.falhas = 0;
    SIA_CTX.ultima_resp = resposta;
    SIA_CTX.ultimo = { tipo: intencao.tipo, metrica: intencao.metrica, congregacao: intencao.congregacao,
      conselho: intencao.conselho, membro_busca: intencao.membro_busca, conta: intencao.conta,
      periodo: intencao.periodo, comp_sub: intencao.comp_sub, diz_sub: intencao.diz_sub,
      cad_sub: intencao.cad_sub, diz_top: intencao.diz_top, listar_todos: intencao.listar_todos,
      membro_busca2: intencao.membro_busca2, destino_pessoa: intencao.destino_pessoa,
      maior_lado: intencao.maior_lado, maior_menor: intencao.maior_menor,
      rc_lado: intencao.rc_lado, rc_n: intencao.rc_n, tk_sub: intencao.tk_sub };
    /* memória da conversa — guarda as últimas 8 intenções resolvidas */
    SIA_CTX.historico = [...(SIA_CTX.historico || []), { ...SIA_CTX.ultimo, pergunta: String(texto || '').slice(0, 140) }].slice(-8);
  }

  const naoRec = intencao.congregacao_nao_reconhecida;
  if (naoRec && resposta.texto) resposta.texto += ` _(Não reconheci a congregação "${naoRec}" — considerei todo o campo.)_`;
  if (resposta.sucesso && !resposta.sugestoes) resposta.sugestoes = _sugestoesContextuais(intencao);

  const conf = +intencao.confianca || 0;
  if (resposta.sucesso && conf >= 0.5 && conf < 0.78 && resposta.texto && !['saudacao', 'sem_dados'].includes(resposta.tipo)) {
    const alvoTxt = intencao.congregacao || intencao.conselho || 'todo o campo';
    let rot = 'consulta';
    if (intencao.tipo === 'extrato') rot = 'extrato';
    else if (intencao.tipo === 'comparativo') rot = 'comparação';
    else if (intencao.tipo === 'dizimistas_analise') rot = 'análise de dizimistas';
    else if (intencao.tipo === 'dizimos_membro') rot = `dízimos de ${intencao.membro_busca || 'membro'}`;
    else rot = (intencao.conta?.rotulo) || ROTULO_M[intencao.metrica] || (METRICAS[intencao.metrica]?.rotulo) || 'consulta';
    resposta.texto = `_Entendi: **${rot}** de **${alvoTxt}** em **${intencao.periodo?.descricao || '?'}** — se não era isso, toque numa alternativa._\n\n` + resposta.texto;
    const alt = [];
    if (intencao.congregacao && rot !== 'consulta') alt.push(`${rot} de todo o campo em 2026`);
    if (ROTULO_M[intencao.metrica]) alt.push(`extrato ${_escopoCurto(intencao)} em 2026`);
    if (alt.length) resposta.sugestoes = [...alt, ...(resposta.sugestoes || []).slice(0, 2)];
  }
  /* ===== camada IA ===== */
  if (!resposta._iaTentada) {
    resposta._iaTentada = true;
    if (intencao.tipo === 'indefinido' && !resposta.sucesso) {
      /* o que as regras não cobriram, a IA responde como assistente livre */
      const ia = await _iaChamar('geral', texto, { historico: _iaHistorico() });
      if (ia) {
        resposta = { sucesso: true, tipo: 'ia_geral', texto: ia, fala: _iaLimpo(ia), ia: true,
          sugestoes: ['quanto entrou este mês', 'o que você sabe fazer'], tabela: null, grafico: null };
      }
    } else if (_iaDeveRedigir(resposta, intencao)) {
      const ia = await _iaChamar('redigir', texto, {
        base: resposta.texto, dados: _iaDadosCompactos(resposta), historico: _iaHistorico() });
      if (ia) {
        resposta.texto = ia;
        resposta.fala = _iaLimpo(ia);
        resposta.ia = true;
      }
    }
    /* memória curta pras respostas — alimenta o histórico da IA */
    try {
      SIA_CTX.historicoResp = [...(SIA_CTX.historicoResp || []),
        { p: String(texto || '').slice(0, 120), r: _iaLimpo(resposta.texto).slice(0, 200) }].slice(-4);
    } catch (e) {}
  }

  resposta.intencao = intencao;
  resposta.herdado = !!intencao.herdado;
  /* 70. modo resumo: 'só o valor' nessa pergunta ou modo ligado */
  if ((SIA_CTX.resumido || intencao.resumido) && resposta.sucesso) _resumirResp(resposta);
  _ctxSalvar();
  return resposta;
}

/* ============================================================
   GATE — só Carlos Daniel vê a opção
   ============================================================ */
function siaAutorizado() {
  try {
    const nome = _norm(sessao()?.usuario?.nome || '');
    return DONOS.some(d => nome.includes(_norm(d)));
  } catch (e) { return false; }
}
/* A SIA vive dentro do "novo visual": o toggle único do menu liga/desliga
   o pacote inteiro. Sem redesign.js carregado, segue ativa pro autorizado. */
function siaAtivo() {
  return siaAutorizado() && (window.rdAtivo ? rdAtivo() : localStorage.getItem(LS_ATIVO) !== '0');
}
function siaAlternar() {
  const novo = !siaAtivo();
  localStorage.setItem(LS_ATIVO, novo ? '1' : '0');
  siaRenderFab();
  siaRenderMenuItem();
  if (!novo) siaFechar();
  if (typeof toast === 'function') toast(novo ? `${SIA_NOME} ativado — botão flutuante visível.` : `${SIA_NOME} desativado.`);
}

/* ---------- UI ---------- */
let _uiPronta = false;
function _injCss() {
  if (document.getElementById('sia-css')) return;
  const st = document.createElement('style');
  st.id = 'sia-css';
  st.textContent = `
  #sia-fab{position:fixed;right:14px;bottom:calc(96px + env(safe-area-inset-bottom));z-index:70;
    width:52px;height:52px;border-radius:50%;border:none;cursor:pointer;
    background:linear-gradient(135deg,var(--color-primary),var(--color-primary-hover,var(--color-primary)));
    color:#fff;display:flex;align-items:center;justify-content:center;
    box-shadow:0 8px 24px -6px var(--card-glow,rgba(0,0,0,.35));
    animation:siaIn .55s cubic-bezier(.2,.8,.3,1) backwards,siaFloat 3.2s ease-in-out .6s infinite;
    transition:transform .18s ease}
  #sia-fab:active{transform:scale(.92)}
  @keyframes siaIn{0%{transform:scale(0);opacity:0}70%{transform:scale(1.14);opacity:1}100%{transform:scale(1);opacity:1}}
  @keyframes siaFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
  #sia-fab .sia-dot{position:absolute;top:2px;right:2px;width:11px;height:11px;border-radius:50%;
    background:#34d399;border:2px solid var(--bg-surface,#fff)}
  #sia-panel{position:fixed;inset:0;z-index:80;display:flex;flex-direction:column;justify-content:flex-end}
  #sia-panel .sia-back{position:absolute;inset:0;background:rgba(0,0,0,.45);backdrop-filter:blur(2px)}
  #sia-panel .sia-sheet{position:relative;height:82vh;max-height:82vh;border-radius:26px 26px 0 0;
    background:var(--bg-surface);border:1px solid var(--border-color);display:flex;flex-direction:column;
    overflow:hidden;box-shadow:0 -20px 60px -20px rgba(0,0,0,.5);animation:siaUp .28s cubic-bezier(.2,.8,.3,1)}
  @keyframes siaUp{from{transform:translateY(40px);opacity:0}to{transform:translateY(0);opacity:1}}
  .sia-msg{display:flex;margin:10px 10px;align-items:flex-end;gap:7px;animation:siaMsgIn .32s cubic-bezier(.2,.8,.3,1) backwards}
  @keyframes siaMsgIn{from{transform:translateY(10px);opacity:0}to{transform:translateY(0);opacity:1}}
  .sia-msg.sia-user{justify-content:flex-end}
  .sia-avatar-mini{width:26px;height:26px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;
    background:linear-gradient(135deg,#f59e0b,#d97706 55%,#b45309);color:#fff;font-size:11px;
    box-shadow:0 2px 8px -2px rgba(245,158,11,.5),inset 0 1px 2px rgba(255,255,255,.35)}
  .sia-bolha{max-width:82%;padding:10px 13px;border-radius:18px 18px 18px 5px;font-size:var(--sia-fs,12.5px);line-height:1.55;
    background:var(--bg-main);border:1px solid var(--border-color);color:var(--text-main);
    box-shadow:0 2px 10px -4px rgba(0,0,0,.14)}
  .sia-user .sia-bolha{background:linear-gradient(135deg,var(--color-primary),var(--color-primary-hover,var(--color-primary)));
    color:#fff;border-color:transparent;border-radius:18px 18px 5px 18px;
    box-shadow:0 3px 14px -4px var(--card-glow,rgba(245,158,11,.4))}
  .sia-selo-ia{display:inline-flex;align-items:center;gap:3px;font-size:8px;letter-spacing:.08em;font-weight:700;
    padding:1.5px 6px;border-radius:999px;margin-left:6px;vertical-align:1px;
    background:linear-gradient(135deg,rgba(139,92,246,.16),rgba(59,130,246,.14));
    border:1px solid rgba(139,92,246,.3);color:#8b5cf6}
  .sia-bolha b{font-weight:700}
  .sia-tab{width:100%;border-collapse:collapse;font-size:10.5px;margin-top:8px}
  .sia-tab th{text-align:left;padding:4px 6px;border-bottom:1px solid var(--border-color);
    font-size:9px;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted)}
  .sia-tab td{padding:4px 6px;border-bottom:1px solid var(--border-color)}
  .sia-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .sia-chip{padding:6px 11px;border-radius:999px;border:1px solid var(--border-color);
    background:var(--bg-card,var(--bg-main));font-size:10.5px;cursor:pointer;color:var(--text-main);
    box-shadow:0 1px 4px -2px rgba(0,0,0,.12)}
  .sia-chip:active{border-color:var(--color-primary);color:var(--color-primary)}
  .sia-typing{display:inline-flex;align-items:center;padding:2px 4px}
  .sia-typing i{width:6px;height:6px;border-radius:50%;background:var(--text-muted);display:inline-block;
    margin:0 1.5px;animation:siaType 1s infinite}
  .sia-orbe{width:34px;height:34px;border-radius:50%;position:relative;display:flex;align-items:center;justify-content:center;
    background:radial-gradient(circle at 32% 28%,#fcd34d,#f59e0b 45%,#b45309 90%);
    box-shadow:0 0 14px -2px rgba(245,158,11,.65),inset 0 2px 4px rgba(255,255,255,.4),inset 0 -2px 5px rgba(120,53,4,.45);
    animation:siaOrbeVida 3.4s ease-in-out infinite;color:#fff;font-size:14px}
  @keyframes siaOrbeVida{0%,100%{box-shadow:0 0 12px -2px rgba(245,158,11,.55),inset 0 2px 4px rgba(255,255,255,.4),inset 0 -2px 5px rgba(120,53,4,.45)}
    50%{box-shadow:0 0 22px -1px rgba(245,158,11,.85),inset 0 2px 4px rgba(255,255,255,.5),inset 0 -2px 5px rgba(120,53,4,.45)}}
  .sia-orbe.pensando{animation:siaOrbePensa 1s ease-in-out infinite}
  @keyframes siaOrbePensa{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}
  .sia-orbe.ouvindo{animation:siaOrbeOuv .8s ease-in-out infinite;background:radial-gradient(circle at 32% 28%,#fca5a5,#ef4444 45%,#991b1b 90%)}
  @keyframes siaOrbeOuv{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
  .sia-handle{width:38px;height:4px;border-radius:999px;background:var(--border-color);margin:7px auto 2px;opacity:.8}
  .sia-status{font-size:9px;transition:color .3s}
  #sia-inp:focus{border-color:var(--color-primary)!important;box-shadow:0 0 0 3px var(--card-glow,rgba(245,158,11,.18))}
  .sia-chip{transition:transform .12s ease,border-color .2s,color .2s}
  .sia-chip:active{transform:scale(.95)}
  .sia-typing i:nth-child(2){animation-delay:.15s}.sia-typing i:nth-child(3){animation-delay:.3s}
  @keyframes siaType{0%,100%{opacity:.3;transform:translateY(0)}50%{opacity:1;transform:translateY(-3px)}}
  .sia-canvas-box{margin-top:8px;height:150px;position:relative;cursor:zoom-in}
  .sia-fonte{display:inline-flex;align-items:center;gap:4px;margin-top:8px;font-size:9.5px;
    padding:3px 9px;border-radius:999px;border:1px solid var(--border-color);cursor:pointer;
    background:transparent;color:var(--text-muted)}
  .sia-fonte:active{border-color:var(--color-primary);color:var(--color-primary)}
  .sia-full{position:fixed;inset:0;z-index:120;background:rgba(0,0,0,.92);display:flex;
    align-items:center;justify-content:center;animation:siaUp .22s ease}
  .sia-full-cv{width:92vw;height:70vh;position:relative}
  .sia-full-x{position:absolute;top:-36px;right:0;background:none;border:none;color:#fff;
    font-size:22px;cursor:pointer;padding:4px 8px}
  .sia-fb{display:flex;gap:6px;margin-top:6px;justify-content:flex-end}
  .sia-fb-btn{width:26px;height:22px;border-radius:7px;border:1px solid var(--border-color);
    background:transparent;color:var(--text-muted);font-size:10px;cursor:pointer}
  .sia-fb-btn:active{border-color:var(--color-primary);color:var(--color-primary)}`;
  document.head.appendChild(st);
}

/* FAB só vive no panorama — em qualquer outro módulo ele atrapalha os botões */
const _modSiaAtual = () => {
  try { return typeof moduloAtual !== 'undefined' ? moduloAtual : 'dashboard'; } catch (e) { return 'dashboard'; }
};
function _siaVisaoMudou() {
  if (_modSiaAtual() === 'dashboard') siaRenderFab();
  else { document.getElementById('sia-fab')?.remove(); siaFechar(); }
}
function _hookVisao() {
  if (typeof mudarVisao === 'function' && !mudarVisao._sia) {
    const orig = mudarVisao;
    window.mudarVisao = function (mod) { const r = orig(mod); _siaVisaoMudou(); return r; };
    window.mudarVisao._sia = true;
  }
}

function siaRenderFab() {
  let fab = document.getElementById('sia-fab');
  const appAberto = document.body.classList.contains('app-aberto');
  if (!siaAtivo() || !appAberto || _modSiaAtual() !== 'dashboard') { if (fab) fab.remove(); return; }
  if (!fab) {
    _injCss();
    fab = document.createElement('button');
    fab.id = 'sia-fab';
    fab.type = 'button';
    fab.title = SIA_NOME + ' — assistente do SGE';
    fab.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles text-lg"></i><span class="sia-dot"></span>';
    fab.onclick = siaAbrir;
    document.body.appendChild(fab);
  }
}

/* O toggle separado da SIA saiu do menu: o pacote "novo visual + SIA" é
   controlado pelo item do redesign (rd-menu-item). */
function siaRenderMenuItem() {
  document.getElementById('sia-menu-item')?.remove();
}

function siaAbrir() {
  if (!siaAtivo()) return;
  _injCss();
  if (document.getElementById('sia-panel')) return;
  const p = document.createElement('div');
  p.id = 'sia-panel';
  p.innerHTML = `
    <div class="sia-back" onclick="siaFechar()"></div>
    <div class="sia-sheet">
      <div class="sia-handle"></div>
      <div class="flex items-center gap-2.5 px-4 pb-2.5 pt-1 border-b" style="border-color:var(--border-color)">
        <div class="sia-orbe" id="sia-orbe">
          <i class="fa-solid fa-wand-magic-sparkles"></i>
        </div>
        <div class="flex-1 min-w-0">
          <p class="text-xs font-bold">${SIA_NOME} <span class="font-normal opacity-60">· assistente do SGE</span></p>
          <p class="sia-status" id="sia-status" style="color:var(--text-muted)">pronta para ajudar</p>
        </div>
        <button id="sia-som" type="button" class="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer" style="color:var(--text-muted)" onclick="siaAlternarSom()" title="Som das respostas">
          <i class="fa-solid fa-volume-xmark text-sm"></i>
        </button>
        <button type="button" class="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer" style="color:var(--text-muted)" onclick="siaLimparContexto()" title="Limpar contexto">
          <i class="fa-solid fa-eraser text-sm"></i>
        </button>
        <button type="button" class="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer" style="color:var(--text-muted)" onclick="siaFechar()" title="Fechar">
          <i class="fa-solid fa-xmark text-base"></i>
        </button>
      </div>
      <div id="sia-msgs" class="flex-1 overflow-y-auto pb-2" style="overscroll-behavior:contain"></div>
      <div class="px-3 pb-3 pt-2 border-t" style="border-color:var(--border-color);padding-bottom:calc(12px + env(safe-area-inset-bottom))">
        <div class="flex items-center gap-2">
          <button id="sia-mic" type="button" class="w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer shrink-0" style="border-color:var(--border-color);color:var(--text-muted);background:var(--bg-main)" title="Falar">
            <i class="fa-solid fa-microphone text-sm"></i>
          </button>
          <input id="sia-inp" type="text" placeholder="Pergunte ao ${SIA_NOME}…" autocomplete="off"
            class="flex-1 h-10 px-3.5 rounded-xl border text-xs outline-none" style="border-color:var(--border-color);background:var(--bg-main);color:var(--text-main)">
          <button type="button" class="w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer shrink-0 text-white" style="background:var(--color-primary)" onclick="siaEnviar()">
            <i class="fa-solid fa-paper-plane text-sm"></i>
          </button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(p);
  document.getElementById('sia-inp').addEventListener('keydown', e => { if (e.key === 'Enter') siaEnviar(); });
  _renderSom();
  _initMic();
  if (!_uiPronta) {
    _uiPronta = true;
    _addMsg({ sucesso: true, tipo: 'saudacao', texto: _saudacaoProativa(),
      sugestoes: ['resumo do mês', 'quem mais dizimou na sede', 'me fala um versículo', 'o que você sabe fazer'] });
  }
}

/* Bloco 3 — saudação proativa: varia pelo horário, traz o contexto do dia
   (data, dia da semana, posição no fechamento do caixa) e convida a testar
   os recursos novos. Leve e determinística — não depende de rede. */
function _saudacaoProativa() {
  const agora = new Date();
  const h = agora.getHours();
  const saud = h < 5 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const nome = _nomeUsuario();
  const diasSem = ['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'];
  const MESES_NOME = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const diaSem = diasSem[agora.getDay()];
  const dataTxt = `${diaSem}, ${agora.getDate()} de ${MESES_NOME[agora.getMonth()]}`;
  /* posição na semana do caixa: as semanas fecham no domingo */
  let semana = 1, d = new Date(agora.getFullYear(), agora.getMonth(), 1);
  let domingos = 0;
  const cursor = new Date(d);
  while (cursor <= agora) {
    if (cursor.getDay() === 0) domingos++;
    cursor.setDate(cursor.getDate() + 1);
  }
  semana = Math.min(5, domingos + (agora.getDay() === 0 ? 0 : 1));
  let contextoCaixa = '';
  if (agora.getDay() === 0) contextoCaixa = `Hoje fecha a **semana ${semana}** do caixa — dia de conferir os envios.`;
  else if (agora.getDay() === 6) contextoCaixa = `Amanhã fecha a **semana ${semana}** do caixa.`;
  else if (agora.getDay() >= 4) contextoCaixa = `A **semana ${semana}** do caixa fecha domingo.`;
  return `${saud}${nome ? ', ' + nome : ''}. Hoje é ${dataTxt}.${contextoCaixa ? ' ' + contextoCaixa : ''} Em que posso ajudar?`;
}

/* aquece o cache em segundo plano pra primeira resposta sair rápida */
function siaAquecer() {
  try { Catalogo.carregar(); } catch (e) {}
  try { _anosDisponiveis().then(a => { if (a.length) _linhasMovimento(_periodoPadrao(a)); }); } catch (e) {}
  try { _membrosAtivos(); } catch (e) {}
}
function _siaStatus(txt, modo) {
  const el = document.getElementById('sia-status');
  if (el) { el.textContent = txt; el.style.color = modo ? 'var(--color-primary)' : 'var(--text-muted)'; }
  const orbe = document.getElementById('sia-orbe');
  if (orbe) orbe.className = 'sia-orbe' + (modo ? ' ' + modo : '');
}
function siaFechar() { _pararGravacao(false); _pararFala(); document.getElementById('sia-panel')?.remove(); }
function siaLimparContexto() { SIA_CTX.ultimo = null; SIA_CTX.falhas = 0; SIA_CTX.historico = []; if (typeof toast === 'function') toast('Contexto do ' + SIA_NOME + ' limpo.'); }

const _md = s => String(s || '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/_(.+?)_/g, '<i class="opacity-70 text-[11px]">$1</i>')
  .replace(/\n/g, '<br>');

function _addMsg(resp, ehUser) {
  const box = document.getElementById('sia-msgs'); if (!box) return;
  const wrap = document.createElement('div');
  wrap.className = 'sia-msg' + (ehUser ? ' sia-user' : '');
  if (!ehUser) {
    const av = document.createElement('div');
    av.className = 'sia-avatar-mini';
    av.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i>';
    wrap.appendChild(av);
  }
  const b = document.createElement('div');
  b.className = 'sia-bolha';
  /* typewriter: respostas curtas da SIA aparecem como se ela estivesse
     escrevendo — sensação de conversa. Toque na bolha revela tudo de uma vez.
     Textos longos, do usuário ou strings simples entram direto. */
  const textoPlano = typeof resp === 'string' ? resp : String(resp.texto || '');
  const ehSIA = !ehUser && typeof resp !== 'string';
  const usaTw = ehSIA && textoPlano.length > 0 && textoPlano.length <= 340;
  /* o texto vive num span próprio — o typewriter reescreve só o span e
     nunca destrói os elementos ricos (tabela/gráfico/chips) irmãos */
  const spanTxt = document.createElement('span');
  spanTxt.className = 'sia-txt';
  b.appendChild(spanTxt);
  if (!usaTw) {
    spanTxt.innerHTML = _md(typeof resp === 'string' ? resp : resp.texto);
  } else {
    const plano = textoPlano.replace(/\*\*/g, '').replace(/_/g, '');
    let pos = 0, cancelado = false;
    const passo = Math.max(2, Math.round(plano.length / 90));
    const finalizar = () => {
      if (cancelado) return; cancelado = true;
      spanTxt.innerHTML = _md(resp.texto);
      spanTxt._twPronto = true;
    };
    b.style.cursor = 'pointer';
    b.addEventListener('click', () => { if (!spanTxt._twPronto) finalizar(); });
    const tick = () => {
      if (cancelado) return;
      pos = Math.min(plano.length, pos + passo);
      spanTxt.textContent = plano.slice(0, pos) + (pos < plano.length ? '▍' : '');
      box.scrollTop = box.scrollHeight;
      if (pos < plano.length) setTimeout(tick, 14);
      else finalizar();
    };
    setTimeout(tick, 60);
  }
  if (!ehUser && resp && resp.ia) {
    const selo = document.createElement('span');
    selo.className = 'sia-selo-ia';
    selo.textContent = '✦ IA';
    selo.title = 'Resposta redigida pela IA externa (Gemini) — os números vêm do sistema';
    spanTxt.appendChild(selo);
  }
  if (!ehUser && resp && resp.tabela && resp.tabela.linhas?.length) {
    const tb = document.createElement('table'); tb.className = 'sia-tab';
    tb.innerHTML = '<thead><tr>' + resp.tabela.colunas.map(c => `<th>${c}</th>`).join('') + '</tr></thead><tbody>' +
      resp.tabela.linhas.slice(0, 40).map(l => '<tr>' + l.map(c => `<td>${c}</td>`).join('') + '</tr>').join('') + '</tbody>';
    b.appendChild(tb);
  }
  if (!ehUser && resp && resp.grafico && typeof Chart !== 'undefined') {
    const box2 = document.createElement('div'); box2.className = 'sia-canvas-box';
    box2.title = 'Toque pra ampliar';
    box2.onclick = () => _graficoFull(resp.grafico);   /* 85. fullscreen ao tocar */
    const cv = document.createElement('canvas'); box2.appendChild(cv); b.appendChild(box2);
    setTimeout(() => {
      try {
        const cor = getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || '#b98c3f';
        new Chart(cv, { type: resp.grafico.tipo === 'linha' ? 'line' : 'bar',
          data: { labels: resp.grafico.labels, datasets: resp.grafico.datasets.map(d => ({ label: d.label, data: d.dados, borderColor: cor, backgroundColor: cor + '55', tension: .3, fill: resp.grafico.tipo === 'linha' })) },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { font: { size: 9 } } }, y: { ticks: { font: { size: 9 } } } } } });
      } catch (e) {}
    }, 30);
  }
  if (!ehUser && resp && resp.sugestoes?.length) {
    const chips = document.createElement('div'); chips.className = 'sia-chips';
    resp.sugestoes.forEach(s => {
      const c = document.createElement('button'); c.type = 'button'; c.className = 'sia-chip';
      c.innerHTML = '<i class="fa-solid fa-arrow-right mr-1 opacity-60"></i>' + s;
      c.onclick = () => { siaEnviarTexto(s); };
      chips.appendChild(c);
    });
    b.appendChild(chips);
  }
  if (!ehUser && resp && resp.herdado) {
    const meta = document.createElement('div');
    meta.className = 'text-[9px] mt-1.5 opacity-50';
    meta.innerHTML = '<i class="fa-solid fa-arrow-rotate-left mr-1"></i>contexto anterior';
    b.appendChild(meta);
  }
  /* 93. fonte clicável — "via movimento financeiro" abre a aba de origem */
  if (!ehUser && resp && resp.fonte) {
    const f = document.createElement('button');
    f.type = 'button'; f.className = 'sia-fonte';
    f.innerHTML = `<i class="fa-solid fa-link mr-1"></i>via ${resp.fonte.rotulo}`;
    f.onclick = () => siaEnviarTexto(resp.fonte.cmd);
    b.appendChild(f);
  }
  /* feedback 👍/👎 — alimenta o log de aprendizado */
  if (!ehUser && resp && !['saudacao'].includes(resp.tipo)) {
    const idx = _RESP.push(resp) - 1;
    const fb = document.createElement('div');
    fb.className = 'sia-fb';
    const mk = (nota, ic) => {
      const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'sia-fb-btn';
      bt.innerHTML = `<i class="fa-solid ${ic}"></i>`;
      bt.onclick = () => { siaFeedback(idx, nota, fb); };
      return bt;
    };
    /* 88. botão 🔊 por bolha — lê a resposta em voz alta */
    const bvoz = document.createElement('button'); bvoz.type = 'button'; bvoz.className = 'sia-fb-btn';
    bvoz.innerHTML = '<i class="fa-solid fa-volume-high"></i>'; bvoz.title = 'Ouvir a resposta';
    bvoz.onclick = () => { _bip(); _falar(resp.fala || String(resp.texto || '')); };
    fb.appendChild(bvoz);
    fb.appendChild(mk(1, 'fa-thumbs-up')); fb.appendChild(mk(0, 'fa-thumbs-down'));
    b.appendChild(fb);
  }
  wrap.appendChild(b);
  box.appendChild(wrap);
  box.scrollTop = box.scrollHeight;
  return b;
}

const _RESP = []; // histórico de respostas para feedback
function siaFeedback(idx, nota, el) {
  const resp = _RESP[idx]; if (!resp) return;
  _siaLog(nota ? 'feedback_pos' : 'feedback_neg',
    { pergunta: resp.intencao?.pergunta || '', entendeu: resp.intencao?.tipo || resp.tipo || '', conf: resp.intencao?.confianca });
  el.innerHTML = `<span class="text-[10px] opacity-60">${nota ? 'Obrigado — anotei que acertei.' : 'Anotado — vou revisar essa resposta.'}</span>`;
  if (typeof toast === 'function') toast(nota ? 'Feedback registrado: acertei.' : 'Feedback registrado: errei — entra no log de melhoria.');
}

function siaSomOn() { return localStorage.getItem(LS_SOM) === '1'; }
function siaAlternarSom() {
  const novo = !siaSomOn();
  localStorage.setItem(LS_SOM, novo ? '1' : '0');
  _renderSom();
  if (!novo) _pararFala();
  if (typeof toast === 'function') toast(novo ? 'Som do ' + SIA_NOME + ' ligado.' : SIA_NOME + ' silenciado.');
}
function _renderSom() {
  const b = document.getElementById('sia-som'); if (!b) return;
  const on = siaSomOn();
  b.innerHTML = `<i class="fa-solid ${on ? 'fa-volume-high' : 'fa-volume-xmark'} text-sm"></i>`;
  b.style.color = on ? 'var(--color-primary)' : 'var(--text-muted)';
}

let _falando = null;
let _audioAtual = null;
function _pararFala() {
  try { speechSynthesis.cancel(); } catch (e) {}
  try { if (_audioAtual) { _audioAtual.pause(); _audioAtual = null; } } catch (e) {}
}

/* voz neural da nuvem: o Gemini TTS fala como gente. qualquer falha
   (offline, cota, timeout) cai na voz local sem o usuário perceber */
async function _ttsNuvem(limpo) {
  if (!_iaOnline()) return null;
  try {
    const tk = typeof _tk === 'function' ? _tk() : null;
    const limite = new Promise((_, rej) => setTimeout(() => rej(new Error('tts_timeout')), 12000));
    const r = await Promise.race([
      api('falar_ia', { texto: limpo.slice(0, 850) }, tk), limite]);
    if (!r || !r.ok || !r.audio) return null;
    const bin = atob(r.audio);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: r.mime || 'audio/wav' });
  } catch (e) { return null; }
}

/* seleção da melhor voz local disponível (fallback): neurais/nuvem primeiro */
function _vozLocal() {
  try {
    const vozes = speechSynthesis.getVoices().filter(v => /^pt([-_]br)?/i.test(v.lang));
    if (!vozes.length) return null;
    return vozes.find(v => /natural|neural|online/i.test(v.name))
      || vozes.find(v => /google/i.test(v.name))
      || vozes.find(v => /br/i.test(v.lang))
      || vozes[0];
  } catch (e) { return null; }
}

function _falarLocal(limpo) {
  try {
    if (!('speechSynthesis' in window)) return;
    const voz = _vozLocal();
    const rate = +(localStorage.getItem(LS_RATE) || 0) || 1.08;
    limpo.split(/(?<=[.!?:;])\s+/).filter(Boolean).forEach(frase => {
      const u = new SpeechSynthesisUtterance(frase);
      if (voz) u.voice = voz;
      u.rate = rate; u.pitch = 1.02; u.lang = 'pt-BR';
      _falando = u;
      speechSynthesis.speak(u);
    });
  } catch (e) {}
}

async function _falar(txt) {
  if (!txt) return;
  _pararFala();
  const limpo = txt.replace(/\*+/g, '').replace(/_/g, '').replace(/R\$\s*/g, '').replace(/\n/g, ' ');
  /* tenta a voz neural primeiro — ela pontua e respira sozinha,
     então vai o texto inteiro de uma vez */
  const blob = await _ttsNuvem(limpo);
  if (blob) {
    try {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      _audioAtual = audio;
      audio.onended = () => { try { URL.revokeObjectURL(url); } catch (e) {} if (_audioAtual === audio) _audioAtual = null; };
      audio.onerror = () => { if (_audioAtual === audio) _audioAtual = null; };
      await audio.play().catch(() => _falarLocal(limpo));
      return;
    } catch (e) { /* cai no local */ }
  }
  _falarLocal(limpo);
}

let _rec = null, _gravando = false, _finalTxt = '', _pausado = false;
function _initMic() {
  const btn = document.getElementById('sia-mic'); if (!btn) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { btn.style.opacity = '.35'; btn.title = 'Voz não disponível neste aparelho'; return; }
  btn.onclick = () => {
    if (_gravando) { _pararGravacao(true); return; } // clique 2: para e envia
    try {
      _rec = new SR();
      _rec.lang = 'pt-BR';
      _rec.continuous = true;   // push-to-talk: não corta no silêncio
      _rec.interimResults = true;
      const inp = document.getElementById('sia-inp');
      /* 89. ditar em partes: retomando pausa → continua do texto que ficou */
      _finalTxt = _pausado ? (inp?.value || '') + ' ' : '';
      _pausado = false;
      _gravando = true;
      btn.style.color = '#ef4444';
      if (inp && !_finalTxt.trim()) inp.value = '';
      _rec.onresult = ev => {
        if (!_gravando) return; // eventos tardios após stop não sujam o campo
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const tx = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) {
            /* 89. 'espera…' no fim da frase → pausa a ditada SEM enviar */
            if (/\bespera\b[\s.!?…]*$/i.test(tx.trim())) { _pausarDitado(); return; }
            _finalTxt += tx + ' ';
          } else interim += tx;
        }
        if (inp) inp.value = (_finalTxt + interim).trim();
      };
      _rec.onend = () => {
        if (_gravando) { try { _rec.start(); } catch (e) {} return; } // caiu sozinho → recomeça
        btn.style.color = 'var(--text-muted)';
      };
      _rec.onerror = ev => {
        if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(ev.error)) {
          _gravando = false; btn.style.color = 'var(--text-muted)';
          if (typeof toast === 'function') toast('Microfone sem permissão — digite a pergunta.');
        }
      };
      _rec.start();
      if (typeof toast === 'function') toast('Ouvindo… "espera" pausa sem enviar, toque de novo para enviar.');
    } catch (e) {
      _gravando = false; btn.style.color = 'var(--text-muted)';
      if (typeof toast === 'function') toast('Reconhecimento de voz indisponível — digite a pergunta.');
    }
  };
}
function _pausarDitado() {
  _gravando = false; _pausado = true;
  try { _rec && _rec.stop(); } catch (e) {}
  const btn = document.getElementById('sia-mic'); if (btn) btn.style.color = 'var(--color-primary)';
  if (typeof toast === 'function') toast('Pausado — toca o mic pra continuar ditando.');
}
function _pararGravacao(enviar) {
  _gravando = false; _finalTxt = '';
  try { _rec && _rec.stop(); } catch (e) {}
  const btn = document.getElementById('sia-mic'); if (btn) btn.style.color = 'var(--text-muted)';
  const inp = document.getElementById('sia-inp');
  const txt = (inp?.value || '').trim();
  if (inp) inp.value = '';
  if (enviar && txt) _perguntarEResponder(txt);
}

/* fila leve: várias perguntas seguidas não se perdem nem se sobrepõem */
const _fila = [];
let _enviando = false;
async function siaEnviar() {
  const inp = document.getElementById('sia-inp');
  const txt = (inp?.value || '').trim();
  if (_gravando) _pararGravacao(false); // enviar enquanto grava → encerra a gravação
  if (inp) inp.value = '';
  if (txt) _perguntarEResponder(txt);
}
function siaEnviarTexto(txt) { _perguntarEResponder(txt); }

/* pergunta composta: "extrato da sede em outubro e me diz quem mais dizimou"
   → divide em sub-consultas, cada uma responde em sua bolha (contexto flui) */
function _dividirCompostas(txt) {
  const partes = txt.split(/\s*(?:;\s*|\s+e\s+(?:me\s+(?:diz|diga|mostra|mostre|fala|verifica|confere|analisa|compara|traz|traga)|tambem\s+(?:me\s+)?(?:diz|diga|mostra|mostre|verifica|quero)|(?:mostra|mostre|verifica|confere|analisa|analisar|compara|compare|quero(?:\s+saber)?|me\s+traz|me\s+traga))\s+)/i)
    .map(p => p.trim()).filter(p => p.split(/\s+/).length >= 2);
  return partes.length > 1 ? partes : [txt];
}
async function _perguntarEResponder(txt) {
  _fila.push(txt);
  if (_enviando) return;
  _enviando = true;
  while (_fila.length) {
    const t = _fila.shift();
    _addMsg(t, true);
    const box = document.getElementById('sia-msgs');
    for (const parte of _dividirCompostas(t)) {
      const tp = document.createElement('div');
      tp.className = 'sia-msg'; tp.innerHTML = '<div class="sia-bolha sia-typing"><i></i><i></i><i></i></div>';
      box?.appendChild(tp); if (box) box.scrollTop = box.scrollHeight;
      try {
        const resp = await perguntar(parte);
        tp.remove();
        _addMsg(resp, false);
        if (siaSomOn()) _bip(); // 90. confirmação sutil antes da fala
        if (resp.fala && siaSomOn()) _falar(resp.fala);
      } catch (e) {
        tp.remove();
        _addMsg({ texto: 'Erro de conexão — verifique a internet e tente de novo.' }, false);
      }
    }
  }
  _enviando = false;
}

/* ---------- boot / hooks ---------- */
function _hookMenu() {
  /* toggleMenuEngrenagem é declarada no script inline do index.html — só
     existe depois do parse; por isso o hook é feito aqui, na hora do boot. */
  if (typeof toggleMenuEngrenagem === 'function' && !toggleMenuEngrenagem._sia) {
    const orig = toggleMenuEngrenagem;
    window.toggleMenuEngrenagem = function () { orig(); siaRenderMenuItem(); };
    window.toggleMenuEngrenagem._sia = true;
  }
}
function siaBoot() {
  _hookMenu();
  _hookVisao();
  siaRenderMenuItem();
  siaRenderFab();
  try { _aplicarFonte(); } catch (e) {}
  if (siaAtivo()) siaAquecer();
}

window.siaAlternar = siaAlternar;
window.siaAbrir = siaAbrir;
window.siaFechar = siaFechar;
window.siaEnviar = siaEnviar;
window.siaEnviarTexto = siaEnviarTexto;
window.siaLimparContexto = siaLimparContexto;
window.siaAlternarSom = siaAlternarSom;
window.siaFeedback = siaFeedback;
window.siaBoot = siaBoot;
window.siaRenderFab = siaRenderFab;
window.SIA = { perguntar, autorizado: siaAutorizado, ativo: siaAtivo, nome: SIA_NOME };

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', siaBoot);
else siaBoot();
/* quando a sessão muda (login/logout), reavalia */
setInterval(() => {
  if (siaAutorizado() || document.getElementById('sia-fab') || document.getElementById('sia-menu-item')) {
    siaRenderMenuItem(); siaRenderFab();
    if (_modSiaAtual() !== 'dashboard' && document.getElementById('sia-panel')) siaFechar();
  }
}, 4000);

})();
