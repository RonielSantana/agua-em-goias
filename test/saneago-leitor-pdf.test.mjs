// Testes do leitor do formulário de controle semestral (site/saneago/leitor-pdf.js). Uso: node --test test/
// O formulário de teste é sintético: só posições e textos, sem nenhum dado de pessoa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
const req = createRequire(import.meta.url);
const L = req("../site/saneago/leitor-pdf.js");

const it = (s, x, y, w = 40, extra = {}) => ({ s, x, y, w, h: 10, ...extra });
const pag = (itens, w = 595, h = 842) => ({ w, h, itens });

// página 1: cabeçalho
const capa = pag([
  it("UF", 38, 155, 10), it("GO", 64, 155, 12), it("Município", 87, 155, 32), it("ALEXANIA", 141, 155, 38),
  it("Semestre/Ano", 351, 155, 47), it("2° Semestre_", 420, 155, 30, { oculto: true }), it("1° Semestre_", 458, 155, 47), it("2025", 508, 155, 16),
  it("Nome do SAA", 38, 177, 47), it("ETA ALEXANIA", 141, 177, 54), it("Código do SAA (Sisagua)", 351, 177, 84), it("S520030000002", 474, 177, 54),
  it("Nome da ETA/UTA", 38, 283, 63), it("ETA ALEXANIA", 141, 283, 52), it("Data de preenchimento do relatório semestral", 353, 283, 149), it("09/01/2026", 513, 283, 37),
  it("Superficial", 172, 389, 38), it("☒", 213, 389, 9), it("Subterrâneo", 399, 389, 45), it("☐", 447, 389, 9),
]);
// rótulos de um bloco de parâmetro a partir da linha da data da coleta (y0)
const rotulos = (y0, un = "mg/L", x = 190) => [
  it("Data da coleta", x, y0, 53), it("Data da análise", x - 2, y0 + 14, 57), it(`Resultado (${un})`, x - 10, y0 + 42, 63),
  it(`LD (${un})`, x + 4, y0 + 70, 36), it(`LQ (${un})`, x + 4, y0 + 84, 37),
];
// página 2: saída do tratamento, duas colunas (trimestres)
const p2 = pag([
  it("1.2 SAÍDA DO TRATAMENTO", 38, 110, 150),
  it("SUBSTÂNCIAS INORGÂNICAS", 40, 135, 120),
  it("DADOS", 190, 150, 30), it("TRIMESTRE 1", 312, 150, 52), it("TRIMESTRE 2", 450, 150, 52),
  // bloco 1: Arsênio (nome com cópia oculta + dígito, VMP com espaço dentro do número)
  ...rotulos(200),
  it("Arsênio2", 80, 214, 30), it("Arsênio", 82, 228, 30), it("(VMP: 0, 01 mg/L)", 69, 242, 60),
  it("Não Detectado", 70, 270, 57), // texto oculto da coluna do nome
  it("27/03/2025", 318, 200, 41), it("27/03/2025", 318, 214, 41), it("03/06/2025", 456, 200, 41), it("18/06/2025", 456, 214, 41),
  it("0,0099", 516, 228, 25, { oculto: true }), // cópia em branco: não pode valer
  it("0,0062", 466, 228, 25),
  it("☒", 293, 242, 9), it("< LD", 305, 242, 16), it("☐", 433, 242, 9), it("< LD", 445, 242, 16),
  it("☐", 293, 256, 9), it("< LQ (entre LD e LQ)", 305, 256, 69), it("☐", 433, 256, 9), it("< LQ (entre LD e LQ)", 445, 256, 69),
  it("0,001", 335, 270, 20), it("0,003", 335, 284, 20), it("0,001", 468, 270, 20), it("0,003", 468, 284, 20),
  // bloco 2: Manganês, com a caixa "< LQ" cortada para a página seguinte
  ...rotulos(760).slice(0, 3),
  it("Manganês", 80, 788, 40), it("(VMP: 0,1 mg/L)", 69, 802, 60),
  it("30/07/2025", 318, 760, 41), it("31/07/2025", 318, 774, 41),
  it("☐", 293, 802, 9), it("< LD", 305, 802, 16),
]);
// página 3: resto do Manganês e um bimestre de subprodutos da desinfecção
const p3 = pag([
  it("☒", 293, 96, 9), it("< LQ (entre LD e LQ)", 305, 96, 69),
  it("LD (mg/L)", 194, 110, 36), it("0,003", 333, 110, 25), it("LQ (mg/L)", 194, 124, 37), it("0,01", 335, 124, 16),
  it("MONITORAMENTO DE PRODUTOS SECUNDÁRIOS – 2º BIMESTRE", 36, 150, 300),
  it("DADOS", 190, 165, 30), it("AMOSTRA 1", 315, 165, 46), it("AMOSTRA 2", 453, 165, 46),
  ...rotulos(180),
  it("Trihalometanos2", 70, 208, 60), it("(VMP: 0, 1 mg/L)", 69, 222, 60),
  it("00/01/1900", 318, 180, 41), it("12/05/2025", 456, 180, 41), it("14/05/2025", 456, 194, 41),
  it("☒", 293, 222, 9), it("< LD", 305, 222, 16),
  it("0,00189", 462, 208, 30),
  it("Não Aplicável", 316, 194, 54), // seletor visível acima das caixas: a caixa marcada vale mais
]);
const NOMES = ["Arsênio", "Manganês", "Trihalometanos Total"];

