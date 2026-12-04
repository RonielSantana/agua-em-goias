// Aba "Completar", cartão das planilhas do laboratório: lê os relatórios RLQA051 (leitor-lab.js), liga cada
// ponto do laboratório a um sistema do SISAGUA e grava no banco de complemento os pontos ligados.
// As planilhas não saem do navegador. O vínculo ponto → sistema fica no banco (pontosLab) e vale nas próximas leituras;
// do ponto, o banco guarda só o número do laboratório, não a descrição (que pode ter endereço ou nome).
"use strict";
const Lab = (() => {
  const L = window.LeitorLab;
  let planilhas = [], pontos = new Map(), ocupado = false, refCache = null;

  // Nomes, VMP mais recente e combinações ponto × parâmetro que o SISAGUA usa (o resto não entra).
  function referencia() {
    if (refCache) return refCache;
    const pac = E.semestral, vmps = {}, anoVmp = {}, combos = new Set();
    if (pac && pac.__c) {
      const i = Object.fromEntries(pac.__c.map((k, j) => [k, j]));
      for (const v of pac.__v) {
        combos.add(`${v[i.ponto]}|${v[i.parametro]}`);
        const k = `${v[i.parametro]}|${v[i.unidade]}`;
        if (v[i.vmp] != null && !(anoVmp[k] > v[i.ano])) { vmps[k] = v[i.vmp]; anoVmp[k] = v[i.ano]; }
      }
    }
    const r = { vmps, combos };
    if (combos.size) refCache = r; // sem o SISAGUA carregado, tenta de novo da próxima vez
    return r;
  }

  const msg = (texto, tipo = "") => { const m = $("lab-msg"); m.hidden = !texto; m.className = "msg " + tipo; m.textContent = texto; };
  const vinculos = () => E.banco.pontosLab || {};
  const TIPOS = [[L.CAPTACAO, "Captação"], [L.SAIDA, "Saída do tratamento"], [L.REDE, "Rede de distribuição"]];

  // Junta os blocos de todas as planilhas por ponto do laboratório (município + número do ponto).
  function montaPontos() {
    const antes = pontos;
    pontos = new Map();
    const munis = [...E.municipios].map(([ibge, nome]) => ({ ibge, nome }));
    for (const pl of planilhas) {
      if (!pl.r) continue;
      for (const b of pl.r.blocos) {
        if (!b.registros.length || !b.idPonto || !b.data) continue; // o leitor já avisou
        const ibge = L.municipioDe(b.municipio, munis);
        const chave = `${ibge || b.municipio}|${b.idPonto}`;
        let p = pontos.get(chave);
        if (!p) {
          p = { chave, ibge, municipio: b.municipio, setor: b.setor, descricao: b.descricao, idPonto: b.idPonto, tiposLidos: [], blocos: [] };
          pontos.set(chave, p);
        }
        p.tiposLidos.push(b.tipo);
        p.blocos.push({ b, arquivo: pl.arquivo, ano: b.ano, semestre: b.semestre });
      }
    }
    for (const p of pontos.values()) {
      const velho = antes.get(p.chave), salvo = vinculos()[p.chave];
      const cands = E.sistemas.filter((s) => s.ibge === p.ibge);
      p.candidatos = cands;
      // o tipo escolhido na tela vale sobre o salvo, que vale sobre o lido
      p.tipoEscolhido = !!velho?.tipoEscolhido;
      p.tipo = p.tipoEscolhido ? velho.tipo : salvo?.tipo || L.tipoDosBlocos(p.tiposLidos);
      // ponto só de rotina (cloro, turbidez na rede...): nada do controle semestral, nem aparece na tabela
      const { combos } = referencia();
      if (combos.size && !p.blocos.some(({ b }) => b.registros.some((x) => combos.has(`${p.tipo}|${L.nomeSisagua(x.parametro)}`)))) { pontos.delete(p.chave); continue; }
      p.salvo = salvo && cands.some((s) => s.codigo === salvo.forma) ? salvo : null; // vínculo com sistema que saiu do cadastro não vale
      if (velho && velho.fonte === "escolha") Object.assign(p, { forma: velho.forma, fonte: "escolha" });
      else if (p.salvo) Object.assign(p, { forma: p.salvo.forma, fonte: "salvo" });
      else {
        const sug = p.ibge ? L.sugereSistema(p, cands) : null;
        Object.assign(p, { forma: sug ? sug.codigo : "", fonte: sug ? "sugestao" : "" });
      }
    }
    // ordem fixa até a próxima leitura (a linha não pula de lugar quando se escolhe o sistema)
    const ordem = { "": 0, sugestao: 1, escolha: 2, salvo: 3 }, ordTipo = { [L.CAPTACAO]: 0, [L.SAIDA]: 1, [L.REDE]: 2 };
    pontos = new Map([...pontos].sort(([, a], [, b]) => ordem[a.fonte] - ordem[b.fonte] || String(a.ibge).localeCompare(String(b.ibge)) || ordTipo[a.tipo] - ordTipo[b.tipo] || a.setor.localeCompare(b.setor, "pt-BR")));
  }

  // Registros de um ponto no formato do banco, já filtrados pelas combinações do SISAGUA.
  function registrosDe(p) {
    const { vmps, combos } = referencia(), filtra = combos.size > 0, out = [];
    for (const { b, arquivo, ano, semestre } of p.blocos) {
      if (!ano || !b.data || !p.idPonto) continue;
      for (const x of b.registros) {
        if (filtra && !combos.has(`${p.tipo}|${L.nomeSisagua(x.parametro)}`)) continue;
        const o = { forma: p.forma, ano, semestre, data: b.data, ponto: p.tipo, grupo: x.grupo, parametro: x.parametro, unidade: x.unidade,
          vmp: vmps[`${L.nomeSisagua(x.parametro)}|${x.unidade}`] ?? null, resultado: x.resultado, ld: null, lq: null, eta: null };
        if (x.situacao) o.situacao = x.situacao;
        o.coluna = `ponto ${p.idPonto}`; // dois pontos do mesmo sistema no mesmo dia não se confundem
        o.origem = { tipo: "Laboratório", arquivo, protocolo: b.protocolo, ponto: p.chave }; // município|nº do ponto
        out.push(o);
      }
    }
    return out;
  }
  const ligado = (p) => p.forma && p.fonte && p.fonte !== "sugestao";

  // Situação dos registros de um ponto: novos, já gravados, de semestre que já está no SISAGUA.
  function situacao(p, vistos) {
    const regs = registrosDe(p), sems = new Map();
    for (const r of regs) {
      const k = `${r.ano}/${r.semestre}`;
      const s = sems.get(k) || { novos: 0, gravados: 0, sisagua: E.presSisagua.get(r.forma)?.has(k) };
      vistos.has(M.chaveRegistro(r)) ? s.gravados++ : s.novos++;
      sems.set(k, s);
    }
    return { regs, sems };
  }

  async function le(arquivos) {
    if (ocupado) return msg("Ainda estou lendo ou gravando. Espere terminar e escolha de novo.", "ruim");
    const lista = [...arquivos].filter((f) => /\.xlsx?$/i.test(f.name));
    if (!lista.length) return msg("Nenhuma planilha (.xls ou .xlsx) entre os arquivos escolhidos.", "ruim");
    ocupado = true; $("lab-zona").classList.add("ocupada");
    let erros = 0;
    try {
      msg("Carregando o leitor de planilhas…");
      await carregaXlsx();
      for (let n = 0; n < lista.length; n++) {
        const f = lista[n];
        msg(`Lendo ${n + 1} de ${lista.length}: ${f.name}…`);
        const pl = { arquivo: f.name, id: `${f.name}|${f.size}|${f.lastModified}` };
        try {
          pl.r = await L.le(f);
          if (!pl.r.blocos.length) pl.erro = pl.r.avisos[0] || "nenhum ponto na planilha";
          else if (!pl.r.coleta) pl.erro = "a planilha não tem a data da coleta";
        } catch (e) { pl.erro = e.message || String(e); }
        if (pl.erro) erros++;
        planilhas = planilhas.filter((x) => x.id !== pl.id).concat(pl);
      }
      montaPontos();
      const ok = lista.length - erros;
      msg(ok ? `${fmt(lista.length)} planilha(s) lida(s)${erros ? `, ${fmt(erros)} com problema` : ""}. Ligue cada ponto a um sistema e grave.` : `Nenhuma planilha com dados. Veja o motivo na lista.`, ok ? "bom" : "ruim");
    } catch (e) {
      msg(e.message || String(e), "ruim");
    } finally {
      ocupado = false; $("lab-zona").classList.remove("ocupada");
      desenha();
    }
  }

  const ROT_FONTE = { salvo: ["Vínculo salvo", "completo"], escolha: ["Escolhido agora", "completo"], sugestao: ["Sugestão: confira", "incompleto"], "": ["Sem sistema", "ausente"] };
  function desenha() {
    $("lab-lidos").hidden = !planilhas.length;
    if (!planilhas.length) return botao();
    const vistos = new Set(E.banco.registros.map(M.chaveRegistro));
    const comProblema = planilhas.filter((p) => p.erro);
    const avisos = [...new Set(planilhas.flatMap((p) => (p.r ? [...p.r.avisos, ...p.r.aproximados] : [])))];
    $("lab-planilhas").innerHTML = `${fmt(planilhas.length)} planilha(s), ${fmt(pontos.size)} ponto(s) com parâmetros do controle semestral.`
      + (comProblema.length ? `<ul class="pdf-avisos">${comProblema.map((p) => `<li><b>${esc(p.arquivo)}</b>: ${esc(p.erro)}</li>`).join("")}</ul>` : "")
      + (avisos.length ? `<details class="lab-avisos"><summary>${fmt(avisos.length)} observação(ões) da leitura</summary><ul class="pdf-avisos">${avisos.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></details>` : "");
    const lista = [...pontos.values()];
    $("lab-tabela").innerHTML = `<thead><tr><th>Município</th><th>Ponto do laboratório</th><th>Tipo de ponto</th><th>Sistema do SISAGUA</th><th>Vínculo</th><th class="num">Registros</th><th>Semestre</th></tr></thead><tbody>${
      lista.map((p) => {
        const [rot, cls] = ROT_FONTE[p.fonte || ""];
        const { regs, sems } = situacao(p, vistos);
        const semTxt = [...sems].map(([k, s]) => `${k}${!p.forma ? "" : s.sisagua ? " · já no SISAGUA" : !s.novos ? " · já no banco" : ""}`).join("<br>") || "—";
        const opSis = `<option value="">— escolha —</option>${p.candidatos.map((s) => `<option value="${s.codigo}" ${s.codigo === p.forma ? "selected" : ""}>${esc(s.nome)} (${s.codigo})</option>`).join("")}`;
        const opTipo = TIPOS.map(([v, t]) => `<option value="${v}" ${v === p.tipo ? "selected" : ""}>${t}</option>`).join("");
        return `<tr data-p="${esc(p.chave)}">
          <td>${esc(p.ibge ? nomeMun(p.ibge) : p.municipio)}</td>
          <td class="lab-ponto">${esc(p.setor)} · ${esc(p.descricao)} <span class="cod">nº ${esc(p.idPonto)}</span></td>
          <td><select data-campo="tipo" aria-label="Tipo de ponto">${opTipo}</select></td>
          <td>${p.ibge ? `<select data-campo="forma" aria-label="Sistema do SISAGUA">${opSis}</select>` : `<span class="erro">município fora do cadastro</span>`}</td>
          <td><span class="etiqueta ${cls}">${rot}</span></td>
          <td class="num">${fmt(regs.length)}</td>
          <td>${semTxt}</td></tr>`;
      }).join("")}</tbody>`;
    botao();
  }
  function botao() {
    const lig = [...pontos.values()].filter(ligado), sug = [...pontos.values()].filter((p) => p.fonte === "sugestao");
    $("lab-aceitar").hidden = !sug.length;
    $("lab-aceitar").innerHTML = `<span class="ms">done_all</span>Aceitar as ${fmt(sug.length)} sugestões`;
    $("lab-gravar").disabled = !lig.length || ocupado;
    $("lab-gravar").innerHTML = `<span class="ms">save</span>Gravar ${lig.length ? fmt(lig.length) + " ponto(s) ligado(s)" : ""} no banco`;
  }

  async function grava() {
    const lig = [...pontos.values()].filter(ligado);
    if (!lig.length || ocupado) return;
    ocupado = true; botao();
    const novo = { ...E.banco, registros: E.banco.registros.slice(), historico: E.banco.historico.slice(), pontosLab: { ...(E.banco.pontosLab || {}) } };
    let n = 0, total = 0, noSisagua = 0, removidos = 0;
    const porArquivo = new Map();
    try {
      // ponto religado a outro sistema ou tipo: os registros do vínculo antigo saem, senão o resultado contaria nos dois
      const mudou = new Set(lig.filter((p) => { const v = novo.pontosLab[p.chave]; return v && (v.forma !== p.forma || v.tipo !== p.tipo); }).map((p) => p.chave));
      if (mudou.size) {
        const antes = novo.registros.length;
        novo.registros = novo.registros.filter((r) => !(r.origem?.tipo === "Laboratório" && mudou.has(r.origem.ponto)));
        removidos = antes - novo.registros.length;
      }
      for (const p of lig) {
        novo.pontosLab[p.chave] = { forma: p.forma, tipo: p.tipo };
        for (const r of registrosDe(p)) {
          // no semestre que já está no SISAGUA vale o SISAGUA: não grava
          if (E.presSisagua.get(r.forma)?.has(`${r.ano}/${r.semestre}`)) { noSisagua++; continue; }
          total++; const a = porArquivo.get(r.origem.arquivo) || []; a.push(r); porArquivo.set(r.origem.arquivo, a);
        }
      }
      if (removidos) novo.historico.push({ quando: new Date().toISOString(), o: `Laboratório: ${mudou.size} ponto(s) religado(s), registros do vínculo antigo retirados`, registros: -removidos });
      for (const [arq, regs] of porArquivo) n += M.acrescenta(novo, regs, `Laboratório ${arq}`);
      novo.atualizado = new Date().toISOString();
      await Local.grava(novo);
    } catch (e) {
      return msg(`Não foi possível gravar neste navegador: ${e.message}`, "ruim");
    } finally {
      ocupado = false; botao();
    }
    E.banco = novo;
    recalculaBanco();
    for (const p of lig) Object.assign(p, { fonte: "salvo", salvo: { forma: p.forma, tipo: p.tipo } });
    desenha();
    msg(`${fmt(n)} registro(s) novos gravados de ${fmt(lig.length)} ponto(s)${total > n ? ` (${fmt(total - n)} já estavam no banco)` : ""}${noSisagua ? `; ${fmt(noSisagua)} de semestre que já está no SISAGUA não foram gravados, porque lá vale o SISAGUA` : ""}${removidos ? `; ${fmt(removidos)} registro(s) de vínculos antigos retirados` : ""}. Os vínculos ficam salvos para as próximas planilhas. Exporte o banco na aba Banco de dados para guardar.`, "bom");
  }

  function eventos() {
    const zona = $("lab-zona");
    $("lab-arquivos").onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ""; await le(fs); };
    zona.addEventListener("dragover", (e) => { e.preventDefault(); zona.classList.add("sobre"); });
    zona.addEventListener("dragleave", () => zona.classList.remove("sobre"));
    zona.addEventListener("drop", (e) => { e.preventDefault(); zona.classList.remove("sobre"); le(e.dataTransfer.files); });
    $("lab-tabela").addEventListener("change", (e) => {
      const sel = e.target.closest("select[data-campo]"), tr = e.target.closest("tr[data-p]"); if (!sel || !tr) return;
      const p = pontos.get(tr.dataset.p); if (!p) return;
      if (sel.dataset.campo === "tipo") { p.tipo = sel.value; p.tipoEscolhido = true; if (p.fonte === "salvo") p.fonte = "escolha"; }
      else { p.forma = sel.value; p.fonte = p.forma ? "escolha" : ""; }
      desenha();
      // devolve o foco ao campo redesenhado, para quem usa o teclado
      document.querySelector(`#lab-tabela tr[data-p="${CSS.escape(p.chave)}"] select[data-campo="${sel.dataset.campo}"]`)?.focus();
    });
    $("lab-aceitar").onclick = () => { for (const p of pontos.values()) if (p.fonte === "sugestao") p.fonte = "escolha"; desenha(); };
    $("lab-gravar").onclick = grava;
    $("lab-descartar").onclick = () => { planilhas = []; pontos = new Map(); desenha(); msg(""); };
  }

  let iniciado = false;
  return {
    abre() {
      if (!iniciado) { eventos(); iniciado = true; }
      if (planilhas.length) montaPontos(); // o banco (e os vínculos salvos) pode ter mudado em outra aba
      desenha();
    },
  };
})();
