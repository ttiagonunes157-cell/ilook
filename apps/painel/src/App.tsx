import { useEffect, useState } from 'react';
import { marca } from '@ilook/ui';
import { MODO_DESENVOLVIMENTO, usePainel } from './dados';
import { Acesso } from './paginas/Acesso';
import { CadastroLoja } from './paginas/CadastroLoja';
import { EmAnalise } from './paginas/EmAnalise';
import { EntregaAvulsa } from './paginas/EntregaAvulsa';
import { Financeiro } from './paginas/Financeiro';
import { Pedidos } from './paginas/Pedidos';
import { Produtos } from './paginas/Produtos';
import { Importar } from './paginas/Importar';
import { Admin } from './paginas/Admin';
import { ReceitasIlook } from './paginas/ReceitasIlook';

const TODAS = {
  pedidos: { titulo: 'Pedidos', componente: Pedidos },
  produtos: { titulo: 'Produtos', componente: Produtos },
  importar: { titulo: 'Importar produtos', componente: Importar },
  avulsa: { titulo: 'Entrega avulsa', componente: EntregaAvulsa },
  financeiro: { titulo: 'Financeiro', componente: Financeiro },
} as const;
// A entrega avulsa ainda não existe no servidor: só aparece no modo de teste (sem servidor).
const PAGINAS: Partial<typeof TODAS> = MODO_DESENVOLVIMENTO
  ? TODAS
  : { pedidos: TODAS.pedidos, produtos: TODAS.produtos, importar: TODAS.importar, financeiro: TODAS.financeiro };

type Rota = keyof typeof TODAS | 'cadastro' | 'admin' | 'admin-receitas';

function lerRota(): Rota {
  const r = window.location.hash.replace(/^#\/?/, '');
  return r === 'cadastro' || r === 'admin' || r === 'admin-receitas' || r in PAGINAS ? (r as Rota) : 'pedidos';
}

export function App() {
  const painel = usePainel();
  const [rota, setRota] = useState<Rota>(lerRota);

  useEffect(() => {
    const aoMudar = () => setRota(lerRota());
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);

  if (painel.logado && painel.admin) {
    const abaAdmin = rota === 'admin-receitas' ? 'admin-receitas' : 'admin';
    return (
      <div className="estrutura">
        <nav className="lateral" aria-label="Administração">
          <div className="marca">{marca.nome}</div>
          <div className="marca-sub">Administração</div>
          <a href="#/admin" aria-current={abaAdmin === 'admin' ? 'page' : undefined}>Visão geral</a>
          <a href="#/admin-receitas" aria-current={abaAdmin === 'admin-receitas' ? 'page' : undefined}>Financeiro · Receitas do iLook</a>
          <div className="espaco" />
          <button type="button" onClick={painel.sair}>Sair</button>
        </nav>
        <main className="conteudo">{abaAdmin === 'admin-receitas' ? <ReceitasIlook /> : <Admin />}</main>
      </div>
    );
  }

  if (!painel.logado || !painel.loja) {
    return rota === 'cadastro' ? <CadastroLoja /> : <Acesso />;
  }
  if (painel.loja.situacao !== 'APROVADA') return <EmAnalise />;

  const permitido = painel.funcionario ? Object.fromEntries(Object.entries(PAGINAS).filter(([k]) => {
    const p=painel.funcionario!.permissao;
    return (k==='pedidos'&&(p==='PEDIDOS'||p==='PEDIDOS_E_PRODUTOS'))||(k==='produtos'&&(p==='PRODUTOS'||p==='PEDIDOS_E_PRODUTOS'))||(k==='importar'&&(p==='PRODUTOS'||p==='PEDIDOS_E_PRODUTOS'));
  })) as Partial<typeof TODAS> : PAGINAS;
  const atual = rota === 'cadastro' ? 'pedidos' : rota;
  const Pagina = (permitido[atual as keyof typeof TODAS] ?? (painel.funcionario?.permissao==='PRODUTOS'?TODAS.produtos:TODAS.pedidos)).componente;

  return (
    <div className="estrutura">
      <nav className="lateral" aria-label="Menu">
        <div className="marca">{marca.nome}</div>
        <div className="marca-sub">{painel.loja.nomeFantasia}</div>
        {(Object.keys(permitido) as (keyof typeof TODAS)[]).map((chave) => (
          <a key={chave} href={`#/${chave}`} aria-current={chave === atual ? 'page' : undefined}>
            {PAGINAS[chave]!.titulo}
          </a>
        ))}
        <div className="espaco" />
        <button
          type="button"
          onClick={() => {
            painel.sair();
            window.location.hash = '';
          }}
        >
          Sair
        </button>
      </nav>
      <main className="conteudo">
        <Pagina />
      </main>
    </div>
  );
}
