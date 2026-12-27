import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { URL_API } from '../api';
import { metrica, type Video } from './base';

type Props={v:Video;tocar:boolean;mudo:boolean;medir:boolean};
function Player({v,tocar,mudo,medir,repetir}:Props & {repetir:()=>void}) {
  const [falhou,erro]=useState(false);
  const [abriu,mostrar]=useState(false);
  const assistido=useRef(0);
  const player=useVideoPlayer(URL_API+'/feed/'+v.id+'/video',p=>{
    p.muted=true; p.loop=true; p.timeUpdateEventInterval=0.25;
  });
  useEffect(()=>{
    erro(player.status==='error');
    const status=player.addListener('statusChange',e=>erro(e.status==='error'));
    const tempo=player.addListener('timeUpdate',e=>{
      assistido.current=Math.max(assistido.current,Math.min(v.duracaoMs,e.currentTime*1000));
    });
    const fim=player.addListener('playToEnd',()=>{assistido.current=v.duracaoMs;});
    return ()=>{
      status.remove();tempo.remove();fim.remove();
      if(medir&&assistido.current>0)metrica(v.id,'ASSISTIR',assistido.current);
    };
  },[player,v.id,v.duracaoMs,medir]);
  useEffect(()=>{
    player.muted=mudo||!tocar;
    if(tocar)player.play();else player.pause();
  },[tocar,player,mudo]);
  return <>
    {!falhou && <VideoView player={player} style={[StyleSheet.absoluteFill,!abriu && {opacity:0}]}
      surfaceType="textureView" playsInline nativeControls={false} contentFit="cover" onFirstFrameRender={()=>mostrar(true)}/>}
    {falhou && <Pressable accessibilityRole="button" onPress={repetir} style={{zIndex:4,backgroundColor:'#071836EF',padding:16,borderRadius:18}}>
      <Text style={{color:'white',fontWeight:'700'}}>Falha ao carregar · tocar para tentar</Text></Pressable>}
  </>;
}

export function Filme({carregar,pausado,alternar,...p}:Props & {carregar:boolean;pausado:boolean;alternar:()=>void}) {
  const [tentativa,tentar]=useState(0);
  return <View style={[StyleSheet.absoluteFill,{alignItems:'center',justifyContent:'center'}]}>
    <Image style={StyleSheet.absoluteFill} resizeMode="cover" source={{uri:URL_API+'/feed/'+p.v.id+'/capa'}}/>
    {carregar && <Player key={tentativa} {...p} repetir={()=>tentar(n=>n+1)}/>}
    <Pressable accessibilityRole="button" accessibilityLabel={pausado?'Reproduzir vídeo':'Pausar vídeo'}
      onPress={alternar} style={[StyleSheet.absoluteFill,{alignItems:'center',justifyContent:'center'}]}>
      {pausado&&<View style={{padding:18,backgroundColor:'#020F2CAF',borderRadius:50}}><Ionicons name="play" size={36} color="white"/></View>}
    </Pressable>
  </View>;
}
