# Homologação da busca por foto

O motor local encontrou uma peça da categoria correta em primeiro lugar em **764 de 1.000 consultas** e entre os cinco primeiros resultados em **900**. Em 30 consultas nenhuma peça atingiu o limiar. A maior dificuldade foi distinguir camisa, camiseta, pulôver e casaco.

**Limite para lançamento.** A medição é de recuperação por categoria em imagens de catálogo de 28 × 28 pixels em tons de cinza. Ela não comprova a identificação de uma peça específica, a qualidade em fotos coloridas de celulares ou a adequação das sugestões quando a classe desejada falta no catálogo. É prudente manter a liberação gradual e avaliar fotos reais autorizadas antes de ampliar o uso.

## Resultados da amostra de avaliação

Cada categoria tem 100 consultas e 200 imagens diferentes no catálogo. Os percentuais usam todas as consultas, inclusive as sem correspondência. Top 1 exige que o primeiro produto tenha o mesmo rótulo. Top 5 exige pelo menos um produto da mesma classe nas cinco primeiras posições. Assim, 90% em Top 5 não significa 90% de precisão dos itens exibidos. A coluna sem resultado conta somente a lista de semelhantes. As alternativas oferecidas à parte pelo app ficam fora do cálculo.

| Categoria da consulta | Top 1 | Top 5 | Sem resultado | Mediana em ms | p95 em ms | Confusão mais comum no primeiro item |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Camiseta ou top | 68% | 88% | 3% | 10,267 | 16,299 | Camisa (22) |
| Calça | 96% | 96% | 1% | 9,483 | 20,899 | Camiseta ou top (2) |
| Pulôver | 64% | 87% | 2% | 10,186 | 24,169 | Camisa (21) |
| Vestido | 63% | 82% | 7% | 9,399 | 20,855 | Camiseta ou top (13) |
| Casaco | 61% | 91% | 2% | 11,870 | 28,983 | Pulôver (15) |
| Sandália | 80% | 87% | 9% | 8,912 | 19,306 | Bota curta (6) |
| Camisa | 55% | 77% | 1% | 9,494 | 12,516 | Casaco (17) |
| Tênis | 89% | 97% | 2% | 9,533 | 15,447 | Bota curta (6) |
| Bolsa | 93% | 95% | 3% | 10,232 | 18,806 | Pulôver (2) |
| Bota curta | 95% | 100% | 0% | 9,008 | 13,551 | Tênis (5) |
| **Total** | **76,4%** | **90%** | **3%** | **9,769** | **19,970** | Camisa (66) |

A mediana da extração foi de 6,462 ms. A preparação dos 2.000 vetores levou 20,262 segundos, incluindo a conversão dos pixels para PNG. Medição local em Windows com Node 26.13.1 e sharp 0.35.6, um pedido por vez. Os tempos dependem da máquina e da carga. O relógio da consulta inclui decodificação PNG, extração com sugestões de regiões, cálculo de afinidade e ordenação em memória. Não inclui a geração do PNG da consulta, rede, autenticação, banco, filtros comerciais, leitura de imagens pelo celular ou exibição no app. Não usar esses tempos como SLA do servidor.

## O que mudou

| Mesmas consultas e catálogo | Top 1 | Top 5 | Sem resultado | Sem resultado quando se exclui a classe correta |
| --- | ---: | ---: | ---: | ---: |
| Afinidade anterior | 75,4% | 92,4% | 0% | 0% |
| Afinidade atual | 76,4% | 90% | 3% | 20,9% |

Nas imagens com pelo menos 96% de tons neutros nos dois vetores, o motor prioriza a silhueta, a proporção e a orientação dos contornos. A escala exige semelhança bruta de 0,90 na fórmula de silhueta para atingir o mesmo limiar geral de 0,73. O descritor de 64 bytes e o cálculo usado nas demais combinações permanecem iguais. Não é preciso reindexar ou aplicar outra migração.

A alteração torna o resultado mais seletivo. O ganho observado de 1 ponto percentual no Top 1 é pequeno e não comprova superioridade geral. O Top 5 caiu 2,4 pontos percentuais. As sandálias tiveram o maior percentual de buscas sem correspondência. Na calibração separada, com 400 consultas, a versão anterior marcou 76% e 94,25% em Top 1 e Top 5 e a ajustada marcou 76,5% e 91%.

