/**
 * Notificação no celular quando chega pedido (push do Expo).
 * Só funciona no app instalado (development build ou versão da loja) com o projeto configurado no Expo (EAS).
 * No navegador, no Expo Go e no simulador não há push: lá vale só o alarme dentro do app (estado/alertaPedidos).
 */
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as api from './api';
import { lerValor, salvarValor } from './armazenamento';

export type SituacaoPush = 'ligado' | 'navegador' | 'expo-go' | 'simulador' | 'sem-projeto' | 'negado' | 'erro';

export const TEXTO_PUSH: Record<SituacaoPush, string> = {
  ligado: 'Notificação no celular ligada: o pedido avisa mesmo com o app fechado.',
  navegador: 'No navegador, o aviso só toca com esta página aberta. Para receber com o app fechado, use o app no celular.',
  'expo-go': 'No Expo Go não chega notificação com o app fechado. Funciona na versão instalada do app.',
  simulador: 'Simulador não recebe notificação. Use um celular de verdade.',
  'sem-projeto': 'Falta ligar o app ao projeto do Expo (EAS) para receber notificação com o app fechado.',
  negado: 'Você não permitiu notificações. Libere nas configurações do celular para não perder pedidos.',
  erro: 'Não foi possível ligar a notificação.',
};

const CHAVE_TOKEN = 'ilook.push';
const idProjeto = (): string | undefined => Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

/** Por que não dá para usar push aqui (ou null se dá). */
export function motivoSemPush(): SituacaoPush | null {
  if (Platform.OS === 'web') return 'navegador';
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return 'expo-go';
  if (!Device.isDevice) return 'simulador';
  if (!idProjeto()) return 'sem-projeto';
  return null;
}

// Carregado só quando pode funcionar: no Expo Go o módulo mostra aviso de erro só de ser aberto.
type Modulo = typeof import('expo-notifications');
let modulo: Promise<Modulo> | null = null;
const notificacoes = () => (modulo ??= import('expo-notifications'));

/** Pede permissão, cria o canal "Pedidos novos" (Android) e manda o token do celular para o servidor. */
export async function ligarNotificacoes(): Promise<{ situacao: SituacaoPush; erro?: string }> {
  const motivo = motivoSemPush();
  if (motivo) return { situacao: motivo };
  try {
    const N = await notificacoes();
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('pedidos', {
        name: 'Pedidos novos da loja',
        importance: N.AndroidImportance.MAX,
        sound: 'loja_novo_pedido.wav',
        enableVibrate: true,
        vibrationPattern: [0, 260, 120, 260],
        lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
      });
      await N.setNotificationChannelAsync('lembrete_loja', {
        name: 'Lembrete de pedido aguardando aceite',
        importance: N.AndroidImportance.MAX,
        sound: 'loja_lembrete_aceite.wav',
        enableVibrate: true,
        vibrationPattern: [0, 180, 100, 180],
        lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
      });
      await N.setNotificationChannelAsync('corridas', {
        name: 'Novas corridas (Entregador)',
        importance: N.AndroidImportance.MAX,
        sound: 'ent_nova_corrida.wav',
        enableVibrate: true,
        vibrationPattern: [0, 320, 110, 320, 110, 220],
        lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
      });
      await N.setNotificationChannelAsync('ganhos', {
        name: 'Ganhos e repasses',
        importance: N.AndroidImportance.HIGH,
        sound: 'ent_ganhos_carteira.wav',
        enableVibrate: true,
        vibrationPattern: [0, 40, 50, 80],
        lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
      });
      await N.setNotificationChannelAsync('compras', {
        name: 'Atualizações de compras',
        importance: N.AndroidImportance.HIGH,
        sound: 'cli_pedido_confirmado.wav',
        enableVibrate: true,
        vibrationPattern: [0, 40, 50, 60],
        lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
      });
      await N.setNotificationChannelAsync('entregador_chegando', {
        name: 'Entregador chegando',
        importance: N.AndroidImportance.MAX,
        sound: 'cli_entregador_chegando.wav',
        enableVibrate: true,
        vibrationPattern: [0, 120, 90, 160],
        lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
      });
    }
    let { granted } = await N.getPermissionsAsync();
    if (!granted) granted = (await N.requestPermissionsAsync()).granted;
    if (!granted) return { situacao: 'negado' };
    const { data: token } = await N.getExpoPushTokenAsync({ projectId: idProjeto() });
    await api.registrarAparelho(token, Platform.OS === 'ios' ? 'ios' : 'android');
    await salvarValor(CHAVE_TOKEN, token);
    return { situacao: 'ligado' };
  } catch (e) {
    return { situacao: 'erro', erro: api.mensagemDeErro(e) };
  }
}

/** Ao sair da conta: este celular para de receber os pedidos da loja. */
export async function desligarNotificacoes(jaRemovido = false) {
  const token = await lerValor(CHAVE_TOKEN);
  if (!token) return;
  if (!jaRemovido) await api.removerAparelho(token).catch(() => {});
  await salvarValor(CHAVE_TOKEN, null);
}

/**
 * Notificação chegando com o app aberto (aoChegar) e toque na notificação (aoTocar), inclusive
 * quando o toque abriu o app. Devolve a função que para de ouvir.
 */
export function ouvirNotificacoes(aoChegar: () => void, aoTocar: (pedidoId?: string) => void): () => void {
  return ouvirNotificacoesComDados(
    (dados) => (dados as { tipo?: string })?.tipo === 'NOVO_PEDIDO' && aoChegar(),
    (dados) => {
      if ((dados as { tipo?: string })?.tipo === 'NOVO_PEDIDO') {
        aoTocar(typeof (dados as { pedidoId?: unknown }).pedidoId === 'string' ? (dados as { pedidoId: string }).pedidoId : undefined);
      }
    },
  );
}

/** Escuta notificações de qualquer módulo do iLook e entrega somente os dados tipados do payload. */
export function ouvirNotificacoesComDados(
  aoChegar: (dados: Record<string, unknown>) => void,
  aoTocar: (dados: Record<string, unknown>) => void,
): () => void {
  if (motivoSemPush()) return () => {};
  let ativo = true;
  const parar: (() => void)[] = [];
  notificacoes().then((N) => {
    if (!ativo) return;
    N.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    const objeto = (dados: unknown): dados is Record<string, unknown> => !!dados && typeof dados === 'object' && !Array.isArray(dados);
    const tocou = (r: import('expo-notifications').NotificationResponse | null) => {
      const dados = r?.notification.request.content.data;
      if (!objeto(dados)) return;
      N.clearLastNotificationResponse();
      aoTocar(dados);
    };
    tocou(N.getLastNotificationResponse());
    const a = N.addNotificationResponseReceivedListener(tocou);
    const b = N.addNotificationReceivedListener((n) => objeto(n.request.content.data) && aoChegar(n.request.content.data));
    parar.push(() => a.remove(), () => b.remove());
  });
  return () => {
    ativo = false;
    parar.forEach((f) => f());
  };
}
