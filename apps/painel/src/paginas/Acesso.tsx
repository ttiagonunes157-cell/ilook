import { useState, type FormEvent } from 'react';
import { errosDoFormulario, semErros, validarEmail } from '@ilook/shared';
import { marca } from '@ilook/ui';
import { AvisoDev, Campo } from '../componentes';
import { MODO_DESENVOLVIMENTO, usePainel } from '../dados';

export function Acesso() {
  const painel = usePainel();
  const [form, setForm] = useState({ email: '', senha: '' });
  const [mostrarErros, setMostrarErros] = useState(false);
  const [erroGeral, setErroGeral] = useState('');

  const erros = errosDoFormulario(form, {
    email: validarEmail,
    senha: (v) => (v ? { ok: true } : { ok: false, erro: 'Informe a senha.' }),
  });

  const [enviando, setEnviando] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setMostrarErros(true);
    setErroGeral('');
    if (!semErros(erros) || enviando) return;
    setEnviando(true);
    const r = await painel.entrar(form.email, form.senha);
    setEnviando(false);
    if (!r.ok) setErroGeral(r.erro);
    else window.location.hash = '#/pedidos';
  }

  return (
    <div className="acesso">
      <div className="acesso-marca">
        <h1>{marca.nome}</h1>
        <p>Painel da loja: receba pedidos, chame entregadores e acompanhe seus repasses.</p>
      </div>
      <form className="acesso-form" onSubmit={entrar} noValidate>
        <h2>Entrar no {marca.nomePainel}</h2>
        <AvisoDev>Modo desenvolvimento: as contas ficam só neste navegador e somem ao recarregar a página.</AvisoDev>
        <Campo
          rotulo="E-mail"
          tipo="email"
          valor={form.email}
          aoMudar={(v) => setForm((f) => ({ ...f, email: v }))}
          erro={mostrarErros ? erros.email : undefined}
        />
        <Campo
          rotulo="Senha"
          tipo="password"
          valor={form.senha}
          aoMudar={(v) => setForm((f) => ({ ...f, senha: v }))}
          erro={mostrarErros ? erros.senha : undefined}
        />
        {erroGeral && <div className="erro-geral">{erroGeral}</div>}
        <div className="acoes">
          <button className="botao" type="submit" disabled={enviando} aria-busy={enviando}>
            Entrar
          </button>
          <a className="botao secundario" href="#/cadastro" style={{ textDecoration: 'none' }}>
            Cadastrar minha loja
          </a>
        </div>
        {MODO_DESENVOLVIMENTO && (
          <div style={{ marginTop: 24 }}>
            <button
              className="botao dev"
              type="button"
              onClick={() => {
                painel.entrarComLojaDeTeste();
                window.location.hash = '#/pedidos';
              }}
            >
              Entrar com loja de teste (dados fictícios)
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
