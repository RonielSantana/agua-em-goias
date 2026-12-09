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
    if (B.focoPendente) { const c = B.focoPendente; B.focoPendente = null; aplicaFocoSistema(c); }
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

  // Lista de parâmetros para a escolha (grafia mais usada de cada chave), do SISAGUA e do complemento (PDF e laboratório).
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
    // recorte em cascata: cada seletor vira (ou deixa de ser) um passo da trilha; "Todas" tira o passo
    $("bi-cascata").onchange = (e) => {
      const sel = e.target;
      if (sel.dataset.modo != null) { E.baciaModo = sel.value; if (window.Rel) Rel.baciaMudou?.(); muda(); return; }
      const nv = sel.dataset.nivel; if (!nv) return;
      const i = B.trilha.findIndex((t) => t.nivel === nv), passo = { nivel: nv, chave: sel.value, nome: "" };
      if (!sel.value) { if (i >= 0) B.trilha.splice(i, 1); }
      else if (i >= 0) B.trilha[i] = passo;
      else { const j = B.trilha.findIndex((t) => t.nivel === "sistema"); if (j >= 0) B.trilha.splice(j, 0, passo); else B.trilha.push(passo); }
      if (sel.value && B.nivel === nv) B.nivel = proximoNivel(nv);
      muda();
    };
    $("bi-ano-ini").onchange = (e) => { B.anoIni = +e.target.value; if (B.anoIni > B.anoFim) { B.anoFim = B.anoIni; $("bi-ano-fim").value = B.anoFim; } muda(); };
    $("bi-ano-fim").onchange = (e) => { B.anoFim = +e.target.value; if (B.anoFim < B.anoIni) { B.anoIni = B.anoFim; $("bi-ano-ini").value = B.anoIni; } muda(); };
    $("bi-origem").onchange = (e) => { B.origem = e.target.value; muda(); };
    $("bi-grupo").onchange = (e) => { B.grupo = e.target.value; muda(); };
    $("bi-classe").onchange = (e) => { B.classe = e.target.value; if (B.classe && !B.grupo) { B.grupo = "Agrotóxicos"; $("bi-grupo").value = B.grupo; } muda(); };
    $("bi-gquim").onchange = (e) => { B.gquim = e.target.value; if (B.gquim && !B.grupo) { B.grupo = "Agrotóxicos"; $("bi-grupo").value = B.grupo; } muda(); };
    $("bi-vig").onchange = async (e) => { B.comVig = e.target.checked; if (B.comVig && !B.vig) await carregaVig(); muda(); };
    segmentado("bi-pontos", (v) => { B.pontos = v; muda(); });
    segmentado("bi-mapa-tipo", (v) => { B.mapa = v; desenhaMapa(); });
    // escolha direta de um sistema (nome, código ou município): a trilha passa a ser só esse sistema
    B.opSistemas = new Map();
    for (const s of [...E.sistemas].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))) B.opSistemas.set(`${s.nome} · ${s.codigo} · ${E.municipios.get(s.ibge) || s.ibge}`, s.codigo);
    $("bi-sistemas-lista").innerHTML = [...B.opSistemas.keys()].map((v) => `<option value="${esc(v)}"></option>`).join("");
    $("bi-sistema").onchange = (e) => {
      const v = e.target.value.trim(), cod = B.opSistemas.get(v) || E.sistemas.find((s) => s.codigo.toUpperCase() === v.toUpperCase())?.codigo;
      if (cod) { e.target.value = ""; aplicaFocoSistema(cod); }
    };
    $("bi-sist-csv").onclick = csvSistema;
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
    $("bi-ranking").onkeydown = (e) => { const tr = e.target.closest("tr[data-chave]"); if (tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); detalha(tr.dataset.chave, tr.dataset.nome); } };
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
    if (B.trilha.some((t) => t.nivel === nivel)) return; // um passo por nível: a trilha inteira filtra
    // unidade que não está no cadastro (sistema ou município só do complemento) não entra na cascata: ignora o clique
    if (NIVEIS_CASCATA.has(nivel) && B.cascata && !B.cascata.opcoes[nivel]?.some(([k]) => k === chave)) return;
    if (nivel === "sistema") { B.trilha.push({ nivel, chave, nome }); B.nivel = "sistema"; desenha(); $("bi-sist-cartao").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    B.trilha.push({ nivel, chave, nome });
    B.nivel = proximoNivel(nivel);
    desenha();
  }
  // Nível de agrupamento depois de escolher uma unidade de `nivel` (o seguinte que ainda não está na trilha).
  function proximoNivel(nivel) {
    const niveis = A.niveisDisponiveis(contexto()).map((n) => n.id);
    const depois = niveis.slice(niveis.indexOf(nivel) + 1).filter((n) => !B.trilha.some((t) => t.nivel === n));
    return depois.includes("municipio") && ["regiao", "escritorio", "saneago", "bacia"].includes(nivel) && !depois.some((n) => ["superintendencia", "regional", "distrito"].includes(n)) ? "municipio" : depois[0] || "sistema";
  }
  const escolhasDaTrilha = () => Object.fromEntries(B.trilha.filter((t) => NIVEIS_CASCATA.has(t.nivel)).map((t) => [t.nivel, t.chave]));
  // Refaz a trilha pelos seletores em cascata: tira as escolhas que deixaram de existir (outra hierarquia, outro
  // modo de bacia, escolha anterior que mudou) e o sistema que ficou fora do recorte. Desenha os seletores.
  function ajustaTrilha() {
    const outros = B.trilha.filter((t) => !NIVEIS_CASCATA.has(t.nivel) && t.nivel !== "sistema");
    const ctx = contexto(), base = E.sistemas.filter((s) => A.noFoco(outros.length ? outros : null, s.codigo, s.ibge, ctx));
    const c = (B.cascata = desenhaCascata("bi-cascata", escolhasDaTrilha(), base));
    const sist = B.trilha.find((t) => t.nivel === "sistema");
    // sistema fora do cadastro (só no complemento) fica enquanto o recorte o aceitar pelo próprio código
    const fica = sist && (ctx.sistemas.has(sist.chave) ? c.sistemas.some((s) => s.codigo === sist.chave) : A.noFoco(c.foco.length ? c.foco : null, sist.chave, undefined, ctx));
    // a ordem da trilha segue a dos cliques; os passos da cascata ficam no lugar e com o nome atualizado
    const nome = new Map(c.foco.map((t) => [t.nivel, t]));
    const nova = B.trilha.filter((t) => (NIVEIS_CASCATA.has(t.nivel) ? nome.has(t.nivel) : t.nivel !== "sistema" || fica)).map((t) => nome.get(t.nivel) || t);
    if (sist && !fica && B.nivel === "sistema") B.nivel = proximoNivel(nova.at(-1)?.nivel || "saneago");
    B.trilha = nova;
  }

  // Foco direto num sistema (busca ou link do painel Água em Goiás).
  function aplicaFocoSistema(codigo) {
    const s = contexto().sistemas.get(codigo);
    if (!s) return false;
    if (!B.pronto) { B.focoPendente = codigo; return true; }
    B.trilha = [{ nivel: "sistema", chave: codigo, nome: s.nome }];
    B.nivel = "sistema";
    desenha();
    $("bi-sist-cartao").scrollIntoView({ block: "start" });
    return true;
  }
  const sistemaFocado = () => B.trilha.find((t) => t.nivel === "sistema")?.chave || null;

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
      for (const [uk, un] of A.unidades(B.nivel, s.codigo, s.ibge, ctx)) { // na bacia, pode ser mais de uma
        const u = porUnid.get(uk) || { chave: uk, nome: un, sistemas: [], pop: 0, cobs: [] };
        u.sistemas.push(s.codigo); u.pop += s.anos[E.ultimoAnoCadastro] || 0; u.cobs.push(c);
        porUnid.set(uk, u);
      }
    }
    r.cadastro = porUnid;
    r.f = f;
    return r;
  }

  // ---------- desenho ----------
  function desenha() {
    if (!B.pronto) return;
    const ctx = contexto();
    ajustaTrilha();
    const niveis = A.niveisDisponiveis(ctx).filter((n) => !B.trilha.some((t) => t.nivel === n.id) || n.id === B.nivel);
    if (!niveis.some((n) => n.id === B.nivel)) B.nivel = niveis.some((n) => n.id === "regiao") ? "regiao" : niveis[0].id;
    opcoes($("bi-nivel"), niveis.map((n) => [n.id, n.nome]), B.nivel);
    $("bi-trilha").innerHTML = [`<button data-i="0">Saneago</button>`, ...B.trilha.map((t, i) => `<span class="sep">›</span>${i === B.trilha.length - 1 ? `<span class="atual">${esc(t.nome)}</span>` : `<button data-i="${i + 1}">${esc(t.nome)}</button>`}`)].join("") +
      `<span class="sep">·</span><span class="sub">por ${esc(nomeNivel(B.nivel).toLowerCase())}</span>`;
    $("bi-chips").innerHTML = [...B.params].map(([k, n]) => `<span class="chip">${esc(n)}<button data-k="${esc(k)}" title="Tirar"><span class="ms">close</span></button></span>`).join("");
    $("bi-vig-cartao").hidden = !B.comVig;
    B.ultimo = calcula();
    desenhaSistema();
    desenhaKpis(); desenhaMapa(); desenhaTendencia(); desenhaGrupos(); desenhaRanking(); desenhaParams(); desenhaVig(); desenhaMatriz(); desenhaForas();
    B.sujo = false;
  }

  function desenhaKpis() {
    const r = B.ultimo, t = r.total;
    const popNC = [...t.sistemasNC].reduce((a, c) => a + (contexto().sistemas.get(c)?.anos[E.ultimoAnoCadastro] || 0), 0);
    // um sistema em duas bacias aparece nas duas unidades: no total, conta uma vez
    const porSist = new Map(); for (const u of r.cadastro.values()) u.sistemas.forEach((s, i) => porSist.set(s, u.cobs[i]));
    const cob = M.soma([...porSist.values()]);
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
    const m = Mapas.desenha({ geo: B.geo, r: B.ultimo, nivel: B.nivel, modo: B.mapa, foco: filtros().foco, ctx: contexto(), msb: E.msb, id: "bi" });
    $("bi-mapa-titulo").textContent = m.titulo;
    $("bi-mapa-sub").textContent = m.sub;
    $("bi-mapa").innerHTML = m.svg;
    $("bi-mapa-legenda").innerHTML = m.legenda;
    $("bi-mapa").onclick = (e) => {
      const c = e.target.closest("[data-chave]");
      if (c) return detalha(c.dataset.chave, c.dataset.nome);
      const el = e.target.closest("[data-mun]");
      if (el) {
        const ib = el.dataset.mun;
        if (!B.ultimo.municipios.has(ib)) return; // município sem análise no recorte (ou fora dele)
        if (["saneago", "sistema", "municipio"].includes(B.nivel)) return detalha(ib, E.municipios.get(ib) || ib, "municipio");
        const u = B.ultimo.unidades.get(Mapas.dominante(B.ultimo).get(ib)?.chave);
        if (u) detalha(u.chave, u.nome, B.nivel);
      }
    };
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
      `<tr data-chave="${esc(x.chave)}" data-nome="${esc(x.nome)}" tabindex="0"><td>${esc(x.nome)}${x.sub ? ` <span class="cod">${esc(x.sub)} · ${esc(x.chave)}</span>` : ""}</td><td class="num">${fmt(x.sistemas)}</td><td class="num">${fmt(x.pop)}</td><td class="num">${fmt(x.avaliados)}</td><td class="num">${fmt(x.fora)}</td><td><span class="taxa-barra"><i style="width:${((x.taxa || 0) / maxT) * 100}%"></i></span>${pct1(x.taxa)}</td><td class="num">${fmt(x.sistemasNC)}</td><td>${x.cob == null ? "—" : `<span class="barra-pct"><i style="width:${x.cob * 100}%"></i></span>${pct(x.cob)}`}</td>${B.comVig ? `<td class="num">${x.ecoli == null ? "—" : `${pct1(x.ecoli)} (${fmt(x.ecoliN)})`}</td>` : ""}</tr>`).join("")}</tbody>`;
  }
  function csvRanking() {
    const l = linhasRanking();
    const cab = ["Unidade", "Código", "Sistemas", "População", "Análises avaliadas", "Acima do VMP", "Taxa acima do VMP (%)", "Sistemas com NC", "Semestrais completos 10 anos (%)", "E. coli presente na vigilância (%)"];
    const n = (x, d = 2) => (x == null ? "" : (x * 100).toFixed(d).replace(".", ","));
    baixa(new Blob([M.csv([cab, ...l.map((x) => [x.nome, x.chave, x.sistemas, x.pop, x.avaliados, x.fora, n(x.taxa), x.sistemasNC, n(x.cob, 1), n(x.ecoli)])])], { type: "text/csv;charset=utf-8" }), `bi-saneago-${B.nivel}.csv`);
  }

  // ---------- um sistema: todos os parâmetros com o VMP (como no painel Água em Goiás) ----------
  function linhasSistema() {
    const f = filtros();
    return A.tabelaParametros([{ dados: E.semestral, origem: "SISAGUA" }, { dados: E.comp.valem, origem: "PDF" }], f, contexto());
  }
  function desenhaSistema() {
    const cod = sistemaFocado(), cartao = $("bi-sist-cartao");
    cartao.hidden = !cod;
    if (!cod) return;
    const s = contexto().sistemas.get(cod), mun = s ? E.municipios.get(s.ibge) || s.ibge : "";
    const l = linhasSistema(), fora = l.filter((p) => p.fora).length;
    const rotPontos = { tratada: "água tratada", captacao: "captação (água bruta: VMP só de comparação)", todos: "todos os pontos" }[B.pontos];
    $("bi-sist-titulo").textContent = `Parâmetros de ${s?.nome || cod}`;
    // bacia do sistema: sempre pela captação (o modo escolhido vale para o agrupamento, não para o sistema)
    const bc = E.bacias?.sistemas?.[cod], bm = E.bacias?.municipios?.[s?.ibge];
    const bacia = !E.bacias ? "" : bc ? ` · bacia ${bc.bacias.map((b) => E.bacias.nomes[b]).join(" e ")} (captação${bc.proxima ? `, a mais próxima até ${E.bacias.raioKm} km` : ""})` : bm?.sede ? ` · bacia ${E.bacias.nomes[bm.sede]} (sede do município: sem ponto de captação válido no SISAGUA)` : "";
    $("bi-sist-sub").textContent = `${cod}${s?.tipo ? " · " + s.tipo : ""} · ${mun}${bacia} · ${B.anoIni}–${B.anoFim} · ${rotPontos}${s?.anos?.[E.ultimoAnoCadastro] ? ` · população ${fmt(s.anos[E.ultimoAnoCadastro])} (cadastro ${E.ultimoAnoCadastro})` : ""}. ${fmt(l.length)} parâmetro(s), ${fmt(fora)} com resultado acima do VMP.`;
    const painel = $("bi-sist-painel");
    painel.hidden = !s?.ibge;
    if (s?.ibge) painel.href = `../#m=${encodeURIComponent(s.ibge)}&aba=semestral&sistema=${encodeURIComponent(cod)}`;
    const data = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
    const ult = (u) => !u ? "—" : u.aval === "abaixoLD" ? `&lt; LD/LQ <span class="cod">${data(u.data)}</span>` : `${num(u.resultado)} <span class="cod">${data(u.data)}</span>`;
    $("bi-sist-tabela").innerHTML = l.length ? `<thead><tr><th>Grupo</th><th>Parâmetro</th><th>VMP</th><th>Análises</th><th>&lt; LD/LQ</th><th>Acima do VMP</th><th>Taxa</th><th>Maior resultado</th><th>Último resultado</th></tr></thead><tbody>${l.map((p) =>
      `<tr${p.fora ? ` class="linha-fora"` : ""}><td>${esc(p.grupo)}</td><td>${esc(p.nome)}</td><td class="num">${p.vmp == null ? "—" : `${num(p.vmp)} ${esc(p.unidade)}`}</td><td class="num">${fmt(p.avaliados)}</td><td class="num">${fmt(p.abaixoLD)}</td><td class="num ${p.fora ? "fora" : ""}">${fmt(p.fora)}</td><td class="num">${pct1(p.taxa)}</td><td class="num">${p.max ? `${num(p.max.resultado)}${p.max.razao ? ` <span class="cod">${p.max.razao.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}× VMP${A.suspeito(p.max.razao) ? " ⚠" : ""}</span>` : ""}` : "—"}</td><td class="num">${ult(p.ultimo)}</td></tr>`).join("")}</tbody>`
      : `<tbody><tr><td class="vazio">Sem análises deste sistema no filtro (anos, pontos, origem e parâmetros).</td></tr></tbody>`;
  }
  function csvSistema() {
    const cod = sistemaFocado(); if (!cod) return;
    const n = (x) => (x == null || isNaN(x) ? "" : String(x).replace(".", ","));
    const cab = ["Grupo", "Parâmetro", "VMP", "Unidade", "Análises avaliadas", "Abaixo do LD/LQ", "Acima do VMP", "Taxa acima do VMP (%)", "Maior resultado", "Maior resultado/VMP", "Data do maior", "Último resultado (−1 = abaixo do LD/LQ)", "Data do último", "Ponto do último"];
    const linhas = linhasSistema().map((p) => [p.grupo, p.nome, n(p.vmp), p.unidade, p.avaliados, p.abaixoLD, p.fora, p.taxa == null ? "" : n((p.taxa * 100).toFixed(2)), n(p.max?.resultado), p.max?.razao ? n(p.max.razao.toFixed(2)) : "", p.max?.data?.slice(0, 10) || "", n(p.ultimo?.resultado), p.ultimo?.data?.slice(0, 10) || "", p.ultimo?.ponto || ""]);
    baixa(new Blob([M.csv([cab, ...linhas])], { type: "text/csv;charset=utf-8" }), `parametros-${cod}-${B.anoIni}-${B.anoFim}.csv`);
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
      `<tr><td>${esc(String(r.data || "").slice(0, 10))}</td><td>${esc(ctx.sistemas.get(r.forma)?.nome || r.forma)} <span class="cod">${r.forma}</span></td><td>${esc(E.municipios.get(r.ibge) || r.ibge)}</td><td>${esc(r.ponto)}</td><td>${esc(r.grupo)}</td><td>${esc(r.parametro)}</td><td class="num">${num(r.resultado)}</td><td class="num">${num(r.vmp)} ${esc(r.unidade || "")}</td><td class="num"${r.suspeito ? ` title="${A.SUSPEITO} vezes o VMP ou mais: provável erro de lançamento (unidade)"` : ""}>${r.razao ? r.razao.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"}${r.suspeito ? " ⚠" : ""}</td><td>${esc(r.origem)}</td></tr>`).join("")}</tbody>`;
  }
  function csvForas() {
    const ctx = contexto();
    const cab = ["Ano", "Semestre", "Data da coleta", "Código do sistema", "Sistema", "Código IBGE", "Município", "Região (microrregião)", "Escritório (SISAGUA)", "Ponto", "Grupo", "Parâmetro", "Classe de agrotóxico", "Resultado", "VMP", "Unidade", "Resultado/VMP", "Provável erro de lançamento", "Origem"];
    const n = (x) => (x == null ? "" : String(x).replace(".", ","));
    const linhas = B.ultimo.foras.map((r) => { const s = ctx.sistemas.get(r.forma); return [r.ano, r.semestre, String(r.data || "").slice(0, 10), r.forma, s?.nome || "", r.ibge, E.municipios.get(r.ibge) || "", E.msb[r.ibge] || "", s?.escritorios.join(", ") || "", r.ponto, r.grupo, r.parametro, A.agrotoxico(r.parametro)?.classe || "", n(r.resultado), n(r.vmp), r.unidade || "", r.razao ? r.razao.toFixed(2).replace(".", ",") : "", r.suspeito ? "sim" : "", r.origem]; });
    baixa(new Blob([M.csv([cab, ...linhas])], { type: "text/csv;charset=utf-8" }), `acima-do-vmp-saneago-${B.anoIni}-${B.anoFim}.csv`);
  }

  return { abre, desenha, focaSistema: aplicaFocoSistema, get sujo() { return B.sujo; }, set sujo(v) { B.sujo = v; }, estado: B };
})();
window.BI = BI;
