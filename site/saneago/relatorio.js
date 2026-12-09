// Aba Relatório: opções, montagem (relatorio-dados.js), desenho do documento e impressão em PDF pelo navegador.
// Usa o estado da página (E, M, Cofre e auxiliares de app.js), a análise (analise.js) e os mapas (mapas.js).
"use strict";
const Rel = (() => {
  const A = window.Analise, D = window.RelatorioDados;
  const R = { pronto: false, pontos: "tratada", dados: "todos", pmodo: "todos", params: new Map(), lista: null, geo: null, vig: null, rel: null };
  const nomeNivel = (id) => A.NIVEIS.find((n) => n.id === id)?.nome || id;
  const { pct, num, vezes } = D;
  const data = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—");
  const SITUACAO = { fora: "acima do VMP", conforme: "dentro do VMP", abaixoLD: "abaixo do LD/LQ", semValor: "sem valor", semRef: "sem VMP" };

  // ---------- formulário ----------
  function abre() {
    if (!R.pronto) { montaControles(); R.pronto = true; }
    else recorte(); // a hierarquia pode ter mudado na aba Banco
  }
  // o modo da bacia mudou no BI: refaz os seletores na próxima vez
  function baciaMudou() { if (R.pronto) recorte(); }
  function opcoes(sel, lista, valor) { sel.innerHTML = lista.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join(""); if (valor != null && lista.some(([v]) => String(v) === String(valor))) sel.value = valor; }
  function segmentado(id, aoMudar) {
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      $(id).querySelectorAll("button").forEach((x) => x.classList.toggle("ativo", x === b));
      aoMudar(b.dataset.v);
    });
  }
  // Recorte em cascata (Bacia, Microrregião, Superintendência, Regional, Distrito, Escritório, Município: cada um em
  // "Todas" ou numa escolha) e, por último, o sistema (todos ou um), com busca. R.esc = escolhas; R.cascata = resultado.
  function recorte() {
    R.cascata = desenhaCascata("rel-cascata", R.esc || {}, E.sistemas);
    R.esc = R.cascata.escolhas;
    unidadesAbrangencia();
  }
  // Sistemas que ficam no recorte (com o município ao lado, para achar fácil).
  // R.unidades = [[código, rótulo, texto de busca]]; o campo de busca filtra a lista enquanto se digita.
  function unidadesAbrangencia() {
    R.unidades = R.cascata.sistemas.map((s) => {
      const mun = E.municipios.get(s.ibge) || s.ibge;
      return [s.codigo, `${s.nome} — ${mun} (${s.codigo})`, semAcento([s.nome, s.codigo, mun, ...s.etas].join(" ")).toLowerCase()];
    }).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
    filtraUnidades();
  }
  // Sem texto: "Todos os sistemas" e a lista. Com texto: só os sistemas com todas as palavras (sem acento, em qualquer
  // ordem); mantém o escolhido se ele continua na lista, senão o primeiro. Sem nenhum, o relatório não é gerado.
  function filtraUnidades() {
    const sel = $("rel-abr-unidade"), texto = $("rel-abr-busca").value.trim(), termos = semAcento(texto).toLowerCase().split(/\s+/).filter(Boolean);
    const lista = R.unidades.filter(([, , t]) => termos.every((x) => t.includes(x)));
    if (termos.length && !lista.length) { sel.innerHTML = `<option value="">Nenhum sistema com “${esc(texto)}” no recorte</option>`; R.semSistema = true; niveisQuebra(); return; }
    R.semSistema = false;
    // sem busca, vale a escolha feita na lista (ou "Todos"), não a que a busca escolheu sozinha
    opcoes(sel, [...(termos.length ? [] : [["", `Todos os sistemas do recorte (${fmt(R.unidades.length)})`]]), ...lista.map(([k, r]) => [k, r])], termos.length ? sel.value : R.sistemaManual || "");
    sel.title = termos.length ? `${fmt(lista.length)} de ${fmt(R.unidades.length)}` : "";
    niveisQuebra();
  }
  // "Detalhar por": os níveis disponíveis, menos os já escolhidos no recorte.
  function niveisQuebra() {
    const escolhidos = new Set(Object.keys(R.esc || {})), sist = !!$("rel-abr-unidade").value, atual = $("rel-quebra").value;
    if (sist) escolhidos.add("sistema");
    const lista = A.niveisDisponiveis(contexto()).filter((n) => !escolhidos.has(n.id)).map((n) => [n.id, n.id === "saneago" ? "Sem detalhamento (só o total)" : n.nome]);
    const padrao = sist ? "saneago" : escolhidos.has("municipio") ? "sistema" : escolhidos.size ? "municipio" : "regiao";
    opcoes($("rel-quebra"), lista, lista.some(([v]) => v === atual) && R.quebraEscolhida ? atual : padrao);
  }
  function montaControles() {
    recorte();
    const anos = []; for (let a = 2014; a <= E.ultimo.ano; a++) anos.push(a);
    opcoes($("rel-ano-ini"), anos.map((a) => [a, a]), E.ultimo.ano - 9);
    opcoes($("rel-ano-fim"), anos.map((a) => [a, a]), E.ultimo.ano);
    opcoes($("rel-grupo"), M.GRUPOS.map((g) => [g, g]), M.GRUPOS[0]);
    opcoes($("rel-classe"), [["", "Todas as classes"], ...[...new Set(A.AGROTOXICOS.map((x) => x[1]))].sort().map((c) => [c, c])], "");
    opcoes($("rel-gquim"), [["", "Todos os grupos químicos"], ...[...new Set(A.AGROTOXICOS.map((x) => x[2]))].sort().map((c) => [c, c])], "");
    $("rel-cascata").onchange = (e) => {
      const sel = e.target;
      if (sel.dataset.modo != null) { E.baciaModo = sel.value; if (window.BI?.estado) BI.estado.sujo = true; }
      else if (sel.dataset.nivel) { if (sel.value) R.esc[sel.dataset.nivel] = sel.value; else delete R.esc[sel.dataset.nivel]; }
      recorte();
    };
    $("rel-abr-unidade").addEventListener("change", () => { R.sistemaManual = $("rel-abr-unidade").value; niveisQuebra(); });
    $("rel-abr-busca").addEventListener("input", filtraUnidades);
    $("rel-abr-busca").addEventListener("keydown", (e) => { if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); $("rel-abr-unidade").focus(); } });
    $("rel-quebra").onchange = () => { R.quebraEscolhida = true; };
    segmentado("rel-pontos", (v) => (R.pontos = v));
    segmentado("rel-dados", (v) => (R.dados = v));
    segmentado("rel-pmodo", (v) => {
      R.pmodo = v;
      $("rel-c-grupo").hidden = v !== "grupo"; $("rel-c-classe").hidden = $("rel-c-gquim").hidden = v !== "agro";
      $("rel-c-param").hidden = v !== "lista"; $("rel-chips").hidden = v !== "lista";
      if (v === "lista") listaParams();
    });
    $("rel-chips").hidden = true;
    $("rel-param").addEventListener("change", (e) => {
      const nome = e.target.value.trim(), k = A.chaveParam(nome);
      if (R.lista?.has(k)) { R.params.set(k, R.lista.get(k).nome); e.target.value = ""; desenhaChips(); }
    });
    $("rel-chips").onclick = (e) => { const b = e.target.closest("button[data-k]"); if (b) { R.params.delete(b.dataset.k); desenhaChips(); } };
    $("rel-gerar").onclick = gera;
    $("rel-imprimir").onclick = () => window.print();
    $("rel-csv").onclick = csvTodos;
  }
  function listaParams() {
    if (R.lista) return;
    const nomes = new Map();
    for (const { r } of A.registros([{ dados: E.semestral }, { dados: E.comp.valem }])) {
      const k = A.chaveParam(r.parametro), x = nomes.get(k) || { n: new Map(), g: r.grupo };
      x.n.set(r.parametro, (x.n.get(r.parametro) || 0) + 1); nomes.set(k, x);
    }
    R.lista = new Map([...nomes].map(([k, x]) => [k, { nome: [...x.n].sort((a, b) => b[1] - a[1])[0][0], grupo: x.g }]));
    $("rel-params-lista").innerHTML = [...R.lista.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((p) => `<option value="${esc(p.nome)}">${esc(p.grupo)}</option>`).join("");
  }
  function desenhaChips() {
    $("rel-chips").innerHTML = [...R.params].map(([k, n]) => `<span class="chip">${esc(n)}<button data-k="${esc(k)}" title="Tirar"><span class="ms">close</span></button></span>`).join("");
  }
  function opcoesDoFormulario() {
    const sel = $("rel-abr-unidade");
    let anoIni = +$("rel-ano-ini").value, anoFim = +$("rel-ano-fim").value;
    if (anoIni > anoFim) [anoIni, anoFim] = [anoFim, anoIni];
    const sist = sel.value ? [{ nivel: "sistema", chave: sel.value, nome: E.sistemas.find((s) => s.codigo === sel.value)?.nome || sel.value }] : [];
    return {
      foco: [...R.cascata.foco, ...sist], baciaModo: E.baciaModo,
      quebra: $("rel-quebra").value, anoIni, anoFim, pontos: R.pontos, origem: $("rel-origem").value, dados: R.dados,
      vigilancia: $("rel-vig").checked, mapas: [...$("rel-mapas").querySelectorAll("input:checked")].map((i) => i.value),
      params: { modo: R.pmodo, grupo: $("rel-grupo").value, classe: $("rel-classe").value, grupoQuimico: $("rel-gquim").value, lista: [...R.params.keys()], nomes: [...R.params.values()] },
    };
  }
  const msg = (t, classe = "") => { $("rel-msg").className = `sub ${classe}`; $("rel-msg").innerHTML = t; };

  // Como a bacia foi definida (parágrafo de fontes do relatório).
  function baciaTexto(modo) {
    const base = "Bacias são as 11 Unidades de Planejamento e Gestão de Recursos Hídricos (UPGRHs) do Plano Estadual de Recursos Hídricos de Goiás (SEMAD).";
    if (modo === "sede") return `${base} Cada sistema fica na bacia da sede do seu município.`;
    if (modo === "toca") return `${base} Cada sistema conta em todas as bacias em que o seu município tem área (ao menos 1% do território); por isso, a soma das bacias pode passar do total.`;
    return `${base} Cada sistema fica na bacia dos seus pontos de captação cadastrados no SISAGUA (ano mais recente com coordenada). Pontos a mais de ${E.bacias?.raioKm ?? 20} km do município foram descartados; ponto fora de todas as bacias ficou com a mais próxima até essa distância. Sistema sem ponto válido ficou com a bacia da sede do município. Sistema com captação em mais de uma bacia conta em cada uma; por isso, a soma das bacias pode passar do total.`;
  }

  // ---------- geração ----------
  async function carregaGeo() {
    if (R.geo) return;
    R.geo = window.BI?.estado?.geo || (await (await fetch("geo/go-municipios.json")).json());
  }
  async function carregaVig() {
    if (R.vig) return;
    if (window.BI?.estado?.vig) { R.vig = BI.estado.vig; return; }
    R.vig = (await Cofre.busca("saneago-vigilancia")).registros;
    if (window.BI?.estado && !BI.estado.vig) BI.estado.vig = R.vig; // o BI aproveita
  }
  const fontes = () => [{ dados: E.semestral, origem: "SISAGUA" }, { dados: E.comp.valem, origem: "PDF" }];
  // contexto com o modo de bacia escolhido na geração: trocar o modo depois (aqui ou no BI) não muda o relatório nem o CSV
  const ctxDe = (op) => ({ ...contexto(), baciaModo: op.baciaModo });
  async function gera() {
    const op = opcoesDoFormulario();
    if (R.semSistema) return msg("Nenhum sistema do recorte corresponde à busca. Ajuste o texto digitado ou apague a busca.", "ruim");
    if (op.params.modo === "lista" && !op.params.lista.length) return msg("Escolha ao menos um parâmetro, ou mude para Todos.", "ruim");
    $("rel-gerar").disabled = true;
    msg(`<span class="ms gira">progress_activity</span> Montando o relatório…`);
    await new Promise((ok) => setTimeout(ok, 30));
    try {
      if (op.mapas.length) await carregaGeo();
      if (op.vigilancia) await carregaVig().catch((e) => { console.error(e); op.vigilancia = false; });
      const t0 = performance.now();
      const rel = D.monta(op, { fontes: fontes(), vig: op.vigilancia ? R.vig : null, ctx: ctxDe(op), sistemas: E.sistemas, pres: E.pres, ultimo: E.ultimo, ultimoAnoCadastro: E.ultimoAnoCadastro, atualizado: E.atualizado, hoje: new Date() });
      R.rel = rel;
      $("rel-doc").innerHTML = documento(rel);
      const e = rel.estimativa;
      msg(`Pronto em ${((performance.now() - t0) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s: cerca de <b>${fmt(e.paginas)} páginas</b>, ${fmt(rel.paramsDoRelatorio.length)} parâmetros.` +
        (e.paginas > 300 ? ` É bastante papel: para menos páginas, detalhe por um nível mais alto ou escolha <i>Só acima do VMP</i>.` : "") +
        (e.listagemNoCsv ? ` A lista de cada resultado (${fmt(rel.total.registros)}) não cabe no relatório: está no botão <b>CSV com todos os resultados</b>.` : "") +
        (op.vigilancia || !$("rel-vig").checked ? "" : " A vigilância não carregou e ficou de fora."));
      $("rel-imprimir").disabled = $("rel-csv").disabled = false;
      $("rel-doc").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      console.error(e);
      msg(`Não deu para montar o relatório: ${esc(e.message)}`, "ruim");
    } finally { $("rel-gerar").disabled = false; }
  }
  // Todos os resultados do recorte, um por linha (é o anexo quando a listagem não cabe no relatório).
  function csvTodos() {
    const rel = R.rel; if (!rel) return;
    const ctx = ctxDe(rel.op), n = (x) => (x == null ? "" : String(x).replace(".", ","));
    const cab = ["Ano", "Semestre", "Data da coleta", "Código do sistema", "Sistema", "Código IBGE", "Município", `${nomeNivel(rel.quebra)}`, "Ponto", "Grupo", "Parâmetro", "Classe de agrotóxico", "Resultado", "VMP", "Unidade", "Situação", "Resultado/VMP", "Provável erro de lançamento", "Origem"];
    const linhas = [];
    for (const { r, origem } of A.registros(fontes())) {
      if (!A.passa(r, origem, rel.f, ctx)) continue;
      const ibge = A.ibgeDe(r, ctx), s = ctx.sistemas.get(r.forma), aval = A.avalia(r.resultado, r.vmp), razao = r.vmp && aval !== "abaixoLD" ? r.resultado / r.vmp : null;
      linhas.push([r.ano, r.semestre, String(r.data || "").slice(0, 10), r.forma, s?.nome || "", ibge, E.municipios.get(ibge) || "", A.unidades(rel.quebra, r.forma, ibge, ctx).map((u) => u[1]).join(" / "), r.ponto, r.grupo, r.parametro, A.agrotoxico(r.parametro)?.classe || "",
        n(r.resultado), n(r.vmp), r.unidade || "", SITUACAO[aval], razao == null ? "" : razao.toFixed(3).replace(".", ","), aval === "fora" && A.suspeito(razao) ? "sim" : "", r.origem?.tipo || origem]);
    }
    baixa(new Blob([M.csv([cab, ...linhas])], { type: "text/csv;charset=utf-8" }), `resultados-semestral-${slug(rel.abrangencia.curto)}-${rel.op.anoIni}-${rel.op.anoFim}.csv`);
  }
  const pid = (p) => `p-${R.rel?.params.indexOf(p) ?? 0}-${slug(p.chave)}`; // âncora do parâmetro (a chave tem espaço e vírgula)
  const slug = (s) => semAcento(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "saneago";

  // ---------- documento ----------
  const tabela = (cab, linhas, classe = "") => !linhas.length ? `<p class="vazio">Nada no recorte.</p>` :
    `<table class="tab-doc ${classe}"><thead><tr>${cab.map((c) => `<th${/^(Resultados|Avaliados|Acima|Taxa|Abaixo|Sistemas|População|Exigíveis|Completos|Incompletos|Ausentes|Amostras|Fora|Resultado|VMP|×|Maior|Parâmetros|Semestres|%)/.test(c) ? ` class="num"` : ""}>${c}</th>`).join("")}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => (typeof c === "object" && c ? `<td class="${c.c || ""}">${c.v}</td>` : `<td>${c ?? "—"}</td>`)).join("")}</tr>`).join("")}</tbody></table>`;
  const N = (v) => ({ v, c: "num" }); // célula numérica
  const razaoCel = (razao) => N(razao == null ? "—" : `${vezes(razao)}${A.suspeito(razao) ? " ⚠" : ""}`);
  const paragrafos = (l) => l.map((t) => `<p>${esc(t)}</p>`).join("");

  function documento(rel) {
    const op = rel.op, t = rel.total, detalha = rel.quebra !== "saneago", nv = nomeNivel(rel.quebra);
    const secoes = [];
    const sec = (id, titulo, corpo) => { secoes.push({ id, titulo }); return `<section class="sec" id="${id}"><h2>${secoes.length}. ${titulo}</h2>${corpo}</section>`; };
    let corpo = "";

    // 1. método
    const filtros = D.descricaoFiltros(op);
    const nPdf = E.comp.valem.length;
    corpo += sec("r-metodo", "Escopo, fontes e método",
      `<h3>Recorte</h3><dl class="filtros-doc">${filtros.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` +
      `<h3>Fontes</h3>` + paragrafos([
        `Controle semestral e vigilância do SISAGUA, publicados no portal de dados abertos do Ministério da Saúde, na versão baixada em ${rel.atualizado ? new Date(rel.atualizado).toLocaleDateString("pt-BR") : "—"}. Sistemas da Saneago pelo cadastro do SISAGUA de ${E.ultimoAnoCadastro}.`,
        nPdf ? `Este navegador tem ${fmt(nPdf)} resultados do complemento (formulário semestral do SISAGUA em PDF e planilhas do laboratório). Eles só valem para os semestres que não estão no SISAGUA e aparecem com a origem "PDF" ou "Laboratório".` : "Não há complemento neste navegador: todos os resultados vêm do SISAGUA.",
        `Regiões são as Microrregiões de Saneamento Básico (Lei Complementar estadual nº 182/2023). O escritório regional é o informado no SISAGUA${Object.keys(E.banco.hierarquia || {}).length ? "; superintendência, regional e distrito vêm da planilha importada na aba Banco" : ""}.`,
        ...(op.quebra === "bacia" || op.foco.some((t) => t.nivel === "bacia") ? [baciaTexto(op.baciaModo)] : []),
      ]) +
      `<h3>Regras</h3>` + paragrafos([
        "O VMP é o valor máximo permitido que vem em cada registro do SISAGUA (Portaria GM/MS nº 888/2021). Um resultado fica acima do VMP quando é maior que ele.",
        "Resultado −1 significa abaixo do limite de detecção ou de quantificação: conta como dentro do VMP. Entram na conta os resultados que têm valor e VMP; a taxa é a parte deles que ficou acima do VMP.",
        "O VMP vale para a água tratada: saída do tratamento, sistema de distribuição e ponto de consumo. Na captação, a água ainda é bruta, e o VMP serve só de comparação.",
        `Resultado com ${A.SUSPEITO} vezes o VMP ou mais aparece com ⚠. Quase sempre é erro de lançamento, como unidade trocada, mas conta como está no SISAGUA.`,
        "A classe de uso e o grupo químico dos agrotóxicos seguem a classificação usada neste painel para os agrotóxicos do Anexo 9 da Portaria GM/MS nº 888/2021.",
      ]) + (rel.estimativa.listagemNoCsv ? `<p class="aviso-doc">A lista de cada um dos ${fmt(t.registros)} resultados não entra neste documento (passaria de ${fmt(D.LIMITE_LISTAGEM)} linhas). Ela está no CSV "todos os resultados", gerado junto com este relatório.</p>` : ""));

    // 2. resumo
    const cob = rel.cobertura.total;
    const kpis = [
      ["Resultados avaliados", fmt(t.avaliados), `${fmt(t.abaixoLD)} abaixo do LD/LQ`],
      ["Acima do VMP", fmt(t.fora), `taxa ${pct(A.taxa(t))}`],
      ["Sistemas com resultado acima do VMP", fmt(t.sistemasNC.size), `de ${fmt(t.sistemas.size)} com análise`],
      ["Parâmetros acima do VMP", fmt(t.paramsNC.size), `de ${fmt(t.params.size)} analisados`],
      ["Semestrais completos", pct(cob.pct, 1), `${fmt(cob.completo)} de ${fmt(cob.exigiveis)} exigíveis`],
    ];
    if (rel.vig?.total.ecoli?.avaliadas) { const ec = rel.vig.total.ecoli; kpis.push(["E. coli na vigilância", pct(ec.fora / ec.avaliadas), `${fmt(ec.fora)} em ${fmt(ec.avaliadas)} amostras`]); }
    corpo += sec("r-resumo", "Resumo",
      `<div class="kpis-doc">${kpis.map(([a, b, c]) => `<div><small>${a}</small><b>${b}</b><span>${c}</span></div>`).join("")}</div>` + paragrafos(rel.textos.resumo) +
      (detalha ? `<h3>Por ${esc(nv.toLowerCase())}</h3>` + tabela(["Unidade", "Sistemas", "Avaliados", "Acima do VMP", "Taxa", "Parâmetros acima"],
        rel.unidades.map((u) => [esc(u.nome), N(fmt(u.est.sistemas.size)), N(fmt(u.est.avaliados)), N(fmt(u.est.fora)), N(pct(A.taxa(u.est))), N(fmt(u.est.paramsNC.size))])) : ""));

    // 3. entrega
    const sems = rel.cobertura.semestres;
    corpo += sec("r-entrega", "Entrega dos semestrais", paragrafos(rel.textos.cobertura) +
      `<p class="nota-doc">Semestres considerados: ${sems.length ? `${sems[0].chave} a ${sems.at(-1).chave}` : "nenhum"} (o semestre em curso não é exigível).</p>` +
      tabela([detalha ? "Unidade" : "Recorte", "Sistemas", "População", "Exigíveis", "Completos", "Incompletos", "Ausentes", "% completos"],
        rel.cobertura.unidades.map((u) => [esc(u.nome), N(fmt(u.sistemas)), N(fmt(u.pop)), N(fmt(u.cob.exigiveis)), N(fmt(u.cob.completo)), N(fmt(u.cob.incompleto)), N(fmt(u.cob.ausente)), N(pct(u.cob.pct, 1))])));

    // 4. mapas
    if (op.mapas.length) {
      const nvMapa = detalha ? rel.quebra : "municipio";
      const r = nvMapa === rel.quebra ? rel.agregado : A.agrega(fontes(), rel.f, nvMapa, contexto());
      corpo += sec("r-mapas", "Mapas", `<p>Os mapas usam os resultados avaliados do recorte, por ${esc(nomeNivel(nvMapa).toLowerCase())}.</p>` +
        op.mapas.map((modo, i) => {
          const m = Mapas.desenha({ geo: R.geo, r, nivel: nvMapa, modo, foco: rel.f.foco, ctx: ctxDe(rel.op), msb: E.msb, id: `rel-m${i}`, interativo: false });
          return `<figure class="figura-mapa"><figcaption><b>Mapa ${i + 1}. ${m.titulo}</b><span>${esc(m.sub)}</span></figcaption><div class="mapa-doc"><div class="mapa">${m.svg}</div><div class="mapa-legenda">${m.legenda}</div></div></figure>`;
        }).join(""));
    }

    // 5. grupos
    const paramsDoGrupo = (g) => (op.dados === "fora" ? g.params.filter((p) => p.est.fora) : g.params);
    corpo += sec("r-grupos", "Resultados por grupo de parâmetros", paragrafos(rel.textos.grupos) +
      tabela(["Grupo", "Parâmetros", "Parâmetros acima", "Resultados", "Abaixo do LD/LQ", "Avaliados", "Acima do VMP", "Taxa"],
        rel.grupos.map((g) => [esc(g.grupo), N(fmt(g.params.length)), N(fmt(g.est.paramsNC.size)), N(fmt(g.est.registros)), N(fmt(g.est.abaixoLD)), N(fmt(g.est.avaliados)), N(fmt(g.est.fora)), N(pct(A.taxa(g.est)))])) +
      rel.grupos.map((g) => `<div class="grupo-doc"><h3>${esc(g.grupo)}</h3>` +
        tabela(["Parâmetro", "VMP", "Resultados", "Abaixo do LD/LQ", "Acima do VMP", "Taxa", "Maior × VMP"],
          paramsDoGrupo(g).map((p) => [`<a href="#${pid(p)}">${esc(p.nome)}</a>`, N(p.vmps[0]?.vmp != null ? `${num(p.vmps[0].vmp)} ${esc(p.vmps[0].unidade)}` : "—"), N(fmt(p.est.registros)), N(fmt(p.est.abaixoLD)), N(fmt(p.est.fora)), N(pct(A.taxa(p.est))), razaoCel(p.max?.razao)])) +
        (op.dados === "fora" && g.params.length > paramsDoGrupo(g).length ? `<p class="nota-doc">${fmt(g.params.length - paramsDoGrupo(g).length)} parâmetro(s) do grupo sem resultado acima do VMP não aparecem nesta tabela.</p>` : "") +
        (detalha ? `<h4>${esc(g.grupo)} por ${esc(nv.toLowerCase())}</h4>` + tabela(["Unidade", "Avaliados", "Acima do VMP", "Taxa"], g.porUnidade.filter((u) => op.dados !== "fora" || u.est.fora).map((u) => [esc(u.nome), N(fmt(u.est.avaliados)), N(fmt(u.est.fora)), N(pct(A.taxa(u.est)))])) : "") + `</div>`).join(""));

    // 6. acima do VMP
    const pf = rel.params.filter((p) => p.est.fora).sort((a, b) => b.est.fora - a.est.fora);
    corpo += sec("r-foras", "Resultados acima do VMP", paragrafos(rel.textos.foras) + (t.fora ?
      `<h3>Por parâmetro</h3>` + tabela(["Parâmetro", "Grupo", "Acima do VMP", "Avaliados", "Taxa", "Sistemas", "Maior × VMP"],
        pf.map((p) => [`<a href="#${pid(p)}">${esc(p.nome)}</a>`, esc(p.grupo), N(fmt(p.est.fora)), N(fmt(p.est.avaliados)), N(pct(A.taxa(p.est))), N(fmt(p.est.sistemasNC.size)), razaoCel(p.max?.razao)])) +
      (detalha ? `<h3>Por ${esc(nv.toLowerCase())}</h3>` + tabela(["Unidade", "Acima do VMP", "Avaliados", "Taxa", "Sistemas com resultado acima", "Parâmetros acima"],
        rel.unidades.filter((u) => u.est.fora).map((u) => [esc(u.nome), N(fmt(u.est.fora)), N(fmt(u.est.avaliados)), N(pct(A.taxa(u.est))), N(fmt(u.est.sistemasNC.size)), N(fmt(u.est.paramsNC.size))])) : "") : ""));

    // 7. parâmetro a parâmetro
    const porGrupo = new Map();
    for (const p of rel.paramsDoRelatorio) (porGrupo.get(p.grupo) || porGrupo.set(p.grupo, []).get(p.grupo)).push(p);
    let gi = 0;
    const nParams = secoes.length + 1; // o corpo é montado antes de sec() registrar a seção
    corpo += sec("r-params", "Parâmetro a parâmetro",
      `<p>${op.dados === "fora" ? "Entram aqui só os parâmetros com resultado acima do VMP no recorte." : "Entram aqui todos os parâmetros analisados no recorte."} Em cada um: ${(() => { const x = ["o resumo", "a série por semestre (com dois semestres ou mais)", ...(detalha ? [`a tabela por ${esc(nv.toLowerCase())}`] : []), "a lista dos resultados acima do VMP", ...(rel.listar ? ["a lista de todos os resultados"] : [])]; return x.slice(0, -1).join(", ") + " e " + x.at(-1); })()}.</p>` +
      [...porGrupo].map(([grupo, ps]) => { gi++; return `<h3 class="grupo-params">${nParams}.${gi}. ${esc(grupo)}</h3>` + ps.map((p, i) => blocoParam(p, rel, `${nParams}.${gi}.${i + 1}`)).join(""); }).join(""));

    // 8. vigilância
    if (rel.vig) {
      const tipos = ["ecoli", "coliformes", "turbidez", "cloro", "ph", "fluoreto"], tot = rel.vig.total;
      const cel = (e) => (e?.avaliadas ? N(`${pct(e.fora / e.avaliadas)} (${fmt(e.fora)}/${fmt(e.avaliadas)})`) : N("—"));
      corpo += sec("r-vig", "Vigilância (Secretaria de Saúde)", paragrafos(rel.textos.vig) +
        tabela(["Parâmetro", "Referência", "Amostras", "Avaliadas", "Fora da referência", "%"], tipos.filter((k) => tot[k]).map((k) => [A.NOMES_VIG[k], k === "ecoli" || k === "coliformes" ? "ausente" : A.LIMITES_VIG[k].ref, N(fmt(tot[k].amostras)), N(fmt(tot[k].avaliadas)), N(fmt(tot[k].fora)), N(tot[k].avaliadas ? pct(tot[k].fora / tot[k].avaliadas) : "—")])) +
        (detalha ? `<h3>Por ${esc(nv.toLowerCase())}: % fora da referência (fora/avaliadas)</h3>` + tabela(["Unidade", ...tipos.map((k) => A.NOMES_VIG[k])],
          [...rel.vig.unidades.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((u) => [esc(u.nome), ...tipos.map((k) => cel(u.tipos[k]))]), "vig-doc") : ""));
    }

    // 9. anexos
    corpo += sec("r-anexos", "Anexos",
      `<h3>A. Sistemas sem nenhum resultado semestral no período</h3>` + (rel.semDado.length ? tabela(["Código", "Sistema", "Município", "Semestres exigíveis"], rel.semDado.map((s) => [esc(s.codigo), esc(s.nome), esc(s.municipio), N(fmt(s.exigiveis))])) : "<p>Todos os sistemas do recorte têm algum resultado no período.</p>") +
      `<h3>B. Glossário</h3><dl class="glossario">` + [
        ["VMP", "Valor máximo permitido do parâmetro, como vem no registro do SISAGUA."],
        ["LD/LQ", "Limite de detecção ou de quantificação do laboratório. No SISAGUA, resultado abaixo dele aparece como −1."],
        ["Avaliados", "Resultados com valor e VMP, os que entram na taxa."],
        ["Taxa acima do VMP", "Resultados acima do VMP divididos pelos avaliados."],
        ["Semestral exigível", "Semestre já encerrado de um sistema que estava no cadastro da Saneago naquele ano."],
        ["Completo, incompleto, ausente", `Semestre que cumpre a frequência mínima de cada grupo (Portaria GM/MS nº 888/2021) na água tratada, com algum grupo exigido faltando ou sem nenhum resultado.`],
        ["MSB", "Microrregião de Saneamento Básico (Oeste, Centro e Leste), da LC estadual nº 182/2023."],
        ["UPGRH", "Unidade de Planejamento e Gestão de Recursos Hídricos: as 11 bacias do Plano Estadual de Recursos Hídricos de Goiás (SEMAD)."],
        ["⚠", `Resultado com ${A.SUSPEITO} vezes o VMP ou mais, provável erro de lançamento.`],
      ].map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join("") + `</dl>`);

    // capa e sumário (depois das seções, para saber os números delas)
    const capa = `<section class="capa"><div class="capa-topo">Controle semestral da qualidade da água · Saneago · SISAGUA</div>
      <h1>Relatório do controle semestral</h1><p class="capa-abr">${esc(rel.abrangencia.nome)}</p>
      <p class="capa-per">${op.anoIni === op.anoFim ? op.anoIni : `${op.anoIni} a ${op.anoFim}`}${detalha ? ` · por ${esc(nv.toLowerCase())}` : ""}</p>
      <dl class="filtros-doc">${filtros.slice(3).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
      <p class="capa-pe">Dados do SISAGUA de ${rel.atualizado ? new Date(rel.atualizado).toLocaleDateString("pt-BR") : "—"} · gerado em ${rel.gerado.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</p></section>`;
    const sumario = `<nav class="sumario"><h2>Sumário</h2><ol>${secoes.map((s) => `<li><a href="#${s.id}">${esc(s.titulo)}</a>${s.id === "r-params" ? `<ol>${[...porGrupo].map(([g, ps]) => `<li>${esc(g)} <span class="nota-doc">(${ps.length})</span></li>`).join("")}</ol>` : ""}</li>`).join("")}</ol></nav>`;
    return `<article class="doc">${capa}${sumario}${corpo}</article>`;
  }

  function blocoParam(p, rel, numero) {
    const v = p.vmps[0], un = v?.unidade || "", detalha = rel.quebra !== "saneago", ctx = contexto(), nv = nomeNivel(rel.quebra).toLowerCase();
    const sis = (c) => esc(ctx.sistemas.get(c)?.nome || c);
    let h = `<article class="param" id="${pid(p)}"><h4>${numero}. ${esc(p.nome)}${p.agro ? ` <span class="etq">${esc(p.agro.classe)}</span>` : ""}</h4>` + paragrafos(D.textoParam(p, rel));
    h += serie(p);
    if (detalha) {
      const us = rel.op.dados === "fora" ? p.porUnidade.filter((u) => u.est.fora) : p.porUnidade;
      h += `<h5>Por ${esc(nv)}${rel.op.dados === "fora" ? " (só as unidades com resultado acima do VMP)" : ""}</h5>` +
        tabela(["Unidade", "Resultados", "Abaixo do LD/LQ", "Acima do VMP", "Taxa", "Maior × VMP"], us.map((u) => [esc(u.nome), N(fmt(u.est.registros)), N(fmt(u.est.abaixoLD)), N(fmt(u.est.fora)), N(pct(A.taxa(u.est))), razaoCel(u.max?.razao)]));
    }
    if (p.foras.length) h += `<h5>Resultados acima do VMP (${fmt(p.foras.length)})</h5>` + tabela(["Data", "Sistema", "Município", "Ponto", "Resultado", "VMP", "× VMP", "Origem"],
      p.foras.map((r) => [esc(data(r.data)), sis(r.forma), esc(E.municipios.get(r.ibge) || r.ibge), esc(r.ponto), N(`${num(r.resultado)} ${esc(r.unidade || un)}`), N(num(r.vmp)), razaoCel(r.razao), esc(r.origem)]), "lista-doc");
    if (p.todos) h += `<h5>Todos os resultados (${fmt(p.todos.length)})</h5>` + tabela(["Data", "Sistema", "Ponto", "Resultado", "VMP", "Situação", "Origem"],
      p.todos.map((r) => [esc(data(r.data)), sis(r.forma), esc(r.ponto), N(r.aval === "abaixoLD" ? "< LD/LQ" : `${num(r.resultado)} ${esc(r.unidade || un)}`), N(num(r.vmp)), r.aval === "fora" ? `<b class="fora">${SITUACAO.fora}</b>` : SITUACAO[r.aval], esc(r.origem)]), "lista-doc");
    return h + `</article>`;
  }

  // Série por semestre: barras = resultados avaliados; pontos vermelhos = taxa acima do VMP.
  function serie(p) {
    const s = p.porSemestre.filter((x) => x.est.avaliados);
    if (s.length < 2) return "";
    const W = 680, H = 120, m = { l: 40, r: 44, t: 10, b: 22 }, bw = (W - m.l - m.r) / s.length;
    const maxA = Math.max(...s.map((x) => x.est.avaliados)), taxaMax = Math.max(...s.map((x) => A.taxa(x.est) || 0)), maxT = taxaMax || 0.01;
    const y = (v) => H - m.b - (v / maxA) * (H - m.t - m.b), yT = (v) => H - m.b - (v / maxT) * (H - m.t - m.b);
    let g = `<svg class="serie" viewBox="0 0 ${W} ${H}" role="img" aria-label="Série por semestre de ${esc(p.nome)}">`;
    s.forEach((x, i) => {
      const cx = m.l + i * bw;
      g += `<rect x="${cx + 1}" y="${y(x.est.avaliados)}" width="${Math.max(1, bw - 2)}" height="${H - m.b - y(x.est.avaliados)}" class="barra-serie"><title>${esc(x.chave)}: ${fmt(x.est.avaliados)} avaliados, ${fmt(x.est.fora)} acima do VMP</title></rect>`;
      if (x.s === 1 || s.length <= 8) g += `<text x="${cx + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(s.length <= 8 ? x.chave : x.ano)}</text>`;
    });
    const pts = s.map((x, i) => [m.l + i * bw + bw / 2, yT(A.taxa(x.est) || 0)]);
    g += `<polyline points="${pts.map((q) => q.join(",")).join(" ")}" class="linha-serie"/>` + s.map((x, i) => (x.est.fora ? `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="3" class="ponto-serie"/>` : "")).join("");
    g += `<text x="${m.l - 4}" y="${m.t + 8}" text-anchor="end">${fmt(maxA)}</text><text x="${m.l - 4}" y="${H - m.b}" text-anchor="end">0</text>`;
    g += `${taxaMax ? `<text x="${W - m.r + 4}" y="${m.t + 8}" class="t-taxa">${pct(maxT)}</text>` : ""}<text x="${W - m.r + 4}" y="${H - m.b}" class="t-taxa">0%</text></svg>`;
    return `<div class="serie-doc">${g}<span class="nota-doc">Barras: resultados avaliados por semestre. Linha vermelha: taxa acima do VMP (eixo da direita)${taxaMax ? "" : ", em 0% o período todo"}.</span></div>`;
  }

  return { abre, gera, baciaMudou, estado: R };
})();
window.Rel = Rel;
