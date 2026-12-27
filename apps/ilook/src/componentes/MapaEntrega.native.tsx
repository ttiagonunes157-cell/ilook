import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { cores, raio } from '@ilook/ui';
import type { PropsMapaEntrega, PontoMapa } from './MapaEntrega';

function decodificar(encoded:string){
  const pontos:{latitude:number;longitude:number}[]=[];let index=0,lat=0,lng=0;
  while(index<encoded.length){let resultado=0,deslocamento=0,b:number;do{b=encoded.charCodeAt(index++)-63;resultado|=(b&0x1f)<<deslocamento;deslocamento+=5;}while(b>=0x20);lat+=(resultado&1)?~(resultado>>1):(resultado>>1);
    resultado=0;deslocamento=0;do{b=encoded.charCodeAt(index++)-63;resultado|=(b&0x1f)<<deslocamento;deslocamento+=5;}while(b>=0x20);lng+=(resultado&1)?~(resultado>>1):(resultado>>1);
    pontos.push({latitude:lat/1e5,longitude:lng/1e5});
  }
  return pontos;
}

const coordenada=(p:PontoMapa)=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180?{latitude:p.lat,longitude:p.lng}:null;

export default function MapaEntrega({atual,loja,destino,polyline,altura=240}:PropsMapaEntrega){
  const mapa=useRef<MapView>(null);
  const [pronto,marcarPronto]=useState(false);
  const [largura,medir]=useState(0);
  const points=[coordenada(atual),coordenada(loja),coordenada(destino)].filter((x):x is NonNullable<typeof x>=>!!x);
  const mapas=Constants.expoConfig?.extra?.mapsNativosConfigurados;
  const configurado=typeof mapas==='boolean'?mapas:Platform.OS==='android'?mapas?.android===true:mapas?.ios===true;
  useEffect(()=>{
    if(!configurado||!points.length){marcarPronto(false);return;}
    if(!pronto||!largura)return;
    if(points.length>1) mapa.current?.fitToCoordinates(points,{edgePadding:{top:48,right:48,bottom:48,left:48},animated:true});
    else mapa.current?.animateToRegion({...points[0],latitudeDelta:0.025,longitudeDelta:0.025},350);
  },[configurado,pronto,largura,altura,atual?.lat,atual?.lng,loja?.lat,loja?.lng,destino?.lat,destino?.lng]);
  if(!configurado||points.length===0) return <View style={[estilos.vazio,{height:altura}]}><Text style={estilos.aviso}>{!configurado?'Configure a chave de mapas para mostrar o mapa nativo.':'Ainda não há coordenadas reais suficientes para o mapa.'}</Text></View>;
  const linha=polyline?decodificar(polyline):[];
  return <View style={[estilos.moldura,{height:altura}]}>
    <MapView ref={mapa} provider={Platform.OS==='android'?PROVIDER_GOOGLE:undefined} style={StyleSheet.absoluteFill}
      onMapReady={()=>marcarPronto(true)} onLayout={e=>medir(e.nativeEvent.layout.width)}
      initialRegion={{...points[0],latitudeDelta:0.025,longitudeDelta:0.025}} showsCompass showsScale>
      {atual&&coordenada(atual)&&<Marker coordinate={coordenada(atual)!} title="Entregador" pinColor="#155EEF" />}
      {loja&&coordenada(loja)&&<Marker coordinate={coordenada(loja)!} title="Retirada na loja" pinColor="#102D67" />}
      {destino&&coordenada(destino)&&<Marker coordinate={coordenada(destino)!} title="Endereço de entrega" pinColor="#16A34A" />}
      {linha.length>1&&<Polyline coordinates={linha} strokeColor={cores.azul} strokeWidth={5} />}
    </MapView>
  </View>;
}

const estilos=StyleSheet.create({moldura:{borderRadius:raio.md,overflow:'hidden',backgroundColor:'#E9EEF7'},vazio:{borderRadius:raio.md,backgroundColor:'#E9EEF7',alignItems:'center',justifyContent:'center',padding:18},aviso:{color:'#45536B',fontSize:13,textAlign:'center'}});
