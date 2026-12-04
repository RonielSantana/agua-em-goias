// Testes do leitor das planilhas do laboratório (site/saneago/leitor-lab.js). Uso: node --test test/
// A planilha de teste é sintética: setores e descrições inventados, sem matrícula nem nome de pessoa.
// Com LEITOR_LAB=<pasta de .json de linhas> e site/dados/ presentes, roda também o lote real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
const req = createRequire(import.meta.url);
const L = req("../site/saneago/leitor-lab.js");

// linha com as colunas do RLQA051: nome(0) resultado(2) unidade(5) início(8) fim(11) responsável(12)
const lin = (nome, res, un, resp = "M000000") => [nome, "", res, "", "", un, "", "", "02/03/2026", "", "", "03/03/2026", resp];
const prot = (n, mun, setor, desc) => [`Protocolo: ${n} / 2026`, "", "G0001", "", "", mun, "", "", "", "", "", setor, desc];
const cab = ["Parâmetros", "", "Resultado", "", "", "Unidade", "", "", "Data Início\nda Análise", "", "", "Data Fim da\nAnálise", "Responsável"];
const planilha = [
  ["", "Roteiro nº: 1 ", "", "", "", "", "", "", "", "Data da Coleta: 02/03/2026"],
  prot(101, "CIDADE TESTE", "SETOR A", "SAIDA DO TRATAMENTO"),
  ["Idenfiticação do Ponto 5001"], cab,
  lin("Cloro residual                     ", "1,10", "mg/L      "),
  lin("Arsênio", "0,0003", "mg/L"),
  lin("Chumbo", "Não Detectado", "mg/L"),
  lin("Etilbenzeno", "0,00017", "mg/L"),
  lin("Alaclor(o)", "Não Detectado", "µg/L"),
  lin("Atrazina + S-", "0,129", "µg/L"),
  lin("Tetracloreto de", "0,231", "µg/L"),
  lin("Amônia (como nh3)", "0,10", "mg/L"),
  lin("Ferro", "Não Realizado", "mg/L"),
  lin("pH", "6,96", "-"),
  lin("Escherichia coli", "Ausente", "NMP/100mL"),
  prot(102, "CIDADE TESTE", "SETOR B", "PONTO ALEATORIO"),
  ["Idenfiticação do Ponto 5002"], cab,
  lin("Trihalometanos total", "0,00207", "mg/L"),
  lin("Índice col. Total", "8.164,00", "NMP/100mL"),
  lin("Cloretos", "6,50", "mg/L"),
  prot(103, "CIDADE TESTE", "ZONA RURAL", "CHEG.AGUA BRUTA - M-RIO TESTE"),
  ["Idenfiticação do Ponto 5003"], cab,
  lin("D.B.O.", "1,39", "mg/L"),
  lin("condutividade", "47,00", "µS/cm"),
];

test("cabeçalho: data da coleta vira ano e semestre", () => {
  const r = L.analisa(planilha, { arquivo: "x.xls" });
  assert.equal(r.coleta, "2026-03-02");
  assert.equal(r.ano, 2026);
  assert.equal(r.semestre, 1);
  assert.equal(r.blocos.length, 3);
  assert.deepEqual(r.blocos.map((b) => [b.protocolo, b.idPonto, b.data]), [["101/2026", "5001", "2026-03-02"], ["102/2026", "5002", "2026-03-02"], ["103/2026", "5003", "2026-03-02"]]);
});

test("nomes como o SISAGUA grava, grupo e unidade", () => {
  const b = L.analisa(planilha).blocos[0];
  const por = Object.fromEntries(b.registros.map((x) => [x.parametro, x]));
  assert.equal(por["Arsênio"].grupo, "Substâncias Inorgânicas");
  assert.equal(por["Alacloro"].grupo, "Agrotóxicos");
  assert.ok(por["Atrazina + S-Clorotriazinas (Deetil-Atrazina - Dea, Deisopropil-Atrazina - Dia e Diaminoclorotriazina -Dact)"]);
  assert.equal(por["Tetracloreto de Carbono"].resultado, 0.231);
  assert.equal(por["Amônia (como NH3)"].grupo, "Parâmetros Organolépticos");
  assert.equal(L.nomeSisagua("Amônia (como NH3)"), "Amônia (como N)");
  assert.equal(L.nomeSisagua("Arsênio"), "Arsênio");
  assert.equal(por["pH"].unidade, "");
  assert.equal(por["pH"].resultado, 6.96);
});