test("cabeçalho: código, semestre, município e ETA cortados no próximo rótulo, captação marcada", () => {
  const c = L.cabecalho([capa]);
  assert.deepEqual(c, { forma: "S520030000002", ano: 2025, semestre: 1, municipio: "ALEXANIA", eta: "ETA ALEXANIA", sistema: "ETA ALEXANIA", captacao: "SUPERFICIAL" });
});

test("registros: caixa < LD, número visível, texto oculto ignorado, nome e VMP limpos", () => {
  const r = L.analisa([capa, p2, p3], { nomes: NOMES, arquivo: "teste.pdf" });
  const ars = r.registros.filter((x) => x.parametro === "Arsênio");
  assert.equal(ars.length, 2);
  assert.deepEqual(ars.map((x) => [x.data, x.resultado, x.situacao ?? null, x.vmp, x.unidade, x.ld, x.lq]),
    [["2025-03-27", -1, "< LD", 0.01, "mg/L", 0.001, 0.003], ["2025-06-03", 0.0062, null, 0.01, "mg/L", 0.001, 0.003]]);
  assert.equal(ars[0].ponto, "SAÍDA DO TRATAMENTO"); assert.equal(ars[0].grupo, "Substâncias Inorgânicas"); assert.equal(ars[0].eta, "ETA ALEXANIA");
  assert.deepEqual(ars[0].origem, { tipo: "PDF", arquivo: "teste.pdf" });
  assert.equal(ars[0].forma, "S520030000002"); assert.equal(ars[0].ano, 2025); assert.equal(ars[0].semestre, 1);
});

test("caixa marcada que caiu na página seguinte continua no mesmo parâmetro", () => {
  const r = L.analisa([capa, p2, p3], { nomes: NOMES });
  const mn = r.registros.filter((x) => x.parametro === "Manganês");
  assert.deepEqual(mn.map((x) => [x.data, x.resultado, x.situacao, x.lq]), [["2025-07-30", -1, "< LQ", 0.01]]);
});

test("subprodutos: dígito do bimestre sai do nome, nome do SISAGUA, data 00/01/1900 vira sem data", () => {
  const r = L.analisa([capa, p2, p3], { nomes: NOMES });
  const thm = r.registros.filter((x) => x.grupo === "Produtos Secundários de Desinfecção");
  assert.deepEqual(thm.map((x) => [x.parametro, x.data, x.resultado, x.vmp, x.ponto, x.eta, x.coluna]), [
    ["Trihalometanos Total", null, -1, 0.1, "SISTEMA DE DISTRIBUIÇÃO", "", "AMOSTRA 1"],
    ["Trihalometanos Total", "2025-05-12", 0.00189, 0.1, "SISTEMA DE DISTRIBUIÇÃO", "", "AMOSTRA 2"],
  ]);
  assert.ok(r.avisos.some((a) => /00\/01\/1900/.test(a)));
  assert.ok(r.avisos.some((a) => /1 resultado\(s\) sem data de coleta \(Trihalometanos Total\)/.test(a)));
});

test("sem a lista de nomes e sem cabeçalho: nome do PDF e aviso", () => {
  const r = L.analisa([p2, p3]);
  assert.ok(r.registros.some((x) => x.parametro === "Trihalometanos"));
  assert.ok(r.avisos.some((a) => /código do SAA/.test(a)));
  assert.ok(r.avisos.some((a) => /semestre\/ano/.test(a)));
});

