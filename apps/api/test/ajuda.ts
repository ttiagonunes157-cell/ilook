import assert from 'node:assert/strict';
import { aceitesAtuais, validarCPF } from '@ilook/shared';
import { construirApp } from '../src/app';
import { conectarPGlite } from '../src/banco';
import { migrar } from '../src/banco/migrar';
import { lerConfig } from '../src/config';
import { prepararCofre } from '../src/cofre';
import { EnviadorPushDeTeste } from '../src/avisos/push';
import { ClienteMercadoPagoFicticio } from '../src/mercadopago/cliente';

/** Sobe a API inteira com um PostgreSQL na memória (PGlite) e o Mercado Pago fictício. */
export async function subirApi(opcoes: { mapas?: import('../src/mapas').ServicoMapas; payouts?: any; banco?: import('../src/banco').Banco; googleTeste?:import('../src/servicos/google').Verificador } = {}) {
  const config = lerConfig({ NODE_ENV: 'test' });
  prepararCofre(config);
  const banco = opcoes.banco ?? await conectarPGlite();
  await migrar(banco);
  const mp = new ClienteMercadoPagoFicticio();
  const push = new EnviadorPushDeTeste();
  const app = await construirApp({ banco, mp, push, config, mapas: opcoes.mapas, payouts: opcoes.payouts, googleTeste:opcoes.googleTeste });

  async function chamar(metodo: string, url: string, token?: string, corpo?: unknown, headers: Record<string, string> = {}) {
    const r = await app.inject({
      method: metodo as any,
      url,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      payload: corpo as any,
    });
    let json: any = null;
    try {
      json = r.body ? JSON.parse(r.body) : null;
    } catch {
      json = r.body;
    }
    return { status: r.statusCode, json };
  }

  return { app, banco, mp, push, config, chamar, fechar: async () => (await app.close(), await banco.fechar()) };
}

export const CLIENTE = {
  nome: 'Bia Cliente',
  cpf: '529.982.247-25',
  nascimento: '01/01/1990',
  celular: '(37) 99999-1234',
  email: 'bia@teste.com',
  senha: 'abc12345',
  confirmacao: 'abc12345',
  aceites: aceitesAtuais('CLIENTE'),
};

export const LOJISTA = {
  tipoDocumento: 'CNPJ',
  documento: '12.ABC.345/01DE-35',
  razaoSocial: 'Loja Teste Ltda',
  cep: '35500-001',
  logradouro: 'Rua Goiás',
  numero: '10',
  complemento: '',
  bairro: 'Centro',
  cidade: 'Divinópolis',
  uf: 'MG',
  respNome: 'Lia Lojista',
  respCpf: '111.444.777-35',
  respNascimento: '05/05/1985',
  respCelular: '(37) 98888-1234',
  respEmail: 'lia@loja.com',
  senha: 'abc12345',
  confirmacao: 'abc12345',
  nomeFantasia: 'Moda da Lia',
  categoria: 'Moda',
  telefone: '(37) 3222-1234',
  descricao: 'Roupas',
  plano: 'ESSENCIAL',
  recebimento: 'PIX',
  chavePix: '12.ABC.345/01DE-35',
  banco: '',
  agencia: '',
  conta: '',
  tipoConta: '',
  aceites: aceitesAtuais('LOJISTA'),
  declaracao: true,
};

export const ENDERECO = {
  cep: '35500-001',
  logradouro: 'Rua Goiás',
  numero: '500',
  complemento: 'Apto 2',
  bairro: 'Centro',
  cidade: 'Divinópolis',
  uf: 'MG',
};

/**
 * Assina o plano e aprova a 1ª mensalidade pelo mesmo caminho do Mercado Pago:
 * checkout criado → webhooks assinados (subscription_preapproval e subscription_authorized_payment).
 */
export async function ativarMensalidade(api: Awaited<ReturnType<typeof subirApi>>, tokenLoja: string) {
  const inicio = await api.chamar('POST', '/minha-loja/assinatura', tokenLoja, {});
  if (inicio.status !== 200) throw new Error(`assinatura não iniciou: ${JSON.stringify(inicio.json)}`);
  const lojaId = (await api.chamar('GET', '/minha-loja', tokenLoja)).json.id;
  const r = await api.chamar('POST', `/dev/assinatura/${lojaId}`, tokenLoja, {});
  if (r.status !== 200) throw new Error(`webhooks da assinatura falharam: ${JSON.stringify(r.json)}`);
  const estado = (await api.chamar('GET', '/minha-loja/assinatura', tokenLoja)).json;
  if (estado.status !== 'ATIVA') throw new Error(`mensalidade não ficou ativa: ${JSON.stringify(estado)}`);
}

