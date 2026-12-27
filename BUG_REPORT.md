# Defeitos e regressões do V2

**Atualização V3.** O Pix recusado já tem regressão para liberação única de saldo, aprovação tardia e confirmação anterior à falha de rede. Os defeitos de proteção da grade e as limitações externas estão detalhados no [relatório V3](HOMOLOGACAO_V3.md).

Cenários sintéticos em PGlite. Logs antes.txt, equipes-antes.txt e api-final.log em v2-evidencias. O teste de sessão residual cria propositalmente um estado inconsistente. Não há indicação de que tenha ocorrido em conta real.

| ID | Prioridade e reprodução | Causa e correção | Verificação |
|---|---|---|---|
| V2-01 | P1. Alterar só preço retirava o controle de saldo | Padrões da planilha e UPDATE substituíam campos omitidos. Preservar quantidade, opção e disponibilidade controlada. Recusar saldo agregado sobre grade existente | fundacao-v2.test, antes false em vez de true |
| V2-02 | P1. Sessão residual de conta marcada excluída recebia 200 em /eu | Faltava conferir a exclusão na leitura. Exigir conta ativa e serializar emissão com a conta | fundacao-v2.test, antes 200 em vez de 401 |
| V2-03 | P1. Na loja A o colaborador de pedidos conseguia consultar catálogo privado da loja B onde tinha outro papel | A seleção filtrava permissões antes da loja. Centralizar seleção e conferir permissão só na loja ativa | fundacao-v2.test, antes 200 em vez de 403. Não foi demonstrado acesso a uma loja sem vínculo |
| V2-04 | P1. Modelo CSV com tamanho zero divergia do mapa enviado à API. SKUs distintos com mesmo nome e preço podiam se fundir | Separar por código e enviar opções esgotadas no mapa completo, mantendo prévia. Recusar duplicidade de opção e quantidade inválida | Modelo carregado duas vezes e preço atualizado por texto do Excel |
| V2-05 | P1 de configuração. Produção permitia exceção TLS | Validar configurações de TLS e forçar verificação em produção | Verificação local de opções inseguras, sem provedor remoto |
| V2-06 | Lacuna funcional. Rota de saída global devolvia 404 | Introduzir ação com senha e transação por conta nas duas interfaces | Sem login, senha errada, dois tokens, push, conta vizinha, entregador livre e em rota |

Pendências de lançamento incluem autenticação privilegiada, cancelamento sem estado final verificado, conciliação do cartão e da recorrência, limites de privacidade e restauração externa. Manter em homologação. As nove correções históricas e limitações visuais do ciclo anterior estão no pacote local ILOOK_LAUNCH_READY, sem somá-las a estes resultados.
