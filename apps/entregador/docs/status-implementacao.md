# iLook Entregador — status de implementação

Atualizado em 12 de dezembro de 2026. Os percentuais estimam o código implementado em relação ao escopo pedido; não significam que a operação esteja pronta para produção.

## Resumo

O fluxo logístico principal está implementado no backend e nos apps, com ofertas, aceite exclusivo, códigos OTP, acompanhamento, confirmação de entrega, crédito de carteira, notificações e revisão administrativa. A operação continua **não pronta para produção**: não houve build Android nativo, teste físico, habilitação de Payouts ou configuração de credenciais externas.

## Funcionalidades implementadas

- App Expo independente do entregador, integrado à mesma API e ao marketplace.
- Cadastro por etapas, exigência de 18 anos, documentos cifrados e revisão humana; interface administrativa para aprovar, reprovar ou pedir correções.
- Disponibilidade, busca periódica de ofertas no backend, aceite concorrente protegido e bloqueio por cidade, área, modalidade, horário e capacidade operacional.
- Códigos de retirada e entrega com HMAC, prazo, uso único, limite de tentativas, bloqueio, renovação autorizada e auditoria. Exceções exigem administrador e justificativa.
- Rastreamento com consentimento registrado, envio autenticado e encerramento quando o entregador fica offline ou conclui. Em uma corrida, o entregador pode parar o compartilhamento e ainda concluir por OTP; o cliente deixa de ver a posição.
- Mapa nativo e rotas com distância/ETA calculadas a partir de coordenadas reais, atualização na tela ativa e botão de navegação externa. A API escolhe perfil de rota conforme o transporte.
- Inbox e pipeline Expo de notificações, tokens por dispositivo, remoção de tokens inválidos, deduplicação, dados para navegação e consulta de ofertas como mecanismo independente de push.
- Carteira e reserva de saque calculadas no servidor, estados de Payout e conciliação simulada. Saques reais seguem fechados por padrão.
- Fila administrativa de ocorrências, revisão de entregas e configuração operacional de cidades com área circular, capacidade, transporte, horários e referência de revisão externa.
- Integração de frete nacional com Melhor Envio já existente; sem compra de etiqueta real nesta etapa.
- Adaptador de identidade manual para futura troca por fornecedor. Nenhum documento é aprovado por uma validação automática inexistente.
- Configuração EAS nos dois apps com perfis development (dev client APK), preview (APK interno) e production (AAB/store); IDs Android exclusivos, ícones/adaptive icons e splash screen próprios.
- Dependências do SDK Expo 58 alinhadas às versões recomendadas, com `expo-font`, `expo-asset` e `expo-splash-screen`; `expo-doctor` passou 20/20 nos dois apps.
- Override de segurança restrito a `@expo/fingerprint` fixa `minimatch@11.0.12`; a árvore continua compatível com a exportação CommonJS usada pelo fingerprint.
- Builds EAS agora recusam `EXPO_PUBLIC_API_URL` ausente, localhost ou sem HTTPS. Sem a chave Android de mapas, a tela mostra aviso de configuração em vez de apresentar um mapa como funcional.

## Cobertura estimada

| Módulo | Código implementado | O que falta antes de uso operacional |
|---|---:|---|
| App independente e API | 90% | Login EAS, projetos vinculados, builds assinados e testes Android/iOS físicos |
| Cadastro e análise de identidade | 70% | Contratar/conectar verificador, OTP de contato e validar requisitos locais por modalidade |
| Ofertas e fluxo da entrega | 85% | Homologação em aparelhos, suporte operacional e cenários de devolução/contingência |
| Rastreamento em segundo plano | 75% | Testar em Android real com tela apagada, economia de bateria, GPS/rede intermitentes |
| Mapas e rotas | 70% | Chaves restritas, build nativo e validação de custos, cobertura e ETA em campo |
| OTP e exceções | 85% | Teste físico e calibração de limites com operação real controlada |
| Carteira | 80% | Conciliação, monitoramento e revisão financeira em ambiente de produção |
| Saques Pix | 55% | Aprovação do produto Payouts, credenciais próprias, homologação ponta a ponta e revisão financeira |
| Push e histórico | 80% | EAS, credenciais FCM/APNs e teste de entrega com app aberto/fechado em aparelhos |
| Painel e operação por cidade | 75% | Regras de cobertura poligonal, feriados, perfis de operador e validação legal local |
| Segurança e privacidade | 75% | Política de retenção, revisão LGPD/jurídica, pentest e avaliação de infraestrutura publicada |
| Prontidão para produção | 40% | Resolver dependências externas, gerar builds, testar dispositivos e conduzir piloto controlado |

## Integrações e credenciais pendentes

