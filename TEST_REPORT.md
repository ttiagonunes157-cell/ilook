# Testes do ciclo V2 • 14/12/2026

**Atualização V3.** A linha de base de 134 testes foi preservada. As novas suítes, os limites dos ensaios de 10 mil e 50 mil códigos, os testes em sandbox e as pendências de dispositivo estão no [relatório V3](HOMOLOGACAO_V3.md).

Windows, Node 26.13.1, TSX e FFmpeg local no PATH. Expo em modo offline, sem leitura automática de .env. Testes da API usam Fastify.inject, PGlite descartável e dublês quando um provedor seria necessário. Os números abaixo são os totais do executor Node por suíte. Não somar a linha de base com a regressão.

| Evidência local em v2-evidencias | Resultado | Escopo |
|---|---|---|
| base.log | Aprovado. 24 shared, 101 API, 0 falhas e 0 pulos | Antes das alterações V2. TypeScript dos dois Expo e API, build Vite e exportações Android passaram |
| antes.txt, equipes-antes.txt | Reprovado antes das correções | TLS, cadastro excluído com sessão residual, saída global ausente, estoque desativado, contexto de equipe inconsistente. Relacionar ao BUG_REPORT |
| shared-final.log, api-final.log | Aprovado. 24 shared e 110 API, 0 falhas, 0 pulos e 0 cancelamentos | Inclui cadastro, senha, autorização, equipes, saídas, grade, duplicação de avisos, corrida em curso, consentimento e 2 testes de contrato Microvix. Nenhum acesso ao ERP |
| escala-final.txt | Aprovado | 10 mil códigos, repetição e atualização em uma loja de teste |
| restauracao.txt | Aprovado | Cópia fria de PGlite isolado, leitura cifrada, restrição única e 22 scripts sem reaplicação. Os dois testes de contrato no mesmo arquivo já estão na regressão |
| sessao-mobile.txt | Aprovado | Cliente compartilhado com fetch substituído. 401 obsoleto, rede indisponível, tentativa de login, requisições concorrentes, credencial da tarefa de localização e limpeza do token atual. Sem sensor real |
| painel-final.txt e typechecks | Aprovado | tsc sem emissão em api, ilook e entregador. Painel executa tsc e Vite |
| final-v2-ilook.txt e final-v2-entregador.txt | Aprovado | Expo export Android de ambos os projetos após a alteração final de sessão. Não comprova instalação nem integração nativa |
| Testes do painel nos provedores, troca de aparelho, leitor de tela, XLSX binário e ciclo de produção | Não executados neste ciclo | Ver pendências e limites abaixo |

## Reprodução com dependências instaladas

Executar na raiz, com ffmpeg disponível e os diretórios de exportação ainda inexistentes.

```powershell
npm.cmd test
npm.cmd --prefix apps/api run typecheck
npm.cmd --prefix apps/ilook run typecheck
npm.cmd --prefix apps/entregador run typecheck
npm.cmd --prefix apps/painel run build
.\node_modules\.bin\tsx.cmd --tsconfig apps/ilook/tsconfig.json --test scripts/sessao-mobile.test.ts
Push-Location apps/api
.\node_modules\.bin\tsx.cmd --test --test-concurrency=3 test/*.test.ts
.\node_modules\.bin\tsx.cmd --test test/catalogo-escala.ts
.\node_modules\.bin\tsx.cmd --test test/restauracao-local.ts
Pop-Location
$env:EXPO_NO_DOTENV='1'
$env:EXPO_OFFLINE='1'
$env:CI='1'
foreach ($app in 'ilook','entregador') {
  Push-Location "apps/$app"
  .\node_modules\.bin\expo.cmd export --platform android --max-workers 1 --output-dir "$env:TEMP/ilook-v2-$app"
  Pop-Location
}
git diff --check
```

Para a regressão, shared foi chamado diretamente por tsx --test packages/shared/test/*.test.ts e a API usou concorrência 3 para reduzir o pico de memória. As saídas da missão foram gravadas fora do repositório.

## Aceitação ainda aberta

- Bloqueado. Google, vinculação e revogação federada, ERP sandbox, cartão interativo, pagamentos em múltiplas lojas, split, subpedidos, mensalidade completa, webhooks após atualização do Render, Maps, Play e envio nacional de teste.
- Não executado. Recuperação por e-mail, permissões de novos papéis, cenários de afiliados, IA generativa, venda física concorrente, restauração do PostgreSQL remoto, 50 mil SKUs, UI em dispositivos de entrada e rede lenta.
- Ensaio manual pendente. Abrir dois dispositivos e o painel. Sair de todos com senha errada e depois correta. Confirmar acesso do outro usuário, encerramento dos dois aparelhos no próximo acesso protegido e ausência de novas posições ou push. Repetir com corrida em curso e confirmar 409 sem perda de estado.
- Conferir na interface do painel a prévia com o modelo oficial, G zerado, dois códigos com nomes iguais e estoque sem quantidades. Validar que falha de lote preserva reserva. Simular expiração em PostgreSQL real antes de liberar a loja piloto.
