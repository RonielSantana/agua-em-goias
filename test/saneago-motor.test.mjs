// Testes do motor da área Saneago. Uso: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const M = createRequire(import.meta.url)("../site/saneago/motor.js");

test("último semestre fechado depende do mês", () => {
  assert.equal(M.ultimoFechado(new Date(2026, 11, 4)).chave, "2026/1");
  assert.equal(M.ultimoFechado(new Date(2026, 6, 1)).chave, "2026/1");
  assert.equal(M.ultimoFechado(new Date(2026, 5, 30)).chave, "2025/2");
  assert.equal(M.ultimoFechado(new Date(2027, 0, 2)).chave, "2026/2");
});

test("janelas de 5 e 10 anos", () => {
  const u = M.sem(2026, 1);
  const j10 = M.janela(u, 20), j5 = M.janela(u, 10);
  assert.equal(j10.length, 20); assert.equal(j10[0].chave, "2016/2"); assert.equal(j10.at(-1).chave, "2026/1");
  assert.equal(j5[0].chave, "2021/2");
  assert.equal(M.desde(2014, u).length, 25);
});

test("linhas desfaz o pacote {__c,__v}", () => {
  assert.deepEqual(M.linhas({ __c: ["a", "b"], __v: [[1, 2], [3, null]] }), [{ a: 1, b: 2 }, { a: 3, b: null }]);
  assert.deepEqual(M.linhas(null), []);
});

const sistema = { codigo: "S520005000001", anos: { 2024: 100, 2025: 120 } };
const reg = (ano, semestre, grupo, extra = {}) => ({ forma: "S520005000001", ano, semestre, grupo, parametro: "x", ...extra });
const todos = (ano, s) => M.GRUPOS_ESPERADOS.map((g) => reg(ano, s, g));

test("situação: completo, incompleto, ausente e não exigível", () => {
  const pres = M.presenca([...todos(2025, 1), reg(2025, 2, "Agrotóxicos")]);
  const s = (a, x) => M.situacao(sistema, M.sem(a, x), pres, 2025).situacao;
  assert.equal(s(2025, 1), "completo");
  assert.equal(s(2025, 2), "incompleto");
  assert.equal(M.situacao(sistema, M.sem(2025, 2), pres, 2025).faltam.length, 4);
  assert.equal(s(2024, 1), "ausente");
  assert.equal(s(2023, 1), "nao");
  // depois do último ano de cadastro, sistema ativo continua exigível
  assert.equal(s(2026, 1), "ausente");
  assert.equal(M.situacao({ codigo: "S1", anos: { 2020: 1 } }, M.sem(2026, 1), pres, 2025).situacao, "nao");
});

test("dado em semestre não exigível aparece, mas não entra na cobertura", () => {
  const pres = M.presenca(todos(2023, 1));
  const r = M.situacao(sistema, M.sem(2023, 1), pres, 2025);
  assert.equal(r.situacao, "completo"); assert.equal(r.exigivel, false);
  const c = M.cobertura(sistema, M.desde(2023, M.sem(2025, 2)), pres, 2025);
  assert.equal(c.exigiveis, 4); assert.equal(c.ausente, 4); assert.equal(c.comDado, 1); assert.equal(c.pct, 0);
});

