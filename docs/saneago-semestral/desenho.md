# Semestral Saneago: lacunas, complemento por PDF e planilha do laboratório, BI e relatório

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
- Bacia = as 11 Unidades de Planejamento e Gestão de Recursos Hídricos (UPGRHs) do Plano Estadual de Recursos
  Hídricos de Goiás (PERH-GO, SEMAD). Os limites vêm do GeoDados.gdb do plano (link "Geodados" em
  goias.gov.br/meioambiente/srh/gepac/planos-de-recursos-hidricos); o .gdb não fica no repositório.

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
- `site/saneago/geo/bacias.json` (estático, público, gerado uma vez por `scripts/bacias-geo.py` a partir do .gdb):
  contorno simplificado das 11 UPGRHs, a bacia da sede de cada município (setor urbano do distrito-sede, Censo) e as
  bacias em que ele tem ao menos 1% do território.
- `site/saneago/geo/bacias-sistemas.json` (gerado por `scripts/bacias-captacao.mjs`, que baixa da API os pontos de
  captação dos municípios com sistema da Saneago): a bacia de cada sistema pela captação. Guarda só a bacia, o ano e o
  número de pontos; as coordenadas não ficam no arquivo. Não roda no workflow: rodar de novo quando o cadastro mudar.

### B. Regras

