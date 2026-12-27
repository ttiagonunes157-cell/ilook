import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { formatarReais } from '@ilook/shared';
import { Esqueleto, Surgir } from '../src/animacao';
import { mensagemDeErro } from '../src/api';
import { data, desconto, painelRewards, salvarRewards, TIPOS, type Nivel, type Painel, type Recurso, type TipoCampanha } from '../src/api/rewards';
import { Abas, s, useToqueRewards } from '../src/componentes/BeneficiosRewards';
import { Botao } from '../src/componentes/Botao';
import { Campo } from '../src/componentes/Campo';
import { ErroCarregar } from '../src/componentes/Carregando';
import { useSessao } from '../src/estado/sessao';
import { useRecursos } from '../src/recursos';
import { usarDados } from '../src/usarDados';

const rotulos = {
  pontos: 'Pontos por evento', minimoCentavos: 'Mínimo em produtos após desconto, em centavos',
  limiteCliente: 'Máximo de créditos por pessoa', limiteTotal: 'Máximo de créditos na campanha',
  diasLiberacao: 'Dias para liberar após a entrega', diasValidade: 'Validade após a liberação em dias',
  diasDuracao: 'Duração da campanha em dias', meta: 'Número da compra que cumpre a meta',
};
const nomes: Record<string,string> = { COMPRA_PROPRIA:'Compra na própria loja', INDICACAO_RECUSADA:'Convite recusado',
  ESTORNO_PARCIAL:'Estorno parcial para revisão', lojas:'Loja participante', niveis:'Nível', campanhas:'Campanha', beneficios:'Benefício' };
type Salvar = (recurso: Recurso, dados: object) => Promise<boolean>;

export default function AdminRewards() {
  const { usuario } = useSessao();
  const { rewards } = useRecursos();
  if (!rewards || !usuario?.admin) return <Text style={s.pagina}>Área indisponível para esta conta.</Text>;
  return <Gerenciar key={usuario.id} />;
}