test("número no formato brasileiro e unidade como o SISAGUA grava", () => {
  assert.equal(L.numero("1.234,5"), 1234.5); assert.equal(L.numero("0,0062"), 0.0062); assert.equal(L.numero("12"), 12);
  assert.equal(L.unidadeSisagua("μg/L"), "µg/L"); assert.equal(L.unidadeSisagua("uS/cm"), "µS/cm");
  assert.equal(L.unidadeSisagua("mg/L", "Turbidez"), "uT"); assert.equal(L.unidadeSisagua("mg/L"), "mg/L");
});

test("VMP que faltou: do mesmo parâmetro no formulário ou da referência do SISAGUA", () => {
  const semVmp = { ...p2, itens: p2.itens.filter((i) => !/VMP/.test(i.s)) };
  const r = L.analisa([capa, semVmp, p3], { nomes: NOMES, vmps: { "Arsênio|mg/L": 0.01 } });
  assert.ok(r.registros.filter((x) => x.parametro === "Arsênio").every((x) => x.vmp === 0.01));
});

test("cabeçalho: nome de pessoa na mesma linha não entra no valor", () => {
  const c = L.cabecalho([pag([...capa.itens.filter((i) => i.y !== 283),
    it("Nome da ETA/UTA", 38, 283, 63), it("ETA ALEXANIA", 141, 283, 52), it("Nome do responsável:", 260, 283, 70), it("FULANO DE TAL", 335, 283, 60)])]);
  assert.equal(c.eta, "ETA ALEXANIA");
});

test("resultado escrito como limite, VMP em faixa, número com ponto decimal", () => {
  assert.equal(L.numero("0.001"), 0.001); assert.equal(L.numero("1.234"), 1234);
  const troca = (pg, de, para) => ({ ...pg, itens: pg.itens.map((i) => (i.s === de ? { ...i, s: para } : i)) });
  // coluna 2 do Arsênio: "< 0,5" escrito no lugar do número
  let p = troca(p2, "0,0062", "< 0,5");
  p = troca(p, "(VMP: 0, 01 mg/L)", "(VMP: 6,0 a 9,5)");
  const r = L.analisa([capa, p, p3], { nomes: NOMES });
  const ars = r.registros.filter((x) => x.parametro === "Arsênio");
  assert.deepEqual(ars.map((x) => [x.resultado, x.situacao, x.vmp]), [[-1, "< LD", null], [-1, "< 0,5", null]]);
  assert.ok(r.avisos.some((a) => /VMP em faixa/.test(a)));
  assert.ok(r.avisos.some((a) => /"< 0,5"/.test(a)));
});

test("marcador de seção fecha o bloco: rótulos sem data da coleta não entram no parâmetro anterior", () => {
  const extra = pag([
    it("1.3 SISTEMA DE DISTRIBUIÇÃO", 38, 100, 150),
    it("DADOS", 190, 115, 30), it("TRIMESTRE 1", 312, 115, 52), it("TRIMESTRE 2", 450, 115, 52),
    it("Resultado (mg/L)", 180, 142, 63), it("Cloro", 80, 142, 30), it("0,9", 335, 128, 16),
  ]);
  const r = L.analisa([capa, p2, extra], { nomes: NOMES });
  const mn = r.registros.find((x) => x.parametro === "Manganês");
  assert.ok(!mn || mn.resultado !== 0.9); // o 0,9 do outro bloco não vira resultado do Manganês
  const cl = r.registros.find((x) => x.parametro === "Cloro");
  assert.equal(cl?.ponto, "SISTEMA DE DISTRIBUIÇÃO"); assert.equal(cl?.resultado, 0.9);
});

