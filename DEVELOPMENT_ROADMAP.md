# Aprovação por fase

**V3 • próximo marco.** Confirmar as credenciais Google, implantar a revisão autorizada em staging com backup, repetir o ciclo financeiro no sandbox e comprovar o estoque com uma loja parceira. Os recursos de expansão seguem condicionados aos [critérios de aceite](HOMOLOGACAO_V3.md).

O estado descreve o gate do V2, mesmo quando já existe parte da implementação. Toda alteração exige teste, impacto nas permissões, rollback, logs sem dados pessoais e reavaliação do gate.

| Fase | Decisão inicial | Entrega exigida para avançar |
|---|---|---|
| 0 Auditoria | Aceita para engenharia local | Cópia conferida, testes, builds, dependências, riscos e pesquisa documentados. Levantamento comercial em aberto |
| 1 Fundação | Não aprovada | Revogação, restauração, MFA e papéis. Validar Google ou documentar impedimento, recuperar/verificar e-mail |
| 2 Connect | Não aprovada | Ensaiar 10 mil itens, repetição, grade/filial, venda concorrente e autorização ERP. Separar teste simples de SKU por opção |
| 3 Operação | Não aprovada | Checkout real de teste, reversão, conciliação e logística com provedores |
| 4 Piloto | Bloqueada | Jornada de cadastro a reembolso. Medir tempo de cadastro, importação, falhas por lote, divergências, cancelamentos, conversão, custos e satisfação com amostra e período. Piloto externo só após autorização |
| 5 Business | Dependente de 4 | Definir planos e margem. Indicadores por loja com fórmulas, autorização e exportação. CRM apenas com finalidade válida |
| 6 Creators | Dependente de 4 e 5 | Validar regras comerciais, disputa, revisão e repasse legal. Lives adiadas |
| 7 IA e Shopping | Expansão dependente do núcleo | Validar busca com acervo local autorizado, custo por consulta, privacidade, tamanhos e devoluções |
| 8 Escala | Não aprovada | Infraestrutura, testes em aparelhos, acessibilidade, alertas, restauração, cenários de volume e operação de suporte |

Sem prazo comercial presumido. Ensaios independentes e correções de segurança podem anteceder aprovação de outra fase. Atualizar PROJECT_STATUS a cada ciclo.
