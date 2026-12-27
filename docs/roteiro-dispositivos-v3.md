# iLook V3 em dois celulares e no navegador

**Situação em 20/12/2026** — Roteiro pendente de execução. Os perfis preview geram APK. As exportações Metro servem para verificar o empacotamento do código e não podem ser instaladas como APK.

## Antes de instalar

1. Definir um responsável pelo teste e um por registrar resultados. Obter consentimento de quem vai fornecer localização no trajeto. Usar contas de teste e dados sintéticos. Evitar residência, dados bancários, documentos, fotos de pessoas e trajetos privados.
2. Usar a API de staging com migrações aplicadas. Executar `node scripts/verificar-staging.mjs` na raiz. Conferir os cinco resultados, as opções do Google e os recursos pretendidos. Interromper se houver URL de produção, transferência habilitada, dados de clientes ou conta financeira real.
3. Registrar a revisão Git e o identificador de cada build. Usar Android A para comprador e B para entregador. Instalar o comprador também em B para a verificação de sessões. Comparar o SHA-1 da assinatura efetiva com o cadastro no Google. Testar os painéis em perfis separados do navegador. Usar ambiente com HTTPS ou origem local autorizada pelo OAuth e pelo CORS.
4. Começar com duas lojas de teste distintas, uma peça com estoque unitário em cada uma, uma grade P/M/G e uma reserva. Verificar as chaves de recurso e a disponibilidade dos entregadores. Saques e repasses financeiros ficam desligados.

## Sequência e critérios de aceite

| Ensaio | Ação | Resultado a conferir |
|---|---|---|
| Instalação | Instalar, iniciar a frio três vezes, trocar orientação e aumentar a fonte | Aplicativo correto, navegação disponível, sem tela em branco, sobreposição ou encerramento |
| Cadastro e login | Criar conta de teste, entrar com senha e tentar usar Google sem vínculo | Nenhuma associação automática por coincidência de e-mail |
| Vínculo | Pelo perfil, confirmar a senha e usar o mesmo e-mail Google. Repetir com e-mail diferente e cancelar o seletor | Só a identidade compatível se vincula. Cancelamento mantém a sessão original |
| Duas sessões | Entrar pelo Google no navegador e em B. Deixar A em segundo plano, redefinir a senha com Google e voltar a A | Dispositivos antigos perdem acesso na próxima comunicação. A senha antiga deixa de funcionar. Login com a nova senha funciona |
| Modo avião | Deixar B offline, encerrar todas as sessões em A, reconectar B e trocar de conta | Nenhum dado da conta anterior após a validação remota. Rede indisponível não equivale a senha incorreta |
| Papéis | Abrir os painéis como loja A, loja B e administrador. Tentar conciliação com lojista e comprador | Cada loja vê somente seus pedidos. Somente o administrador consulta a conciliação |
| Câmera e foto | Negar câmera, liberar e fotografar camiseta, calçado, calça, vestido e bolsa com luz e fundo variados | Negativa recuperável, sem envio sem consentimento. Para cada categoria registrar acerto nos três primeiros e erros. Guardar as contagens por categoria |
| Vídeo | Rolar por 20 vídeos, alternar apps, ativar economia de dados e perder rede | Vídeo fora de foco para, som não duplica, retorno e falha de rede são recuperáveis. Anotar uso de dados e memória |
| Catálogo | Abrir a planilha no painel, conferir mapeamento, preço, tamanho e cor. Reimportar o mesmo lote | Sem duplicação. Omissões preservam dados. Uma grade incompleta exige correção. Saldo em pedido ativo não é sobrescrito |
| Última peça | Tentar comprar a mesma variação nos dois aparelhos ao mesmo tempo. Repetir com uma reserva e uma tentativa de retirada presencial | No máximo uma unidade comprometida. Expiração e cancelamento liberam uma única vez. Conferir também no caixa físico quando houver ERP autorizado |
| Checkout | Com sandbox habilitado, usar Pix e cartão aprovado/recusado de teste. Perder rede durante a operação. Consultar o histórico antes de qualquer repetição | Sem dupla baixa ou pedido pago apenas por abrir o retorno. Comparar valor, moeda, referência e recebedor com o provedor |
| Mensalidade | Autorizar apenas com comprador de teste. Conferir fatura, tolerância e cancelamento | Autorização de assinatura e pagamento da mensalidade demonstrados separadamente. Sem ativação por valor divergente |
| Entrega | Negar GPS, testar localização aproximada, depois precisa. Entrar online em B, aceitar, retirar, sair para entrega, bloquear tela e reconectar | Só o entregador atribuído acompanha a entrega. Comparar dois trajetos autorizados em Divinópolis e registrar desvios de posição, tempo e rota |
| Conclusão | Conferir o código com o cliente. Encerrar corrida e disponibilidade. Recusar push, habilitá-lo e repetir | Uma entrega e uma entrada de carteira. Sem Pix real. Verificar interrupção do GPS e ausência de avisos após saída ou troca de conta |
| Estorno | Em pedido sandbox elegível, conferir a devolução e as notificações repetidas | Um estorno, sem duplicar saldo ou recompensa. Chargeback exige evidência separada e bloqueia a liberação enquanto pendente |
| Exclusão | Usar somente conta descartável reservada para este fim e autorizada pelo titular | Antigas sessões, vínculo Google e notificações não recuperam a conta excluída |

## Evidências e decisão

Registrar uma linha por execução com data, revisão, build, modelo, Android, rede, perfil de teste, caso, resultado esperado e observado, tempo, severidade e responsável. Em aparelho de teste autorizado, usar Android Studio Profiler ou `adb shell dumpsys meminfo com.ilook.app` e `adb shell dumpsys meminfo com.ilook.entregador` antes e após o uso. Remover dados pessoais, tokens, QR, códigos, identificadores privados e endereços de qualquer anexo.

Bloquear a rodada seguinte diante de venda duplicada, desvio de pagamento, sessão reutilizada, GPS após saída, mistura de lojas ou travamento impeditivo. Registrar o defeito, corrigir e repetir no mesmo cenário e em um segundo aparelho. Manter a matriz por aplicativo. Seguir o [roteiro de 12 pessoas e 14 dias](teste-fechado-divinopolis.md) e o [checklist da Play](google-play-divinopolis.md) quando os pré-requisitos de cada faixa estiverem completos.
