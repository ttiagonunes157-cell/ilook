import { construirApp } from './app';
import { rotinaReservas } from './servicos/reservas';
import { rotinaBuscaVisual } from './servicos/busca-visual';
import { rotinaRewards } from './servicos/rewards';
import { conectarBanco } from './banco';
import { prepararCofre } from './cofre';
import { migrar } from './banco/migrar';
import { lerConfig } from './config';
import { EnviadorPushExpo } from './avisos/push';
import { ClienteMercadoPagoFicticio, ClienteMercadoPagoHttp } from './mercadopago/cliente';
import { ClientePayoutsHttp } from './mercadopago/payouts';
import { processarFilaRepasses } from './servicos/repasses';
import { processarFila as processarFilaSaques } from './servicos/saques';
import { conferirAssinaturasPendentes, suspenderAssinaturasVencidas } from './servicos/assinaturas';
import { preencherMunicipiosDeLojas } from './servicos/geografia';
import { verificarSlaLojas } from './servicos/operacao-piloto';

// Lê o arquivo .env desta pasta, se existir (Node 22).
try {
  process.loadEnvFile();
} catch {
  // sem .env: usa só as variáveis do sistema
}
const config = lerConfig();
// Liga a criptografia dos dados antes de tudo (a migração cifra o que ainda estiver em texto puro).
prepararCofre(config);
const banco = await conectarBanco(config);
const aplicadas = await migrar(banco);
const lojasGeorreferenciadas = await preencherMunicipiosDeLojas(banco);
if (lojasGeorreferenciadas) console.info(`Códigos IBGE associados a ${lojasGeorreferenciadas} lojas já cadastradas.`);
const mp = config.mpFicticio
  ? new ClienteMercadoPagoFicticio()
  : config.ambiente === 'production'
    ? new ClienteMercadoPagoHttp(config.mpAccessToken)
    : ClienteMercadoPagoHttp.paraHomologacao(config.mpAccessToken);
// Nunca cria um cliente capaz de enviar dinheiro em desenvolvimento/teste, mesmo que o .env local
// contenha por engano credenciais de produção. Testes usam somente provedores falsos injetados.
const payouts = config.ambiente === 'production' && config.mpPayoutsAccessToken && config.mpPayoutsWebhookUrl
  ? new ClientePayoutsHttp(config.mpPayoutsAccessToken, config.ambiente, config.mpPayoutsPrivateKey, config.mpPayoutsWebhookUrl)
  : null;
// EXPO_ACCESS_TOKEN é opcional: só é preciso se ativar "push seguro" na conta do Expo.
const push = new EnviadorPushExpo(process.env.EXPO_ACCESS_TOKEN ?? '');
const app = await construirApp({ banco, mp, payouts, push, config, logger: true });

if (aplicadas.length) app.log.info({ aplicadas }, 'migrações aplicadas');
if (!config.databaseUrl) app.log.warn(`Banco embutido (PGlite) em ${config.pastaDadosLocais}. Só para desenvolvimento.`);
if (mp.ficticio) app.log.warn('Mercado Pago FICTÍCIO: nenhum pagamento é real. Defina MERCADOPAGO_ACCESS_TOKEN para usar o sandbox.');
if (!config.mpAccessToken || !config.mpWebhookSecret) app.log.warn('Mercado Pago indisponível: configure Access Token e assinatura secreta no ambiente para habilitar pagamentos e webhooks.');
if (!config.googleMapsChave) app.log.warn('Sem GOOGLE_MAPS_API_KEY: taxa por distância só estima pela linha reta quando os pontos são conhecidos.');
if (!payouts) app.log.warn('Payouts automáticos desligados: configure a aplicação própria do Mercado Pago Payouts e a URL HTTPS do webhook.');
else if (!config.repassesAutomaticosHabilitados) app.log.warn('Novos repasses automáticos pausados. A conciliação de repasses continua ativa.');

await app.listen({ port: config.porta, host: '0.0.0.0' });

let rodando = false;
const tarefaFinanceira = async () => {
  if (rodando) return; // a anterior ainda não terminou (ex.: Mercado Pago lento)
  rodando = true;
  try {
    // Primeiro confere as mensalidades no Mercado Pago (avisos que não chegaram), depois aplica prazos.
    if (config.mpAccessToken && config.mpWebhookSecret) await conferirAssinaturasPendentes({ banco, mp, config, log: app.log });
    await suspenderAssinaturasVencidas(banco);
    await processarFilaRepasses({ banco, payouts, config, log: app.log });
    await processarFilaSaques({ banco, payouts, config, log: app.log });
    await verificarSlaLojas({ banco, mp, payouts, push, config, log: app.log });
  } catch (erro) {
    app.log.error({ erro }, 'falha na rotina financeira');
  } finally {
    rodando = false;
  }
};
await tarefaFinanceira();
const financeiroTimer = setInterval(() => void tarefaFinanceira(), 60_000);
financeiroTimer.unref();

// Uma tarefa lenta de catálogo não pode atrasar a confirmação de pagamentos.
let executando = false;
const manutencao = async () => {
  if (executando) return;
  executando = true;
  try {
    const tarefas = [
      // Mesmo com novas reservas desativadas, libere estoque já retido.
      rotinaReservas({ banco, mp, push, config, log: app.log }),
      banco.query("delete from feed_historico where visto_em < now() - interval '7 days'"),
      config.recursos.rewards ? rotinaRewards(banco) : Promise.resolve(),
      config.recursos.foto ? rotinaBuscaVisual(banco) : Promise.resolve(),
    ];
    (await Promise.allSettled(tarefas)).forEach((r, i) => {
      if (r.status === 'rejected') app.log.error({ rotina: ['reservas','feed','rewards','foto'][i] }, 'Falha na rotina de catálogo');
    });
  } finally { executando = false; }
};
void manutencao();
const timerCatalogo = setInterval(() => void manutencao(), 60_000);
timerCatalogo.unref();

const encerrar = async () => {
  clearInterval(financeiroTimer);
  clearInterval(timerCatalogo);
  await app.close();
  await banco.fechar();
  process.exit(0);
};
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
