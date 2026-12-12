import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buscarCEP,
  categoriaPermite,
  cnhValida,
  cnpjValido,
  cpfValido,
  errosDoFormulario,
  identificarChavePix,
  semErros,
  identificarDocumento,
  mesmoTitular,
  validarAgencia,
  validarCategoriaCNH,
  validarCEP,
  validarChavePix,
  validarCNH,
  validarCNPJ,
  validarCodigoBanco,
  validarConta,
  validarCPF,
  validarDataDesde,
  validarEmail,
  validarNascimento,
  validarNomeCompleto,
  validarPlaca,
  validarSenha,
  validarTelefone,
  validarTitularidadeChavePix,
} from '../src/index';

const HOJE = new Date(Date.UTC(2026, 11, 7)); // 07/12/2026

test('CPF', () => {
  assert.equal(cpfValido('529.982.247-25'), true);
  assert.equal(cpfValido('52998224725'), true);
  assert.equal(cpfValido('529.982.247-24'), false);
  assert.equal(cpfValido('111.111.111-11'), false);
  assert.equal(cpfValido('123'), false);
  assert.equal(validarCPF('').ok, false);
  assert.deepEqual(validarCPF('529.982.247-25'), { ok: true });
});

test('CNPJ numérico e alfanumérico', () => {
  assert.equal(cnpjValido('00.000.000/0001-91'), true);
  assert.equal(cnpjValido('11.222.333/0001-81'), true);
  assert.equal(cnpjValido('11.222.333/0001-82'), false);
  assert.equal(cnpjValido('12.ABC.345/01DE-35'), true);
  assert.equal(cnpjValido('12.abc.345/01de-35'), true, 'aceita minúsculas');
  assert.equal(cnpjValido('12.ABC.345/01DE-00'), false);
  assert.equal(cnpjValido('12.ABC.345/01DE-3A'), false, 'dígitos verificadores são numéricos');
  assert.equal(cnpjValido('00.000.000/0000-00'), false);
  assert.equal(validarCNPJ('12.ABC.345/01DE-3A').ok, false);
});

test('identifica CPF ou CNPJ e confere titularidade', () => {
  assert.equal(identificarDocumento('529.982.247-25'), 'CPF');
  assert.equal(identificarDocumento('12.ABC.345/01DE-35'), 'CNPJ');
  assert.equal(identificarDocumento('529.982.247-24'), null);
  assert.equal(mesmoTitular('529.982.247-25', '52998224725'), true);
  assert.equal(mesmoTitular('12.abc.345/01de-35', '12ABC34501DE35'), true);
  assert.equal(mesmoTitular('', ''), false);
});

test('telefone e e-mail', () => {
  assert.equal(validarTelefone('(37) 99999-1234').ok, true);
  assert.equal(validarTelefone('+55 37 99999-1234').ok, true);
  assert.equal(validarTelefone('(20) 99999-1234').ok, false, 'DDD 20 não existe');
  assert.equal(validarTelefone('(37) 3222-1234').ok, false, 'fixo quando exige celular');
  assert.equal(validarTelefone('(37) 3222-1234', { exigirCelular: false }).ok, true);
  assert.equal(validarTelefone('(37) 99999-999').ok, false);
  assert.equal(validarEmail('nome@email.com').ok, true);
  assert.equal(validarEmail('nome@email').ok, false);
  assert.equal(validarEmail('nome@@email.com').ok, false);
  assert.equal(validarEmail('nome@email..com').ok, false);
});

test('CEP e ViaCEP', async () => {
  assert.equal(validarCEP('35500-001').ok, true);
  assert.equal(validarCEP('3550000').ok, false);
  assert.equal(validarCEP('00000-000').ok, false);

  let urlChamada = '';
  const encontrado = await buscarCEP('35500-001', async (url) => {
    urlChamada = url;
    return { ok: true, json: async () => ({ logradouro: 'Rua Exemplo', bairro: 'Centro', localidade: 'Cidade', uf: 'MG' }) };
  });
  assert.equal(urlChamada, 'https://viacep.com.br/ws/35500001/json/');
  assert.deepEqual(encontrado, { cep: '35500001', logradouro: 'Rua Exemplo', bairro: 'Centro', cidade: 'Cidade', uf: 'MG' });

  const inexistente = await buscarCEP('99999-999', async () => ({ ok: true, json: async () => ({ erro: 'true' }) }));
  assert.equal(inexistente, null);

  let chamou = false;
  const invalido = await buscarCEP('123', async () => {
    chamou = true;
    return { ok: true, json: async () => ({}) };
  });
  assert.equal(invalido, null);
  assert.equal(chamou, false, 'não consulta CEP inválido');
});

test('placa, CNH e categoria', () => {
  assert.equal(validarPlaca('ABC-1234').ok, true);
  assert.equal(validarPlaca('abc1d23').ok, true);
  assert.equal(validarPlaca('AB12345').ok, false);

  // Monta um número válido pelo mesmo algoritmo e confere que um dígito trocado falha.
  const base = '123456789';
  let s = 0;
  for (let i = 0; i < 9; i++) s += Number(base[i]) * (9 - i);
  let d1 = s % 11;
  let desconto = 0;
  if (d1 >= 10) {
    d1 = 0;
    desconto = 2;
  }
  s = 0;
  for (let i = 0; i < 9; i++) s += Number(base[i]) * (i + 1);
  const r = s % 11;
  const d2 = r >= 10 ? 0 : r - desconto;
  const valida = `${base}${d1}${d2}`;
  assert.equal(cnhValida(valida), true);
  assert.equal(cnhValida(`${base}${d1}${(d2 + 1) % 10}`), false);
  assert.equal(cnhValida('11111111111'), false);
  assert.equal(validarCNH('123').ok, false);

  assert.equal(validarCategoriaCNH('AB').ok, true);
  assert.equal(validarCategoriaCNH('F').ok, false);
  assert.equal(categoriaPermite('A', 'MOTO'), true);
  assert.equal(categoriaPermite('AB', 'MOTO'), true);
  assert.equal(categoriaPermite('B', 'MOTO'), false);
  assert.equal(categoriaPermite('A', 'CARRO'), false);
  assert.equal(categoriaPermite('', 'BICICLETA'), true);
});

