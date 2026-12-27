import { Platform } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { coordenadaValida } from '@ilook/shared';
import { lerToken } from '../armazenamento';
import * as api from '../api';

export const TAREFA_LOCALIZACAO_ENTREGADOR = 'ILOOK_ENTREGADOR_LOCALIZACAO';

if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(TAREFA_LOCALIZACAO_ENTREGADOR)) {
  TaskManager.defineTask(TAREFA_LOCALIZACAO_ENTREGADOR, async ({ data, error }) => {
    if (error || !data || typeof data !== 'object') return;
    const locations = (data as { locations?: Location.LocationObject[] }).locations;
    const latest = locations?.at(-1);
    if (!latest || latest.mocked === true || !coordenadaValida({ lat: latest.coords.latitude, lng: latest.coords.longitude })) return;
    const token = await lerToken();
    if (!token) return pararRastreamentoEmSegundoPlano();
    try {
      await api.enviarPosicaoEmSegundoPlano(token, latest.coords.latitude, latest.coords.longitude, latest.coords.accuracy ?? undefined);
    } catch (e) {
      // Sem rede, aguardar a próxima posição. Respeitar também revogação em outro aparelho.
      if (e instanceof api.ErroApi && [401,403,409].includes(e.status) && (await lerToken()) === token) {
        await pararRastreamentoEmSegundoPlano();
      }
    }
  });
}

export type ResultadoPermissaoLocalizacao = 'ok' | 'sem-permissao-uso' | 'sem-permissao-segundo-plano' | 'gps-desligado' | 'web';

/** Chamada apenas depois da explicação exibida ao entregador. */
export async function solicitarPermissaoParaFicarOnline(): Promise<ResultadoPermissaoLocalizacao> {
  if (Platform.OS === 'web') {
    const geolocation = globalThis.navigator?.geolocation;
    if (!geolocation) return 'gps-desligado';
    return new Promise((resolve) => geolocation.getCurrentPosition(
      () => resolve('web'),
      (erro) => resolve(erro.code === erro.PERMISSION_DENIED ? 'sem-permissao-uso' : 'gps-desligado'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    ));
  }
  const uso = await Location.requestForegroundPermissionsAsync();
  if (uso.status !== 'granted') return 'sem-permissao-uso';
  const segundoPlano = await Location.requestBackgroundPermissionsAsync();
  if (segundoPlano.status !== 'granted') return 'sem-permissao-segundo-plano';
  if (!(await Location.hasServicesEnabledAsync())) return 'gps-desligado';
  return 'ok';
}

export async function iniciarRastreamentoEmSegundoPlano(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const [uso, fundo, gps] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync(),
    Location.hasServicesEnabledAsync(),
  ]);
  if (uso.status !== 'granted' || fundo.status !== 'granted' || !gps) return false;
  const jaRodando = await Location.hasStartedLocationUpdatesAsync(TAREFA_LOCALIZACAO_ENTREGADOR).catch(() => false);
  if (!jaRodando) {
    await Location.startLocationUpdatesAsync(TAREFA_LOCALIZACAO_ENTREGADOR, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 15_000,
      distanceInterval: 30,
      deferredUpdatesInterval: 30_000,
      deferredUpdatesDistance: 30,
      pausesUpdatesAutomatically: true,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'iLook Entregador está online',
        notificationBody: 'Sua localização é compartilhada enquanto você fica disponível ou faz uma entrega.',
        notificationColor: '#155EEF',
        killServiceOnDestroy: false,
      },
    });
  }
  return true;
}

export async function pararRastreamentoEmSegundoPlano() {
  if (Platform.OS === 'web') return;
  const rodando = await Location.hasStartedLocationUpdatesAsync(TAREFA_LOCALIZACAO_ENTREGADOR).catch(() => false);
  if (rodando) await Location.stopLocationUpdatesAsync(TAREFA_LOCALIZACAO_ENTREGADOR).catch(() => undefined);
}

