# Encontre pela Foto

## Ativação gradual

1. Instale as dependências do monorepo conforme o lockfile. A API usa `sharp` e precisa dos binários opcionais da plataforma de destino. O comprador usa `expo-image-picker`, `expo-image-manipulator`, `expo-location` e `expo-file-system`.
2. Em homologação, rode a cadeia de migrações atual, incluindo `019_busca_visual.sql`. A migração adiciona duas tabelas e o índice parcial `produtos_com_foto`. Não importa dados.
3. Para ativar, defina `ILOOK_BUSCA_FOTO=1` somente no servidor e reinicie a API. A configuração de testes habilita o recurso por padrão. Confira `GET /recursos` e procure `foto` igual a `true`. Para interromper, defina a flag como `0` e reinicie. A rota e a rotina deixam de ser registradas. Os atalhos dependem da atualização da configuração no comprador.
4. Use o comprador com a URL HTTPS do ambiente. As permissões nativas exigem um binário com os módulos Expo e textos de uso correspondentes. Entre com uma conta de homologação e escolha um município atendido. O app não exige chave de serviço de IA.
5. Cadastre produtos com fotos em uma loja de homologação aprovada, ativada e com assinatura ativa. Lojas marcadas como fictícias são excluídas. Aguarde a indexação e teste pela câmera da página inicial ou de Categorias. Repita com a flag desligada antes de liberar.

## Contrato e comportamento

A tela `/busca-foto` permite usar a câmera ou o seletor de imagens do aparelho, inclusive para capturas de tela. O cliente escolhe o recorte manualmente por duas alças. Ao pesquisar a foto toda, pode explorar sugestões numeradas, ajustar a área e repetir a pesquisa. A tela oferece filtros depois da primeira consulta, animação com preferência de movimento reduzido, carregamento progressivo, catálogo, detalhes do item e carrinho. O botão de carrinho consulta de novo o produto e a loja, verifica preço, variação e saldo e pede confirmação antes de trocar de loja. A compra continua sujeita à validação do servidor.

`POST /busca/foto` exige autenticação e JSON. Não há importação de URLs. A tabela reúne os campos da busca.

| Campo | Formato e função |
| --- | --- |
| `imagemBase64` | Obrigatória. JPEG, PNG ou WebP estático. Até 1.500.000 bytes depois de decodificar, 12 milhões de pixels, dimensões entre 16 e 8.192 pixels. Corpo HTTP de até 2.100.000 bytes. |
| `municipioIbge` | Código IBGE válido da cidade em que procurar os produtos. |
| `precoMaximoCentavos`, `tamanho`, `categoria` | Opcionais. Inteiro positivo, nome da variação ou categoria retornada pela pesquisa. |
| `ponto`, `raioKm` | Coordenadas aproximadas em `lat` e `lng`. O raio positivo de até 100 km exige o ponto. A distância é em linha reta e não informa prazo ou frete. |
| `modalidade` | Opcional. `RETIRADA`, `ENTREGA_PROPRIA` ou `TRANSPORTADORA`. Indica configuração da loja e dados de envio. O checkout continua responsável por cotação e abrangência. |

O retorno contém `caracteristicas`, `regioes` com coordenadas proporcionais ao recorte, `categorias`, `indexacaoPendente`, `resultados` e `alternativas`. A posição, o vetor e a imagem do cliente não são devolvidos. Até 36 resultados ou, se nenhum atingir o limiar, até seis alternativas dentro dos filtros. Um catálogo sem opções elegíveis retorna listas vazias.

## Como são comparadas as fotos

A tabela `indice_visual` relaciona a foto de produto à versão e ao vetor de 64 bytes. Trocar ou excluir a imagem aciona a remoção do registro por chave estrangeira. Uma foto inválida ganha vetor nulo para não bloquear a fila. Trocar a foto ou incrementar a versão do descritor permite reprocessar. A rotina assíncrona analisa até 24 fotos por ciclo, uma por vez. Cada consulta também processa até seis fotos pendentes da cidade. Com pendências, a tela sinaliza que a cobertura está incompleta.

O servidor reduz a imagem a 96 × 96, compensa orientação, identifica fundo uniforme quando possível e compara histograma de cor, ocupação espacial, gradientes de luminosidade, brilho, proporção e intensidade de textura. As regiões sugeridas vêm de até quatro grupos contíguos de cor. A correspondência visual tem limiar heurístico de 0,73. A partir de 0,84 pode aparecer uma pista de categoria, estilo ou tipo a partir do nome do vizinho mais próximo e da categoria da loja. Os rótulos dependem de como o lojista descreve a peça. Sem calibração em fotos reais, não mostramos percentuais.

A ordenação considera disponibilidade, preço, tamanho, localização, modalidade e categoria. A loja aberta, a proximidade e as modalidades disponíveis favorecem produtos com notas visuais próximas. O algoritmo lê blocos de até 192 registros da cidade, preservando os mais relevantes. O tempo cresce com a quantidade local de produtos. Somente fotos públicas de produtos são indexadas. A consulta exclui itens indisponíveis, opções esgotadas e lojas inaptas.

