/**
 * Alarme de pedido novo para a loja, como no gestor do iFood: enquanto houver pedido pago esperando
 * ser aceito, o app toca o som e vibra a cada verificação (15 s) e mostra uma faixa "Ver pedidos".
 * Fica quieto na própria tela de pedidos. Com o app fechado, quem avisa é a notificação (src/avisos.ts).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { cores, fonte, raio } from '@ilook/ui';
import * as api from '../api';
import { ligarNotificacoes, ouvirNotificacoes, type SituacaoPush } from '../avisos';
import { useSessao } from './sessao';

const SOM = require('../../assets/sons/pedido-novo.wav');
const INTERVALO_MS = 15_000;
const TELA_PEDIDOS = '/lojista/pedidos';

type Alerta = {
  /** Pedidos pagos esperando a loja aceitar. */
  novos: number;
  push: { situacao: SituacaoPush; erro?: string } | null;
  testarSom: () => void;
  verificar: () => Promise<void>;
  religarNotificacoes: () => Promise<void>;
};

const Contexto = createContext<Alerta>({
  novos: 0,
  push: null,
  testarSom: () => {},
  verificar: async () => {},
  religarNotificacoes: async () => {},
});

export function AlertaPedidosProvider({ children }: { children: ReactNode }) {
  const { usuario } = useSessao();
  const lojaAtiva = !!usuario?.loja?.ativada;
  const pathname = usePathname();
  const naTelaDePedidos = pathname === TELA_PEDIDOS;
  const naHomeLojista = pathname === '/lojista';
  const emAbaInferior = ['/', '/buscar', '/feed', '/carrinho', '/favoritos', '/pedidos', '/perfil'].includes(pathname);
  const naTela = useRef(naTelaDePedidos);
  naTela.current = naTelaDePedidos;
  const tocador = useRef<AudioPlayer | null>(null);
  const [novos, setNovos] = useState(0);
  const [push, setPush] = useState<Alerta['push']>(null);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!lojaAtiva) return;
    // Toca mesmo com o iPhone no modo silencioso: é um alarme de trabalho.
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    const p = createAudioPlayer(SOM);
    p.volume = 1;
    tocador.current = p;
    return () => {
      p.remove();
      tocador.current = null;
    };
  }, [lojaAtiva]);

  const testarSom = useCallback(() => {
    const p = tocador.current;
    if (p) {
      p.seekTo(0).catch(() => {});
      p.play();
    }
    Vibration.vibrate([0, 400, 200, 400]);
  }, []);

  const verificar = useCallback(async () => {
    try {
      const r = await api.pedidosNovos();
      setNovos(r.quantidade);
      if (r.quantidade > 0 && !naTela.current) testarSom();
    } catch {
      // sem internet: tenta de novo na próxima verificação
    }
  }, [testarSom]);

  // Verifica a cada 15 s e sempre que o app volta para a frente.
  useEffect(() => {
    if (!lojaAtiva) {
      setNovos(0);
      return;
    }
    verificar();
    const t = setInterval(verificar, INTERVALO_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && verificar());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [lojaAtiva, verificar]);

  // Saiu da tela de pedidos (talvez aceitou): atualiza a contagem na hora.
  useEffect(() => {
    if (lojaAtiva && !naTelaDePedidos) verificar();
  }, [lojaAtiva, naTelaDePedidos, verificar]);

  const religarNotificacoes = useCallback(async () => setPush(await ligarNotificacoes()), []);
  useEffect(() => {
    if (lojaAtiva) religarNotificacoes();
    else setPush(null);
  }, [lojaAtiva, usuario?.id, religarNotificacoes]);

  useEffect(() => {
    if (!lojaAtiva) return;
    return ouvirNotificacoes(verificar, () => router.push(TELA_PEDIDOS));
  }, [lojaAtiva, verificar]);

  const valor = useMemo(() => ({ novos, push, testarSom, verificar, religarNotificacoes }), [novos, push, testarSom, verificar, religarNotificacoes]);

  return (
    <Contexto.Provider value={valor}>
      {children}
      {lojaAtiva && novos > 0 && !naTelaDePedidos && !naHomeLojista && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${novos === 1 ? '1 pedido novo' : `${novos} pedidos novos`}. Ver pedidos`}
          onPress={() => router.push(TELA_PEDIDOS)}
          style={[estilos.faixa, { bottom: insets.bottom + (emAbaInferior ? 78 : 16) }]}
        >
          <View style={estilos.sinoBox}>
            <Ionicons name="notifications" size={20} color={cores.branco} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={estilos.titulo}>{novos === 1 ? '1 pedido novo' : `${novos} pedidos novos`}</Text>
            <Text style={estilos.texto}>Esperando você aceitar</Text>
          </View>
          <Text style={estilos.acao}>Ver pedidos</Text>
        </Pressable>
      )}
    </Contexto.Provider>
  );
}

export const useAlertaPedidos = () => useContext(Contexto);

const estilos = StyleSheet.create({
  faixa: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: cores.azulEscuro,
    borderRadius: raio.lg,
    paddingVertical: 12,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  sinoBox: { width: 38, height: 38, borderRadius: 19, backgroundColor: cores.azulEletrico, alignItems: 'center', justifyContent: 'center' },
  titulo: { color: cores.branco, fontWeight: '800', fontSize: fonte.media },
  texto: { color: cores.azulClaro, fontSize: fonte.pequena + 1 },
  acao: { color: cores.branco, fontWeight: '800', textDecorationLine: 'underline' },
});
