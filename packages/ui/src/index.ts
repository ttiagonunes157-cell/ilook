/** Design system do iLook: branco, azul-marinho e azul elétrico. */

export const cores = {
  azul: '#071B49',
  azulEscuro: '#041233',
  azulMedio: '#12326B',
  azulEletrico: '#155EEF',
  azulSombra: '#0B2458',
  azulClaro: '#EAF1FF',
  azulBrilho: '#8CB5FF',
  azulTextoClaro: '#D5E3FF',
  azulSeloClaro: '#BBD2FF',
  cinzaInverso: '#CBD5E1',
  branco: '#FFFFFF',
  fundo: '#FFFFFF',
  fundoSecundario: '#F3F6FB',
  texto: '#071B49',
  textoSuave: '#64748B',
  borda: '#E2E8F0',
  sucesso: '#12A150',
  sucessoClaro: '#E3F6EA',
  alerta: '#E8A317',
  alertaClaro: '#FDF3DC',
  erro: '#D93025',
  erroClaro: '#FCE8E6',
} as const;

export const espaco = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const raio = { sm: 10, md: 14, lg: 20, pilula: 999 } as const;

export const fonte = {
  pequena: 12,
  normal: 15,
  media: 17,
  titulo: 22,
  grande: 28,
} as const;

export const marca = {
  nome: 'iLook',
  nomeEntregador: 'Ilook Entregador',
  nomePainel: 'Ilook para Lojas',
  slogan: 'As lojas da sua cidade, na sua mão.',
} as const;