| Abordagem | Qualidade e latência | Privacidade e custo |
| --- | --- | --- |
| Descritor local e comparação por vizinhos, implementados | Adequado para cores, contornos e texturas simples. Pode confundir peças de cores iguais, estampas complexas, fundos, sobreposições e corpos. O recorte manual reduz o problema. | Sem provedor externo ou custo por inferência. Usa CPU e PostgreSQL atuais. |
| Embeddings visuais locais, como uma variante compacta de CLIP | Podem melhorar a distinção semântica. Avaliar licença dos pesos, memória, latência, tempo de partida, segmentação e reindexação em ambiente separado. | Mantêm dados no backend. Podem exigir processamento dedicado e índice vetorial. |
| Serviço de visão externo | Pode facilitar detecção de peças e classificação. Introduz latência de rede, cotas e indisponibilidade externa. | Exige aprovação, políticas de retenção e transferência de dados, contrato e segredo só no backend. Sem serviço contratado. |

Antes de elevar a escala, medir tempo p50/p95 por cidade, custo de leitura do banco, memória da decodificação, buscas sem semelhantes e qualidade dos primeiros resultados em imagens autorizadas. Comparar com embeddings locais em um conjunto rotulado e segregado. Aumentar capacidade ou adotar índice vetorial somente após medir. Nenhuma garantia de reconhecimento semântico foi validada em fotografias reais.

## Privacidade e segurança

- A câmera é solicitada apenas no toque. O seletor do sistema fornece acesso à imagem escolhida. A busca reencoda a imagem como JPEG sem pedir EXIF e só envia o recorte confirmado, que pode ser a foto inteira. O GPS só é solicitado para o filtro de raio, com arredondamento a três casas decimais, em primeiro plano.
- A prévia usa cache temporário do app. O app tenta removê-la ao tocar em remover, ao desmontar a tela e após dez minutos com o aplicativo ativo. A cópia gerada do recorte é descartada logo depois da codificação. A foto original do aparelho é preservada. Se o sistema interromper o processo, a limpeza residual do cache depende do sistema operacional.
- A API processa a imagem em memória durante a requisição, zera o buffer decodificado e descarta referências da requisição. Não salva foto pessoal, vetor pessoal, coordenadas ou histórico individual no banco. Não usa consultas para treinamento. Manter corpos de requisição, dados de localização e cabeçalhos de autorização fora dos logs, inclusive no proxy e monitoramento.
- `buscas_visuais_diarias` registra só totais diários e buscas sem semelhantes. A rotina ativa remove datas com mais de 90 dias.
- Por processo, até 60 chamadas por IP e 20 por conta por minuto, com até três consultas simultâneas. Há respostas 400 para dados inválidos, 401 para ausência de autenticação, 429 para excesso de tentativas e 503 para motor indisponível ou saturado. Reavaliar limites distribuídos ao usar várias réplicas.

## Estimativa de capacidade mensal

Cenário de planejamento com quatro buscas mensais por usuário ativo, JPEG médio de 160 kB, mais um terço na entrada por Base64, doze fotos de catálogo por consulta com 80 kB cada, sem cache, e três imagens indexadas por usuário ativo. A saída varia com os tamanhos reais das fotos e a quantidade de peças exibidas. Valores decimais. O cálculo considera apenas vetores, sem cabeçalhos de linha, índices SQL, imagens comerciais já hospedadas, backups ou JSON.

| Usuários ativos | Buscas | Entrada | Saída | Vetores no banco |
| ---: | ---: | ---: | ---: | ---: |
| 1.000 | 4.000 | 0,85 GB | 3,84 GB | 0,192 MB |
| 10.000 | 40.000 | 8,53 GB | 38,4 GB | 1,92 MB |
| 100.000 | 400.000 | 85,33 GB | 384 GB | 19,2 MB |

Em todos os cenários, o serviço externo de IA, o armazenamento de fotos de consulta e o processamento de vídeo desta funcionalidade têm custo direto zero. O custo incremental de tráfego é a saída acima da franquia multiplicada pelo preço por GB da hospedagem. O banco e a CPU seguem o plano contratado e podem precisar de expansão. A carga também depende do número de produtos elegíveis em cada cidade, dos acessos simultâneos e das atualizações de fotos. Não há medições de capacidade de produção.

## Validação

Em `apps/api`, executar `node --import tsx --test test/busca-visual.test.ts`. Em `apps/api` e `apps/ilook`, executar `npm run typecheck`. A suíte usa PostgreSQL em memória e imagens sintéticas só nos testes. Verifica regiões, recompressão, consulta autenticada, falha do motor, limites de uso e imagem, filtros, alternativas, estoque, exclusão de lojas fictícias, proteção de dados e troca de foto.

Antes de publicar, testar em aparelhos reais com e sem permissões, cancelamento do seletor, fotos verticais com orientação EXIF, capturas longas, gestos de recorte, GPS desligado, perda de conexão, preço alterado, troca de loja no carrinho e consumo de memória. Verificar as declarações de uso de câmera, fotos e localização e a política de privacidade do app.
