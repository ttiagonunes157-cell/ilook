import { useEffect, useState, type FormEvent } from 'react';
import {
  AVISO_MODELO,
  DOCUMENTOS,
  type IdDocumento,
  buscarCEP,
  errosDoFormulario,
  falha,
  formatarPercentual,
  formatarReais,
  identificarChavePix,
  mascararCEP,
  mascararCNPJ,
  mascararCPF,
  mascararData,
  mascararDocumento,
  mascararTelefone,
  mesmoTitular,
  ok,
  PLANOS,
  ROTULO_CHAVE_PIX,
  semErros,
  somenteDigitos,
  validarAgencia,
  validarCEP,
  validarChavePix,
  validarCodigoBanco,
  validarConfirmacao,
  validarConta,
  validarCPF,
  validarDocumento,
  validarEmail,
  validarNascimento,
  validarNomeCompleto,
  validarObrigatorio,
  validarSenha,
  validarTelefone,
  validarTitularidadeChavePix,
  validarUF,
  type IdPlano,
  type Regras,
  type TipoDocumento,
} from '@ilook/shared';
import { marca } from '@ilook/ui';
import { AvisoDev, Campo, Selecao } from '../componentes';
import { CATEGORIAS, usePainel, type Loja } from '../dados';

type Form = {
  tipoDocumento: TipoDocumento | '';
  documento: string;
  razaoSocial: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  respNome: string;
  respCpf: string;
  respNascimento: string;
  respCelular: string;
  respEmail: string;
  senha: string;
  confirmacao: string;
  nomeFantasia: string;
  categoria: (typeof CATEGORIAS)[number] | '';
  telefone: string;
  descricao: string;
  plano: IdPlano | '';
  recebimento: 'PIX' | 'CONTA' | '';
  chavePix: string;
  banco: string;
  agencia: string;
  conta: string;
  tipoConta: 'CORRENTE' | 'POUPANCA' | '';
  aceite: boolean;
};

const INICIAL: Form = {
  tipoDocumento: '',
  documento: '',
  razaoSocial: '',
  cep: '',
  logradouro: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  uf: '',
  respNome: '',
  respCpf: '',
  respNascimento: '',
  respCelular: '',
  respEmail: '',
  senha: '',
  confirmacao: '',
  nomeFantasia: '',
  categoria: '',
  telefone: '',
  descricao: '',
  plano: '',
  recebimento: '',
  chavePix: '',
  banco: '',
  agencia: '',
  conta: '',
  tipoConta: '',
  aceite: false,
};

const ETAPAS: { titulo: string; regras: Regras<Form> }[] = [
  {
    titulo: 'Documento da loja',
    regras: {
      tipoDocumento: (v) => (v ? ok() : falha('Escolha CNPJ ou CPF.')),
      documento: (v, f) => (f.tipoDocumento ? validarDocumento(v, f.tipoDocumento) : ok()),
      razaoSocial: (v, f) => (f.tipoDocumento === 'CPF' ? validarNomeCompleto(v) : validarObrigatorio(v, 'a razão social')),
    },
  },
  {
    titulo: 'Endereço da loja',
    regras: {
      cep: validarCEP,
      logradouro: (v) => validarObrigatorio(v, 'a rua'),
      numero: (v) => validarObrigatorio(v, 'o número'),
      bairro: (v) => validarObrigatorio(v, 'o bairro'),
      cidade: (v) => validarObrigatorio(v, 'a cidade'),
      uf: validarUF,
    },
  },
  {
    titulo: 'Responsável',
    regras: {
      respNome: validarNomeCompleto,
      respCpf: (v, f) => {
        const r = validarCPF(v);
        if (!r.ok) return r;
        if (f.tipoDocumento === 'CPF' && !mesmoTitular(v, f.documento)) {
          return falha('Loja no CPF: o responsável precisa ser o dono do CPF informado na etapa 1.');
        }
        return ok();
      },
      respNascimento: (v) => validarNascimento(v, 18),
      respCelular: (v) => validarTelefone(v),
      respEmail: validarEmail,
      senha: validarSenha,
      confirmacao: (v, f) => validarConfirmacao(f.senha, v),
    },
  },
  {
    titulo: 'Dados da loja',
    regras: {
      nomeFantasia: (v) => (v.trim().length >= 2 ? ok() : falha('Informe o nome da loja como os clientes conhecem.')),
      categoria: (v) => (v ? ok() : falha('Escolha a categoria.')),
      telefone: (v) => validarTelefone(v, { exigirCelular: false }),
      descricao: (v) => (v.length <= 160 ? ok() : falha('Use até 160 caracteres.')),
    },
  },
  {
    titulo: 'Plano',
    regras: { plano: (v) => (v ? ok() : falha('Escolha um plano.')) },
  },
  {
    titulo: 'Recebimento',
    regras: {
      recebimento: (v) => (v ? ok() : falha('Escolha Pix ou conta bancária.')),
      chavePix: (v, f) => {
        if (f.recebimento !== 'PIX') return ok();
        const r = validarChavePix(v);
        return r.ok ? validarTitularidadeChavePix(v, f.documento) : r;
      },
      banco: (v, f) => (f.recebimento === 'CONTA' ? validarCodigoBanco(v) : ok()),
      agencia: (v, f) => (f.recebimento === 'CONTA' ? validarAgencia(v) : ok()),
      conta: (v, f) => (f.recebimento === 'CONTA' ? validarConta(v) : ok()),
      tipoConta: (v, f) => (f.recebimento === 'CONTA' && !v ? falha('Escolha o tipo de conta.') : ok()),
    },
  },
  {
    titulo: 'Revisão',
    regras: { aceite: (v) => (v ? ok() : falha('É preciso aceitar os termos para continuar.')) },
  },
];

