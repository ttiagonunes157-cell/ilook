/**
 * TERMOS E POLÍTICA DE PRIVACIDADE do Ilook, com versão. O app, o painel e o servidor usam estes mesmos
 * textos: o cadastro só passa com o aceite da versão atual, e o servidor guarda quem aceitou, o quê e quando.
 *
 * ATENÇÃO: são MODELOS escritos para o app funcionar e ser revisado. Antes de publicar, um advogado precisa
 * revisar e completar os dados entre colchetes (razão social, CNPJ, endereço, e-mail e encarregado de dados).
 * Ao mudar um texto de verdade, troque a `versao`: todo mundo verá "Atualizamos os termos" no próximo acesso.
 */

export type IdDocumento = 'TERMOS_USO' | 'TERMOS_LOJA' | 'TERMOS_ENTREGADOR' | 'PRIVACIDADE';
export type PapelAceite = 'CLIENTE' | 'LOJISTA' | 'ENTREGADOR';

export type SecaoDocumento = { titulo: string; paragrafos: string[] };
export type DocumentoLegal = {
  id: IdDocumento;
  titulo: string;
  /** Data da versão (AAAA-MM-DD). Mudou o texto? Mude a versão. */
  versao: string;
  resumo: string;
  secoes: SecaoDocumento[];
};

/** Aviso mostrado no topo de cada documento enquanto o texto não for revisado por um advogado. */
export const AVISO_MODELO =
  'Modelo em revisão: este texto ainda será revisado por um advogado antes do lançamento. Os dados entre colchetes serão preenchidos.';

const EMPRESA = '[razão social do Ilook], CNPJ [número], com sede em [endereço]';
const CONTATO = '[e-mail de atendimento]';
const ENCARREGADO = '[nome e e-mail do encarregado de dados]';

