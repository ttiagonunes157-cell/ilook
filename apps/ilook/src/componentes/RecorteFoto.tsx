import { useEffect, useMemo, useRef } from 'react';
import { Animated, Image, PanResponder, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { cores, raio } from '@ilook/ui';
import { useMovimentoReduzido } from '../animacao';
import type { Area, FotoLocal, Sugestao } from '../buscaFoto';

const limitar = (v:number, min:number, max:number) => Math.min(max, Math.max(min,v));

type Props = {
  foto: FotoLocal; area: Area; alterar: (a:Area) => void;
  sugestoes: Sugestao[]; buscando: boolean;
};

function Alca({inicio, area, alterar, w, h}: Pick<Props,'area'|'alterar'> & {inicio:boolean;w:number;h:number}) {
  // Conserva a área do início do gesto mesmo enquanto a tela recebe novas coordenadas.
  const atual = useRef({area, alterar});
  atual.current = {area, alterar};
  const gestos = useMemo(() => {
    let a: Area;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => { a = atual.current.area; },
      onPanResponderMove: (_,g) => {
        if (!a || (!g.dx && !g.dy)) return;
        const dx = g.dx/w, dy = g.dy/h;
        if (inicio) {
          const x = limitar(a.x + dx, 0, a.x+a.largura-0.1), y = limitar(a.y + dy, 0, a.y+a.altura-0.1);
          atual.current.alterar({x,y, largura:a.x+a.largura-x, altura:a.y+a.altura-y});
        } else atual.current.alterar({...a, largura:limitar(a.largura+dx,0.1,1-a.x), altura:limitar(a.altura+dy,0.1,1-a.y)});
      },
    });
  }, [inicio,w,h]);
  return <View {...gestos.panHandlers} style={[s.alca, inicio ? {top:-22,left:-22} : {bottom:-22,right:-22}]}>
    <View style={s.ponto}><Ionicons name="resize" color={cores.branco} size={16}/></View>
  </View>;
}

export function RecorteFoto({foto, area, alterar, sugestoes, buscando}: Props) {
  const janela = useWindowDimensions();
  const escala = Math.min((janela.width-80)/foto.width, 400/foto.width, 330/foto.height);
  const w = Math.max(1,foto.width*escala), h = Math.max(1,foto.height*escala);
  const x = area.x*w, y = area.y*h, largura = area.largura*w, altura = area.altura*h;
  const movimento = useRef(new Animated.Value(0)).current;
  const reduzido = useMovimentoReduzido();
  useEffect(() => {
    movimento.setValue(0);
    if (!buscando || reduzido) return;
    const ir = (toValue:number) => Animated.timing(movimento,{toValue,duration:850,useNativeDriver:Platform.OS!=='web'});
    const pulso = Animated.loop(Animated.sequence([ir(1),ir(0)]));
    pulso.start();
    return () => pulso.stop();
  }, [buscando,reduzido,movimento]);
  return <View style={s.moldura}>
    <View style={{width:w,height:h}}>
      <Image source={{uri:foto.uri}} accessibilityLabel="Prévia da foto escolhida" resizeMode="stretch" style={StyleSheet.absoluteFill}/>
      <View style={[s.sombra,{left:0,top:0,height:y,width:w}]}/>
      <View style={[s.sombra,{left:0,top:y+altura,bottom:0,width:w}]}/>
      <View style={[s.sombra,{left:0,top:y,width:x,height:altura}]}/>
      <View style={[s.sombra,{left:x+largura,top:y,right:0,height:altura}]}/>
      {sugestoes.map((a,i) => <View key={i} style={[s.numero,{left:w*(a.x+a.largura/2)-12,top:h*(a.y+a.altura/2)-12}]}>
        <Text style={{color:cores.branco,fontWeight:'800'}}>{i+1}</Text>
      </View>)}
      <View style={[s.area,{top:y,left:x,width:largura,height:altura}]}>
        {buscando ? <Animated.View style={[s.luz,{transform:[{translateY:movimento.interpolate({inputRange:[0,1],outputRange:[0,Math.max(0,altura-8)]})}]}]}/> :
          <>{[true,false].map((inicio) => <Alca key={String(inicio)} {...{inicio, area, alterar, w,h}}/>)}</>}
      </View>
    </View>
  </View>;
}

const s = StyleSheet.create({
  moldura:{backgroundColor:cores.azul, borderRadius:raio.lg,paddingVertical:22,alignItems:'center'},
  sombra:{position:'absolute',backgroundColor:'rgba(0,12,42,.63)'},
  area:{position:'absolute',borderColor:cores.branco,borderWidth:2},
  alca:{position:'absolute',height:44,width:44,alignItems:'center',justifyContent:'center'},
  ponto:{borderRadius:15,borderWidth:2,borderColor:cores.branco,backgroundColor:cores.azulEletrico,padding:4},
  numero:{position:'absolute',borderRadius:12,width:24,height:24,alignItems:'center',justifyContent:'center',backgroundColor:cores.azulEletrico},
  luz:{height:4,backgroundColor:'#58DEFF',shadowColor:'#58DEFF',shadowRadius:9,shadowOpacity:1,shadowOffset:{height:0,width:0}},
});
