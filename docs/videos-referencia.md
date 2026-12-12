# Vídeos de referência e o que entrou no Ilook

| Vídeo | O que mostra | Onde está no Ilook |
|---|---|---|
| 1 — https://youtu.be/hAfamSj8qKE | Cadastro da loja em etapas | App › Criar conta › **Quero ser lojista**: CNPJ ou CPF (aceita o CNPJ novo com letras), endereço com CEP automático, responsável, dados da loja, plano, recebimento no mesmo titular, revisão e “em análise”. As mesmas regras valem no servidor. |
| 2 — https://youtu.be/oakT4dtS8o8 | Repasse e financeiro da loja | App › Minha loja › Financeiro: em garantia, a receber, recebido e cada repasse. O admin registra os repasses pagos. |
| 3 — https://youtu.be/9IyObtSesgg | Entrega sob demanda (avulsa) | Só no painel web com dados fictícios. Volta quando o app do entregador existir. |
| 4 — https://youtu.be/j0oCNJGVSqg | Rotina do entregador | Rascunho guardado em `_adiado/ilook-entregador` (o app do entregador será um projeto separado, ligado ao Ilook depois). |
| 5 — https://youtu.be/d87_uiWf4OY | Primeiro pedido teste no gestor do iFood | App › Minha loja › **Pedido teste**: conferir o estoque, receber um pedido marcado “PEDIDO TESTE — NÃO ENTREGAR”, ver itens, taxa e total simbólico, aceitar, separar, marcar pronto e despachar. Só depois disso a loja pode abrir. Também: pausar e ativar produtos. |

O chamado do entregador com “sinal maior” (a oferta sobe se ninguém aceita) continua pronto em
`packages/shared/src/pedido/despacho.ts`, para quando o app do entregador for criado.