export const DOCUMENTOS: Record<IdDocumento, DocumentoLegal> = {
  TERMOS_USO: {
    id: 'TERMOS_USO',
    titulo: 'Termos de Uso',
    versao: '2026-12-11',
    resumo: 'As regras para usar o Ilook: conta, pedidos, pagamentos, cancelamentos e responsabilidades.',
    secoes: [
      {
        titulo: '1. O que é o Ilook',
        paragrafos: [
          `O Ilook é uma plataforma de ${EMPRESA}, que liga clientes, lojas físicas da cidade e entregadores. O Ilook não fabrica nem vende os produtos: quem vende é a loja, e quem entrega é um entregador parceiro.`,
          'Ao criar uma conta ou usar o app, você concorda com estes Termos e com a Política de Privacidade.',
        ],
      },
      {
        titulo: '2. Sua conta',
        paragrafos: [
          'Para criar uma conta você precisa ter 18 anos ou mais e informar dados verdadeiros: nome, CPF, data de nascimento, celular e e-mail.',
          'A conta é pessoal. Guarde sua senha com cuidado e avise o Ilook se perceber uso que não foi seu. Você responde pelo que for feito com a sua conta.',
          'Você pode excluir a sua conta quando quiser, pelo próprio app (Perfil > Excluir minha conta), desde que não haja pedido em andamento.',
        ],
      },
      {
        titulo: '3. Pedidos',
        paragrafos: [
          'Cada pedido é de uma loja só. Os preços, a disponibilidade e a descrição dos produtos são informados pela loja.',
          'A taxa de entrega aparece antes de você confirmar o pedido. Ela pode ser fixa ou calculada pela distância até o seu endereço.',
          'Ao receber o pedido, você informa ao entregador o código de entrega que aparece no app. Só diga o código quando estiver com o pedido em mãos: ele confirma a entrega e libera o pagamento para a loja.',
        ],
      },
      {
        titulo: '4. Pagamento',
        paragrafos: [
          'O pagamento é feito pelo app, por Pix ou cartão, processado pelo Mercado Pago. O Ilook não vê nem guarda os dados do seu cartão.',
          'O valor fica guardado pelo Ilook até a entrega ser confirmada e só então é repassado à loja. Um Pix que não for pago dentro do prazo mostrado cancela o pedido.',
        ],
      },
      {
        titulo: '5. Cancelamentos e devoluções do dinheiro',
        paragrafos: [
          'Você pode cancelar enquanto a loja ainda não aceitou o pedido. Se a loja recusar ou cancelar, ou se a entrega não puder ser feita, o valor pago volta para você pelo mesmo meio de pagamento.',
          'Problemas com o produto (defeito, item errado ou faltando) devem ser informados pelo app. O Ilook ajuda a resolver com a loja, respeitando o Código de Defesa do Consumidor.',
        ],
      },
      {
        titulo: '6. O que não é permitido',
        paragrafos: [
          'Usar o app para fraude, para pedidos falsos, para ofender lojas ou entregadores, para tentar invadir o sistema ou para vender ou comprar produtos proibidos por lei. Nesses casos a conta pode ser suspensa ou encerrada.',
        ],
      },
      {
        titulo: '7. Responsabilidades',
        paragrafos: [
          'A loja responde pela qualidade, pela origem e pela descrição dos produtos. O entregador responde pelo transporte. O Ilook responde pelo funcionamento da plataforma e pelo dinheiro que fica sob a sua guarda até a entrega.',
          'O app pode ficar fora do ar por manutenção ou por falhas de internet; quando isso acontecer, pedidos pagos e não entregues são resolvidos com devolução do valor.',
        ],
      },
      {
        titulo: '8. Mudanças e contato',
        paragrafos: [
          'Quando estes Termos mudarem, o app avisa e pede o seu aceite da nova versão.',
          `Dúvidas e reclamações: ${CONTATO}. Fica eleito o foro da comarca do consumidor para resolver qualquer questão.`,
        ],
      },
    ],
  },

  TERMOS_LOJA: {
    id: 'TERMOS_LOJA',
    titulo: 'Termos do Lojista',
    versao: '2026-12-11',
    resumo: 'Regras para vender no Ilook: cadastro e aprovação, plano, repasses, pedidos e produtos.',
    secoes: [
      {
        titulo: '1. Cadastro e aprovação',
        paragrafos: [
          'A loja pode ser cadastrada com CNPJ (empresa ou MEI) ou no CPF do dono. O responsável precisa ter 18 anos ou mais.',
          'A equipe do Ilook confere o documento, o responsável e a conta de recebimento antes de aprovar. Depois da aprovação, a loja faz um pedido teste para conhecer o caminho do pedido e só então pode abrir.',
        ],
      },
      {
        titulo: '2. Plano e comissão',
        paragrafos: [
          'A loja escolhe um plano com mensalidade, cobrada todo mês no cartão pelo Mercado Pago, e uma comissão por pedido. Os valores de cada plano aparecem no cadastro e na área Financeiro do app.',
          'Sem a mensalidade em dia, a loja fica pausada e não recebe pedidos até regularizar. A loja pode cancelar a mensalidade quando quiser.',
        ],
      },
      {
        titulo: '3. Recebimento (repasse)',
        paragrafos: [
          'O cliente paga ao Ilook. Depois que a entrega é confirmada com o código do cliente, o Ilook repassa à loja o valor dos produtos menos a comissão do plano e as tarifas informadas no Financeiro.',
          'O repasse vai só para uma chave Pix ou conta bancária do mesmo titular do CPF ou CNPJ da loja. Ao trocar a chave, ela é conferida de novo antes do próximo repasse.',
          'Se um pagamento for contestado ou devolvido ao cliente por problema causado pela loja, o valor pode ser descontado dos próximos repasses.',
        ],
      },
      {
        titulo: '4. Produtos e pedidos',
        paragrafos: [
          'A loja só anuncia produtos que pode vender por lei, com preço, fotos e descrição verdadeiros, e mantém a disponibilidade atualizada.',
          'A loja aceita ou recusa cada pedido pelo app, separa os produtos e entrega ao entregador. Pedido recusado ou cancelado tem o valor devolvido ao cliente.',
          'A loja escolhe a taxa de entrega (fixa ou pela distância) e quanto o entregador pode ganhar a mais se ninguém aceitar a corrida; esse valor extra sai da parte da loja.',
        ],
      },
      {
        titulo: '5. Dados dos clientes',
        paragrafos: [
          'A loja recebe nome, endereço e itens do pedido só para entregar aquele pedido. É proibido usar esses dados para outros fins, guardá-los fora do app ou repassá-los a terceiros.',
        ],
      },
      {
        titulo: '6. Suspensão e encerramento',
        paragrafos: [
          'O Ilook pode suspender a loja em caso de fraude, produtos proibidos, reclamações graves ou dados falsos. A loja pode encerrar a conta pelo app quando não houver pedidos em andamento nem repasses pendentes.',
        ],
      },
    ],
  },

  TERMOS_ENTREGADOR: {
    id: 'TERMOS_ENTREGADOR',
    titulo: 'Termos do Entregador',
    versao: '2026-12-11',
    resumo: 'Regras para fazer entregas pelo Ilook: requisitos, localização, corridas, código de entrega e ganhos.',
    secoes: [
      {
        titulo: '1. Quem pode entregar',
        paragrafos: [
          'O entregador é parceiro independente: escolhe quando fica disponível e quais corridas aceita. Não há vínculo de emprego com o Ilook.',
          'É preciso ter 18 anos ou mais. De moto ou carro, é preciso CNH válida na categoria. Na moto, valem os requisitos da Lei 12.009/2009 do motofrete, como 21 anos de idade, 2 anos de habilitação na categoria A e o curso especializado, além das regras da sua cidade.',
          'A equipe do Ilook confere os dados e a CNH antes de aprovar o cadastro.',
        ],
      },
      {
        titulo: '2. Localização',
        paragrafos: [
          'Enquanto você está disponível ou numa corrida, o app envia a sua localização para mostrar corridas perto de você. A loja vê onde você está quando vai buscar o pedido; o cliente vê quando você está a caminho dele. Fora disso, a localização não é usada.',
        ],
      },
      {
        titulo: '3. Corridas',
        paragrafos: [
          'Cada corrida oferecida mostra o valor antes de você aceitar. Se ninguém aceitar logo, o raio e o valor podem aumentar, até o limite que a loja escolher.',
          'O endereço completo do cliente aparece depois da retirada na loja. A entrega só é confirmada com o código que o cliente informa ao receber o pedido.',
        ],
      },
      {
        titulo: '4. Ganhos',
        paragrafos: [
          'O valor de cada entrega confirmada é repassado para a sua chave Pix, que precisa ser do seu próprio CPF.',
        ],
      },
      {
        titulo: '5. Conduta e segurança',
        paragrafos: [
          'Respeite as leis de trânsito, trate clientes e lojas com respeito e não abra os pacotes. Fraude, como confirmar entrega sem entregar, leva ao bloqueio da conta e à devolução dos valores.',
        ],
      },
    ],
  },

  PRIVACIDADE: {
    id: 'PRIVACIDADE',
    titulo: 'Política de Privacidade',
    versao: '2026-12-11',
    resumo: 'Quais dados o Ilook usa, para quê, com quem compartilha, por quanto tempo guarda e quais são os seus direitos (LGPD).',
    secoes: [
      {
        titulo: '1. Quem cuida dos seus dados',
        paragrafos: [
          `O controlador dos dados é ${EMPRESA}. Encarregado de dados (DPO): ${ENCARREGADO}.`,
          'Esta Política segue a Lei Geral de Proteção de Dados (Lei 13.709/2018).',
        ],
      },
      {
        titulo: '2. Dados que usamos',
        paragrafos: [
          'Conta: nome, CPF, data de nascimento, celular, e-mail e senha (guardada só em forma embaralhada, que nem o Ilook consegue ler).',
          'Pedidos: endereço de entrega, itens, valores e histórico.',
          'Lojas: CPF ou CNPJ, razão social, endereço da loja, responsável e dados de recebimento (chave Pix ou conta bancária).',
          'Entregadores: veículo, placa, CNH, chave Pix e a localização enquanto disponível ou em corrida.',
          'Pagamentos: o Mercado Pago processa Pix e cartão. O Ilook não recebe nem guarda número de cartão.',
        ],
      },
      {
        titulo: '3. Para que usamos',
        paragrafos: [
          'Para criar a conta e fazer o pedido chegar (execução do contrato); para emitir cobranças, repasses e cumprir obrigações fiscais (obrigação legal); para prevenir fraudes e proteger a conta (legítimo interesse); e para mandar avisos sobre os seus pedidos.',
          'O Ilook não vende seus dados.',
        ],
      },
      {
        titulo: '4. Com quem compartilhamos',
        paragrafos: [
          'A loja recebe o seu primeiro nome, o endereço e os itens do pedido. O entregador recebe o seu primeiro nome e o endereço completo só depois de retirar o pedido.',
          'Mercado Pago, para processar pagamentos e repasses. Serviço de mapas (Google), quando ligado, para calcular a distância da entrega. Serviço de notificações (Expo), para avisar sobre pedidos. Autoridades, quando a lei exigir.',
        ],
      },
      {
        titulo: '5. Como protegemos',
        paragrafos: [
          'CPF, celular, endereços, documentos e dados bancários ficam cifrados no banco de dados. O acesso usa conexão segura (HTTPS), há limite de tentativas de login e cada loja ou cliente só vê os próprios dados.',
        ],
      },
      {
        titulo: '6. Por quanto tempo guardamos',
        paragrafos: [
          'Enquanto a conta existir. Ao excluir a conta, seus dados pessoais são apagados ou anonimizados; registros de pedidos e pagamentos ficam guardados pelo prazo que a lei fiscal exige (em geral 5 anos), sem uso para outros fins.',
        ],
      },
      {
        titulo: '7. Seus direitos',
        paragrafos: [
          'Você pode pedir: confirmação de que usamos seus dados, acesso, correção, anonimização ou eliminação, portabilidade, informação sobre compartilhamento e revogação do consentimento (art. 18 da LGPD).',
          `A exclusão da conta é feita pelo próprio app (Perfil > Excluir minha conta). Os outros pedidos: ${CONTATO}. Você também pode reclamar na Autoridade Nacional de Proteção de Dados (ANPD).`,
        ],
      },
      {
        titulo: '8. Menores de idade',
        paragrafos: ['O Ilook é para maiores de 18 anos e não cria contas para menores.'],
      },
      {
        titulo: '9. Mudanças',
        paragrafos: ['Quando esta Política mudar, o app avisa e pede o seu aceite da nova versão.'],
      },
    ],
  },
};