O controle negativo exclui, para cada consulta, os 200 itens do rótulo verdadeiro. A versão anterior sempre aceitou ao menos um item de outra classe. Na versão atual, 209 consultas ficaram vazias e **791 ainda retornaram alguma peça de outra categoria**. A rejeição variou de 2% para pulôveres e casacos a 74% para sandálias. Uma roupa de outra categoria pode ser visualmente parecida. Por isso este controle indica a limitação da busca por categoria e não equivale a uma taxa de erro de estilo medida por pessoas. O app deve conservar a possibilidade de filtrar por categoria e evitar apresentar porcentagens de certeza.

O filtro de tamanho passou a tratar componentes de variações como `M • Preto`. Com um filtro ativo, o carrinho rápido oferece somente as opções correspondentes e em estoque. A busca também reconhece pulôveres e plurais de suéter no grupo de casacos. A checagem de horários é reaproveitada por loja dentro de cada consulta.

## Como reproduzir

Os arquivos públicos de [Fashion-MNIST da Zalando](https://github.com/zalandoresearch/fashion-mnist#readme) incluem rótulos e checksums de referência. O teste utiliza apenas o lote oficial `t10k` de 10.000 imagens. Não utiliza a divisão oficial de treino nem treina um classificador. Os dois downloads totalizam 4.427.250 bytes. Não há fotos de clientes, banco de homologação, chaves ou dependência de provedor de IA. O script somente lê arquivos já baixados e valida seus hashes SHA-256 e os cabeçalhos IDX antes da avaliação.

Após instalar as dependências do monorepo, execute em PowerShell, na pasta `apps/api`. Os dados ficam em um diretório temporário novo fora do repositório.

```powershell
$base = 'https://raw.githubusercontent.com/zalandoresearch/fashion-mnist/master/data/fashion'
$pasta = Join-Path ([IO.Path]::GetTempPath()) ('ilook-fashion-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $pasta
foreach ($nome in 't10k-images-idx3-ubyte.gz','t10k-labels-idx1-ubyte.gz') {
  Invoke-WebRequest -Uri "$base/$nome" -OutFile (Join-Path $pasta $nome)
}
node --import tsx src/scripts/avaliar-busca-visual.ts "$pasta" --calibracao
node --import tsx src/scripts/avaliar-busca-visual.ts "$pasta" --avaliacao
node --import tsx --test test/busca-visual.test.ts
npm run typecheck
```

A separação segue a ordem original e remove repetições exatas por SHA-256 dos pixels. Nenhuma duplicata exata foi encontrada. Para cada classe, as primeiras 200 imagens únicas formam o catálogo, as 40 seguintes ficam reservadas à calibração e as 100 seguintes à avaliação independente. Os demais exemplos não entram na medição. O teste não exclui fotos parecidas do mesmo modelo, pois a base não fornece o identificador comercial necessário.

A consulta usa o mesmo extrator e a mesma função de afinidade da API. Os rótulos só servem para separar as amostras e calcular os acertos. Não entram no vetor ou na ordenação. O teste considera as condições comerciais iguais e usa a ordem do arquivo para desempatar. O comparador histórico no script reproduz a fórmula anterior e é medido fora da janela de tempo do motor atual.

## Verificações adicionais

Os três testes locais de `test/busca-visual.test.ts` e o typecheck da API passaram. Eles cobrem silhuetas neutras distintas da mesma cor, JPEG recomprimido, duas regiões de cor, filtros de preço, localização e entrega, variantes compostas, estoque esgotado, autenticação, limites de arquivo e frequência, falha de processamento, troca da foto e ausência de gravação da consulta em `imagens`. A suíte usa imagens sintéticas controladas e PGlite isolado.

Ainda falta validar capturas de tela, sombras, acessórios pequenos, pessoas vestindo as peças, oclusões, fundos complexos e iluminação em dispositivos reais. Uma nova comparação deve separar catálogo e consultas por peça, registrar se há opção relevante na cidade e obter julgamento humano de relevância. Conservar essas 1.000 consultas como referência histórica e separar outra amostra antes de refinar novas regras.