- **EAS/Expo:** o CLI via `npx eas-cli` funciona, mas `whoami` confirmou que a conta não está autenticada. Próximo passo manual: no terminal, execute `npx eas-cli@latest login` e conclua o login no navegador. Não envie token/senha pelo chat. Ainda não há `EXPO_PUBLIC_EAS_PROJECT_ID` nem projetos vinculados; após o login, inicializar cada app separadamente para o EAS gerar/vincular IDs e configurar a assinatura gerenciada.
- **API dos builds:** criar a variável `EXPO_PUBLIC_API_URL` nos ambientes EAS `development`, `preview` e `production`; cada ambiente deve apontar para a API HTTPS correspondente. O app usa localhost somente no desenvolvimento local. O config bloqueia builds EAS sem URL HTTPS pública.
- **Mapas:** configurar chave Android do Google Maps restrita ao pacote/assinatura, cotas e faturamento. As chaves não estão presentes na configuração exportada. Comparação e fontes oficiais em [pesquisa-mapas-e-identidade.md](./pesquisa-mapas-e-identidade.md).
- **Push:** configurar credenciais FCM/APNs pelo EAS e validar recebimento com o app instalado.
- **Mercado Pago Payouts:** habilitar o produto e usar credenciais/assinatura específicas no backend. Um Access Token comum não libera repasses. Até aprovação e homologação, nenhuma transferência real deve ser enviada.
- **Identidade:** contratar SERPRO Datavalid ou idwall (ou outro fornecedor revisado), definir contrato, consentimento, base legal, retenção e processo manual de contingência.
- **Operação local:** cadastrar cada cidade somente após revisão por responsável jurídico/técnico; o campo de revisão no admin registra declaração e não equivale a parecer do iLook.
- **Infraestrutura/privacidade:** API HTTPS, PostgreSQL gerenciado, backups testados, observabilidade, gestão de segredos, prazos de retenção e atendimento aos direitos dos titulares.
- **Melhor Envio:** OAuth e homologação da conta operacional antes de compra controlada de etiqueta.

Não solicitar nem armazenar tokens financeiros no cliente. Segredos devem ficar no ambiente de servidor e não devem ser compartilhados no chat.

## Builds e testes em dispositivos

- Exportação web do app comprador: concluída após atualização de dependências e configuração.
- Exportação web do app Entregador: concluída após atualização de dependências e configuração.
- Expo config e perfis EAS dos dois apps validados; `expo-doctor`: 20/20 em cada app.
- Build nativo APK de desenvolvimento/preview: **não gerado**. O CLI respondeu `Not logged in`; ainda faltam login, projetos/IDs EAS, API HTTPS de homologação e chave Android Maps. O build em nuvem não depende de Java, Android SDK ou ADB locais; ADB é opcional para depuração/instalação via cabo, enquanto o APK pode ser baixado diretamente no celular.
- Teste físico Android/iOS: **não realizado**. Exportação web não valida permissões de localização, push, mapas nativos ou processos em segundo plano.
- Compra, cobrança, saque, transferência Pix ou entrega real: **não realizados**. Os testes usam banco e provedores simulados.

## Verificações automatizadas realizadas

- API e compartilhados: `npm test` na raiz — **86 testes aprovados, 0 falhas** (62 API + 24 compartilhados; inclui segurança, OTP, operação por cidade, entrega, carteira e Payouts simulados).
- `npm run typecheck` em `apps/api`, `apps/ilook` e `apps/entregador`: todos aprovados.
- `npx expo export --platform web` em comprador e Entregador: ambos concluídos após atualizar dependências.
- Os testes de segurança cobrem, entre outros casos, assinaturas de webhook, controle de acesso, força bruta, tentativas simultâneas de OTP e concorrência de alterações.
- `npm audit` em root, API e nos dois apps: **0 vulnerabilidades reportadas**.
- `npm ls minimatch` nos apps: `@expo/fingerprint@0.22.0` resolve `minimatch@11.0.12` pelo override; os advisories anteriores foram reavaliados e corrigidos sem trocar o Expo SDK 58.

## Riscos e limites conhecidos

- A auditoria registrada é estática; não substitui pentest, revisão jurídica, revisão de implantação ou teste físico.
- O override de `minimatch@11.0.12` precisa permanecer limitado à cadeia do `@expo/fingerprint`; reexecutar `npm audit` e builds em cada atualização do SDK/Expo CLI.
- A validação de posição reduz abuso casual, mas não impede falsificação num aparelho comprometido. Fabricantes Android podem encerrar tarefas de localização em segundo plano.
- A cobertura operacional usa círculo por cidade, não polígonos, e ainda depende de revisão profissional externa antes de ativar qualquer município.
- Há trilha de auditoria e localização operacional mínima, mas não existe expurgo automático configurado para documentos, pedidos, inbox, tentativas OTP e registros financeiros. Definir retenção e descarte com o responsável de privacidade.
- Payouts, push e mapas dependem de habilitação, credenciais e builds externos; seu código não equivale a homologação do provedor.

Veja também [auditoria-seguranca-logistica.md](./auditoria-seguranca-logistica.md), [pesquisa-mapas-e-identidade.md](./pesquisa-mapas-e-identidade.md) e [pesquisa-cadastro-entregadores.md](./pesquisa-cadastro-entregadores.md).
