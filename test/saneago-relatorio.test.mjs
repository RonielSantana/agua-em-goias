// Testes do conteúdo do relatório. Uso: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
const req = createRequire(import.meta.url);
const R = req("../site/saneago/relatorio-dados.js");
const M = req("../site/saneago/motor.js");

const sistemas = [
  { codigo: "S520110000001", nome: "ETA A", ibge: "520110", escritorios: ["GRS ANAPOLIS"], anos: { 2024: 1000, 2025: 1000 } },
  { codigo: "S520870000002", nome: "ETA G", ibge: "520870", escritorios: ["PGPO GOIANIA"], anos: { 2024: 5000, 2025: 5000 } },
  { codigo: "S520870000003", nome: "UTA SEM DADO", ibge: "520870", escritorios: ["PGPO GOIANIA"], anos: { 2024: 10, 2025: 10 } },
];
const ctx = {
  sistemas: new Map(sistemas.map((s) => [s.codigo, s])),
  municipios: new Map([["520110", "ANAPOLIS"], ["520870", "GOIANIA"]]),
  msb: { 520110: "Leste", 520870: "Centro" },
  hierarquia: {},
};
const c = ["ibge", "ano", "semestre", "data", "forma", "ponto", "grupo", "parametro", "unidade", "vmp", "resultado"];
const pacote = { __c: c, __v: [
  ["520110", 2024, 1, "2024-02-01", "S520110000001", "SAÍDA DO TRATAMENTO", "Agrotóxicos", "Atrazina", "µg/L", 2, 3],
  ["520110", 2024, 1, "2024-02-01", "S520110000001", "SAÍDA DO TRATAMENTO", "Agrotóxicos", "Glifosato + AMPA", "µg/L", 500, -1],
  ["520110", 2024, 2, "2024-08-01", "S520110000001", "SAÍDA DO TRATAMENTO", "Agrotóxicos", "Atrazina", "µg/L", 2, 1],
  ["520870", 2025, 1, "2025-03-01", "S520870000002", "SISTEMA DE DISTRIBUIÇÃO", "Parâmetros Organolépticos", "Ferro", "mg/L", 0.3, 0.6],
  ["520870", 2025, 1, "2025-03-01", "S520870000002", "SISTEMA DE DISTRIBUIÇÃO", "Parâmetros Organolépticos", "Cloreto", "mg/L", 250, 10],
  ["520870", 2025, 1, "2025-03-01", "S520870000002", "PONTO DE CAPTAÇÃO", "Parâmetros Organolépticos", "Ferro", "mg/L", 0.3, 9],
] };
const dados = (extra = {}) => ({
  fontes: [{ dados: pacote, origem: "SISAGUA" }], vig: null, ctx, sistemas,
  pres: M.presencaDePacote(pacote), ultimo: M.sem(2025, 2), ultimoAnoCadastro: 2025, atualizado: "2026-12-04", hoje: new Date("2026-12-04T12:00:00"), ...extra,
});
const op = (extra = {}) => ({ foco: [], quebra: "regiao", anoIni: 2024, anoFim: 2025, pontos: "tratada", origem: "todas", mapas: ["simbolos"], params: { modo: "todos" }, vigilancia: false, dados: "todos", ...extra });

test("relatório: totais, parâmetros na ordem do SISAGUA, estatística e listagem", () => {
  const r = R.monta(op(), dados());
  assert.equal(r.total.registros, 5); // a captação fica fora em água tratada
  assert.equal(r.total.fora, 2);
  assert.deepEqual(r.params.map((p) => p.nome), ["Atrazina", "Glifosato + AMPA", "Cloreto", "Ferro"]);
  const atr = r.params.find((p) => p.nome === "Atrazina");
  assert.equal(atr.est.fora, 1); assert.equal(atr.estat.mediana, 2); assert.equal(atr.estat.maximo, 3);
  assert.equal(atr.porSemestre.length, 2); assert.equal(atr.porUnidade[0].nome, "Microrregião Leste");
  assert.equal(atr.agro.classe, "Herbicida");
  assert.equal(atr.todos.length, 2); // listagem cabe no relatório
  assert.equal(atr.foras.length, 1);
  assert.deepEqual(r.grupos.map((g) => g.grupo), ["Agrotóxicos", "Parâmetros Organolépticos"]);
});

test("relatório: só fora do padrão deixa só os parâmetros com resultado acima do VMP", () => {
  const r = R.monta(op({ dados: "fora" }), dados());
  assert.deepEqual(r.paramsDoRelatorio.map((p) => p.nome), ["Atrazina", "Ferro"]);
  assert.equal(r.params.find((p) => p.nome === "Ferro").todos, null);
});

test("relatório: abrangência, filtro de agrotóxico e cobertura do recorte", () => {
  const r = R.monta(op({ foco: [{ nivel: "regiao", chave: "Centro", nome: "Microrregião Centro" }], quebra: "sistema" }), dados());
  assert.equal(r.total.registros, 2);
  assert.equal(r.abrangencia.curto, "Microrregião Centro");
  // cobertura: 2 sistemas do Centro, 4 semestres exigíveis cada (2024/1 a 2025/2)
  assert.equal(r.cobertura.sistemas, 2); assert.equal(r.cobertura.total.exigiveis, 8);
  assert.deepEqual(r.semDado.map((s) => s.nome), ["UTA SEM DADO"]);
  const a = R.monta(op({ params: { modo: "agro", classe: "Herbicida" } }), dados());
  assert.deepEqual(a.params.map((p) => p.nome), ["Atrazina", "Glifosato + AMPA"]);
});

