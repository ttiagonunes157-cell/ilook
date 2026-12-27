import { excluirRewards } from './rewards';
import { excluirReservas } from './reservas';
import { excluirFeed } from './feed';
import {
  aceitesFaltando,
  etapasLoja,
  REGRAS_CLIENTE,
  statusFinal,
  errosDeTodasAsEtapas,
  errosDoFormulario,
  identificarChavePix,
  lerData,
  mascararDocumento,
  normalizarDocumento,
  semErros,
  somenteDigitos,
  validarEmail,
  type FormCliente,
  type FormLoja,
} from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import { cifrar, cifrarRecebimento, decifrar, indiceCego } from '../cofre';
import { conflito, ErroHttp, naoAutenticado, pedidoInvalido } from '../erros';
import type { Limitador } from '../limites';
import { conferirSenha, gerarHashSenha, hashToken, novoToken, precisaReforcar, SENHA_MAXIMA } from '../seguranca';
import { usuarioDTO } from './formatos';
import { lojaDoColaborador } from './lojas';
import { exigirAceites, lerAceites, papeisDe, pendentes, registrarAceites } from './aceites';
import { municipioPorNomeUF } from './geografia';

const DIAS_SESSAO = 30;

const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const dataISO = (ddmmaaaa: string) => lerData(ddmmaaaa)!.toISOString().slice(0, 10);

function formCliente(corpo: any): FormCliente {
  return {
    nome: texto(corpo?.nome).trim().replace(/\s+/g, ' '),
    cpf: texto(corpo?.cpf),
    nascimento: texto(corpo?.nascimento),
    celular: texto(corpo?.celular),
    email: texto(corpo?.email).trim().toLowerCase(),
    senha: texto(corpo?.senha),
    confirmacao: texto(corpo?.confirmacao),
  };
}

export async function criarSessao(banco: Banco, usuarioId: string) {
  const { token, hash } = novoToken();
  await banco.query(`insert into sessoes (token_hash, usuario_id, expira_em) values ($1, $2, now() + interval '${DIAS_SESSAO} days')`, [
    hash,
    usuarioId,
  ]);
  return token;
}

async function lojaDoDono(banco: Banco, usuarioId: string): Promise<Linha | null> {
  const [l] = await banco.query('select * from lojas where dono_id = $1', [usuarioId]);
  return l ?? null;
}

function traduzirUnico(e: any): never {
  const detalhe = String(e?.detail ?? e?.message ?? '');
  if (e?.code === '23505') {
    if (detalhe.includes('email')) throw conflito('Já existe uma conta com este e-mail.');
    if (detalhe.includes('cpf')) throw conflito('Já existe uma conta com este CPF.');
    if (detalhe.includes('documento')) throw conflito('Já existe uma loja com este documento.');
    if (detalhe.includes('dono_id')) throw conflito('Esta conta já tem uma loja.');
    throw conflito('Cadastro repetido.');
  }
  throw e;
}

export async function cadastrarCliente(banco: Banco, corpo: unknown) {
  const form = formCliente(corpo);
  const erros = errosDoFormulario(form, REGRAS_CLIENTE);
  if (!semErros(erros)) throw pedidoInvalido('Confira os campos do cadastro.', erros);
  const documentos = exigirAceites(corpo, ['CLIENTE']);
  const hash = await gerarHashSenha(form.senha);
  try {
    return await banco.transacao(async (tx) => {
      const cpf = somenteDigitos(form.cpf);
      const [u] = await tx.query(
        `insert into usuarios (nome, cpf, cpf_indice, email, celular, nascimento, senha_hash) values ($1, $2, $3, $4, $5, $6, $7) returning *`,
        [form.nome, cifrar(cpf), indiceCego(cpf), form.email, cifrar(somenteDigitos(form.celular)), cifrar(dataISO(form.nascimento)), hash],
      );
      await registrarAceites(tx, u.id, documentos, corpo);
      return { token: await criarSessao(tx, u.id), usuario: usuarioDTO(u) };
    });
  } catch (e) {
    traduzirUnico(e);
  }
}

