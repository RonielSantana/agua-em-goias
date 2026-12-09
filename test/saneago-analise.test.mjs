// Testes da análise (BI e relatório). Uso: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
const A = createRequire(import.meta.url)("../site/saneago/analise.js");

test("avaliação: −1 é abaixo do LD, acima do VMP é fora, sem VMP e sem valor à parte", () => {
  assert.equal(A.avalia(-1, 10), "abaixoLD");
  assert.equal(A.avalia(11, 10), "fora");
  assert.equal(A.avalia(10, 10), "conforme");
  assert.equal(A.avalia(0, 10), "conforme");
  assert.equal(A.avalia(5, null), "semRef");
  assert.equal(A.avalia(null, 10), "semValor");
});

test("chave do parâmetro junta grafias", () => {
  assert.equal(A.chaveParam("Sólidos Dissolvidos totais"), A.chaveParam("sólidos  dissolvidos Totais"));
  assert.equal(A.chaveParam("Ácidos haloacéticos total"), A.chaveParam("Ácidos Haloacéticos Total"));
  assert.notEqual(A.chaveParam("Mercúrio"), A.chaveParam("Mercúrio Total"));
});

test("pontos: água tratada e captação", () => {
  assert.ok(A.eTratada("SAÍDA DO TRATAMENTO") && A.eTratada("SISTEMA DE DISTRIBUIÇÃO") && A.eTratada("PONTO DE CONSUMO"));
  assert.ok(!A.eTratada("PONTO DE CAPTAÇÃO") && A.eCaptacao("PONTO DE CAPTAÇÃO"));
});

test("agrotóxicos: classe e grupo químico", () => {
  assert.deepEqual(A.agrotoxico("Glifosato + AMPA"), { classe: "Herbicida", grupoQuimico: "Glicina substituída" });
  assert.equal(A.agrotoxico("Atrazina + S-Clorotriazinas (Deetil-Atrazina - Dea)").grupoQuimico, "Triazina");
  assert.equal(A.agrotoxico("Hidroxi-Atrazina").classe, "Herbicida");
  assert.equal(A.agrotoxico("Pendimentalina").grupoQuimico, "Dinitroanilina");
  assert.equal(A.agrotoxico("2,4 D + 2,4,5 T").classe, "Herbicida");
  assert.equal(A.agrotoxico("DDT + DDD + DDE").grupoQuimico, "Organoclorado");
  assert.equal(A.agrotoxico("Propargito").classe, "Acaricida");
  assert.equal(A.agrotoxico("Benzeno"), null);
});

const dados = "site/dados/saneago-semestral.json";
test("todos os agrotóxicos dos dados reais têm classe", { skip: !existsSync(dados) && "sem dados locais" }, () => {
  const s = JSON.parse(readFileSync(dados, "utf8")).registros;
  const ig = s.__c.indexOf("grupo"), ip = s.__c.indexOf("parametro");
  const nomes = new Set(s.__v.filter((v) => v[ig] === "Agrotóxicos").map((v) => v[ip]));
  const sem = [...nomes].filter((n) => !A.agrotoxico(n));
  assert.deepEqual(sem, []);
  assert.ok(nomes.size >= 40);
});

const ctx = {
  sistemas: new Map([
    ["S520110000001", { codigo: "S520110000001", nome: "ETA A", ibge: "520110", escritorios: ["GRS ANAPOLIS"] }],
    ["S520870000002", { codigo: "S520870000002", nome: "ETA G", ibge: "520870", escritorios: ["PGPO GOIANIA"] }],
  ]),
  municipios: new Map([["520110", "ANAPOLIS"], ["520870", "GOIANIA"]]),
  msb: { 520110: "Leste", 520870: "Centro" },
  hierarquia: { S520110000001: { distrito: "D-Anápolis" } },
};

test("unidades por nível e níveis disponíveis", () => {
  assert.deepEqual(A.unidade("regiao", "S520110000001", null, ctx), ["Leste", "Microrregião Leste"]);
  assert.deepEqual(A.unidade("escritorio", "S520870000002", null, ctx), ["PGPO GOIANIA", "PGPO GOIANIA"]);
  assert.deepEqual(A.unidade("municipio", "S520110000001", "520110", ctx), ["520110", "ANAPOLIS"]);
  assert.deepEqual(A.unidade("distrito", "S520110000001", null, ctx), ["D-Anápolis", "D-Anápolis"]);
  assert.deepEqual(A.unidade("distrito", "S520870000002", null, ctx), ["(não informado)", "(não informado)"]);
  const ids = A.niveisDisponiveis(ctx).map((n) => n.id);
  assert.ok(ids.includes("distrito") && !ids.includes("superintendencia") && !ids.includes("regional"));
});