export type Api = Awaited<ReturnType<typeof subirApi>>;

/** CPF válido a partir de 9 números (para criar várias contas). */
export function cpf(n: number): string {
  const base = String(100000000 + n * 7919).slice(-9);
  const d = base.split('').map(Number);
  const dv = (arr: number[], peso: number) => {
    const r = (arr.reduce((s, x, i) => s + x * (peso - i), 0) * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = dv(d, 10);
  const c = `${base}${d1}${dv([...d, d1], 11)}`;
  assert.ok(validarCPF(c).ok, `cpf gerado inválido ${c}`);
  return c;
}

/** Nome só com letras (o cadastro não aceita números no nome). */
export const letras = (n: number) => {
  let s = '';
  for (let x = n + 1; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(97 + ((x - 1) % 26)) + s;
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const cliente = (n: number) => ({ ...CLIENTE, nome: `Cliente Sil${letras(n).toLowerCase()}`, cpf: cpf(n), email: `cliente${n}@teste.com` });

export async function entrar(api: Api, email: string, senha: string, ip = '127.0.0.1') {
  const r = await api.app.inject({ method: 'POST', url: '/sessoes', payload: { email, senha }, remoteAddress: ip });
  return { status: r.statusCode, json: r.json() };
}

export async function admin(api: Api) {
  const r = await api.chamar('POST', '/contas/cliente', undefined, cliente(900));
  await api.banco.query('update usuarios set admin = true where id = $1', [r.json.usuario.id]);
  return r.json.token as string;
}

/** Loja aprovada, ativada (pedido teste), com mensalidade ativa e aberta, com um produto. */
export async function lojaAberta(api: Api, tokenAdmin: string, dados = LOJISTA) {
  const { chamar } = api;
  const loj = await chamar('POST', '/contas/lojista', undefined, dados);
  assert.equal(loj.status, 201, JSON.stringify(loj.json));
  const tokenLoja = loj.json.token as string;
  const lojaId = loj.json.usuario.loja.id as string;
  await chamar('POST', `/admin/lojas/${lojaId}/decisao`, tokenAdmin, { aprovar: true });
  const produto = (await chamar('POST', '/minha-loja/produtos', tokenLoja, { nome: 'Boné', precoCentavos: 3990 })).json;
  const teste = (await chamar('POST', '/minha-loja/pedido-teste', tokenLoja)).json;
  for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
    await chamar('POST', `/minha-loja/pedidos/${teste.id}/status`, tokenLoja, { para });
  }
  const [cidade]=await api.banco.query<{municipio_ibge:string}>('select municipio_ibge from lojas where id=$1',[lojaId]);
  const horarios=Object.fromEntries(['seg','ter','qua','qui','sex','sab','dom'].map((d)=>[d,{abre:'00:00',fecha:'00:00'}]));
  await api.banco.query(`insert into operacao_cidades
    (municipio_ibge,ativo,centro_lat,centro_lng,raio_cobertura_km,modalidades,max_entregadores,max_pedidos_abertos,horarios,revisao_juridica_externa,responsavel_revisao)
    values ($1,true,-20.15,-44.89,100,array['BICICLETA','MOTO','CARRO'],100,1000,$2::jsonb,true,'Responsável jurídico de teste')
    on conflict(municipio_ibge) do update set ativo=true,centro_lat=-20.15,centro_lng=-44.89,raio_cobertura_km=100,
      modalidades=array['BICICLETA','MOTO','CARRO'],max_entregadores=100,max_pedidos_abertos=1000,horarios=excluded.horarios,
      revisao_juridica_externa=true,responsavel_revisao=excluded.responsavel_revisao`,[cidade.municipio_ibge,JSON.stringify(horarios)]);
  await ativarMensalidade(api, tokenLoja);
  assert.equal((await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: true })).status, 200);
  return { tokenLoja, lojaId, produtoId: produto.id as string };
}

export async function pedidoPago(api: Api, tokenCliente: string, lojaId: string, produtoId: string) {
  const p = await api.chamar('POST', '/pedidos', tokenCliente, { lojaId, pagamento: 'PIX', itens: [{ produtoId, quantidade: 1 }], endereco: ENDERECO });
  assert.equal(p.status, 201, JSON.stringify(p.json));
  assert.equal((await api.chamar('POST', `/dev/pagar/${p.json.id}`, tokenCliente)).status, 200);
  return p.json as { id: string; codigoEntrega: string };
}