function formLoja(corpo: any): FormLoja {
  const t = (k: string) => texto(corpo?.[k]);
  return {
    tipoDocumento: (t('tipoDocumento') as FormLoja['tipoDocumento']) || '',
    documento: t('documento'),
    razaoSocial: t('razaoSocial').trim(),
    cep: t('cep'),
    logradouro: t('logradouro').trim(),
    numero: t('numero').trim(),
    complemento: t('complemento').trim(),
    bairro: t('bairro').trim(),
    cidade: t('cidade').trim(),
    uf: t('uf').toUpperCase(),
    respNome: t('respNome').trim().replace(/\s+/g, ' '),
    respCpf: t('respCpf'),
    respNascimento: t('respNascimento'),
    respCelular: t('respCelular'),
    respEmail: t('respEmail').trim().toLowerCase(),
    senha: t('senha'),
    confirmacao: t('confirmacao'),
    nomeFantasia: t('nomeFantasia').trim(),
    categoria: t('categoria') as FormLoja['categoria'],
    telefone: t('telefone'),
    descricao: t('descricao').trim(),
    plano: t('plano') as FormLoja['plano'],
    recebimento: t('recebimento') as FormLoja['recebimento'],
    chavePix: t('chavePix').trim(),
    banco: t('banco'),
    agencia: t('agencia'),
    conta: t('conta').toUpperCase(),
    tipoConta: t('tipoConta') as FormLoja['tipoConta'],
    // Aceite = versão atual dos termos do lojista e da privacidade + a declaração de que os dados são verdadeiros.
    aceite: aceitesFaltando(['LOJISTA'], lerAceites(corpo)).length === 0 && corpo?.declaracao === true,
  };
}

async function inserirLoja(tx: Banco, donoId: string, f: FormLoja, municipioIbge: string) {
  const documento = normalizarDocumento(f.documento);
  const [l] = await tx.query(
    `insert into lojas (dono_id, tipo_documento, documento, documento_indice, razao_social, nome_fantasia, categoria, telefone, descricao,
       endereco, plano, recebimento, municipio_ibge)
     values ($1, $2, $3, $12, $4, $5, $6, $7, $8, $9, $10, $11, $13) returning *`,
    [
      donoId,
      f.tipoDocumento,
      cifrar(documento),
      f.razaoSocial,
      f.nomeFantasia,
      f.categoria,
      somenteDigitos(f.telefone),
      f.descricao,
      JSON.stringify({ cep: somenteDigitos(f.cep), logradouro: f.logradouro, numero: f.numero, complemento: f.complemento, bairro: f.bairro, cidade: f.cidade, uf: f.uf }),
      f.plano,
      JSON.stringify(
        cifrarRecebimento(
          f.recebimento === 'PIX'
            ? { tipo: 'PIX', chave: f.chavePix, tipoChave: identificarChavePix(f.chavePix) }
            : { tipo: 'CONTA', banco: somenteDigitos(f.banco), agencia: somenteDigitos(f.agencia), conta: f.conta, tipoConta: f.tipoConta, titular: mascararDocumento(f.documento) },
        ),
      ),
      indiceCego(documento),
      municipioIbge,
    ],
  );
  return l;
}

/**
 * "Quero ser lojista". Sem login: cria a conta do responsável e a loja.
 * Já logado (era cliente): cria só a loja para a conta atual.
 */