test("Não Detectado vira −1; Não Realizado e parâmetros de rotina ficam de fora", () => {
  const r = L.analisa(planilha);
  const b = r.blocos[0];
  const chumbo = b.registros.find((x) => x.parametro === "Chumbo");
  assert.equal(chumbo.resultado, -1);
  assert.equal(chumbo.situacao, "Não detectado");
  assert.ok(!b.registros.some((x) => x.parametro === "Ferro"));
  assert.equal(r.naoRealizados, 1);
  assert.ok(r.ignorados["Cloro residual"]);
  assert.ok(r.ignorados["Escherichia coli"]);
  assert.ok(r.ignorados["Índice col. Total"]);
});

test("mg/L do laboratório vira µg/L quando o SISAGUA usa µg/L", () => {
  const eb = L.analisa(planilha).blocos[0].registros.find((x) => x.parametro === "Etilbenzeno");
  assert.equal(eb.unidade, "µg/L");
  assert.equal(eb.resultado, 0.17);
});

test("a coluna Responsável nunca entra no resultado", () => {
  const txt = JSON.stringify(L.analisa(planilha));
  assert.ok(!txt.includes("M000000"));
});

test("tipo de ponto pela descrição e pelos grupos", () => {
  const [saida, rede, capt] = L.analisa(planilha).blocos;
  assert.equal(saida.tipo, L.SAIDA);
  assert.equal(rede.tipo, L.REDE);
  assert.equal(capt.tipo, L.CAPTACAO);
  const agro = new Set(["Agrotóxicos"]);
  assert.equal(L.tipoDoPonto("RESERVATORIO", agro), L.SAIDA);
  assert.equal(L.tipoDoPonto("PONTO 02 - REDE - TESTE", agro), L.REDE);
  assert.equal(L.tipoDoPonto("RESERVATORIO", new Set()), L.REDE);
  assert.equal(L.tipoDosBlocos([L.REDE, L.SAIDA]), L.SAIDA);
});

test("números com milhar, decimal com vírgula e texto", () => {
  assert.equal(L.numero("8.759,00"), 8759);
  assert.equal(L.numero("0,0003"), 0.0003);
  assert.equal(L.numero("5"), 5);
  assert.equal(L.numero("Ausente"), null);
});

test("planilha sem blocos ou sem data dá aviso", () => {
  const r = L.analisa([["qualquer coisa"], ["outra"]]);
  assert.equal(r.blocos.length, 0);
  assert.ok(r.avisos.some((a) => /Protocolo/.test(a)));
  assert.ok(r.avisos.some((a) => /data da coleta/.test(a)));
});

test("município do laboratório, com povoado e abreviação", () => {
  const ms = [{ ibge: "1", nome: "PADRE BERNARDO" }, { ibge: "2", nome: "CIDADE OCIDENTAL" }, { ibge: "3", nome: "PADRE BERNARDINO" }];
  assert.equal(L.municipioDe("CIDADE OCIDENTAL", ms), "2");
  assert.equal(L.municipioDe("PV VENDINHA-PADRE BERNARDO", ms), "1");
  assert.equal(L.municipioDe("PV TRAJANOPOLIS-P. BERNARDO", ms), "1");
  assert.equal(L.municipioDe("OUTRA CIDADE", ms), null);
});

