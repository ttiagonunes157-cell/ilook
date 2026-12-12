/** Converte linhas do banco no formato que os apps recebem. Cada pessoa só recebe o que precisa ver. */
import type { Linha } from '../banco';
import { decifrar, decifrarJson, decifrarRecebimento } from '../cofre';

/** Endereço da foto na API (o app junta com o endereço do servidor). */
export const urlImagem = (id: unknown) => (id ? `/imagens/${id}` : null);

const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : d ? String(d) : null);

export function cpfParcial(cpf: string): string {
  const d = cpf.replace(/\D/g, '');
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : '***';
}

export function usuarioDTO(u: Linha, loja?: Linha | null, entregador?: Linha | null, aceitesPendentes: string[] = [], membro?: { permissao: string } | null) {
  return {
    id: u.id,
    nome: u.nome,
    email: u.email,
    celular: decifrar(u.celular),
    cpf: cpfParcial(String(decifrar(u.cpf) ?? '')),
    admin: !!u.admin,
    loja: loja
      ? { id: loja.id, nomeFantasia: loja.nome_fantasia, situacao: loja.situacao, ativada: !!loja.ativada_em, aberta: !!loja.aberta, ...(membro ? { membro: true, permissao: membro.permissao } : {}) }
      : null,
    entregador: entregador ? { id: entregador.id, situacao: entregador.situacao, disponivel: !!entregador.disponivel, veiculo: entregador.veiculo } : null,
    /** Termos ou política com versão nova (ou nunca aceitos): o app pede o aceite. */
    aceitesPendentes,
  };
}

export function lojaPublicaDTO(l: Linha) {
  return {
    id: l.id,
    nome: l.nome_fantasia,
    categoria: l.categoria,
    descricao: l.descricao,
    bairro: l.endereco?.bairro ?? '',
    cidade: l.endereco?.cidade ?? '',
    uf: l.endereco?.uf ?? '',
    municipioIbge: l.municipio_ibge ?? null,
    aberta: !!l.aberta,
    abertaAgora: !!l.abertaAgora,
    retiradaHabilitada: !!l.retirada_habilitada,
    entregaNacionalDisponivel: !!l.melhor_envio_conectado,
    ufsAtendidas: Array.isArray(l.ufs_atendidas) ? l.ufs_atendidas : [],
    entregaPropriaHabilitada: !!l.entrega_propria_habilitada,
    prazoPreparacaoDias: Number(l.prazo_preparacao_dias ?? 1),
    notaMedia: Number(l.nota_media ?? 0),
    totalAvaliacoes: Number(l.total_avaliacoes ?? 0),
    // Por distância: mostra o valor base como "a partir de" (o valor certo sai no carrinho, com o endereço).
    taxaEntregaCentavos: l.modo_taxa === 'DISTANCIA' ? l.frete_base_centavos : l.taxa_entrega_centavos,
    taxaEntregaAPartirDe: l.modo_taxa === 'DISTANCIA',
    tempoMinutos: [l.tempo_min, l.tempo_max] as [number, number],
    ficticia: !!l.ficticia,
    logoUrl: urlImagem(l.logo_id),
    capaUrl: urlImagem(l.capa_id),
  };
}

export function lojaPropriaDTO(l: Linha) {
  return {
    ...lojaPublicaDTO(l),
    tipoDocumento: l.tipo_documento,
    documento: decifrar(l.documento),
    razaoSocial: l.razao_social,
    telefone: l.telefone,
    endereco: l.endereco,
    plano: l.plano,
    recebimento: decifrarRecebimento(l.recebimento),
    situacao: l.situacao,
    assinaturaStatus: l.assinatura_status ?? 'ATIVA',
    assinaturaGraceAte: iso(l.assinatura_grace_ate),
    pixValidado: !!l.pix_validado_em,
    motivoReprovacao: l.motivo_reprovacao ?? null,
    ativada: !!l.ativada_em,
    ativadaEm: iso(l.ativada_em),
    acrescimoMaximoEntregadorCentavos: l.acrescimo_maximo_entregador_centavos ?? 0,
    frete: {
      modo: l.modo_taxa ?? 'FIXA',
      taxaFixaCentavos: l.taxa_entrega_centavos,
      baseCentavos: l.frete_base_centavos ?? 600,
      kmIncluidos: Number(l.frete_km_incluidos ?? 2),
      porKmCentavos: l.frete_por_km_centavos ?? 150,
      raioKm: Number(l.raio_entrega_km ?? 10),
    },
    localizacaoDefinida: l.lat != null && l.lng != null,
    retiradaHabilitada: !!l.retirada_habilitada,
    ufsAtendidas: l.ufs_atendidas ?? [],
    horarios: l.horarios ?? {},
  };
}

