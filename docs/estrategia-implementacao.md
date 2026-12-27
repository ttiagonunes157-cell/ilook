# iLook • Auditoria e plano de implementação

## Escopo e base analisada

Revisão d974f9a. O cliente, a loja e a administração móvel dividem o Expo Router em apps/ilook. O entregador possui pacote Expo próprio e não precisa de permissões de mídia adicionais. O painel web é um cliente React/Vite separado. A API Fastify em TypeScript usa PostgreSQL com pg, PGlite nos testes, migrações SQL em transações e sessões Bearer. O backend controla identidade, perfis, segredos e dados cifrados. O app mantém tokens no armazenamento do aparelho. O código de cadastro, validações e regras é compartilhado por packages/shared, e o tema vem de packages/ui. O aplicativo usa azul-marinho, azul elétrico, Ionicons, cartões claros, controles próprios e Animated com uso de movimento reduzido.

A API já fornece imagens com limite de tamanho, catálogo por município, opções de produto em texto, estoque por opção, cupons, favoritos, carrinho de loja única, pedidos, devoluções, push e avisos internos. Arquivos de imagem ficam no PostgreSQL. A integração Mercado Pago usa Orders para Pix, preferências para cartão e preapproval para mensalidade. Permanecem separados os retornos do navegador, o webhook e a conciliação de faturas. Nenhuma nova função pode tratar o retorno HTTP do checkout como quitação.

## Sequência planejada antes das edições

1. Verificar a arquitetura, o estado original do Git e o isolamento do ambiente. Preservar as edições locais dos aplicativos.
2. Adicionar migrações versionadas 018 a 021, controle de ativação por ambiente e componentes conectados ao cliente HTTP e à autenticação existentes.
3. Reservas com agenda, histórico e validação pelo lojista. Usar o mesmo bloqueio de produto do checkout, proteger edição de estoque e devolver a unidade uma vez.
4. Busca por foto com processamento local, recorte, descrição visual e índice de fotos do catálogo. Não persistir a consulta nem atribuir confiança sem calibração.
5. Feed com mídia limitada, associação à loja, venda pelo carrinho, métricas verificáveis, bloqueio e moderação.
6. Rewards com regras configuráveis, registro de lançamentos, idempotência e reversões. Manter crédito monetário desligado.
7. Conectar acessos nos perfis, aba e produto. Integrar checkout, exclusão de conta e permissões.
8. Rever acessibilidade, telas pequenas, movimento e recuperação de falhas.
9. Validar módulos e regressão em banco isolado, executar typechecks e testar a navegação disponível.
10. Registrar custos, instruções de implantação, limites e pendências de teste real.

## Restrições identificadas

O Render gratuito tem disco efêmero. Vídeos precisam de persistência e limites de armazenamento. A publicação de multimídia exige moderação e conferência de direitos. Os serviços em segundo plano usam uma única instância. Não presumir que todas as lojas têm código IBGE ou coordenadas. O catálogo de demonstração atual não possui mídia de produção. Os campos de tamanho e cor devem vir da opção cadastrada. O fluxo de aprovação da mensalidade exige uma loja aprovada com acesso de teste próprio. Nenhuma operação desta evolução autoriza publicar os novos recursos no Render ou liberar pagamentos reais.