const c = ["ibge", "ano", "semestre", "data", "forma", "ponto", "grupo", "parametro", "unidade", "vmp", "resultado"];
const lin = [
  ["520110", 2024, 1, "2024-02-01", "S520110000001", "SAÍDA DO TRATAMENTO", "Agrotóxicos", "Atrazina", "µg/L", 2, 3],
  ["520110", 2024, 1, "2024-02-01", "S520110000001", "SAÍDA DO TRATAMENTO", "Agrotóxicos", "Glifosato + AMPA", "µg/L", 500, -1],
  ["520110", 2024, 1, "2024-02-01", "S520110000001", "PONTO DE CAPTAÇÃO", "Substâncias Inorgânicas", "Arsênio", "mg/L", 0.01, 0.05],
  ["520870", 2025, 2, "2025-08-01", "S520870000002", "SISTEMA DE DISTRIBUIÇÃO", "Parâmetros Organolépticos", "Ferro", "mg/L", 0.3, 0.6],
  ["520870", 2025, 2, "2025-08-01", "S520870000002", "SISTEMA DE DISTRIBUIÇÃO", "Parâmetros Organolépticos", "Cloreto", "mg/L", 250, 10],
];
const pacote = { __c: c, __v: lin };

test("agrega: água tratada, unidade por região, matriz e lista dos fora", () => {
  const r = A.agrega([{ dados: pacote, origem: "SISAGUA" }], { pontos: "tratada" }, "regiao", ctx);
  assert.equal(r.total.registros, 4); // a captação fica de fora
  assert.equal(r.total.avaliados, 4); assert.equal(r.total.fora, 2); assert.equal(r.total.abaixoLD, 1);
  assert.equal(A.taxa(r.total), 0.5);
  assert.equal(r.unidades.get("Leste").est.fora, 1); assert.equal(r.unidades.get("Centro").est.fora, 1);
  assert.equal(r.municipios.get("520870").est.avaliados, 2);
  assert.equal(r.params.get(A.chaveParam("Ferro")).max.razao, 2);
  assert.equal(r.matriz.get(A.chaveParam("Atrazina")).get("Leste").fora, 1);
  assert.equal(r.foras[0].parametro, "Ferro"); // maior razão resultado/VMP primeiro
  assert.equal(r.semestres.get("2025/2").est.fora, 1);
});

test("agrega: lista dos fora mantém a unidade de medida e sinaliza provável erro de lançamento", () => {
  const thm = { __c: c, __v: [["520870", 2022, 1, "2022-03-01", "S520870000002", "SAÍDA DO TRATAMENTO", "Produtos Secundários de Desinfecção", "Trihalometanos Total", "mg/L", 0.1, 54.51]] };
  const r = A.agrega([{ dados: pacote, origem: "SISAGUA" }, { dados: thm, origem: "SISAGUA" }], { pontos: "tratada" }, "regiao", ctx);
  assert.equal(r.foras[0].parametro, "Trihalometanos Total");
  assert.equal(r.foras[0].unidade, "mg/L"); // a unidade de medida não é trocada pelo nome da região
  assert.equal(r.foras[0].unidadeChave, "Centro"); assert.equal(r.foras[0].unidadeNome, "Microrregião Centro");
  assert.equal(r.foras[0].suspeito, true); assert.equal(r.suspeitos, 1);
  assert.equal(r.foras.find((x) => x.parametro === "Ferro").suspeito, false);
  assert.equal(r.total.fora, 3); // continua contando como está no SISAGUA
});

