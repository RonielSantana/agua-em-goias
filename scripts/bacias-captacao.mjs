// Bacia (UPGRH) de cada sistema da Saneago pelo ponto de captação do SISAGUA: grava site/saneago/geo/bacias-sistemas.json.
// Lê site/saneago/geo/bacias.json (de scripts/bacias-geo.py) e site/dados/saneago-sistemas.json (de scripts/saneago.mjs)
// e baixa da API do SISAGUA os pontos de captação dos municípios com sistema da Saneago (latitude e longitude).
// Regras (pedido de 2026-12-09):
//   - o ponto vale se ficar a até 20 km do município do sistema (coordenada trocada ou muito longe é descartada);
//     coordenada redonda (latitude e longitude inteiras, ex.: -16 e -50) é preenchimento e também sai;
//   - o ponto dentro de uma bacia fica com ela; fora de todas (borda do estado), com a mais próxima até 20 km;
//   - o sistema fica com as bacias dos seus pontos (do ano mais recente com coordenada); a principal é a mais comum;
//   - sem ponto válido, o site usa a bacia da sede do município (marcado como aproximado).
// As coordenadas não são gravadas: só a bacia. Uso: node scripts/bacias-captacao.mjs
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { baixarTudo, Prazo } from "./sisagua.mjs";

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAIO_KM = 20;
const ler = async (p) => JSON.parse(await readFile(path.join(raiz, p), "utf8"));
const bacias = await ler("site/saneago/geo/bacias.json");
const malha = await ler("site/saneago/geo/go-municipios.json");
const { sistemas } = await ler("site/dados/saneago-sistemas.json");

// ---------- geometria em km (projeção equiretangular local; basta para distâncias de dezenas de km) ----------
const KM = 111.32;
const anel = (r) => r.map(([x, y]) => [x, y]);
const poligonos = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map((p) => p.map(anel));
function dentroAnel(x, y, r) {
  let d = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}
