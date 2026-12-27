# iLook · controle de homologação em Divinópolis

## Revisão de 23/12/2026

Consulte [HOMOLOGACAO_V4.md](HOMOLOGACAO_V4.md) para a situação atual. O histórico abaixo registra os resultados de etapas anteriores.

- [x] 150 testes locais. TypeScript nos quatro projetos. Exportação Android e web dos dois aplicativos. Painel compilado.
- [x] Proteção de carteira e repasses. Exclusão web validada com conta fictícia. Revisão do cadastro por foto do entregador.
- [ ] Atualizar a API remota e confirmar as quatro rotas ausentes. Completar a política e os dados públicos.
- [ ] Homologar o provedor de pagamentos, os aparelhos, a assinatura e a infraestrutura. Consultar o Play Console e seguir as etapas aplicáveis aos dois pacotes.

## Histórico de dezembro

Base d974f9a. Branch missao/homologacao-divinopolis-20261214. Preservados 312 arquivos antes de editar. Nenhuma publicação autorizada. [x] significa evidência apenas no escopo escrito. [ ] exige execução, decisão ou serviço externo.

- [x] P0 Isolar homologação, dados sintéticos e credenciais. Sem cashback, saques ou repasses reais.
- [x] P1 Inventário inicial, API Fastify, banco PostgreSQL/PGlite, apps Expo, painel Vite, shared e ui.
- [ ] P0 Pagamentos, assinatura, recusa, expiração, notificações do provedor, reconciliação, estornos e bloqueios de repasse.
- [ ] P1 Consumidor, acesso, recuperação, perfil, exclusão, CEP, GPS, busca, filtros, vitrine, favoritos, avaliações, promoções, cupom, carrinho, frete, checkout, histórico, rastreio e suporte.
- [ ] P1 Loja, abertura, produtos, grade, preços, disponibilidade, estoque, promoções, alertas, pedidos, despacho, retirada, pós-venda, finanças e assinatura.
- [ ] P1 Entregador, documentos, veículo, aprovação, GPS, disponibilidade, ofertas, concorrência, PIN, percurso, perda de rede, incidentes, histórico, carteira e saque.
- [ ] P1 Admin, papéis, aprovações, contas, operações, relatórios, moderação, campanhas, auditoria.
- [ ] P1 Encontre pela Foto, precisão por categoria, imagens degradadas, tempo e consentimento.
- [ ] P1 Feed, envio, reprodução, catálogo, compra, curtidas, moderação e custo.
- [ ] P1 Reserve e Experimente, grade, capacidade, QR, expiração e devolução de estoque.
- [ ] P0 Rewards, lançamentos, reversões, cupons e duplicações.
- [ ] P1 Pedido completo com três sessões e GPS de teste, notificações, sincronização, entrega e livros financeiros.
- [ ] P1 Privacidade, dependências, permissões, uploads, logs e segregação de dados.
- [ ] P2 Carga progressiva local, telas pequenas e grandes, teclado, acessibilidade, desempenho.
- [ ] P1 Regressão, Android, Play, documentos legais, 12 testadores, 14 dias, backup, restauração e rollback.
- [ ] P2 Gravações reais das interfaces, demonstrações, comercial e revisão dos arquivos.

## Atualização de 14/12/2026

- [x] Inventário local em 01_Auditoria. Inclui rotas detectadas e matriz de 26 cenários. Nem todos os botões foram acionados.
- [x] P0 simulado. Revalidação na fila de saque, proteção dos repasses, estornos pendentes, entrega única e saldo conferidos no ambiente local. Teste de saque falhou antes da correção e passou após a mudança.
- [x] Regressão final. Node reportou 101 casos da API e 24 de shared, nenhuma falha ou caso ignorado. Os quatro projetos passaram no TypeScript.
- [x] Duas exportações Metro para Android, sem APK ou AAB. Versão de homologação preparada, mapas e dispositivos ainda pendentes.
- [x] Navegação do Entregador corrigida, exclusão acessível e saída verificada na web. Cliente recupera carrinho na recarga e erro de módulo possui nova tentativa.
- [x] Conta de teste do provedor, preferência de cartão, Pix APRO e devolução integral consultados. Evento local repetido. Autorização recorrente cancelada antes da adesão.
- [x] Agenda, Feed, compra, recusa, despacho, três coordenadas, entrega, admin e Rewards gravados em sessões web sintéticas. Script local em apps/api/test/demonstracao.ts. Diretório ILOOK_LAUNCH_READY mantido fora do Git.
- [x] Nove vídeos exportados a 25 fps. As montagens incluem execuções em momentos diferentes. O vídeo do pedido mostra um único ensaio sincronizado.
- [ ] P0 externo. Cancelamento pendente, cartão interativo, nova adesão mensal, webhook HTTPS da revisão e conciliação completa sem simulação.
- [ ] P1 comercial. PostgreSQL persistente, backup restaurado, políticas finais, recuperação de senha, Maps, push, aparelhos físicos, Play, campo e homologação regional. Ver docs/google-play-divinopolis.md e docs/operacao-missao.md.
- [ ] P1 qualidade. Validar fotos de lojas com autorização, baixa qualidade, categoria ausente, privacidade, streaming móvel e acessibilidade. Não divulgar a busca como reconhecimento exato ou IA generativa.
- [ ] Decisão de lançamento. Não liberar produção. Aguardar comprovação dos critérios do relatório. Os itens ainda abertos acima incluem verificações externas mesmo quando o recorte local passou.