test("agrega: filtros de classe, foco, período e origem; complemento como lista de objetos", () => {
  const comp = [{ ibge: "520110", ano: 2023, semestre: 1, forma: "S520110000001", ponto: "SAÍDA DO TRATAMENTO", grupo: "Agrotóxicos", parametro: "Diuron", vmp: 20, resultado: 25 }];
  const fontes = [{ dados: pacote, origem: "SISAGUA" }, { dados: comp, origem: "PDF" }];
  const herb = A.agrega(fontes, { pontos: "todos", classe: "Herbicida" }, "saneago", ctx);
  assert.equal(herb.total.registros, 3); assert.equal(herb.total.fora, 2);
  assert.equal(A.agrega(fontes, { pontos: "todos", origem: "PDF" }, "saneago", ctx).total.registros, 1);
  assert.equal(A.agrega(fontes, { pontos: "todos", foco: { nivel: "regiao", chave: "Centro" } }, "sistema", ctx).total.registros, 2);
  assert.equal(A.agrega(fontes, { pontos: "todos", anoIni: 2024, anoFim: 2024 }, "saneago", ctx).total.registros, 3);
  assert.equal(A.agrega(fontes, { pontos: "captacao" }, "saneago", ctx).total.fora, 1);
  assert.equal(A.agrega(fontes, { pontos: "todos", params: new Set([A.chaveParam("ferro")]) }, "saneago", ctx).total.registros, 1);
});

test("vigilância: regras do painel e agregação por unidade", () => {
  assert.equal(A.classificaVig("Escherichia coli", "PRESENTE").sit, "fora");
  assert.equal(A.classificaVig("Coliformes totais", "AUSENTE").sit, "dentro");
  assert.equal(A.classificaVig("Cloro residual livre (mg/L)", "0,10").sit, "fora");
  assert.equal(A.classificaVig("Turbidez (uT)", "5,0").sit, "dentro");
  assert.equal(A.classificaVig("pH", "9,5").sit, "fora");
  assert.equal(A.classificaVig("Cor Aparente (uH)", "3").tipo, null);
  const vig = [
    { ibge: "520110", ano: 2024, mes: 3, forma: "S520110000001", parametro: "Escherichia coli", resultado: "PRESENTE" },
    { ibge: "520110", ano: 2024, mes: 8, forma: "S520110000001", parametro: "Escherichia coli", resultado: "AUSENTE" },
    { ibge: "520870", ano: 2024, mes: 8, forma: "S520870000002", parametro: "Turbidez (uT)", resultado: "" },
  ];
  const v = A.agregaVigilancia([{ dados: vig }], {}, "regiao", ctx);
  assert.deepEqual(v.total.ecoli, { amostras: 2, fora: 1, avaliadas: 2 });
  assert.equal(v.total.turbidez.avaliadas, 0);
  assert.equal(v.unidades.get("Leste").tipos.ecoli.fora, 1);
  assert.equal(A.agregaVigilancia([{ dados: vig }], { semestre: 2 }, "saneago", ctx).total.ecoli.amostras, 1);
});

test("hierarquia: por código do sistema e por município", () => {
  const r = A.lerHierarquia([
    { "Código SISAGUA do sistema": "S520110000001", Distrito: "D1", Regional: "R-Leste", "Superintendência": "SUP-1" },
    { Município: "Goiânia", Distrito: "D-Goiânia", Regional: "R-Centro" },
    { Município: "Cidade Inexistente", Distrito: "D9" },
  ], ctx);
  assert.equal(r.ok, true);
  assert.deepEqual(r.hierarquia.S520110000001, { distrito: "D1", regional: "R-Leste", superintendencia: "SUP-1" });
  assert.equal(r.hierarquia.S520870000002.distrito, "D-Goiânia");
  assert.equal(r.problemas.length, 1);
  assert.equal(A.lerHierarquia([{ Nome: "x" }], ctx).ok, false);
});

test("hierarquia: o modelo baixado do site é lido nas colunas certas", () => {
  const linha = { "Código do sistema": "S520110000001", Sistema: "ETA A", Tipo: "SAA", "Código IBGE": "520110", Município: "ANAPOLIS", "Região (microrregião)": "Leste",
    "Escritório regional (SISAGUA)": "GRS ANAPOLIS", "Superintendência": "SUP-1", Regional: "REG-1", Distrito: "D1" };
  const r = A.lerHierarquia([linha], ctx);
  assert.equal(r.colunas.regional, "Regional");
  assert.equal(r.colunas.municipio, "Município");
  assert.deepEqual(r.hierarquia.S520110000001, { superintendencia: "SUP-1", regional: "REG-1", distrito: "D1" });
});

test("revisão: 2,4-diclorofenol não é agrotóxico; 2,4-D é", () => {
  assert.equal(A.agrotoxico("2, 4 Diclorofenol"), null);
  assert.equal(A.agrotoxico("2,4 D + 2,4,5 T").classe, "Herbicida");
  assert.equal(A.agrotoxico("2,4-D").classe, "Herbicida");
});

