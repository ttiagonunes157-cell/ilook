# Cobertura no início do V2

Para as mudanças após a linha de base, consultar o [estado atual](PROJECT_STATUS.md). Saída de todos os dispositivos, validação do estoque e separação por loja ganharam novas regressões. O adaptador inicial de Microvix é parcial e continua sem conexão externa.

“Validado” indica apenas o cenário da terceira coluna. Testes locais injetam requisições na aplicação Fastify e usam serviços externos fictícios quando explicitado. Toda a operação comercial permanece pendente.

| Domínio e função | Situação | Evidência e lacuna |
|---|---|---|
| Shopping • cadastro, senha, expiração, saída e exclusão | Implementado e validado localmente | conta.test, seguranca.test. Revisar dados retidos em relações e recuperação |
| Google, Apple, MFA, verificação de e-mail, recuperação | Não implementado no início | Sem configuração oficial. Não liberar botões vazios |
| Business • loja, aprovação, colaborador | Parcialmente implementado | Membros PEDIDOS, PRODUTOS ou ambos. Faltam permissões de gerente, moderador e financeiro isoladas |
| Connect • planilha e prévia | Implementado e validado localmente | importacao.test. Código por produto, sem ID por filial/opção |
| Connect • ERP, lote reversível, inventário por localização, PDV | Não implementado | Validar loja piloto e formatos antes de priorizar |
| Shopping • reservas e Rewards | Implementado e validado localmente em recortes | reservas-estoque, reservas, rewards-integridade e rewards. Faltam PostgreSQL concorrente e operação presencial |
| Shopping • descoberta por foto | Parcialmente implementado | Descritor visual local. Sem embeddings treinados, métrica de campo ou estilista |
| Feed de loja | Parcialmente implementado | feed.test e demonstração web. Streaming e moderação operacional pendentes |
| Cartão, Pix, assinatura, estorno | Parcialmente implementado | Sandbox e painel. Ver PAYMENT_AUDIT |
| Compra local com provedor fictício e GPS sintético | Simulado nos serviços externos | Ensaio web da retirada à entrega. Não atesta pagamento ou posição real |
| Payouts e saques | Bloqueado externamente | Código e testes com dublês. Sem credenciamento confirmado |
| Frete local, despacho nacional e Melhor Envio | Implementado, mas não validado no provedor | frete.test, melhor-envio.test. Exigir cotação, etiqueta, rastreio, cancelamento, reversa em sandbox |
| Checkout de várias lojas, split, OAuth de vendedores MP | Não implementado | Um vendedor por pedido. Sem liberação de custódia |
| Creators, CRM, planos de três níveis, IA generativa | Não implementado | Features dependem das fases 4–7. Manter planos atuais |
| Admin Expo, painel web e fila | Parcialmente implementado | TypeScript, build Vite, cenários web parciais. Segregação de funções e auditoria pendentes |
| Contas de teste, Push e Maps | Bloqueado externamente para validação completa | Teste local de push, sem percurso de campo |
| Aplicação antiga Ilook | Redundante para o piloto | Webhook de túnel antigo, preservar até decisão do titular |
