# Homologação e reversão · iLook

## Demonstração isolada

Em apps/api execute `npm run demo:verificar`. Com dependências da API e dos dois apps instaladas e FFmpeg atualizado no PATH, execute `npm run demo` e abra http://127.0.0.1:4351/apresentar. O processo compila as interfaces, sobe Fastify com PGlite em memória e dura até uma hora. Ctrl+C encerra. O endereço não deve ser exposto em túnel, rede pública ou Render. O modo --ensaio usa a porta 4356. Os processos usados nas capturas foram encerrados. Um novo processo recria tudo.

A demonstração usa cadastro e aprovação sintéticos, quatro ilustrações geradas localmente, dois vídeos se houver FFmpeg, agenda, localização da loja e campanha de 25 pontos. O botão de teste usa o cliente fictício e o fluxo de notificação assinado localmente. O painel /apresentar alterna cliente e loja. Os roteiros de gravação inicializam também admin e entregador em contextos privados distintos. Somente a demonstração tem /perfil local para essas contas. Bloqueia envio de vídeos arbitrários pelo proxy e não usa tokens de produção. Não usar dados pessoais. As gravações e os scripts de testes ficam fora da imagem Docker.

## Preparar a revisão no GitHub

1. Rever `git status -sb`, `git diff --stat`, `git diff --check` e novos arquivos. Branch missao/homologacao-divinopolis-20261214. Preservar o estado inicial, inclusive alterações anteriores à missão. Confirmar ausência de .env, provas, bancos locais, pastas .teste-mp, certificados e vídeos no índice. Incluir todos os quatro SQL e serviços dependentes no mesmo pacote.
2. Após revisão, preparar apenas os caminhos aprovados com `git add -p` e `git add -- <arquivos novos revisados>`. Revisar `git diff --cached --check` e `git diff --cached --stat`. O git add -p isoladamente não inclui arquivos novos. Não fazer push automático. Submeter a branch para revisão antes do merge. O Blueprint acompanha main com implantação automática desligada.
3. Executar typechecks de API, comprador, entregador e painel e suites Node. Rodar imagem a partir da raiz com `docker build -f apps/api/Dockerfile .` em ambiente com Docker. Validar FFmpeg atualizado, limites de CPU e memória. Repetir ensaios com PostgreSQL real e conexões independentes, inclusive duas compras, duas ofertas, reenvios, retomada após reinício e concorrência com tarefas internas.

## Mudanças e riscos

| SQL | Impacto | O que verificar |
|---|---|---|
| 018_reservas.sql | Agenda, estoque comprometido e visitas | Última peça, cancelamento, vencimento, expiração depois de reiniciar |
| 019_busca_visual.sql | Índice visual e reprocessamento | Fila, CPU, cardinalidade, cobertura e qualidade |
| 020_feed.sql | Vídeos, blobs, interações e vínculos | Espaço, memória, moderação, privacidade e HTTP 206 |
| 021_rewards.sql | Benefícios, movimentos, auditoria, controle de reversões e alterações em cupons e usos | Bloqueios, índices, conciliação de créditos, estornos e saldos |

As migrações rodam na partida, em ordem de nome, uma transação por arquivo, registradas por nome em migracoes. Uma falha posterior não desfaz arquivos já concluídos. Preservar CHAVE_DADOS estável inclusive na restauração. Verificar cifragem de legados, tempos de lock, integridade referencial e espaço. O código financeiro lê rewards_estornos mesmo com flags desligadas.

## Antes de qualquer implantação autorizada

- Nunca usar o banco comercial nem copiar clientes. Salvar SHA anterior, revisão do serviço, configuração e flags sem segredos. Fazer backup lógico cifrado com cliente PostgreSQL compatível, verificar restauração em base vazia separada, contar pedidos, reservas, estoque, repasses e movimentos. Se não houver recuperação verificada, não prosseguir.
- Render com um web service, PostgreSQL interno na mesma região, porta do provedor, NODE_ENV=staging, /pronto, TAXA_PAGAMENTO_ONLINE_BPS=0 só em staging, SAQUES_PIX_HABILITADOS=0, sem Payouts nem cashback. Provisionar no painel somente credenciais sandbox. Confirmar URLs HTTPS de retorno, segregadas do webhook. Manter CORS limitado às origens autorizadas. Log sem chaves, PIN, coordenadas, corpos, tokens ou dados de clientes.
- Manter ILOOK_RESERVAS, ILOOK_BUSCA_FOTO, ILOOK_FEED e ILOOK_REWARDS em 0 inicialmente. Após permissão e backup, implantar no staging a revisão aprovada. Validar `GET /pronto`, `GET /recursos`, consulta somente leitura `SELECT nome, aplicada_em FROM migracoes ORDER BY nome`, logs, sessão, isolamento, rejeição de evento sem assinatura e indisponibilidade de /dev. Testar cada flag em 1 isoladamente antes da combinação. Conferir callbacks do provedor pelo domínio público. Nunca enviar carga ao Render.
- Instrumentar falhas 5xx, p95, falta de memória, ocupação de disco, erros de transcodificação, filas, divergências financeiras, disputas e GPS desatualizado. Alertar operação com responsável de plantão. Plano gratuito pode suspender rotinas e expirar o banco. Validar política de backup e restauração antes de uso comercial.

## Rollback

Interromper novas operações em caso de perda, duplicidade, falha de migração, erro financeiro, exposição de dados ou instabilidade. Suspender entradas e trabalhadores, preservar evidências e reter eventos recebidos para conciliação. Não reenviar Pix nem apagar tabelas. Se houver reservas ou pontos, encerrar ou reconciliar antes de voltar a uma versão que ignora esses compromissos. Voltar à imagem anterior somente com esquema compatível e sem pendências. Caso contrário, restaurar o backup em outra base isolada, reconciliar as escritas e notificações posteriores por referência e idempotência, verificar totais e autorizar separadamente a troca da conexão. Repetir os testes de saúde e saldos antes de reabrir. Não executar SQL reverso improvisado.
