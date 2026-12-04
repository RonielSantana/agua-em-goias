// Aba "Completar por PDF": lê os formulários de controle semestral (leitor-pdf.js), mostra o que saiu
// de cada arquivo e grava no banco de complemento só o que a pessoa marcar. Os PDFs não saem do navegador.
"use strict";
const Pdf = (() => {
  const L = window.LeitorPDF;
  let lidos = [], ocupado = false, ref = null;

  // Nomes de parâmetro e VMP mais recente do SISAGUA, para o leitor devolver os nomes como o SISAGUA grava.
  function referencia() {
    if (ref) return ref;
    const pac = E.semestral, nomes = new Set(), vmps = {}, anoVmp = {};
    if (pac && pac.__c) {
      const i = Object.fromEntries(pac.__c.map((k, j) => [k, j]));
      for (const v of pac.__v) {
        nomes.add(v[i.parametro]);
        const k = `${v[i.parametro]}|${v[i.unidade]}`;
        if (v[i.vmp] != null && !(anoVmp[k] > v[i.ano])) { vmps[k] = v[i.vmp]; anoVmp[k] = v[i.ano]; }
      }
    }
    const r = { nomes: [...nomes].filter(Boolean), vmps };
    if (pac) ref = r; // só guarda depois que o SISAGUA carregou
    return r;
  }

  const msg = (texto, tipo = "") => { const m = $("pdf-msg"); m.hidden = !texto; m.className = "msg " + tipo; m.textContent = texto; };
  const chaveSem = (a) => a.ano * 10 + a.semestre;

  // Situação de um arquivo lido: erro, já no SISAGUA, já gravado ou novo.
  function classifica(item) {
    const r = item.r, c = r.cabecalho;
    const sist = E.sistemas.find((s) => s.codigo === c.forma);
    item.sistema = sist || null;
    item.extras = [];
    if (!c.forma || !c.ano) return Object.assign(item, { status: "erro", erro: r.avisos.slice(0, 2).join("; ") || "não parece o formulário de controle semestral do SISAGUA" });
    if (!sist) return Object.assign(item, { status: "erro", erro: `o sistema ${c.forma} não está no cadastro da Saneago` });
    if (!r.registros.length) return Object.assign(item, { status: "erro", erro: "nenhum resultado preenchido no formulário" });
    const doNome = (item.arquivo.match(/[SC]\d{12}/) || [])[0];
    if (doNome && doNome !== c.forma) item.extras.push(`o nome do arquivo traz ${doNome}, mas o formulário é do sistema ${c.forma}`);
    if (chaveSem({ ano: c.ano, semestre: c.semestre }) > chaveSem({ ano: E.ultimo.ano, semestre: E.ultimo.s })) item.extras.push(`o semestre ${c.ano}/${c.semestre} ainda não terminou`);
    const vistos = new Set(E.banco.registros.map(M.chaveRegistro));
    item.novos = item.regs.filter((x) => !vistos.has(M.chaveRegistro(x))).length;
    if (E.presSisagua.get(c.forma)?.has(`${c.ano}/${c.semestre}`)) item.status = "sisagua";
    else if (!item.novos) item.status = "gravado";
    else item.status = "novo";
    // a escolha da pessoa fica; só o primeiro desenho decide o padrão: semestre novo marcado, a não ser que
    // haja dúvida sobre o sistema ou o semestre (nome do arquivo diferente, semestre aberto, coletas fora do semestre)
    const duvida = item.extras.length || r.avisos.some((a) => /fora do \dº semestre/.test(a));
    if (item.marcado === undefined) item.marcado = item.status === "novo" && !duvida;
    else if (item.status === "gravado") item.marcado = false;
    return item;
  }

  // Registro no formato do banco: os campos do SISAGUA, a situação (< LD, < LQ) e a origem.
  function paraBanco(x, arquivo) {
    const o = {};
    for (const k of M.CAMPOS) o[k] = x[k] ?? null;
    if (x.situacao) o.situacao = x.situacao;
    if (x.coluna) o.coluna = x.coluna; // trimestre ou amostra: separa coletas do mesmo dia
    o.origem = { tipo: "PDF", arquivo };
    return o;
  }

  async function le(arquivos) {
    if (ocupado) return msg("Ainda estou lendo ou gravando os arquivos anteriores. Espere terminar e escolha de novo.", "ruim");
    const lista = [...arquivos].filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (!lista.length) return msg("Nenhum PDF entre os arquivos escolhidos.", "ruim");
    ocupado = true; $("pdf-zona").classList.add("ocupada");
    const { nomes, vmps } = referencia();
    let erros = 0;
    try {
      for (let n = 0; n < lista.length; n++) {
        const f = lista[n];
        msg(`Lendo ${n + 1} de ${lista.length}: ${f.name}…`);
        const item = { arquivo: f.name, id: `${f.name}|${f.size}|${f.lastModified}` };
        try {
          item.r = await L.le(f, { nomes, vmps });
          item.regs = item.r.registros.map((x) => paraBanco(x, f.name));
          classifica(item);
        } catch (e) {
          Object.assign(item, { status: "erro", erro: e.message || String(e) });
        }
        if (item.status === "erro") erros++;
        lidos = lidos.filter((x) => x.id !== item.id).concat(item);
        desenha();
      }
      const comDados = lista.length - erros;
      msg(comDados
        ? `${fmt(lista.length)} arquivo(s) lido(s), ${fmt(comDados)} com dados. Confira a tabela e grave no banco.`
        : `${fmt(lista.length)} arquivo(s) lido(s), nenhum com dados. Veja o motivo na tabela.`, comDados ? "bom" : "ruim");
    } finally {
      ocupado = false; $("pdf-zona").classList.remove("ocupada");
      desenha();
    }
  }

  const ROTULO = { novo: ["Semestre novo", "completo"], sisagua: ["Já no SISAGUA", "nao"], gravado: ["Já no banco", "nao"], erro: ["Não lido", "ausente"] };
  const resultadoTxt = (x) => (x.situacao || (x.resultado == null ? "—" : Number(x.resultado).toLocaleString("pt-BR", { maximumFractionDigits: 6 })));
  const avisosDe = (item) => [...item.extras, ...item.r.avisos];
  // Linha de detalhe, com a largura toda da tabela: avisos e os registros lidos
  function detalhe(item) {
    const avisos = avisosDe(item);
    const tab = `<table class="tabela pdf-regs"><thead><tr><th>Ponto</th><th>Grupo</th><th>Parâmetro</th><th>Coleta</th><th class="num">Resultado</th><th>Unidade</th><th class="num">VMP</th></tr></thead><tbody>${
      item.r.registros.map((x) => `<tr><td>${esc(x.ponto)}</td><td>${esc(x.grupo)}</td><td>${esc(x.parametro)}</td><td>${x.data ? esc(x.data.split("-").reverse().join("/")) : "—"}</td><td class="num">${esc(resultadoTxt(x))}</td><td>${esc(x.unidade)}</td><td class="num">${x.vmp == null ? "—" : esc(Number(x.vmp).toLocaleString("pt-BR"))}</td></tr>`).join("")}</tbody></table>`;
    return `${avisos.length ? `<ul class="pdf-avisos">${avisos.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}${tab}`;
  }
  const abertos = new Set();
  function desenha() {
    $("pdf-lidos").hidden = !lidos.length;
    const ordem = { novo: 0, gravado: 1, sisagua: 2, erro: 3 };
    const linhas = lidos.slice().sort((a, b) => ordem[a.status] - ordem[b.status] || a.arquivo.localeCompare(b.arquivo, "pt-BR"));
    $("pdf-tabela").innerHTML = `<thead><tr><th></th><th>Arquivo</th><th>Sistema</th><th>Semestre</th><th class="num">Registros</th><th>Grupos</th><th>Situação</th><th>Detalhes</th></tr></thead><tbody>${
      linhas.map((it) => {
        const c = it.r?.cabecalho || {}, s = it.sistema, [rot, cls] = ROTULO[it.status];
        const grupos = it.r ? [...new Set(it.r.registros.map((x) => x.grupo))] : [];
        const pode = it.status !== "erro", aberto = abertos.has(it.id), nAv = it.r && pode ? avisosDe(it).length : 0;
        return `<tr><td><input type="checkbox" data-id="${esc(it.id)}" ${it.marcado ? "checked" : ""} ${pode ? "" : "disabled"} aria-label="Gravar ${esc(it.arquivo)}"></td>
          <td class="pdf-arq">${esc(it.arquivo)}</td>
          <td>${s ? `${esc(nomeMun(s.ibge))} · ${esc(s.nome)}` : ""} ${c.forma ? `<span class="cod">${esc(c.forma)}${c.eta ? " · " + esc(c.eta) : ""}</span>` : ""}</td>
          <td>${c.ano ? `${c.ano}/${c.semestre}` : "—"}</td>
          <td class="num">${it.r ? fmt(it.r.registros.length) : "—"}</td>
          <td>${esc(grupos.join(", "))}</td>
          <td><span class="etiqueta ${cls}">${rot}</span></td>
          <td>${pode ? `<button class="link" data-ver="${esc(it.id)}" aria-expanded="${aberto}">${aberto ? "fechar" : `ver os ${fmt(it.r.registros.length)} registros`}${nAv ? ` · ${fmt(nAv)} aviso(s)` : ""}</button>` : `<span class="erro">${esc(it.erro)}</span>`}</td></tr>
          ${pode && aberto ? `<tr class="pdf-det"><td></td><td colspan="7">${detalhe(it)}</td></tr>` : ""}`;
      }).join("")}</tbody>`;
    botao();
  }
  function botao() {
    const marcados = lidos.filter((x) => x.marcado && x.status !== "erro");
    $("pdf-gravar").disabled = !marcados.length || ocupado;
    $("pdf-gravar").innerHTML = `<span class="ms">save</span>Gravar ${marcados.length ? fmt(marcados.length) + " arquivo(s)" : ""} no banco`;
  }

  async function grava() {
    const marcados = lidos.filter((x) => x.marcado && x.status !== "erro");
    if (!marcados.length || ocupado) return;
    ocupado = true; botao();
    // grava numa cópia e só troca o banco depois que o navegador confirmou (falha não deixa meio gravado)
    const novo = { ...E.banco, registros: E.banco.registros.slice(), historico: E.banco.historico.slice() };
    let n = 0;
    try {
      for (const it of marcados) {
        const c = it.r.cabecalho;
        n += M.acrescenta(novo, it.regs, `PDF ${it.arquivo} (${c.forma} ${c.ano}/${c.semestre})`);
      }
      await Local.grava(novo);
    } catch (e) {
      return msg(`Não foi possível gravar neste navegador: ${e.message}`, "ruim");
    } finally {
      ocupado = false; botao();
    }
    E.banco = novo;
    recalculaBanco();
    const contam = marcados.filter((x) => x.status !== "sisagua").length;
    lidos = lidos.filter((x) => !marcados.includes(x));
    desenha();
    msg(`${fmt(n)} registro(s) novos gravados de ${fmt(marcados.length)} arquivo(s)${contam < marcados.length ? `; ${fmt(marcados.length - contam)} de semestre que já está no SISAGUA (guardados, mas não contam)` : ""}. Exporte o banco na aba Banco de dados para guardar.`, "bom");
  }

  function eventos() {
    const zona = $("pdf-zona");
    $("pdf-arquivos").onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ""; await le(fs); };
    zona.addEventListener("dragover", (e) => { e.preventDefault(); zona.classList.add("sobre"); });
    zona.addEventListener("dragleave", () => zona.classList.remove("sobre"));
    zona.addEventListener("drop", (e) => { e.preventDefault(); zona.classList.remove("sobre"); le(e.dataTransfer.files); });
    $("pdf-tabela").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-ver]"); if (!b) return;
      abertos.has(b.dataset.ver) ? abertos.delete(b.dataset.ver) : abertos.add(b.dataset.ver);
      desenha();
    });
    $("pdf-tabela").addEventListener("change", (e) => {
      const cx = e.target.closest("input[type=checkbox]"); if (!cx) return;
      const it = lidos.find((x) => x.id === cx.dataset.id); if (it) it.marcado = cx.checked;
      botao(); // sem redesenhar a tabela, para o foco do teclado ficar na caixa
    });
    $("pdf-gravar").onclick = grava;
    $("pdf-descartar").onclick = () => { lidos = []; desenha(); msg(""); };
  }

  let iniciado = false;
  return {
    abre() {
      if (!iniciado) { eventos(); iniciado = true; }
      // o banco pode ter mudado em outra aba: refaz a situação de cada arquivo ainda não gravado
      lidos.forEach((x) => x.r && x.status !== "erro" && classifica(x));
      desenha();
    },
  };
})();
