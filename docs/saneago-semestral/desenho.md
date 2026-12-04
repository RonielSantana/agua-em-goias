# Semestral Saneago: lacunas, complemento por PDF, BI e relatório

Rascunho de desenho, 04/12/2026. Área nova do site (`site/saneago/`), atrás da mesma senha do painel.

## Objetivo

1. Puxar do SISAGUA o controle semestral de todos os sistemas da Saneago.
2. Mostrar, pela data de hoje, quais semestres faltam em cada sistema e quais anos existem, com janelas de 5 e 10 anos.
3. Completar os semestres faltantes com os PDFs do formulário semestral do SISAGUA e guardar o resultado num
   arquivo de banco de dados (.json) que se importa da próxima vez, sem precisar dos PDFs de novo.
4. BI gerencial com quebra por Saneago, superintendência, regional, região, distrito, município e sistema, com três mapas.
5. Relatório descritivo configurável, impresso em PDF, com quantas páginas forem necessárias.

## Fatos que orientam o desenho

- A API aberta do SISAGUA traz por registro do semestral: instituição (sigla, CNPJ), escritório regional local
  (ex.: "PGPO GOIANIA"), forma de abastecimento, ETA/UTA, ano, semestre, datas de coleta e análise, ponto de
  monitoramento, grupo, parâmetro, LD, LQ, resultado, unidade, VMP, tipo de captação e manancial.
- O workflow semanal já baixa, por município, o semestral, a vigilância (parâmetros básicos) e o cadastro de Goiás.
- Saneago: 536 sistemas ativos em 2025 (524 SAA, 12 SAC) em 221 municípios, 4,45 milhões de pessoas (cadastro 2025).
- As lacunas no dado público são grandes: em Anápolis, Goiânia e Abadia de Goiás quase não há semestral em 2019–2021 e 2023–2024.
- Superintendência, regional e distrito não estão no SISAGUA: entram depois, por planilha do usuário.
- Região = Microrregião de Saneamento Básico (LC estadual nº 182/2023): Oeste (88 municípios), Centro (88) e Leste (70).
  A tabela município → microrregião sai dos anexos da lei e fica no repositório (dado público).

## Peças

### A. Dados (GitHub Actions, toda semana)

- `scripts/sisagua.mjs`: o semestral passa a guardar também `eta`, `escritorio`, `ld`, `lq`, `captacao` e `manancial`
  (colunas a mais; o painel atual lê por nome de coluna e ignora as novas).
- `scripts/atualizar.mjs`: baixa também `vigilancia-demais-parametros` (o relatório usa a vigilância completa).
- `scripts/saneago.mjs` (novo, roda antes de `criptografar.mjs`): junta os municípios e grava, só da Saneago,
  `site/dados/saneago-sistemas.json` (código, nome, município, tipo, população por ano, ETAs, escritório, anos ativos),
  `saneago-semestral.json` e `saneago-vigilancia.json`. São cifrados como os demais.
- `site/saneago/geo/` (estático, público): malha dos municípios de Goiás do IBGE simplificada (TopoJSON)
  e `microrregioes.json` (município → MSB).

### B. Regras

