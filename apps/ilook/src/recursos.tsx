import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { chamar } from './api';
import { useSessao } from './estado/sessao';

const padrao = { reservas: false, pendenciaCliente:false, pendenciaLoja:false, foto: false, feed: false, rewards: false, cashback: false };
const Recursos = createContext(padrao);
export const useRecursos = () => useContext(Recursos);

export function RecursosProvider({ children }: { children: ReactNode }) {
  const {usuario}=useSessao();
  const [valor, definir] = useState(padrao);
  useEffect(() => {
    definir(anterior=>({...anterior,pendenciaCliente:false,pendenciaLoja:false}));
    let ativo = true;
    let versao = 0;
    let timer: ReturnType<typeof setTimeout>;
    const atualizar = async () => {
      clearTimeout(timer);
      const v = ++versao;
      try {
        const flags = await chamar<typeof padrao>('GET', '/recursos');
        if (ativo && v === versao) definir({ ...padrao, feed: flags.feed === true, reservas: flags.reservas === true,
          foto: flags.foto === true, rewards: flags.rewards === true, cashback: false });
        if (ativo && v === versao && usuario && !flags.reservas) {
          const abertas=await chamar<{cliente:boolean;loja:boolean}>('GET','/reservas/pendencias');
          if (ativo && v === versao) definir(atual=>({...atual,pendenciaCliente:abertas.cliente===true,pendenciaLoja:abertas.loja===true}));
        }
      } catch {
        if (ativo && v === versao) timer = setTimeout(atualizar, 60_000);
      }
    };
    void atualizar();
    const ouvir = AppState.addEventListener('change', (s) => { if (s === 'active') void atualizar(); else clearTimeout(timer); });
    return () => { ativo = false; ouvir.remove(); clearTimeout(timer); };
  }, [usuario?.id]);
  return <Recursos.Provider value={valor}>{children}</Recursos.Provider>;
}
