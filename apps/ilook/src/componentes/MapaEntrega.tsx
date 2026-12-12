import { StyleSheet, Text, View } from 'react-native';
import { cores, fonte, raio } from '@ilook/ui';

export type PontoMapa = {lat:number;lng:number}|null|undefined;
export type PropsMapaEntrega = {atual?:PontoMapa;loja?:PontoMapa;destino?:PontoMapa;polyline?:string|null;altura?:number};

/** Fallback web; o mapa com controles nativos é carregado apenas nos builds Android/iOS. */
export default function MapaEntrega(_props:PropsMapaEntrega){
  return <View style={estilos.fallback}><Text style={estilos.texto}>O mapa interativo está disponível no aplicativo iLook instalado.</Text></View>;
}

const estilos=StyleSheet.create({fallback:{minHeight:120,borderRadius:raio.md,backgroundColor:cores.fundoSecundario,alignItems:'center',justifyContent:'center',padding:16},texto:{fontSize:fonte.pequena,color:cores.textoSuave,textAlign:'center'}});