test("frequência: subprodutos anuais em SAA subterrâneo pequeno, semestrais nos demais", () => {
  const PSD = "Produtos Secundários de Desinfecção";
  const sub = { codigo: "S520005000001", tipo: "SAA", anos: { 2024: 3000, 2025: 3100 }, manancial: { 2024: "subterraneo" } };
  const freq = (s, ano) => M.esperadosDe(s, ano).find((g) => g.grupo === PSD).freq;
  assert.equal(freq(sub, 2025), "anual"); // ano sem manancial no cadastro usa o mais próximo
  assert.equal(freq({ ...sub, anos: { 2025: 60000 } }, 2025), "semestral");
  assert.equal(freq({ ...sub, manancial: { 2025: "superficial" } }, 2025), "semestral");
  assert.equal(freq({ ...sub, tipo: "SAC" }, 2025), "semestral");
  assert.equal(freq({ ...sub, manancial: undefined }, 2025), "semestral"); // sem informação, a regra mais exigente
  assert.ok(M.esperadosDe(sub, 2025).filter((g) => g.grupo !== PSD).every((g) => g.freq === "semestral"));

  const quatro = (ano, s) => M.GRUPOS_ESPERADOS.filter((g) => g !== PSD).map((g) => reg(ano, s, g));
  // 2024: subprodutos só no 2º semestre → os dois semestres completos
  const pres = M.presenca([...quatro(2024, 1), ...quatro(2024, 2), reg(2024, 2, PSD), ...quatro(2025, 1), ...quatro(2025, 2), ...quatro(2026, 1)]);
  const sit = (a, x, ultimo) => M.situacao(sub, M.sem(a, x), pres, 2025, ultimo);
  assert.equal(sit(2024, 1).situacao, "completo");
  assert.equal(sit(2024, 1).regra.find((g) => g.grupo === PSD).cumpridoEm, "2024/2");
  assert.equal(sit(2024, 2).situacao, "completo");
  // 2025: nenhum semestre trouxe subprodutos → os dois incompletos
  assert.deepEqual(sit(2025, 1).faltam, [PSD]); assert.equal(sit(2025, 2).situacao, "incompleto");
  // 2026/1 com o 2º semestre ainda aberto: subprodutos "a cumprir", não falta
  const r = sit(2026, 1, M.sem(2026, 1));
  assert.equal(r.situacao, "completo"); assert.equal(r.regra.find((g) => g.grupo === PSD).aCumprir, true);
  // o mesmo semestre num sistema de manancial superficial fica incompleto
  assert.equal(M.situacao({ ...sub, manancial: { 2024: "superficial" } }, M.sem(2024, 1), pres, 2025).situacao, "incompleto");
  // cobertura passa o último semestre fechado adiante
  const c = M.cobertura(sub, M.desde(2024, M.sem(2026, 1)), pres, 2025);
  assert.deepEqual([c.exigiveis, c.completo, c.incompleto], [5, 3, 2]);
});

test("cobertura e soma", () => {
  const pres = M.presenca([...todos(2024, 1), ...todos(2024, 2), reg(2025, 1, "Agrotóxicos")]);
  const c = M.cobertura(sistema, M.desde(2024, M.sem(2025, 2)), pres, 2025);
  assert.deepEqual([c.exigiveis, c.completo, c.incompleto, c.ausente], [4, 2, 1, 1]);
  assert.equal(c.pct, 0.5); assert.equal(c.pctComDado, 0.75);
  const t = M.soma([c, c]);
  assert.equal(t.exigiveis, 8); assert.equal(t.pct, 0.5); assert.equal(t.sistemas, 2);
  assert.deepEqual(M.anosComDado("S520005000001", pres), [2024, 2025]);
});

test("banco: valida, acrescenta sem duplicar, mescla e separa o que já está no SISAGUA", () => {
  assert.equal(M.validaBanco({ formato: "outro" }).ok, false);
  assert.equal(M.validaBanco({ formato: M.FORMATO, versao: 99 }).ok, false);
  const v = M.validaBanco({ formato: M.FORMATO, versao: 1, registros: [reg(2022, 1, "Agrotóxicos", { origem: { tipo: "PDF", arquivo: "a.pdf" } }), { forma: "XX", ano: 2022, semestre: 1, parametro: "y" }] });
  assert.equal(v.ok, true); assert.equal(v.banco.registros.length, 1); assert.equal(v.erros.length, 1);
  const b = M.novoBanco();
  assert.equal(M.acrescenta(b, [reg(2022, 1, "A", { resultado: 1 }), reg(2022, 1, "A", { resultado: 1 }), reg(2022, 2, "A")], "teste"), 2);
  assert.equal(M.acrescenta(b, [reg(2022, 1, "A", { resultado: 1 })]), 0);
  const m = M.mesclaBancos(b, { ...M.novoBanco(), registros: [reg(2021, 1, "A")], hierarquia: { S520005000001: { distrito: "D1" } } });
  assert.equal(m.registros.length, 3); assert.equal(m.hierarquia.S520005000001.distrito, "D1"); assert.equal(b.registros.length, 2);
  assert.equal(m.historico.length, b.historico.length + 1); assert.equal(m.historico.at(-1).registros, 1);
  const pres = M.presenca([reg(2022, 2, "A")]);
  const sep = M.separaComplemento(m, pres);
  assert.equal(sep.valem.length, 2); assert.equal(sep.jaNoSisagua.length, 1);
  // registros do complemento contam como origem PDF na presença
  const pc = M.presenca(sep.valem, "PDF");
  assert.ok(pc.get("S520005000001").get("2022/1").origens.has("PDF"));
});

