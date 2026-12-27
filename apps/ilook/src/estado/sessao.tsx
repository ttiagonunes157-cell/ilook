import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { DOCUMENTOS, type FormCliente, type FormEntregador, type FormLoja } from '@ilook/shared';
import * as api from '../api';
import type { Usuario } from '../api/tipos';
import { lerToken, salvarToken } from '../armazenamento';
import { desligarNotificacoes } from '../avisos';
import { pararRastreamentoEmSegundoPlano } from '../entregador/localizacao';
import { Carregando } from '../componentes/Carregando';
import { AceitarPendentes } from '../componentes/Termos';

type Sessao = {
  carregando: boolean;
  usuario: Usuario | null;
  /** O servidor está com o Mercado Pago fictício (desenvolvimento). */
  pagamentosFicticios: boolean;
  cadastrarCliente: (f: FormCliente) => Promise<void>;
  cadastrarLojista: (f: FormLoja) => Promise<void>;
  cadastrarEntregador: (f: Partial<FormEntregador>) => Promise<void>;
  entrar: (email: string, senha: string) => Promise<void>;
  entrarGoogle: (nonce:string,idToken:string)=>Promise<void>;
  sair: () => Promise<void>;
  sairDeTodos: (senha: string) => Promise<void>;
  recarregar: () => Promise<void>;
  /** Aceita as versões atuais dos documentos pendentes. */
  aceitarPendentes: () => Promise<void>;
  /** Exclui a conta no servidor e sai. */
  excluirConta: (senha: string) => Promise<void>;
};

const Contexto = createContext<Sessao | null>(null);

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [pagamentosFicticios, setFicticios] = useState(false);

  const guardar = useCallback(async (token: string | null, u: Usuario | null) => {
    api.definirToken(token);
    if (!token) setUsuario(null);
    await salvarToken(token);
    if (token) setUsuario(u);
  }, []);

  useEffect(() => api.aoPerderSessao(async () => {
    await Promise.all([guardar(null,null), pararRastreamentoEmSegundoPlano(), desligarNotificacoes(true)]);
  }), [guardar]);

  useEffect(() => {
    if (!usuario) return;
    const assinatura = AppState.addEventListener('change', estado => {
      // A API invalida o acesso em 401. Falha de transporte não comprova revogação.
      if (estado === 'active') void api.eu().catch(() => undefined);
    });
    return () => assinatura.remove();
  }, [usuario]);

  useEffect(() => {
    (async () => {
      api.saude().then((s) => setFicticios(s.mercadoPago === 'FICTICIO')).catch(() => {});
      const token = await lerToken();
      if (token) {
        api.definirToken(token);
        try {
          setUsuario(await api.eu());
        } catch {
          // O 401 já encerrou a sessão. Preservar o login salvo se o servidor estiver offline.
          setUsuario(null);
        }
      }
      setCarregando(false);
    })();
  }, [guardar]);

  const valor = useMemo<Sessao>(
    () => ({
      carregando,
      usuario,
      pagamentosFicticios,
      async cadastrarCliente(f) {
        const r = await api.cadastrarCliente(f);
        await guardar(r.token, r.usuario);
      },
      async cadastrarLojista(f) {
        const r = await api.cadastrarLojista(f);
        if (r.token) await guardar(r.token, r.usuario);
        else setUsuario(r.usuario);
      },
      async cadastrarEntregador(f) {
        const r = await api.cadastrarEntregador(f);
        if (r.token) await guardar(r.token, r.usuario);
        else setUsuario(await api.eu());
      },
      async entrarGoogle(nonce,idToken) {
        const r=await api.chamar<{token:string;usuario:Usuario}>('POST','/google/confirmar',{finalidade:'entrar',nonce,idToken},null);
        await guardar(r.token,r.usuario);
      },
      async entrar(email, senha) {
        const r = await api.entrar(email, senha);
        await guardar(r.token, r.usuario);
      },
      async sair() {
        if(usuario?.entregador){
          const entregador=await api.meuEntregador();
          if(entregador.corridaAtualId) throw new api.ErroApi(409,'Você ainda tem uma entrega em andamento. Finalize ou registre uma ocorrência antes de sair.');
          if(entregador.disponivel) await api.ficarDisponivel(false);
          await pararRastreamentoEmSegundoPlano();
        }
        // Primeiro tira este celular da lista de avisos (precisa estar logado para isso).
        await desligarNotificacoes().catch(() => {});
        await api.sair().catch(() => {});
        await guardar(null, null);
      },
      async recarregar() {
        setUsuario(await api.eu());
      },
      async sairDeTodos(senha) {
        await api.sairDeTodos(senha);
        try {
          if (usuario?.entregador) await pararRastreamentoEmSegundoPlano();
          await desligarNotificacoes(true);
        } finally {
          await guardar(null, null);
        }
      },
      async aceitarPendentes() {
        const aceites = Object.fromEntries((usuario?.aceitesPendentes ?? []).map((id) => [id, DOCUMENTOS[id].versao]));
        setUsuario(await api.aceitarTermos(aceites));
      },
      async excluirConta(senha) {
        if(usuario?.entregador){
          const entregador=await api.meuEntregador();
          if(entregador.corridaAtualId) throw new api.ErroApi(409,'Você ainda tem uma entrega em andamento. Finalize ou registre uma ocorrência antes de excluir a conta.');
          if(entregador.disponivel) await api.ficarDisponivel(false);
          await pararRastreamentoEmSegundoPlano();
        }
        await api.excluirConta(senha);
        await desligarNotificacoes().catch(() => {});
        await guardar(null, null);
      },
    }),
    [carregando, usuario, pagamentosFicticios, guardar],
  );

  // Só mostra as telas depois de recuperar o login salvo, para nenhuma tela buscar dados sem o token.
  // Com termos novos para aceitar, mostra a tela de aceite antes de tudo.
  const pendentes = usuario?.aceitesPendentes ?? [];
  return (
    <Contexto.Provider value={valor}>
      {carregando ? (
        <Carregando />
      ) : pendentes.length ? (
        <AceitarPendentes pendentes={pendentes} aoAceitar={valor.aceitarPendentes} aoSair={valor.sair} />
      ) : (
        children
      )}
    </Contexto.Provider>
  );
}

export function useSessao(): Sessao {
  const s = useContext(Contexto);
  if (!s) throw new Error('useSessao precisa do SessaoProvider');
  return s;
}