export async function cadastrarLojista(banco: Banco, corpo: unknown, usuarioLogado?: Linha) {
  const form = formLoja(corpo);
  const erros = errosDeTodasAsEtapas(form, etapasLoja(!!usuarioLogado));
  const municipio = municipioPorNomeUF(form.cidade, form.uf);
  if (!municipio) erros.cidade = 'Informe uma cidade e UF que existam na base oficial do IBGE.';
  else { form.cidade = municipio.nome; form.uf = municipio.uf; }
  if (usuarioLogado && form.tipoDocumento === 'CPF' && normalizarDocumento(form.documento) !== decifrar(usuarioLogado.cpf)) {
    erros.documento = 'Loja no CPF: use o CPF da sua conta.';
  }
  if (!semErros(erros)) throw pedidoInvalido('Confira os campos do cadastro da loja.', erros);

  try {
    return await banco.transacao(async (tx) => {
      let usuario = usuarioLogado;
      if (!usuario) {
        const hash = await gerarHashSenha(form.senha);
        const cpf = somenteDigitos(form.respCpf);
        [usuario] = await tx.query(
          `insert into usuarios (nome, cpf, cpf_indice, email, celular, nascimento, senha_hash) values ($1, $2, $3, $4, $5, $6, $7) returning *`,
          [form.respNome, cifrar(cpf), indiceCego(cpf), form.respEmail, cifrar(somenteDigitos(form.respCelular)), cifrar(dataISO(form.respNascimento)), hash],
        );
      }
      const loja = await inserirLoja(tx, usuario!.id, form, municipio!.codigo);
      await registrarAceites(tx, usuario!.id, exigirAceites(corpo, ['LOJISTA']), corpo);
      const token = usuarioLogado ? null : await criarSessao(tx, usuario!.id);
      return { token, usuario: usuarioDTO(usuario!, loja) };
    });
  } catch (e) {
    traduzirUnico(e);
  }
}

/**
 * Login. Contra força bruta: além do limite por IP (na rota), cada conta trava por 15 minutos
 * depois de 10 senhas erradas seguidas, venham de onde vierem.
 */
async function conferirCredenciais(banco: Banco, corpo: any, falhasPorConta?: Limitador) {
  const email = texto(corpo?.email).trim().toLowerCase();
  const senha = texto(corpo?.senha);
  if (!validarEmail(email).ok || !senha || senha.length > SENHA_MAXIMA) throw pedidoInvalido('Informe e-mail e senha.');
  if (falhasPorConta?.bloqueado(email)) {
    throw new ErroHttp(429, 'Muitas tentativas erradas nesta conta. Espere 15 minutos ou fale com o suporte.');
  }
  const [u] = await banco.query('select * from usuarios where email = $1 and excluido_em is null', [email]);
  // Mesmo tempo de resposta com ou sem conta, para não revelar quais e-mails existem.
  const ok = u ? await conferirSenha(senha, u.senha_hash) : (await gerarHashSenha(senha), false);
  if (!u || !ok) {
    falhasPorConta?.tentar(email);
    throw naoAutenticado();
  }
  falhasPorConta?.zerar(email);
  return u;
}

export async function entrar(banco: Banco, corpo: any, falhasPorConta?: Limitador) {
  const u = await conferirCredenciais(banco, corpo, falhasPorConta);
  const senha = texto(corpo?.senha);
  // Senha guardada com o custo antigo: reforça agora que temos a senha certa.
  const reforco = precisaReforcar(u.senha_hash) ? await gerarHashSenha(senha) : null;
  return banco.transacao(async tx => {
    const [atual] = await tx.query('select * from usuarios where id=$1 and excluido_em is null for update',[u.id]);
    if (!atual || atual.senha_hash !== u.senha_hash) throw naoAutenticado();
    if (reforco) await tx.query('update usuarios set senha_hash=$2 where id=$1',[u.id,reforco]);
    return { token: await criarSessao(tx, u.id), usuario: await eu(tx, atual) };
  });
}

async function entregadorDe(banco: Banco, usuarioId: string) {
  const [e] = await banco.query('select id, situacao, disponivel from entregadores where usuario_id = $1', [usuarioId]);
  return e ?? null;
}

export async function usuarioDoToken(banco: Banco, token: string): Promise<Linha | null> {
  if (!token) return null;
  const [u] = await banco.query(
    `select u.* from sessoes s join usuarios u on u.id = s.usuario_id where s.token_hash = $1 and s.expira_em > now() and u.excluido_em is null`,
    [hashToken(token)],
  );
  return u ?? null;
}

export async function sair(banco: Banco, token: string) {
  await banco.query('delete from sessoes where token_hash = $1', [hashToken(token)]);
}