test("CSV com BOM, separador ; e aspas", () => {
  const t = M.csv([["a", "b;c"], ['x"y', null]]);
  assert.ok(t.startsWith("﻿"));
  assert.equal(t.slice(1), 'a;"b;c"\r\n"x""y";');
});

test("presença a partir do pacote é igual à das linhas", () => {
  const regs = [...todos(2024, 1), reg(2025, 1, "Agrotóxicos", { ponto: "SAÍDA DO TRATAMENTO" }), { forma: null, ano: 2025, semestre: 1 }];
  const c = ["forma", "ano", "semestre", "grupo", "parametro", "ponto"];
  const pac = { __c: c, __v: regs.map((r) => c.map((k) => r[k] ?? null)) };
  const norm = (m) => JSON.stringify([...m].map(([f, g]) => [f, [...g].map(([k, p]) => [k, [...p.grupos].sort(), p.registros, [...p.origens], [...p.pontos]])]));
  assert.equal(norm(M.presencaDePacote(pac)), norm(M.presenca(regs)));
});

test("csv: texto que viraria fórmula ganha apóstrofo; número negativo e \r ficam certos", () => {
  const t = M.csv([["=HYPERLINK(1)", "-1", "-0,5", "@x", "a\rb"]]);
  assert.equal(t.replace(/^\uFEFF/, ""), `'=HYPERLINK(1);-1;-0,5;'@x;"a\rb"`);
});

test("completude: só a água tratada cumpre o grupo; só captação deixa incompleto", () => {
  const CAP = "PONTO DE CAPTAÇÃO", SAIDA = "SAÍDA DO TRATAMENTO", REDE = "SISTEMA DE DISTRIBUIÇÃO";
  const so = (ponto) => M.GRUPOS_ESPERADOS.map((g) => reg(2025, 1, g, { ponto }));
  const sit = (regs) => M.situacao(sistema, M.sem(2025, 1), M.presenca(regs), 2025);
  const cap = sit(so(CAP));
  assert.equal(cap.situacao, "incompleto"); assert.equal(cap.faltam.length, 5);
  assert.equal(sit(so(SAIDA)).situacao, "completo");
  assert.equal(sit([...so(CAP).slice(1), reg(2025, 1, M.GRUPOS_ESPERADOS[0], { ponto: REDE })]).faltam.length, 4);
  // pacote compactado dá o mesmo que a lista de objetos
  const regs = [...so(CAP), reg(2025, 1, "Agrotóxicos", { ponto: SAIDA })];
  const c = Object.keys(regs[0]), pacote = { __c: c, __v: regs.map((o) => c.map((k) => o[k])) };
  const a = M.presenca(regs).get("S520005000001").get("2025/1"), b = M.presencaDePacote(pacote).get("S520005000001").get("2025/1");
  assert.deepEqual([...a.grupos], ["Agrotóxicos"]); assert.deepEqual([...b.grupos], ["Agrotóxicos"]);
  assert.equal(a.registros, 6); assert.equal(b.registros, 6); assert.equal(a.pontos.size, 2);
});
