// Leitor do formulário "Controle Semestral - Sistema de Abastecimento de Água (SAA)" do SISAGUA, em PDF.
// Duas partes: extraiItens (navegador, pdf.js) tira o texto com posição; analisa (função pura, testada no Node)
// monta os registros no formato do banco de complemento. Nome e cargo do responsável não são lidos.
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.LeitorPDF = fabrica();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
  const sa = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const PONTOS = { captacao: "PONTO DE CAPTAÇÃO", saida: "SAÍDA DO TRATAMENTO", rede: "SISTEMA DE DISTRIBUIÇÃO" };
  const GRUPOS = [
    [/^substancias inorganicas$/, "Substâncias Inorgânicas"], [/^substancias organicas$/, "Substâncias Orgânicas"],
    [/^agrotoxicos$/, "Agrotóxicos"], [/^parametros organo/, "Parâmetros Organolépticos"],
    [/^radioatividade$/, "Radioatividade"], [/^outros$/, "Outros"],
  ];
  const PSD = "Produtos Secundários de Desinfecção";
  // rótulos do cabeçalho: o valor de um campo para no próximo; nome, cargo e contato de pessoa nunca entram no valor
  const ROTULO_CAB = /^(uf|municipio|semestre\/ano|nome|codigo do saa|data de preenchimento|cargo|responsavel|telefone|e-?mail|instituicao|assinatura)|:$/;
  const ROTULO = /^(data da coleta|data da analise|resultado|ld\s*\(|lq\s*\()/;
  const tipoRotulo = (t) => (t.startsWith("data da coleta") ? "coleta" : t.startsWith("data da analise") ? "analise" : t.startsWith("resultado") ? "resultado" : t.startsWith("ld") ? "ld" : "lq");
  const NAO_FEITO = /^nao (realizado|aplicavel)$/;
  const DATA = /^(\d{2})\/(\d{2})\/(\d{4})$/;
  const NUM = /^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+([.,]\d+)?$/;
  const LIMITE = /^[<>]\s*\d[\d.,]*$/; // "< 0,5" escrito no campo do resultado
  // unidade como o SISAGUA grava: µ (U+00B5) no lugar do μ grego e do "u"; turbidez sai como mg/L no formulário
  const UNIDADE_FIXA = { Turbidez: "uT" };
  const unidadeSisagua = (u, parametro) => UNIDADE_FIXA[parametro] || String(u || "").replace(/\u03bc/g, "\u00b5").replace(/^u(?=[gS]\/|S\/)/, "\u00b5").trim();
  const br = (iso) => iso.split("-").reverse().join("/");
  const numero = (s) => {
    let t = String(s).replace(/[<>\s]/g, "");
    // "1.234,5" e "1.234" são milhar; "0.001" é decimal (ponto no lugar da vírgula)
    if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, "");
    return Number(t.replace(",", "."));
  };

  // ---------- navegador: texto com posição, página a página ----------
  let carregando = null;
  function carregaPdfjs() {
    if (typeof window === "undefined") return Promise.reject(new Error("pdf.js só no navegador"));
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return (carregando ||= new Promise((ok, falha) => {
      const s = document.createElement("script");
      s.src = PDFJS + "pdf.min.js";
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js"; ok(window.pdfjsLib); };
      s.onerror = () => { carregando = null; falha(new Error("não deu para carregar o leitor de PDF (sem internet?)")); };
      document.head.appendChild(s);
    }));
  }
  // O formulário guarda texto em branco sobre branco (cópias de valores, "Não Detectado", listas de opções).
  // O pdf.js não dá a cor do texto; então a página é desenhada e o item sem tinta na sua área fica marcado como oculto.
  const ESCALA = 1.5;
  function tinta(img, largura, altura, it) {
    const x0 = Math.max(0, Math.floor(it.x * ESCALA)), x1 = Math.min(largura, Math.ceil((it.x + it.w) * ESCALA));
    const y0 = Math.max(0, Math.floor((it.y - it.h * 0.8) * ESCALA)), y1 = Math.min(altura, Math.ceil((it.y + it.h * 0.1) * ESCALA));
    let escuros = 0, total = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const k = (y * largura + x) * 4;
      total++;
      if (img[k] * 0.299 + img[k + 1] * 0.587 + img[k + 2] * 0.114 < 150) escuros++;
    }
    return total ? escuros / total : 1;
  }
  async function extraiItens(dados) {
    const bytes = new Uint8Array(dados);
    if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") throw new Error("o arquivo não é um PDF válido (cópia incompleta ou corrompida?)");
    const pdfjs = await carregaPdfjs();
    let doc;
    try { doc = await pdfjs.getDocument({ data: bytes }).promise; } catch (e) {
      if (e && e.name === "PasswordException") throw new Error("o PDF está protegido por senha");
      throw new Error(`o PDF não pôde ser aberto (${e && e.name === "InvalidPDFException" ? "estrutura inválida, arquivo provavelmente corrompido" : e?.message || e})`);
    }
    const paginas = [], tela = document.createElement("canvas"), ctx = tela.getContext("2d", { willReadFrequently: true });
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        const p = await doc.getPage(n), vp = p.getViewport({ scale: 1 }), tc = await p.getTextContent();
        const vpE = p.getViewport({ scale: ESCALA });
        tela.width = Math.ceil(vpE.width); tela.height = Math.ceil(vpE.height);
        await p.render({ canvasContext: ctx, viewport: vpE }).promise;
        const img = ctx.getImageData(0, 0, tela.width, tela.height).data;
        const itens = tc.items.filter((it) => it.str && it.str.trim()).map((it) => {
          const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]); // y de cima para baixo, já com a rotação da página
          return { s: it.str, x, y, w: it.width, h: it.height };
        });
        for (const it of itens) if (it.w > 0 && tinta(img, tela.width, tela.height, it) < 0.02) it.oculto = true;
        paginas.push({ w: vp.width, h: vp.height, itens });
        p.cleanup();
      }
    } finally {
      tela.width = tela.height = 0;
      await doc.destroy();
    }
    return paginas;
  }

  // ---------- análise ----------
  // Cabeçalho (página 1): código do SAA, semestre/ano, município, ETA, tipo e nome do manancial.
  function cabecalho(paginas) {
    const p1 = (paginas[0]?.itens || []).filter((i) => !i.oculto);
    const direita = (re) => {
      const r = p1.find((i) => re.test(sa(i.s)));
      if (!r) return null;
      // o valor vai até o próximo rótulo da mesma linha ("ALEXANIA" para antes de "Semestre/Ano"); rótulo partido
      // em duas linhas ("Código do SAA" / "(Sisagua)") fica um pouco acima ou abaixo do valor, mas também o encerra
      const corte = Math.min(...p1.filter((i) => Math.abs(i.y - r.y) < 8 && i.x > r.x + r.w - 1 && ROTULO_CAB.test(sa(i.s))).map((i) => i.x));
      const lin = p1.filter((i) => Math.abs(i.y - r.y) < 4 && i.x > r.x + r.w - 1 && i.x < corte).sort((a, b) => a.x - b.x);
      return lin.length ? lin.map((i) => i.s).join(" ").replace(/\s+/g, " ").trim() : null;
    };
    const todo = p1.map((i) => i.s).join(" ");
    const forma = (todo.match(/\b[SC]\d{12}\b/) || [])[0] || null;
    const semTxt = direita(/^semestre\/ano$/) || "";
    const m = semTxt.match(/([12])\s*[°ºo]\s*semestre\D*(\d{4})/i);
    const marcado = (re) => p1.some((i) => re.test(sa(i.s)) && p1.some((c) => c.s.includes("☒") && Math.abs(c.y - i.y) < 4 && c.x > i.x && c.x - (i.x + i.w) < 30));
    const sup = marcado(/^superficial$/), sub = marcado(/^subterraneo$/);
    return {
      forma, ano: m ? Number(m[2]) : null, semestre: m ? Number(m[1]) : null,
      municipio: direita(/^municipio$/), eta: direita(/^nome da eta\/uta$/), sistema: direita(/^nome do saa$/),
      captacao: sup && !sub ? "SUPERFICIAL" : sub && !sup ? "SUBTERRÂNEO" : sup && sub ? "SUPERFICIAL E SUBTERRÂNEO" : null,
    };
  }

  // Marcadores que mudam o estado: seção (ponto), grupo e linha de cabeçalho das colunas.
  function marcador(i) {
    const t = sa(i.s);
    if (/^1\.1\b/.test(t)) return { ponto: PONTOS.captacao };
    if (/^1\.2\b/.test(t)) return { ponto: PONTOS.saida };
    if (/^1\.3\b/.test(t)) return { ponto: PONTOS.rede };
    if (/^(monitoramento de )?produtos secundarios/.test(t)) return { ponto: PONTOS.rede, grupo: PSD };
    for (const [re, g] of GRUPOS) if (re.test(t)) return { grupo: g };
    return null;
  }

  // nomes = lista de nomes de parâmetro do SISAGUA, para devolver o nome como ele aparece lá.
  // vmps = { "parametro|unidade": vmp } do SISAGUA, para o VMP que o formulário não trouxe.
  function analisa(paginas, { nomes = [], vmps: vmpsRef = {}, arquivo = "" } = {}) {
    const cab = cabecalho(paginas), avisos = [], blocos = [];
    const chave = (n) => sa(n).replace(/[\s,-]/g, "");
    const canon = new Map(nomes.map((n) => [chave(n), n]));
    // nome com uma letra de diferença do SISAGUA (lá está "Protioconazol + ProticonazolDestio"): só nome longo e sem empate
    const umaLetra = (a, b) => {
      if (Math.abs(a.length - b.length) > 1) return false;
      let i = 0; while (i < a.length && a[i] === b[i]) i++;
      return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
    };
    const parecido = (k) => { if (k.length < 12) return null; const c = [...canon.keys()].filter((x) => umaLetra(k, x)); return c.length === 1 ? canon.get(c[0]) : null; };
    let ponto = null, grupo = null, colunas = null, atual = null;

    paginas.forEach((pg, ip) => {
      const itens = pg.itens.filter((i) => !i.oculto && i.y > 30 && !/^formulario de controle semestral/.test(sa(i.s)) && !/^sistema de informacao de vigilancia/.test(sa(i.s)));
      const rotulos = itens.filter((i) => ROTULO.test(sa(i.s)) && i.x < pg.w * 0.45);
      if (!rotulos.length && !itens.some(marcador)) return;
      const xRot = rotulos.length ? Math.min(...rotulos.map((i) => i.x)) : pg.w * 0.3;
      const fimRot = rotulos.length ? Math.max(...rotulos.map((i) => i.x + i.w)) : pg.w * 0.45;
      const hs = rotulos.map((i) => i.h).filter((h) => h > 0).sort((a, b) => a - b), hRot = hs[hs.length >> 1] || 0;
      // bloco que vem da página anterior: a linha do resultado pode ter sido cortada na quebra de página
      const vindo = atual, yPrimeiro = rotulos.length ? Math.min(...rotulos.map((i) => i.y)) : -1;
      // eventos na ordem vertical
      const ev = [];
      for (const i of itens) {
        const mk = marcador(i);
        if (mk && i.x < pg.w * 0.2) ev.push({ y: i.y, mk });
        if (sa(i.s) === "dados") {
          const cab = itens.filter((c) => Math.abs(c.y - i.y) < 3 && c.x > i.x + i.w + 5).sort((a, b) => a.x - b.x);
          if (cab.length) ev.push({ y: i.y, cols: cab.map((c) => ({ nome: c.s.trim(), centro: c.x + c.w / 2 })) });
        }
      }
      for (const r of rotulos) ev.push({ y: r.y, rot: r });
      ev.sort((a, b) => a.y - b.y || (a.mk ? -1 : 0));
      for (const e of ev) {
        // marcador fecha o bloco aberto (rótulo seguinte sem "Data da coleta" abre outro, não cai no anterior);
        // seção nova exige o cabeçalho de colunas dela
        if (e.mk) { atual = null; if (e.mk.ponto) { ponto = e.mk.ponto; colunas = null; if (!e.mk.grupo) grupo = null; } if (e.mk.grupo) grupo = e.mk.grupo; continue; }
        if (e.cols) {
          colunas = e.cols.map((c, k, l) => ({ nome: c.nome, de: k ? (l[k - 1].centro + c.centro) / 2 : fimRot + 2, ate: k < l.length - 1 ? (c.centro + l[k + 1].centro) / 2 : pg.w }));
          continue;
        }
        const tipo = tipoRotulo(sa(e.rot.s));
        if (tipo === "coleta" || !atual) {
          atual = { ponto, grupo, colunas, linhas: [], esquerda: [], pag: ip };
          blocos.push(atual);
        }
        const un = (e.rot.s.match(/\(([^)]+)\)/) || [])[1];
        atual.linhas.push({ tipo, y: e.rot.y, pag: ip, unidade: un && !/^\d$/.test(un) ? un.trim() : null, colunas: atual.colunas });
      }
      // texto da coluna do parâmetro: vai para o bloco que começa logo acima (ou o que veio da página anterior)
      // (o formulário traz texto oculto nessa coluna: "Arsênio2", "1", "Não Realizado", "Não Detectado")
      const blocosPag = blocos.filter((b) => b.linhas.some((l) => l.pag === ip));
      const faixa = new Map(blocosPag.map((b) => { const ys = b.linhas.filter((l) => l.pag === ip).map((l) => l.y); return [b, [Math.min(...ys) - 16, Math.max(...ys) + 16]]; }));
      for (const i of itens) {
        if (i.x + i.w > xRot - 2 || marcador(i)) continue;
        const t = sa(i.s);
        if (!t || /^(parametro|nao (detectado|realizado|aplicavel)$|nota)/.test(t) || /^\(\d\)$/.test(t) || NUM.test(i.s.trim())) continue;
        let alvo = null;
        for (const b of blocosPag) { const [y0, y1] = faixa.get(b); if (i.y >= y0 && i.y <= y1 && y0 + 16 <= i.y + 14) alvo = b; }
        if (!alvo) for (const b of blocosPag) { const [y0, y1] = faixa.get(b); if (i.y >= y0 && i.y <= y1) { alvo = b; break; } }
        alvo?.esquerda.push({ s: i.s.trim(), y: i.y, pag: ip });
      }
      // valores: cada item da área de valores vai para o rótulo mais próximo do bloco, pelo tipo
      for (const i of itens) {
        if (i.x < fimRot - 1) continue;
        const t = i.s.trim(), ts = sa(t);
        if (!t || /^\(\d\)$/.test(t)) continue;
        // texto oculto do formulário vem em corpo miúdo (5–6 pt contra 9–10 do texto visível; nas páginas
        // dos subprodutos, 4,7 contra 7): compara com a altura dos rótulos da própria página
        if (i.h != null && hRot && i.h < hRot * 0.75) continue;
        const caixa = /^[☒☐]/.test(t);
        const tipoV = DATA.test(t) || /^\/$/.test(t) ? "data" : NAO_FEITO.test(ts) ? "nao" : caixa || /^<\s*l[dq]/.test(ts) ? "caixa" : NUM.test(t) ? "num" : LIMITE.test(t) ? "limite" : null;
        if (!tipoV) continue;
        let melhor = null, dist = 1e9;
        for (const b of blocosPag) for (const l of b.linhas) {
          if (l.pag !== ip) continue;
          const serve = tipoV === "data" ? l.tipo === "coleta" || l.tipo === "analise" : tipoV === "num" ? ["resultado", "ld", "lq"].includes(l.tipo) : l.tipo === "resultado"; // caixa, nao, limite
          const d = Math.abs(l.y - i.y);
          if (serve && d < dist) { dist = d; melhor = { b, l }; }
        }
        // caixa marcada antes do primeiro rótulo da página: resto do "Resultado" do bloco da página anterior
        if ((!melhor || dist > 26) && tipoV === "caixa" && vindo && i.y < yPrimeiro) {
          const l = vindo.linhas.filter((x) => x.tipo === "resultado").at(-1);
          if (l && l.pag === ip - 1) { melhor = { b: vindo, l }; dist = 0; }
        }
        if (!melhor || dist > 26) continue;
        const cols = melhor.l.colunas || [];
        const k = cols.findIndex((c) => i.x + Math.min(i.w, 20) / 2 >= c.de && i.x < c.ate);
        if (k < 0) continue;
        (melhor.l.valores ||= []).push({ k, tipo: tipoV, s: t, x: i.x, y: i.y, w: i.w, pag: ip });
      }
    });

    // blocos → registros
    const registros = [], semData = {}, foraSem = [], datasInvalidas = new Set();
    const onde = (b, k) => { const c = b.linhas[0].colunas?.[k]?.nome; return c && sa(c) !== sa(b.ponto) ? `${b.ponto}, ${c}` : b.ponto; };
    let naoFeitos = 0;
    for (const b of blocos) {
      const esq = b.esquerda.sort((a, c) => a.pag - c.pag || a.y - c.y);
      // o texto do VMP pode vir partido em mais de um item: junta até fechar o parêntese
      const iVmp = esq.findIndex((x) => /\bvmp\b/i.test(x.s));
      const doVmp = new Set();
      if (iVmp >= 0) for (let j = iVmp; j < esq.length && j < iVmp + 3; j++) { doVmp.add(esq[j]); if (esq[j].s.includes(")")) break; }
      const vmpTxt = [...doVmp].map((x) => x.s).join(" ");
      // "(VMP: 0, 1 mg/L)": o formulário às vezes põe espaço dentro do número
      let vm = vmpTxt.match(/VMP\s*:?\s*(\d[\d.,\s]*\d|\d)\s*([^)]*)\)/i);
      // faixa ("6,0 a 9,5"): não é um VMP único
      if (vm && /^(a|ate|-|–)\s/i.test(sa(vm[2]) + " ")) { avisos.push(`VMP em faixa (${vmpTxt.replace(/[()]/g, "").trim()}) não foi lido como valor único`); vm = null; }
      let nomeBruto = esq.filter((x) => !doVmp.has(x)).map((x) => x.s).join(" ").replace(/\(\d\)\s*$/, "").replace(/\s+/g, " ").trim();
      // cópia oculta do nome seguida de um dígito: "Arsênio2 Arsênio", "1,2 Dicloroetano2 1,2 Dicloroetano"
      const cola = (x) => sa(x).replace(/[\s,-]/g, "");
      for (const m of nomeBruto.matchAll(/\d\s+/g)) {
        const antes = nomeBruto.slice(0, m.index), depois = nomeBruto.slice(m.index + m[0].length);
        if (antes && cola(antes) === cola(depois)) { nomeBruto = depois; break; }
      }
      // nos subprodutos, o número do bimestre vem colado ao nome ("Trihalometanos2", "Clorato3")
      if (b.grupo === PSD) nomeBruto = nomeBruto.replace(/(\D)[1-3]$/, "$1");
      if (!nomeBruto) { if (b.linhas.length > 1) avisos.push(`bloco sem nome de parâmetro (${b.grupo || "?"}, ${b.ponto || "?"})`); continue; }
      const chaveNome = chave(nomeBruto);
      const parametro = canon.get(chaveNome) || canon.get(chaveNome + "total") || parecido(chaveNome) || nomeBruto;
      const linha = (tipo) => b.linhas.filter((l) => l.tipo === tipo);
      if (linha("resultado").length > 1) avisos.push(`${parametro} (${b.ponto}): mais de uma linha de resultado no mesmo bloco; confira no PDF`);
      if (!b.colunas?.length && b.linhas.length > 2) avisos.push(`${parametro} (${b.ponto}): não achei o cabeçalho das colunas; valores não lidos`);
      const unidade = unidadeSisagua(linha("resultado")[0]?.unidade || (vm ? vm[2].trim() : ""), parametro);
      const nCols = Math.max(1, ...b.linhas.map((l) => (l.colunas || []).length));
      for (let k = 0; k < nCols; k++) {
        const vals = (tipo) => linha(tipo).flatMap((l) => (l.valores || []).filter((v) => v.k === k));
        // "00/01/1900" é o campo de data vazio em alguns formulários: conta como sem data
        const dataDe = (tipo) => {
          const v = vals(tipo).find((x) => DATA.test(x.s)); if (!v) return null;
          const [, d, m, a] = v.s.match(DATA);
          const dt = new Date(Date.UTC(+a, +m - 1, +d));
          if (+a < 2000 || dt.getUTCMonth() !== +m - 1 || dt.getUTCDate() !== +d) { if (tipo === "coleta") datasInvalidas.add(v.s); return null; }
          return `${a}-${m}-${d}`;
        };
        const res = vals("resultado");
        const marcadas = res.filter((v) => v.tipo === "caixa" && v.s.startsWith("☒"));
        // caixa e rótulo podem vir juntos ("☒< LD") ou separados ("☒" e "< LD" na mesma linha)
        const qual = (c) => { const junto = sa(c.s.slice(1)); if (/^<\s*l[dq]/.test(junto)) return junto.includes("lq") ? "LQ" : "LD"; const r = res.find((v) => v !== c && v.pag === c.pag && /^<\s*l[dq]/.test(sa(v.s)) && Math.abs(v.y - c.y) < 4 && v.x > c.x && v.x - c.x < 25); return r ? (sa(r.s).includes("lq") ? "LQ" : "LD") : null; };
        const abaixo = marcadas.map(qual).filter(Boolean);
        const num = res.find((v) => v.tipo === "num");
        const coleta = dataDe("coleta");
        const ld = vals("ld").find((v) => v.tipo === "num"), lq = vals("lq").find((v) => v.tipo === "num");
        let resultado = null, situacao = null;
        if (abaixo.includes("LD")) { resultado = -1; situacao = "< LD"; }
        else if (abaixo.includes("LQ")) { resultado = -1; situacao = "< LQ"; }
        else if (num) resultado = numero(num.s);
        else {
          const lim = res.find((v) => v.tipo === "limite");
          if (lim && lim.s.startsWith("<")) { resultado = -1; situacao = lim.s.replace(/\s+/g, " "); avisos.push(`${parametro} (${onde(b, k)}): resultado escrito "${lim.s}", gravado como abaixo do limite (−1)`); }
          else if (lim) avisos.push(`${parametro} (${onde(b, k)}): resultado escrito "${lim.s}" não é um valor exato; não gravado`);
        }
        // "Não Aplicável" às vezes fica como texto residual do campo; caixa marcada ou número valem mais
        if (resultado == null && res.some((v) => v.tipo === "nao")) {
          naoFeitos++;
          if (coleta) avisos.push(`${parametro} (${onde(b, k)}): coleta em ${br(coleta)}, mas o resultado está como não realizado/não aplicável`);
          continue;
        }
        if (resultado == null) {
          if (coleta) avisos.push(`${parametro} (${onde(b, k)}): coleta em ${br(coleta)} sem resultado`);
          continue;
        }
        if (!coleta) (semData[b.ponto] ||= []).push(parametro);
        else if (cab.ano && (+coleta.slice(0, 4) !== cab.ano || (+coleta.slice(5, 7) <= 6 ? 1 : 2) !== cab.semestre)) foraSem.push(`${parametro} (${br(coleta)})`);
        registros.push({
          forma: cab.forma, ano: cab.ano, semestre: cab.semestre, data: coleta, ponto: b.ponto, grupo: b.grupo, parametro, unidade,
          vmp: vm ? numero(vm[1]) : null, resultado, ld: ld ? numero(ld.s) : null, lq: lq ? numero(lq.s) : null, eta: b.ponto === PONTOS.rede ? "" : cab.eta || "",
          ...(situacao ? { situacao } : {}), coluna: b.linhas[0].colunas?.[k]?.nome || null, origem: { tipo: "PDF", arquivo },
        });
      }
    }
    // VMP que faltou num ponto (ex.: "Mancozebe + ETU" na captação) vem do mesmo parâmetro em outro ponto do formulário
    const vmps = new Map(registros.filter((r) => r.vmp != null).map((r) => [`${r.parametro}|${r.unidade}`, r.vmp]));
    for (const r of registros) {
      const k = `${r.parametro}|${r.unidade}`;
      if (r.vmp == null) r.vmp = vmps.get(k) ?? vmpsRef[k] ?? null;
    }
    // avisos repetidos saem agrupados
    for (const [p, ps] of Object.entries(semData)) avisos.push(`${p}: ${ps.length} resultado(s) sem data de coleta (${[...new Set(ps)].join(", ")})`);
    if (datasInvalidas.size) avisos.push(`data de coleta inválida no formulário (${[...datasInvalidas].join(", ")}), tratada como sem data`);
    if (foraSem.length) avisos.push(`${foraSem.length} coleta(s) fora do ${cab.semestre}º semestre de ${cab.ano}: ${foraSem.slice(0, 8).join(", ")}${foraSem.length > 8 ? "…" : ""}`);
    if (!cab.forma) avisos.unshift("não achei o código do SAA na primeira página");
    if (!cab.ano) avisos.unshift("não achei o semestre/ano na primeira página");
    return { cabecalho: cab, registros, avisos, resumo: { blocos: blocos.length, registros: registros.length, naoRealizados: naoFeitos } };
  }

  async function le(arquivo, opcoes = {}) {
    const paginas = await extraiItens(await arquivo.arrayBuffer());
    return analisa(paginas, { ...opcoes, arquivo: arquivo.name });
  }

  return { extraiItens, analisa, cabecalho, le, numero, sa, unidadeSisagua };
});
