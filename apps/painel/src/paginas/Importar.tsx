import { useMemo, useState } from 'react';
import { chaveDeArquivo, chaveDeProduto, formatarReais, LIMITE_IMPORTACAO, lerPlanilhaProdutos, modeloPlanilhaProdutos } from '@ilook/shared';
import { api, ErroApi } from '../api';
import { usePainel } from '../dados';

type Previa = { criar: number; atualizar: number; erros: { indice: number; erro: string }[]; acoes: ('CRIAR' | 'ATUALIZAR' | 'ERRO')[] };
type MeuProduto = { id: string; nome: string; codigo: string; fotoUrl: string | null };

const ROTULO_ACAO = { CRIAR: 'Novo', ATUALIZAR: 'Atualiza', ERRO: 'Erro' } as const;
const ROTULO_CAMPO: Record<string, string> = { codigo: 'Código', nome: 'Nome', preco: 'Preço', descricao: 'Descrição', opcoes: 'Tamanhos/cores', disponivel: 'Estoque' };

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

  const planilha = useMemo(() => (texto.trim() ? lerPlanilhaProdutos(texto) : null), [texto]);
  const paraEnviar = (planilha?.produtos ?? [])
    .filter((p) => !p.erro)
    .map((p) => ({ codigo: p.codigo, nome: p.nome, precoCentavos: p.precoCentavos, descricao: p.descricao, variacoes: p.variacoes, disponivel: p.disponivel, estoqueControlado: p.estoqueControlado ?? false, estoque: p.estoque ?? null, estoqueVariacoes: p.estoqueVariacoes ?? {} }));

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
    if (/\.(xlsx|xls)$/i.test(arquivo.name)) {
      setErro('Arquivo do Excel: abra a planilha, selecione as colunas, copie (Ctrl+C) e cole aqui. Ou salve como CSV.');
      return;
    }
    setPrevia(null);
    setTexto(await arquivo.text());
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
          estoque. Linhas da mesma peça em tamanhos diferentes viram <strong>um produto só</strong>, com uma foto para todos.
        </p>
        <div className="acoes" style={{ margin: '10px 0' }}>
          <button className="botao secundario pequeno" type="button" onClick={baixarModelo}>
            Baixar planilha modelo
          </button>
          <label className="botao secundario pequeno">
            Escolher arquivo CSV
            <input type="file" accept=".csv,.txt,.tsv,.xlsx,.xls" hidden onChange={(e) => lerArquivo(e.target.files?.[0])} />
          </label>
        </div>
        <textarea
          className="campo-grande"
          aria-label="Planilha de produtos"
          rows={8}
          placeholder={'Código\tNome\tPreço\tTamanhos\tEstoque\nCAM-001\tCamiseta básica azul\t49,90\tP\t10'}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setPrevia(null);
            setFeito('');
          }}
        />

        {planilha && (
          <>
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
                    <th>Preço</th>
                    <th>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {planilha.produtos.slice(0, 200).map((p, i) => {
                    const indiceEnvio = paraEnviar.findIndex((x) => x.nome === p.nome && x.codigo === p.codigo);
                    const acao = p.erro ? 'ERRO' : previa?.acoes[indiceEnvio];
                    const erroServidor = previa?.erros.find((e) => e.indice === indiceEnvio)?.erro;
                    return (
                      <tr key={i} className={acao === 'ERRO' ? 'linha-erro' : ''}>
                        <td>{p.linhas.join(', ')}</td>
                        <td>{p.codigo || '—'}</td>
                        <td>{p.nome || '—'}</td>
                        <td>{p.variacoes.join(', ') || '—'}</td>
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
