import { router } from 'expo-router';
import { useRecursos } from '../recursos';
import { useSessao } from '../estado/sessao';
import { chamar } from '../api';
import { Botao } from '../componentes/Botao';
import { usarDados } from '../usarDados';

type Props = { produtoId:string; variacao?:string|null; aoAbrir?:()=>void };
export function BotaoReserva(p:Props) {
  const { reservas } = useRecursos();
  return reservas && p.produtoId ? <Disponibilidade key={p.produtoId} {...p}/> : null;
}
function Disponibilidade({produtoId,variacao,aoAbrir}:Props) {
  const { usuario } = useSessao();
  const { dados,erro,recarregar } = usarDados(()=>chamar<{elegivel:boolean}>('GET',
    '/produtos/'+encodeURIComponent(produtoId)+'/reservas?resumo=1'),[produtoId]);
  if (erro) return <Botao variante="texto" titulo="Consultar reservas novamente" aoTocar={recarregar}/>;
  if (!dados?.elegivel) return null;
  function abrir() {
    aoAbrir?.();
    const destino = '/reservar?produtoId='+encodeURIComponent(produtoId)+(variacao ? '&variacao='+encodeURIComponent(variacao) : '');
    if (!usuario) router.push({pathname:'/entrar',params:{voltar:destino}});
    else router.push({pathname:'/reservar',params:{produtoId,variacao:variacao??''}});
  }
  return <Botao titulo="Reservar para experimentar" variante="secundario" aoTocar={abrir}/>;
}
