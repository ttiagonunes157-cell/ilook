import { StyleSheet } from 'react-native';
import { cores } from '@ilook/ui';
import type { Loja, Produto } from '../api/tipos';
import { chamar } from '../api';

export type Video = {
  id:string; descricao:string; duracaoMs:number; loja:Loja; produtos:Produto[];
  curtidas:number; comentarios:number; curtido:boolean; seguindo:boolean; salvo:boolean;
};
export type Pagina = {videos:Video[]; mais:boolean; personalizar:boolean};
export type Acao = 'CURTIR'|'SALVAR'|'SEGUIR'|'BLOQUEAR';
export type Painel = 'Produtos'|'Comentários'|'Opções';
export function metrica(id:string,tipo:'ASSISTIR'|'CLICAR'|'COMPARTILHAR'|'ADICIONAR',tempoMs=0) {
  // A indisponibilidade das métricas nunca impede uma compra.
  void chamar('POST','/feed/'+id+'/evento',{tipo,tempoMs}).catch(()=>{});
}
export const s = StyleSheet.create({
  pagina:{padding:18,paddingBottom:60,gap:18,backgroundColor:'#F4F7FC',flexGrow:1},
  card:{padding:16,borderRadius:20,backgroundColor:'#fff',gap:12,borderColor:'#E0E8F4',borderWidth:1},
  linha:{flexDirection:'row',alignItems:'center',gap:10},
  opcoes:{flexDirection:'row',flexWrap:'wrap',gap:8,alignItems:'center'},
  titulo:{fontSize:22,letterSpacing:-.5,fontWeight:'800',color:cores.azul},
  nome:{fontSize:16,fontWeight:'700',color:cores.azul},
  miudo:{fontSize:14,color:cores.textoSuave,lineHeight:21},
  erro:{fontSize:14,color:cores.erro,lineHeight:21},
  campo:{borderWidth:1,borderColor:'#CAD7EC',borderRadius:14,padding:14,fontSize:16,color:cores.azul,minHeight:52,backgroundColor:'#fff'},
  chip:{paddingHorizontal:14,justifyContent:'center',backgroundColor:'#EDF2FB',borderRadius:16,minHeight:44},
  ativo:{backgroundColor:cores.azul},
  link:{fontWeight:'700',color:cores.azulEletrico,fontSize:14},
  foto:{width:64,height:74,borderRadius:12,backgroundColor:'#EDF2FB'},
});