export function CadastroLoja() {
  const painel = usePainel();
  const [etapa, setEtapa] = useState(0);
  const [form, setForm] = useState<Form>(INICIAL);
  const [mostrarErros, setMostrarErros] = useState(false);
  const [erroGeral, setErroGeral] = useState('');
  const [cepStatus, setCepStatus] = useState('');

  const erros = errosDoFormulario(form, ETAPAS[etapa].regras);
  const erroDe = (c: keyof Form) => (mostrarErros ? erros[c] : undefined);
  const mudar = <K extends keyof Form>(c: K) => (v: Form[K]) => setForm((f) => ({ ...f, [c]: v }));

  const cep = somenteDigitos(form.cep);
  useEffect(() => {
    if (cep.length !== 8) return;
    let ativo = true;
    setCepStatus('Buscando endereço...');
    buscarCEP(cep)
      .then((r) => {
        if (!ativo) return;
        if (!r) return setCepStatus('CEP não encontrado. Preencha o endereço.');
        setCepStatus('');
        setForm((f) => ({ ...f, logradouro: r.logradouro || f.logradouro, bairro: r.bairro || f.bairro, cidade: r.cidade, uf: r.uf }));
      })
      .catch(() => ativo && setCepStatus('Não consegui consultar o CEP. Preencha o endereço.'));
    return () => {
      ativo = false;
    };
  }, [cep]);

  async function avancar(e: FormEvent) {
    e.preventDefault();
    setMostrarErros(true);
    setErroGeral('');
    if (!semErros(erros)) return;
    setMostrarErros(false);
    if (etapa < ETAPAS.length - 1) {
      setEtapa(etapa + 1);
      window.scrollTo(0, 0);
      return;
    }
    const f = form;
    const loja: Omit<Loja, 'situacao' | 'aberta'> = {
      tipoDocumento: f.tipoDocumento as TipoDocumento,
      documento: mascararDocumento(f.documento),
      razaoSocial: f.razaoSocial.trim(),
      nomeFantasia: f.nomeFantasia.trim(),
      categoria: f.categoria as Loja['categoria'],
      telefone: f.telefone,
      descricao: f.descricao.trim(),
      endereco: { cep: f.cep, logradouro: f.logradouro, numero: f.numero, complemento: f.complemento, bairro: f.bairro, cidade: f.cidade, uf: f.uf.toUpperCase() },
      responsavel: { nome: f.respNome.trim(), cpf: f.respCpf, nascimento: f.respNascimento, celular: f.respCelular, email: f.respEmail },
      plano: f.plano as IdPlano,
      recebimento:
        f.recebimento === 'PIX'
          ? { tipo: 'PIX', chave: f.chavePix.trim(), tipoChave: identificarChavePix(f.chavePix)! }
          : { tipo: 'CONTA', banco: f.banco, agencia: f.agencia, conta: f.conta, tipoConta: f.tipoConta as 'CORRENTE' | 'POUPANCA' },
    };
    const r = await painel.criarConta(loja, f.senha);
    if (!r.ok) return setErroGeral(r.erro);
    window.location.hash = '';
  }

  const tipoPix = identificarChavePix(form.chavePix);
  const plano = PLANOS.find((p) => p.id === form.plano);

  return (
    <form className="assistente" onSubmit={avancar} noValidate>
      <a href="#/" className="botao texto" style={{ textDecoration: 'none', paddingLeft: 0 }}>
        ← Voltar para o login
      </a>
      <h1>Cadastre sua loja no {marca.nome}</h1>
      <p className="suave">
        Etapa {etapa + 1} de {ETAPAS.length}: <strong>{ETAPAS[etapa].titulo}</strong>
      </p>
      <div className="etapas" aria-hidden>
        {ETAPAS.map((_, i) => (
          <span key={i} className={i <= etapa ? 'feita' : ''} />
        ))}
      </div>
      {etapa === 0 && <AvisoDev>Modo desenvolvimento: o cadastro fica só neste navegador e a aprovação é simulada.</AvisoDev>}

      <section className="cartao">
        {etapa === 0 && (
          <>
            <div className="opcoes" role="radiogroup" aria-label="Tipo de documento">
              {(
                [
                  ['CNPJ', 'Tenho CNPJ', 'Empresa ou MEI. Aceita o novo CNPJ com letras.'],
                  ['CPF', 'Vendo no meu CPF', 'Pessoa física, sem empresa aberta.'],
                ] as const
              ).map(([valor, titulo, texto]) => (
                <button
                  key={valor}
                  type="button"
                  role="radio"
                  aria-checked={form.tipoDocumento === valor}
                  className="opcao"
                  onClick={() => setForm((f) => ({ ...f, tipoDocumento: valor, documento: '' }))}
                >
                  <strong>{titulo}</strong>
                  <span className="suave pequeno">{texto}</span>
                </button>
              ))}
            </div>
            {erroDe('tipoDocumento') && <p className="campo-erro">{erroDe('tipoDocumento')}</p>}
            {form.tipoDocumento && (
              <div className="grade">
                <Campo
                  rotulo={form.tipoDocumento}
                  valor={form.documento}
                  aoMudar={mudar('documento')}
                  mascara={form.tipoDocumento === 'CPF' ? mascararCPF : mascararCNPJ}
                  placeholder={form.tipoDocumento === 'CPF' ? '000.000.000-00' : '00.000.000/0000-00'}
                  largura="metade"
                  erro={erroDe('documento')}
                />
                <Campo
                  rotulo={form.tipoDocumento === 'CPF' ? 'Seu nome completo' : 'Razão social'}
                  valor={form.razaoSocial}
                  aoMudar={mudar('razaoSocial')}
                  largura="metade"
                  erro={erroDe('razaoSocial')}
                />
              </div>
            )}
          </>
        )}

        {etapa === 1 && (
          <div className="grade">
            <Campo rotulo="CEP" valor={form.cep} aoMudar={mudar('cep')} mascara={mascararCEP} numerico largura="terco" erro={erroDe('cep')} dica={cepStatus || undefined} />
            <Campo rotulo="Rua" valor={form.logradouro} aoMudar={mudar('logradouro')} largura="metade" erro={erroDe('logradouro')} />
            <Campo rotulo="Número" valor={form.numero} aoMudar={mudar('numero')} largura="terco" erro={erroDe('numero')} />
            <Campo rotulo="Complemento" valor={form.complemento} aoMudar={mudar('complemento')} largura="metade" />
            <Campo rotulo="Bairro" valor={form.bairro} aoMudar={mudar('bairro')} largura="metade" erro={erroDe('bairro')} />
            <Campo rotulo="Cidade" valor={form.cidade} aoMudar={mudar('cidade')} largura="metade" erro={erroDe('cidade')} />
            <Campo
              rotulo="UF"
              valor={form.uf}
              aoMudar={(v) => mudar('uf')(v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2))}
              largura="terco"
              erro={erroDe('uf')}
            />
            <p className="pequeno suave" style={{ flexBasis: '100%' }}>
              Confira com cuidado: é aqui que o entregador busca os pedidos. Depois da aprovação, dá para marcar a
              localização exata da loja em “Fotos e entrega”, no app.
            </p>
          </div>
        )}

        {etapa === 2 && (
          <div className="grade">
            <Campo rotulo="Nome completo do responsável" valor={form.respNome} aoMudar={mudar('respNome')} largura="metade" erro={erroDe('respNome')} />
            <Campo rotulo="CPF do responsável" valor={form.respCpf} aoMudar={mudar('respCpf')} mascara={mascararCPF} numerico largura="metade" erro={erroDe('respCpf')} />
            <Campo rotulo="Data de nascimento" valor={form.respNascimento} aoMudar={mudar('respNascimento')} mascara={mascararData} numerico placeholder="DD/MM/AAAA" largura="terco" erro={erroDe('respNascimento')} />
            <Campo rotulo="Celular" tipo="tel" valor={form.respCelular} aoMudar={mudar('respCelular')} mascara={mascararTelefone} largura="terco" erro={erroDe('respCelular')} />
            <Campo rotulo="E-mail (login do painel)" tipo="email" valor={form.respEmail} aoMudar={mudar('respEmail')} largura="terco" erro={erroDe('respEmail')} />
            <Campo rotulo="Senha" tipo="password" valor={form.senha} aoMudar={mudar('senha')} dica="8 caracteres ou mais, com letras e números." largura="metade" erro={erroDe('senha')} />
            <Campo rotulo="Confirme a senha" tipo="password" valor={form.confirmacao} aoMudar={mudar('confirmacao')} largura="metade" erro={erroDe('confirmacao')} />
          </div>
        )}

        {etapa === 3 && (
          <div className="grade">
            <Campo rotulo="Nome da loja (como aparece no app)" valor={form.nomeFantasia} aoMudar={mudar('nomeFantasia')} largura="metade" erro={erroDe('nomeFantasia')} />
            <Selecao
              rotulo="Categoria"
              valor={form.categoria}
              opcoes={CATEGORIAS.map((c) => ({ valor: c, texto: c }))}
              aoMudar={mudar('categoria')}
              largura="metade"
              erro={erroDe('categoria')}
            />
            <Campo rotulo="Telefone da loja" tipo="tel" valor={form.telefone} aoMudar={mudar('telefone')} mascara={mascararTelefone} largura="metade" erro={erroDe('telefone')} />
            <Campo
              rotulo="Descrição curta (opcional)"
              valor={form.descricao}
              aoMudar={mudar('descricao')}
              dica={`${form.descricao.length}/160`}
              largura="metade"
              erro={erroDe('descricao')}
            />
          </div>
        )}

        {etapa === 4 && (
          <>
            <div className="opcoes" role="radiogroup" aria-label="Plano">
              {PLANOS.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={form.plano === p.id} className="opcao" onClick={() => mudar('plano')(p.id)}>
                  <strong>
                    {p.nome} · {formatarReais(p.mensalidadeCentavos)}/mês
                  </strong>
                  <span className="suave pequeno">
                    + {formatarPercentual(p.comissaoBps)} de comissão por pedido. {p.resumo}
                  </span>
                </button>
              ))}
            </div>
            {erroDe('plano') && <p className="campo-erro">{erroDe('plano')}</p>}
            <p className="pequeno suave">Depois da aprovação, a loja autoriza a cobrança mensal no Mercado Pago. Sem teste grátis.</p>
          </>
        )}

        {etapa === 5 && (
          <>
            <div className="info">
              Como no iFood, o dinheiro das vendas só pode ir para uma conta no mesmo {form.tipoDocumento} da loja (
              {mascararDocumento(form.documento)}).
            </div>
            <div className="opcoes" role="radiogroup" aria-label="Forma de recebimento">
              {(
                [
                  ['PIX', 'Chave Pix'],
                  ['CONTA', 'Conta bancária'],
                ] as const
              ).map(([valor, texto]) => (
                <button key={valor} type="button" role="radio" aria-checked={form.recebimento === valor} className="opcao" onClick={() => mudar('recebimento')(valor)}>
                  <strong>{texto}</strong>
                </button>
              ))}
            </div>
            {erroDe('recebimento') && <p className="campo-erro">{erroDe('recebimento')}</p>}
            {form.recebimento === 'PIX' && (
              <Campo
                rotulo="Chave Pix"
                valor={form.chavePix}
                aoMudar={mudar('chavePix')}
                placeholder="CNPJ/CPF, e-mail, celular com +55 ou chave aleatória"
                dica={tipoPix ? `Tipo de chave: ${ROTULO_CHAVE_PIX[tipoPix]}. E-mail, celular e aleatória têm o titular conferido na análise.` : undefined}
                erro={erroDe('chavePix')}
              />
            )}
            {form.recebimento === 'CONTA' && (
              <div className="grade">
                <Campo rotulo="Banco (código)" valor={form.banco} aoMudar={mudar('banco')} mascara={(v) => somenteDigitos(v).slice(0, 3)} numerico placeholder="Ex.: 001" largura="terco" erro={erroDe('banco')} />
                <Campo rotulo="Agência (sem dígito)" valor={form.agencia} aoMudar={mudar('agencia')} mascara={(v) => somenteDigitos(v).slice(0, 4)} numerico largura="terco" erro={erroDe('agencia')} />
                <Campo rotulo="Conta com dígito" valor={form.conta} aoMudar={mudar('conta')} placeholder="12345-6" largura="terco" erro={erroDe('conta')} />
                <Selecao
                  rotulo="Tipo de conta"
                  valor={form.tipoConta}
                  opcoes={[
                    { valor: 'CORRENTE', texto: 'Conta corrente' },
                    { valor: 'POUPANCA', texto: 'Poupança' },
                  ]}
                  aoMudar={mudar('tipoConta')}
                  largura="metade"
                  erro={erroDe('tipoConta')}
                />
                <p className="pequeno suave" style={{ flexBasis: '100%' }}>
                  Titular da conta: {mascararDocumento(form.documento)} (o mesmo da loja).
                </p>
              </div>
            )}
          </>
        )}

        {etapa === 6 && (
          <div className="resumo">
            <dl>
              <dt>{form.tipoDocumento}</dt>
              <dd>{mascararDocumento(form.documento)}</dd>
              <dt>{form.tipoDocumento === 'CPF' ? 'Nome' : 'Razão social'}</dt>
              <dd>{form.razaoSocial}</dd>
              <dt>Loja</dt>
              <dd>
                {form.nomeFantasia} · {form.categoria}
              </dd>
              <dt>Endereço</dt>
              <dd>
                {form.logradouro}, {form.numero} {form.complemento && `- ${form.complemento}`} · {form.bairro}, {form.cidade}/{form.uf} · {form.cep}
              </dd>
              <dt>Responsável</dt>
              <dd>
                {form.respNome} · CPF {form.respCpf} · {form.respCelular} · {form.respEmail}
              </dd>
              <dt>Plano</dt>
              <dd>{plano ? `${plano.nome} (${formatarReais(plano.mensalidadeCentavos)}/mês + ${formatarPercentual(plano.comissaoBps)})` : ''}</dd>
              <dt>Recebimento</dt>
              <dd>
                {form.recebimento === 'PIX'
                  ? `Pix: ${form.chavePix}`
                  : `Banco ${form.banco} · ag. ${form.agencia} · conta ${form.conta} (${form.tipoConta === 'CORRENTE' ? 'corrente' : 'poupança'})`}
              </dd>
            </dl>
            <Aceites aoMudar={(todos) => mudar('aceite')(todos)} tipoDocumento={form.tipoDocumento} />
            {erroDe('aceite') && <p className="campo-erro">{erroDe('aceite')}</p>}
          </div>
        )}
      </section>

      {erroGeral && <div className="erro-geral">{erroGeral}</div>}
      <div className="acoes">
        {etapa > 0 && (
          <button
            type="button"
            className="botao secundario"
            onClick={() => {
              setMostrarErros(false);
              setEtapa(etapa - 1);
            }}
          >
            Voltar
          </button>
        )}
        <button type="submit" className="botao">
          {etapa === ETAPAS.length - 1 ? 'Enviar cadastro' : 'Continuar'}
        </button>
      </div>
    </form>
  );
}

