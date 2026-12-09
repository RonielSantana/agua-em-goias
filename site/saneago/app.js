// Área Saneago: lacunas do controle semestral e banco de complemento.
// Dados: ../dados/saneago-*.bin (cifrados com a senha do site) ou ../dados/saneago-*.json (rodando no PC).
"use strict";
const M = window.Motor;
const BASE = "../dados/";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString("pt-BR"));
const pct = (x, d = 0) => (x == null || isNaN(x) ? "—" : (x * 100).toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d }) + "%");
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const guarda = {
  ler(k, p = null) { try { const v = localStorage.getItem("sisagua-" + k); return v == null ? p : JSON.parse(v); } catch { return p; } },
  por(k, v) { try { localStorage.setItem("sisagua-" + k, JSON.stringify(v)); } catch {} },
};

// ---------------- senha (mesmo esquema do painel; ver scripts/cofre.mjs) ----------------
const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64e = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const Cofre = {
  chave: null, params: null, protegido: false,
  async inicia() {
    const r = await fetch(BASE + "chave.json", { cache: "no-cache" }).catch(() => null);
    this.protegido = !!(r && r.ok);
    if (this.protegido) this.params = await r.json();
    return this.protegido;
  },
  async abre(bytes) {
    const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, this.chave, bytes.slice(12));
    return JSON.parse(await new Response(new Blob([claro]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  },
  async confere() { try { return (await this.abre(b64d(this.params.verificador))) === "SISAGUA-OK"; } catch { return false; } },
  async guardada() {
    let b = null;
    try { b = sessionStorage.getItem("sisagua-chave") || localStorage.getItem("sisagua-chave"); } catch {}
    if (!b) return false;
    this.chave = await crypto.subtle.importKey("raw", b64d(b), "AES-GCM", false, ["decrypt"]);
    if (await this.confere()) return true;
    this.esquece(); return false;
  },
  async entra(senha, lembrar) {
    const p = this.params;
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveKey"]);
    this.chave = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64d(p.sal), iterations: p.iteracoes, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
    if (!(await this.confere())) { this.chave = null; return false; }
    try { (lembrar ? localStorage : sessionStorage).setItem("sisagua-chave", b64e(await crypto.subtle.exportKey("raw", this.chave))); } catch {}
    return true;
  },
  esquece() { this.chave = null; try { sessionStorage.removeItem("sisagua-chave"); localStorage.removeItem("sisagua-chave"); } catch {} },
  async busca(nome) {
    if (!this.protegido) {
      const r = await fetch(`${BASE}${nome}.json`, { cache: "no-cache" });
      if (!r.ok) throw new Error(`${nome}: HTTP ${r.status}`);
      return r.json();
    }
    const r = await fetch(`${BASE}${nome}.bin`, { cache: "no-cache" });
    if (!r.ok) throw new Error(r.status === 404 ? `${nome} ainda não foi publicado (rode o workflow)` : `${nome}: HTTP ${r.status}`);
    return this.abre(new Uint8Array(await r.arrayBuffer()));
  },
};
function pedeSenha() {
  $("acesso").hidden = false;
  setTimeout(() => $("acesso-senha").focus(), 50);
  return new Promise((pronto) => {
    $("acesso-form").onsubmit = async (e) => {
      e.preventDefault();
      const b = $("acesso-entrar");
      b.disabled = true; $("acesso-erro").hidden = true; b.textContent = "Conferindo…";
      let ok = false;
      try { ok = await Cofre.entra($("acesso-senha").value, $("acesso-lembrar").checked); } catch {}
      b.disabled = false; b.textContent = "Entrar";
      if (!ok) { $("acesso-erro").hidden = false; $("acesso-senha").select(); return; }
      $("acesso-senha").value = ""; $("acesso").hidden = true;
      pronto();
    };
  });
}

// ---------------- banco de complemento no navegador (IndexedDB) ----------------
const Local = {
  db: null,
  async abre() {
    if (this.db) return this.db;
    this.db = await new Promise((ok, erro) => {
      const r = indexedDB.open("saneago-semestral", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("banco");
      r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error);
    });
    return this.db;
  },
  async ler() {
    const db = await this.abre();
    return new Promise((ok, erro) => { const r = db.transaction("banco").objectStore("banco").get("atual"); r.onsuccess = () => ok(r.result || null); r.onerror = () => erro(r.error); });
  },
  async grava(banco) {
    const db = await this.abre();
    return new Promise((ok, erro) => { const t = db.transaction("banco", "readwrite"); t.objectStore("banco").put(banco, "atual"); t.oncomplete = () => ok(); t.onerror = () => erro(t.error); });
  },
};

// ---------------- estado ----------------
const E = {
  hoje: new Date(), ultimo: null, sistemas: [], municipios: new Map(), ultimoAnoCadastro: 0, atualizado: null,
  presSisagua: new Map(), banco: M.novoBanco(), comp: { valem: [], jaNoSisagua: [] }, pres: new Map(), presComp: new Map(),
  janela: guarda.ler("saneago-janela", "10"), agrupar: "municipio", mostrar: "todos", tipo: "", busca: "",
  fechados: new Set(), linhas: [],
  semestral: null, msb: {}, cob10: null, bacias: null, baciaModo: "captacao",
};
// Contexto para a análise (analise.js): sistemas, municípios, microrregiões e hierarquia importada.
function contexto() {
  if (!E.ctx) E.ctx = { sistemas: new Map(E.sistemas.map((s) => [s.codigo, s])), municipios: E.municipios, msb: E.msb, hierarquia: {} };
  E.ctx.hierarquia = E.banco.hierarquia || {};
  E.ctx.bacias = E.bacias; E.ctx.baciaModo = E.baciaModo;
  return E.ctx;
}
// Bacias (UPGRHs): limites, bacia de cada município (geo/bacias.json) e de cada sistema pela captação
// (geo/bacias-sistemas.json). Sem os arquivos, o nível Bacia some.
async function carregaBacias() {
  try {
    const [b, s] = await Promise.all(["geo/bacias.json", "geo/bacias-sistemas.json"].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); })));
    E.bacias = { nomes: Object.fromEntries(b.bacias.map((x) => [x.id, x.nome])), lista: b.bacias, municipios: b.municipios, sistemas: s.sistemas, geo: b.geo, raioKm: s.raioKm };
  } catch (e) { console.error(e); E.bacias = null; }
}

