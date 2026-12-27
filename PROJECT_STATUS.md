# iLook • situação do projeto

**V3 • 20/12/2026.** A operação comercial permanece bloqueada. O EAS já tem as duas assinaturas de upload. A API hospedada ainda retorna 404 em duas rotas da V3. Consulte a [situação por componente](HOMOLOGACAO_V3.md) antes dos registros históricos abaixo.

## Estado atual • Fase 1 em andamento, Fase 2 em ensaios isolados

Última tarefa concluída em 14/12/2026. Corrigidos o tratamento de sessões residuais, a escolha da loja do colaborador, a perda de estoque na reimportação e problemas na montagem de grades. Implementados revogação com senha, controle de TLS em produção e tratamento de sessão inválida nos clientes Expo. Após o último ajuste do cliente, os dois typechecks, o teste com fetch simulado e as duas exportações Metro Android passaram novamente. O encerramento remoto exige comunicação com a API. Um dispositivo offline pode conservar dados em memória.

**Decisão** • Fase 0 concluída para planejamento. Fases 1 e 2 sem aprovação de lançamento. Nenhuma das fases 3 a 8 foi liberada. Sem alterações de schema, contas ou serviços neste ciclo. Sem custo adicional contratado. Nenhum push, deploy, APK ou AAB.

- Regressão de 110 casos de API e 24 de shared, todos aprovados. Também passaram os ensaios independentes de restauração local, cliente Expo simulado e 10 mil códigos simples repetidos e atualizados sem duplicações. Consulta Microvix real ainda bloqueada. Ver [testes](TEST_REPORT.md) e [defeitos](BUG_REPORT.md).
- Priorizar Linx Microvix, e-Millennium e SGA Soft. Presença local informada pelo proprietário, uso das lojas pendente. O cadastro de sistemas e o contrato comum cobrem também Bling, Olist Tiny, Nuvemshop, Shopify e TOTVS Moda. Só o mapeamento inicial do Microvix tem testes de contrato. Nenhum transporte autenticado ou gravação ERP. [Protocolo e minuta](INTEGRATION_STATUS.md).
- A conta do Mercado Pago é pessoal segundo o titular. Ambas as aplicações pedem ativação de produção. Preservar App Ilook de teste. Não colocar chaves reais em staging. [Histórico e consulta comercial](PAYMENT_AUDIT.md).
- Próximo ciclo independente. Testar saída em duas instalações, revisar acesso privilegiado, definir canal verificado para recuperação e preparar OIDC com clientes oficiais. Em paralelo obter acesso de leitura ao ambiente Microvix de homologação, confirmar versão e contrastar duas grades e um saldo zero antes de publicar qualquer item. Falta provar estoque físico simultâneo, permissões financeiras, LGPD, Maps, restauração PostgreSQL e conciliação.

### Escopo verificável

Foram modificados ou acrescentados 40 caminhos em relação à cópia anterior, dos quais 17 documentos nesta raiz. Código de API em app.ts, config.ts, banco/index.ts, servicos/contas.ts, extras.ts, lojas.ts e connect/{catalogo,microvix}.ts. Testes da API em catalogo-escala, connect, fundacao-v2, entregador e restauracao-local. Cliente em app/(tabs)/perfil.tsx, app/entregador/index.tsx, src/api/index.ts, src/avisos.ts, src/componentes/SairDeTodos.tsx, src/entregador/localizacao.ts e src/estado/sessao.tsx, reutilizado por apps/entregador. Planilhas em packages/shared/src/importacao.ts e apps/painel/src/paginas/Importar.tsx. Teste do cliente em scripts/sessao-mobile.test.ts.

## 14/12/2026 • Fase 0

**Linha de base anterior às correções.** Diagnóstico concluído localmente. Lançamento bloqueado.

- Base d974f9a, branch missao/homologacao-divinopolis-20261214. Os 318 arquivos filtrados pelo Git coincidiam byte a byte com a cópia local candidato-missao-14 antes deste ciclo, incluindo os arquivos novos. Não confundir a cópia de código com backup PostgreSQL.
- Node 26.13.1 no Windows, PGlite descartável. 24 testes shared e 101 API passaram, sem pulos. Web do painel compilada e dois bundles Android exportados. Sem APK assinado, aparelho ou decisão da Play. Evidências locais nas pastas v2-evidencias e ILOOK_LAUNCH_READY no diretório de trabalho do Codex.
- Render tem API de homologação e PostgreSQL 18. Revisão do servidor difere da local. Produção dedicada não identificada. Não reutilizar o staging para clientes reais.
- Pix e estorno têm ensaio em sandbox. Cartão interativo, ciclo mensal, logística contratada, restauração remota, consentimentos finais, KYC, taxas e repasses não homologados. Não há demanda documentada por ERP das primeiras lojas.
- Sem novas migrations na Fase 0. Nenhuma compra, contratação, push ou publicação. Custos adicionais contratados de R$ 0.

## Mapa de trabalho

[Escopo por recurso](FEATURE_MATRIX.md) · [Referências](COMPETITOR_ANALYSIS.md) · [Fases e critérios](DEVELOPMENT_ROADMAP.md) · [Arquitetura](ARCHITECTURE.md) · [Decisões](DECISIONS.md) · [Segurança](SECURITY_AUDIT.md) · [Privacidade](LGPD_CHECKLIST.md) · [Integrações](INTEGRATION_STATUS.md) · [Estoque](INVENTORY_ARCHITECTURE.md) · [Pagamentos](PAYMENT_AUDIT.md) · [Afiliados](AFFILIATE_SYSTEM.md) · [Defeitos](BUG_REPORT.md) · [Comandos e testes](TEST_REPORT.md) · [Desempenho](PERFORMANCE_REPORT.md) · [Lançamento](PRODUCTION_READINESS.md) · [Implantação](DEPLOYMENT_GUIDE.md).

Executar `npm.cmd test` na raiz, `npm.cmd --prefix apps/api run typecheck`, repetir typecheck para ilook e entregador e executar `npm.cmd --prefix apps/painel run build`. Manter as evidências de homologação anteriores em [controle da missão](ILOOK_MASTER_CHECKLIST.md).