function Gerenciar() {
  const [aba, escolher] = useState('Campanhas');
  const [busca, digitar] = useState('');
  const [filtro, filtrar] = useState('');
  const [aviso, avisar] = useState('');
  const [falha, erroAoSalvar] = useState('');
  const [ocupado, ocupar] = useState(false);
  const toque = useToqueRewards();
  const { dados: p, carregando, erro, recarregar } = usarDados(() => painelRewards(filtro), [filtro]);
  const salvar: Salvar = async (recurso, dados) => {
    if (ocupado) return false;
    ocupar(true); avisar(''); erroAoSalvar('');
    try {
      await salvarRewards(recurso, dados);
      toque();
      avisar('Alteração registrada.');
      await recarregar();
      return true;
    } catch (e) { erroAoSalvar(mensagemDeErro(e)); return false; }
    finally { ocupar(false); }
  };
  if (erro) return <ErroCarregar mensagem={erro} tentar={recarregar} />;
  if (!p || carregando) return <View style={s.pagina}><Esqueleto altura={132} /><Esqueleto altura={78} /></View>;
  return <ScrollView contentContainerStyle={s.pagina} keyboardShouldPersistTaps="handled">
    <Surgir estilo={s.faixa}>
      <Text style={s.gelo}>Descontos em compras entregues</Text>
      <Text style={s.saldo}>{formatarReais(Number(p.resultados.descontos))}</Text>
      <Text style={s.gelo}>{p.resultados.usos} cupons usados · {p.resultados.contas} contas · {p.resultados.pontos} pts disponíveis</Text>
    </Surgir>
    <Abas opcoes={['Campanhas','Nova campanha','Níveis','Lojas','Benefícios','Movimentos','Sinais de risco','Auditoria']} atual={aba}
      escolher={v => { escolher(v); avisar(''); erroAoSalvar(''); }} />
    {['Nova campanha','Lojas','Benefícios'].includes(aba) && <View>
      <Campo rotulo="Buscar loja pelo nome" valor={busca} aoMudar={digitar} />
      <Botao titulo="Filtrar lojas e cupons" variante="secundario" aoTocar={() => filtrar(busca.trim())} />
    </View>}
    {!!falha && <Text accessibilityRole="alert" style={s.erro}>{falha}</Text>}
    {!!aviso && <Text accessibilityLiveRegion="polite" style={s.azul}>{aviso}</Text>}
    {aba==='Campanhas' && <>
      {!p.campanhas.length && <Text style={s.detalhe}>Nenhuma campanha criada. As compras só pontuam com uma campanha ativa.</Text>}
      {p.campanhas.map(c => <View key={c.id} style={s.caixa}>
        <Text style={s.titulo}>{c.nome}</Text>
        <Text style={s.detalhe}>{TIPOS[c.tipo]} · {c.pontos} pts · {c.loja ?? (c.tipo==='PARCEIRA'?'Lojas participantes':'Todas as lojas')}</Text>
        <Text style={s.detalhe}>{c.usos} de {c.limite_total} créditos · máximo de {c.limite_cliente} por conta</Text>
        <Text style={s.detalhe}>Mínimo de {formatarReais(c.minimo_centavos)} · libera em {c.dias_liberacao} dias · válido por {c.dias_validade} dias</Text>
        {c.termina_em && <Text style={s.rotulo}>Fim em {data(c.termina_em)}</Text>}
        {c.termina_em && +new Date(c.termina_em)<=Date.now() ? <Text style={s.detalhe}>Encerrada</Text> :
          <Botao titulo={c.ativa?'Pausar campanha':'Retomar campanha'} variante="secundario" desativado={ocupado} aoTocar={() => salvar('campanhas',{id:c.id,ativa:!c.ativa})} />}
      </View>)}
    </>}
    {aba==='Nova campanha' && <Nova p={p} salvar={salvar} ocupado={ocupado} />}
    {aba==='Níveis' && p.niveis.map(n => <EditarNivel key={n.ordem} nivel={n} salvar={salvar} ocupado={ocupado} />)}
    {aba==='Lojas' && <>
      {!p.lojas.length && <Text style={s.detalhe}>Nenhuma loja aprovada encontrada.</Text>}
      {p.lojas.map(l => <View key={l.id} style={s.caixa}>
        <Text style={s.titulo}>{l.nome}</Text>
        <Botao titulo={l.participante?'Suspender participação':'Incluir no Rewards'} variante="secundario" desativado={ocupado}
          aoTocar={() => salvar('lojas',{lojaId:l.id,ativa:!l.participante})} />
      </View>)}
    </>}
    {aba==='Benefícios' && <>
      <Text style={s.detalhe}>Use apenas cupons autorizados pela loja. Tornar exclusivo remove o cupom da oferta pública. Ao suspender o benefício, o código continua reservado.</Text>
      {!p.cupons.length && <Text style={s.detalhe}>Não há cupons criados pelas lojas participantes neste filtro.</Text>}
      {p.cupons.map(c => <Beneficio key={c.id} cupom={c} niveis={p.niveis} salvar={salvar} ocupado={ocupado} />)}
    </>}
    {aba==='Movimentos' && <>
      <Text style={s.detalhe}>Últimos 100 registros. Os identificadores podem ser selecionados para conferência.</Text>
      {!p.movimentos.length && <Text style={s.rotulo}>Sem movimentações.</Text>}
      {p.movimentos.map(m => <View key={m.id} style={s.item}>
        <Text style={s.titulo}>{m.valor} pts · {m.motivo}</Text>
        <Text style={s.detalhe}>{data(m.criado_em)} · {m.status} · {TIPOS[m.origem]}</Text>
        <Text selectable style={s.detalhe}>Conta {m.cliente_id}</Text>
        <Text selectable style={s.detalhe}>Pedido {m.pedido_id}</Text>
        <Text selectable style={s.detalhe}>Chave {m.chave}</Text>
      </View>)}
    </>}
    {['Sinais de risco','Auditoria'].includes(aba) && <Historico p={p} risco={aba==='Sinais de risco'} />}
    <Botao titulo="Atualizar painel" variante="texto" aoTocar={recarregar} />
  </ScrollView>;
}