/** Documentos que cada tipo de conta precisa aceitar. */
export const DOCUMENTOS_POR_PAPEL: Record<PapelAceite, IdDocumento[]> = {
  CLIENTE: ['TERMOS_USO', 'PRIVACIDADE'],
  LOJISTA: ['TERMOS_USO', 'TERMOS_LOJA', 'PRIVACIDADE'],
  ENTREGADOR: ['TERMOS_USO', 'TERMOS_ENTREGADOR', 'PRIVACIDADE'],
};

/** O que vai no cadastro: { documento: versão aceita }. */
export type Aceites = Partial<Record<IdDocumento, string>>;

/** Aceite das versões atuais dos documentos de um ou mais papéis (o app manda isso ao marcar as caixas). */
export function aceitesAtuais(...papeis: PapelAceite[]): Aceites {
  const r: Aceites = {};
  for (const p of papeis) for (const id of DOCUMENTOS_POR_PAPEL[p]) r[id] = DOCUMENTOS[id].versao;
  return r;
}

/** Documentos que faltam aceitar (ou que foram aceitos numa versão antiga). */
export function aceitesFaltando(papeis: PapelAceite[], aceitos: Aceites | null | undefined): IdDocumento[] {
  const precisa = new Set<IdDocumento>();
  for (const p of papeis) for (const id of DOCUMENTOS_POR_PAPEL[p]) precisa.add(id);
  return [...precisa].filter((id) => aceitos?.[id] !== DOCUMENTOS[id].versao);
}

export const ehDocumento = (v: unknown): v is IdDocumento => typeof v === 'string' && v in DOCUMENTOS;