// ---------- seletores em cascata (BI e relatório) ----------
// Bacia, Microrregião, Superintendência, Regional, Distrito, Escritório e Município: cada um começa em "Todas/Todos"
// e lista só o que fica dentro das escolhas anteriores (Analise.cascata). Níveis da hierarquia só com ela importada.
const CASCATA = [["bacia", "Bacia (UPGRH)", "Todas"], ["regiao", "Microrregião", "Todas"], ["superintendencia", "Superintendência", "Todas"],
  ["regional", "Regional", "Todas"], ["distrito", "Distrito", "Todos"], ["escritorio", "Escritório (SISAGUA)", "Todos"], ["municipio", "Município", "Todos"]];
const NIVEIS_CASCATA = new Set(CASCATA.map((x) => x[0]));
function cascataNiveis() {
  const ok = new Set(Analise.niveisDisponiveis(contexto()).map((n) => n.id));
  return CASCATA.filter(([id]) => ok.has(id)).map(([id]) => id);
}
// Desenha os seletores em #id e devolve o resultado de Analise.cascata (opções, escolhas válidas, foco, sistemas).
function desenhaCascata(id, escolhas, sistemas) {
  const ctx = contexto(), niveis = cascataNiveis(), c = Analise.cascata(niveis, escolhas, sistemas, ctx);
  const html = niveis.map((nv) => {
    const [, rot, todas] = CASCATA.find((x) => x[0] === nv), ops = c.opcoes[nv];
    const sel = `<label class="campo"><span>${rot}</span><select data-nivel="${nv}"><option value="">${todas} (${fmt(ops.length)})</option>${ops.map(([k, n]) => `<option value="${esc(k)}"${c.escolhas[nv] === k ? " selected" : ""}>${esc(nv === "bacia" ? n.replace(/^Bacia /, "") : n)}</option>`).join("")}</select></label>`;
    if (nv !== "bacia") return sel;
    return sel + `<label class="campo"><span>Bacia definida pela</span><select data-modo title="Captação: a bacia dos pontos de captação de cada sistema (sem ponto válido, a da sede). Sede: a bacia em que fica a sede do município. Território: todas as bacias em que o município tem área (um município pode contar em mais de uma).">${Analise.MODOS_BACIA.map(([v, t]) => `<option value="${v}"${E.baciaModo === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
  }).join("");
  const ativo = document.activeElement, dentro = ativo && $(id).contains(ativo) ? (ativo.dataset.nivel ? `[data-nivel="${ativo.dataset.nivel}"]` : ativo.matches("[data-modo]") ? "[data-modo]" : null) : null;
  $(id).innerHTML = html;
  $(id).hidden = !niveis.length;
  if (dentro) $(id).querySelector(`select${dentro}`)?.focus();
  return c;
}
// Cobertura de 10 anos de cada sistema (para o BI), refeita quando o banco muda.
function cobertura10() {
  if (!E.cob10) { const s10 = M.janela(E.ultimo, 20); E.cob10 = new Map(E.sistemas.map((s) => [s.codigo, M.cobertura(s, s10, E.pres, E.ultimoAnoCadastro, E.ultimo)])); }
  return E.cob10;
}

function semestresDaJanela() {
  if (E.janela === "5") return M.janela(E.ultimo, 10);
  if (E.janela === "tudo") return M.desde(2014, E.ultimo);
  return M.janela(E.ultimo, 20);
}
const nomeMun = (ibge) => E.municipios.get(ibge) || ibge;
const escritorio = (s) => s.escritorios[0] || "(sem escritório no SISAGUA)";

function recalculaBanco() {
  E.comp = M.separaComplemento(E.banco, E.presSisagua);
  E.presComp = M.presenca(E.comp.valem, "PDF");
  E.pres = M.juntaPresenca(E.presSisagua, E.presComp);
  E.cob10 = null;
  if (window.BI) BI.sujo = true;
}

// Linhas da grade (sistemas visíveis com sua cobertura) a partir dos filtros.
function calcula() {
  const sems = semestresDaJanela(), s5 = M.janela(E.ultimo, 10), s10 = M.janela(E.ultimo, 20);
  const termo = semAcento(E.busca);
  const linhas = [];
  for (const s of E.sistemas) {
    if (E.tipo && s.tipo !== E.tipo) continue;
    const cel = sems.map((x) => ({ x, ...M.situacao(s, x, E.pres, E.ultimoAnoCadastro, E.ultimo) }));
    if (!cel.some((c) => c.exigivel || c.p)) continue; // fora do período inteiro
    const cob = M.cobertura(s, sems, E.pres, E.ultimoAnoCadastro, E.ultimo);
    if (E.mostrar === "falta" && !(cob.ausente || cob.incompleto)) continue;
    if (E.mostrar === "semdado" && cob.comDado) continue;
    const mun = nomeMun(s.ibge);
    if (termo && !semAcento(`${s.nome} ${s.codigo} ${mun} ${s.etas.join(" ")}`).includes(termo)) continue;
    linhas.push({ s, mun, cel, cob, c5: M.cobertura(s, s5, E.pres, E.ultimoAnoCadastro, E.ultimo), c10: M.cobertura(s, s10, E.pres, E.ultimoAnoCadastro, E.ultimo), anos: M.anosComDado(s.codigo, E.pres) });
  }
  const chave = (l) => (E.agrupar === "escritorio" ? escritorio(l.s) : E.agrupar === "municipio" ? l.mun : "");
  linhas.sort((a, b) => chave(a).localeCompare(chave(b), "pt-BR") || a.mun.localeCompare(b.mun, "pt-BR") || a.s.codigo.localeCompare(b.s.codigo));
  E.linhas = linhas; E.sems = sems; E.chaveGrupo = chave;
}

// ---------------- desenho: lacunas ----------------
function desenhaLacunas() {
  calcula();
  const { linhas, sems } = E;
  const t = M.soma(linhas.map((l) => l.cob));
  const semNada = linhas.filter((l) => !l.cob.comDado && l.cob.exigiveis).length;
  const periodo = `${sems[0].chave} a ${sems.at(-1).chave}`;
  $("kpis").innerHTML = [
    ["Sistemas no período", fmt(linhas.length), `${new Set(linhas.map((l) => l.s.ibge)).size} municípios`],
    ["Semestres exigíveis", fmt(t.exigiveis), periodo],
    ["Completos", pct(t.pct, 1), `${fmt(t.completo)} semestres`, "completo"],
    ["Incompletos", pct(t.exigiveis ? t.incompleto / t.exigiveis : null, 1), `${fmt(t.incompleto)} semestres`, "incompleto"],
    ["Ausentes", pct(t.exigiveis ? t.ausente / t.exigiveis : null, 1), `${fmt(t.ausente)} semestres`, "ausente"],
    ["Sem nenhum semestral", fmt(semNada), "sistemas, no período"],
  ].map(([a, b, c, k]) => `<div class="kpi ${k || ""}"><small>${a}</small><b>${b}</b><span>${c}</span></div>`).join("");
  desenhaGrafico();
  desenhaGrade();
}

function desenhaGrafico() {
  const { linhas, sems } = E;
  const cont = sems.map((x, i) => {
    const c = { completo: 0, incompleto: 0, ausente: 0 };
    for (const l of linhas) { const r = l.cel[i]; if (r.exigivel) c[r.situacao]++; }
    c.total = c.completo + c.incompleto + c.ausente;
    return c;
  });
  $("sub-grafico").textContent = `Sistemas exigíveis em cada semestre, pela situação. Último semestre exigível em ${E.hoje.toLocaleDateString("pt-BR")}: ${E.ultimo.chave}.`;
  $("legenda").innerHTML = ["completo", "incompleto", "ausente"].map((k) => `<span><i style="background:var(--s-${k})"></i>${M.SITUACOES[k]}</span>`).join("") + `<span><i style="background:var(--s-nao);box-shadow:inset 0 0 0 2px var(--s-pdf)"></i>Com dado do complemento</span>`;
  const W = 1000, H = 220, m = { t: 10, r: 10, b: 34, l: 40 };
  const max = Math.max(1, ...cont.map((c) => c.total));
  const bw = (W - m.l - m.r) / sems.length;
  const y = (v) => H - m.b - (v / max) * (H - m.t - m.b);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Situação dos semestrais por semestre">`;
  for (let k = 0; k <= 4; k++) { const v = Math.round((max * k) / 4); svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--outline-2)"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`; }
  cont.forEach((c, i) => {
    let base = 0;
    const x = m.l + i * bw + bw * 0.15, w = bw * 0.7;
    for (const k of ["completo", "incompleto", "ausente"]) {
      if (!c[k]) continue;
      svg += `<rect x="${x}" y="${y(base + c[k])}" width="${w}" height="${y(base) - y(base + c[k])}" fill="var(--s-${k})"><title>${sems[i].chave} · ${M.SITUACOES[k]}: ${c[k]} de ${c.total} (${pct(c[k] / c.total)})</title></rect>`;
      base += c[k];
    }
    svg += `<text x="${x + w / 2}" y="${H - m.b + 14}" text-anchor="middle">${sems[i].chave}</text>`;
    if (c.total) svg += `<text x="${x + w / 2}" y="${H - m.b + 27}" text-anchor="middle" style="fill:var(--s-completo)">${pct(c.completo / c.total)}</text>`;
  });
  $("grafico").innerHTML = svg + "</svg>";
}

function barra(c) {
  return c.exigiveis ? `<span class="barra-pct"><i style="width:${(c.pct * 100).toFixed(0)}%"></i></span>${pct(c.pct)}` : "—";
}
function desenhaGrade() {
  const { linhas, sems } = E;
  const cab = `<thead><tr><th class="fixa">Sistema</th><th>Tipo</th><th>População</th><th>Anos com semestral</th><th>5 anos</th><th>10 anos</th>${sems.map((x) => `<th class="sem">${x.chave}</th>`).join("")}</tr></thead>`;
  const partes = [];
  let grupoAtual = null, idx = 0;
  const grupos = new Map();
  for (const l of linhas) { const g = E.chaveGrupo(l); if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(l); }
  for (const [g, ls] of grupos) {
    if (E.agrupar !== "nenhum") {
      const cg = M.soma(ls.map((l) => l.cob)), c5 = M.soma(ls.map((l) => l.c5)), c10 = M.soma(ls.map((l) => l.c10));
      const fechado = E.fechados.has(g);
      partes.push(`<tr class="grupo" data-grupo="${esc(g)}"><td class="fixa"><span class="ms">${fechado ? "chevron_right" : "expand_more"}</span> ${esc(g)} <span class="cod">${ls.length} sistema(s) · ${fmt(cg.completo)} de ${fmt(cg.exigiveis)} semestres completos</span></td><td></td><td class="num">${fmt(ls.reduce((a, l) => a + (l.s.anos[E.ultimoAnoCadastro] || 0), 0))}</td><td></td><td>${barra(c5)}</td><td>${barra(c10)}</td>${sems.map((x, i) => {
        let ex = 0, ok = 0; for (const l of ls) { const r = l.cel[i]; if (r.exigivel) { ex++; if (r.situacao === "completo") ok++; } }
        return `<td class="c" title="${esc(g)} · ${x.chave}: ${ok} de ${ex} completos">${ex ? Math.round((ok / ex) * 100) : ""}</td>`;
      }).join("")}</tr>`);
      if (fechado) { idx += ls.length; continue; }
    }
    for (const l of ls) {
      const { s } = l;
      partes.push(`<tr><td class="fixa" title="${esc(s.nome)}">${esc(s.nome)}<span class="cod">${s.codigo} · ${esc(l.mun)}${s.etas.length ? " · ETA " + esc(s.etas.slice(0, 2).join(", ")) : ""}</span></td><td>${s.tipo}</td><td class="num">${fmt(s.anos[E.ultimoAnoCadastro] ?? null)}</td><td class="anos">${l.anos.length ? l.anos.join(" ") : "nenhum"}</td><td>${barra(l.c5)}</td><td>${barra(l.c10)}</td>${l.cel.map((c, i) => {
        const pdf = c.p && [...c.p.origens].some((o) => o !== "SISAGUA"); // PDF ou laboratório
        const cls = `q ${c.situacao}${pdf ? " pdf" : ""}${c.p && !c.exigivel ? " fora" : ""}`;
        return `<td class="c"><button class="${cls}" data-l="${idx}" data-i="${i}" title="${c.x.chave} · ${M.SITUACOES[c.situacao]}${c.faltam.length && c.situacao === "incompleto" ? " · faltam " + c.faltam.length + " grupo(s)" : ""}"></button></td>`;
      }).join("")}</tr>`);
      idx++;
    }
  }
  $("grade").innerHTML = cab + `<tbody>${partes.join("") || `<tr><td class="fixa" colspan="${6 + sems.length}">Nenhum sistema com esses filtros.</td></tr>`}</tbody>`;
  $("rodape-grade").textContent = `${fmt(linhas.length)} sistemas · dados do SISAGUA de ${E.atualizado ? new Date(E.atualizado).toLocaleDateString("pt-BR") : "—"} · ${fmt(E.comp.valem.length)} registros do complemento valendo`;
}

function abreDetalhe(l, i) {
  const c = l.cel[i], s = l.s;
  const grupos = M.GRUPOS.map((g) => {
    const tem = !!c.p?.grupos.has(g), r = c.regra.find((x) => x.grupo === g);
    if (!r) return `<li class="${tem ? "tem" : ""}">${tem ? "✓" : "–"} ${esc(g)} (não define a situação)</li>`;
    const ok = r.cumpridoEm || r.aCumprir, freq = `exigido ${M.FREQUENCIAS[r.freq]}`;
    const nota = r.tem ? freq : r.cumpridoEm ? `${freq}: veio em ${r.cumpridoEm}` : r.aCumprir ? `${freq}: ainda pode vir no ${c.x.ano}/2` : freq;
    return `<li class="${ok ? "tem" : "falta"}">${r.tem ? "✓" : ok ? "○" : "✗"} ${esc(g)} <span class="sub">(${nota})</span></li>`;
  }).join("");
  const man = M.manancialDe(s, c.x.ano);
  $("detalhe-corpo").innerHTML = `
    <h3>${esc(s.nome)}</h3>
    <p class="sub">${s.codigo} · ${s.tipo}${man ? ` · manancial ${man === "superficial" ? "superficial" : "subterrâneo"}` : ""} · ${esc(l.mun)}${s.escritorios.length ? " · " + esc(s.escritorios.join(", ")) : ""}</p>
    <p><b>${c.x.chave}</b> &nbsp;<span class="etiqueta ${c.situacao}">${M.SITUACOES[c.situacao]}</span>${c.p && !c.exigivel ? " · semestre não exigível (sistema fora do cadastro da Saneago nesse ano)" : ""}</p>
    ${c.p ? `<p>${fmt(c.p.registros)} registro(s) · origem: ${esc([...c.p.origens].join(" e "))} · pontos: ${esc([...c.p.pontos].join(", ") || "—")}</p>` : `<p>Nenhum registro deste semestre no SISAGUA nem no banco de complemento.</p>`}
    <p><b>Grupos de parâmetros</b></p><ul>${grupos}</ul>
    <p class="sub">Anos com semestral: ${l.anos.join(", ") || "nenhum"}. Cobertura: 5 anos ${pct(l.c5.pct)}, 10 anos ${pct(l.c10.pct)}.</p>`;
  $("detalhe").showModal();
}

function exportaFaltantes() {
  const linhasCsv = [["Município", "Código IBGE", "Código do sistema", "Sistema", "Tipo", "Escritório regional (SISAGUA)", "Ano", "Semestre", "Situação", "Grupos faltantes"]];
  for (const l of E.linhas) for (const c of l.cel) {
    if (!c.exigivel || c.situacao === "completo") continue;
    linhasCsv.push([l.mun, l.s.ibge, l.s.codigo, l.s.nome, l.s.tipo, l.s.escritorios.join(", "), c.x.ano, c.x.s, M.SITUACOES[c.situacao], c.faltam.join(", ")]);
  }
  baixa(new Blob([M.csv(linhasCsv)], { type: "text/csv;charset=utf-8" }), `semestrais-faltantes-saneago-${E.sems[0].chave.replace("/", "s")}-a-${E.ultimo.chave.replace("/", "s")}.csv`);
}
function baixa(blob, nome) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------------- desenho: banco ----------------
function msgBanco(texto, tipo = "") { const m = $("banco-msg"); m.hidden = !texto; m.className = "msg " + tipo; m.textContent = texto; }
function desenhaBanco() {
  const b = E.banco, { valem, jaNoSisagua } = E.comp;
  const porSem = new Map();
  for (const [lista, status] of [[valem, "vale"], [jaNoSisagua, "já no SISAGUA"]]) for (const r of lista) {
    const k = `${r.forma}|${r.ano}/${r.semestre}`;
    const a = porSem.get(k) || { forma: r.forma, sem: `${r.ano}/${r.semestre}`, n: 0, grupos: new Set(), arquivos: new Set(), status };
    a.n++; if (r.grupo) a.grupos.add(r.grupo); if (r.origem?.arquivo) a.arquivos.add(r.origem.arquivo);
    porSem.set(k, a);
  }
  const sist = new Map(E.sistemas.map((s) => [s.codigo, s]));
  $("banco-kpis").innerHTML = [
    ["Registros no banco", fmt(b.registros.length)],
    ["Semestres complementados", fmt([...porSem.values()].filter((a) => a.status === "vale").length)],
    ["Já no SISAGUA (não contam)", fmt([...porSem.values()].filter((a) => a.status !== "vale").length)],
    ["Última alteração", b.registros.length ? new Date(b.atualizado).toLocaleString("pt-BR") : "—"],
  ].map(([a, v]) => `<div class="kpi"><small>${a}</small><b>${v}</b></div>`).join("");
  const linhas = [...porSem.values()].sort((a, b) => a.forma.localeCompare(b.forma) || a.sem.localeCompare(b.sem));
  $("banco-tabela").innerHTML = `<thead><tr><th>Município</th><th>Sistema</th><th>Semestre</th><th>Registros</th><th>Grupos</th><th>Arquivos de origem</th><th>Situação</th></tr></thead><tbody>${
    linhas.map((a) => { const s = sist.get(a.forma); return `<tr><td>${esc(s ? nomeMun(s.ibge) : "")}</td><td>${esc(s?.nome || "")} <span class="cod">${a.forma}</span></td><td>${a.sem}</td><td>${fmt(a.n)}</td><td>${esc([...a.grupos].join(", "))}</td><td>${esc([...a.arquivos].join(", "))}</td><td>${a.status}</td></tr>`; }).join("")
    || `<tr><td colspan="7">O banco está vazio. Importe um arquivo .json salvo antes ou complete pela aba Completar (PDF do SISAGUA ou planilha do laboratório).</td></tr>`}</tbody>`;
  desenhaHierarquia();
  $("banco-historico").innerHTML = b.historico.slice(-20).reverse().map((h) => `<li>${new Date(h.quando).toLocaleString("pt-BR")}: ${esc(h.o)} (${fmt(h.registros)} registros novos)</li>`).join("") || "<li>Nada ainda.</li>";
}
async function importaBanco(arquivo) {
  let obj;
  try { obj = JSON.parse(await arquivo.text()); } catch { return msgBanco(`${arquivo.name} não é um JSON válido.`, "ruim"); }
  const v = M.validaBanco(obj);
  if (!v.ok) return msgBanco(`${arquivo.name}: ${v.erros.join("; ")}.`, "ruim");
  const antes = E.banco.registros.length;
  E.banco = M.mesclaBancos(E.banco, v.banco, `importado ${arquivo.name}`);
  await Local.grava(E.banco);
  recalculaBanco(); desenhaBanco();
  msgBanco(`${arquivo.name}: ${fmt(E.banco.registros.length - antes)} registros novos (de ${fmt(v.banco.registros.length)} no arquivo)${v.erros.length ? `; ${v.erros.length} ignorado(s): ${v.erros.slice(0, 3).join("; ")}` : ""}.`, v.erros.length ? "" : "bom");
}
function exportaBanco() {
  const b = { ...E.banco, exportado: new Date().toISOString() };
  baixa(new Blob([JSON.stringify(b, null, 1)], { type: "application/json" }), `banco-semestral-saneago-${new Date().toISOString().slice(0, 10)}.json`);
  msgBanco(`Arquivo gerado com ${fmt(b.registros.length)} registros. Guarde-o: da próxima vez, use "Importar banco".`, "bom");
}

// ---------------- hierarquia (superintendência, regional, distrito) ----------------
function msgHier(texto, tipo = "") { const m = $("hier-msg"); m.hidden = !texto; m.className = "msg " + tipo; m.textContent = texto; }
function desenhaHierarquia() {
  const h = E.banco.hierarquia || {}, n = Object.keys(h).length;
  const conta = (k) => new Set(Object.values(h).map((x) => x[k]).filter(Boolean)).size;
  $("hier-resumo").textContent = n
    ? `${fmt(n)} de ${fmt(E.sistemas.length)} sistemas com hierarquia: ${fmt(conta("superintendencia"))} superintendência(s), ${fmt(conta("regional"))} regional(is), ${fmt(conta("distrito"))} distrito(s). Os níveis aparecem no BI.`
    : "Nenhuma hierarquia importada. No BI, os níveis disponíveis são Saneago, região (microrregião), escritório regional do SISAGUA, município e sistema.";
}
function modeloHierarquia() {
  const h = E.banco.hierarquia || {};
  const linhas = [["Código do sistema", "Sistema", "Tipo", "Código IBGE", "Município", "Região (microrregião)", "Escritório regional (SISAGUA)", "Superintendência", "Regional", "Distrito"]];
  for (const s of [...E.sistemas].sort((a, b) => nomeMun(a.ibge).localeCompare(nomeMun(b.ibge), "pt-BR") || a.codigo.localeCompare(b.codigo)))
    linhas.push([s.codigo, s.nome, s.tipo, s.ibge, nomeMun(s.ibge), E.msb[s.ibge] || "", s.escritorios.join(", "), h[s.codigo]?.superintendencia || "", h[s.codigo]?.regional || "", h[s.codigo]?.distrito || ""]);
  baixa(new Blob([M.csv(linhas)], { type: "text/csv;charset=utf-8" }), "modelo-hierarquia-saneago.csv");
}
// CSV com ; ou , e aspas → lista de objetos pelos cabeçalhos.
function lerCsv(texto) {
  texto = texto.replace(/^\ufeff/, "");
  const sep = (texto.split("\n")[0].match(/;/g) || []).length >= (texto.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
  const linhas = [];
  let campo = "", linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c; continue; }
    if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && texto[i + 1] === "\n") i++; linha.push(campo); campo = ""; if (linha.some((x) => x !== "")) linhas.push(linha); linha = []; }
    else campo += c;
  }
  linha.push(campo); if (linha.some((x) => x !== "")) linhas.push(linha);
  const [cab, ...resto] = linhas;
  return (resto || []).map((l) => Object.fromEntries((cab || []).map((k, i) => [k.trim(), l[i] ?? ""])));
}
async function carregaXlsx() {
  if (window.XLSX) return;
  await new Promise((ok, erro) => { const sc = document.createElement("script"); sc.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; sc.onload = ok; sc.onerror = () => erro(new Error("não foi possível carregar o leitor de XLSX (sem internet?)")); document.head.append(sc); });
}
async function importaHierarquia(arquivo) {
  let linhas;
  try {
    if (/\.xlsx?$/i.test(arquivo.name)) {
      await carregaXlsx();
      const wb = XLSX.read(await arquivo.arrayBuffer(), { type: "array" });
      linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
    } else {
      // o Excel grava CSV em Windows-1252 ("Salvar como CSV"); sem isso "Código" vira "C�digo" e a coluna some
      const buf = await arquivo.arrayBuffer();
      let txt;
      try { txt = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { txt = new TextDecoder("windows-1252").decode(buf); }
      linhas = lerCsv(txt);
    }
  } catch (e) { return msgHier(`${arquivo.name}: ${e.message}`, "ruim"); }
  const r = Analise.lerHierarquia(linhas, contexto());
  if (!r.ok) return msgHier(`${arquivo.name}: ${r.erro}.`, "ruim");
  // soma campo a campo: uma planilha só com distrito não apaga a superintendência e a regional já importadas
  const h = { ...(E.banco.hierarquia || {}) };
  for (const [cod, d] of Object.entries(r.hierarquia)) h[cod] = { ...(h[cod] || {}), ...d };
  E.banco.hierarquia = h;
  E.banco.atualizado = new Date().toISOString();
  E.banco.historico.push({ quando: E.banco.atualizado, o: `hierarquia importada de ${arquivo.name} (${r.sistemas} sistemas)`, registros: 0 });
  await Local.grava(E.banco);
  if (window.BI) BI.sujo = true;
  desenhaBanco();
  msgHier(`${arquivo.name}: ${fmt(r.aplicadas)} linha(s) aplicadas a ${fmt(r.sistemas)} sistema(s).${r.problemas.length ? " Não aplicadas: " + r.problemas.slice(0, 5).join("; ") + (r.problemas.length > 5 ? "…" : "") : ""}`, r.problemas.length ? "" : "bom");
}

// ---------------- navegação e eventos ----------------
function mostraAba(aba) {
  document.querySelectorAll(".aba").forEach((b) => b.classList.toggle("ativa", b.dataset.aba === aba));
  document.querySelector(`.aba[data-aba="${aba}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }); // abas roláveis no celular
  document.querySelectorAll("[data-painel]").forEach((p) => (p.hidden = p.dataset.painel !== aba));
  if (aba === "lacunas") desenhaLacunas();
  if (aba === "banco") desenhaBanco();
  if (aba === "bi") BI.abre();
  if (aba === "relatorio") Rel.abre();
  if (aba === "pdf") { Pdf.abre(); Lab.abre(); }
  history.replaceState(null, "", "#" + aba);
}
function eventos() {
  document.querySelectorAll(".aba").forEach((b) => b.addEventListener("click", () => !b.disabled && mostraAba(b.dataset.aba)));
  $("f-janela").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    E.janela = b.dataset.v; guarda.por("saneago-janela", E.janela);
    $("f-janela").querySelectorAll("button").forEach((x) => x.classList.toggle("ativo", x === b));
    desenhaLacunas();
  });
  $("f-agrupar").onchange = (e) => { E.agrupar = e.target.value; E.fechados.clear(); desenhaLacunas(); };
  $("f-mostrar").onchange = (e) => { E.mostrar = e.target.value; desenhaLacunas(); };
  $("f-tipo").onchange = (e) => { E.tipo = e.target.value; desenhaLacunas(); };
  let t; $("f-busca").oninput = (e) => { clearTimeout(t); t = setTimeout(() => { E.busca = e.target.value; desenhaLacunas(); }, 200); };
  $("b-csv").onclick = exportaFaltantes;
  $("grade").addEventListener("click", (e) => {
    const g = e.target.closest("tr.grupo");
    if (g) { const k = g.dataset.grupo; E.fechados.has(k) ? E.fechados.delete(k) : E.fechados.add(k); desenhaGrade(); return; }
    const q = e.target.closest("button.q");
    if (q && !q.classList.contains("nao")) abreDetalhe(E.linhas[+q.dataset.l], +q.dataset.i);
  });
  $("b-importar").onchange = async (e) => { for (const f of e.target.files) await importaBanco(f); e.target.value = ""; };
  $("b-exportar").onclick = exportaBanco;
  $("b-modelo-hier").onclick = modeloHierarquia;
  $("b-importar-hier").onchange = async (e) => { for (const f of e.target.files) await importaHierarquia(f); e.target.value = ""; };
  $("b-limpar-hier").onclick = async () => {
    if (!Object.keys(E.banco.hierarquia || {}).length) return msgHier("Não há hierarquia importada.");
    if (!confirm("Apagar a hierarquia importada deste navegador? Exporte o banco antes se quiser guardar.")) return;
    E.banco.hierarquia = {}; await Local.grava(E.banco); if (window.BI) BI.sujo = true; desenhaBanco(); msgHier("Hierarquia apagada.");
  };
  $("b-limpar").onclick = async () => {
    if (!E.banco.registros.length) return msgBanco("O banco já está vazio.");
    if (!confirm(`Apagar os ${E.banco.registros.length} registros do banco deste navegador? Exporte antes se quiser guardar.`)) return;
    E.banco = { ...M.novoBanco(), hierarquia: E.banco.hierarquia || {}, pontosLab: E.banco.pontosLab || {} }; await Local.grava(E.banco); recalculaBanco(); desenhaBanco(); msgBanco("Registros do banco deste navegador apagados (a hierarquia e os vínculos dos pontos do laboratório continuam).");
  };
  $("b-tema").onclick = () => { const escuro = document.documentElement.dataset.tema !== "escuro"; document.documentElement.dataset.tema = escuro ? "escuro" : ""; guarda.por("tema", escuro ? "escuro" : "claro"); };
  $("b-sair").onclick = () => { Cofre.esquece(); location.reload(); };
}

(async () => {
  if (guarda.ler("tema") === "escuro") document.documentElement.dataset.tema = "escuro";
  eventos();
  $("f-janela").querySelectorAll("button").forEach((x) => x.classList.toggle("ativo", x.dataset.v === E.janela));
  try {
    if (await Cofre.inicia()) {
      $("b-sair").hidden = false;
      if (!(await Cofre.guardada())) await pedeSenha();
    }
    document.body.classList.remove("bloqueado");
    const [cad, sem, banco] = await Promise.all([Cofre.busca("saneago-sistemas"), Cofre.busca("saneago-semestral"), Local.ler().catch(() => null)]);
    E.sistemas = cad.sistemas; E.ultimoAnoCadastro = cad.ultimoAnoCadastro; E.atualizado = sem.atualizado || cad.atualizado;
    E.municipios = new Map(cad.municipios.map((m) => [m.ibge, m.nome]));
    E.ultimo = M.ultimoFechado(E.hoje);
    E.semestral = sem.registros;
    E.presSisagua = M.presencaDePacote(sem.registros);
    try { E.msb = (await (await fetch("geo/microrregioes.json")).json()).municipios; } catch { E.msb = {}; }
    await carregaBacias();
    if (banco) { const v = M.validaBanco(banco); if (v.ok) E.banco = v.banco; }
    recalculaBanco();
    $("carregando").hidden = true;
    $("sub-marca").textContent = `${fmt(E.sistemas.length)} sistemas da Saneago · SISAGUA de ${E.atualizado ? new Date(E.atualizado).toLocaleDateString("pt-BR") : "—"}`;
    // #bi&sistema=CÓDIGO (link do painel Água em Goiás) abre o BI já num sistema
    const hp = new URLSearchParams(location.hash.slice(1)), sistemaLink = hp.get("sistema");
    if (sistemaLink && BI.focaSistema(sistemaLink)) mostraAba("bi");
    else mostraAba(["banco", "bi", "relatorio", "pdf"].find((a) => hp.has(a)) || "lacunas");
  } catch (e) {
    document.body.classList.remove("bloqueado");
    $("carregando").hidden = true;
    $("falha").hidden = false;
    $("falha").textContent = "Não foi possível carregar os dados: " + e.message;
    console.error(e);
  }
})();
