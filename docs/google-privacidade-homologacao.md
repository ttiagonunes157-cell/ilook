# Login Google do iLook • revisão para o piloto

**Minuta de trabalho, sem publicação.** O modelo de política em `packages/shared/src/termos.ts` descreve o uso do Google para mapas. O login e a recuperação com Google precisam de uma descrição própria. Não substituir os aceites existentes sem aprovar e versionar o texto.

## Texto proposto para o usuário

Você pode entrar no iLook com e-mail e senha. Se preferir usar o Google, entre primeiro no iLook e vincule as contas pelo seu perfil. Para confirmar o vínculo, informe sua senha do iLook e escolha a Conta Google que usa o mesmo e-mail.

Quando você solicita essa opção, o Google envia ao iLook uma confirmação digital de identidade. Conferimos o identificador da conta, se o e-mail foi verificado e se a confirmação foi emitida para o iLook e para o acesso que você iniciou. O iLook mantém uma representação do identificador em forma de hash, vinculada ao seu cadastro. Não recebemos sua senha do Google.

Usamos a confirmação para vincular sua conta, iniciar uma sessão ou redefinir sua senha do iLook. Ao redefinir a senha pelo Google, as sessões anteriores do iLook são encerradas no servidor e os registros de notificações dos dispositivos são removidos. Um aparelho sem internet pode precisar se reconectar para reconhecer a mudança.

O vínculo fica registrado enquanto existir a conta do iLook, salvo se for removido antes. Quando você exclui a conta, o iLook apaga esse vínculo e invalida o acesso anterior. Excluir o cadastro do iLook não exclui sua Conta Google. Para consultar as conexões com serviços de terceiros, acesse a [área de conexões do Google](https://myaccount.google.com/connections).

## Conferências antes de disponibilizar o login

- Revisar a minuta com a pessoa responsável pela privacidade. Identificar o controlador, os meios de contato, as finalidades, os prestadores envolvidos, os prazos de retenção em backups e o canal para desvinculação ou exercício de direitos. Não afirmar que há um botão de desvinculação até testar esse fluxo.
- Conferir em navegador e Android quais campos o provedor efetivamente devolve. A API do iLook usa o identificador e o e-mail verificado. Verificar também o tratamento de nome e imagem pela biblioteca cliente. Revisar acesso, compartilhamento, proteção e eliminação em todos os componentes, incluindo registros de infraestrutura. Manter tokens fora das evidências.
- O desafio do servidor tem validade de cinco minutos. As linhas vencidas são removidas na emissão de novos desafios. O tempo de validade não equivale ao prazo máximo de armazenamento.
- A recuperação com Google requer vínculo anterior e não atende uma conta sem vínculo. A vinculação e o login Google não são permitidos para administradores. Rever o procedimento de recuperação caso a pessoa troque de e-mail ou perca o acesso ao Google.
- Após aprovação do conteúdo, atualizar a versão de privacidade, revisar o aviso no momento de usar a opção Google e testar os novos aceites no comprador, no entregador e no painel. Publicar em URL HTTPS de domínio autorizado e conferir a URL no Google Auth Platform antes da disponibilização pública. Manter a declaração da Play consistente com os testes.
- A [Política de Dados do Usuário dos Serviços de API do Google](https://developers.google.com/terms/api-services-user-data-policy) descreve o dever de transparência e os requisitos de divulgação. A [orientação de validação de identidade](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token?hl=pt-br) é a referência técnica para conferir o token no servidor.

## Rastreabilidade

O código revisado fica em `apps/api/src/servicos/google.ts`, `apps/api/src/servicos/contas.ts`, `apps/api/src/banco/migracoes/022_google.sql` e `apps/ilook/src/componentes/IdentidadeGoogle.tsx`. A minuta não constitui parecer jurídico, configuração de URL pública ou prova de autenticação real.
