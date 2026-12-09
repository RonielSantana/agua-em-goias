// Os três mapas do semestral (símbolos proporcionais, calor e coroplético), usados pela aba BI e pelo relatório.
// Devolve o SVG como texto, a legenda e os textos do mapa. Depende de d3 e de window.Analise.
"use strict";
const Mapas = (() => {
  const A = window.Analise;
  const fmt = (n) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString("pt-BR"));
  const pct1 = (x) => { if (x == null || isNaN(x)) return "—"; const d = x < 0.1 ? 2 : 1; return (x * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }) + "%"; };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const corTaxa = (max) => d3.scaleSequential(d3.interpolateYlOrRd).domain([0, Math.max(max, 0.005)]).clamp(true);
  const nomeNivel = (id) => A.NIVEIS.find((n) => n.id === id)?.nome || id;
  const TITULOS = { simbolos: "Símbolos proporcionais", calor: "Mapa de calor", coropletico: "Coroplético pela taxa de não conformidade" };
  const REGIOES = ["Oeste", "Centro", "Leste"];
  const msbGeo = {}; // contorno de cada microrregião, calculado uma vez

  // Unidade com mais análises em cada município (guardada no resultado do cálculo).
  function dominante(r) {
    if (!r.dominante) {
      r.dominante = new Map();
      for (const x of r.munUnidades.values()) { const d = r.dominante.get(x.ibge); if (!d || x.est.avaliados > d.w) r.dominante.set(x.ibge, { chave: x.chave, w: x.est.avaliados }); }
    }
    return r.dominante;
  }
  // Coroplético: unidade a que cada município pertence (nos níveis Saneago, município e sistema, o próprio município).
  function unidadesDoMapa(r, nivel) {
    const porMun = new Map();
    if (["saneago", "sistema", "municipio"].includes(nivel)) { for (const [ib, u] of r.municipios) porMun.set(ib, u); return porMun; }
    // município com sistemas em mais de uma unidade (escritório, hierarquia) fica com a unidade que tem mais análises nele
    for (const [ib, d] of dominante(r)) { const u = r.unidades.get(d.chave); if (u) porMun.set(ib, u); }
    return porMun;
  }
  // Símbolos: cada unidade no centro dos seus municípios, ponderado pelas análises dela em cada um; sistemas em espiral.
  function pontosDasUnidades(r, nivel, centro) {
    const pts = [];
    if (nivel === "sistema") {
      const porMun = new Map();
      for (const u of r.sistemas.values()) { const l = porMun.get(u.ibge) || []; l.push(u); porMun.set(u.ibge, l); }
      for (const [ib, l] of porMun) {
        const c = centro.get(ib); if (!c) continue;
        // sem coordenadas no SISAGUA: espiral em volta do centro do município, mais aberta quando o mapa está aproximado
        const passo = porMun.size <= 3 ? 22 : 4;
        l.forEach((u, i) => { const ang = i * 2.39996, d = passo * Math.sqrt(i); pts.push({ u, x: c[0] + d * Math.cos(ang), y: c[1] + d * Math.sin(ang) }); });
      }
      return pts;
    }
    const acc = new Map();
    for (const x of r.munUnidades.values()) {
      const c = centro.get(x.ibge); if (!c) continue;
      const a = acc.get(x.chave) || { x: 0, y: 0, w: 0 };
      const w = x.est.avaliados || 1;
      a.x += c[0] * w; a.y += c[1] * w; a.w += w;
      acc.set(x.chave, a);
    }
    for (const u of r.unidades.values()) { const a = acc.get(u.chave); if (a) pts.push({ u, x: a.x / a.w, y: a.y / a.w }); }
    return pts;
  }
  // União aproximada: arestas que não se repetem entre os polígonos da região formam o contorno.
  function uniao(fs) {
    const conta = new Map(), arestas = [];
    const k = (a, b) => `${a[0].toFixed(3)},${a[1].toFixed(3)}|${b[0].toFixed(3)},${b[1].toFixed(3)}`;
    for (const f of fs) {
      const polis = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const p of polis) for (const anel of p) for (let i = 0; i < anel.length - 1; i++) {
        const a = anel[i], b = anel[i + 1], k1 = k(a, b), k2 = k(b, a);
        conta.set(k1, (conta.get(k1) || 0) + 1); conta.set(k2, (conta.get(k2) || 0) + 1);
        arestas.push([a, b, k1]);
      }
    }
    return { type: "MultiLineString", coordinates: arestas.filter(([, , k1]) => conta.get(k1) === 1).map(([a, b]) => [a, b]) };
  }
  function contornoMsb(geo, msb, caminho) {
    let s = "";
    for (const reg of REGIOES) {
      const fs = geo.features.filter((f) => msb[f.properties.ibge] === reg);
      if (fs.length) s += `<path class="msb" d="${caminho((msbGeo[reg] ??= uniao(fs)))}"/>`;
    }
    return s;
  }
  function rotulosBacias(gb, proj, foco) {
    const so = (foco || []).find((t) => t.nivel === "bacia")?.chave;
    return gb.features.filter((f) => !so || f.properties.id === so).map((f) => {
      const [x, y] = proj(d3.geoCentroid(f));
      return `<text class="rotulo-bacia" x="${x}" y="${y}">${esc(f.properties.nome)}</text>`;
    }).join("");
  }
  function rotulosMsb(geo, msb, proj) {
    let s = "";
    for (const reg of REGIOES) {
      const fs = geo.features.filter((f) => msb[f.properties.ibge] === reg);
      if (!fs.length) continue;
      const [x, y] = proj(d3.geoCentroid({ type: "FeatureCollection", features: fs }));
      s += `<text class="rotulo-msb" x="${x}" y="${y}">MSB ${reg}</text>`;
    }
    return s;
  }
  function rampa(cor, max, titulo, id) {
    const ticks = [0, max / 2, max];
    return `<div><b>${titulo}</b><svg viewBox="0 0 200 34" width="200"><defs><linearGradient id="${id}-taxa">${d3.range(0, 1.01, 0.1).map((t) => `<stop offset="${t * 100}%" stop-color="${cor(t * max)}"/>`).join("")}</linearGradient></defs><rect width="200" height="12" fill="url(#${id}-taxa)" rx="3"/>${ticks.map((t, i) => `<text x="${(i / 2) * 200}" y="28" text-anchor="${["start", "middle", "end"][i]}">${pct1(t)}${i === 2 ? "+" : ""}</text>`).join("")}</svg></div>`;
  }
  function tamanhos(raio, max) {
    const vals = [max, max / 4, max / 16].map((v) => Math.max(1, Math.round(v)));
    const R = raio(vals[0]);
    return `<div><b>Tamanho: análises avaliadas</b><svg viewBox="0 0 200 ${2 * R + 10}" width="200">${vals.map((v) => { const r = Math.max(2.5, raio(v)); return `<circle cx="${R + 2}" cy="${2 * R + 4 - r}" r="${r}" fill="none" stroke="var(--on-3)"/><line x1="${R + 2}" x2="${2 * R + 16}" y1="${2 * R + 4 - 2 * r}" y2="${2 * R + 4 - 2 * r}" stroke="var(--outline)"/><text x="${2 * R + 20}" y="${2 * R + 8 - 2 * r}">${fmt(v)}</text>`; }).join("")}</svg></div>`;
  }

  // o: { geo, r (resultado de Analise.agrega), nivel, modo, foco (trilha ou null), ctx, msb, id (prefixo único dos ids do SVG),
  //      W, H, interativo (atributos de clique) }
  function desenha(o) {
    const { geo, r, nivel, modo, foco, ctx, msb, id = "m", W = 760, H = 700, interativo = true } = o;
    // com recorte, o mapa aproxima nos municípios dele
    let alvo = geo;
    if (foco && foco.length) {
      const porMun = d3.group(ctx.sistemas.values(), (s) => s.ibge);
      const sel = geo.features.filter((ft) => {
        const ib = ft.properties.ibge, ss = porMun.get(ib);
        return ss ? ss.some((s) => A.noFoco(foco, s.codigo, ib, ctx)) : A.noFoco(foco, null, ib, ctx);
      });
      if (sel.length) alvo = { type: "FeatureCollection", features: sel };
    }
    const proj = d3.geoMercator().fitExtent([[10, 10], [W - 10, H - 10]], alvo);
    const caminho = d3.geoPath(proj);
    const centro = new Map(geo.features.map((f) => [f.properties.ibge, proj(d3.geoCentroid(f))]));
    const muns = r.municipios;
    const nomeNv = nomeNivel(nivel).toLowerCase();
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mapa de Goiás: ${esc(TITULOS[modo])}">`;
    const dica = (u) => `${u.nome}\n${fmt(u.est.avaliados)} análises · ${fmt(u.est.fora)} acima do VMP · taxa ${pct1(A.taxa(u.est))}\n${fmt(u.est.sistemas.size)} sistema(s)`;
    let legenda = "", sub = "";
    const taxas = [...(modo === "coropletico" ? unidadesDoMapa(r, nivel).values() : r.unidades.values())].map((u) => A.taxa(u.est)).filter((x) => x != null).sort(d3.ascending);
    const maxT = d3.quantile(taxas, 0.95) || 0.05;
    const cor = corTaxa(maxT);

    if (modo === "coropletico") {
      const uni = unidadesDoMapa(r, nivel);
      for (const f of geo.features) {
        const ib = f.properties.ibge, u = uni.get(ib), tx = u ? A.taxa(u.est) : null;
        svg += `<path class="mun ${tx == null ? "sem" : "dado"}" d="${caminho(f)}" ${tx == null ? "" : `fill="${cor(tx)}"`}${interativo ? ` data-mun="${ib}"` : ""}><title>${esc(f.properties.nome)}${u ? ` — ${esc(u.nome)}: taxa ${pct1(tx)} (${fmt(u.est.fora)} de ${fmt(u.est.avaliados)})` : ": sem análise no filtro"}</title></path>`;
      }
      sub = `Cada município recebe a cor da taxa de resultados acima do VMP ${["saneago", "sistema", "municipio"].includes(nivel) ? "do próprio município" : `da ${nomeNv} a que pertence`}. Cinza: sem análise no filtro.` +
        (["saneago", "sistema", "municipio", "regiao"].includes(nivel) ? "" : " Município com sistemas em mais de uma unidade fica com a cor da que tem mais análises nele.");
      legenda = rampa(cor, maxT, "Taxa acima do VMP", id);
    } else {
      for (const f of geo.features) svg += `<path class="mun base" d="${caminho(f)}"><title>${esc(f.properties.nome)}</title></path>`;
    }
    // bacias (UPGRHs): contorno e nome quando o agrupamento ou o recorte é por bacia
    const comBacia = ctx.bacias && (nivel === "bacia" || (foco || []).some((t) => t.nivel === "bacia"));
    if (comBacia) svg += ctx.bacias.geo.features.map((f) => `<path class="bacia" d="${caminho(f)}"/>`).join("");
    else svg += contornoMsb(geo, msb, caminho);

    if (modo === "simbolos") {
      const pts = pontosDasUnidades(r, nivel, centro);
      const maxA = d3.max(pts, (p) => p.u.est.avaliados) || 1;
      const raio = d3.scaleSqrt().domain([0, maxA]).range([0, nivel === "sistema" ? 14 : 26]);
      pts.sort((a, b) => b.u.est.avaliados - a.u.est.avaliados);
      for (const p of pts) {
        const tx = A.taxa(p.u.est);
        svg += `<circle class="simbolo" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${Math.max(2.5, raio(p.u.est.avaliados)).toFixed(1)}" fill="${tx == null ? "var(--s-nao)" : cor(tx)}"${interativo ? ` data-chave="${esc(p.u.chave)}" data-nome="${esc(p.u.nome)}"` : ""}><title>${esc(dica(p.u))}</title></circle>`;
      }
      sub = `Um círculo por ${nomeNv}: tamanho = análises avaliadas, cor = taxa de resultados acima do VMP.${interativo ? " Clique para detalhar." : ""}` +
        (nivel === "sistema" ? " O SISAGUA não traz a localização dos sistemas: eles ficam em espiral em volta do centro do município." : "");
      legenda = rampa(cor, maxT, "Cor: taxa acima do VMP", id) + tamanhos(raio, maxA);
    }

    if (modo === "calor") {
      const pts = [...muns.values()].filter((u) => u.est.fora && centro.has(u.chave)).map((u) => ({ x: centro.get(u.chave)[0], y: centro.get(u.chave)[1], w: u.est.fora }));
      if (pts.length) {
        const dens = d3.contourDensity().x((p) => p.x).y((p) => p.y).weight((p) => p.w).size([W, H]).bandwidth(22).thresholds(14)(pts);
        const corD = d3.scaleSequential(d3.interpolateYlOrRd).domain([0, d3.max(dens, (d) => d.value) || 1]);
        svg += `<defs><clipPath id="${id}-clip"><path d="${caminho({ type: "FeatureCollection", features: geo.features })}"/></clipPath></defs><g clip-path="url(#${id}-clip)">`;
        for (const d of dens.slice(1)) svg += `<path d="${d3.geoPath()(d)}" fill="${corD(d.value)}" fill-opacity=".75" stroke="none"/>`;
        svg += `</g>`;
        legenda = `<div><b>Concentração de resultados acima do VMP</b><svg viewBox="0 0 200 34" width="200"><defs><linearGradient id="${id}-calor">${d3.range(0, 1.01, 0.1).map((t) => `<stop offset="${t * 100}%" stop-color="${d3.interpolateYlOrRd(t)}"/>`).join("")}</linearGradient></defs><rect width="200" height="12" fill="url(#${id}-calor)" rx="3"/><text x="0" y="28">menor</text><text x="200" y="28" text-anchor="end">maior</text></svg></div>`;
      } else legenda = "<div>Nenhum resultado acima do VMP no filtro.</div>";
      // municípios com dado por cima, transparentes, para a dica e o clique
      for (const f of geo.features) { const u = muns.get(f.properties.ibge); if (u) svg += `<path class="mun dado" d="${caminho(f)}" fill="transparent"${interativo ? ` data-mun="${f.properties.ibge}"` : ""}><title>${esc(dica(u))}</title></path>`; }
      sub = "Densidade dos resultados acima do VMP, a partir do centro de cada município (peso = quantidade de resultados acima do VMP).";
    }
    svg += (comBacia ? rotulosBacias(ctx.bacias.geo, proj, foco) : rotulosMsb(geo, msb, proj)) + "</svg>";
    legenda += comBacia ? `<div><b>Bacias</b>Linhas azuis: limites das 11 bacias (UPGRHs do Plano Estadual de Recursos Hídricos de Goiás).</div>`
      : `<div><b>Regiões</b>Linhas tracejadas: limites das Microrregiões de Saneamento Básico (LC estadual nº 182/2023).</div>`;
    return { svg, legenda, titulo: TITULOS[modo], sub };
  }

  return { desenha, dominante, unidadesDoMapa, TITULOS };
})();
window.Mapas = Mapas;