/** Três caixas como no cadastro de parceiros: termos, privacidade e a declaração. Os textos abrem aqui mesmo. */
function Aceites({ aoMudar, tipoDocumento }: { aoMudar: (todos: boolean) => void; tipoDocumento: string }) {
  const [m, setM] = useState({ termos: false, privacidade: false, declaracao: false });
  const marcar = (k: keyof typeof m) => (v: boolean) => {
    const novo = { ...m, [k]: v };
    setM(novo);
    aoMudar(novo.termos && novo.privacidade && novo.declaracao);
  };
  return (
    <div className="aceites">
      <label className="marcar">
        <input type="checkbox" checked={m.termos} onChange={(e) => marcar('termos')(e.target.checked)} />
        <span>Li e aceito os Termos de Uso e os Termos do Lojista.</span>
      </label>
      <label className="marcar">
        <input type="checkbox" checked={m.privacidade} onChange={(e) => marcar('privacidade')(e.target.checked)} />
        <span>Li e aceito a Política de Privacidade.</span>
      </label>
      <label className="marcar">
        <input type="checkbox" checked={m.declaracao} onChange={(e) => marcar('declaracao')(e.target.checked)} />
        <span>Declaro que as informações são verdadeiras e que a conta de recebimento é do mesmo titular do {tipoDocumento || 'documento'} da loja.</span>
      </label>
      {(['TERMOS_USO', 'TERMOS_LOJA', 'PRIVACIDADE'] as IdDocumento[]).map((id) => (
        <details key={id} className="documento">
          <summary>Ler: {DOCUMENTOS[id].titulo}</summary>
          <p className="aviso-dev">{AVISO_MODELO}</p>
          {DOCUMENTOS[id].secoes.map((s) => (
            <div key={s.titulo}>
              <h4>{s.titulo}</h4>
              {s.paragrafos.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}
