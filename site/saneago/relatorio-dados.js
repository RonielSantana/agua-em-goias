// Conteúdo do relatório do controle semestral: números, tabelas e frases, a partir das opções escolhidas.
// Sem tela nem rede: window.RelatorioDados no navegador, require("./relatorio-dados.js") nos testes.
// Todo número das frases sai dos dados; nada de valor fixo no texto.
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./analise.js"), require("./motor.js"));
  else raiz.RelatorioDados = fabrica(raiz.Analise, raiz.Motor);
})(typeof self !== "undefined" ? self : this, function (A, M) {
  "use strict";

  // Acima disto, a listagem de todos os resultados não entra no relatório (seria milhares de páginas): vai em CSV.
  const LIMITE_LISTAGEM = 15000;
  const LINHAS_POR_PAGINA = 38;

  // ---------- formatação ----------
  const fmt = (n) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString("pt-BR"));
  const pct = (x, d) => { if (x == null || isNaN(x)) return "—"; d ??= x > 0 && x < 0.1 ? 2 : 1; return (x * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }) + "%"; };
  const num = (v) => (v == null || v === "" || isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", Math.abs(v) >= 1000 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 4 }));
  const vezes = (x) => (x == null ? "—" : x.toLocaleString("pt-BR", { maximumFractionDigits: x < 10 ? 1 : 0 }));
  const lista = (itens) => (itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`);
  const plural = (n, um, varios) => `${fmt(n)} ${n === 1 ? um : varios}`;
  const nomeNivel = (id) => A.NIVEIS.find((n) => n.id === id)?.nome || id;
  const minusculo = (s) => String(s).toLocaleLowerCase("pt-BR"); // só para grupos e classes, que não têm siglas; parâmetro fica como no SISAGUA
  const NOMES_PONTOS = { tratada: "água tratada (saída do tratamento, distribuição e consumo)", captacao: "água bruta, no ponto de captação", todos: "todos os pontos (tratada e bruta)" };

  // ---------- opções → filtro da análise ----------
  // op = { foco: [{nivel, chave, nome}], quebra, anoIni, anoFim, pontos, origem, mapas: [],
  //        params: { modo: "todos"|"grupo"|"agro"|"lista", grupo, classe, grupoQuimico, lista: [chaves] },
  //        vigilancia: bool, dados: "todos"|"fora" }
  function filtrosDe(op) {
    const p = op.params || { modo: "todos" };
    return {
      anoIni: op.anoIni, anoFim: op.anoFim, pontos: op.pontos || "tratada", origem: op.origem || "todas",
      grupo: p.modo === "grupo" ? p.grupo : p.modo === "agro" ? "Agrotóxicos" : "",
      classe: p.modo === "agro" ? p.classe || "" : "", grupoQuimico: p.modo === "agro" ? p.grupoQuimico || "" : "",
      params: p.modo === "lista" && p.lista?.length ? new Set(p.lista) : null,
      foco: op.foco && op.foco.length ? op.foco.map((t) => ({ nivel: t.nivel, chave: t.chave })) : null,
    };
  }
  function semestresDoPeriodo(op, ultimo) {
    const fim = op.anoFim >= ultimo.ano ? ultimo : M.sem(op.anoFim, 2);
    return M.desde(op.anoIni, fim);
  }
  const quantil = (ord, q) => { if (!ord.length) return null; const i = (ord.length - 1) * q, b = Math.floor(i); return ord[b] + (ord[Math.min(b + 1, ord.length - 1)] - ord[b]) * (i - b); };
  const ordemGrupo = (g) => { const i = M.GRUPOS.indexOf(g); return i < 0 ? 99 : i; };

  // ---------- montagem ----------
  // d = { fontes, vig (pacote da vigilância ou null), ctx, sistemas (lista do cadastro), pres (presença para a cobertura),
  //       ultimo (último semestre fechado), ultimoAnoCadastro, atualizado (data dos dados), hoje (Date) }
  function monta(op, d) {
    const f = filtrosDe(op), ctx = d.ctx, quebra = op.quebra || "saneago";
    const g = A.agrega(d.fontes, f, quebra, ctx);
    const listar = op.dados === "todos" && g.total.registros <= LIMITE_LISTAGEM;

    // segunda passada: valores de cada parâmetro, por semestre e por unidade, grupo × unidade e, se couber, a listagem
    const P = new Map(), grupoUni = new Map();
    for (const { r, origem } of A.registros(d.fontes)) {
      if (!A.passa(r, origem, f, ctx)) continue;
      const pk = A.chaveParam(r.parametro), aval = A.avalia(r.resultado, r.vmp), ibge = A.ibgeDe(r, ctx);
      const uns = A.unidades(quebra, r.forma, ibge, ctx); // na bacia, o sistema pode estar em mais de uma
      let p = P.get(pk);
      if (!p) P.set(pk, (p = { valores: [], sem: new Map(), uni: new Map(), vmps: new Map(), todos: [] }));
      if (aval === "fora" || aval === "conforme" || aval === "semRef") p.valores.push(Number(r.resultado));
      const vk = `${r.vmp ?? ""}|${r.unidade || ""}`; p.vmps.set(vk, (p.vmps.get(vk) || 0) + 1);
      const sk = `${r.ano}/${r.semestre}`;
      let s = p.sem.get(sk); if (!s) p.sem.set(sk, (s = { chave: sk, ano: r.ano, s: r.semestre, est: A.novaEst(), max: null }));
      A.somaEst(s.est, aval, r.forma, pk);
      const razao = (aval === "fora" || aval === "conforme") && r.vmp ? r.resultado / r.vmp : null;
      if (razao != null && (!s.max || razao > s.max.razao)) s.max = { razao, resultado: r.resultado };
      const grp = r.grupo || "(sem grupo)";
      let gu = grupoUni.get(grp); if (!gu) grupoUni.set(grp, (gu = new Map()));
      for (const [uk, un] of uns) {
        let u = p.uni.get(uk); if (!u) p.uni.set(uk, (u = { chave: uk, nome: un, est: A.novaEst(), max: null }));
        A.somaEst(u.est, aval, r.forma, pk);
        if (razao != null && (!u.max || razao > u.max.razao)) u.max = { razao, resultado: r.resultado };
        let ge = gu.get(uk); if (!ge) gu.set(uk, (ge = { chave: uk, nome: un, est: A.novaEst() }));
        A.somaEst(ge.est, aval, r.forma, pk);
      }
      if (listar) p.todos.push({ data: r.data, ano: r.ano, semestre: r.semestre, forma: r.forma, ibge, ponto: r.ponto, resultado: r.resultado, vmp: r.vmp, unidade: r.unidade, aval, origem: r.origem?.tipo || origem });
    }

    // parâmetros
    const forasPorParam = new Map();
    for (const x of g.foras) { const k = A.chaveParam(x.parametro); (forasPorParam.get(k) || forasPorParam.set(k, []).get(k)).push(x); }
    let params = [...g.params.values()].map((gp) => {
      const p = P.get(gp.chave), ord = p.valores.sort((a, b) => a - b);
      const vmps = [...p.vmps].sort((a, b) => b[1] - a[1]).map(([k]) => { const [v, un] = k.split("|"); return { vmp: v === "" ? null : Number(v), unidade: un }; });
      const sistemaMax = gp.max ? ctx.sistemas.get(gp.max.forma) : null;
      return {
        chave: gp.chave, nome: gp.nome, grupo: gp.grupo || "(sem grupo)", vmps, agro: A.agrotoxico(gp.nome), est: gp.est, suspeitos: gp.suspeitos || 0,
        max: gp.max ? { ...gp.max, sistema: sistemaMax?.nome || gp.max.forma } : null,
        estat: { quantificados: ord.length, minimo: ord[0] ?? null, mediana: quantil(ord, 0.5), p95: quantil(ord, 0.95), maximo: ord.at(-1) ?? null },
        porSemestre: [...p.sem.values()].sort((a, b) => a.ano - b.ano || a.s - b.s),
        porUnidade: [...p.uni.values()].sort((a, b) => (A.taxa(b.est) ?? -1) - (A.taxa(a.est) ?? -1) || b.est.avaliados - a.est.avaliados),
        foras: forasPorParam.get(gp.chave) || [],
        todos: listar ? p.todos.sort((a, b) => String(a.data).localeCompare(String(b.data))) : null,
      };
    });
    params.sort((a, b) => ordemGrupo(a.grupo) - ordemGrupo(b.grupo) || a.nome.localeCompare(b.nome, "pt-BR"));
    const paramsDoRelatorio = op.dados === "fora" ? params.filter((p) => p.est.fora) : params;

    // grupos, na ordem do SISAGUA
    const grupos = [...g.grupos.values()].sort((a, b) => ordemGrupo(a.chave) - ordemGrupo(b.chave)).map((gr) => ({
      grupo: gr.chave, est: gr.est, params: params.filter((p) => p.grupo === gr.chave),
      porUnidade: [...(grupoUni.get(gr.chave)?.values() || [])].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    }));

    // cobertura dos semestrais (não depende do filtro de parâmetros) e sistemas sem nenhum resultado no período
    const sems = semestresDoPeriodo(op, d.ultimo), cobUni = new Map(), semDado = [], cobTodos = [];
    let pop = 0, nSist = 0;
    for (const s of d.sistemas) {
      if (!A.noFoco(f.foco, s.codigo, s.ibge, ctx)) continue;
      const c = M.cobertura(s, sems, d.pres, d.ultimoAnoCadastro, d.ultimo);
      if (!c.exigiveis) continue;
      nSist++; pop += s.anos?.[d.ultimoAnoCadastro] || 0; cobTodos.push(c);
      for (const [uk, un] of A.unidades(quebra, s.codigo, s.ibge, ctx)) {
        const u = cobUni.get(uk) || { chave: uk, nome: un, sistemas: 0, pop: 0, cobs: [] };
        u.sistemas++; u.pop += s.anos?.[d.ultimoAnoCadastro] || 0; u.cobs.push(c);
        cobUni.set(uk, u);
      }
      if (!c.comDado) semDado.push({ codigo: s.codigo, nome: s.nome, municipio: ctx.municipios.get(s.ibge) || s.ibge, exigiveis: c.exigiveis });
    }
    const cobertura = {
      semestres: sems, sistemas: nSist, pop,
      total: M.soma(cobTodos), // um sistema em duas bacias conta uma vez no total
      unidades: [...cobUni.values()].map((u) => ({ ...u, cob: M.soma(u.cobs), cobs: undefined })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    };
    semDado.sort((a, b) => a.municipio.localeCompare(b.municipio, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"));

    const vig = op.vigilancia && d.vig ? A.agregaVigilancia([{ dados: d.vig }], { anoIni: f.anoIni, anoFim: f.anoFim, foco: f.foco }, quebra, ctx) : null;

    const unidades = [...g.unidades.values()].sort((a, b) => (A.taxa(b.est) ?? -1) - (A.taxa(a.est) ?? -1) || a.nome.localeCompare(b.nome, "pt-BR"));
    const rel = {
      op, f, quebra, listar, total: g.total, suspeitos: g.suspeitos, agregado: g, unidades, grupos, params, paramsDoRelatorio, foras: g.foras,
      cobertura, semDado, vig, abrangencia: abrangencia(op), atualizado: d.atualizado, gerado: d.hoje || new Date(),
    };
    rel.textos = textos(rel);
    rel.estimativa = estima(rel);
    return rel;
  }

  function abrangencia(op) {
    if (!op.foco || !op.foco.length) return { nome: "Saneago (todos os sistemas)", curto: "Saneago" };
    const ult = op.foco.at(-1);
    return { nome: op.foco.map((t) => t.nome).join(" › "), curto: ult.nome, nivel: ult.nivel };
  }
  // Frase com os filtros, para a capa e o método.
  const NOMES_BACIA = { captacao: "captação da ETA (pontos de captação do SISAGUA; sem ponto válido, a sede do município)", sede: "sede do município", toca: "território do município (todas as bacias em que ele tem área)" };
  const usaBacia = (op) => op.quebra === "bacia" || (op.foco || []).some((t) => t.nivel === "bacia");
  function descricaoFiltros(op) {
    const p = op.params || { modo: "todos" };
    const par = p.modo === "grupo" ? `grupo ${p.grupo}` : p.modo === "agro" ? `agrotóxicos${p.classe ? `, classe ${minusculo(p.classe)}` : ""}${p.grupoQuimico ? `, grupo químico ${minusculo(p.grupoQuimico)}` : ""}`
      : p.modo === "lista" ? `${plural(p.nomes?.length || p.lista?.length || 0, "parâmetro escolhido", "parâmetros escolhidos")}${p.nomes?.length ? ` (${lista(p.nomes)})` : ""}` : "todos os parâmetros";
    return [
      ["Período", op.anoIni === op.anoFim ? String(op.anoIni) : `${op.anoIni} a ${op.anoFim}`],
      ["Abrangência", abrangencia(op).nome],
      ["Detalhamento", !op.quebra || op.quebra === "saneago" ? "sem detalhamento (só o total do recorte)" : nomeNivel(op.quebra)],
      ...(usaBacia(op) ? [["Bacia definida pela", NOMES_BACIA[op.baciaModo || "captacao"]]] : []),
      ["Pontos", NOMES_PONTOS[op.pontos || "tratada"]],
      ["Parâmetros", par],
      ["Resultados", op.dados === "fora" ? "só os acima do VMP, parâmetro a parâmetro" : "todos"],
      ["Origem", { todas: "SISAGUA e complemento (PDF e laboratório)", SISAGUA: "só SISAGUA", PDF: "só complemento (PDF e laboratório)" }[op.origem || "todas"]],
      ["Vigilância", op.vigilancia ? "incluída, no mesmo nível" : "retirada"],
    ];
  }

  // ---------- frases ----------
  function textos(rel) {
    const t = rel.total, nv = minusculo(nomeNivel(rel.quebra)), T = {};
    const per = rel.op.anoIni === rel.op.anoFim ? `Em ${rel.op.anoIni}` : `De ${rel.op.anoIni} a ${rel.op.anoFim}`;
    const comFora = rel.params.filter((p) => p.est.fora).sort((a, b) => b.est.fora - a.est.fora);

    // resumo executivo
    const R = [];
    if (!t.registros) R.push(`${per}, não há resultado do controle semestral no recorte escolhido.`);
    else {
      R.push(`${per}, ${plural(t.sistemas.size, "sistema enviou", "sistemas enviaram")} ${plural(t.registros, "resultado", "resultados")} do controle semestral, de ${plural(t.params.size, "parâmetro", "parâmetros")}. ` +
        `Entram na conta ${fmt(t.avaliados)}, os que têm valor e VMP; desses, ${fmt(t.abaixoLD)} (${pct(t.avaliados ? t.abaixoLD / t.avaliados : null)}) ficaram abaixo do limite de detecção ou de quantificação.`);
      if (!t.avaliados) R.push("Nenhum desses resultados tem valor e VMP para comparar, então não há taxa acima do VMP neste recorte.");
      else R.push(t.fora
        ? `Ficaram acima do VMP ${plural(t.fora, "resultado", "resultados")}, ${pct(A.taxa(t))} dos avaliados, em ${plural(t.sistemasNC.size, "sistema", "sistemas")} e ${plural(t.paramsNC.size, "parâmetro", "parâmetros")}.`
        : "Nenhum resultado ficou acima do VMP.");
      if (rel.op.pontos === "captacao") R.push("Na captação, a água ainda é bruta: o VMP vale para a água tratada e aqui serve só de comparação, para mostrar o que o tratamento precisa remover.");
      else if (rel.op.pontos === "todos") R.push("O recorte junta água tratada e água bruta da captação. Na captação, o VMP serve só de comparação.");
      if (comFora.length === 1) R.push(`Só ${comFora[0].nome} teve resultado acima do VMP (${fmt(comFora[0].est.fora)}).`);
      else if (comFora.length) R.push(`Os parâmetros com mais resultados acima do VMP foram ${lista(comFora.slice(0, 5).map((p) => `${p.nome} (${fmt(p.est.fora)})`))}.`);
      const us = rel.unidades.filter((u) => u.est.avaliados >= 30 && u.chave !== "SANEAGO");
      if (us.length >= 2) {
        const alto = us[0], baixo = us.at(-1);
        R.push(`Por ${nv}, a taxa acima do VMP vai de ${pct(A.taxa(baixo.est))} (${baixo.nome}) a ${pct(A.taxa(alto.est))} (${alto.nome}, ${fmt(alto.est.fora)} de ${fmt(alto.est.avaliados)}). A comparação considera só as unidades com 30 resultados avaliados ou mais.`);
      }
      if (rel.suspeitos) R.push(`Há ${plural(rel.suspeitos, "resultado", "resultados")} com ${A.SUSPEITO} vezes o VMP ou mais. Valores assim costumam ser erro de lançamento no SISAGUA, como um valor em µg/L digitado no campo em mg/L. Eles aparecem marcados com ⚠ e contam como estão no SISAGUA.`);
    }
    const c = rel.cobertura.total;
    if (c.exigiveis) R.push(`Quanto à entrega, dos ${fmt(c.exigiveis)} semestrais exigíveis no período, ${pct(c.pct)} estão completos, ${pct(c.incompleto / c.exigiveis)} incompletos e ${pct(c.ausente / c.exigiveis)} sem nenhum resultado.`);
    if (rel.vig) {
      const ec = rel.vig.total.ecoli;
      if (ec?.avaliadas) R.push(`Na vigilância da Secretaria de Saúde, ${plural(ec.avaliadas, "amostra foi analisada", "amostras foram analisadas")} para Escherichia coli no mesmo recorte, ${ec.fora ? `com presença em ${fmt(ec.fora)} (${pct(ec.fora / ec.avaliadas)})` : "sem presença em nenhuma"}.`);
    }
    T.resumo = R;

    // cobertura
    const C = [];
    C.push(`O semestre é exigível depois que termina, para os sistemas que estão no cadastro da Saneago naquele ano. Ele conta como completo quando cumpre a frequência mínima da Portaria GM/MS nº 888/2021: ${lista(M.GRUPOS_ESPERADOS.slice(0, 4).map(minusculo))} todo semestre; ${minusculo(M.GRUPOS_ESPERADOS[4])} também todo semestre, menos nos SAA de manancial subterrâneo com menos de ${fmt(M.POP_PSD_ANUAL)} habitantes, em que basta uma vez por ano. Só contam os resultados da água tratada (saída do tratamento e rede de distribuição); a captação, água bruta, não cumpre o grupo. Fica incompleto quando falta algum grupo exigido e ausente quando não tem nenhum resultado. A cobertura vale para todos os parâmetros e origens (SISAGUA e complemento), qualquer que seja o filtro do relatório.`);
    if (c.exigiveis) C.push(`No período, ${plural(rel.cobertura.sistemas, "sistema tinha", "sistemas tinham")} semestrais exigíveis, somando ${fmt(c.exigiveis)}: ${fmt(c.completo)} completos (${pct(c.pct)}), ${fmt(c.incompleto)} incompletos e ${fmt(c.ausente)} ausentes. ${rel.semDado.length ? `${plural(rel.semDado.length, "sistema não tem", "sistemas não têm")} nenhum resultado no período; a lista está nos anexos.` : "Todos os sistemas têm algum resultado no período."}`);
    T.cobertura = C;

    // grupos
    T.grupos = [`Os resultados estão separados pelos grupos do SISAGUA. Em cada grupo, a taxa é a parte dos resultados avaliados que ficou acima do VMP.`];
    const gf = rel.grupos.filter((x) => x.est.fora).sort((a, b) => A.taxa(b.est) - A.taxa(a.est));
    if (gf.length) T.grupos.push(`A maior taxa foi em ${minusculo(gf[0].grupo)}: ${pct(A.taxa(gf[0].est))}, ${fmt(gf[0].est.fora)} de ${fmt(gf[0].est.avaliados)}.${gf.length > 1 ? ` Depois vêm ${lista(gf.slice(1, 4).map((x) => `${minusculo(x.grupo)} (${pct(A.taxa(x.est))})`))}.` : ""}`);

    // não conformidades
    T.foras = t.fora
      ? [`Esta seção resume ${t.fora === 1 ? "o único resultado acima do VMP" : `os ${fmt(t.fora)} resultados acima do VMP`}, por parâmetro${rel.quebra !== "saneago" ? ` e por ${nv}` : ""}. A lista completa de cada parâmetro está na seção dele.`]
      : ["Nenhum resultado ficou acima do VMP no recorte."];

    // vigilância
    if (rel.vig) {
      const V = [`A vigilância é feita pela Secretaria de Saúde, com coletas próprias nos mesmos sistemas. Ela segue as referências do painel Água em Goiás: E. coli e coliformes totais devem estar ausentes; turbidez até 5,0 uT; cloro residual livre de 0,2 a 5,0 mg/L; pH de 6,0 a 9,0; fluoreto até 1,5 mg/L.`];
      const tot = rel.vig.total, piores = Object.entries(tot).filter(([, e]) => e.avaliadas).map(([k, e]) => [A.NOMES_VIG[k], e]).sort((a, b) => b[1].fora / b[1].avaliadas - a[1].fora / a[1].avaliadas);
      if (piores.length && !piores[0][1].fora) V.push("No recorte, nenhuma amostra ficou fora da referência.");
      else if (piores.length) V.push(`No recorte, a maior proporção de amostras fora da referência está em ${minusculo(piores[0][0])}: ${pct(piores[0][1].fora / piores[0][1].avaliadas)} de ${fmt(piores[0][1].avaliadas)}.`);
      else V.push("Não há amostra da vigilância no recorte.");
      T.vig = V;
    }
    return T;
  }

  // Frases de um parâmetro.
  function textoParam(p, rel) {
    const e = p.est, v = p.vmps[0], nv = minusculo(nomeNivel(rel.quebra)), F = [];
    const ref = v && v.vmp != null ? `VMP ${num(v.vmp)} ${v.unidade}` : "sem VMP no SISAGUA";
    F.push(`${p.nome} (${minusculo(p.grupo)}${p.agro ? `; ${minusculo(p.agro.classe)}, ${minusculo(p.agro.grupoQuimico)}` : ""}; ${ref}${p.vmps.length > 1 ? `; o VMP ou a unidade mudaram no período, ${plural(p.vmps.length, "valor", "valores")}` : ""}).`);
    F.push(`Há ${plural(e.registros, "resultado", "resultados")} em ${plural(e.sistemas.size, "sistema", "sistemas")}: ${fmt(e.abaixoLD)} abaixo do limite de detecção ou quantificação${e.semRef ? `, ${fmt(e.semRef)} com valor mas sem VMP para comparar` : ""}${p.estat.quantificados ? ` e ${fmt(p.estat.quantificados)} com valor informado (mediana ${num(p.estat.mediana)}, percentil 95 ${num(p.estat.p95)}, máximo ${num(p.estat.maximo)} ${v?.unidade || ""})` : ""}.`);
    if (e.fora) {
      F.push(`Ficaram acima do VMP ${plural(e.fora, "resultado", "resultados")} (${pct(A.taxa(e))} dos avaliados), em ${plural(e.sistemasNC.size, "sistema", "sistemas")}.${p.max ? ` O maior foi ${num(p.max.resultado)} ${v?.unidade || ""}, ${vezes(p.max.razao)} vezes o VMP, em ${p.max.sistema}${p.max.data ? ` (${String(p.max.data).slice(0, 10).split("-").reverse().join("/")})` : ""}${A.suspeito(p.max.razao) ? "; valor provavelmente lançado com erro" : ""}.` : ""}`);
      const us = p.porUnidade.filter((u) => u.est.fora);
      if (rel.quebra !== "saneago" && us.length) F.push(`Por ${nv}, ${us.length === 1 ? `só ${us[0].nome} teve resultado acima do VMP` : `${plural(us.length, "unidade teve", "unidades tiveram")} resultado acima do VMP. Maior taxa: ${us[0].nome} (${pct(A.taxa(us[0].est))})`}.`);
    } else if (e.avaliados) F.push("Nenhum resultado ficou acima do VMP.");
    if (p.suspeitos) F.push(`Há ${plural(p.suspeitos, "resultado", "resultados")} com ${A.SUSPEITO} vezes o VMP ou mais (⚠); vale conferir o lançamento.`);
    return F;
  }

  // ---------- tamanho ----------
  function estima(rel) {
    const pg = (n) => Math.ceil(n / LINHAS_POR_PAGINA);
    const nU = Math.max(rel.unidades.length, rel.cobertura.unidades.length);
    let p = 1 + 1 + 2 + 1; // capa, sumário, método, resumo
    p += 1 + pg(nU); // cobertura
    p += (rel.op.mapas || []).length;
    p += 1 + rel.grupos.length * (rel.quebra === "saneago" ? 0 : pg(nU) * 0.5); // grupos
    p += 1 + pg(rel.paramsDoRelatorio.filter((x) => x.est.fora).length) + (rel.quebra === "saneago" ? 0 : pg(nU) * 0.5); // não conformidades
    let linhas = 0;
    for (const x of rel.paramsDoRelatorio) {
      const u = rel.quebra === "saneago" ? 0 : rel.op.dados === "fora" ? x.porUnidade.filter((y) => y.est.fora).length : x.porUnidade.length;
      const n = u + x.foras.length + (x.todos?.length || 0);
      linhas += n;
      p += 0.6 + n / LINHAS_POR_PAGINA;
    }
    if (rel.vig) p += 1 + pg(nU) * 0.5;
    p += 1 + pg(rel.semDado.length);
    return { paginas: Math.ceil(p), linhas, listagemNoCsv: rel.op.dados === "todos" && !rel.listar };
  }

  return { LIMITE_LISTAGEM, filtrosDe, semestresDoPeriodo, monta, textoParam, descricaoFiltros, abrangencia, fmt, pct, num, vezes, nomeNivel };
});