- **Sistema exigível num semestre**: forma SAA ou SAC da Saneago com cadastro naquele ano (2026 usa o cadastro de 2025).
- **Semestre exigível**: já terminado na data de hoje. Em 04/12/2026, o último é 2026/1.
- **Situação de cada sistema × semestre**: `completo` (cumpre a frequência de cada grupo), `incompleto` (falta grupo
  exigido), `ausente` (nada), `não exigível`. Frequência mínima pela Portaria GM/MS nº 888/2021 (`esperadosDe` em
  `motor.js`): inorgânicas, orgânicas, agrotóxicos e organolépticos todo semestre (Anexos 13 e 15, "demais
  parâmetros"); produtos secundários da desinfecção todo semestre, menos em SAA de manancial subterrâneo com menos
  de 50 mil habitantes, em que basta uma vez por ano (Anexo 13). Grupo anual conta como cumprido nos dois semestres
  do ano; no 1º semestre, enquanto o 2º não termina, fica "a cumprir". Só cumpre o grupo o resultado da água tratada
  (saída do tratamento e rede); só captação (água bruta) deixa o semestre incompleto. O tipo de manancial vem do cadastro do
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
   Na mesma aba, as planilhas de resultados do laboratório (RLQA051) entram pelo mesmo banco, com a origem
   "Laboratório" (fase 2b).
3. **Banco de dados**: botão **Exportar banco (.json)** com os registros vindos de PDF, a hierarquia importada e
   as edições, com versão e data. **Importar banco** soma ao SISAGUA da semana. Quando um semestre passa a existir
   no SISAGUA, o complemento daquele sistema e semestre fica marcado "já no SISAGUA" e não é contado em dobro.
   JSON é o formato: abre em qualquer editor, guarda a origem de cada registro e não precisa de programa extra.
4. **Hierarquia**: importar planilha CSV/XLSX com código do sistema → distrito, regional e superintendência.
   Até lá, os níveis disponíveis são Saneago, região (MSB), escritório regional do SISAGUA, município e sistema.
5. **BI**: seletor de nível e de unidade, filtros (período, semestre, grupo, classe de agrotóxico, parâmetro, ponto,
   origem SISAGUA/complemento, com/sem vigilância). Indicadores, cobertura, tendência por semestre, ranking das unidades,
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
2. **Leitor de PDF** (C2). Feito: leitor em `site/saneago/leitor-pdf.js` (análise testada com formulário sintético
   e, quando há dados locais, com o lote real), aba em `site/saneago/completar-pdf.js`. Escolhas: o formulário guarda
   texto em branco (cópias de valores, "Não Detectado", listas de opções), e o pdf.js não dá a cor do texto; por isso
   a página é desenhada e o item sem tinta é descartado. Caixa marcada vale mais que o seletor "Não Aplicável".
   Caixa que cai na página seguinte volta para o parâmetro da página anterior. O dígito do bimestre colado ao nome
   dos subprodutos sai, e "Trihalometanos" vira "Trihalometanos Total", como no SISAGUA. Data "00/01/1900" é campo
   vazio. Unidade com µ como no SISAGUA; turbidez sai como uT (o formulário diz mg/L). VMP ausente vem do mesmo
   parâmetro no formulário ou do mais recente do SISAGUA. Semestre que já está no SISAGUA vem desmarcado.
   Conferido com 16 PDFs de teste: 3 corrompidos (sem cabeçalho %PDF) recusados; nos 3 semestres que o SISAGUA
   também tem, 298 de 299 registros iguais em valor, unidade e VMP (o que falta não está marcado no PDF), LD/LQ
   iguais em 296 de 298; o PDF traz mais registros que o SISAGUA (caixas "< LD" marcadas que não constam lá).
   Leitura: cerca de 3 s por arquivo. Depois da revisão independente: a chave de duplicidade do banco inclui a
   ETA e a coluna (trimestre ou amostra), para não juntar duas ETAs do mesmo sistema nem amostras do mesmo dia;
   "< 0,5" escrito no resultado vira −1 com aviso; VMP em faixa não vira valor; o cabeçalho para em qualquer rótulo
   de pessoa ou contato; arquivo com dúvida (código do nome diferente, semestre aberto, coleta fora do semestre)
   vem desmarcado.
   Formulário impresso pelo navegador (12 PDFs de 2026/1, em 2026-12-04): a página começa logo abaixo do cabeçalho
   da impressão (data/hora e nome do arquivo, no alto), então o leitor só descarta o topo até 30 pt, não mais 70;
   sem isso a seção 1.2 e o primeiro bloco da página se perdiam. Rótulo do cabeçalho partido em duas linhas
   ("Código do SAA" / "(Sisagua)") também encerra o valor ao lado. Nome com uma letra de diferença do SISAGUA
   ("Protioconazol-Destio" contra "ProticonazolDestio" lá) casa quando é longo e não há empate. Conferido contra as
   planilhas do laboratório (mesmo município, parâmetro e data): 1.101 de 1.259 registros com o mesmo valor; 155
   marcados "< LD"/"< LQ" no PDF com valor do laboratório abaixo do LD informado; 3 (Cobre na captação) com valor no
   PDF e sem Cobre no ponto de captação do laboratório. Os 16 PDFs antigos dão o mesmo resultado de antes.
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

2b. **Planilhas do laboratório** (pedido de 2026-12-04, enquanto os PDFs do SISAGUA não chegam). Feito: leitor em
   `site/saneago/leitor-lab.js` (testado com planilha sintética e, quando há dados locais, com o lote real), cartão
   em `site/saneago/completar-lab.js`. Escolhas: o .xls é lido no navegador pelo SheetJS que a página já usa; cada
   bloco "Protocolo" é um ponto, identificado entre planilhas pelo município e pelo número do ponto do laboratório.
   O nome do parâmetro é traduzido para o do SISAGUA por uma tabela fixa (88 parâmetros do SISAGUA, com as grafias do laboratório); entra só a combinação ponto ×
   parâmetro que o SISAGUA já usa no controle semestral, o que tira a rotina (turbidez e pH na rede, cloro,
   coliformes). "Não Detectado" vira −1; etilbenzeno, tolueno e xilenos passam de mg/L para µg/L; amônia fica
   "Amônia (como NH3)", como o laboratório mede (escolha do usuário), com o ponto e o VMP do "Amônia (como N)" do
   SISAGUA; sólidos totais entram como "Sólidos Dissolvidos totais", sem conversão; VMP do SISAGUA, LD e LQ vazios. O tipo de ponto sai da descrição (água bruta,
   saída, rede); ponto com agrotóxicos e descrição vaga conta como saída. O sistema é sugerido pelo nome (palavras
   do setor e da descrição contra o nome e as ETAs do sistema, com uma letra de tolerância e numeral romano como
   desempate) e só entra depois de aceito; o vínculo fica no banco em `pontosLab`, só com o número do ponto.
   A origem "PDF" do BI e do relatório virou "complemento" (PDF e laboratório); as listas mostram qual das duas.
   Conferido com 37 planilhas de 2026/1 (GRS Luziânia): 183 pontos com parâmetro semestral, 121 com sistema
   sugerido, 7.562 registros possíveis; no Edge, leitura em 4 s e, com as sugestões aceitas, 5.291 registros em
   64 semestres de sistema; a segunda leitura volta com os vínculos salvos e "já no banco". Não há gabarito do
   SISAGUA para esses semestres. Depois da revisão independente: ano e semestre saem da data de cada bloco (não da
   última data da planilha); ponto religado a outro sistema ou tipo tem os registros do vínculo antigo retirados;
   semestre que já está no SISAGUA não é gravado; mudar só o tipo não confirma a sugestão de sistema; bloco sem
   número do ponto ou sem data fica de fora com aviso; "0.001" não vira milhar; a origem vinda do banco importado
   é escapada no BI e nas Lacunas. Fica: o banco importado vence os vínculos locais do mesmo ponto.

5. **Bacias e recorte em cascata** (pedido de 2026-12-09). Feito: nível "Bacia hidrográfica" no BI e no relatório
   e uma linha de seletores em cascata (Bacia, Microrregião, Superintendência, Regional, Distrito, Escritório,
   Município), cada um começando em "Todas/Todos" e listando só o que fica dentro das escolhas anteriores
   (`Analise.cascata`). No BI, a cascata espelha a trilha (escolher num seletor é o mesmo que clicar na unidade); no
   relatório, ela substitui "Abrangência/Qual", com o sistema por último (todos ou um, com busca). Bacia do sistema
   (escolha do usuário): pela captação, por padrão, ou, para olhar a cidade, pela sede do município ou por todas as
   bacias que o município toca. No cartão do sistema a bacia é sempre a da captação. Regras da captação: ponto a mais
   de 20 km do município sai (coordenada trocada ou de outro lugar); coordenada redonda (−16, −50) sai; ponto fora de
   todas as bacias fica com a mais próxima até 20 km; vale o ano mais recente com coordenada; sistema com pontos em
   duas bacias conta nas duas, e por isso a soma das bacias pode passar do total (o relatório avisa). Resultado em
   2026-12-09: de 644 sistemas, 535 pela captação, 7 pela bacia mais próxima e 102 sem ponto válido (ficam com a da
   sede); 12 com captação em mais de uma bacia; 35 com a bacia principal diferente da bacia da sede. O mapa mostra o
   contorno e o nome das bacias quando o agrupamento ou o recorte é por bacia. Depois da revisão independente:
   sistemas, população, cobertura e as tabelas parâmetro × unidade e grupo × unidade também contam o sistema em cada
   bacia, mas o total de cobertura conta uma vez; o relatório e o CSV guardam o modo de bacia da geração; o passo
   novo da cascata entra antes do sistema na trilha; clique em unidade fora do cadastro é ignorado; a busca de
   sistema do relatório não deixa escolha ao ser apagada; o foco do teclado volta ao seletor; no script, município
   com página sem resposta conta como falha (o cache só é gravado completo), ponto sem ano conta como o mais antigo e
   longitude ou latitude sem sinal é corrigida.

As fases 2 e 3 podem andar em paralelo depois da 1.

## Pontos a combinar

- Os scripts `sisagua.mjs`, `atualizar.mjs` e o workflow são do Roniel: as mudanças acrescentam colunas e arquivos sem
  mudar o que o painel atual lê, mas é bom ele saber.
- O workflow fica mais longo com a vigilância completa (estimativa: +20 a 30 min, ainda dentro do limite).