test("revisão: o município é o do cadastro do sistema; município×unidade separa sistemas de unidades diferentes", () => {
  // registro lançado em outro município (520110) de um sistema cadastrado em 520870
  const outro = { __c: c, __v: [["520110", 2024, 1, "2024-02-01", "S520870000002", "SAÍDA DO TRATAMENTO", "Parâmetros Organolépticos", "Ferro", "mg/L", 0.3, 0.6]] };
  const r = A.agrega([{ dados: outro, origem: "SISAGUA" }], { pontos: "tratada", foco: [{ nivel: "municipio", chave: "520870" }] }, "sistema", ctx);
  assert.equal(r.total.registros, 1);
  assert.equal(r.sistemas.get("S520870000002").ibge, "520870");
  const e = A.agrega([{ dados: pacote, origem: "SISAGUA" }], { pontos: "todos" }, "escritorio", ctx);
  assert.equal(e.munUnidades.get("520110|GRS ANAPOLIS").est.registros, 3);
});

test("revisão: código fora do cadastro vira problema, não sistema aplicado", () => {
  const r = A.lerHierarquia([{ "Código do sistema": "S999999999999", Distrito: "D" }, { "Código do sistema": "S520110000001", Distrito: "D1" }], ctx);
  assert.equal(r.sistemas, 1); assert.equal(r.problemas.length, 1);
});

test("tabela de parâmetros de um sistema: VMP mais recente, contagens, maior e último resultado", () => {
  const ctx = { sistemas: new Map([["S1", { codigo: "S1", ibge: "520010" }], ["S2", { codigo: "S2", ibge: "520010" }]]), municipios: new Map(), msb: {}, hierarquia: {} };
  const reg = (o) => ({ forma: "S1", ibge: "520010", ano: 2024, semestre: 1, ponto: "SAÍDA DO TRATAMENTO", grupo: "Inorgânicos", unidade: "mg/L", ...o });
  const dados = [
    reg({ parametro: "Nitrato (como N)", resultado: 5, vmp: 10, data: "2023-03-01" }),
    reg({ parametro: "Nitrato (como N)", resultado: 12, vmp: 10, data: "2024-03-01" }),
    reg({ parametro: "Nitrato (como N)", resultado: -1, vmp: 10, data: "2024-09-01" }),
    reg({ parametro: "Arsênio", resultado: 0.001, vmp: 0.05, data: "2020-01-01" }),
    reg({ parametro: "Arsênio", resultado: 0.002, vmp: 0.01, data: "2024-01-01" }),
    reg({ parametro: "Arsênio", resultado: 9, vmp: 0.01, data: "2024-02-01", forma: "S2" }), // outro sistema: fora
    reg({ parametro: "Nitrato (como N)", resultado: 50, vmp: 10, data: "2024-03-01", ponto: "PONTO DE CAPTAÇÃO" }), // captação: fora com "tratada"
  ];
  const l = A.tabelaParametros([{ dados, origem: "SISAGUA" }], { pontos: "tratada", foco: [{ nivel: "sistema", chave: "S1" }] }, ctx);
  assert.deepEqual(l.map((p) => p.nome), ["Nitrato (como N)", "Arsênio"]); // acima do VMP primeiro
  const [n, as] = l;
  assert.equal(n.avaliados, 3); assert.equal(n.fora, 1); assert.equal(n.abaixoLD, 1);
  assert.equal(n.max.resultado, 12); assert.equal(n.ultimo.aval, "abaixoLD"); assert.equal(n.ultimo.data, "2024-09-01");
  assert.equal(as.vmp, 0.01); assert.equal(as.fora, 0); assert.equal(as.avaliados, 2); assert.equal(as.taxa, 0);
});

// ---------- bacias (UPGRHs) e seletores em cascata ----------
const ctxBacia = (modo) => ({
  sistemas: new Map([["S1", { codigo: "S1", ibge: "520010" }], ["S2", { codigo: "S2", ibge: "520010" }], ["S3", { codigo: "S3", ibge: "520020" }]]),
  municipios: new Map([["520010", "Alfa"], ["520020", "Beta"]]), msb: { 520010: "Centro", 520020: "Oeste" }, hierarquia: {},
  bacias: { nomes: { MP: "Rio Meia Ponte", TB: "Rio dos Bois" }, municipios: { 520010: { sede: "MP", toca: [["MP", 70], ["TB", 30]] }, 520020: { sede: "TB", toca: [["TB", 100]] } },
    sistemas: { S1: { bacias: ["TB", "MP"] } } },
  baciaModo: modo,
});

