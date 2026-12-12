import { useCallback, useEffect, useRef, useState } from 'react';
import { mensagemDeErro } from './api';

/**
 * Busca dados da API com carregando/erro e "recarregar".
 * intervaloMs: atualiza sozinho de tempos em tempos (pedidos em andamento).
 */
export function usarDados<T>(buscar: () => Promise<T>, deps: unknown[], intervaloMs?: number) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const buscarRef = useRef(buscar);
  buscarRef.current = buscar;

  const recarregar = useCallback(async () => {
    try {
      const d = await buscarRef.current();
      setDados(d);
      setErro('');
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    setCarregando(true);
    recarregar();
    if (!intervaloMs) return;
    const t = setInterval(recarregar, intervaloMs);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { dados, erro, carregando, recarregar, setDados };
}
