# iLook Feed

## Como habilitar o piloto

1. Use a API com a migração `020_feed.sql` e FFmpeg mantido com suporte a MOV, H.264, libx264, AAC e JPEG. O Dockerfile instala o pacote do Debian. Fora do Docker, escolha um binário confiável no PATH ou defina `FFMPEG_PATH` no servidor. Verifique com `ffmpeg -version`.
2. Defina `ILOOK_FEED=1` e reinicie a API. O app atualiza os atalhos por `GET /recursos`. Para pausar, volte a `0` e reinicie. A limpeza do histórico permanece ativa. Quem já tinha uma resposta de mídia pode mantê-la no cache por até um minuto. Arquivos públicos que alguém salvou fora do app não são recuperáveis por esse mecanismo.
3. Instale o app atualizado. Em **Minha loja → Vídeos do Feed**, use o titular de uma loja de homologação aprovada com cadastro comum, ativada e com mensalidade ativa. Lojas marcadas como fictícias não participam. Crie um produto com estoque e uma foto. Para oferecer prova física, configure [a agenda](reservas.md).
4. Selecione MP4 ou MOV, ou grave em aparelho compatível. Escolha o instante da capa e informe descrição e autorização de uso das imagens e do áudio. É possível manter um rascunho sem peça. Para publicar, vincule de uma a oito peças da própria loja, com pelo menos uma disponível. A visibilidade pública demanda saldo em pelo menos uma peça. A loja pode editar texto e vínculos, arquivar, republicar e excluir. Capa e arquivo são definidos no envio. Não há prévia privada do arquivo já enviado e arquivado. Denúncias pendentes impedem excluir e bloqueios administrativos impedem editar ou excluir.
5. Entre com um comprador diferente. Confira vídeos, áudio, curtidas, salvos, comentários, seguir, compartilhar e opções de denúncia. Abra **Comprar**, selecione uma variação e confirme preço e disponibilidade. A folha consulta o produto atualizado. O checkout valida novamente a oferta e o saldo. Fechar a folha retoma o vídeo se estava em reprodução. Também há acesso pelo detalhe da peça e por `ilook://feed?videoId=<uuid>` em aparelhos com o app instalado. Não há página pública para quem não tem o app.
6. Em **Administração → Moderar o Feed**, examine denúncias de vídeo ou comentário. A decisão guarda moderador e data. O usuário bloqueia uma loja nas opções do Feed e pode bloquear o autor de um comentário ao reportá-lo. Para desfazer, consulte bloqueios em **Opções**. A lista apresenta até 100 por consulta. Os comentários exibem apenas o primeiro nome e as 60 entradas recentes visíveis.

## API, dados e limites

| Área | Rotas |
| --- | --- |
| Catálogo | `GET /feed`, filtros `cidade`, `produtoId`, `videoId`, `salvos=1` e `pagina` a partir de zero. Seis resultados por página |
| Mídia pública | `GET /feed/:id/video` com intervalos de bytes, `GET /feed/:id/capa` |
| Ações autenticadas | `PUT /feed/preferencias`, `PUT /feed/:id/acao`, `POST /feed/:id/evento`, `GET/POST /feed/:id/comentarios`, `DELETE /feed/comentarios/:id`, `POST /feed/:id/denunciar` |
| Bloqueios | `GET /feed/bloqueios`, `DELETE /feed/bloqueios/:tipo/:id` |
| Titular | `GET/POST /minha-loja/feed`, `PATCH/DELETE /minha-loja/feed/:id` |
| Administração | `GET /admin/feed`, `POST /admin/feed/:id` |

A recomendação considera município e UF, lojas seguidas, publicações recentes e conclusões de vídeo. Intercala lojas por rodadas. Só utiliza categorias de favoritos e grava visualizações individuais para personalização se o cliente ativar a opção. Desativá-la remove o histórico. A rotina de manutenção elimina entradas com mais de sete dias. Curtidas, salvos e seguidores são escolhas persistentes separadas. A exclusão de conta remove ações, preferências, comentários e mídia da loja e desvincula denúncias. Os contadores agregados não identificam o comprador.

A loja acompanha visualizações, tempo médio em segundos, conclusão, curtidas, compartilhamentos, cliques, adições e pedidos pagos atribuídos. A API aceita métricas de contas autenticadas, exclui ações do dono dos contadores de evento, limita o tempo à duração do vídeo e ignora visualizações muito curtas. O contador limita um evento por tipo, pessoa e vídeo por hora na memória de uma instância. O tempo mede o avanço máximo observado, com conclusão a partir de 95%. Pedidos usam vínculo conferido entre vídeo, dono do pedido, loja e produto. Um pedido com itens de mais de um vídeo pode contar em ambos. Uma compra iniciada fora da conta ainda pode ter atribuição no checkout após login. Use os números como indicadores, sem calcular pagamento ou comissão sobre eles.

## Operação e riscos

- Um envio aceita até 12 MiB e de 0,5 a 30 segundos. O arquivo vai em Base64. A API autentica antes do corpo dos uploads, limita envios por conta, verifica assinatura do contêiner, recodifica com limites de tempo e sem referências externas habilitadas e descarta os temporários no encerramento normal. O arquivo original não vira URL pública.
- Uma conversão por processo, 30 vídeos por loja e cota conjunta de 256 MiB dos filmes comprimidos. Capas, índices, versões de linhas e backups ocupam espaço adicional. A gravação de filmes fica no PostgreSQL, com bloqueio transacional da cota. É uma solução de homologação. Atualize o FFmpeg e valide memória do processo em contêiner limitado antes de liberar uploads de terceiros.
- O MP4 progressivo tem 540 × 960, 25 quadros por segundo, H.264 e áudio AAC quando existente. A API atende 206 e recusa intervalos inválidos com 416. O cliente limita os reprodutores ao item atual e no máximo um próximo. A economia de dados exige toque. A preferência de movimento reduzido também evita a reprodução automática. A opção de economia vale na tela atual.
- Antes de ampliar, mover vídeos para armazenamento e distribuição próprios de mídia, usar fila e conversores isolados, HLS adaptativo, métricas de tráfego e limites compartilhados. Não há CDN nem provedor externo de vídeo ativado. Avaliar política de moderação, fluxo de recurso e tratamento das denúncias de vídeos que tenham sido arquivados e deixado de estar publicamente visíveis.
- Teste o módulo com `node --import tsx --test test/feed.test.ts` em `apps/api`. Sem FFmpeg o teste de filme é explicitamente marcado como pulado. Exija zero pulados na validação de release.
