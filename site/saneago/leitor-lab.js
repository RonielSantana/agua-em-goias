// Leitor das planilhas de resultados do laboratório (relatório RLQA051, exportado em .xls).
// Cada planilha é um roteiro de coleta: uma data de coleta e vários blocos "Protocolo", um por ponto,
// com os parâmetros analisados. O leitor devolve os blocos com os nomes de parâmetro como o SISAGUA grava.
// A coluna "Responsável" (matrícula de quem analisou) nunca é lida.
// Funciona no navegador (window.LeitorLab, lendo o .xls com SheetJS) e no Node (require, para os testes).
(function (raiz, fabrica) {
  const L = fabrica();
  if (typeof module === "object" && module.exports) module.exports = L;
  else raiz.LeitorLab = L;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const sa = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const chave = (s) => sa(s).replace(/[^a-z0-9+]/g, "");

  const INO = "Substâncias Inorgânicas", ORG = "Substâncias Orgânicas", AGR = "Agrotóxicos",
    ORGL = "Parâmetros Organolépticos", PSD = "Produtos Secundários de Desinfecção", OUT = "Outros";
  // nome no laboratório (sem acento, espaço e pontuação) → [nome no SISAGUA, grupo, unidade no SISAGUA]
  const PARAMS = {
    antimonio: ["Antimônio", INO, "mg/L"], arsenio: ["Arsênio", INO, "mg/L"], bario: ["Bário", INO, "mg/L"],
    chumbo: ["Chumbo", INO, "mg/L"], cobre: ["Cobre", INO, "mg/L"], cromototal: ["Cromo", INO, "mg/L"],
    cadmio: ["Cádmio", INO, "mg/L"], mercuriototal: ["Mercúrio Total", INO, "mg/L"],
    nitrato: ["Nitrato (como N)", INO, "mg/L"], nitrito: ["Nitrito (como N)", INO, "mg/L"],
    niqueltotal: ["Níquel", INO, "mg/L"], seleniototal: ["Selênio", INO, "mg/L"], uraniototal: ["Urânio", INO, "mg/L"],

    "12dicloroetano": ["1,2 Dicloroetano", ORG, "µg/L"], acrilamida: ["Acrilamida", ORG, "µg/L"],
    benzeno: ["Benzeno", ORG, "µg/L"], benzoapireno: ["Benzo[a]pireno", ORG, "µg/L"],
    cloretodevinila: ["Cloreto de Vinila", ORG, "µg/L"], di2etilhexilftalato: ["Di (2-etilhexil) ftalato", ORG, "µg/L"],
    diclorometano: ["Diclorometano", ORG, "µg/L"], etilbenzeno: ["Etilbenzeno", ORG, "µg/L"],
    tetracloretode: ["Tetracloreto de Carbono", ORG, "µg/L"],
    tetracloretodecarbono: ["Tetracloreto de Carbono", ORG, "µg/L"], tetracloroeteno: ["Tetracloroeteno", ORG, "µg/L"],
    tolueno: ["Tolueno", ORG, "µg/L"], tricloroeteno: ["Tricloroeteno", ORG, "µg/L"], xilenos: ["Xilenos", ORG, "µg/L"],

    "24d": ["2,4 D", AGR, "µg/L"], alacloro: ["Alacloro", AGR, "µg/L"],
    "aldicarbe+": ["Aldicarbe + Aldicarbesulfona + Aldicarbesulfóxido", AGR, "µg/L"],
    "aldrin+dieldrin": ["Aldrin + Dieldrin", AGR, "µg/L"], ametrina: ["Ametrina", AGR, "µg/L"],
    "atrazina+s": ["Atrazina + S-Clorotriazinas (Deetil-Atrazina - Dea, Deisopropil-Atrazina - Dia e Diaminoclorotriazina -Dact)", AGR, "µg/L"],
    carbendazim: ["Carbendazim", AGR, "µg/L"], carbofurano: ["Carbofurano", AGR, "µg/L"],
    ciproconazol: ["Ciproconazol", AGR, "µg/L"], clordano: ["Clordano", AGR, "µg/L"], clorotalonil: ["Clorotalonil", AGR, "µg/L"],
    "clorpirifos+": ["Clorpirifós + clorpirifós-oxon", AGR, "µg/L"], "ddt+ddd+dde": ["DDT + DDD + DDE", AGR, "µg/L"],
    difenoconazol: ["Difenoconazol", AGR, "µg/L"], "dimetoato+ometoato": ["Dimetoato + ometoato", AGR, "µg/L"],
    diuron: ["Diuron", AGR, "µg/L"], epoxiconazol: ["Epoxiconazol", AGR, "µg/L"], fipronil: ["Fipronil", AGR, "µg/L"],
    flutriafol: ["Flutriafol", AGR, "µg/L"], "glifosato+ampa": ["Glifosato + AMPA", AGR, "µg/L"],
    hidroxiatrazina: ["Hidroxi-Atrazina", AGR, "µg/L"], lindanogamahch: ["Lindano (gama HCH)", AGR, "µg/L"],
    malation: ["Malationa", AGR, "µg/L"], malationa: ["Malationa", AGR, "µg/L"], "mancozebe+etu": ["Mancozebe + ETU", AGR, "µg/L"],
    "metamidofos+acefato": ["Metamidofós + Acefato", AGR, "µg/L"], metolacloro: ["Metolacloro", AGR, "µg/L"],
    metribuzim: ["Metribuzim", AGR, "µg/L"], molinato: ["Molinato", AGR, "µg/L"], paraquate: ["Paraquate", AGR, "µg/L"],
    picloram: ["Picloram", AGR, "µg/L"], profenofos: ["Profenofós", AGR, "µg/L"], propargito: ["Propargito", AGR, "µg/L"],
    "protioconazol+prot": ["Protioconazol + ProticonazolDestio", AGR, "µg/L"], simazina: ["Simazina", AGR, "µg/L"],
    tebuconazol: ["Tebuconazol", AGR, "µg/L"], terbufos: ["Terbufós", AGR, "µg/L"], tiametoxam: ["Tiametoxam", AGR, "µg/L"],
    tiodicarbe: ["Tiodicarbe", AGR, "µg/L"], tiram: ["Tiram", AGR, "µg/L"], trifluralina: ["Trifluralina", AGR, "µg/L"],

    "12diclorobenzeno": ["1,2 Diclorobenzeno", ORGL, "mg/L"], "14diclorobenzeno": ["1,4 Diclorobenzeno", ORGL, "mg/L"],
    aluminio: ["Alumínio", ORGL, "mg/L"], amoniacomonh3: ["Amônia (como NH3)", ORGL, "mg/L"],
    cloretos: ["Cloreto", ORGL, "mg/L"], cloreto: ["Cloreto", ORGL, "mg/L"], durezatotal: ["Dureza total", ORGL, "mg/L"],
    ferro: ["Ferro", ORGL, "mg/L"], manganes: ["Manganês", ORGL, "mg/L"], monoclorobenzeno: ["Monoclorobenzeno", ORGL, "mg/L"],
    sulfato: ["Sulfato", ORGL, "mg/L"], sulfetodehidrogenio: ["Sulfeto de hidrogênio", ORGL, "mg/L"], sodio: ["Sódio", ORGL, "mg/L"],
    zinco: ["Zinco", ORGL, "mg/L"], solidostotais: ["Sólidos Dissolvidos totais", ORGL, "mg/L"],
    solidosdissolvidostotais: ["Sólidos Dissolvidos totais", ORGL, "mg/L"],

    trihalometanostotal: ["Trihalometanos Total", PSD, "mg/L"], acidoshaloaceticos: ["Ácidos Haloacéticos Total", PSD, "mg/L"],
    acidoshaloaceticostotal: ["Ácidos Haloacéticos Total", PSD, "mg/L"],

    condutividade: ["Condutividade elétrica", OUT, "µS/cm"], dbo: ["Demanda Bioquímica de Oxigênio (DBO)", OUT, "mg/L"],
    od: ["Oxigênio Dissolvido (OD)", OUT, "mg/L"], fosforototal: ["Fósforo Total", OUT, "mg/L"],
    turbidez: ["Turbidez", OUT, "uT"], ph: ["pH", OUT, ""],
  };
  // nomes que o laboratório grava de outro jeito do SISAGUA; aparecem no "Como funciona" e nos avisos
  const APROXIMADOS = {
    solidostotais: "Sólidos totais entra como \"Sólidos Dissolvidos totais\"",
  };

  // nome que o laboratório usa e o SISAGUA grava de outro jeito: o registro fica com o nome do laboratório, mas o
  // ponto × parâmetro e o VMP vêm do nome do SISAGUA (o VMP de 1,2 mg/L do SISAGUA é o da Portaria para NH3)
  const EQUIVALENTE = { "Amônia (como NH3)": "Amônia (como N)" };
  const nomeSisagua = (nome) => EQUIVALENTE[nome] || nome;

  const unidadeLab = (u) => { const s = String(u ?? "").trim().replace(/μ/g, "µ"); return s === "-" ? "" : s; };
  // mg/L ↔ µg/L quando o laboratório usa outra unidade que o SISAGUA (Etilbenzeno, Tolueno, Xilenos)
  function converte(v, de, para) {
    if (de === para || de === "" || para === "") return { v, ok: true };
    const k = `${de}>${para}`;
    if (k === "mg/L>µg/L") return { v: Number((v * 1000).toPrecision(12)), ok: true };
    if (k === "µg/L>mg/L") return { v: Number((v / 1000).toPrecision(12)), ok: true };
    return { v, ok: false };
  }
  function numero(s) {
    const t = String(s ?? "").trim();
    // "8.759,00" é milhar; "0.001" não (o primeiro grupo de milhar nunca começa com zero)
    if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
    if (/^-?\d+(,\d+)?$/.test(t)) return Number(t.replace(",", "."));
    if (/^-?\d+\.\d+$/.test(t)) return Number(t);
    return null;
  }
  function dataIso(s) {
    const m = String(s ?? "").match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (!m) return null;
    const [d, mes, a] = [+m[1], +m[2], +m[3]];
    const t = new Date(Date.UTC(a, mes - 1, d));
    if (a < 2000 || t.getUTCMonth() !== mes - 1 || t.getUTCDate() !== d) return null;
    return `${m[3]}-${m[2]}-${m[1]}`;
  }
  // Tipo de ponto pela descrição do laboratório; a pessoa pode trocar na tela.
  const CAPTACAO = "PONTO DE CAPTAÇÃO", SAIDA = "SAÍDA DO TRATAMENTO", REDE = "SISTEMA DE DISTRIBUIÇÃO";
  // Ponto de controle "completo" (com agrotóxicos) fora da captação é, na prática, a saída do tratamento;
  // a descrição explícita (água bruta, saída, rede) vale antes disso.
  function tipoDoPonto(descricao, grupos) {
    const d = sa(descricao).toUpperCase();
    if (/AGUA BRUTA|CAPTA/.test(d)) return CAPTACAO;
    if (/SAIDA|\bST\b|TRATAMENTO/.test(d)) return SAIDA;
    if (/\bREDE\b/.test(d)) return REDE;
    if (grupos && grupos.has(AGR)) return SAIDA;
    return REDE;
  }
  // Município do laboratório → código IBGE. Aceita "PV VENDINHA-PADRE BERNARDO" e "P. BERNARDO".
  function municipioDe(nome, municipios) {
    const n = sa(nome).toUpperCase().replace(/\s+/g, " ").trim();
    const lista = municipios.map((m) => ({ ibge: m.ibge, n: sa(m.nome).toUpperCase() }));
    const exato = lista.find((m) => m.n === n);
    if (exato) return exato.ibge;
    for (const parte of n.split(/\s*-\s*/).reverse()) {
      const ws = parte.split(" ");
      const achados = lista.filter((m) => {
        const mw = m.n.split(" ");
        return mw.length === ws.length && mw.every((w, i) => (ws[i].endsWith(".") ? w.startsWith(ws[i].slice(0, -1)) : w === ws[i]));
      });
      if (achados.length === 1) return achados[0].ibge;
    }
    return null;
  }

  // Lê as linhas de uma planilha (matriz de textos, coluna A = índice 0).
  function analisa(linhas, opcoes = {}) {
    const avisos = [], ignorados = {}, blocos = [];
    let coleta = null, bloco = null, cols = null, naoRealizados = 0;
    const datas = new Set();
    for (const bruta of linhas || []) {
      const l = (bruta || []).map((x) => String(x ?? "").trim());
      const i0 = l.findIndex((x) => x !== "");
      if (i0 < 0) continue;
      // a data pode estar na mesma célula do rótulo ou na célula seguinte preenchida
      const idc = l.findIndex((x) => /^data da coleta/i.test(x));
      if (idc >= 0) {
        const d = dataIso(l[idc]) || dataIso(l.slice(idc + 1).find((x) => x !== ""));
        if (d) { coleta = d; datas.add(d); }
      }
      if (/^protocolo/i.test(l[i0])) {
        const g = (k) => l[i0 + k] || "";
        bloco = { protocolo: (l[i0].match(/\d+\s*\/\s*\d+/) || [""])[0].replace(/\s/g, ""), municipio: g(5), setor: g(11), descricao: g(12), idPonto: "", data: coleta, registros: [] };
        blocos.push(bloco); cols = null;
        continue;
      }
      if (!bloco) continue;
      const id = l[i0].match(/^ide[a-z]*ca[cç][aã]o do ponto[\s:nº°.-]*(\d[\w-]*)/i);
      if (id) { bloco.idPonto = id[1]; continue; }
      if (/^par[aâ]metros$/i.test(l[i0])) {
        cols = { nome: i0, res: l.findIndex((x) => /^resultado$/i.test(x)), uni: l.findIndex((x) => /^unidade$/i.test(x)) };
        continue;
      }
      if (!cols || cols.res < 0) continue;
      const nome = l[cols.nome], txt = l[cols.res], uni = unidadeLab(l[cols.uni]);
      if (!nome) continue;
      const p = PARAMS[chave(nome)];
      if (!p) { ignorados[nome] = (ignorados[nome] || 0) + 1; continue; }
      const t = sa(txt);
      if (/^nao (realizad|aplicav)/.test(t) || t === "" || t === "-") { naoRealizados++; continue; }
      let resultado, situacao;
      if (/^nao detectad/.test(t)) { resultado = -1; situacao = "Não detectado"; }
      else {
        const n = numero(txt);
        if (n == null) { avisos.push(`${p[0]} com resultado "${txt}" no protocolo ${bloco.protocolo}: não é número, ficou de fora`); continue; }
        const c = converte(n, uni, p[2]);
        if (!c.ok) { avisos.push(`${p[0]} em ${uni}, mas o SISAGUA usa ${p[2]} (protocolo ${bloco.protocolo}): ficou de fora`); continue; }
        resultado = c.v;
      }
      const r = { parametro: p[0], grupo: p[1], unidade: p[2], resultado, nomeLab: nome };
      if (situacao) r.situacao = situacao;
      bloco.registros.push(r);
    }
    // cada bloco fica com a própria data, ano e semestre; sem data acima dele, usa a única data da planilha
    let semData = 0, semId = 0;
    for (const b of blocos) {
      if (!b.data && datas.size === 1) b.data = coleta;
      if (!b.data) semData++;
      if (!b.idPonto) semId++;
      b.ano = b.data ? +b.data.slice(0, 4) : null;
      b.semestre = b.data ? (+b.data.slice(5, 7) <= 6 ? 1 : 2) : null;
      b.tipo = tipoDoPonto(b.descricao, new Set(b.registros.map((r) => r.grupo)));
    }
    if (semData && coleta) avisos.push(`${semData} ponto(s) sem data da coleta acima do bloco: ficaram de fora`);
    if (semId) avisos.push(`${semId} ponto(s) sem o número de identificação do ponto: ficaram de fora`);
    if (!coleta) avisos.push("a planilha não tem a data da coleta (linha \"Data da Coleta\")");
    if (datas.size > 1) avisos.push(`a planilha tem ${datas.size} datas de coleta; cada ponto ficou com a data que aparece acima dele`);
    const semBloco = !blocos.length;
    if (semBloco) avisos.push("nenhum bloco \"Protocolo\" encontrado: não parece o relatório de resultados do laboratório (RLQA051)");
    const ano = coleta ? +coleta.slice(0, 4) : null, semestre = coleta ? (+coleta.slice(5, 7) <= 6 ? 1 : 2) : null;
    const aproximados = new Set();
    for (const b of blocos) for (const r of b.registros) { const k = chave(r.nomeLab); if (APROXIMADOS[k]) aproximados.add(APROXIMADOS[k]); }
    return { arquivo: opcoes.arquivo || "", coleta, ano, semestre, blocos, ignorados, naoRealizados, avisos, aproximados: [...aproximados] };
  }

  // Sistema mais provável para um ponto, comparando as palavras do setor e da descrição com o nome do sistema.
  // Devolve { codigo, forca: "nome" } só quando um único sistema do município casa; senão null.
  const GENERICAS = new Set("uta eta saa sac sistema de do da dos das e jardim parque pq setor residencial vila loteamento st ponto saida tratamento rede reservatorio rua qd lt area especial escola municipal estadual".split(" "));
  const palavras = (s) => sa(s).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !GENERICAS.has(w));
  // mesma palavra ou uma letra de diferença em palavra longa ("EDITE"/"EDITH", "VALPARAIZO"/"VALPARAISO");
  // "CENTRO" não casa com "CENTRAL" (duas letras)
  function umaLetra(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, dif = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++dif > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return dif + (a.length - i) + (b.length - j) <= 1;
  }
  const casa = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && !/\d/.test(a + b) && umaLetra(a, b));
  const romanos = (ws) => ws.filter((w) => /^[ivx]+$/.test(w));
  function sugereSistema(ponto, sistemas) {
    // "PV MONTE ALTO-PADRE BERNARDO": o povoado (antes do hífen) ajuda; o nome do município, não
    const povoado = (sa(ponto.municipio).match(/^pv\s+(.+?)\s*-/) || [])[1] || "";
    const doPonto = palavras(`${povoado} ${ponto.setor} ${ponto.descricao}`), romP = romanos(doPonto);
    let melhor = null, nota = 0, empate = false;
    for (const s of sistemas) {
      const nomes = [s.nome, ...(s.etas || [])].map(palavras);
      const n = Math.max(0, ...nomes.map((ws) => {
        if (!ws.length) return 0;
        // "ESTRELA DALVA XIII" não é "ESTRELA DALVA XVI": numeral romano diferente nos dois lados descarta
        const romS = romanos(ws);
        if (romS.length && romP.length && !romS.some((r) => romP.includes(r))) return 0;
        // o numeral só desempata ("MESQUITA I" × "MESQUITA II"); sozinho não liga nada
        const nomeadas = ws.filter((w) => !/^[ivx]+$/.test(w));
        if (!nomeadas.length) return 0;
        const n = nomeadas.filter((w) => doPonto.some((p) => casa(w, p))).length;
        return n ? (n + romS.filter((r) => romP.includes(r)).length) / ws.length : 0;
      }));
      if (n > nota) { melhor = s; nota = n; empate = false; }
      else if (n === nota && n > 0) empate = true;
    }
    if (melhor && !empate && nota >= 0.5) return { codigo: melhor.codigo, forca: "nome" };
    // "ETA/RESERVATÓRIO", "APOIADO ETA ...": a única ETA do município
    if (/\beta\b/.test(sa(ponto.descricao))) {
      const etas = sistemas.filter((s) => /^ETA\b/.test(s.nome));
      if (etas.length === 1) return { codigo: etas[0].codigo, forca: "eta" };
    }
    return null;
  }

  // No navegador: lê o .xls com SheetJS (window.XLSX) e analisa a primeira aba.
  async function le(arquivo, opcoes = {}) {
    const XLSX = (typeof self !== "undefined" && self.XLSX) || opcoes.XLSX;
    if (!XLSX) throw new Error("o leitor de planilhas não carregou; confira a internet e tente de novo");
    const buf = await arquivo.arrayBuffer();
    let wb;
    try { wb = XLSX.read(buf, { type: "array", cellDates: false }); }
    catch (e) { throw new Error("não foi possível abrir a planilha (arquivo corrompido ou de outro formato)"); }
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws || !ws["!ref"]) throw new Error("a planilha está vazia");
    const rg = XLSX.utils.decode_range(ws["!ref"]); rg.s.c = 0; rg.s.r = 0;
    const linhas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "", range: rg, blankrows: false });
    return analisa(linhas, { ...opcoes, arquivo: arquivo.name });
  }

  // Tipo de um ponto que aparece em vários blocos (rotina e semestral): o mais específico vence.
  const ORDEM_TIPO = [CAPTACAO, SAIDA, REDE];
  const tipoDosBlocos = (tipos) => ORDEM_TIPO.find((t) => tipos.includes(t)) || REDE;

  return { analisa, le, sugereSistema, tipoDosBlocos, nomeSisagua, tipoDoPonto, municipioDe, numero, chave, PARAMS, CAPTACAO, SAIDA, REDE };
});