function Nova({ p, salvar, ocupado }: { p: Painel; salvar: Salvar; ocupado: boolean }) {
  const [nome, definir] = useState('');
  const [tipo, selecionar] = useState<TipoCampanha>('COMPRA');
  const [campos, preencher] = useState<Record<string,string>>({});
  const [lojaId, loja] = useState<string | null>(null);
  const tipos = Object.keys(TIPOS) as TipoCampanha[];
  const chaves = Object.keys(rotulos).filter(k => (k!=='meta' || tipo==='META') && (k!=='limiteCliente' || !['PRIMEIRA','META'].includes(tipo)));
  const criar = async () => {
    const numeros = Object.fromEntries(chaves.map(k => [k, Number(campos[k])]));
    if (await salvar('campanhas',{...numeros,nome,tipo,lojaId})) { definir(''); preencher({}); loja(null); }
  };
  return <View style={s.caixa}>
    <Text style={s.titulo}>Nova campanha</Text>
    <Campo rotulo="Nome público" valor={nome} aoMudar={definir} />
    <Abas opcoes={Object.values(TIPOS)} atual={TIPOS[tipo]} escolher={v => selecionar(tipos.find(k => TIPOS[k]===v)!)} />
    <Text style={s.rotulo}>Alcance</Text>
    <Botao variante={lojaId?'secundario':'primario'} titulo={tipo==='PARCEIRA'?'Todas as participantes':'Todas as lojas'} aoTocar={() => loja(null)} />
    {p.lojas.filter(l=>l.participante).map(l => <Botao key={l.id} variante={lojaId===l.id?'primario':'secundario'} titulo={l.nome} aoTocar={() => loja(l.id)} />)}
    {chaves.map(k => <Campo key={k} rotulo={rotulos[k as keyof typeof rotulos]} valor={campos[k] ?? ''} teclado="number-pad"
      aoMudar={v=>preencher({...campos,[k]:v.replace(/\D/g,'')})} />)}
    <Text style={s.detalhe}>A campanha começa ao salvar e acumula com outras campanhas ativas.</Text>
    <Botao titulo="Ativar campanha" carregando={ocupado} desativado={nome.trim().length<3 || chaves.some(k=>!campos[k])} aoTocar={criar} />
  </View>;
}

function EditarNivel({ nivel: n, salvar, ocupado }: { nivel: Nivel; salvar: Salvar; ocupado: boolean }) {
  const [minimo, ajustar] = useState(String(n.minimo));
  const [multiplicador, definir] = useState(String(n.multiplicador_bps / 10000).replace('.',','));
  return <View style={s.caixa}>
    <Text style={s.titulo}>iLook {n.nome}</Text>
    <Campo rotulo="Pontos mínimos" valor={minimo} teclado="number-pad" aoMudar={ajustar} editavel={n.ordem>1} />
    <Campo rotulo="Multiplicador de 1 a 10" valor={multiplicador} teclado="decimal-pad" aoMudar={definir} />
    <Botao titulo="Salvar nível" variante="secundario" desativado={ocupado || !minimo || !multiplicador}
      aoTocar={() => salvar('niveis',{ordem:n.ordem,minimo:Number(minimo),multiplicadorBps:Math.round(Number(multiplicador.replace(',','.'))*10000)})} />
  </View>;
}

function Beneficio({cupom:c,niveis,salvar,ocupado}:{ cupom:Painel['cupons'][number]; niveis:Nivel[]; salvar:Salvar; ocupado:boolean }) {
  const [nivel, escolher] = useState(c.rewards_nivel ?? 1);
  return <View style={s.caixa}>
    <Text style={s.titulo}>{c.codigo} · {desconto(c)}</Text>
    <Text style={s.detalhe}>{c.loja}{!c.ativo?' · pausado pela loja':''}</Text>
    <Text style={s.rotulo}>Nível mínimo</Text>
    <Abas opcoes={niveis.map(n=>n.nome)} atual={niveis[nivel-1].nome} escolher={v=>escolher(niveis.find(n=>n.nome===v)!.ordem)} />
    <Botao titulo={c.rewards_ativo?'Atualizar nível':'Tornar exclusivo do Rewards'} desativado={ocupado}
      aoTocar={()=>salvar('beneficios',{cupomId:c.id,nivel,ativo:true})} />
    {c.rewards_ativo && <Botao titulo="Suspender benefício" variante="secundario" desativado={ocupado}
      aoTocar={()=>salvar('beneficios',{cupomId:c.id,nivel,ativo:false})} />}
  </View>;
}

function Historico({ p, risco }:{ p:Painel; risco:boolean }) {
  const eventos = p.auditoria.filter(a=>!risco || ['COMPRA_PROPRIA','INDICACAO_RECUSADA','ESTORNO_PARCIAL'].includes(a.acao));
  return <View>
    <Text style={s.detalhe}>{risco?'Sinais para revisão entre os últimos 100 eventos. Uma tentativa recusada, por si só, não comprova fraude.':'Últimas 100 alterações e alertas.'}</Text>
    {!eventos.length && <Text style={s.rotulo}>Nenhum evento encontrado.</Text>}
    {eventos.map(a=><View key={a.id} style={s.item}>
      <Text style={s.rotulo}>{nomes[a.acao] ?? a.acao} · {data(a.criado_em)}</Text>
      <Text selectable style={s.detalhe}>Conta {a.usuario_id}</Text>
      {Object.entries(a.dados).map(([k,v])=><Text key={k} selectable style={s.detalhe}>{k.replace(/_/g,' ')} · {typeof v==='boolean'?v?'Sim':'Não':v==null?'—':String(v)}</Text>)}
    </View>)}
  </View>;
}