test("sugestão de sistema: casa pelo nome, recusa empate e numeral romano diferente", () => {
  const sis = [
    { codigo: "S1", nome: "UTA JARDIM EDITH", etas: ["UTA JARDIM EDITH"] },
    { codigo: "S2", nome: "UTA JARDIM ABC", etas: [] },
    { codigo: "S3", nome: "UTA PARQUE ESTRELA DALVA XIII", etas: [] },
    { codigo: "S4", nome: "ETA CENTRAL", etas: [] },
  ];
  const p = (setor, descricao, municipio = "X") => ({ municipio, setor, descricao });
  assert.deepEqual(L.sugereSistema(p("JARDIM EDITE", "SAIDA TRATAMENTO"), sis), { codigo: "S1", forca: "nome" });
  assert.equal(L.sugereSistema(p("SQ-10", "PONTO ALEATORIO"), sis), null);
  assert.equal(L.sugereSistema(p("PARK ESTRELA DALVA XVI", "PONTO ALEATORIO"), sis), null);
  assert.deepEqual(L.sugereSistema(p("SETOR AEROPORTO", "ETA/RESERVATÓRIO"), sis), { codigo: "S4", forca: "eta" });
  assert.equal(L.sugereSistema(p("CENTRO", "PONTO 02 - JARDIM"), sis), null); // "jardim" sozinho não decide
});

test("cada bloco fica com o semestre da própria data", () => {
  const r = L.analisa([
    ["", "", "", "", "", "", "", "", "", "Data da Coleta: 28/06/2026"],
    prot(201, "X", "A", "SAIDA"), ["Idenfiticação do Ponto 7001"], cab, lin("Arsênio", "0,001", "mg/L"),
    ["", "", "", "", "", "", "", "", "", "Data da Coleta:", "02/07/2026"],
    prot(202, "X", "B", "SAIDA"), ["Identificação do Ponto: 7002"], cab, lin("Arsênio", "0,002", "mg/L"),
  ]);
  assert.deepEqual(r.blocos.map((b) => [b.idPonto, b.data, b.ano, b.semestre]), [["7001", "2026-06-28", 2026, 1], ["7002", "2026-07-02", 2026, 2]]);
  assert.ok(r.avisos.some((a) => /2 datas/.test(a)));
});

test("bloco antes da data usa a única data da planilha; sem número do ponto, aviso", () => {
  const r = L.analisa([
    prot(301, "X", "A", "SAIDA"), ["Idenfiticação do Ponto 8001"], cab, lin("Arsênio", "0,001", "mg/L"),
    ["", "", "", "", "", "", "", "", "", "Data da Coleta: 10/02/2026"],
    prot(302, "X", "B", "SAIDA"), cab, lin("Arsênio", "0,002", "mg/L"),
  ]);
  assert.equal(r.blocos[0].data, "2026-02-10");
  assert.equal(r.blocos[1].idPonto, "");
  assert.ok(r.avisos.some((a) => /sem o número/.test(a)));
});

test("ponto decimal com três casas não vira milhar", () => {
  assert.equal(L.numero("0.001"), 0.001);
  assert.equal(L.numero("0.500"), 0.5);
  assert.equal(L.numero("1.500"), 1500);
});

// Lote real (opcional): LEITOR_LAB=<pasta com os .json de linhas>. Confere que todo nome mapeado existe no SISAGUA.
const pasta = process.env.LEITOR_LAB, dados = new URL("../site/dados/saneago-semestral.json", import.meta.url);
test("lote real: nomes mapeados existem no SISAGUA e nada fica sem data", { skip: !pasta || !existsSync(dados) }, () => {
  const sem = JSON.parse(readFileSync(dados)).registros;
  const i = Object.fromEntries(sem.__c.map((k, j) => [k, j]));
  const nomes = new Set(sem.__v.map((v) => v[i.parametro]));
  for (const [, p] of Object.entries(L.PARAMS)) assert.ok(nomes.has(L.nomeSisagua(p[0])), `${p[0]} não está no SISAGUA`);
  let blocos = 0;
  for (const f of readdirSync(pasta).filter((x) => x.endsWith(".json"))) {
    const d = JSON.parse(readFileSync(path.join(pasta, f)));
    const r = L.analisa(d.linhas, { arquivo: d.arquivo });
    assert.ok(r.coleta, `${d.arquivo}: sem data`);
    blocos += r.blocos.length;
  }
  assert.ok(blocos > 0);
});