export async function encerrarSessoes(banco: Banco, usuario: Linha, token: string, corpo: unknown,
  prepararSaida: (tx: Banco) => Promise<void>) {
  const senha = texto((corpo as {senha?:unknown} | null)?.senha);
  if (!senha || senha.length > SENHA_MAXIMA || !(await conferirSenha(senha, usuario.senha_hash))) {
    throw new ErroHttp(403, 'Senha incorreta.');
  }
  await banco.transacao(async tx => {
    const [conta] = await tx.query('select senha_hash from usuarios where id=$1 and excluido_em is null for update',[usuario.id]);
    if (!conta || conta.senha_hash !== usuario.senha_hash || !(await usuarioDoToken(tx,token))) throw naoAutenticado();
    await prepararSaida(tx);
    await tx.query('delete from sessoes where usuario_id=$1',[usuario.id]);
    await tx.query('delete from aparelhos_push where usuario_id=$1',[usuario.id]);
  });
}

export async function eu(banco: Banco, usuario: Linha) {
  let loja = await lojaDoDono(banco, usuario.id);
  let membro: { permissao: string } | null = null;
  if (!loja) {
    const acesso = await lojaDoColaborador(banco,usuario.id);
    if (acesso) { loja = acesso; membro = { permissao: acesso.acesso_permissao }; }
  }
  const entregador = await entregadorDe(banco, usuario.id);
  // Funcionários recebem o acesso de cliente; não passam a ser titulares da loja para aceitar termos ou abrir o cadastro.
  return usuarioDTO(usuario, loja, entregador, await pendentes(banco, usuario.id, papeisDe(membro ? null : loja, entregador)), membro);
}

/** Papéis da conta (cliente sempre; lojista e entregador se tiver). */
export async function papeisDoUsuario(banco: Banco, usuarioId: string) {
  return papeisDe(await lojaDoDono(banco, usuarioId), await entregadorDe(banco, usuarioId));
}

// ---------------------------------------------------------------- Excluir conta

async function conferirPendenciasFinanceiras(banco: Banco, lojaId?: string, entregadorId?: string) {
  if (lojaId) {
    const [pendente] = await banco.query(
      "select 1 from repasses where loja_id=$1 and status not in ('PAGO','CANCELADO') limit 1", [lojaId],
    );
    if (pendente) throw conflito('Sua loja ainda tem repasses pendentes. Confira o financeiro antes de excluir a conta.');
  }
  if (entregadorId) {
    // CARTEIRA é o histórico do crédito. O saldo pode já ter sido reservado por um saque.
    const [estado] = await banco.query(
      `select exists(select 1 from ganhos_entregador where entregador_id=$1
           and status not in ('PAGO','CANCELADO','CARTEIRA')) as ganhos,
         exists(select 1 from saques_entregador where entregador_id=$1
           and status in ('SOLICITADO','ENVIANDO','ENVIADO')) as saque,
         (select coalesce(sum(valor_centavos),0) <> 0 from carteira_entregador_lancamentos
           where entregador_id=$1) as saldo`, [entregadorId],
    );
    if (estado.ganhos) throw conflito('Você ainda tem ganhos a receber. Espere o pagamento deles para excluir a conta.');
    if (estado.saque) throw conflito('Há um saque em andamento. Aguarde a confirmação do Pix antes de excluir a conta.');
    if (estado.saldo) throw conflito('Há saldo na carteira do entregador. Resolva o saldo antes de excluir a conta.');
  }
}

/**
 * Exclui a conta (LGPD e regra das lojas de aplicativos): confere a senha, recusa se houver pedido,
 * corrida ou dinheiro em andamento, cancela a mensalidade da loja e apaga os dados pessoais.
 * Pedidos e pagamentos continuam guardados (a lei fiscal manda), ligados a uma conta sem dados.
 */
export async function excluirContaPelaWeb(banco: Banco, corpo: any, falhas: Limitador, cancelar: (id: string) => Promise<void>) {
  if (corpo?.confirmar !== true) throw pedidoInvalido('Confirme que deseja excluir a sua conta.');
  const usuario = await conferirCredenciais(banco, corpo, falhas);
  return excluirContaAutenticada(banco, usuario, () => cancelar(usuario.id));
}