// Formulário impresso pelo navegador: cabeçalho da impressão no alto (data/hora e nome do arquivo), seção logo abaixo,
// rótulo do cabeçalho partido em duas linhas
test("impressão do navegador: seção no alto da página, rótulo partido e nome com uma letra de diferença", () => {
  const capaImp = pag([
    it("04/12/2026, 11:33", 24, 22, 64), it("SISAGUA_SEMESTRAL_X_SAA_UTA TESTE_1º Semestre_2026_S520030000001", 161, 22, 366),
    it("Município", 101, 99, 36), it("ALEXANIA", 155, 99, 43), it("Semestre/Ano", 356, 99, 53), it("1º Semestre/2026", 475, 99, 69),
    it("Código do SAA", 356, 114, 57), it("Nome do SAA", 31, 119, 53), it("POVOADO TESTE", 155, 119, 100), it("S520030000001", 478, 119, 62), it("(Sisagua)", 356, 124, 36),
    it("Data de preenchimento do", 356, 205, 99), it("Nome da ETA/UTA", 31, 209, 71), it("UTA TESTE", 155, 209, 60), it("04/12/2026", 499, 209, 42), it("relatório semestral", 356, 214, 69),
  ]);
  const c = L.cabecalho([capaImp]);
  assert.equal(c.eta, "UTA TESTE");
  assert.equal(c.sistema, "POVOADO TESTE");
  assert.equal(c.forma, "S520030000001");
  const saida = pag([
    it("04/12/2026, 11:33", 24, 22, 64),
    it("1.2 – MONITORAMENTO DA QUALIDADE DA ÁGUA NA SAÍDA DO TRATAMENTO", 31, 45, 300),
    it("AGROTÓXICOS", 31, 61, 80),
    it("DADOS", 171, 76, 30), it("TRIMESTRE 1", 289, 76, 52), it("TRIMESTRE 2", 457, 76, 52),
    ...rotulos(89, "μg/L", 159),
    it("Protioconazol +", 52, 117, 60), it("Protioconazol-Destio", 41, 126, 80), it("(VMP: 3 μg/L)", 57, 136, 50),
    it("20/05/2026", 464, 89, 41), it("08/06/2026", 464, 103, 41),
    it("☒", 434, 131, 9), it("< LD", 444, 131, 16), it("0,18", 472, 159, 16),
  ]);
  const r = L.analisa([capaImp, saida], { nomes: ["Protioconazol + ProticonazolDestio", "Arsênio"] });
  assert.deepEqual(r.registros.map((x) => [x.ponto, x.grupo, x.parametro, x.data, x.resultado, x.situacao, x.ld, x.unidade, x.coluna]),
    [["SAÍDA DO TRATAMENTO", "Agrotóxicos", "Protioconazol + ProticonazolDestio", "2026-05-20", -1, "< LD", 0.18, "µg/L", "TRIMESTRE 2"]]);
});

// Lote real (opcional): itens extraídos dos PDFs de teste com LeitorPDF.extraiItens, comparados com o SISAGUA.
// Defina LEITOR_ITENS=<pasta com os .json> e tenha site/dados/saneago-semestral.json. Nada disso vai para o repositório.
const pastaItens = process.env.LEITOR_ITENS, semestral = new URL("../site/dados/saneago-semestral.json", import.meta.url);
test("lote real confere com o SISAGUA", { skip: !(pastaItens && existsSync(pastaItens) && existsSync(semestral)) && "sem LEITOR_ITENS ou sem dados locais" }, () => {
  const sem = JSON.parse(readFileSync(semestral)).registros;
  const i = Object.fromEntries(sem.__c.map((k, j) => [k, j]));
  const nomes = [...new Set(sem.__v.map((v) => v[i.parametro]))];
  let comGabarito = 0, iguais = 0, total = 0, diferentes = 0;
  for (const f of readdirSync(pastaItens).filter((x) => x.endsWith(".json"))) {
    const d = JSON.parse(readFileSync(path.join(pastaItens, f)));
    if (!d.ok) continue;
    const r = L.analisa(d.paginas, { nomes, arquivo: f });
    const c = r.cabecalho;
    assert.ok(c.forma && c.ano && c.semestre, f);
    assert.ok(f.includes(c.forma), `${f}: código do nome do arquivo`);
    const gab = sem.__v.filter((v) => v[i.forma] === c.forma && v[i.ano] === c.ano && v[i.semestre] === c.semestre);
    if (!gab.length) continue;
    comGabarito++;
    for (const g of gab) {
      total++;
      const p = r.registros.find((x) => x.ponto === g[i.ponto] && x.parametro === g[i.parametro] && x.data === g[i.data]);
      if (!p) continue;
      if (p.resultado === g[i.resultado] && p.unidade === g[i.unidade]) iguais++; else diferentes++;
    }
  }
  assert.ok(comGabarito > 0);
  assert.equal(diferentes, 0);
  assert.ok(iguais / total >= 0.99, `${iguais}/${total}`);
});