- **Sistema exigível num semestre**: forma SAA ou SAC da Saneago com cadastro naquele ano (2026 usa o cadastro de 2025).
- **Semestre exigível**: já terminado na data de hoje. Em 04/12/2026, o último é 2026/1.
- **Situação de cada sistema × semestre**: `completo` (cumpre a frequência de cada grupo), `incompleto` (falta grupo
  exigido), `ausente` (nada), `não exigível`. Frequência mínima pela Portaria GM/MS nº 888/2021 (`esperadosDe` em
  `motor.js`): inorgânicas, orgânicas, agrotóxicos e organolépticos todo semestre (Anexos 13 e 15, "demais
  parâmetros"); produtos secundários da desinfecção todo semestre, menos em SAA de manancial subterrâneo com menos
  de 50 mil habitantes, em que basta uma vez por ano (Anexo 13). Grupo anual conta como cumprido nos dois semestres
  do ano; no 1º semestre, enquanto o 2º não termina, fica "a cumprir". O tipo de manancial vem do cadastro do
  SISAGUA (captação superficial ou subterrânea, por ano; sem informação, vale a regra semestral). Radioatividade
  (art. 37, § 7º) quase não é lançada no SISAGUA e fica fora da situação. A mesma regra vale para os anos
  anteriores a 2021.
- **Janelas**: 10 anos = 2016/2 a 2026/1 (20 semestres); 5 anos = 2021/2 a 2026/1 (10 semestres). Também a lista de
  todos os anos com dado, desde 2014.
- **Conformidade**: resultado acima do VMP = fora do padrão, contado na água tratada (saída do tratamento e
  distribuição/consumo). Na captação, o VMP é só comparação e entra à parte, com chave para incluir.
  Resultado abaixo do LD/LQ conta como conforme.
- **Classe de agrotóxico**: tabela própria (herbicida, inseticida, fungicida, etc.) para os agrotóxicos do Anexo 9 da
  Portaria GM/MS nº 888/2021, para filtrar e montar relatórios específicos.

### C. Página `site/saneago/` (tudo roda no navegador)

1. **Lacunas**: grade sistema × semestre colorida pela situação, cobertura de 5 e 10 anos por sistema, município,
   região e Saneago, lista de faltantes com exportação em CSV.
2. **Completar por PDF**: arrastar PDFs do formulário "Controle Semestral" do SISAGUA. O leitor (pdf.js) extrai sistema,
   ano, semestre, ponto, parâmetro, data e resultado, e mostra uma tela de conferência antes de aceitar.
   Os registros aceitos ficam no navegador (IndexedDB) com a origem "PDF: nome do arquivo".
3. **Banco de dados**: botão **Exportar banco (.json)** com os registros vindos de PDF, a hierarquia importada e
   as edições, com versão e data. **Importar banco** soma ao SISAGUA da semana. Quando um semestre passa a existir
   no SISAGUA, o complemento daquele sistema e semestre fica marcado "já no SISAGUA" e não é contado em dobro.
   JSON é o formato: abre em qualquer editor, guarda a origem de cada registro e não precisa de programa extra.
4. **Hierarquia**: importar planilha CSV/XLSX com código do sistema → distrito, regional e superintendência.
   Até lá, os níveis disponíveis são Saneago, região (MSB), escritório regional do SISAGUA, município e sistema.
5. **BI**: seletor de nível e de unidade, filtros (período, semestre, grupo, classe de agrotóxico, parâmetro, ponto,
   origem SISAGUA/PDF, com/sem vigilância). Indicadores, cobertura, tendência por semestre, ranking das unidades,
   matriz parâmetro × unidade, parâmetros fora do padrão e vigilância ao lado do controle. Clicar desce de nível.
   Três mapas à escolha: símbolos proporcionais com cor, mapa de calor e coroplético pela taxa de não conformidade.
6. **Relatório**: assistente com abrangência (Saneago inteira com quebra por nível, ou uma unidade específica),
   nível de detalhe, mapas (um ou mais dos três), parâmetros (todos, um grupo, uma classe de agrotóxico ou uma lista),
   todos os dados ou só os fora do padrão, e vigilância incluída ou retirada (sempre no mesmo nível).
   Estrutura: capa, sumário, metodologia e fontes, resumo executivo, cobertura dos semestrais, mapas, resultados
   por grupo como no SISAGUA, não conformidades, parâmetro a parâmetro (estatística, série no tempo, tabela),
   vigilância e anexos. Sai como página paginada para **Imprimir → Salvar como PDF**.

### D. Código

- Motor puro em `site/saneago/motor.js` (lacunas, conformidade, agregação por nível), usado pelo navegador e testado no
  Node (`node --test`). Leitor do PDF em `site/saneago/leitor-pdf.js`, testado com os PDFs de exemplo.
- D3 já é usado pelo painel. pdf.js e a leitura de XLSX entram por CDN, como o D3.
- Nada de dado pessoal (responsável técnico, e-mails) entra no site nem no banco exportado.

## Fases

1. **Dados e lacunas**: A + B + C1 + C3 (exportar/importar) + página com senha. Pronto quando a grade de lacunas de
   todos os sistemas da Saneago aparecer no site local, com teste do motor e conferência por amostra contra a API.
2. **Leitor de PDF** (C2): precisa de 2 ou 3 PDFs reais do formulário semestral. Pronto quando os exemplos forem lidos
   sem erro e o semestre deixar de aparecer como faltante depois de importado.
3. **BI e mapas** (C4 + C5 + microrregiões + malha do IBGE). Feito: agregação em `site/saneago/analise.js`
   (testada), aba em `site/saneago/bi.js`. Escolhas: a trilha inteira filtra (região › escritório não mostra o
   escritório fora da região); sistemas sem coordenada no SISAGUA ficam em espiral no centro do município;
   resultado ≥ 100 × VMP é marcado como provável erro de lançamento, sem deixar de contar.
4. **Relatório** (C6), usando o mesmo motor do BI. Feito: conteúdo em `site/saneago/relatorio-dados.js` (testado),
   documento em `site/saneago/relatorio.js`, mapas em `site/saneago/mapas.js` (os mesmos do BI). Escolhas: a
   cobertura dos semestrais vale para todos os parâmetros, qualquer que seja o filtro; a lista de cada resultado
   entra no documento até 15 mil linhas e, acima disso, vai para o CSV; com detalhamento "Saneago", os mapas descem
   a município; na captação o VMP aparece como comparação. Conferido em PDF (Edge) com Saneago por região, uma
   região por município, herbicidas, um sistema com lista completa e captação.

As fases 2 e 3 podem andar em paralelo depois da 1.

## Pontos a combinar

- Os scripts `sisagua.mjs`, `atualizar.mjs` e o workflow são do Roniel: as mudanças acrescentam colunas e arquivos sem
  mudar o que o painel atual lê, mas é bom ele saber.
- O workflow fica mais longo com a vigilância completa (estimativa: +20 a 30 min, ainda dentro do limite).
