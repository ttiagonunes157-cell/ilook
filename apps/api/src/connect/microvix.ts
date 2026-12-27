import type { Origem, SaldoExterno } from './catalogo';

// LinxProdutosDetalhes v246. Recebe colunas já decodificadas como texto.
// Não abrir XML, conectar ao fornecedor ou publicar saldos neste módulo.
function inteiro(valor: unknown) {
  if (typeof valor !== 'string' || !/^\d{1,19}$/.test(valor) || BigInt(valor)>9223372036854775807n) {
    throw new Error('Identificador ou revisão inválida.');
  }
  return String(BigInt(valor));
}

function centavos(valor: unknown) {
  const partes = typeof valor === 'string' && /^(\d{1,6})(?:[.,](\d{1,2})0{0,2})?$/.exec(valor);
  if (!partes) throw new Error('Preço inválido ou com fração de centavo.');
  const preco = Number(partes[1])*100 + Number((partes[2] ?? '').padEnd(2,'0'));
  if (preco<1 || preco>10_000_000) throw new Error('Preço fora dos limites.');
  return preco;
}

/** O vínculo vem do servidor. Não aceitar loja, empresa ou filial de um payload do cliente. */
export function lerDetalheMicrovix(vinculo: Origem & { sistema:'microvix'; documentoEmpresa: string },
  linha: Readonly<Record<string,unknown>>): SaldoExterno {
  const {documentoEmpresa, sistema, conta, lojaId, filialId, empresa} = vinculo;
  if (sistema!=='microvix' || !lojaId || !filialId || !/^\d{14}$/.test(documentoEmpresa) ||
      linha.cnpj_emp!==documentoEmpresa || inteiro(linha.portal)!==conta || inteiro(linha.empresa)!==empresa) {
    throw new Error('Origem Microvix incompatível com a filial.');
  }
  const saldo = linha.quantidade;
  if (typeof saldo!=='string' || !/^\d{1,7}(?:[.,]0{1,4})?$/.test(saldo) || Number(saldo.replace(',','.'))>1_000_000) {
    throw new Error('Conferir saldo de peças na origem.');
  }
  return {
    origem:{sistema,conta,lojaId,filialId,empresa},
    produtoExterno:inteiro(linha.cod_produto), revisao:inteiro(linha.timestamp),
    fisico:Number(saldo.replace(',','.')), precoCentavos:centavos(linha.preco_venda),
  };
}