test("bacia: pela captação, pela sede ou pelo território do município", () => {
  const cap = ctxBacia("captacao");
  assert.deepEqual(A.unidades("bacia", "S1", null, cap).map((x) => x[0]), ["TB", "MP"]); // captação em duas bacias
  assert.deepEqual(A.unidades("bacia", "S2", null, cap).map((x) => x[0]), ["MP"]); // sem ponto: sede do município
  assert.equal(A.unidade("bacia", "S1", null, cap)[1], "Bacia Rio dos Bois");
  assert.deepEqual(A.unidades("bacia", "S1", null, ctxBacia("sede")).map((x) => x[0]), ["MP"]);
  assert.deepEqual(A.unidades("bacia", "S2", null, ctxBacia("toca")).map((x) => x[0]), ["MP", "TB"]);
  assert.ok(!A.niveisDisponiveis({ hierarquia: {} }).some((n) => n.id === "bacia")); // sem os arquivos, o nível some
  assert.ok(A.niveisDisponiveis(cap).some((n) => n.id === "bacia"));
});

test("bacia: o foco vale para qualquer bacia do sistema e a agregação conta em cada uma", () => {
  const ctx = ctxBacia("captacao");
  assert.ok(A.noFoco([{ nivel: "bacia", chave: "MP" }], "S1", "520010", ctx));
  assert.ok(!A.noFoco([{ nivel: "bacia", chave: "MP" }], "S3", "520020", ctx));
  const reg = (forma, ibge, resultado) => ({ forma, ibge, ano: 2024, semestre: 1, ponto: "SAÍDA DO TRATAMENTO", parametro: "Nitrato", grupo: "Inorgânicos", resultado, vmp: 10 });
  const dados = [reg("S1", "520010", 12), reg("S2", "520010", 1), reg("S3", "520020", 1)];
  const r = A.agrega([{ dados, origem: "SISAGUA" }], { pontos: "tratada" }, "bacia", ctx);
  assert.equal(r.total.avaliados, 3);
  assert.equal(r.unidades.get("MP").est.avaliados, 2); // S1 e S2
  assert.equal(r.unidades.get("TB").est.avaliados, 2); // S1 e S3
  assert.equal(r.unidades.get("TB").est.fora, 1);
  assert.equal(r.foras[0].unidadeNome, "Bacia Rio dos Bois / Bacia Rio Meia Ponte");
  const so = A.agrega([{ dados, origem: "SISAGUA" }], { pontos: "tratada", foco: [{ nivel: "bacia", chave: "MP" }] }, "sistema", ctx);
  assert.deepEqual([...so.sistemas.keys()].sort(), ["S1", "S2"]);
});

test("cascata: cada seletor lista só o que está dentro das escolhas anteriores", () => {
  const ctx = ctxBacia("captacao"), sist = [...ctx.sistemas.values()];
  const livre = A.cascata(["bacia", "regiao", "municipio"], {}, sist, ctx);
  assert.deepEqual(livre.opcoes.bacia.map((x) => x[0]), ["TB", "MP"].sort((a, b) => ctx.bacias.nomes[a].localeCompare(ctx.bacias.nomes[b])));
  assert.equal(livre.opcoes.municipio.length, 2);
  assert.deepEqual(livre.foco, []);
  const meia = A.cascata(["bacia", "regiao", "municipio"], { bacia: "MP" }, sist, ctx);
  assert.deepEqual(meia.opcoes.regiao.map((x) => x[0]), ["Centro"]);
  assert.deepEqual(meia.opcoes.municipio.map((x) => x[1]), ["Alfa"]);
  assert.deepEqual(meia.foco, [{ nivel: "bacia", chave: "MP", nome: "Bacia Rio Meia Ponte" }]);
  // escolha que deixou de caber (Beta não está na Meia Ponte) sai do recorte
  const fora = A.cascata(["bacia", "regiao", "municipio"], { bacia: "MP", municipio: "520020" }, sist, ctx);
  assert.deepEqual(fora.escolhas, { bacia: "MP" });
  assert.deepEqual(fora.sistemas.map((s) => s.codigo), ["S1", "S2"]);
});
