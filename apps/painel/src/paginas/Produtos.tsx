import { useState, type FormEvent } from 'react';
import { errosDoFormulario, falha, formatarReais, lerReais, mascararDinheiro, ok, semErros } from '@ilook/shared';
import { AvisoDev, Campo, Cartao } from '../componentes';
import { usePainel, type Produto } from '../dados';

type Form = { id?: string; nome: string; descricao: string; preco: string; variacoes: string; disponivel: boolean; estoqueControlado:boolean; estoque:string; estoqueVariacoes:string };
const VAZIO: Form = { nome: '', descricao: '', preco: '', variacoes: '', disponivel: true, estoqueControlado:false, estoque:'0', estoqueVariacoes:'' };

export function Produtos() {
  const painel = usePainel();
  const [form, setForm] = useState<Form>(VAZIO);
  const [mostrarErros, setMostrarErros] = useState(false);
  const [removendo, setRemovendo] = useState<string | null>(null);

  const erros = errosDoFormulario(form, {
    nome: (v) => (v.trim().length >= 2 ? ok() : falha('Informe o nome do produto.')),
    preco: (v) => {
      const c = lerReais(v);
      return c && c > 0 ? ok() : falha('Informe o preço. Ex.: 49,90');
    },
    descricao: (v) => (v.length <= 200 ? ok() : falha('Use até 200 caracteres.')),
  });

  const [erroServidor, setErroServidor] = useState('');

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setMostrarErros(true);
    setErroServidor('');
    if (!semErros(erros)) return;
    const r = await painel.salvarProduto({
      id: form.id,
      nome: form.nome.trim(),
      descricao: form.descricao.trim(),
      precoCentavos: lerReais(form.preco)!,
      disponivel: form.disponivel,
      variacoes: form.variacoes
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
      estoqueControlado:form.estoqueControlado,
      estoque:Object.keys(Object.fromEntries(form.estoqueVariacoes.split(',').filter(Boolean).map(x=>{const[k,v]=x.split(':');return[k.trim(),Number(v)]}))).length?null:Number(form.estoque),
      estoqueVariacoes:Object.fromEntries(form.estoqueVariacoes.split(',').map(x=>x.trim()).filter(Boolean).map(x=>{const[k,v]=x.split(':');return[k.trim(),Number(v)]})),
    });
    if (!r.ok) return setErroServidor(r.erro);
    setForm(VAZIO);
    setMostrarErros(false);
  }

  function editar(p: Produto) {
    setForm({
      id: p.id,
      nome: p.nome,
      descricao: p.descricao,
      preco: mascararDinheiro(String(p.precoCentavos)),
      variacoes: p.variacoes.join(', '),
      disponivel: p.disponivel,
      estoqueControlado:p.estoqueControlado??false,
      estoque:String(p.estoque??0),
      estoqueVariacoes:Object.entries(p.estoqueVariacoes??{}).map(([k,v])=>`${k}:${v}`).join(', '),
    });
    setMostrarErros(false);
    window.scrollTo(0, 0);
  }

  return (
    <>
      <div className="topo-pagina">
        <div>
          <h1>Produtos</h1>
          <p>O que você cadastra aqui aparece na vitrine da loja no app Ilook.</p>
        </div>
      </div>
      <AvisoDev>Modo desenvolvimento: os produtos ficam só neste navegador. Fotos dos produtos entram na fase do backend.</AvisoDev>

      <Cartao titulo={form.id ? 'Editar produto' : 'Novo produto'}>
        <form onSubmit={salvar} noValidate>
          <div className="grade">
            <Campo rotulo="Nome" valor={form.nome} aoMudar={(v) => setForm((f) => ({ ...f, nome: v }))} largura="metade" erro={mostrarErros ? erros.nome : undefined} />
            <Campo
              rotulo="Preço (R$)"
              valor={form.preco}
              aoMudar={(v) => setForm((f) => ({ ...f, preco: v }))}
              mascara={mascararDinheiro}
              numerico
              placeholder="0,00"
              largura="terco"
              erro={mostrarErros ? erros.preco : undefined}
            />
            <Campo
              rotulo="Descrição"
              valor={form.descricao}
              aoMudar={(v) => setForm((f) => ({ ...f, descricao: v }))}
              largura="metade"
              erro={mostrarErros ? erros.descricao : undefined}
            />
            <Campo
              rotulo="Opções (tamanhos, cores), separadas por vírgula"
              valor={form.variacoes}
              aoMudar={(v) => setForm((f) => ({ ...f, variacoes: v }))}
              placeholder="P, M, G"
              largura="metade"
            />
            <label className="marcar"><input type="checkbox" checked={form.estoqueControlado} onChange={e=>setForm(f=>({...f,estoqueControlado:e.target.checked}))}/><span>Controlar estoque e pausar automaticamente quando zerar</span></label>
            {form.estoqueControlado&&<>
              <Campo rotulo="Quantidade total" valor={form.estoque} aoMudar={v=>setForm(f=>({...f,estoque:v.replace(/\D/g,'')}))} numerico largura="terco" dica="Use quando o produto não tiver estoque separado por opção."/>
              <Campo rotulo="Estoque por opção (opcional)" valor={form.estoqueVariacoes} aoMudar={v=>setForm(f=>({...f,estoqueVariacoes:v}))} placeholder="P: 4, M: 2, G: 0" largura="metade"/>
            </>}
          </div>
          <label className="marcar">
            <input type="checkbox" checked={form.disponivel} onChange={(e) => setForm((f) => ({ ...f, disponivel: e.target.checked }))} />
            <span>Disponível para venda</span>
          </label>
          <div className="acoes">
            <button className="botao" type="submit">
              {form.id ? 'Salvar alterações' : 'Adicionar produto'}
            </button>
            {form.id && (
              <button className="botao texto" type="button" onClick={() => setForm(VAZIO)}>
                Cancelar edição
              </button>
            )}
          </div>
        </form>
      </Cartao>

      {erroServidor && <p className="erro-geral" role="alert">{erroServidor}</p>}
      <Cartao titulo={`Produtos cadastrados (${painel.produtos.length})`}>
        {painel.produtos.length === 0 ? (
          <p className="suave">Nenhum produto ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Produto</th>
                <th>Opções</th>
                <th className="num">Preço</th>
                <th>Situação</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {painel.produtos.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.nome}</strong>
                    <div className="pequeno suave">{p.descricao}</div>
                  </td>
                  <td>{p.variacoes.join(', ') || '—'}</td>
                  <td className="num">{formatarReais(p.precoCentavos)}</td>
                  <td>
                    <button
                      className={`etiqueta ${p.disponivel ? 'verde' : 'vermelha'}`}
                      style={{ border: 'none', cursor: 'pointer' }}
                      type="button"
                      title="Clique para mudar"
                      onClick={() => painel.salvarProduto({ ...p, disponivel: !p.disponivel }).then((r) => !r.ok && setErroServidor(r.erro))}
                    >
                      {p.disponivel ? 'Disponível' : 'Indisponível'}{p.estoqueControlado ? ` · ${p.estoque!==null&&p.estoque!==undefined?p.estoque:Object.values(p.estoqueVariacoes??{}).reduce((a,b)=>a+b,0)} em estoque` : ''}
                    </button>
                  </td>
                  <td>
                    {removendo === p.id ? (
                      <div className="acoes">
                        <button
                          className="botao perigo pequeno"
                          type="button"
                          onClick={() => {
                            painel.removerProduto(p.id).then((r) => !r.ok && setErroServidor(r.erro));
                            setRemovendo(null);
                          }}
                        >
                          Remover
                        </button>
                        <button className="botao texto pequeno" type="button" onClick={() => setRemovendo(null)}>
                          Voltar
                        </button>
                      </div>
                    ) : (
                      <div className="acoes">
                        <button className="botao texto pequeno" type="button" onClick={() => editar(p)}>
                          Editar
                        </button>
                        <button className="botao texto pequeno" type="button" onClick={() => setRemovendo(p.id)}>
                          Remover
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Cartao>
    </>
  );
}
