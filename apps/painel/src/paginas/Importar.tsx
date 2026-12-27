import { useMemo, useState } from 'react';
import { chaveDeArquivo, chaveDeProduto, formatarReais, LIMITE_IMPORTACAO, lerPlanilhaProdutos, modeloPlanilhaProdutos, prepararImportacao } from '@ilook/shared';
import { api, ErroApi } from '../api';
import { usePainel } from '../dados';
import { cabecalhoPlanilha, type CampoPlanilha } from '@ilook/shared';
import { lerCsv, lerXlsx } from '../xlsx';

type Previa = { criar: number; atualizar: number; erros: { indice: number; erro: string }[]; acoes: ('CRIAR' | 'ATUALIZAR' | 'ERRO')[] };
type MeuProduto = { id: string; nome: string; codigo: string; fotoUrl: string | null };

const ROTULO_ACAO = { CRIAR: 'Novo', ATUALIZAR: 'Atualiza', ERRO: 'Erro' } as const;
const ROTULO_CAMPO: Record<string, string> = { codigo: 'Código', nome: 'Nome', preco: 'Preço', descricao: 'Descrição', opcoes: 'Tamanho ou opção', cor:'Cor', disponivel: 'Estoque' };

/**
 * Lojas grandes: cadastrar o estoque de uma vez. 1) Colar a planilha (ou mandar CSV) e importar;
 * 2) mandar as fotos em lote, cada arquivo com o código ou o nome do produto.
 */
