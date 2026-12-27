import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';

// No celular, o reflexo é desenhado pelo próprio fundo da View. Não captura
// a tela, o mapa ou o vídeo a cada quadro. A base também funciona sem gradiente.
const desfoque: ViewStyle = Platform.OS === 'web'
  ? ({ backdropFilter: 'blur(18px) saturate(145%)', WebkitBackdropFilter: 'blur(18px) saturate(145%)' } as ViewStyle)
  : {};

const reflexo = 'linear-gradient(160deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0.04) 32%, rgba(255,255,255,0) 33%, rgba(255,255,255,0) 70%, rgba(145,207,255,0.16) 100%)';
const cristal = 'linear-gradient(154deg, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0.52) 34%, rgba(203,225,255,0.22) 52%, rgba(255,255,255,0.48) 100%)';
const gelo = 'linear-gradient(117deg, rgba(209,228,255,0.56) 0%, rgba(255,255,255,0.77) 37%, rgba(236,244,255,0.38) 66%, rgba(191,218,255,0.53) 100%)';

const borda = {
  borderWidth: 1,
  borderColor: 'rgba(126,162,215,0.43)',
  borderTopColor: 'rgba(255,255,255,0.96)',
  borderBottomColor: 'rgba(107,144,200,0.53)',
};
const claro = {
  ...borda,
  backgroundColor: 'rgba(228,239,255,0.82)',
  backgroundImage: cristal,
  boxShadow: '0px 2px 5px rgba(15,49,111,0.09)',
};
const escuro = {
  ...borda,
  borderColor: 'rgba(122,173,254,0.52)',
  borderTopColor: 'rgba(198,226,255,0.86)',
  borderBottomColor: 'rgba(0,24,84,0.52)',
  backgroundColor: 'rgba(6,30,83,0.97)',
  backgroundImage: reflexo,
  boxShadow: '0px 3px 7px rgba(10,41,103,0.16)',
};
const barra = {
  ...desfoque,
  backgroundColor: 'rgba(249,252,255,0.84)',
  backgroundImage: gelo,
};

export const vidro = StyleSheet.create({
  claro,
  escuro,
  primario: {
    ...escuro, ...desfoque,
    backgroundColor: 'rgba(7,73,202,0.96)',
    backgroundImage: reflexo + ', linear-gradient(180deg, rgba(82,163,255,0.46), rgba(30,102,245,0.08) 46%, rgba(2,38,131,0.35))',
    boxShadow: '0px 5px 12px rgba(13,74,193,0.23)',
  },
  secundario: {
    ...claro, ...desfoque,
    boxShadow: '0px 4px 10px rgba(15,49,111,0.12)',
  },
  perigo: {
    ...escuro, ...desfoque,
    backgroundColor: 'rgba(173,28,38,0.97)',
    borderColor: 'rgba(204,64,79,0.54)',
    borderTopColor: 'rgba(255,199,202,0.95)',
    borderBottomColor: 'rgba(114,11,31,0.6)',
    boxShadow: '0px 4px 10px rgba(150,19,36,0.17)',
  },
  disponivel: {
    ...escuro,
    backgroundColor: 'rgba(3,104,70,0.97)',
    borderColor: 'rgba(103,219,181,0.66)',
    borderTopColor: 'rgba(203,255,226,0.9)',
    borderBottomColor: 'rgba(0,73,49,0.46)',
  },
  sobreVideo: {
    ...escuro, ...desfoque,
    backgroundColor: 'rgba(3,17,47,0.78)',
    borderColor: 'rgba(205,226,255,0.32)',
    borderTopColor: 'rgba(255,255,255,0.52)',
  },
  busca: { ...claro, ...desfoque, borderRadius: 24 },
  topo: {
    ...barra,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(149,177,222,0.42)',
  },
  rodape: {
    ...barra,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.98)',
    boxShadow: '0px -3px 14px rgba(14,47,103,0.09)',
  },
  navegacao: {
    ...barra, ...borda,
    borderRadius: 30,
    boxShadow: '0px 3px 14px rgba(11,42,103,0.16)',
  },
});

export function FundoCabecalho() {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, vidro.topo]} />;
}
