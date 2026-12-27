import assert from 'node:assert/strict';
import { cnhValida, aceitesAtuais } from '@ilook/shared';
import { cpf, letras, type Api } from './ajuda';

/** Número de CNH válido (procura os 2 dígitos verificadores). */
function cnh(n: number) {
  const base = String(100000000 + n * 104729).slice(-9);
  for (let d = 0; d < 100; d++) {
    const c = base + String(d).padStart(2, '0');
    if (cnhValida(c)) return c;
  }
  throw new Error('sem CNH');
}

export const LOJA_LAT = -20.1446;
export const LOJA_LNG = -44.8912;

export function dadosEntregador(n: number) {
  const c = cpf(300 + n);
  return {
    nome: `Entregador Sil${letras(n).toLowerCase()}`,
    cpf: c,
    nascimento: '10/10/1990',
    celular: '(37) 99876-5432',
    email: `entregador${n}@teste.com`,
    senha: 'abc12345',
    confirmacao: 'abc12345',
    veiculo: 'MOTO',
    placa: 'ABC1D23',
    cnh: cnh(n),
    categoriaCnh: 'A',
    primeiraHabilitacao: '01/01/2015',
    chavePix: c,
    declaracao: true,
    aceites: aceitesAtuais('ENTREGADOR'),
  };
}

/** Entregador aprovado, disponível e parado perto da loja. */
export async function entregadorPronto(api: Api, tokenAdmin: string, n: number, posicao = { lat: LOJA_LAT + 0.005, lng: LOJA_LNG }) {
  const { chamar } = api;
  const r = await chamar('POST', '/contas/entregador', undefined, dadosEntregador(n));
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const token = r.json.token as string;
  assert.equal(r.json.usuario.entregador.situacao, 'EM_ANALISE');
  assert.equal((await chamar('PATCH', '/entregador/eu', token, { disponivel: true })).status, 409, 'sem aprovação não fica disponível');
  const id = r.json.usuario.entregador.id as string;
  const tipos = ['IDENTIDADE_FRENTE','IDENTIDADE_VERSO','SELFIE','COMPROVANTE_ENDERECO','CNH_FRENTE','CRLV','CURSO_MOTOFRETE'];
  for (const tipo of tipos) {
    assert.equal((await chamar('POST','/entregador/documentos',token,{tipo,mime:'image/jpeg',imagemBase64:'A'.repeat(160)})).status,201,`envia ${tipo}`);
    assert.equal((await chamar('PATCH',`/admin/entregadores/${id}/documentos/${tipo}`,tokenAdmin,{decisao:'APROVADO'})).status,200,`revisa ${tipo}`);
  }
  const aprovado = await chamar('POST', `/admin/entregadores/${id}/decisao`, tokenAdmin, { decisao: 'APROVADO' });
  assert.equal(aprovado.status, 200, JSON.stringify(aprovado.json));
  assert.equal((await chamar('PATCH', '/entregador/eu', token, { disponivel: true })).status,409,'ficar online requer consentimento de localização');
  assert.equal((await chamar('POST','/entregador/localizacao/consentimento',token,{aceito:true})).status,200);
  assert.equal((await chamar('PATCH', '/entregador/eu', token, { disponivel: true })).json.disponivel, true);
  assert.equal((await chamar('PUT', '/entregador/posicao', token, posicao)).status, 204);
  return token;
}