export function Importar() {
  const painel = usePainel();
  const [texto, setTexto] = useState('');
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState('');

  const [mapa,mapear]=useState<Partial<Record<CampoPlanilha,number>>>({});
  const cabecalho=useMemo(()=>cabecalhoPlanilha(texto),[texto]);
  const planilha = useMemo(() => (texto.trim() ? lerPlanilhaProdutos(texto,mapa) : null), [texto,mapa]);
  const paraEnviar = planilha ? prepararImportacao(planilha) : [];
  let proximoIndice = 0;
  const indicesEnvio = planilha?.produtos.map(p => p.erro ? -1 : proximoIndice++);

  const falha = (e: unknown) => setErro(e instanceof ErroApi ? e.message : 'Sem conexão com o servidor. Tente de novo.');

  async function conferir() {
    setErro('');
    setFeito('');
    setOcupado(true);
    try {
      setPrevia(await api<Previa>('POST', '/minha-loja/produtos/importar', { produtos: paraEnviar, simular: true }));
    } catch (e) {
      falha(e);
    } finally {
      setOcupado(false);
    }
  }

  async function importar() {
    setErro('');
    setOcupado(true);
    try {
      const r = await api<Previa>('POST', '/minha-loja/produtos/importar', { produtos: paraEnviar });
      setFeito(`${r.criar} produto(s) novo(s) e ${r.atualizar} atualizado(s).${r.erros.length ? ` ${r.erros.length} ficaram de fora por erro.` : ''}`);
      setPrevia(null);
      setTexto('');
      await painel.recarregarProdutos?.();
    } catch (e) {
      falha(e);
    } finally {
      setOcupado(false);
    }
  }

  function baixarModelo() {
    const blob = new Blob(['﻿' + modeloPlanilhaProdutos()], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'modelo-produtos-ilook.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function lerArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    setTexto('');mapear({});setFeito('');
    setPrevia(null);
    setErro('');
    if (arquivo.size > 2_000_000) {
      setErro('Divida o arquivo em lotes de até 2 MB e mil produtos.');
      return;
    }
    if (/\.xls$/i.test(arquivo.name)) {
      setErro('Arquivo do Excel: abra a planilha, selecione as colunas, copie (Ctrl+C) e cole aqui. Ou salve como CSV.');
      return;
    }
    setOcupado(true);
    try {
      const bytes=new Uint8Array(await arquivo.arrayBuffer());
      setTexto(/\.xlsx$/i.test(arquivo.name)?lerXlsx(bytes):lerCsv(bytes));
    }
    catch { setErro('Confira o arquivo. Use CSV ou XLSX de uma aba visível, sem fórmulas, células mescladas ou macros. Limite de 2 MB.'); }
    finally{setOcupado(false);}
  }

  const errosLocais = (planilha?.produtos ?? []).filter((p) => p.erro);

  return (
    <>
      <div className="topo-pagina">
        <div>
          <h1>Importar produtos</h1>
          <p>Para lojas com muitas peças: cadastre tudo de uma vez pela planilha e mande as fotos em lote.</p>
        </div>
      </div>

      <section className="cartao">
        <h2>1. Cole a sua planilha</h2>
        <p className="pequeno suave">
          No Excel ou no Google Planilhas, selecione as colunas (com o cabeçalho), copie (Ctrl+C) e cole aqui (Ctrl+V). Precisa ter
          pelo menos <strong>nome</strong> e <strong>preço</strong>. Também entendemos código (SKU), descrição, tamanhos ou cores e
          estoque. Repita o mesmo código, nome e preço em uma linha por opção, incluindo as esgotadas com saldo zero.
          Sem quantidades, a grade e o saldo já controlados serão preservados.
        </p>
        <div className="acoes" style={{ margin: '10px 0' }}>
          <button className="botao secundario pequeno" type="button" onClick={baixarModelo}>
            Baixar planilha modelo
          </button>
          <label className="botao secundario pequeno">
            Escolher CSV ou Excel (.xlsx)
            <input type="file" accept=".csv,.txt,.tsv,.xlsx" hidden disabled={ocupado} onChange={(e) => {void lerArquivo(e.target.files?.[0]); e.target.value='';}} />
          </label>
        </div>
        <textarea
          onPaste={(e) => {
            if (e.clipboardData.getData('text').length + texto.length -
                (e.currentTarget.selectionEnd - e.currentTarget.selectionStart) > 2_000_000) {
              e.preventDefault();
              setPrevia(null);
              setErro('O texto é grande demais. Cole até 2 milhões de caracteres por vez.');
            }
          }}
          disabled={ocupado}
          className="campo-grande"
          aria-label="Planilha de produtos"
          rows={8}
          placeholder={'Código\tNome\tPreço\tTamanhos\tEstoque\nCAM-001\tCamiseta básica azul\t49,90\tP\t10'}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            mapear({});
            setErro('');
            setPrevia(null);
            setFeito('');
          }}
        />

        {planilha && (
          <>
            {!!cabecalho.length && <fieldset disabled={ocupado} style={{border:'1px solid #ced8ed',borderRadius:12,margin:'14px 0',padding:12,minWidth:0}}>
              <legend>Mapear colunas</legend>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(180px,100%),1fr))',gap:12}}>
                {(Object.keys(ROTULO_CAMPO) as CampoPlanilha[]).map(c=><label key={c}>{ROTULO_CAMPO[c]}
                  <select style={{width:'100%',padding:8,marginTop:4}} value={mapa[c]??''} onChange={e=>{
                    const novo={...mapa};
                    if(e.target.value==='')delete novo[c]; else novo[c]=Number(e.target.value);
                    mapear(novo);setPrevia(null);setErro('');setFeito('');
                  }}>
                    <option value="">Automático</option>
                    {c!=='nome'&&c!=='preco'&&<option value="-1">Ignorar</option>}
                    {cabecalho.slice(0,64).map((nome,i)=><option key={i} value={i}>{i+1} · {nome.slice(0,60)}</option>)}
                  </select>
                </label>)}
              </div>
              <p className="pequeno suave">Confira a prévia antes de enviar. No Excel, formate códigos com zeros à esquerda como texto.</p>
            </fieldset>}
            <p className="pequeno" style={{ marginTop: 10 }}>
              Entendi: {Object.entries(planilha.colunas).map(([campo, coluna]) => `${ROTULO_CAMPO[campo] ?? campo} = coluna “${coluna}”`).join(' · ')}
            </p>
            {planilha.avisos.map((a) => (
              <p key={a} className="aviso-conexao">
                {a}
              </p>
            ))}
            <div className="tabela-rolavel">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Linha</th>
                    <th>Código</th>
                    <th>Produto</th>
                    <th>Opções</th>
                    <th>Saldo</th>
                    <th>Preço</th>
                    <th>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {planilha.produtos.slice(0, 200).map((p, i) => {
                    const indiceEnvio = indicesEnvio?.[i] ?? -1;
                    const acao = p.erro ? 'ERRO' : previa?.acoes[indiceEnvio];
                    const erroServidor = previa?.erros.find((e) => e.indice === indiceEnvio)?.erro;
                    return (
                      <tr key={i} className={acao === 'ERRO' ? 'linha-erro' : ''}>
                        <td>{p.linhas.join(', ')}</td>
                        <td>{p.codigo || '—'}</td>
                        <td>{p.nome || '—'}</td>
                        <td>{p.variacoes.join(', ') || '—'}</td>
                        <td>{p.estoqueVariacoes?Object.entries(p.estoqueVariacoes).map(([k,q])=>k+' × '+q).join(', '):p.estoque??'—'}</td>
                        <td>{p.precoCentavos ? formatarReais(p.precoCentavos) : '—'}</td>
                        <td>
                          {acao ? ROTULO_ACAO[acao] : p.disponivel ? 'Disponível' : 'Pausado (sem estoque)'}
                          {(p.erro || erroServidor) && <div className="campo-erro">{p.erro ?? erroServidor}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {planilha.produtos.length > 200 && <p className="pequeno suave">Mostrando 200 de {planilha.produtos.length} produtos.</p>}
            {errosLocais.length > 0 && <p className="pequeno">{errosLocais.length} linha(s) com erro ficam de fora. Corrija na planilha e cole de novo.</p>}
          </>
        )}

        {erro && <p className="erro-geral">{erro}</p>}
        {feito && (
          <p className="aviso-sucesso" role="status">
            ✓ {feito}
          </p>
        )}
        <div className="acoes" style={{ marginTop: 12 }}>
          {!previa ? (
            <button className="botao" type="button" disabled={ocupado || !paraEnviar.length || paraEnviar.length > LIMITE_IMPORTACAO} onClick={conferir}>
              {ocupado ? 'Conferindo...' : `Conferir ${paraEnviar.length} produto(s)`}
            </button>
          ) : (
            <button className="botao" type="button" disabled={ocupado || previa.criar + previa.atualizar === 0} onClick={importar}>
              {ocupado ? 'Importando...' : `Importar: ${previa.criar} novo(s), ${previa.atualizar} atualizado(s)`}
            </button>
          )}
        </div>
      </section>

      <FotosEmLote />
    </>
  );
}

type Par = { arquivo: File; produto: MeuProduto | null; estado: 'esperando' | 'enviando' | 'ok' | 'erro'; erro?: string };

/** Fotos em lote: cada arquivo acha o produto pelo nome (CAM-001.jpg → código CAM-001, ou o nome do produto). */
function FotosEmLote() {
  const [pares, setPares] = useState<Par[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  async function escolher(arquivos: FileList | null) {
    setErro('');
    if (!arquivos?.length) return;
    try {
      const produtos = await api<MeuProduto[]>('GET', '/minha-loja/produtos');
      const porChave = new Map<string, MeuProduto>();
      for (const p of produtos) {
        porChave.set(chaveDeProduto(p.nome), p);
        if (p.codigo) porChave.set(chaveDeProduto(p.codigo), p);
      }
      setPares([...arquivos].filter((a) => a.type.startsWith('image/')).map((a) => ({ arquivo: a, produto: porChave.get(chaveDeArquivo(a.name)) ?? null, estado: 'esperando' })));
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Sem conexão com o servidor.');
    }
  }

  async function enviar() {
    setEnviando(true);
    for (let i = 0; i < pares.length; i++) {
      const par = pares[i];
      if (!par.produto || par.estado === 'ok') continue;
      setPares((l) => l.map((x, j) => (j === i ? { ...x, estado: 'enviando' } : x)));
      try {
        const imagemBase64 = await reduzir(par.arquivo);
        await api('PUT', `/minha-loja/produtos/${par.produto.id}/foto`, { imagemBase64 });
        setPares((l) => l.map((x, j) => (j === i ? { ...x, estado: 'ok' } : x)));
      } catch (e) {
        const msg = e instanceof ErroApi ? e.message : 'Falhou.';
        setPares((l) => l.map((x, j) => (j === i ? { ...x, estado: 'erro', erro: msg } : x)));
      }
    }
    setEnviando(false);
  }

  const casados = pares.filter((p) => p.produto).length;
  const enviados = pares.filter((p) => p.estado === 'ok').length;
  return (
    <section className="cartao">
      <h2>2. Fotos em lote</h2>
      <p className="pequeno suave">
        Dê a cada foto o <strong>código</strong> do produto como nome do arquivo (ex.: <code>CAM-001.jpg</code>) ou o nome do produto
        (ex.: <code>Camiseta básica azul.jpg</code>). Depois escolha todas de uma vez: cada uma vai para o seu produto. As fotos são
        reduzidas aqui mesmo antes de enviar.
      </p>
      <label className="botao secundario pequeno" style={{ marginTop: 8 }}>
        Escolher fotos
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => escolher(e.target.files)} />
      </label>
      {erro && <p className="erro-geral">{erro}</p>}
      {pares.length > 0 && (
        <>
          <p className="pequeno" style={{ marginTop: 10 }}>
            {casados} de {pares.length} foto(s) acharam o produto{enviados ? ` · ${enviados} enviada(s)` : ''}.
          </p>
          <div className="barra" aria-hidden>
            <div style={{ width: `${casados ? (enviados / casados) * 100 : 0}%` }} />
          </div>
          <ul className="lista-fotos">
            {pares.map((p, i) => (
              <li key={i} className={p.produto ? '' : 'linha-erro'}>
                <span>{p.arquivo.name}</span>
                <span>→ {p.produto ? p.produto.nome : 'nenhum produto com este código ou nome'}</span>
                <span>{p.estado === 'ok' ? '✓' : p.estado === 'enviando' ? '...' : p.estado === 'erro' ? p.erro : ''}</span>
              </li>
            ))}
          </ul>
          <button className="botao" type="button" disabled={enviando || casados === enviados} onClick={enviar} style={{ marginTop: 10 }}>
            {enviando ? `Enviando ${enviados + 1} de ${casados}...` : `Enviar ${casados - enviados} foto(s)`}
          </button>
        </>
      )}
    </section>
  );
}

/** Recorta no centro (quadrado) e reduz para 800 px em JPEG, como o app faz. */
async function reduzir(arquivo: File): Promise<string> {
  const bitmap = await createImageBitmap(arquivo);
  const lado = Math.min(bitmap.width, bitmap.height);
  const alvo = Math.min(800, lado);
  const canvas = document.createElement('canvas');
  canvas.width = alvo;
  canvas.height = alvo;
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - lado) / 2, (bitmap.height - lado) / 2, lado, lado, 0, 0, alvo, alvo);
  return canvas.toDataURL('image/jpeg', 0.75).replace(/^data:[^,]+,/, '');
}
