// Recorte da Saneago para a área site/saneago: junta os municípios baixados por atualizar.mjs e grava
//   site/dados/saneago-sistemas.json   sistemas da Saneago (cadastro por ano, ETAs, escritório regional)
//   site/dados/saneago-semestral.json  controle semestral desses sistemas, todos os anos
//   site/dados/saneago-vigilancia.json vigilância desses sistemas
// Roda depois de atualizar.mjs e antes de criptografar.mjs. Município que ficou com o arquivo cifrado da
// semana anterior (.bin) é aberto com SENHA_SITE.
// Uso: node scripts/saneago.mjs
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chaveDaSenha, decifra } from "./cofre.mjs";

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dados = path.join(raiz, "site", "dados");
const CHAVE = process.env.SENHA_SITE ? chaveDaSenha(process.env.SENHA_SITE) : null;
export const eSaneago = (s) => /SANEAGO|SANEAMENTO DE GOI/i.test(s || "");

// Como empacota() de sisagua.mjs, mas com a união das colunas (municípios da semana anterior podem ter menos colunas).
export function empacota(lista) {
  const c = [...new Set(lista.flatMap((o) => Object.keys(o)))];
  return { __c: c, __v: lista.map((o) => c.map((k) => o[k] ?? null)) };
}
const desempacota = (o) => (o && o.__c && o.__v ? o.__v.map((l) => Object.fromEntries(o.__c.map((c, i) => [c, l[i]]))) : o || []);

// Cadastro de Goiás → sistemas da Saneago (SAA e SAC), com a população e o tipo de manancial de cada ano
// ("superficial" se tem alguma captação superficial, senão "subterraneo"; a frequência dos subprodutos depende disso).
// Um sistema que atende vários municípios tem uma linha por município em cada ano (o de Goiânia atende também
// Aparecida, Trindade e Senador Canedo): a população do ano é a soma delas, e o município do sistema é o do código
// (S + IBGE de 6 dígitos + sequência) quando ele está entre os atendidos; senão, o de maior população no último ano.
export function sistemasDoCadastro(populacao, tratamento) {
  const sist = new Map(), popMun = new Map(); // popMun: forma → Map ano → Map ibge → população
  for (const r of populacao) {
    if (!eSaneago(r.instituicao) || !/^(SAA|SAC)$/.test(r.tipo || "") || !r.forma) continue;
    const s = sist.get(r.forma) || { codigo: r.forma, nome: r.nome, tipo: r.tipo, ibge: r.ibge, anos: {}, etas: [], escritorios: [] };
    const ano = Number(r.ano);
    if (!s.ultimoNome || ano >= s.ultimoNome) { s.nome = r.nome; s.tipo = r.tipo; s.ultimoNome = ano; }
    const pm = popMun.get(r.forma) || popMun.set(r.forma, new Map()).get(r.forma);
    const pa = pm.get(ano) || pm.set(ano, new Map()).get(ano);
    pa.set(r.ibge, (pa.get(r.ibge) || 0) + (Number(r.pop) || 0));
    s.anos[ano] = (s.anos[ano] || 0) + (Number(r.pop) || 0);
    if (r.capt_superficial === "S") (s.manancial ||= {})[ano] = "superficial";
    else if (r.capt_subterranea === "S" && !s.manancial?.[ano]) (s.manancial ||= {})[ano] = "subterraneo";
    sist.set(r.forma, s);
  }
  for (const r of tratamento) {
    const s = sist.get(r.forma);
    if (s && r.eta && !s.etas.includes(r.eta)) s.etas.push(r.eta);
  }
  for (const s of sist.values()) {
    const pa = popMun.get(s.codigo).get(s.ultimoNome), doCodigo = s.codigo.slice(1, 7);
    s.ibge = pa.has(doCodigo) ? doCodigo : [...pa].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    if (pa.size > 1) s.atende = [...pa.keys()].sort();
    delete s.ultimoNome;
  }
  return sist;
}

async function lerMunicipio(arquivo) {
  const bytes = await readFile(path.join(dados, arquivo));
  if (arquivo.endsWith(".bin")) {
    if (!CHAVE) return null;
    return decifra(CHAVE, bytes);
  }
  return JSON.parse(bytes.toString("utf8"));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const cad = async (n) => JSON.parse(await readFile(path.join(raiz, "cadastro", n), "utf8"));
  const sist = sistemasDoCadastro(await cad("populacao-go.json"), await cad("tratamento-go.json"));
  const arquivos = (await readdir(dados)).filter((f) => /^\d{6}\.(json|bin)$/.test(f));
  const municipios = [], semestral = [], vigilancia = [], semLeitura = [];
  for (const f of arquivos.sort()) {
    const d = await lerMunicipio(f);
    if (!d) { semLeitura.push(f); continue; }
    const ibge = f.slice(0, 6);
    let tem = false;
    for (const r of desempacota(d.semestral)) {
      // sistema da Saneago pelo cadastro ou pela instituição gravada no próprio registro
      if (!sist.has(r.forma) && !eSaneago(r.inst)) continue;
      if (!sist.has(r.forma)) sist.set(r.forma, { codigo: r.forma, nome: d.formas?.[r.forma]?.nome || r.forma, tipo: d.formas?.[r.forma]?.tipo || "", ibge, anos: {}, etas: [], escritorios: [], soNoSemestral: true });
      const s = sist.get(r.forma);
      if (r.escritorio && !s.escritorios.includes(r.escritorio)) s.escritorios.push(r.escritorio);
      if (r.eta && !s.etas.includes(r.eta)) s.etas.push(r.eta);
      const { inst, ...resto } = r;
      semestral.push({ ibge, ...resto });
      tem = true;
    }
    for (const r of desempacota(d.vigilancia)) if (sist.has(r.forma)) { vigilancia.push({ ibge, ...r }); tem = true; }
    if (tem || [...sist.values()].some((s) => s.ibge === ibge)) municipios.push({ ibge, nome: d.municipio || ibge, baixadoEm: d.baixadoEm || null });
  }
  const agora = new Date().toISOString();
  const lista = [...sist.values()].sort((a, b) => a.ibge.localeCompare(b.ibge) || a.codigo.localeCompare(b.codigo));
  await writeFile(path.join(dados, "saneago-sistemas.json"), JSON.stringify({ atualizado: agora, ultimoAnoCadastro: Math.max(...lista.flatMap((s) => Object.keys(s.anos).map(Number))), municipios, sistemas: lista }));
  await writeFile(path.join(dados, "saneago-semestral.json"), JSON.stringify({ atualizado: agora, registros: empacota(semestral) }));
  await writeFile(path.join(dados, "saneago-vigilancia.json"), JSON.stringify({ atualizado: agora, registros: empacota(vigilancia) }));
  console.log(`Saneago: ${lista.length} sistemas em ${municipios.length} municípios; semestral ${semestral.length} registros; vigilância ${vigilancia.length}.`);
  if (semLeitura.length) console.log(`Sem leitura (cifrados, falta SENHA_SITE): ${semLeitura.join(", ")}`);
}