const dentro = (x, y, polis) => polis.some((p) => dentroAnel(x, y, p[0]) && !p.slice(1).some((b) => dentroAnel(x, y, b)));
function distKm(x, y, polis) {
  if (dentro(x, y, polis)) return 0;
  const c = Math.cos((y * Math.PI) / 180);
  let melhor = Infinity;
  for (const p of polis) for (const r of p) for (let i = 1; i < r.length; i++) {
    const ax = (r[i - 1][0] - x) * c, ay = r[i - 1][1] - y, bx = (r[i][0] - x) * c, by = r[i][1] - y;
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    melhor = Math.min(melhor, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return melhor * KM;
}
const formas = bacias.geo.features.map((f) => ({ id: f.properties.id, polis: poligonos(f.geometry) }));
const municipio = new Map(malha.features.map((f) => [f.properties.ibge, poligonos(f.geometry)]));
function baciaDoPonto(x, y) {
  const d = formas.find((b) => dentro(x, y, b.polis));
  if (d) return { id: d.id, proxima: false };
  const perto = formas.map((b) => ({ id: b.id, km: distKm(x, y, b.polis) })).sort((a, b) => a.km - b.km)[0];
  return perto.km <= RAIO_KM ? { id: perto.id, proxima: true } : null;
}
const num = (s) => (s == null || s === "" ? NaN : Number(String(s).replace(",", ".")));

// ---------- pontos de captação dos municípios com sistema da Saneago ----------
const nossos = new Set(sistemas.map((s) => s.codigo));
const ibges = [...new Set(sistemas.map((s) => s.ibge))].sort();
const pontos = new Map(); // codigo → [{ano, x, y}]
let feitos = 0, falhas = 0;
// PONTOS_CACHE=<arquivo fora do repositório>: guarda os pontos baixados para repetir a análise sem a API
const CACHE = process.env.PONTOS_CACHE;
if (CACHE && existsSync(CACHE)) for (const [k, v] of JSON.parse(await readFile(CACHE, "utf8"))) pontos.set(k, v);
const fila = pontos.size ? [] : [...ibges];
await Promise.all(Array.from({ length: 3 }, async () => {
  while (fila.length) {
    const ib = fila.shift();
    try {
      const falhou = [];
      const linhas = await baixarTudo("pontos-de-captacao", `?codigo_ibge=${ib}`, falhou, new Prazo(5 * 60 * 1000));
      if (falhou.length) throw new Error(`página(s) sem resposta: ${falhou.join("; ")}`); // município pela metade não vale
      for (const r of linhas) {
        if (!nossos.has(r.codigo_forma_de_abastecimento)) continue;
        let y = num(r.latitude), x = num(r.longitude);
        if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) continue;
        if (x > -30 && y < -30) [x, y] = [y, x]; // latitude e longitude trocadas
        (pontos.get(r.codigo_forma_de_abastecimento) || pontos.set(r.codigo_forma_de_abastecimento, []).get(r.codigo_forma_de_abastecimento))
          .push({ ano: Number(r.ano_de_referencia) || 0, x, y }); // sem ano conta como o mais antigo
      }
    } catch (e) { falhas++; console.log(`  ${ib}: ${e.message}`); }
    if (++feitos % 25 === 0) console.log(`… ${feitos}/${ibges.length} municípios`);
  }
}));

if (CACHE && !existsSync(CACHE) && falhas === 0) await writeFile(CACHE, JSON.stringify([...pontos])); // cache só completo

// ---------- bacia de cada sistema ----------
const saida = {}, conta = { captacao: 0, proxima: 0, semPonto: 0, longe: 0 };
for (const s of sistemas) {
  // sinal esquecido: Goiás fica entre 45° e 54° O e entre 12° e 19° S (vale também para o cache)
  const ps = (pontos.get(s.codigo) || []).map((p) => ({ ...p, x: p.x > 40 && p.x < 60 ? -p.x : p.x, y: p.y > 10 && p.y < 20 ? -p.y : p.y }));
  const mun = municipio.get(s.ibge);
  const redonda = (p) => Number.isInteger(p.x) && Number.isInteger(p.y);
  const validos = ps.filter((p) => !redonda(p) && (!mun || distKm(p.x, p.y, mun) <= RAIO_KM));
  conta.longe += ps.length - validos.length;
  if (process.env.DEPURA && ps.length > validos.length) console.log("  longe:", s.codigo, s.nome, s.ibge, [...new Set(ps.filter((p) => !validos.includes(p)).map((p) => `${p.ano} ${p.y.toFixed(3)},${p.x.toFixed(3)} ${mun ? distKm(p.x, p.y, mun).toFixed(0) : "?"} km`))].slice(0, 3).join(" | "));
  if (!validos.length) { conta.semPonto++; continue; }
  const ano = Math.max(...validos.map((p) => p.ano));
  const unicos = new Map(validos.filter((p) => p.ano === ano).map((p) => [`${p.x.toFixed(4)}|${p.y.toFixed(4)}`, p]));
  const achados = [...unicos.values()].map((p) => baciaDoPonto(p.x, p.y)).filter(Boolean);
  if (!achados.length) { conta.semPonto++; continue; }
  const n = new Map();
  for (const a of achados) n.set(a.id, (n.get(a.id) || 0) + 1);
  const lista = [...n.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const proxima = achados.every((a) => a.proxima);
  proxima ? conta.proxima++ : conta.captacao++;
  saida[s.codigo] = { bacias: lista, ano, pontos: unicos.size, ...(proxima ? { proxima: true } : {}) };
}
await writeFile(path.join(raiz, "site/saneago/geo/bacias-sistemas.json"), JSON.stringify({
  fonte: "Pontos de captação do SISAGUA (API de dados abertos), ano mais recente com coordenada; bacias de site/saneago/geo/bacias.json",
  atualizado: new Date().toISOString(), raioKm: RAIO_KM, sistemas: saida,
}));
console.log(`${sistemas.length} sistemas: ${conta.captacao} pela captação, ${conta.proxima} pela bacia mais próxima (até ${RAIO_KM} km), ` +
  `${conta.semPonto} sem ponto válido (ficam com a bacia da sede); ${conta.longe} ponto(s) a mais de ${RAIO_KM} km do município descartados; ` +
  `${falhas} município(s) sem resposta da API.`);
if (falhas > ibges.length * 0.2) { console.log("Muitos municípios sem resposta: arquivo gravado, mas rode de novo."); process.exitCode = 1; }
