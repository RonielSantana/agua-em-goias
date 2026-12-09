// Análise do controle semestral e da vigilância para o BI e o relatório: conformidade de cada resultado,
// níveis de agrupamento (Saneago, superintendência, regional, região, escritório, distrito, município,
// sistema), classes de agrotóxico e agregação com filtros. Sem tela nem rede: window.Analise no
// navegador, require("./analise.js") nos testes.
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Analise = fabrica();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const semAcento = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
  // Mesma chave para grafias diferentes do mesmo parâmetro ("Sólidos Dissolvidos totais" = "Sólidos dissolvidos totais").
  // Guardada por grafia: são umas 300 grafias para 326 mil registros.
  const cacheChave = new Map();
  const chaveParam = (nome) => {
    let k = cacheChave.get(nome);
    if (k === undefined) { k = semAcento(nome).toLowerCase().replace(/\s+/g, " ").replace(/\s*,\s*/g, ",").trim(); cacheChave.set(nome, k); }
    return k;
  };

  // ---------- pontos de monitoramento ----------
  const eTratada = (ponto) => /SA[IÍ]DA DO TRATAMENTO|DISTRIBUI|CONSUMO/i.test(ponto || "");
  const eCaptacao = (ponto) => /CAPTA/i.test(ponto || "");

  // ---------- conformidade de um resultado do semestral ----------
  // −1 (ou outro negativo) é o código do SISAGUA para resultado abaixo do LD/LQ: conta como conforme.
  const AVALIACOES = { fora: "Acima do VMP", conforme: "Dentro do VMP", abaixoLD: "Abaixo do LD/LQ", semValor: "Sem resultado", semRef: "Sem VMP" };
  function avalia(resultado, vmp) {
    if (resultado == null || resultado === "" || isNaN(resultado)) return "semValor";
    if (Number(resultado) < 0) return "abaixoLD";
    if (vmp == null || vmp === "" || isNaN(vmp)) return "semRef";
    return Number(resultado) > Number(vmp) ? "fora" : "conforme";
  }

  // ---------- agrotóxicos: classe de uso e grupo químico (Portaria GM/MS nº 888/2021, Anexo 9) ----------
  const AGROTOXICOS = [
    [/^2,?4,?-?d(?!iclorofenol)/, "Herbicida", "Ácido fenoxiacético"], // 2,4-D; o 2,4-diclorofenol é subproduto da desinfecção
    [/^alacloro/, "Herbicida", "Cloroacetanilida"], [/^metolacloro/, "Herbicida", "Cloroacetanilida"],
    [/^aldicarbe/, "Inseticida", "Carbamato"], [/^aldrin/, "Inseticida", "Organoclorado"],
    [/^ametrina/, "Herbicida", "Triazina"], [/^atrazina/, "Herbicida", "Triazina"], [/^hidroxi-?atrazina/, "Herbicida", "Triazina"],
    [/^simazina/, "Herbicida", "Triazina"], [/^metribuzim/, "Herbicida", "Triazinona"],
    [/^carbendazim/, "Fungicida", "Benzimidazol"], [/^carbofurano/, "Inseticida", "Carbamato"], [/^tiodicarbe/, "Inseticida", "Carbamato"],
    [/^ciproconazol/, "Fungicida", "Triazol"], [/^difenoconazol/, "Fungicida", "Triazol"], [/^epoxiconazol/, "Fungicida", "Triazol"],
    [/^flutriafol/, "Fungicida", "Triazol"], [/^protioconazol/, "Fungicida", "Triazol"], [/^tebuconazol/, "Fungicida", "Triazol"],
    [/^clordano/, "Inseticida", "Organoclorado"], [/^ddt/, "Inseticida", "Organoclorado"], [/^endossulfan/, "Inseticida", "Organoclorado"],
    [/^endrin/, "Inseticida", "Organoclorado"], [/^lindano/, "Inseticida", "Organoclorado"],
    [/^clorotalonil/, "Fungicida", "Isoftalonitrila"], [/^clorpirifos/, "Inseticida", "Organofosforado"],
    [/^dimetoato/, "Inseticida", "Organofosforado"], [/^malationa/, "Inseticida", "Organofosforado"], [/^metamidofos/, "Inseticida", "Organofosforado"],
    [/^parationa/, "Inseticida", "Organofosforado"], [/^profenofos/, "Inseticida", "Organofosforado"], [/^terbufos/, "Inseticida", "Organofosforado"],
    [/^diuron/, "Herbicida", "Ureia substituída"], [/^fipronil/, "Inseticida", "Fenilpirazol"],
    [/^glifosato/, "Herbicida", "Glicina substituída"], [/^mancozebe/, "Fungicida", "Ditiocarbamato"], [/^tiram/, "Fungicida", "Ditiocarbamato"],
    [/^molinato/, "Herbicida", "Tiocarbamato"], [/^paraquate/, "Herbicida", "Bipiridílio"], [/^pendi?m[ae]n?talina/, "Herbicida", "Dinitroanilina"],
    [/^trifluralina/, "Herbicida", "Dinitroanilina"], [/^permetrina/, "Inseticida", "Piretroide"], [/^picloram/, "Herbicida", "Ácido piridinocarboxílico"],
    [/^propargito/, "Acaricida", "Sulfito de alquila"], [/^tiametoxam/, "Inseticida", "Neonicotinoide"],
  ];
  const cacheAgro = new Map();
  function agrotoxico(parametro) {
    if (cacheAgro.has(parametro)) return cacheAgro.get(parametro);
    const k = chaveParam(parametro).replace(/\s/g, "");
    let a = null;
    for (const [re, classe, grupoQuimico] of AGROTOXICOS) if (re.test(k)) { a = { classe, grupoQuimico }; break; }
    cacheAgro.set(parametro, a);
    return a;
  }

  // ---------- níveis de agrupamento ----------
  const NIVEIS = [
    { id: "saneago", nome: "Saneago" },
    { id: "bacia", nome: "Bacia hidrográfica", bacia: true },
    { id: "superintendencia", nome: "Superintendência", hierarquia: true },
    { id: "regional", nome: "Regional", hierarquia: true },
    { id: "regiao", nome: "Região (Microrregião de Saneamento)" },
    { id: "escritorio", nome: "Escritório regional (SISAGUA)" },
    { id: "distrito", nome: "Distrito", hierarquia: true },
    { id: "municipio", nome: "Município" },
    { id: "sistema", nome: "Sistema" },
  ];
  const SEM = "(não informado)";
  // Bacia (UPGRH do PERH-GO). ctx.bacias = { nomes: {id→nome}, municipios: {ibge→{sede, toca:[[id, %]]}},
  // sistemas: {codigo→{bacias:[id...]}} } e ctx.baciaModo:
  //   "captacao" (padrão): as bacias dos pontos de captação do sistema; sem ponto válido, a da sede do município;
  //   "sede": a bacia da sede do município; "toca": todas as bacias em que o município tem território.
  // Sistema e município podem ficar em mais de uma bacia: unidades() devolve todas, unidade() só a primeira.
  const MODOS_BACIA = [["captacao", "Captação da ETA"], ["sede", "Sede do município"], ["toca", "Território do município"]];
  const nomeBacia = (id, ctx) => `Bacia ${ctx.bacias?.nomes?.[id] || id}`;
  const cacheBacias = new WeakMap(); // ctx.bacias → Map(modo|código|ibge → lista)
  function bacias(codigo, ib, ctx) {
    const b = ctx.bacias, modo = ctx.baciaModo || "captacao";
    if (!b) return [[SEM, SEM]];
    let cache = cacheBacias.get(b); if (!cache) cacheBacias.set(b, (cache = new Map()));
    const k = `${modo}|${codigo}|${ib}`;
    let r = cache.get(k);
    if (!r) cache.set(k, (r = baciasSem(codigo, ib, ctx, b, modo)));
    return r;
  }
  function baciasSem(codigo, ib, ctx, b, modo) {
    const mun = b.municipios?.[ib];
    let ids = [];
    if (modo === "toca") ids = (mun?.toca || []).map((x) => x[0]);
    else if (modo === "captacao" && codigo && b.sistemas?.[codigo]?.bacias?.length) ids = b.sistemas[codigo].bacias;
    if (!ids.length && mun?.sede) ids = [mun.sede];
    return ids.length ? ids.map((id) => [id, nomeBacia(id, ctx)]) : [[SEM, SEM]];
  }
  // ctx = { sistemas: Map codigo→sistema, municipios: Map ibge→nome, msb: {ibge→"Oeste"|...}, hierarquia: {codigo→{...}},
  //         bacias, baciaModo }
  function unidades(nivel, codigo, ibge, ctx) {
    if (nivel !== "bacia") return [unidade(nivel, codigo, ibge, ctx)];
    return bacias(codigo, ibge || ctx.sistemas.get(codigo)?.ibge, ctx);
  }
  function unidade(nivel, codigo, ibge, ctx) {
    const s = ctx.sistemas.get(codigo);
    const ib = ibge || s?.ibge;
    switch (nivel) {
      case "saneago": return ["SANEAGO", "Saneago"];
      case "bacia": return bacias(codigo, ib, ctx)[0];
      case "regiao": { const r = ctx.msb?.[ib]; return r ? [r, `Microrregião ${r}`] : [SEM, SEM]; }
      case "escritorio": { const e = s?.escritorios?.[0]; return e ? [e, e] : [SEM, SEM]; }
      case "municipio": return [ib, ctx.municipios.get(ib) || ib];
      case "sistema": return [codigo, s ? s.nome : codigo];
      default: { const v = ctx.hierarquia?.[codigo]?.[nivel]; return v ? [v, v] : [SEM, SEM]; }
    }
  }
  // Níveis que fazem sentido com os dados atuais (os da hierarquia só depois de importada).
  function niveisDisponiveis(ctx) {
    const h = ctx.hierarquia || {};
    return NIVEIS.filter((n) => (!n.hierarquia || Object.values(h).some((x) => x && x[n.id])) && (!n.bacia || ctx.bacias));
  }
  // Seletores em cascata (Bacia, Microrregião, Superintendência, Regional, Distrito, Município): cada um começa em
  // "Todas" ("") e lista só as unidades dos sistemas que passam pelas escolhas dos seletores anteriores.
  // escolhas = {nivel: chave}; devolve { opcoes: {nivel: [[chave, nome]]}, escolhas (sem as que deixaram de existir),
  // foco: [{nivel, chave, nome}] } para usar como foco da análise.
  function cascata(niveis, escolhas, sistemas, ctx) {
    const opcoes = {}, limpas = {}, foco = [];
    let restantes = sistemas;
    for (const nv of niveis) {
      const m = new Map();
      for (const s of restantes) for (const [k, n] of unidades(nv, s.codigo, s.ibge, ctx)) if (!m.has(k)) m.set(k, n);
      opcoes[nv] = [...m].sort((a, b) => (a[0] === SEM) - (b[0] === SEM) || a[1].localeCompare(b[1], "pt-BR"));
      const k = escolhas?.[nv];
      if (k && m.has(k)) {
        limpas[nv] = k;
        foco.push({ nivel: nv, chave: k, nome: m.get(k) });
        restantes = restantes.filter((s) => unidades(nv, s.codigo, s.ibge, ctx).some(([x]) => x === k));
      }
    }
    return { opcoes, escolhas: limpas, foco, sistemas: restantes };
  }

  // ---------- estatística ----------
  const novaEst = () => ({ registros: 0, avaliados: 0, fora: 0, conforme: 0, abaixoLD: 0, semValor: 0, semRef: 0, sistemas: new Set(), sistemasNC: new Set(), params: new Set(), paramsNC: new Set() });
  function soma(est, aval, forma, pk) {
    est.registros++;
    est[aval]++;
    if (aval === "fora" || aval === "conforme" || aval === "abaixoLD") est.avaliados++;
    est.sistemas.add(forma);
    est.params.add(pk);
    if (aval === "fora") { est.sistemasNC.add(forma); est.paramsNC.add(pk); }
  }
  const taxa = (e) => (e && e.avaliados ? e.fora / e.avaliados : null);
  // Resultado 100 vezes ou mais acima do VMP: quase sempre erro de lançamento no SISAGUA (por exemplo, µg/L
  // digitado no campo em mg/L). O valor continua contando como está, mas é sinalizado.
  const SUSPEITO = 100;
  const suspeito = (razao) => razao != null && razao >= SUSPEITO;

  // Percorre registros compactados ({__c,__v}) ou listas de objetos, entregando um objeto leve por vez.
  function* registros(fontes) {
    for (const { dados, origem } of fontes) {
      if (!dados) continue;
      if (Array.isArray(dados)) { for (const r of dados) yield { r, origem }; continue; }
      const c = dados.__c, r = {};
      for (const v of dados.__v) { for (let i = 0; i < c.length; i++) r[c[i]] = v[i]; yield { r, origem }; }
    }
  }

  // Filtros: { anoIni, anoFim, semestre, pontos: "tratada"|"captacao"|"todos", grupo, classe, grupoQuimico,
  //            params: Set de chaves, origem: "todas"|"SISAGUA"|"PDF" (o complemento: PDF e laboratório), foco: {nivel, chave} ou lista deles (a trilha inteira), sistemas: Set }
  // Está no foco? O foco pode ser um passo só ou a trilha inteira (todos os passos valem juntos).
  function noFoco(foco, forma, ibge, ctx) {
    if (!foco) return true;
    for (const p of Array.isArray(foco) ? foco : [foco]) {
      if (p.nivel === "saneago") continue;
      if (p.nivel === "bacia" ? !unidades("bacia", forma, ibge, ctx).some(([k]) => k === p.chave) : unidade(p.nivel, forma, ibge, ctx)[0] !== p.chave) return false;
    }
    return true;
  }
  // Município do registro: o do cadastro do sistema (o mesmo que o BI usa para população e cobertura); o do
  // registro só quando o sistema não está no cadastro. Uns poucos sistemas lançam resultados em outro município.
  const ibgeDe = (r, ctx) => ctx.sistemas.get(r.forma)?.ibge || r.ibge;
  function passa(r, origem, f, ctx) {
    if (f.anoIni && r.ano < f.anoIni) return false;
    if (f.anoFim && r.ano > f.anoFim) return false;
    if (f.semestre && Number(r.semestre) !== Number(f.semestre)) return false;
    if (f.pontos === "tratada" && !eTratada(r.ponto)) return false;
    if (f.pontos === "captacao" && !eCaptacao(r.ponto)) return false;
    if (f.origem && f.origem !== "todas" && origem !== f.origem) return false;
    if (f.grupo && r.grupo !== f.grupo) return false;
    if (f.classe || f.grupoQuimico) {
      const a = agrotoxico(r.parametro);
      if (!a || (f.classe && a.classe !== f.classe) || (f.grupoQuimico && a.grupoQuimico !== f.grupoQuimico)) return false;
    }
    if (f.params && f.params.size && !f.params.has(chaveParam(r.parametro))) return false;
    if (f.sistemas && !f.sistemas.has(r.forma)) return false;
    if (f.foco && !noFoco(f.foco, r.forma, ibgeDe(r, ctx), ctx)) return false;
    return true;
  }

  const unidadesDo = (nivel, forma, ibge, ctx) => unidades(nivel, forma, ibge, ctx);
  // Agregação do semestral. Devolve total, por unidade do nível, por município, por sistema, por semestre,
  // por grupo, por parâmetro (com o maior resultado em relação ao VMP), matriz parâmetro × unidade e a lista
  // dos resultados acima do VMP.
  function agrega(fontes, f, nivel, ctx) {
    let suspeitos = 0;
    const munUnidades = new Map(); // município × unidade: um município pode ter sistemas em unidades diferentes
    const total = novaEst(), unidades = new Map(), municipios = new Map(), sistemas = new Map(), semestres = new Map(), grupos = new Map(), params = new Map(), matriz = new Map(), foras = [];
    const pega = (m, k, extra) => { let x = m.get(k); if (!x) m.set(k, (x = { ...extra, est: novaEst() })); return x; };
    for (const { r, origem } of registros(fontes)) {
      if (!passa(r, origem, f, ctx)) continue;
      const pk = chaveParam(r.parametro);
      const aval = avalia(r.resultado, r.vmp);
      const ibge = ibgeDe(r, ctx);
      // na bacia, o registro conta em cada bacia do sistema (ou do município): as unidades podem somar mais que o total
      const uns = unidadesDo(nivel, r.forma, ibge, ctx);
      const [uk, un] = uns[0];
      soma(total, aval, r.forma, pk);
      for (const [k, n] of uns) {
        soma(pega(munUnidades, `${ibge}|${k}`, { ibge, chave: k }).est, aval, r.forma, pk);
        soma(pega(unidades, k, { chave: k, nome: n }).est, aval, r.forma, pk);
      }
      soma(pega(municipios, ibge, { chave: ibge, nome: ctx.municipios.get(ibge) || ibge }).est, aval, r.forma, pk);
      soma(pega(sistemas, r.forma, { chave: r.forma, nome: ctx.sistemas.get(r.forma)?.nome || r.forma, ibge }).est, aval, r.forma, pk);
      soma(pega(semestres, `${r.ano}/${r.semestre}`, { chave: `${r.ano}/${r.semestre}`, ano: r.ano, s: r.semestre }).est, aval, r.forma, pk);
      soma(pega(grupos, r.grupo || "(sem grupo)", { chave: r.grupo || "(sem grupo)" }).est, aval, r.forma, pk);
      const p = pega(params, pk, { chave: pk, nome: r.parametro, grupo: r.grupo, unidadeMedida: r.unidade, vmp: r.vmp, nomes: new Map(), max: null });
      soma(p.est, aval, r.forma, pk);
      p.nomes.set(r.parametro, (p.nomes.get(r.parametro) || 0) + 1);
      if (aval === "fora" || aval === "conforme") {
        const razao = r.vmp ? r.resultado / r.vmp : null;
        if (razao != null && (!p.max || razao > p.max.razao)) p.max = { razao, resultado: r.resultado, vmp: r.vmp, data: r.data, forma: r.forma, ponto: r.ponto };
      }
      let lm = matriz.get(pk);
      if (!lm) matriz.set(pk, (lm = new Map()));
      for (const [k] of uns) {
        const cel = lm.get(k) || { avaliados: 0, fora: 0 };
        if (aval === "fora" || aval === "conforme" || aval === "abaixoLD") cel.avaliados++;
        if (aval === "fora") cel.fora++;
        lm.set(k, cel);
      }
      if (aval === "fora") {
        const razao = r.vmp ? r.resultado / r.vmp : null, sus = suspeito(razao);
        if (sus) { suspeitos++; p.suspeitos = (p.suspeitos || 0) + 1; }
        foras.push({ ...r, ibge, origem: r.origem?.tipo || origem, razao, suspeito: sus, unidadeChave: uk, unidadeNome: uns.map((x) => x[1]).join(" / ") });
      }
    }
    // nome do parâmetro = grafia mais usada
    for (const p of params.values()) p.nome = [...p.nomes].sort((a, b) => b[1] - a[1])[0][0];
    foras.sort((a, b) => (b.razao ?? 0) - (a.razao ?? 0));
    return { total, unidades, municipios, sistemas, semestres, grupos, params, matriz, foras, suspeitos, munUnidades };
  }

  // ---------- vigilância (mesmas regras do painel Água em Goiás) ----------
  // Tabela de parâmetros de um recorte (no BI, um sistema): cada parâmetro com o VMP e a unidade mais recentes,
  // análises avaliadas, abaixo do LD/LQ, acima do VMP, o maior resultado em relação ao VMP e o último resultado.
  // Mesmos filtros e mesma avaliação do resto do BI (avalia/passa). Ordem: acima do VMP primeiro, depois grupo e nome.
  function tabelaParametros(fontes, f, ctx) {
    const ps = new Map();
    for (const { r, origem } of registros(fontes)) {
      if (!passa(r, origem, f, ctx)) continue;
      const k = chaveParam(r.parametro), aval = avalia(r.resultado, r.vmp), data = String(r.data || "");
      let p = ps.get(k);
      if (!p) ps.set(k, (p = { chave: k, grupo: r.grupo || "(sem grupo)", nomes: new Map(), vmp: null, unidade: "", dataVmp: "", registros: 0, avaliados: 0, abaixoLD: 0, fora: 0, semRef: 0, max: null, ultimo: null }));
      p.nomes.set(r.parametro, (p.nomes.get(r.parametro) || 0) + 1);
      p.registros++;
      if (aval === "fora" || aval === "conforme" || aval === "abaixoLD") p.avaliados++;
      if (aval === "abaixoLD") p.abaixoLD++;
      if (aval === "fora") p.fora++;
      if (aval === "semRef") p.semRef++;
      if (r.vmp != null && r.vmp !== "" && !isNaN(r.vmp) && data >= p.dataVmp) { p.vmp = Number(r.vmp); p.unidade = r.unidade || p.unidade; p.dataVmp = data; }
      if (!p.unidade && r.unidade) p.unidade = r.unidade;
      if (aval === "fora" || aval === "conforme") {
        const razao = r.vmp ? r.resultado / r.vmp : null;
        if (razao != null && (!p.max || razao > p.max.razao)) p.max = { razao, resultado: Number(r.resultado), data, ponto: r.ponto };
      }
      if (aval !== "semValor" && (!p.ultimo || data > p.ultimo.data)) p.ultimo = { resultado: Number(r.resultado), data, ponto: r.ponto, aval };
    }
    const lista = [...ps.values()].map(({ nomes, dataVmp, ...p }) => ({ ...p, nome: [...nomes].sort((a, b) => b[1] - a[1])[0][0], taxa: p.avaliados ? p.fora / p.avaliados : null }));
    return lista.sort((a, b) => (b.fora > 0) - (a.fora > 0) || a.grupo.localeCompare(b.grupo, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"));
  }

  const LIMITES_VIG = { turbidez: { ref: "até 5,0 uT", max: 5 }, cloro: { ref: "0,2 a 5,0 mg/L", min: 0.2, max: 5 }, ph: { ref: "6,0 a 9,0", min: 6, max: 9 }, fluoreto: { ref: "até 1,5 mg/L", max: 1.5 } };
  const NOMES_VIG = { ecoli: "Escherichia coli", coliformes: "Coliformes totais", turbidez: "Turbidez", cloro: "Cloro residual livre", ph: "pH", fluoreto: "Fluoreto" };
  function tipoVig(p) {
    if (/Escherichia/i.test(p)) return "ecoli"; if (/coliformes/i.test(p)) return "coliformes";
    if (/Turbidez/i.test(p)) return "turbidez"; if (/Cloro/i.test(p)) return "cloro"; if (/^pH/i.test(p)) return "ph"; if (/Fluoreto/i.test(p)) return "fluoreto";
    return null;
  }
  function classificaVig(parametro, resultado) {
    const t = String(resultado ?? ""), T = t.toUpperCase(), tipo = tipoVig(parametro || "");
    if (tipo === "ecoli" || tipo === "coliformes") return { tipo, sit: T === "PRESENTE" ? "fora" : T === "AUSENTE" ? "dentro" : "sem" };
    const n = t === "" || isNaN(Number(t.replace(",", "."))) ? null : Number(t.replace(",", "."));
    const lim = LIMITES_VIG[tipo];
    if (!lim || n === null) return { tipo, sit: "sem" };
    return { tipo, valor: n, sit: (lim.min == null || n >= lim.min) && (lim.max == null || n <= lim.max) ? "dentro" : "fora" };
  }
  // Vigilância no mesmo recorte (período, foco, nível) do semestral. Por unidade e por tipo de parâmetro.
  function agregaVigilancia(fontes, f, nivel, ctx) {
    const nova = () => ({ amostras: 0, fora: 0, avaliadas: 0 });
    const total = {}, unidades = new Map(), municipios = new Map();
    for (const { r } of registros(fontes)) {
      if (f.anoIni && r.ano < f.anoIni) continue;
      if (f.anoFim && r.ano > f.anoFim) continue;
      if (f.semestre && (r.mes <= 6 ? 1 : 2) !== Number(f.semestre)) continue;
      if (f.sistemas && !f.sistemas.has(r.forma)) continue;
      const ibge = ibgeDe(r, ctx);
      if (f.foco && !noFoco(f.foco, r.forma, ibge, ctx)) continue;
      const c = classificaVig(r.parametro, r.resultado);
      if (!c.tipo) continue;
      const alvos = [[null, null, null], ...unidadesDo(nivel, r.forma, ibge, ctx).map(([k, n]) => [unidades, k, n]), [municipios, ibge, ctx.municipios.get(ibge) || ibge]];
      for (const [m, k, nome] of alvos) {
        let alvo = total;
        if (m) { let u = m.get(k); if (!u) m.set(k, (u = { chave: k, nome, tipos: {} })); alvo = u.tipos; }
        const e = alvo[c.tipo] || (alvo[c.tipo] = nova());
        e.amostras++;
        if (c.sit !== "sem") e.avaliadas++;
        if (c.sit === "fora") e.fora++;
      }
    }
    return { total, unidades, municipios };
  }

  // ---------- hierarquia importada de planilha ----------
  // Linhas (objetos com os cabeçalhos da planilha) → { codigo: {superintendencia, regional, distrito} }.
  // Aceita código do sistema (S/C + 12 dígitos) ou município (código IBGE ou nome), que vale para todos os sistemas dele.
  function lerHierarquia(linhas, ctx) {
    // "fora" afasta colunas parecidas: no modelo, "Escritório regional (SISAGUA)" não é a coluna "Regional"
    const achaCol = (cabs, re, fora) => cabs.find((c) => { const t = semAcento(c).toLowerCase(); return re.test(t) && !(fora && fora.test(t)); });
    // união dos cabeçalhos: a leitura de XLSX omite células vazias, então cada linha pode ter chaves diferentes
    const cabs = [...new Set(linhas.flatMap((l) => Object.keys(l)))];
    const col = {
      codigo: achaCol(cabs, /(cod.*(sist|sisagua|forma|abast))|^codigo$|^sistema \(codigo\)/),
      ibge: achaCol(cabs, /ibge/),
      municipio: achaCol(cabs, /municipio|cidade/, /cod|ibge/),
      superintendencia: achaCol(cabs, /superint/),
      regional: achaCol(cabs, /regional/, /escritorio|sisagua/),
      distrito: achaCol(cabs, /distrito/),
    };
    if (!col.superintendencia && !col.regional && !col.distrito) return { ok: false, erro: "a planilha não tem colunas de superintendência, regional ou distrito" };
    if (!col.codigo && !col.ibge && !col.municipio) return { ok: false, erro: "a planilha não tem coluna de código do sistema, código IBGE ou município" };
    const porNome = new Map([...ctx.municipios].map(([ib, n]) => [semAcento(n).toUpperCase().trim(), ib]));
    const h = {}, problemas = [];
    let aplicadas = 0;
    linhas.forEach((l, i) => {
      const dados = {};
      for (const k of ["superintendencia", "regional", "distrito"]) if (col[k] && String(l[col[k]] ?? "").trim()) dados[k] = String(l[col[k]]).trim();
      if (!Object.keys(dados).length) return;
      let alvos = [];
      const cod = col.codigo && String(l[col.codigo] ?? "").trim().toUpperCase();
      if (cod && /^[SC]\d{12}$/.test(cod)) {
        if (!ctx.sistemas.has(cod)) { if (problemas.length < 20) problemas.push(`linha ${i + 2}: o sistema ${cod} não está no cadastro da Saneago`); return; }
        alvos = [cod];
      }
      else {
        let ib = col.ibge && String(l[col.ibge] ?? "").replace(/\D/g, "").slice(0, 6);
        if (!ib && col.municipio) ib = porNome.get(semAcento(l[col.municipio]).toUpperCase().trim());
        if (ib) alvos = [...ctx.sistemas.values()].filter((s) => s.ibge === ib).map((s) => s.codigo);
      }
      if (!alvos.length) { if (problemas.length < 20) problemas.push(`linha ${i + 2}: sistema ou município não encontrado`); return; }
      for (const a of alvos) h[a] = { ...(h[a] || {}), ...dados };
      aplicadas++;
    });
    return { ok: true, hierarquia: h, aplicadas, sistemas: Object.keys(h).length, problemas, colunas: col };
  }

  return { chaveParam, eTratada, eCaptacao, AVALIACOES, avalia, AGROTOXICOS, agrotoxico, NIVEIS, unidade, unidades, niveisDisponiveis, cascata, MODOS_BACIA,
    taxa, novaEst, somaEst: soma, tabelaParametros, ibgeDe, SUSPEITO, suspeito, registros, noFoco, passa, agrega, LIMITES_VIG, NOMES_VIG, classificaVig, agregaVigilancia, lerHierarquia };
});