test("relatório: frases saem dos números do recorte", () => {
  const r = R.monta(op(), dados());
  const resumo = r.textos.resumo.join(" ");
  assert.match(resumo, /De 2024 a 2025, 2 sistemas enviaram 5 resultados/);
  assert.match(resumo, /Ficaram acima do VMP 2 resultados, 40,0% dos avaliados/);
  const ferro = R.textoParam(r.params.find((p) => p.nome === "Ferro"), r).join(" ");
  assert.match(ferro, /VMP 0,3 mg\/L/); assert.match(ferro, /2 vezes o VMP, em ETA G \(01\/03\/2025\)/);
  assert.ok(r.estimativa.paginas >= 8);
  assert.deepEqual(R.descricaoFiltros(op())[0], ["Período", "2024 a 2025"]);
});

test("relatório: casos de borda (VMP 0, sem detalhamento, nada avaliável, valor sem VMP)", () => {
  const pac = (linhas) => ({ __c: c, __v: linhas });
  const L = (vmp, res, par = "Cobre") => ["520110", 2024, 1, "2024-02-01", "S520110000001", "SAÍDA DO TRATAMENTO", "Substâncias Inorgânicas", par, "mg/L", vmp, res];
  const dd = (p) => dados({ fontes: [{ dados: p, origem: "SISAGUA" }], pres: M.presencaDePacote(p) });
  // VMP 0 e resultado acima: sem razão, a frase não pode quebrar
  const r0 = R.monta(op(), dd(pac([L(0, 1)])));
  assert.equal(r0.total.fora, 1);
  assert.doesNotThrow(() => R.textoParam(r0.params[0], r0));
  // sem detalhamento: a seção de não conformidades não fala em "por saneago"
  const r1 = R.monta(op({ quebra: "saneago" }), dd(pac([L(2, 3)])));
  assert.match(r1.textos.foras[0], /o único resultado acima do VMP, por parâmetro\./);
  // só registros sem VMP: não afirma conformidade
  const r2 = R.monta(op(), dd(pac([L(null, 5), L(null, 7)])));
  assert.match(r2.textos.resumo.join(" "), /não há taxa acima do VMP/);
  assert.doesNotMatch(r2.textos.resumo.join(" "), /Nenhum resultado ficou acima/);
  assert.match(R.textoParam(r2.params[0], r2).join(" "), /2 com valor mas sem VMP/);
  assert.equal(r2.params[0].estat.maximo, 7);
});

const real = new URL("../site/dados/saneago-semestral.json", import.meta.url);
test("relatório com os dados reais: Saneago por região cabe e é coerente com a agregação", { skip: !existsSync(real) && "sem dados locais" }, () => {
  const A = req("../site/saneago/analise.js");
  const sem = JSON.parse(readFileSync(real, "utf8")).registros;
  const cad = JSON.parse(readFileSync(new URL("../site/dados/saneago-sistemas.json", import.meta.url), "utf8"));
  const msb = JSON.parse(readFileSync(new URL("../site/saneago/geo/microrregioes.json", import.meta.url), "utf8")).municipios;
  const cx = { sistemas: new Map(cad.sistemas.map((s) => [s.codigo, s])), municipios: new Map(cad.municipios.map((m) => [m.ibge, m.nome])), msb, hierarquia: {} };
  const d = { fontes: [{ dados: sem, origem: "SISAGUA" }], vig: null, ctx: cx, sistemas: cad.sistemas, pres: M.presencaDePacote(sem), ultimo: M.sem(2026, 1), ultimoAnoCadastro: cad.ultimoAnoCadastro, hoje: new Date() };
  const o = op({ anoIni: 2017, anoFim: 2026, dados: "fora", mapas: [] });
  const r = R.monta(o, d);
  const g = A.agrega(d.fontes, R.filtrosDe(o), "regiao", cx);
  assert.equal(r.total.fora, g.total.fora);
  assert.equal(r.paramsDoRelatorio.reduce((s, p) => s + p.foras.length, 0), g.total.fora);
  assert.ok(r.estimativa.paginas < 300, `estimativa ${r.estimativa.paginas}`);
  const todos = R.monta(op({ anoIni: 2017, anoFim: 2026, mapas: [] }), d);
  assert.equal(todos.listar, false); // Saneago inteira não cabe listada
  assert.equal(todos.estimativa.listagemNoCsv, true);
});

test("relatório por bacia: sistema com captação em duas bacias conta em cada uma, mas uma vez no total", () => {
  const cb = { ...ctx, baciaModo: "captacao", bacias: { nomes: { MP: "Rio Meia Ponte", TB: "Rio dos Bois" },
    municipios: { 520110: { sede: "TB", toca: [["TB", 100]] }, 520870: { sede: "MP", toca: [["MP", 100]] } },
    sistemas: { S520870000002: { bacias: ["MP", "TB"] } } } };
  const r = R.monta(op({ quebra: "bacia" }), dados({ ctx: cb }));
  const uni = new Map(r.cobertura.unidades.map((u) => [u.chave, u]));
  assert.equal(uni.get("TB").sistemas, 2); // ETA A (sede) e ETA G (captação)
  assert.equal(uni.get("MP").sistemas, 2); // ETA G e a UTA sem dado (sede)
  assert.equal(r.cobertura.sistemas, 3);
  const soma = r.cobertura.unidades.reduce((a, u) => a + u.cob.exigiveis, 0);
  assert.ok(soma > r.cobertura.total.exigiveis);
  const ferro = r.params.find((p) => p.nome === "Ferro");
  assert.deepEqual(ferro.porUnidade.map((u) => u.chave).sort(), ["MP", "TB"]);
});