export function produtoDTO(p: Linha) {
  return {
    id: p.id,
    lojaId: p.loja_id,
    nome: p.nome,
    descricao: p.descricao,
    precoCentavos: p.preco_centavos,
    disponivel: !!p.disponivel,
    variacoes: p.variacoes ?? [],
    fotoUrl: urlImagem(p.foto_id),
    estoqueControlado: !!p.estoque_controlado,
    estoque: p.estoque_controlado ? (p.estoque ?? 0) : null,
    estoqueVariacoes: p.estoque_variacoes ?? {},
    pesoGramas: p.peso_gramas ?? null,
    alturaCm: p.embalagem_altura_cm == null ? null : Number(p.embalagem_altura_cm),
    larguraCm: p.embalagem_largura_cm == null ? null : Number(p.embalagem_largura_cm),
    comprimentoCm: p.embalagem_comprimento_cm == null ? null : Number(p.embalagem_comprimento_cm),
  };
}

function base(p: Linha, historico: Linha[]) {
  return {
    id: p.id,
    numero: p.numero,
    lojaId: p.loja_id,
    lojaNome: p.loja_nome ?? '',
    teste: !!p.teste,
    status: p.status,
    itens: p.itens,
    subtotalCentavos: p.subtotal_centavos,
    taxaEntregaCentavos: p.taxa_entrega_centavos,
    descontoCentavos: p.desconto_centavos ?? 0,
    tipoEntrega: p.tipo_entrega ?? 'ENTREGA',
    frete: p.frete_servico ? { ...(typeof p.frete_servico === 'string' ? JSON.parse(p.frete_servico) : p.frete_servico), provedor: p.frete_provedor ?? null } : null,
    cupomId: p.cupom_id ?? null,
    totalCentavos: p.total_centavos,
    endereco: decifrarJson(p.endereco),
    pagamentoForma: p.pagamento_forma,
    distanciaMetros: p.distancia_metros ?? null,
    acrescimoEntregadorCentavos: p.acrescimo_entregador_centavos ?? 0,
    historico: historico.map((h) => ({ status: h.para, em: iso(h.em) })),
    criadoEm: iso(p.criado_em),
    pagoEm: iso(p.pago_em),
    entregueEm: iso(p.entregue_em),
    chamadoEm: iso(p.chamado_em),
  };
}

/** O cliente vê o código de entrega e os dados para pagar. */
export function pedidoClienteDTO(p: Linha, historico: Linha[]) {
  return {
    ...base(p, historico),
    codigoEntrega: decifrar(p.codigo_entrega),
    pagamento: {
      forma: p.pagamento_forma,
      pixCopiaECola: p.pix_copia_cola,
      pixQrBase64: p.pix_qr_base64,
      pixLink: p.pix_link ?? null,
      checkoutUrl: p.checkout_url,
      expiraEm: iso(p.pagamento_expira_em),
    },
  };
}

/** A loja não vê o código de entrega (é o cliente que entrega ao entregador). */
export function pedidoLojaDTO(p: Linha, historico: Linha[]) {
  const mostraCodigoRetirada = ['BUSCANDO_ENTREGADOR','ENTREGADOR_A_CAMINHO','ENTREGADOR_NA_LOJA','EM_ROTA','ENTREGADOR_NO_DESTINO'].includes(p.status);
  return {
    ...base(p, historico),
    clienteNome: p.cliente_nome ? String(p.cliente_nome).split(' ')[0] : 'Pedido teste',
    codigoRetirada: mostraCodigoRetirada && p.tipo_entrega !== 'RETIRADA' ? decifrar(p.codigo_retirada) ?? null : null,
  };
}
