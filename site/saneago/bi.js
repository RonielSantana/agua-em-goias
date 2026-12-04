// Aba BI: controle semestral (e vigilância) da Saneago por nível, com 3 mapas, gráficos, ranking e matriz.
// Usa o estado da página (E, M, Cofre e auxiliares de app.js) e a análise de analise.js.
"use strict";
const BI = (() => {
  const A = window.Analise;
  const B = {
    pronto: false, sujo: true, carregandoVig: null, geo: null, vig: null,
    nivel: "regiao", trilha: [], anoIni: null, anoFim: null, pontos: "tratada", origem: "todas",
    grupo: "", classe: "", gquim: "", params: new Map(), comVig: true, mapa: "simbolos",
    ordem: { col: "taxa", desc: true }, ultimo: null,
  };
  const corTaxa = (max) => d3.scaleSequential(d3.interpolateYlOrRd).domain([0, Math.max(max, 0.005)]).clamp(true);
  const nomeNivel = (id) => A.NIVEIS.find((n) => n.id === id)?.nome || id;
  const pct1 = (x) => pct(x, x != null && x < 0.1 ? 2 : 1);
  // resultados de laboratório: 4 algarismos significativos abaixo de 1000 (0,0005 não vira 0,001); inteiros acima disso
  const num = (v) => (v == null || v === "" || isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", Math.abs(v) >= 1000 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 4 }));

  // ---------- carga ----------
  async function abre() {
    if (!B.pronto) {
      $("bi-kpis").innerHTML = `<div class="aviso"><span class="ms gira">progress_activity</span> Preparando o BI…</div>`;
      try {
        const resp = await fetch("geo/go-municipios.json");
        if (!resp.ok) throw new Error(`malha dos municípios: HTTP ${resp.status}`);
        B.geo = await resp.json();
      } catch (e) {
        console.error(e);
        $("bi-kpis").innerHTML = `<div class="aviso ruim"><span class="ms">error</span> Não deu para abrir o mapa (${esc(e.message)}). Recarregue a página.</div>`;
        return;
      }
      montaControles();
      B.pronto = true;
    }
    if (B.comVig && !B.vig) await carregaVig();
    // a hierarquia pode ter mudado na aba Banco: tira da trilha e do agrupamento os níveis que deixaram de existir
    const ok = new Set(A.niveisDisponiveis(contexto()).map((n) => n.id));
    const i = B.trilha.findIndex((t) => !ok.has(t.nivel));
    if (i >= 0) B.trilha = B.trilha.slice(0, i);
    if (!ok.has(B.nivel)) B.nivel = "regiao";
    if (i >= 0 || B.sujo || !B.ultimo) { listaParams(); desenha(); }
  }
  async function carregaVig() {
    // falhou: fica sem vigilância agora e tenta de novo na próxima vez que a aba abrir
    B.carregandoVig ??= Cofre.busca("saneago-vigilancia").then((v) => (B.vig = v.registros)).catch((e) => { console.error(e); B.vig = null; B.carregandoVig = null; });
    await B.carregandoVig;
  }

  // Lista de parâmetros para a escolha (grafia mais usada de cada chave), do SISAGUA e do complemento por PDF.
  function listaParams() {
    const nomes = new Map();
    for (const { r } of A.registros([{ dados: E.semestral }, { dados: E.comp.valem }])) {
      const k = A.chaveParam(r.parametro), x = nomes.get(k) || { n: new Map(), g: r.grupo };
      x.n.set(r.parametro, (x.n.get(r.parametro) || 0) + 1); nomes.set(k, x);
    }
    B.listaParams = new Map([...nomes].map(([k, x]) => [k, { nome: [...x.n].sort((a, b) => b[1] - a[1])[0][0], grupo: x.g }]));
    $("bi-params-lista").innerHTML = [...B.listaParams.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((p) => `<option value="${esc(p.nome)}">${esc(p.grupo)}</option>`).join("");
  }

  // ---------- controles ----------
  function opcoes(sel, lista, valor) { sel.innerHTML = lista.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join(""); if (valor != null) sel.value = valor; }
  function montaControles() {
    const anos = [];
    for (let a = 2014; a <= E.ultimo.ano; a++) anos.push(a);
    B.anoFim = E.ultimo.ano; B.anoIni = E.ultimo.ano - 9;
    opcoes($("bi-ano-ini"), anos.map((a) => [a, a]), B.anoIni);
    opcoes($("bi-ano-fim"), anos.map((a) => [a, a]), B.anoFim);
    opcoes($("bi-grupo"), [["", "Todos os grupos"], ...M.GRUPOS.map((g) => [g, g])], "");
    const classes = [...new Set(A.AGROTOXICOS.map((x) => x[1]))].sort(), gq = [...new Set(A.AGROTOXICOS.map((x) => x[2]))].sort();
    opcoes($("bi-classe"), [["", "Todas"], ...classes.map((c) => [c, c])], "");
    opcoes($("bi-gquim"), [["", "Todos"], ...gq.map((c) => [c, c])], "");

    const muda = () => desenha();
    $("bi-nivel").onchange = (e) => { B.nivel = e.target.value; muda(); };
    $("bi-ano-ini").onchange = (e) => { B.anoIni = +e.target.value; if (B.anoIni > B.anoFim) { B.anoFim = B.anoIni; $("bi-ano-fim").value = B.anoFim; } muda(); };
    $("bi-ano-fim").onchange = (e) => { B.anoFim = +e.target.value; if (B.anoFim < B.anoIni) { B.anoIni = B.anoFim; $("bi-ano-ini").value = B.anoIni; } muda(); };
    $("bi-origem").onchange = (e) => { B.origem = e.target.value; muda(); };
    $("bi-grupo").onchange = (e) => { B.grupo = e.target.value; muda(); };
    $("bi-classe").onchange = (e) => { B.classe = e.target.value; if (B.classe && !B.grupo) { B.grupo = "Agrotóxicos"; $("bi-grupo").value = B.grupo; } muda(); };
    $("bi-gquim").onchange = (e) => { B.gquim = e.target.value; if (B.gquim && !B.grupo) { B.grupo = "Agrotóxicos"; $("bi-grupo").value = B.grupo; } muda(); };
    $("bi-vig").onchange = async (e) => { B.comVig = e.target.checked; if (B.comVig && !B.vig) await carregaVig(); muda(); };
    segmentado("bi-pontos", (v) => { B.pontos = v; muda(); });
    segmentado("bi-mapa-tipo", (v) => { B.mapa = v; desenhaMapa(); });
    $("bi-param").onchange = (e) => {
      const k = A.chaveParam(e.target.value);
      if (B.listaParams.has(k)) { B.params.set(k, B.listaParams.get(k).nome); e.target.value = ""; muda(); }
    };
    $("bi-chips").onclick = (e) => { const b = e.target.closest("button[data-k]"); if (b) { B.params.delete(b.dataset.k); muda(); } };
    $("bi-limpar").onclick = () => {
      Object.assign(B, { grupo: "", classe: "", gquim: "", origem: "todas", pontos: "tratada", anoFim: E.ultimo.ano, anoIni: E.ultimo.ano - 9 });
      B.params.clear();
      for (const [id, v] of [["bi-grupo", ""], ["bi-classe", ""], ["bi-gquim", ""], ["bi-origem", "todas"], ["bi-ano-ini", B.anoIni], ["bi-ano-fim", B.anoFim]]) $(id).value = v;
      $("bi-pontos").querySelectorAll("button").forEach((x) => x.classList.toggle("ativo", x.dataset.v === "tratada"));
      muda();
    };
    $("bi-trilha").onclick = (e) => { const b = e.target.closest("button[data-i]"); if (!b) return; const i = +b.dataset.i; const volta = B.trilha[i]; B.trilha = B.trilha.slice(0, i); B.nivel = volta ? volta.nivel : B.nivelInicial || "regiao"; desenha(); };
    $("bi-ranking").onclick = (e) => {
      const th = e.target.closest("th[data-col]");
      if (th) { B.ordem = { col: th.dataset.col, desc: B.ordem.col === th.dataset.col ? !B.ordem.desc : true }; desenhaRanking(); return; }
      const tr = e.target.closest("tr[data-chave]");
      if (tr) detalha(tr.dataset.chave, tr.dataset.nome);
    };
    $("bi-ranking-csv").onclick = csvRanking;
    $("bi-foras-csv").onclick = csvForas;
  }
  function segmentado(id, aoMudar) {
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      $(id).querySelectorAll("button").forEach((x) => x.classList.toggle("ativo", x === b));
      aoMudar(b.dataset.v);
    });
  }
  // Desce um nível a partir da unidade clicada.
  function detalha(chave, nome, nivel = B.nivel) {
    if (nivel === "sistema" || B.trilha.some((t) => t.nivel === nivel)) return; // um passo por nível: a trilha inteira filtra
    const niveis = A.niveisDisponiveis(contexto()).map((n) => n.id);
    B.trilha.push({ nivel, chave, nome });
    const depois = niveis.slice(niveis.indexOf(nivel) + 1).filter((n) => !B.trilha.some((t) => t.nivel === n));
    B.nivel = depois.includes("municipio") && ["regiao", "escritorio", "saneago"].includes(nivel) && !depois.some((n) => ["superintendencia", "regional", "distrito"].includes(n)) ? "municipio" : depois[0] || "sistema";
    desenha();
  }

  // ---------- cálculo ----------
  function filtros() {
    return {
      anoIni: B.anoIni, anoFim: B.anoFim, pontos: B.pontos, origem: B.origem, grupo: B.grupo, classe: B.classe, grupoQuimico: B.gquim,
      params: B.params.size ? new Set(B.params.keys()) : null, foco: B.trilha.length ? B.trilha.map((t) => ({ nivel: t.nivel, chave: t.chave })) : null,
    };
  }
  function calcula() {
    const ctx = contexto(), f = filtros();
    const fontes = [{ dados: E.semestral, origem: "SISAGUA" }, { dados: E.comp.valem, origem: "PDF" }];
    const r = A.agrega(fontes, f, B.nivel, ctx);
    r.vig = B.comVig && B.vig ? A.agregaVigilancia([{ dados: B.vig }], { anoIni: f.anoIni, anoFim: f.anoFim, foco: f.foco }, B.nivel, ctx) : null;
    // sistemas no recorte (mesmo sem análise no filtro) para população e cobertura
    const cob = cobertura10(), porUnid = new Map();
    for (const s of E.sistemas) {
      if (!A.noFoco(f.foco, s.codigo, s.ibge, ctx)) continue;
      const c = cob.get(s.codigo);
      if (!c || !c.exigiveis) continue;
      const [uk, un] = A.unidade(B.nivel, s.codigo, s.ibge, ctx);
      const u = porUnid.get(uk) || { chave: uk, nome: un, sistemas: [], pop: 0, cobs: [] };
      u.sistemas.push(s.codigo); u.pop += s.anos[E.ultimoAnoCadastro] || 0; u.cobs.push(c);
      porUnid.set(uk, u);
    }
    r.cadastro = porUnid;
    r.f = f;
    return r;
  }

  // ---------- desenho ----------
  function desenha() {
    if (!B.pronto) return;
    const ctx = contexto();
    const niveis = A.niveisDisponiveis(ctx).filter((n) => !B.trilha.some((t) => t.nivel === n.id) || n.id === B.nivel);
    if (!niveis.some((n) => n.id === B.nivel)) B.nivel = niveis.some((n) => n.id === "regiao") ? "regiao" : niveis[0].id;
    opcoes($("bi-nivel"), niveis.map((n) => [n.id, n.nome]), B.nivel);
    $("bi-trilha").innerHTML = [`<button data-i="0">Saneago</button>`, ...B.trilha.map((t, i) => `<span class="sep">›</span>${i === B.trilha.length - 1 ? `<span class="atual">${esc(t.nome)}</span>` : `<button data-i="${i + 1}">${esc(t.nome)}</button>`}`)].join("") +
      `<span class="sep">·</span><span class="sub">por ${esc(nomeNivel(B.nivel).toLowerCase())}</span>`;
    $("bi-chips").innerHTML = [...B.params].map(([k, n]) => `<span class="chip">${esc(n)}<button data-k="${esc(k)}" title="Tirar"><span class="ms">close</span></button></span>`).join("");
    $("bi-vig-cartao").hidden = !B.comVig;
    B.ultimo = calcula();
    desenhaKpis(); desenhaMapa(); desenhaTendencia(); desenhaGrupos(); desenhaRanking(); desenhaParams(); desenhaVig(); desenhaMatriz(); desenhaForas();
    B.sujo = false;
  }

  function desenhaKpis() {
    const r = B.ultimo, t = r.total;
    const popNC = [...t.sistemasNC].reduce((a, c) => a + (contexto().sistemas.get(c)?.anos[E.ultimoAnoCadastro] || 0), 0);
    const cob = M.soma([...r.cadastro.values()].flatMap((u) => u.cobs));
    const ec = r.vig?.total?.ecoli;
    const k = [
      ["Análises avaliadas", fmt(t.avaliados), `${fmt(t.registros)} registros · ${fmt(t.abaixoLD)} abaixo do LD/LQ`],
      [B.pontos === "tratada" ? "Acima do VMP" : "Acima do VMP (com água bruta, só referência)", fmt(t.fora), `taxa ${pct1(A.taxa(t))}${B.ultimo.suspeitos ? ` · ${fmt(B.ultimo.suspeitos)} com ${A.SUSPEITO}× o VMP ou mais (provável erro de lançamento)` : ""}`, "ausente"],
      ["Sistemas com resultado acima do VMP", `${fmt(t.sistemasNC.size)}`, `de ${fmt(t.sistemas.size)} com análise no filtro`],
      ["Parâmetros acima do VMP", fmt(t.paramsNC.size), `de ${fmt(t.params.size)} analisados`],
      ["População desses sistemas", fmt(popNC), `cadastro ${E.ultimoAnoCadastro}`],
      ["Semestrais completos (10 anos)", pct(cob.pct, 1), `${fmt(cob.completo)} de ${fmt(cob.exigiveis)} exigíveis`, "completo"],
    ];
    if (ec) k.push(["E. coli na vigilância", pct1(ec.avaliadas ? ec.fora / ec.avaliadas : null), `${fmt(ec.fora)} presença(s) em ${fmt(ec.avaliadas)} amostras`, ec.fora ? "ausente" : "completo"]);
    $("bi-kpis").innerHTML = k.map(([a, b, c, cl]) => `<div class="kpi ${cl || ""}"><small>${a}</small><b>${b}</b><span>${c}</span></div>`).join("");
  }

  // ---------- mapas ----------
  function desenhaMapa() {
    const r = B.ultimo, W = 760, H = 700, ctx = contexto();
    // com a trilha aberta, o mapa aproxima nos municípios do recorte
    let alvo = B.geo;
    if (B.trilha.length) {
      const foco = filtros().foco, porMun = d3.group(E.sistemas, (s) => s.ibge);
      const sel = B.geo.features.filter((ft) => {
        const ib = ft.properties.ibge, ss = porMun.get(ib);
        return ss ? ss.some((s) => A.noFoco(foco, s.codigo, ib, ctx)) : A.noFoco(foco, null, ib, ctx);
      });
      if (sel.length) alvo = { type: "FeatureCollection", features: sel };
    }
    const proj = d3.geoMercator().fitExtent([[10, 10], [W - 10, H - 10]], alvo);
    const caminho = d3.geoPath(proj);
    const centro = new Map(B.geo.features.map((f) => [f.properties.ibge, proj(d3.geoCentroid(f))]));
    const muns = r.municipios;
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mapa de Goiás">`;
    const dica = (u) => `${esc(u.nome)}<br>${fmt(u.est.avaliados)} análises · ${fmt(u.est.fora)} acima do VMP · taxa ${pct1(A.taxa(u.est))}<br>${fmt(u.est.sistemas.size)} sistema(s)`;
    let legenda = "";
    const taxas = [...(B.mapa === "coropletico" ? unidadesDoMapa().values() : r.unidades.values())].map((u) => A.taxa(u.est)).filter((x) => x != null).sort(d3.ascending);
    const maxT = d3.quantile(taxas, 0.95) || 0.05;
    const cor = corTaxa(maxT);
    const titulo = { simbolos: "Símbolos proporcionais", calor: "Mapa de calor", coropletico: "Coroplético pela taxa de não conformidade" }[B.mapa];
    $("bi-mapa-titulo").textContent = titulo;

    if (B.mapa === "coropletico") {
      const uni = unidadesDoMapa();
      for (const f of B.geo.features) {
        const ib = f.properties.ibge, u = uni.get(ib);
        const tx = u ? A.taxa(u.est) : null;
        svg += `<path class="mun ${tx == null ? "sem" : "dado"}" d="${caminho(f)}" ${tx == null ? "" : `fill="${cor(tx)}"`} data-mun="${ib}"><title>${esc(f.properties.nome)}${u ? ` — ${esc(u.nome)}: taxa ${pct1(tx)} (${fmt(u.est.fora)} de ${fmt(u.est.avaliados)})` : ": sem análise no filtro"}</title></path>`;
      }
      $("bi-mapa-sub").textContent = `Cada município recebe a cor da taxa de resultados acima do VMP ${["saneago", "sistema", "municipio"].includes(B.nivel) ? "do próprio município" : `da ${nomeNivel(B.nivel).toLowerCase()} a que pertence`}. Cinza: sem análise no filtro.` +
        (["saneago", "sistema", "municipio", "regiao"].includes(B.nivel) ? "" : " Município com sistemas em mais de uma unidade fica com a cor da que tem mais análises nele.");
      legenda = rampa(cor, maxT, "Taxa acima do VMP");
    } else {
      for (const f of B.geo.features) svg += `<path class="mun base" d="${caminho(f)}"><title>${esc(f.properties.nome)}</title></path>`;
    }
    svg += contornoMsb(caminho);

    if (B.mapa === "simbolos") {
      const pts = pontosDasUnidades(centro);
      const maxA = d3.max(pts, (p) => p.u.est.avaliados) || 1;
      const raio = d3.scaleSqrt().domain([0, maxA]).range([0, B.nivel === "sistema" ? 14 : 26]);
      pts.sort((a, b) => b.u.est.avaliados - a.u.est.avaliados);
      for (const p of pts) {
        const tx = A.taxa(p.u.est);
        svg += `<circle class="simbolo" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${Math.max(2.5, raio(p.u.est.avaliados)).toFixed(1)}" fill="${tx == null ? "var(--s-nao)" : cor(tx)}" data-chave="${esc(p.u.chave)}" data-nome="${esc(p.u.nome)}"><title>${dica(p.u).replace(/<br>/g, "\n")}</title></circle>`;
      }
      $("bi-mapa-sub").textContent = `Um círculo por ${nomeNivel(B.nivel).toLowerCase()}: tamanho = análises avaliadas, cor = taxa de resultados acima do VMP. Clique para detalhar.` +
        (B.nivel === "sistema" ? " O SISAGUA não traz a localização dos sistemas: eles ficam em espiral em volta do centro do município." : "");
      legenda = rampa(cor, maxT, "Cor: taxa acima do VMP") + tamanhos(raio, maxA);
    }

    if (B.mapa === "calor") {
      const pts = [...muns.values()].filter((u) => u.est.fora && centro.has(u.chave)).map((u) => ({ x: centro.get(u.chave)[0], y: centro.get(u.chave)[1], w: u.est.fora }));
      if (pts.length) {
        const dens = d3.contourDensity().x((p) => p.x).y((p) => p.y).weight((p) => p.w).size([W, H]).bandwidth(22).thresholds(14)(pts);
        const maxD = d3.max(dens, (d) => d.value) || 1;
        const corD = d3.scaleSequential(d3.interpolateYlOrRd).domain([0, maxD]);
        svg += `<defs><clipPath id="clip-go"><path d="${caminho({ type: "FeatureCollection", features: B.geo.features })}"/></clipPath></defs><g clip-path="url(#clip-go)">`;
        for (const d of dens.slice(1)) svg += `<path d="${d3.geoPath()(d)}" fill="${corD(d.value)}" fill-opacity=".75" stroke="none"/>`;
        svg += `</g>`;
        legenda = `<div><b>Concentração de resultados acima do VMP</b><svg viewBox="0 0 200 34" width="200"><defs><linearGradient id="g-calor">${d3.range(0, 1.01, 0.1).map((t) => `<stop offset="${t * 100}%" stop-color="${d3.interpolateYlOrRd(t)}"/>`).join("")}</linearGradient></defs><rect width="200" height="12" fill="url(#g-calor)" rx="3"/><text x="0" y="28">menor</text><text x="200" y="28" text-anchor="end">maior</text></svg></div>`;
      } else legenda = "<div>Nenhum resultado acima do VMP no filtro.</div>";
      // municípios com dado clicáveis por cima, transparentes
      for (const f of B.geo.features) { const u = muns.get(f.properties.ibge); if (u) svg += `<path class="mun dado" d="${caminho(f)}" fill="transparent" data-mun="${f.properties.ibge}"><title>${dica(u).replace(/<br>/g, "\n")}</title></path>`; }
      $("bi-mapa-sub").textContent = "Densidade dos resultados acima do VMP, a partir do centro de cada município (peso = quantidade de resultados acima do VMP).";
    }
    svg += rotulosMsb(proj);
    $("bi-mapa").innerHTML = svg + "</svg>";
    $("bi-mapa-legenda").innerHTML = legenda + `<div><b>Regiões</b>Linhas tracejadas: limites das Microrregiões de Saneamento Básico (LC estadual nº 182/2023).</div>`;
    $("bi-mapa").onclick = (e) => {
      const c = e.target.closest("[data-chave]");
      if (c) return detalha(c.dataset.chave, c.dataset.nome);
      const m = e.target.closest("[data-mun]");
      if (m) {
        const ib = m.dataset.mun;
        if (!B.ultimo.municipios.has(ib)) return; // município sem análise no recorte (ou fora dele)
        if (["saneago", "sistema", "municipio"].includes(B.nivel)) return detalha(ib, E.municipios.get(ib) || ib, "municipio");
        const u = B.ultimo.unidades.get(dominante().get(ib)?.chave);
        if (u) detalha(u.chave, u.nome, B.nivel);
      }
    };
  }
  // Coroplético: unidade a que cada município pertence (para nível município/sistema/Saneago, o próprio município).
  function unidadesDoMapa() {
    const r = B.ultimo, porMun = new Map();
    if (["saneago", "sistema", "municipio"].includes(B.nivel)) { for (const [ib, u] of r.municipios) porMun.set(ib, u); return porMun; }
    // município com sistemas em mais de uma unidade (escritório, hierarquia) fica com a unidade que tem mais análises nele
    for (const [ib, d] of dominante()) { const u = r.unidades.get(d.chave); if (u) porMun.set(ib, u); }
    return porMun;
  }
  // Unidade com mais análises em cada município (guardada no resultado do cálculo).
  function dominante() {
    const r = B.ultimo;
    if (!r.dominante) {
      r.dominante = new Map();
      for (const x of r.munUnidades.values()) { const d = r.dominante.get(x.ibge); if (!d || x.est.avaliados > d.w) r.dominante.set(x.ibge, { chave: x.chave, w: x.est.avaliados }); }
    }
    return r.dominante;
  }
  // Símbolos: posição de cada unidade = centro dos municípios dela (ponderado pelas análises); sistemas em espiral no município.
  function pontosDasUnidades(centro) {
    const r = B.ultimo, ctx = contexto(), pts = [];
    if (B.nivel === "sistema") {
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
    // cada unidade fica no centro dos seus municípios, ponderado pelas análises dela em cada um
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
  function contornoMsb(caminho) {
    // contorno de cada microrregião = bordas entre municípios de regiões diferentes (traçadas como malha da região)
    let s = "";
    for (const r of ["Oeste", "Centro", "Leste"]) {
      const fs = B.geo.features.filter((f) => E.msb[f.properties.ibge] === r);
      B.msbGeo ??= {};
      if (fs.length) s += `<path class="msb" d="${caminho((B.msbGeo[r] ??= uniao(fs)))}"/>`;
    }
    return s;
  }
  // União aproximada: arestas que não se repetem entre os polígonos da região formam o contorno.
  function uniao(fs) {
    const conta = new Map(), arestas = [];
    const k = (a, b) => `${a[0].toFixed(3)},${a[1].toFixed(3)}|${b[0].toFixed(3)},${b[1].toFixed(3)}`;
    for (const f of fs) {
      const polis = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const p of polis) for (const anel of p) for (let i = 0; i < anel.length - 1; i++) {
        const a = anel[i], b = anel[i + 1];
        const k1 = k(a, b), k2 = k(b, a);
        conta.set(k1, (conta.get(k1) || 0) + 1); conta.set(k2, (conta.get(k2) || 0) + 1);
        arestas.push([a, b, k1]);
      }
    }
    const fora = arestas.filter(([, , k1]) => conta.get(k1) === 1);
    return { type: "MultiLineString", coordinates: fora.map(([a, b]) => [a, b]) };
  }
  function rotulosMsb(proj) {
    let s = "";
    for (const r of ["Oeste", "Centro", "Leste"]) {
      const fs = B.geo.features.filter((f) => E.msb[f.properties.ibge] === r);
      if (!fs.length) continue;
      const [x, y] = proj(d3.geoCentroid({ type: "FeatureCollection", features: fs }));
      s += `<text class="rotulo-msb" x="${x}" y="${y}">MSB ${r}</text>`;
    }
    return s;
  }
  function rampa(cor, max, titulo) {
    const ticks = [0, max / 2, max];
    return `<div><b>${titulo}</b><svg viewBox="0 0 200 34" width="200"><defs><linearGradient id="g-taxa">${d3.range(0, 1.01, 0.1).map((t) => `<stop offset="${t * 100}%" stop-color="${cor(t * max)}"/>`).join("")}</linearGradient></defs><rect width="200" height="12" fill="url(#g-taxa)" rx="3"/>${ticks.map((t, i) => `<text x="${(i / 2) * 200}" y="28" text-anchor="${["start", "middle", "end"][i]}">${pct1(t)}${i === 2 ? "+" : ""}</text>`).join("")}</svg></div>`;
  }
  function tamanhos(raio, max) {
    const vals = [max, max / 4, max / 16].map((v) => Math.max(1, Math.round(v)));
    const R = raio(vals[0]);
    return `<div><b>Tamanho: análises avaliadas</b><svg viewBox="0 0 200 ${2 * R + 10}" width="200">${vals.map((v) => { const r = Math.max(2.5, raio(v)); return `<circle cx="${R + 2}" cy="${2 * R + 4 - r}" r="${r}" fill="none" stroke="var(--on-3)"/><line x1="${R + 2}" x2="${2 * R + 16}" y1="${2 * R + 4 - 2 * r}" y2="${2 * R + 4 - 2 * r}" stroke="var(--outline)"/><text x="${2 * R + 20}" y="${2 * R + 8 - 2 * r}">${fmt(v)}</text>`; }).join("")}</svg></div>`;
  }

  // ---------- gráficos ----------
  function desenhaTendencia() {
    const r = B.ultimo, sems = [...r.semestres.values()].sort((a, b) => a.ano - b.ano || a.s - b.s);
    if (!sems.length) { $("bi-tendencia").innerHTML = `<p class="sub">Sem análises no filtro.</p>`; return; }
    const W = 640, H = 240, m = { t: 12, r: 44, b: 40, l: 50 };
    const x = d3.scaleBand().domain(sems.map((s) => s.chave)).range([m.l, W - m.r]).padding(0.2);
    const y = d3.scaleLinear().domain([0, d3.max(sems, (s) => s.est.avaliados) || 1]).nice().range([H - m.b, m.t]);
    const maxT = d3.max(sems, (s) => A.taxa(s.est) || 0) || 0.01;
    const y2 = d3.scaleLinear().domain([0, maxT]).nice().range([H - m.b, m.t]);
    let s = `<svg viewBox="0 0 ${W} ${H}">`;
    for (const t of y.ticks(4)) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--outline-2)"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`;
    for (const t of y2.ticks(4)) s += `<text x="${W - m.r + 6}" y="${y2(t) + 4}" style="fill:var(--s-ausente)">${pct1(t)}</text>`;
    for (const d of sems) s += `<rect x="${x(d.chave)}" y="${y(d.est.avaliados)}" width="${x.bandwidth()}" height="${y(0) - y(d.est.avaliados)}" fill="var(--primary-c)"><title>${d.chave}: ${fmt(d.est.avaliados)} análises, ${fmt(d.est.fora)} acima do VMP (${pct1(A.taxa(d.est))})</title></rect>`;
    const linha = d3.line().x((d) => x(d.chave) + x.bandwidth() / 2).y((d) => y2(A.taxa(d.est) || 0));
    s += `<path d="${linha(sems)}" fill="none" stroke="var(--s-ausente)" stroke-width="2"/>`;
    for (const d of sems) s += `<circle cx="${x(d.chave) + x.bandwidth() / 2}" cy="${y2(A.taxa(d.est) || 0)}" r="3" fill="var(--s-ausente)"><title>${d.chave}: taxa ${pct1(A.taxa(d.est))}</title></circle>`;
    const passo = Math.ceil(sems.length / 14);
    sems.forEach((d, i) => { if (i % passo === 0) s += `<text x="${x(d.chave) + x.bandwidth() / 2}" y="${H - m.b + 14}" text-anchor="middle">${d.chave}</text>`; });
    $("bi-tendencia").innerHTML = s + "</svg>";
  }
  function barrasH(id, itens, valor, rotulo, cor, titulo) {
    if (!itens.length) { $(id).innerHTML = `<p class="sub">Nada no filtro.</p>`; return; }
    const W = 640, lh = 24, m = { l: 230, r: 150 }, H = itens.length * lh + 10;
    const max = d3.max(itens, valor) || 1;
    let s = `<svg viewBox="0 0 ${W} ${H}">`;
    itens.forEach((it, i) => {
      const y = 5 + i * lh, w = ((W - m.l - m.r) * valor(it)) / max;
      s += `<text x="${m.l - 8}" y="${y + 15}" text-anchor="end">${esc(it.nome.length > 34 ? it.nome.slice(0, 33) + "…" : it.nome)}</text><rect x="${m.l}" y="${y + 4}" width="${Math.max(1, w)}" height="${lh - 9}" rx="3" fill="${cor(it)}"><title>${esc(titulo(it))}</title></rect><text x="${m.l + w + 6}" y="${y + 15}">${rotulo(it)}</text>`;
    });
    $(id).innerHTML = s + "</svg>";
  }
  function desenhaGrupos() {
    const it = [...B.ultimo.grupos.values()].map((g) => ({ nome: g.chave, est: g.est })).filter((g) => g.est.avaliados).sort((a, b) => (A.taxa(b.est) || 0) - (A.taxa(a.est) || 0));
    barrasH("bi-grupos", it, (g) => A.taxa(g.est) || 0, (g) => `${pct1(A.taxa(g.est))} · ${fmt(g.est.fora)} de ${fmt(g.est.avaliados)}`, () => "var(--s-ausente)", (g) => `${g.nome}: ${fmt(g.est.fora)} acima do VMP em ${fmt(g.est.avaliados)}`);
  }
  function desenhaParams() {
    const it = [...B.ultimo.params.values()].filter((p) => p.est.fora).sort((a, b) => b.est.fora - a.est.fora).slice(0, 20);
    barrasH("bi-params", it, (p) => p.est.fora, (p) => `${fmt(p.est.fora)} · ${pct1(A.taxa(p.est))} · máx ${p.max ? (p.max.razao).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "× VMP" + (A.suspeito(p.max.razao) ? " ⚠" : "") : "—"}`, () => "var(--s-ausente)",
      (p) => `${p.nome} (${p.grupo}): ${fmt(p.est.fora)} de ${fmt(p.est.avaliados)} acima do VMP ${p.vmp ?? ""} ${p.unidadeMedida || ""}${p.suspeitos ? ` · ${fmt(p.suspeitos)} com ${A.SUSPEITO}× o VMP ou mais` : ""}`);
    if (it.some((p) => p.max && A.suspeito(p.max.razao)))
      $("bi-params").insertAdjacentHTML("beforeend", `<p class="sub nota">⚠ ${A.SUSPEITO} vezes o VMP ou mais: quase sempre é erro de lançamento no SISAGUA (por exemplo, valor em µg/L digitado no campo em mg/L). O resultado aparece e conta como está no SISAGUA; confira na lista de resultados acima do VMP.</p>`);
  }

  // ---------- ranking ----------
  function linhasRanking() {
    const r = B.ultimo, ctx = contexto();
    const chaves = new Set([...r.unidades.keys(), ...r.cadastro.keys()]);
    return [...chaves].map((k) => {
      const u = r.unidades.get(k), c = r.cadastro.get(k), est = u?.est;
      const cob = c ? M.soma(c.cobs) : null, v = r.vig?.unidades.get(k)?.tipos;
      return {
        chave: k, nome: u?.nome || c?.nome || k, sistemas: c ? c.sistemas.length : est?.sistemas.size || 0, pop: c?.pop || 0,
        avaliados: est?.avaliados || 0, fora: est?.fora || 0, taxa: est ? A.taxa(est) : null, sistemasNC: est?.sistemasNC.size || 0,
        cob: cob?.pct ?? null, ecoli: v?.ecoli ? (v.ecoli.avaliadas ? v.ecoli.fora / v.ecoli.avaliadas : null) : null, ecoliN: v?.ecoli?.fora || 0,
        sub: B.nivel === "sistema" ? `${(ctx.sistemas.get(k)?.ibge && E.municipios.get(ctx.sistemas.get(k).ibge)) || ""}` : "",
      };
    });
  }
  const COLS = [["nome", "Unidade"], ["sistemas", "Sistemas"], ["pop", "População"], ["avaliados", "Análises"], ["fora", "Acima do VMP"], ["taxa", "Taxa"], ["sistemasNC", "Sistemas c/ NC"], ["cob", "Semestrais 10 anos"], ["ecoli", "E. coli (vigilância)"]];
  function desenhaRanking() {
    const l = linhasRanking(), { col, desc } = B.ordem;
    l.sort((a, b) => { const x = a[col], y = b[col]; if (typeof x === "string") return desc ? y.localeCompare(x, "pt-BR") : x.localeCompare(y, "pt-BR"); return desc ? (y ?? -1) - (x ?? -1) : (x ?? -1) - (y ?? -1); });
    const maxT = d3.max(l, (x) => x.taxa || 0) || 1;
    $("bi-ranking-titulo").textContent = `${nomeNivel(B.nivel)} (${l.length})`;
    const cols = COLS.filter(([c]) => c !== "ecoli" || B.comVig);
    $("bi-ranking").innerHTML = `<thead><tr>${cols.map(([c, t]) => `<th data-col="${c}">${t}${c === col ? (desc ? " ↓" : " ↑") : ""}</th>`).join("")}</tr></thead><tbody>${l.map((x) =>
      `<tr data-chave="${esc(x.chave)}" data-nome="${esc(x.nome)}"><td>${esc(x.nome)}${x.sub ? ` <span class="cod">${esc(x.sub)} · ${esc(x.chave)}</span>` : ""}</td><td class="num">${fmt(x.sistemas)}</td><td class="num">${fmt(x.pop)}</td><td class="num">${fmt(x.avaliados)}</td><td class="num">${fmt(x.fora)}</td><td><span class="taxa-barra"><i style="width:${((x.taxa || 0) / maxT) * 100}%"></i></span>${pct1(x.taxa)}</td><td class="num">${fmt(x.sistemasNC)}</td><td>${x.cob == null ? "—" : `<span class="barra-pct"><i style="width:${x.cob * 100}%"></i></span>${pct(x.cob)}`}</td>${B.comVig ? `<td class="num">${x.ecoli == null ? "—" : `${pct1(x.ecoli)} (${fmt(x.ecoliN)})`}</td>` : ""}</tr>`).join("")}</tbody>`;
  }
  function csvRanking() {
    const l = linhasRanking();
    const cab = ["Unidade", "Código", "Sistemas", "População", "Análises avaliadas", "Acima do VMP", "Taxa acima do VMP (%)", "Sistemas com NC", "Semestrais completos 10 anos (%)", "E. coli presente na vigilância (%)"];
    const n = (x, d = 2) => (x == null ? "" : (x * 100).toFixed(d).replace(".", ","));
    baixa(new Blob([M.csv([cab, ...l.map((x) => [x.nome, x.chave, x.sistemas, x.pop, x.avaliados, x.fora, n(x.taxa), x.sistemasNC, n(x.cob, 1), n(x.ecoli)])])], { type: "text/csv;charset=utf-8" }), `bi-saneago-${B.nivel}.csv`);
  }

  // ---------- matriz, vigilância, lista ----------
  function desenhaMatriz() {
    const r = B.ultimo;
    const params = [...r.params.values()].filter((p) => p.est.fora).sort((a, b) => b.est.fora - a.est.fora).slice(0, 25);
    const unids = [...r.unidades.values()].sort((a, b) => b.est.avaliados - a.est.avaliados).slice(0, 30);
    if (!params.length) { $("bi-matriz").innerHTML = `<tr><td class="vazio">Nenhum resultado acima do VMP no filtro.</td></tr>`; return; }
    const maxT = d3.max(params.flatMap((p) => unids.map((u) => { const c = r.matriz.get(p.chave)?.get(u.chave); return c && c.avaliados ? c.fora / c.avaliados : 0; }))) || 0.01;
    const cor = corTaxa(maxT);
    $("bi-matriz").innerHTML = `<thead><tr><th></th>${unids.map((u) => `<th class="col" title="${esc(u.nome)}">${esc(u.nome.slice(0, 26))}</th>`).join("")}</tr></thead><tbody>${params.map((p) => `<tr><th class="lin" title="${esc(p.nome)} (${esc(p.grupo)})">${esc(p.nome)}</th>${unids.map((u) => {
      const c = r.matriz.get(p.chave)?.get(u.chave);
      if (!c || !c.avaliados) return `<td class="vazio" title="${esc(u.nome)}: sem análise">·</td>`;
      const t = c.fora / c.avaliados;
      return `<td style="background:${c.fora ? cor(t) : "var(--ok-c)"};color:${t > maxT * 0.6 ? "#fff" : "#202124"}" title="${esc(p.nome)} em ${esc(u.nome)}: ${fmt(c.fora)} de ${fmt(c.avaliados)} acima do VMP (${pct1(t)})">${c.fora || ""}</td>`;
    }).join("")}</tr>`).join("")}</tbody>`;
  }
  function desenhaVig() {
    if (!B.comVig) return;
    const v = B.ultimo.vig;
    if (!v) { $("bi-vig-tabela").innerHTML = `<p class="sub">Carregando a vigilância…</p>`; return; }
    const ordem = ["ecoli", "coliformes", "turbidez", "cloro", "ph", "fluoreto"];
    const ref = { ecoli: "Ausente", coliformes: "Ausente", ...Object.fromEntries(Object.entries(A.LIMITES_VIG).map(([k, x]) => [k, x.ref])) };
    $("bi-vig-tabela").innerHTML = `<table class="tabela vig-tab"><thead><tr><th>Parâmetro</th><th>Referência</th><th>Amostras</th><th>Fora da referência</th><th>%</th></tr></thead><tbody>${ordem.filter((t) => v.total[t]).map((t) => {
      const e = v.total[t];
      return `<tr><td>${A.NOMES_VIG[t]}</td><td>${ref[t]}</td><td class="num">${fmt(e.avaliadas)}</td><td class="num ${e.fora ? "fora" : ""}">${fmt(e.fora)}</td><td class="num">${pct1(e.avaliadas ? e.fora / e.avaliadas : null)}</td></tr>`;
    }).join("") || `<tr><td colspan="5">Sem amostras da vigilância no recorte.</td></tr>`}</tbody></table><p class="sub">Coliformes totais: a Portaria avalia o conjunto do mês; uma presença isolada é alerta, não violação. A vigilância cobre os sistemas da Saneago no período escolhido; os filtros de grupo e parâmetro valem só para o controle semestral.</p>`;
  }
  function desenhaForas() {
    const l = B.ultimo.foras, ctx = contexto();
    $("bi-foras-sub").textContent = `${fmt(l.length)} resultado(s) acima do VMP, do maior para o menor em relação ao VMP${l.length > 300 ? " (300 primeiros; o CSV traz todos)" : ""}.`;
    $("bi-foras").innerHTML = `<thead><tr><th>Data</th><th>Sistema</th><th>Município</th><th>Ponto</th><th>Grupo</th><th>Parâmetro</th><th>Resultado</th><th>VMP</th><th>× VMP</th><th>Origem</th></tr></thead><tbody>${l.slice(0, 300).map((r) =>
      `<tr><td>${esc(String(r.data || "").slice(0, 10))}</td><td>${esc(ctx.sistemas.get(r.forma)?.nome || r.forma)} <span class="cod">${r.forma}</span></td><td>${esc(E.municipios.get(r.ibge) || r.ibge)}</td><td>${esc(r.ponto)}</td><td>${esc(r.grupo)}</td><td>${esc(r.parametro)}</td><td class="num">${num(r.resultado)}</td><td class="num">${num(r.vmp)} ${esc(r.unidade || "")}</td><td class="num"${r.suspeito ? ` title="${A.SUSPEITO} vezes o VMP ou mais: provável erro de lançamento (unidade)"` : ""}>${r.razao ? r.razao.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"}${r.suspeito ? " ⚠" : ""}</td><td>${r.origem}</td></tr>`).join("")}</tbody>`;
  }
  function csvForas() {
    const ctx = contexto();
    const cab = ["Ano", "Semestre", "Data da coleta", "Código do sistema", "Sistema", "Código IBGE", "Município", "Região (microrregião)", "Escritório (SISAGUA)", "Ponto", "Grupo", "Parâmetro", "Classe de agrotóxico", "Resultado", "VMP", "Unidade", "Resultado/VMP", "Provável erro de lançamento", "Origem"];
    const n = (x) => (x == null ? "" : String(x).replace(".", ","));
    const linhas = B.ultimo.foras.map((r) => { const s = ctx.sistemas.get(r.forma); return [r.ano, r.semestre, String(r.data || "").slice(0, 10), r.forma, s?.nome || "", r.ibge, E.municipios.get(r.ibge) || "", E.msb[r.ibge] || "", s?.escritorios.join(", ") || "", r.ponto, r.grupo, r.parametro, A.agrotoxico(r.parametro)?.classe || "", n(r.resultado), n(r.vmp), r.unidade || "", r.razao ? r.razao.toFixed(2).replace(".", ",") : "", r.suspeito ? "sim" : "", r.origem]; });
    baixa(new Blob([M.csv([cab, ...linhas])], { type: "text/csv;charset=utf-8" }), `acima-do-vmp-saneago-${B.anoIni}-${B.anoFim}.csv`);
  }

  return { abre, desenha, get sujo() { return B.sujo; }, set sujo(v) { B.sujo = v; }, estado: B };
})();
window.BI = BI;