export async function excluirConta(banco: Banco, usuario: Linha, corpo: any, cancelarMensalidade: () => Promise<void>) {
  const senha = texto(corpo?.senha);
  if (!senha || senha.length > SENHA_MAXIMA || !(await conferirSenha(senha, usuario.senha_hash))) {
    throw new ErroHttp(403, 'Senha incorreta.');
  }
  return excluirContaAutenticada(banco, usuario, cancelarMensalidade);
}

async function excluirContaAutenticada(banco: Banco, usuario: Linha, cancelarMensalidade: () => Promise<void>) {
  const emAndamento = (linhas: { status: string }[]) => linhas.some((l) => !statusFinal(l.status as never));
  if (emAndamento(await banco.query('select status from pedidos where cliente_id = $1', [usuario.id]))) {
    throw conflito('Você tem um pedido em andamento (ou esperando pagamento). Espere ele terminar, ou cancele, para excluir a conta.');
  }
  const loja = await lojaDoDono(banco, usuario.id);
  if (loja) {
    if (emAndamento(await banco.query('select status from pedidos where loja_id = $1', [loja.id]))) {
      throw conflito('Sua loja tem pedidos em andamento. Termine ou cancele esses pedidos antes de excluir a conta.');
    }
  }
  const entregador = await entregadorDe(banco, usuario.id);
  if (entregador) {
    if (emAndamento(await banco.query('select status from pedidos where entregador_id = $1', [entregador.id]))) {
      throw conflito('Você está numa corrida. Termine a entrega antes de excluir a conta.');
    }
  }
  await conferirPendenciasFinanceiras(banco, loja?.id, entregador?.id);
  const [visita] = await banco.query(`select r.id from reservas r join lojas l on l.id=r.loja_id
    where r.estado='PRESENTE' and (r.cliente_id=$1 or l.dono_id=$1) limit 1`,[usuario.id]);
  if (visita) throw conflito('Conclua a visita na loja antes de excluir a conta.');
  // Fora da transação: se o Mercado Pago falhar, nada é apagado e a pessoa tenta de novo.
  if (loja) await cancelarMensalidade();

  await banco.transacao(async (tx) => {
    const [atual] = await tx.query('select senha_hash from usuarios where id=$1 and excluido_em is null for update',[usuario.id]);
    if (!atual || atual.senha_hash !== usuario.senha_hash) throw naoAutenticado();
    // O cancelamento externo pode levar tempo. Releia sob os mesmos bloqueios usados na carteira.
    if (loja) await tx.query('select id from lojas where id=$1 for update', [loja.id]);
    if (entregador) await tx.query('select id from entregadores where id=$1 for update', [entregador.id]);
    await conferirPendenciasFinanceiras(tx, loja?.id, entregador?.id);
    if (loja) await tx.query('update lojas set aberta = false where id = $1', [loja.id]);
    if (entregador) {
      await tx.query(
        `update entregadores set disponivel = false, situacao = 'BLOQUEADO', lat = null, lng = null, posicao_em = null where id = $1`,
        [entregador.id],
      );
    }
    await tx.query(
      `update usuarios set nome = 'Conta excluída', email = $2, cpf = null, cpf_indice = null, celular = $3, nascimento = $3,
         senha_hash = '!', admin = false, excluido_em = now() where id = $1`,
      [usuario.id, `excluida-${usuario.id}@ilook.invalido`, cifrar('')],
    );
    await tx.query('delete from identidades_google where usuario_id=$1',[usuario.id]);
    await tx.query('delete from sessoes where usuario_id = $1', [usuario.id]);
    await tx.query('delete from aparelhos_push where usuario_id = $1', [usuario.id]);
    await tx.query('delete from loja_membros where usuario_id=$1',[usuario.id]);
    if (loja) await tx.query('delete from loja_membros where loja_id=$1',[loja.id]);
    await excluirRewards(tx, usuario.id);
    await excluirReservas(tx, usuario.id);
    await excluirFeed(tx, usuario.id);
  });
}
