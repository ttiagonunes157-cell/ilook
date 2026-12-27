# Arquitetura e dependências

Manter monólito modular Fastify/TypeScript com PostgreSQL via pg, PGlite em teste, clientes Expo Router, painel React/Vite, contratos em packages/shared e identidade em packages/ui. Servidor e aplicativos têm pacotes próprios. Não iniciar microsserviços nem duplicar login.

| Domínio | Dono dos dados e dependências |
|---|---|
| Shopping | apps/ilook e fluxo de entrega compartilhado com apps/entregador. Catálogo público, reservas, pedidos, avaliações, pontos. Somente a API determina preço, saldo e transição |
| Business | Titular, equipe, catálogo privado, pedidos e mensalidade. Usar autorização por objeto no servidor |
| Connect | Hoje planilha no shared e persistência em lojas.ts. Futuras credenciais por loja e conector separado da projeção de estoque |
| Creators | Feed existente pertence à loja. Atribuição e remuneração futuras não podem reutilizar lançamentos de Rewards como dinheiro |
| Admin | Rotas administrativas e painel. Decisões de risco, segregação financeira e auditoria |

API depende de 22 scripts SQL de 001 a 021. Dois prefixos 016 distintos são ordenados e registrados pelo nome completo. Não renomear scripts instalados. Um único processo aplica migrações e executa tarefas de fundo. A partir de duas instâncias é preciso coordenar trabalhos, limites e migração. Sharp e FFmpeg são dependências de mídia, DNS e HTTPS dos provedores são externos. Credenciais ficam no servidor. Reutilizar os serviços de pedido e repasse existentes, sem outro livro de liquidação.

Relações atuais incluem usuários, sessões, lojas com titular único, membros, produtos, pedidos, pagamentos e repasses. Estoque e variações hoje residem no produto. Visitas e seus históricos se relacionam a loja, cliente e produto. Novos papéis não devem herdar admin global. Não há modelo validado de grupos empresariais ou afiliados.