test('idade, habilitação, nome e senha', () => {
  assert.equal(validarNascimento('07/12/2008', 18, HOJE).ok, true, '18 anos hoje');
  assert.equal(validarNascimento('08/12/2008', 18, HOJE).ok, false, 'faz 18 amanhã');
  assert.equal(validarNascimento('07/12/2006', 21, HOJE).ok, false, 'motofrete exige 21');
  assert.equal(validarNascimento('07/12/2005', 21, HOJE).ok, true);
  assert.equal(validarNascimento('31/02/2000', 18, HOJE).ok, false, 'data inexistente');
  assert.equal(validarNascimento('01/01/2030', 18, HOJE).ok, false, 'futuro');

  assert.equal(validarDataDesde('07/12/2024', 2, 'a data', HOJE).ok, true);
  assert.equal(validarDataDesde('08/12/2024', 2, 'a data', HOJE).ok, false);

  assert.equal(validarNomeCompleto('Tiago').ok, false);
  assert.equal(validarNomeCompleto('Tiago Nunes').ok, true);
  assert.equal(validarNomeCompleto('Maria da Silva').ok, true);
  assert.equal(validarNomeCompleto('João 2').ok, false);

  assert.equal(validarSenha('abc12345').ok, true);
  assert.equal(validarSenha('abcdefgh').ok, false);
  assert.equal(validarSenha('abc123').ok, false);
});

test('chave Pix e titularidade', () => {
  assert.equal(identificarChavePix('529.982.247-25'), 'CPF');
  assert.equal(identificarChavePix('12.ABC.345/01DE-35'), 'CNPJ');
  assert.equal(identificarChavePix('+5537999991234'), 'TELEFONE');
  assert.equal(identificarChavePix('+55 (37) 99999-1234'), 'TELEFONE');
  assert.equal(identificarChavePix('loja@email.com'), 'EMAIL');
  assert.equal(identificarChavePix('123e4567-e89b-12d3-a456-426614174000'), 'ALEATORIA');
  assert.equal(identificarChavePix('37999991234'), null, '11 números sem + são lidos como CPF');
  assert.equal(validarChavePix('').ok, false);

  assert.equal(validarTitularidadeChavePix('529.982.247-25', '52998224725').ok, true);
  assert.equal(validarTitularidadeChavePix('529.982.247-25', '12.ABC.345/01DE-35').ok, false);
  assert.equal(validarTitularidadeChavePix('loja@email.com', '12.ABC.345/01DE-35').ok, true);
});

test('formulário junta os erros de cada campo', () => {
  const valores = { cpf: '529.982.247-25', email: 'errado', senha: 'abc12345', confirmacao: 'abc12346' };
  const erros = errosDoFormulario(valores, {
    cpf: validarCPF,
    email: validarEmail,
    senha: validarSenha,
    confirmacao: (v, todos) => (v === todos.senha ? { ok: true } : { ok: false, erro: 'As senhas não são iguais.' }),
  });
  assert.deepEqual(Object.keys(erros).sort(), ['confirmacao', 'email']);
  assert.equal(semErros(erros), false);
  assert.equal(semErros({}), true);
});

test('dados bancários', () => {
  assert.equal(validarCodigoBanco('001').ok, true);
  assert.equal(validarCodigoBanco('1').ok, false);
  assert.equal(validarAgencia('1234').ok, true);
  assert.equal(validarAgencia('12345').ok, false);
  assert.equal(validarConta('12345-6').ok, true);
  assert.equal(validarConta('1234-x').ok, true);
  assert.equal(validarConta('1').ok, false);
});

test('cadastro de loja: todas as etapas juntas, como o servidor confere', async () => {
  const { ETAPAS_LOJA, LOJA_VAZIA, errosDeTodasAsEtapas } = await import('../src/index');
  const valido = {
    ...LOJA_VAZIA,
    tipoDocumento: 'CNPJ' as const,
    documento: '12.ABC.345/01DE-35',
    razaoSocial: 'Loja Teste Ltda',
    cep: '35500-001', logradouro: 'Rua Goiás', numero: '10', bairro: 'Centro', cidade: 'Divinópolis', uf: 'MG',
    respNome: 'Pessoa Teste', respCpf: '529.982.247-25', respNascimento: '01/01/1990', respCelular: '(37) 99999-1234',
    respEmail: 'loja@teste.com', senha: 'abc12345', confirmacao: 'abc12345',
    nomeFantasia: 'Loja Teste', categoria: 'Moda' as const, telefone: '(37) 3222-1234', descricao: '',
    plano: 'ESSENCIAL' as const, recebimento: 'PIX' as const, chavePix: '12.ABC.345/01DE-35', aceite: true,
  };
  assert.deepEqual(errosDeTodasAsEtapas(valido, ETAPAS_LOJA), {});
  const erros = errosDeTodasAsEtapas({ ...valido, chavePix: '529.982.247-25', aceite: false, tipoDocumento: 'CPF' as const }, ETAPAS_LOJA);
  assert.ok(erros.documento, 'CNPJ não serve como CPF');
  assert.ok(erros.aceite);
  assert.equal(ETAPAS_LOJA.length, 7);
});
