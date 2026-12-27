import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { ListaEsqueleto } from '../src/animacao';
import { Botao } from '../src/componentes/Botao';
import { useSessao } from '../src/estado/sessao';
import { useRecursos } from '../src/recursos';
import { ListaReservas } from '../src/reservas/ListaReservas';
import { s } from '../src/reservas/ui';

export default function MinhasReservas() {
  const { usuario,carregando } = useSessao();
  const { reservas,pendenciaCliente } = useRecursos();
  if (carregando) return <ListaEsqueleto comFoto={false}/>;
  if (!usuario) return <View style={s.area}>
    <Text style={s.secao}>Entre para ver suas reservas</Text>
    <Botao titulo="Entrar" aoTocar={()=>router.push({pathname:'/entrar',params:{voltar:'/reservas'}})}/>
  </View>;
  if (!reservas&&!pendenciaCliente) return <View style={s.area}><Text style={s.nota}>Reservas indisponíveis no momento.</Text></View>;
  return <ListaReservas key={usuario.id}/>;
}
