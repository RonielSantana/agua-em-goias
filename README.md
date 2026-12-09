# Água em Goiás

Painel da qualidade da água para consumo humano nos 246 municípios de Goiás, com dados abertos do
**SISAGUA** (Ministério da Saúde, [apidadosabertos.saude.gov.br](https://apidadosabertos.saude.gov.br/v1/#/SISAGUA)).

O site é estático (GitHub Pages) e se atualiza sozinho toda semana pelo GitHub Actions.

## O que o painel mostra

- **Visão geral**: análises da vigilância, % dentro do padrão, *E. coli*, cloro residual, comparação com o ano anterior,
  destaques automáticos, resultado por parâmetro, áreas com mais falhas e mapa de calor.
- **Vigilância**: distribuição dos resultados de cada parâmetro e tabela completa (busca, ordenação, CSV).
- **Controle do prestador**: análises mensais informadas pelo prestador (*E. coli*, coliformes, turbidez).
- **Controle semestral**: substâncias químicas, agrotóxicos e organolépticos comparados ao VMP, separando água bruta e tratada.
- **Cadastro**: sistemas, população atendida, tratamento e pontos de captação.

Filtros por sistema, ano, mês e parâmetro. O endereço guarda o município e os filtros (dá para compartilhar o link).

## Como funciona

| Arquivo | Para quê |
|---|---|
| `site/index.html` | o painel (lê `site/dados/`) |
| `scripts/atualizar.mjs` | baixa vigilância, controle mensal, controle semestral e captação de cada município (semanal) |
| `scripts/cadastro-go.mjs` | refaz o cadastro de população e tratamento de Goiás (mensal; a API não filtra esses dados por estado) |
| `cadastro/*.json` | cadastro de Goiás guardado no repositório |
| `.github/workflows/atualizar.yml` | roda tudo e publica no Pages (domingo, 03:00 de Brasília) |

A API do Ministério não permite consultas direto do navegador (CORS), por isso os dados são baixados
pelo GitHub Actions e publicados junto com o site.

### Rodar no computador

```bash
node scripts/atualizar.mjs 520030 521523   # só alguns municípios (códigos IBGE de 6 dígitos)
node scripts/servir.mjs                     # abre em http://localhost:5190
```

### Observações

- Referências da Portaria GM/MS nº 888/2021. Para coliformes totais, a Portaria avalia o conjunto do mês: uma presença isolada é alerta.
- O VMP do controle semestral vale para a água tratada; na captação (água bruta) serve só de comparação.
- Valores muito acima do VMP podem ser erro de unidade no envio ao SISAGUA; confira com o laudo.
- O GitHub suspende agendamentos de repositórios sem atividade por 60 dias; a atualização mensal do cadastro gera um commit e evita isso.

## Área Semestral Saneago (`site/saneago/`)

Página separada do painel, com a mesma senha, para o controle semestral dos sistemas da Saneago
(desenho em `docs/saneago-semestral/desenho.md`).

- **Lacunas**: grade sistema × semestre (completo, incompleto, ausente, não exigível) com janelas de 5 e 10 anos
  e desde 2014, agrupada por município ou escritório regional; exporta os faltantes em CSV. "Completo" segue a
  frequência mínima de cada grupo na Portaria GM/MS nº 888/2021 (subprodutos da desinfecção anuais em SAA de
  manancial subterrâneo com menos de 50 mil habitantes; o resto, semestral). Só a água tratada (saída do tratamento e
  rede) cumpre o grupo; resultado só da captação deixa o semestre incompleto.
- **Completar**, com PDF do SISAGUA: escolhe ou arrasta os PDFs do formulário "Controle Semestral – SAA" do SISAGUA (um por
  ETA/UTA e semestre). A leitura é feita no navegador: tira o sistema, o semestre e, por ponto, cada parâmetro com
  data da coleta, resultado (caixa "< LD" ou "< LQ" vira −1, como no SISAGUA), VMP, LD e LQ. Mostra os registros e
  os avisos de cada arquivo (data sem resultado, resultado sem data, arquivo corrompido) e só grava os marcados.
  Nome e cargo do responsável não são lidos.
- **Completar**, com planilhas do laboratório: escolhe a pasta de relatórios RLQA051 (.xls) e a página lê cada roteiro
  no navegador. Os nomes dos parâmetros saem como o SISAGUA grava, e entram só os parâmetros e pontos do controle
  semestral ("Não Detectado" vira −1; cloro, coliformes, cor aparente e temperatura ficam de fora). Cada ponto do
  laboratório é ligado a um sistema do SISAGUA na tabela; quando o nome do ponto bate com o de um sistema, a ligação
  vem sugerida e precisa ser aceita. O vínculo fica no banco (só o número do ponto) e vale nas próximas planilhas.
  A matrícula de quem analisou não é lida.
- **Banco de dados**: os registros que completam os semestres faltantes ficam só no navegador; *Exportar banco*
  gera um `.json` que se importa da próxima vez. Semestre que passa a existir no SISAGUA deixa de usar o complemento.
- **BI**: indicadores, tendência por semestre, grupos e parâmetros acima do VMP, ranking que desce de nível com um
  clique (Saneago › região › município › sistema, ou pela hierarquia importada), matriz parâmetro × unidade,
  vigilância no mesmo recorte e lista dos resultados acima do VMP, com CSV. Três mapas: símbolos proporcionais
  com cor, mapa de calor e coroplético pela taxa acima do VMP; o mapa aproxima no recorte aberto.
  Resultado 100 vezes o VMP ou mais aparece com ⚠ (quase sempre erro de lançamento no SISAGUA), mas conta como está.
- **Hierarquia**: na aba Banco, *Baixar modelo* traz todos os sistemas; preenchida a superintendência, a regional
  e o distrito, *Importar* acrescenta esses níveis ao BI. Ela vai junto no banco exportado.
- **Relatório**: escolhe abrangência (Saneago inteira ou uma superintendência, regional, região, distrito, município
  ou sistema), detalhamento, período, pontos (água tratada, captação ou os dois), parâmetros (todos, um grupo,
  agrotóxicos por classe ou grupo químico, ou uma lista), todos os resultados ou só os acima do VMP, vigilância e
  mapas. Gera um documento A4 com capa, sumário, método, resumo, entrega dos semestrais, mapas, grupos, resultados
  acima do VMP, parâmetro a parâmetro, vigilância e anexos; *Imprimir* salva em PDF. Toda frase sai dos números do
  recorte. Quando a lista de cada resultado passa de 15 mil linhas, ela vai para o CSV com todos os resultados.

| Arquivo | Para quê |
|---|---|
| `scripts/saneago.mjs` | junta os municípios e grava `saneago-sistemas`, `saneago-semestral` e `saneago-vigilancia` em `site/dados/` |
| `site/saneago/motor.js` | regras (semestre exigível, situação, cobertura, banco), testadas com `node --test` |
| `site/saneago/leitor-pdf.js` | leitor do formulário semestral em PDF (pdf.js); a análise é pura e testada |
| `site/saneago/completar-pdf.js` | aba Completar, cartão do PDF: conferência e gravação no banco |
| `site/saneago/leitor-lab.js` | leitor das planilhas do laboratório (RLQA051): nomes, unidades, tipo de ponto e sugestão de sistema; testado |
| `site/saneago/completar-lab.js` | aba Completar, cartão das planilhas: vínculo ponto → sistema e gravação no banco |
| `site/saneago/analise.js` | agregação do BI e do relatório (níveis, filtros, conformidade, agrotóxicos, vigilância, hierarquia), testada com `node --test` |
| `site/saneago/bi.js` | a aba BI (D3) |
| `site/saneago/mapas.js` | os três mapas (D3), usados pelo BI e pelo relatório |
| `site/saneago/relatorio-dados.js` | conteúdo do relatório (números, séries, frases), testado com `node --test` |
| `site/saneago/relatorio.js` | a aba Relatório: formulário, documento e CSV |
| `site/saneago/geo/` | malha dos municípios de Goiás (IBGE), microrregiões de saneamento (LC estadual nº 182/2023) e bacias (UPGRHs do PERH-GO) |
| `scripts/bacias-geo.py` | gera `site/saneago/geo/bacias.json` a partir do GeoDados.gdb do PERH-GO (uma vez; precisa de pyogrio e shapely) |
| `scripts/bacias-captacao.mjs` | gera `site/saneago/geo/bacias-sistemas.json`: bacia de cada sistema pelos pontos de captação do SISAGUA (rodar quando o cadastro mudar) |
| `site/saneago/app.js` | a página |

Rodar no computador: `node scripts/atualizar.mjs` (ou alguns municípios), `node scripts/saneago.mjs` e
`node scripts/servir.mjs`; abrir http://localhost:5190/saneago/.

## Acesso por senha

O site pede uma senha. Os dados publicados (`dados/*.bin`) são cifrados com AES-256-GCM usando uma chave
derivada da senha (PBKDF2-SHA256, 310 mil iterações); sem a senha, os arquivos são ilegíveis mesmo se
baixados direto. A senha fica só no segredo `SENHA_SITE` do repositório (Settings → Secrets and variables →
Actions) e nunca é gravada em arquivo. Para trocar a senha, atualize o segredo e rode o workflow de novo:

```bash
gh secret set SENHA_SITE -R RonielSantana/agua-em-goias
gh workflow run atualizar.yml -R RonielSantana/agua-em-goias
```

Observações: o código e o cadastro de Goiás (`cadastro/*.json`) continuam públicos neste repositório; são
dados abertos do Ministério da Saúde. "Lembrar neste computador" guarda apenas a chave derivada no navegador;
o botão de sair a apaga.
