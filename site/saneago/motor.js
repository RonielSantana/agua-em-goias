// Motor da área Saneago: semestres exigíveis, situação de cada sistema por semestre, cobertura e o banco
// de complemento (registros vindos de PDF, guardados num arquivo .json). Sem acesso a tela nem a rede:
// o navegador usa window.Motor e os testes usam require("./motor.js").
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Motor = fabrica();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Grupos do SISAGUA (já sem o sufixo "- 1º trimestre"). Os esperados definem o semestre "completo".
  const GRUPOS = ["Substâncias Inorgânicas", "Substâncias Orgânicas", "Agrotóxicos", "Parâmetros Organolépticos",
    "Produtos Secundários de Desinfecção", "Radioatividade", "Outros"];
  const GRUPOS_ESPERADOS = GRUPOS.slice(0, 5);
  const PSD = GRUPOS[4];

  // ---------- frequência mínima de cada grupo (Portaria GM/MS nº 888/2021) ----------
  // "Demais parâmetros" (inorgânicas, orgânicas, agrotóxicos, organolépticos): 1 amostra semestral na saída do
  // tratamento (a captação não conta: ver presenca), em SAA (Anexo 13) e SAC (Anexo 15). Produtos secundários da
  // desinfecção em SAA (Anexo 13): manancial superficial, bimestral na rede (todo semestre); subterrâneo, anual abaixo de 50 mil habitantes e semestral acima.
  // SAC não tem linha própria para eles no Anexo 15, então seguem os demais parâmetros (semestral).
  // Radioatividade (art. 37, § 7º, semestral) quase não é lançada no SISAGUA e fica fora da situação.
  const POP_PSD_ANUAL = 50000;
  const valorDoAno = (porAno, ano) => {
    if (!porAno) return undefined;
    if (porAno[ano] != null) return porAno[ano];
    const anos = Object.keys(porAno).map(Number).sort((a, b) => Math.abs(a - ano) - Math.abs(b - ano) || b - a);
    return anos.length ? porAno[anos[0]] : undefined; // ano sem cadastro: o mais próximo
  };
  const manancialDe = (sistema, ano) => valorDoAno(sistema.manancial, ano) || null;
  // [{ grupo, freq: "semestral" | "anual" }] para o sistema no ano.
  function esperadosDe(sistema, ano) {
    const anualPsd = sistema.tipo === "SAA" && manancialDe(sistema, ano) === "subterraneo" && (valorDoAno(sistema.anos, ano) || 0) < POP_PSD_ANUAL;
    return GRUPOS_ESPERADOS.map((grupo) => ({ grupo, freq: grupo === PSD && anualPsd ? "anual" : "semestral" }));
  }
  const FREQUENCIAS = { semestral: "todo semestre", anual: "uma vez por ano" };
  const SITUACOES = { completo: "Completo", incompleto: "Incompleto", ausente: "Ausente", nao: "Não exigível" };

  // ---------- semestres ----------
  const sem = (ano, s) => ({ ano, s, chave: `${ano}/${s}` });
  // Último semestre já terminado na data informada (1º termina em 30/06, 2º em 31/12).
  function ultimoFechado(hoje) {
    const d = hoje instanceof Date ? hoje : new Date(hoje);
    const ano = d.getFullYear(), mes = d.getMonth() + 1;
    return mes >= 7 ? sem(ano, 1) : sem(ano - 1, 2);
  }
  const anterior = (x) => (x.s === 2 ? sem(x.ano, 1) : sem(x.ano - 1, 2));
  // n semestres terminando em "ultimo" (inclusive), em ordem cronológica.
  function janela(ultimo, n) {
    const l = [];
    for (let x = ultimo, i = 0; i < n; i++, x = anterior(x)) l.push(x);
    return l.reverse();
  }
  // Todos os semestres de "desde" (ano) até "ultimo".
  function desde(anoInicial, ultimo) {
    const l = [];
    for (let x = ultimo; x.ano >= anoInicial; x = anterior(x)) l.push(x);
    return l.reverse();
  }

  // ---------- dados compactados {__c, __v} ----------
  function linhas(pacote) {
    if (!pacote) return [];
    if (Array.isArray(pacote)) return pacote;
    const c = pacote.__c;
    return pacote.__v.map((v) => { const o = {}; for (let i = 0; i < c.length; i++) o[c[i]] = v[i]; return o; });
  }

  // ---------- presença de dados ----------
  // Map forma → Map "ano/s" → { grupos: Set, registros, origens: Set, pontos: Set }
  // "grupos" são os da água tratada (saída do tratamento e rede), os que contam para a frequência da Portaria;
  // resultado só da captação (água bruta) mostra que houve envio, mas não cumpre o grupo.
  const eCaptacao = (ponto) => /CAPTA/i.test(ponto || "");
  function presenca(registros, origemPadrao = "SISAGUA") {
    const m = new Map();
    for (const r of registros) {
      if (!r.forma || !r.ano || !r.semestre) continue;
      let f = m.get(r.forma);
      if (!f) m.set(r.forma, (f = new Map()));
      const k = `${r.ano}/${r.semestre}`;
      let p = f.get(k);
      if (!p) f.set(k, (p = { grupos: new Set(), registros: 0, origens: new Set(), pontos: new Set() }));
      if (r.grupo && !eCaptacao(r.ponto)) p.grupos.add(r.grupo);
      if (r.ponto) p.pontos.add(r.ponto);
      p.registros++;
      p.origens.add(r.origem ? r.origem.tipo || "PDF" : origemPadrao);
    }
    return m;
  }
  // Mesmo resultado de presenca(linhas(pacote)), sem criar um objeto por registro.
  function presencaDePacote(pacote, origemPadrao = "SISAGUA") {
    if (!pacote || Array.isArray(pacote)) return presenca(pacote || [], origemPadrao);
    const i = Object.fromEntries(pacote.__c.map((c, k) => [c, k]));
    const m = new Map();
    for (const v of pacote.__v) {
      const forma = v[i.forma], ano = v[i.ano], s = v[i.semestre];
      if (!forma || !ano || !s) continue;
      let f = m.get(forma);
      if (!f) m.set(forma, (f = new Map()));
      const k = `${ano}/${s}`;
      let p = f.get(k);
      if (!p) f.set(k, (p = { grupos: new Set(), registros: 0, origens: new Set([origemPadrao]), pontos: new Set() }));
      if (v[i.grupo] && !eCaptacao(v[i.ponto])) p.grupos.add(v[i.grupo]);
      if (v[i.ponto]) p.pontos.add(v[i.ponto]);
      p.registros++;
    }
    return m;
  }
  function juntaPresenca(a, b) {
    const m = new Map();
    for (const fonte of [a, b]) for (const [forma, f] of fonte) {
      let g = m.get(forma);
      if (!g) m.set(forma, (g = new Map()));
      for (const [k, p] of f) {
        const q = g.get(k) || { grupos: new Set(), registros: 0, origens: new Set(), pontos: new Set() };
        p.grupos.forEach((x) => q.grupos.add(x)); p.pontos.forEach((x) => q.pontos.add(x)); p.origens.forEach((x) => q.origens.add(x));
        q.registros += p.registros;
        g.set(k, q);
      }
    }
    return m;
  }

  // ---------- exigência e situação ----------
  // Sistema exigível no ano: tem cadastro da Saneago naquele ano; depois do último ano de cadastro publicado,
  // vale o último ano em que ele aparece se for esse último ano (sistema ainda ativo).
  function exigivel(sistema, ano, ultimoAnoCadastro) {
    const anos = sistema.anos || {};
    if (anos[ano] != null) return true;
    if (ano > ultimoAnoCadastro) return anos[ultimoAnoCadastro] != null;
    return false;
  }
  // Situação do semestre x. Grupo anual: vale se veio em qualquer semestre do ano; no 1º semestre, se o 2º ainda
  // não terminou (ultimo = último semestre fechado), o grupo fica "a cumprir" e não conta como falta.
  // regra: [{ grupo, freq, tem, cumpridoEm, aCumprir }] para o detalhe.
  function situacao(sistema, x, pres, ultimoAnoCadastro, ultimo) {
    const f = pres.get(sistema.codigo), p = f?.get(x.chave);
    const outro = f?.get(`${x.ano}/${x.s === 1 ? 2 : 1}`);
    const segundoAberto = x.s === 1 && ultimo && (ultimo.ano < x.ano || (ultimo.ano === x.ano && ultimo.s < 2));
    const regra = esperadosDe(sistema, x.ano).map(({ grupo, freq }) => {
      const tem = !!p?.grupos.has(grupo);
      const noOutro = freq === "anual" && !tem && !!outro?.grupos.has(grupo);
      return { grupo, freq, tem, cumpridoEm: tem ? x.chave : noOutro ? `${x.ano}/${x.s === 1 ? 2 : 1}` : null, aCumprir: freq === "anual" && !tem && !noOutro && segundoAberto };
    });
    const faltam = regra.filter((g) => !g.cumpridoEm && !g.aCumprir).map((g) => g.grupo);
    if (p && p.registros)
      return { situacao: faltam.length ? "incompleto" : "completo", faltam, regra, p, exigivel: exigivel(sistema, x.ano, ultimoAnoCadastro) };
    return exigivel(sistema, x.ano, ultimoAnoCadastro)
      ? { situacao: "ausente", faltam, regra, p: null, exigivel: true }
      : { situacao: "nao", faltam: [], regra, p: null, exigivel: false };
  }
  // Contagem de um sistema numa lista de semestres (só os exigíveis entram no denominador).
  function cobertura(sistema, semestres, pres, ultimoAnoCadastro, ultimo = semestres.at(-1)) {
    const c = { exigiveis: 0, completo: 0, incompleto: 0, ausente: 0, comDado: 0 };
    for (const x of semestres) {
      const r = situacao(sistema, x, pres, ultimoAnoCadastro, ultimo);
      if (r.p) c.comDado++;
      if (!r.exigivel) continue;
      c.exigiveis++;
      c[r.situacao]++;
    }
    c.pct = c.exigiveis ? c.completo / c.exigiveis : null;
    c.pctComDado = c.exigiveis ? (c.completo + c.incompleto) / c.exigiveis : null;
    return c;
  }
  // Soma de coberturas (para município, região, Saneago).
  function soma(lista) {
    const t = { exigiveis: 0, completo: 0, incompleto: 0, ausente: 0, comDado: 0, sistemas: lista.length };
    for (const c of lista) for (const k of ["exigiveis", "completo", "incompleto", "ausente", "comDado"]) t[k] += c[k];
    t.pct = t.exigiveis ? t.completo / t.exigiveis : null;
    t.pctComDado = t.exigiveis ? (t.completo + t.incompleto) / t.exigiveis : null;
    return t;
  }
  // Anos em que o sistema tem algum semestral (SISAGUA ou complemento).
  function anosComDado(codigo, pres) {
    const f = pres.get(codigo);
    if (!f) return [];
    return [...new Set([...f.keys()].map((k) => Number(k.split("/")[0])))].sort((a, b) => a - b);
  }

  // ---------- banco de complemento (.json) ----------
  const FORMATO = "saneago-semestral-banco";
  const VERSAO = 1;
  const CAMPOS = ["forma", "ano", "semestre", "data", "ponto", "grupo", "parametro", "unidade", "vmp", "resultado", "ld", "lq", "eta"];
  function novoBanco() {
    const agora = new Date().toISOString();
    return { formato: FORMATO, versao: VERSAO, criado: agora, atualizado: agora, registros: [], hierarquia: {}, pontosLab: {}, historico: [] };
  }
  // eta e coluna separam duas ETAs do mesmo sistema e amostras do mesmo dia (subprodutos têm até 8 por bimestre)
  const chaveRegistro = (r) => [r.forma, r.ano, r.semestre, r.ponto, r.parametro, r.data, r.resultado, r.eta, r.coluna].map((v) => (v == null ? "" : String(v).trim().toUpperCase())).join("|");
  // Confere um objeto lido de arquivo; devolve { ok, erros, banco } com os registros normalizados.
  function validaBanco(obj) {
    const erros = [];
    if (!obj || typeof obj !== "object") return { ok: false, erros: ["o arquivo não é um banco de dados (JSON vazio ou inválido)"] };
    if (obj.formato !== FORMATO) return { ok: false, erros: [`o arquivo não é um banco do semestral Saneago (formato "${obj.formato ?? "ausente"}")`] };
    if (!(obj.versao >= 1 && obj.versao <= VERSAO)) return { ok: false, erros: [`versão ${obj.versao} não suportada (esta página lê até a ${VERSAO})`] };
    const registros = [];
    (Array.isArray(obj.registros) ? obj.registros : []).forEach((r, i) => {
      const n = { ...r, ano: Number(r.ano), semestre: Number(r.semestre) };
      if (!/^[SC]\d{12}$/.test(n.forma || "")) erros.push(`registro ${i + 1}: código do sistema inválido (${r.forma})`);
      else if (!(n.ano >= 2000 && n.ano <= 2100) || ![1, 2].includes(n.semestre)) erros.push(`registro ${i + 1}: ano/semestre inválido`);
      else if (!n.parametro) erros.push(`registro ${i + 1}: sem parâmetro`);
      else registros.push(n);
    });
    const banco = { ...novoBanco(), ...obj, registros, hierarquia: obj.hierarquia || {}, pontosLab: obj.pontosLab && typeof obj.pontosLab === "object" ? obj.pontosLab : {}, historico: Array.isArray(obj.historico) ? obj.historico : [] };
    return { ok: true, erros, banco };
  }
  // Junta registros novos ao banco sem duplicar; devolve quantos entraram.
  function acrescenta(banco, novos, descricao) {
    const vistos = new Set(banco.registros.map(chaveRegistro));
    let n = 0;
    for (const r of novos) {
      const k = chaveRegistro(r);
      if (vistos.has(k)) continue;
      vistos.add(k);
      banco.registros.push(r);
      n++;
    }
    banco.atualizado = new Date().toISOString();
    if (descricao) banco.historico.push({ quando: banco.atualizado, o: descricao, registros: n });
    return n;
  }
  function mesclaBancos(a, b, descricao = "banco importado") {
    const m = { ...a, registros: a.registros.slice(), hierarquia: { ...a.hierarquia, ...b.hierarquia }, pontosLab: { ...(a.pontosLab || {}), ...(b.pontosLab || {}) }, historico: a.historico.slice() };
    acrescenta(m, b.registros, descricao);
    return m;
  }
  // Registros do complemento cujo sistema e semestre já existem no SISAGUA não contam (evita dado em dobro).
  function separaComplemento(banco, presSisagua) {
    const valem = [], jaNoSisagua = [];
    for (const r of banco.registros) (presSisagua.get(r.forma)?.has(`${r.ano}/${r.semestre}`) ? jaNoSisagua : valem).push(r);
    return { valem, jaNoSisagua };
  }

  // ---------- CSV ----------
  function csv(linhasCsv) {
    const q = (v) => {
      let s = v == null ? "" : String(v);
      // texto que começa com = + - @ viraria fórmula no Excel (nomes vindos de planilha importada); números ficam como estão
      if (/^[=+\-@\t\r]/.test(s) && !/^-?\d[\d.,]*$/.test(s)) s = "'" + s;
      return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return "﻿" + linhasCsv.map((l) => l.map(q).join(";")).join("\r\n");
  }

  return { GRUPOS, GRUPOS_ESPERADOS, POP_PSD_ANUAL, FREQUENCIAS, esperadosDe, manancialDe, SITUACOES, sem, ultimoFechado, anterior, janela, desde, linhas, presenca, presencaDePacote, juntaPresenca,
    exigivel, situacao, cobertura, soma, anosComDado, FORMATO, VERSAO, CAMPOS, novoBanco, chaveRegistro, validaBanco,
    acrescenta, mesclaBancos, separaComplemento, csv };
});
