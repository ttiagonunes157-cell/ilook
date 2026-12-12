# Segurança do Ilook

Este documento diz **como os dados e o servidor estão protegidos** e **quais ataques foram tentados de propósito**
(numa cópia local, com o Mercado Pago fictício) e qual foi o resultado. Cada ataque virou um teste automático em
`apps/api/test/seguranca.test.ts`: se alguma mudança futura reabrir uma brecha, o teste quebra.

## Rodada de ataques (10/12/2026)

Na primeira rodada, **14 dos 18 testes falharam** (ataques que passavam ou proteções que faltavam). Depois das
correções e de uma segunda rodada com ataques simultâneos, **os 22 testes passam**.

| Ataque | Antes | Agora |
| --- | --- | --- |
| Força bruta no login trocando o IP pelo cabeçalho `X-Forwarded-For` | **passava** (o servidor confiava no IP informado) | barrado: o IP vem da conexão ou só dos proxies da hospedagem |
| Força bruta contra uma conta, de muitos IPs | **passava** | a conta trava 15 min depois de 10 senhas erradas |
| Cadastro em massa (contas falsas) | **passava** | 10 cadastros por hora por IP |
| Senha gigante e campos com tipo trocado no login | **passava** (resposta errada) | recusado (senha de 8 a 128 caracteres) |
| Token falso, malformado, vencido ou de sessão encerrada | barrado | barrado |
| Cliente ver ou cancelar pedido de outro; loja mexer em pedido ou produto de outra; não-admin no admin | barrado | barrado |
| "Pagar" ou "entregar" pedido dos outros pelas rotas de teste (abertas pelo túnel) | **passava** | exige login do dono do pedido ou da loja |
| Mandar `admin`, `situacao`, mensalidade ou dono no corpo | barrado | barrado |
| Poluição de protótipo pelo JSON (`__proto__`) | barrado | barrado |
| Injeção de SQL e tipos trocados na busca, nas listas e no pedido | **erro 500** com parâmetro repetido | sem erro (consultas com parâmetros; repetidos são ignorados) |
| Corpo gigante | barrado | barrado |
| Webhook forjado (sem assinatura, segredo errado, id fora da URL assinada) | **passava** com id só no corpo | só vale o id da URL assinada |
| Adivinhar o código de entrega (4 números) | **passava** (sem limite) | trava depois de 5 erros |
| 50 palpites do código ao mesmo tempo | — | no máximo 5 conferidos (reserva atômica) |
| Foto que é página HTML ou SVG com código | barrado | barrado; e fotos saem com `sandbox` e `nosniff` |
| Cabeçalhos de segurança | **faltavam** | `nosniff`, `DENY`, CSP, `no-referrer`, `no-store`, HSTS em produção |
| CORS de site estranho em produção | barrado | barrado |
| Dados pessoais legíveis num vazamento do banco | **legíveis** | cifrados (ver abaixo) |
| Mesmo aviso de pagamento várias vezes ao mesmo tempo | barrado | barrado |
| Aceitar, recusar e cancelar o mesmo pedido ao mesmo tempo | barrado | barrado (pedido travado na transação) |
| JSON muito aninhado, textos gigantes, preço negativo ou absurdo | barrado | barrado |

## Como os dados estão protegidos

**No banco (criptografia de campo, AES-256-GCM):**
- **Cifrados:** CPF, celular e data de nascimento das pessoas, documento da loja (CPF ou CNPJ), chave Pix e dados
  bancários da loja, endereço de entrega dos pedidos e código de entrega.
  Quem rouba uma cópia do banco vê só `v1.…` sem sentido.
- **CPF e documento únicos sem ficar legíveis:** índice cego (HMAC-SHA256), para continuar barrando cadastro repetido.
- **Senhas:** scrypt com sal (custo 2^15), nunca a senha. Senhas antigas são reforçadas no próximo login.
- **Sessões:** o banco guarda só o hash do token. Vencem em 30 dias; sair apaga a sessão.
- **Dados que ficam legíveis** (precisam ser buscados ou são públicos): nome, e-mail (login), nome e endereço da loja,
  produtos e valores.
- **Chave mestra** (`CHAVE_DADOS`): fica fora do banco. Em produção, na variável secreta da hospedagem. No computador
  de desenvolvimento, em `apps/api/.dados-locais/chave-dados.txt`, criada sozinha.
  **Perder a chave = perder os dados cifrados.** Guarde uma cópia num cofre de senhas.
- **Conexão com o banco:** TLS **conferindo o certificado** do servidor do banco (antes não conferia).
  Para hospedagem com certificado próprio: `DATABASE_CA_CERT`.

**No servidor:**
- Limites: login (10 por IP a cada 15 min), conta (10 erros em 15 min), cadastro (10 por IP por hora),
  pedidos (30 por conta a cada 10 min), aviso de repasse (120 por IP por minuto).
  Ficam na memória: com mais de uma instância, cada uma conta as suas.
- IP real: só confia no IP passado pelos `PROXIES_CONFIAVEIS` da hospedagem (produção: 1 por padrão).
- Webhook do Mercado Pago: assinatura HMAC conferida em tempo constante, só o id da URL assinada, sem duplicar.
  A mensalidade também é confirmada consultando a API oficial do Mercado Pago.
- Preço, taxa e total sempre do banco; nunca do aparelho. Uma loja por pedido. Valor pago conferido antes de marcar pago.
- Rotas de teste (`/dev/*`) não existem em produção e exigem o dono mesmo em desenvolvimento.
- `/saude` em produção não conta detalhes internos.

**No app:** o login fica no cofre do aparelho (SecureStore). Na versão web, no armazenamento do navegador.

## O que depende de você (operação)

- [ ] Gerar `CHAVE_DADOS` só para produção (`node -e "console.log(crypto.randomBytes(32).toString('base64'))"`),
      colocar na hospedagem e guardar uma cópia num cofre de senhas. Nunca no Git nem no chat.
- [ ] Usuário do banco de produção **só com o necessário** (sem superusuário), backup automático **cifrado**.
- [ ] Renovar o token de teste do Mercado Pago (ele apareceu numa conversa).
- [ ] Ativar verificação em duas etapas nas contas do Mercado Pago, da hospedagem e do e-mail do negócio.

## O que ainda não existe

- Recuperação de senha por e-mail e troca de senha (ao fazer, encerrar as outras sessões).
- "Sair de todos os aparelhos".
- Registro de auditoria das ações do admin.
- Limites compartilhados entre várias instâncias (ex.: Redis), se um dia houver mais de uma.
