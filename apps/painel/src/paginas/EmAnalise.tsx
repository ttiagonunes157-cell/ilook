import { marca } from '@ilook/ui';
import { MODO_DESENVOLVIMENTO, usePainel } from '../dados';

export function EmAnalise() {
  const painel = usePainel();
  const loja = painel.loja!;
  if (loja.situacao === 'REPROVADA') {
    return (
      <div className="assistente">
        <h1>Cadastro não aprovado</h1>
        <p className="suave">
          O cadastro de <strong>{loja.nomeFantasia}</strong> não foi aprovado pela equipe do {marca.nome}.
        </p>
        {loja.motivoReprovacao && (
          <section className="cartao">
            <h2>Motivo</h2>
            <p>{loja.motivoReprovacao}</p>
          </section>
        )}
        <p className="pequeno suave">Fale com o suporte do {marca.nome} para corrigir os dados.</p>
        <div className="acoes">
          <button className="botao texto" type="button" onClick={() => { painel.sair(); window.location.hash = ''; }}>
            Sair
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="assistente">
      <h1>Cadastro em análise</h1>
      <p className="suave">
        Recebemos o cadastro de <strong>{loja.nomeFantasia}</strong>. A equipe do {marca.nome} confere os dados. Quando a
        loja for aprovada, é só entrar de novo neste painel para cadastrar produtos e receber pedidos.
      </p>
      <section className="cartao">
        <h2>O que é conferido</h2>
        <ul>
          <li>{loja.tipoDocumento} {loja.documento} e situação cadastral</li>
          <li>Responsável pela loja</li>
          <li>Chave Pix ou conta de recebimento no mesmo {loja.tipoDocumento} da loja</li>
          <li>Endereço da loja ({loja.endereco.bairro}, {loja.endereco.cidade}/{loja.endereco.uf})</li>
        </ul>
      </section>
      <div className="acoes">
        {MODO_DESENVOLVIMENTO && (
          <button
            className="botao dev"
            type="button"
            onClick={() => {
              painel.aprovarDeTeste();
              window.location.hash = '#/pedidos';
            }}
          >
            Aprovar cadastro (teste — em produção quem aprova é o administrador)
          </button>
        )}
        <button
          className="botao texto"
          type="button"
          onClick={() => {
            painel.sair();
            window.location.hash = '';
          }}
        >
          Sair
        </button>
      </div>
    </div>
  );
}
