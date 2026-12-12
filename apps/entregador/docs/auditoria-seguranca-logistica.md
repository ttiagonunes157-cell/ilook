# Auditoria de segurança — Entregador e logística

Revisão estática em 12 de dezembro de 2026. Confirma controles visíveis no código; não equivale a pentest, auditoria jurídica, avaliação de infraestrutura ou validação de uma implantação publicada.

## Controles conferidos

| Área | Controle presente | Limite / trabalho pendente |
|---|---|---|
| Sessão e acesso | API exige sessão autenticada e verifica papel/posse por rota. Telas administrativas pedem conta admin. Dados de outro entregador são buscados pelo usuário de sessão. | Testar configuração de proxy/HTTPS, rotação/revogação e monitoramento no ambiente publicado. |
| CPF, contato e pagamento | Cofre AES-256-GCM com IV aleatório; índices de unicidade HMAC; chaves derivadas por HKDF da chave mestra externa. Chave Pix e documentos de entregador são cifrados no banco. | Gerir rotação e backup seguro da chave mestra. Perder a chave impede decifrar os dados. |
| OTP | PINs têm janela de validade, HMAC cego para comparação, limite de tentativas, bloqueio temporário, trilha de eventos e consumo atômico com a transição do pedido. O app autorizado pode visualizar o código; entregador não recebe o código no DTO. | Ainda são códigos numéricos curtos; limites e rate limiting no servidor são essenciais. Não compartilhar o PIN por push. |
| Localização | Consentimento fica registrado por usuário/versão; app pergunta antes de ficar online; localização só é enviada disponível ou em corrida; oferta exige posição real recente; não guarda trilha de coordenadas; encerra sessão e apaga a última posição na entrega/offline. | Retenção legal do registro de consentimento deve ser revisada. Android varia por fabricante e pode encerrar tarefas em segundo plano. Validação de localização simulada não é antifraude forte contra aparelho comprometido. |
| Financeiro | Ledger do entregador é calculado no backend. Saques reservam saldo em transação. Payouts reais ficam desativados fora da configuração de produção e são testados por provedor falso. Webhook é reconciliado por consulta ao provedor. | Homologar com conta e chaves específicas, revisar segregação de funções, alertas e reconciliação financeira antes de habilitar. Nenhum Pix real foi enviado nos testes. |
| Eventos e notificações | Notificações são deduplicadas por evento e usuário, ficam no inbox, token inválido é removido e conteúdo evita endereço completo do cliente. | Configurar Expo/EAS, FCM/APNs, credencial de acesso e política de retenção/expurgo do inbox em produção. |
| Identidade | Cadastro exige 18 anos e documentos pendentes de revisão humana; operações administrativas são auditadas. Adapter de fornecedor não aprova automaticamente. | Biometria/CPF via SERPRO ou idwall depende de contrato, consentimento específico, base legal, homologação e retenção definida. |
| Entrega fora do fluxo | Conclusão manual exige admin, entrega no destino/ocorrência, justificativa e trilha de auditoria. | Operação deve revisar comprovantes e restringir acesso ao painel; MFA não está implementado neste projeto. |

## Dados e retenção

As imagens de documentos são cifradas no banco e expostas apenas pela rota administrativa autenticada para revisão. Não há política automatizada de expurgo de imagens, pedidos, notificações, auditoria financeira ou eventos OTP neste momento. Definir prazos por categoria, base legal, acesso a solicitações de titulares, rotina de descarte verificável e plano de resposta a incidentes com o responsável de privacidade antes de abrir operação pública. A localização guarda somente o último ponto operacional e é apagada quando o entregador fica offline ou conclui a corrida; não se deve ativar histórico de trilha sem nova avaliação de finalidade e retenção.

## Itens necessários antes de operação controlada

1. HTTPS e PostgreSQL gerenciado, backups cifrados com teste de restauração, gestão de segredos e acesso mínimo.
2. EAS project ID, builds nativos, chaves Maps restritas e credenciais FCM/APNs.
3. Política de retenção aprovada e avisos de privacidade revisados.
4. Homologação de Payouts e revisão de dupla checagem/alertas sem realizar transferência durante desenvolvimento.
5. Revisão jurídica por cidade/modalidade, e checklist de documentação do entregador.
6. Testes físicos Android com tela apagada, economia de bateria, perda de rede/GPS, notificação fechada, login expirado e volta de sessão.


## Auditoria de dependências npm

Consulta completa `npm audit` em 12 de dezembro de 2026, após a correção:

- Root, `apps/api`, `apps/ilook` e `apps/entregador`: **0 vulnerabilidades reportadas**.
- A cadeia afetada era Expo → `@expo/fingerprint@0.22.0` → `minimatch`. O fingerprint declarava `minimatch: ^10.2.6`, que exclui a versão 11 corrigida; o pacote é usado pelo processo de fingerprint/CLI e não foi identificado dentro do bundle JavaScript dos apps entregues.
- Os advisories consultados incluem amplificação de padrões glob (fix inicial 11.0.1) e divergência em `minimatch.escape()` (fix 11.0.8) ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)), problemas de cache em versões posteriores (fixes 11.0.10 e 11.0.12) ([GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w), [GHSA-2mvf-44v5-7m6v](https://github.com/advisories/GHSA-2mvf-44v5-7m6v), [GHSA-49wm-jrhm-7jr8](https://github.com/advisories/GHSA-49wm-jrhm-7jr8)). O release [11.0.12](https://github.com/isaacs/minimatch/releases/tag/v11.0.12) foi usado para ficar além dos intervalos afetados conhecidos na data desta consulta.
- Override restrito a `@expo/fingerprint` força `minimatch@11.0.12`; o pacote fornece caminho CommonJS para `require()`, exige Node 20 ou 22+, e a API específica usada pelo fingerprint (construtor `Minimatch`, `match`, `pattern`, `negate`) foi preservada.
- O override sai da faixa semver declarada pelo Expo. A validação automatizada passou (`expo-doctor` 20/20 por app, exportações web, typechecks e testes), mas a compilação EAS real ainda depende de login/projeto vinculados. Revalidar após cada atualização Expo antes de publicar.

Não foi aplicado `npm audit fix --force` nem downgrade de SDK. A remediação fica verificável nos lockfiles e em `npm ls minimatch` dos dois apps.
