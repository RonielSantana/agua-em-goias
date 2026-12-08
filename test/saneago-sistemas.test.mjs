// Testes do recorte da Saneago (scripts/saneago.mjs): sistemas a partir do cadastro de Goiás. Uso: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sistemasDoCadastro } from "../scripts/saneago.mjs";

const linha = (forma, ano, ibge, pop, extra = {}) => ({ forma, ano, ibge, pop, nome: "X", tipo: "SAA", instituicao: "SANEAGO", capt_superficial: "S", capt_subterranea: "N", ...extra });

test("sistema que atende vários municípios: população somada e município do código", () => {
  const s = sistemasDoCadastro([
    linha("S520870000002", 2025, "520140", 295092), linha("S520870000002", 2025, "520870", 1479139),
    linha("S520870000002", 2025, "522140", 35575), linha("S520870000002", 2024, "520870", 1196664),
  ], []).get("S520870000002");
  assert.equal(s.ibge, "520870"); // não o último da lista (Trindade)
  assert.equal(s.anos[2025], 295092 + 1479139 + 35575);
  assert.deepEqual(s.atende, ["520140", "520870", "522140"]);
});

test("sem o município do código entre os atendidos, vale o de maior população no último ano", () => {
  const s = sistemasDoCadastro([linha("S522185000016", 2025, "521250", 10), linha("S522185000016", 2025, "522000", 900), linha("S522185000016", 2024, "521250", 5000)], []);
  assert.equal(s.get("S522185000016").ibge, "522000");
  const um = sistemasDoCadastro([linha("S520005000001", 2025, "520005", 100)], []).get("S520005000001");
  assert.equal(um.ibge, "520005"); assert.equal(um.atende, undefined);
});

test("cadastro real: cada sistema fica no município do próprio código sempre que o atende", () => {
  const ler = (n) => JSON.parse(readFileSync(new URL(`../cadastro/${n}`, import.meta.url), "utf8"));
  const pop = ler("populacao-go.json"), sist = sistemasDoCadastro(pop, ler("tratamento-go.json"));
  assert.equal(sist.get("S520870000002").ibge, "520870"); // Goiânia
  assert.equal(sist.get("S520080000001").ibge, "520080"); // Alvorada do Norte
  for (const s of sist.values()) {
    const ultimo = Math.max(...Object.keys(s.anos).map(Number));
    const atendidos = new Set(pop.filter((r) => r.forma === s.codigo && Number(r.ano) === ultimo).map((r) => r.ibge));
    if (atendidos.has(s.codigo.slice(1, 7))) assert.equal(s.ibge, s.codigo.slice(1, 7), s.codigo);
    else assert.ok(atendidos.has(s.ibge), s.codigo);
  }
});
