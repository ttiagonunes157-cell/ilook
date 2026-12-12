/**
 * Contrato interno para conectar um fornecedor KYC sem acoplar o fluxo de cadastro a uma API.
 * Nenhum provedor automático é ativado por padrão: a análise humana atual continua sendo a autoridade.
 * Imagens/documentos devem ser enviados diretamente ao SDK/endereço do provedor somente após contrato,
 * consentimento específico e validação jurídica; nunca retorne biometria bruta ao app.
 */
export type EstadoVerificacaoIdentidade = 'PENDENTE'|'APROVADA'|'RECUSADA'|'REVISAO_MANUAL';
export type TipoVerificacaoIdentidade = 'CPF'|'DOCUMENTO'|'BIOMETRIA'|'CNH_QR'|'LIVENESS';

export type SolicitacaoVerificacaoIdentidade = {
  verificacaoId:string;
  estado:EstadoVerificacaoIdentidade;
  etapas:TipoVerificacaoIdentidade[];
  urlColeta:string|null;
  expiraEm:string|null;
};

export type ResultadoVerificacaoIdentidade = {
  verificacaoId:string;
  estado:EstadoVerificacaoIdentidade;
  etapas:Partial<Record<TipoVerificacaoIdentidade,'PENDENTE'|'OK'|'FALHOU'|'INDISPONIVEL'>>;
  motivoPublico:string|null;
};

export interface ProvedorIdentidade {
  readonly identificador:string;
  solicitar(dados:{entregadorId:string;cpf:string;etapas:TipoVerificacaoIdentidade[]}):Promise<SolicitacaoVerificacaoIdentidade>;
  consultar(verificacaoId:string):Promise<ResultadoVerificacaoIdentidade>;
  validarWebhook(corpoBruto:string,assinatura:string|undefined):boolean;
}

/** Adapter atual: força a fila já existente de análise manual sem simular checagem externa. */
export class ProvedorIdentidadeManual implements ProvedorIdentidade {
  readonly identificador='MANUAL';
  async solicitar(dados:{entregadorId:string;cpf:string;etapas:TipoVerificacaoIdentidade[]}):Promise<SolicitacaoVerificacaoIdentidade>{
    if(!dados.entregadorId||!/^\d{11}$/.test(dados.cpf))throw new Error('Dados mínimos para revisão de identidade inválidos.');
    return {verificacaoId:`manual:${dados.entregadorId}`,estado:'PENDENTE',etapas:[...new Set(dados.etapas)],urlColeta:null,expiraEm:null};
  }
  async consultar(verificacaoId:string):Promise<ResultadoVerificacaoIdentidade>{
    if(!verificacaoId.startsWith('manual:'))throw new Error('Verificação não pertence ao provedor manual.');
    return {verificacaoId,estado:'PENDENTE',etapas:{CPF:'PENDENTE',DOCUMENTO:'PENDENTE',BIOMETRIA:'PENDENTE'},motivoPublico:'A documentação aguarda conferência humana.'};
  }
  validarWebhook(){return false;}
}

