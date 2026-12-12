import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Municipio, PreferenciaLocalizacao } from '../api/tipos';
import { minhaLocalizacao, salvarLocalizacao } from '../api';
import { lerValor, salvarValor } from '../armazenamento';
import { useSessao } from './sessao';

const CHAVE = 'ilook.localizacao';
type EstadoLocalizacao = { preferencia: PreferenciaLocalizacao | null; carregando: boolean; escolherCidade: (m: Municipio) => Promise<void>; mudarModo: (modo: 'LOCAL' | 'NACIONAL') => Promise<void> };
const Contexto = createContext<EstadoLocalizacao | null>(null);

export function LocalizacaoProvider({ children }: { children: ReactNode }) {
  const { usuario } = useSessao();
  const [preferencia, setPreferencia] = useState<PreferenciaLocalizacao | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const salva = await lerValor(CHAVE);
      if (ativo && salva) {
        try { setPreferencia(JSON.parse(salva) as PreferenciaLocalizacao); } catch { await salvarValor(CHAVE, null); }
      }
      if (usuario) {
        try {
          const servidor = await minhaLocalizacao();
          if (ativo && servidor) {
            setPreferencia(servidor);
            await salvarValor(CHAVE, JSON.stringify(servidor));
          } else if (ativo && salva) {
            const local = JSON.parse(salva) as PreferenciaLocalizacao;
            const confirmada = await salvarLocalizacao(local.municipio.codigo, local.modoBusca);
            if (ativo) { setPreferencia(confirmada); await salvarValor(CHAVE, JSON.stringify(confirmada)); }
          }
        } catch { /* a cópia local continua disponível offline */ }
      }
      if (ativo) setCarregando(false);
    })();
    return () => { ativo = false; };
  }, [usuario?.id]);

  const escolherCidade = useCallback(async (municipio: Municipio) => {
    const proxima = { municipio, modoBusca: preferencia?.modoBusca ?? 'LOCAL' } as PreferenciaLocalizacao;
    setPreferencia(proxima);
    await salvarValor(CHAVE, JSON.stringify(proxima));
    if (usuario) {
      const confirmada = await salvarLocalizacao(municipio.codigo, proxima.modoBusca);
      setPreferencia(confirmada);
      await salvarValor(CHAVE, JSON.stringify(confirmada));
    }
  }, [preferencia?.modoBusca, usuario?.id]);

  const mudarModo = useCallback(async (modoBusca: 'LOCAL' | 'NACIONAL') => {
    const proxima = preferencia ? { ...preferencia, modoBusca } : null;
    setPreferencia(proxima);
    await salvarValor(CHAVE, proxima ? JSON.stringify(proxima) : null);
    if (usuario && preferencia) {
      const confirmada = await salvarLocalizacao(preferencia.municipio.codigo, modoBusca);
      setPreferencia(confirmada);
      await salvarValor(CHAVE, JSON.stringify(confirmada));
    }
  }, [preferencia, usuario?.id]);

  const valor = useMemo(() => ({ preferencia, carregando, escolherCidade, mudarModo }), [preferencia, carregando, escolherCidade, mudarModo]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useLocalizacao() {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error('useLocalizacao precisa do LocalizacaoProvider');
  return contexto;
}
