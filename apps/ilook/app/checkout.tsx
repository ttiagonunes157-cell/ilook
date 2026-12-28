import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  buscarCEP,
  ENDERECO_VAZIO,
  errosDoFormulario,
  formatarReais,
  mascararCEP,
  REGRAS_ENDERECO,
  semErros,
  somenteDigitos,
  type FormEndereco,
} from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../src/componentes/Vidro';
import { SafeAreaView } from 'react-native-safe-area-context';
import { cotarFrete, cotarFreteNacional, criarPedido, enderecosSalvos, mensagemDeErro, obterLoja, salvarEndereco, validarCupom } from '../src/api';
import type { CotacaoFreteNacional, FormaPagamento, Frete, Loja } from '../src/api/tipos';
import { Pulsar, Surgir, Tocavel } from '../src/animacao';
import { AvisoDev } from '../src/componentes/AvisoDev';
import { Botao } from '../src/componentes/Botao';
import { Campo } from '../src/componentes/Campo';
import { useCarrinho } from '../src/estado/carrinho';
import { useSessao } from '../src/estado/sessao';
import { useRecursos } from '../src/recursos';
import { BeneficiosRewards, useToqueRewards } from '../src/componentes/BeneficiosRewards';
import { tocarSom } from '../src/sons';

type Endereco = FormEndereco;
const chaveCidade = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]/g, '');

export default function Checkout() {
  const { usuario, carregando } = useSessao();
  const carrinho = useCarrinho();
  const { rewards } = useRecursos();
  const confirmarToque = useToqueRewards();
  const [loja, setLoja] = useState<Loja | null>(null);
  const [endereco, setEndereco] = useState<Endereco>(ENDERECO_VAZIO);
  const [pagamento, setPagamento] = useState<FormaPagamento>('PIX');
  const [cepStatus, setCepStatus] = useState<'' | 'buscando' | 'nao-encontrado' | 'falhou'>('');
  const [mostrarErros, setMostrarErros] = useState(false);
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);
  // Entrega pela distância: o servidor calcula com o endereço (mesmo cálculo do pedido).
  const [frete, setFrete] = useState<Frete | null>(null);
  const [freteStatus, setFreteStatus] = useState<'' | 'calculando' | 'erro'>('');
  const [freteErro, setFreteErro] = useState('');
  const [cotacaoNacional, setCotacaoNacional] = useState<CotacaoFreteNacional | null>(null);
  const [opcaoNacionalId, setOpcaoNacionalId] = useState('');
  const [tipoEntrega, setTipoEntrega] = useState<'ENTREGA'|'RETIRADA'>('ENTREGA');
  const [enderecos, setEnderecos] = useState<{id:string;apelido:string;endereco:FormEndereco;principal:boolean}[]>([]);
  const [apelidoEndereco, setApelidoEndereco] = useState('Casa');
  const [salvandoEndereco, setSalvandoEndereco] = useState(false);
  const [enderecoStatus, setEnderecoStatus] = useState('');
  const [codigoCupom, setCodigoCupom] = useState('');
  const [cupom, setCupom] = useState<{codigo:string;descontoCentavos:number}|null>(null);
  const [cupomStatus, setCupomStatus] = useState('');
  const tentativaCupom = useRef(0);
  const [validandoCupom, setValidandoCupom] = useState(false);
  function editarCodigo(codigo: string) {
    tentativaCupom.current++;
    setValidandoCupom(false);
    setCodigoCupom(codigo.toUpperCase());
    setCupom(null);
    setCupomStatus('');
  }
  useEffect(() => { editarCodigo(''); }, [usuario?.id, carrinho.lojaId, carrinho.subtotalCentavos]);
  async function aplicarCodigo(codigo: string) {
    if (!carrinho.lojaId) return;
    editarCodigo(codigo);
    const tentativa = tentativaCupom.current;
    setValidandoCupom(true);
    try {
      const r = await validarCupom(carrinho.lojaId, codigo, carrinho.subtotalCentavos);
      if (tentativa !== tentativaCupom.current) return;
      setCupom({ codigo: r.codigo, descontoCentavos: r.descontoCentavos });
      setCupomStatus(`Desconto de ${formatarReais(r.descontoCentavos)} aplicado.`);
      void tocarSom('cli_cupom_aplicado');
      confirmarToque();
    } catch (e) {
      if (tentativa === tentativaCupom.current) setCupomStatus(mensagemDeErro(e));
    } finally {
      if (tentativa === tentativaCupom.current) setValidandoCupom(false);
    }
  }

  useEffect(() => {
    if (carrinho.lojaId) obterLoja(carrinho.lojaId).then((d) => setLoja(d.loja), () => setLoja(null));
  }, [carrinho.lojaId]);

  useEffect(() => {
    if (!usuario) return;
    enderecosSalvos().then((lista) => {
      setEnderecos(lista);
      const principal = lista.find((e) => e.principal);
      if (principal) setEndereco(principal.endereco);
    }).catch(() => {});
  }, [usuario?.id]);

  // Quando o CEP fica completo, busca rua, bairro e cidade no ViaCEP.
  const cepDigitos = somenteDigitos(endereco.cep);
  useEffect(() => {
    if (cepDigitos.length !== 8) return;
    let ativo = true;
    setCepStatus('buscando');
    buscarCEP(cepDigitos)
      .then((r) => {
        if (!ativo) return;
        if (!r) return setCepStatus('nao-encontrado');
        setCepStatus('');
        setEndereco((e) => ({
          ...e,
          logradouro: r.logradouro || e.logradouro,
          bairro: r.bairro || e.bairro,
          cidade: r.cidade,
          uf: r.uf,
        }));
      })
      .catch(() => ativo && setCepStatus('falhou'));
    return () => {
      ativo = false;
    };
  }, [cepDigitos]);

  const porDistancia = !!loja?.taxaEntregaAPartirDe;
  const enderecoPronto = tipoEntrega === 'RETIRADA' || semErros(errosDoFormulario(endereco, REGRAS_ENDERECO));
  const mesmaCidade = !!loja && chaveCidade(endereco.cidade) === chaveCidade(loja.cidade) && endereco.uf.toUpperCase() === String(loja.uf ?? '').toUpperCase();
  const entregaNacional = tipoEntrega === 'ENTREGA' && !!loja && !mesmaCidade;
  const opcaoNacional = cotacaoNacional?.opcoes.find((o) => o.id === opcaoNacionalId) ?? null;
  const chaveEndereco = JSON.stringify(endereco);
  const chaveItens = JSON.stringify(carrinho.itens.map((i) => ({ produtoId: i.produto.id, quantidade: i.quantidade })).sort((a,b)=>a.produtoId.localeCompare(b.produtoId)));
  useEffect(() => {
    setFrete(null);
    setCotacaoNacional(null);
    setOpcaoNacionalId('');
    setFreteErro('');
    if (tipoEntrega === 'RETIRADA' || !enderecoPronto || !carrinho.lojaId || !usuario || !loja) return setFreteStatus('');
    if (entregaNacional) {
      if (!loja.entregaNacionalDisponivel) { setFreteErro('Esta loja ainda não habilitou transportadoras para envio nacional.'); setFreteStatus('erro'); return; }
      if (!(loja.ufsAtendidas ?? []).includes(endereco.uf.toUpperCase())) { setFreteErro(`Esta loja não configurou envio para ${endereco.uf.toUpperCase()}.`); setFreteStatus('erro'); return; }
    } else if (!porDistancia) return setFreteStatus('');
    let ativo = true;
    setFreteStatus('calculando');
    // Espera a pessoa parar de digitar para não consultar a cada letra.
    const t = setTimeout(() => {
      const consulta = entregaNacional
        ? cotarFreteNacional(carrinho.lojaId!, somenteDigitos(endereco.cep), endereco.uf.toUpperCase(), carrinho.itens.map((i)=>({produtoId:i.produto.id,quantidade:i.quantidade})))
        : cotarFrete(carrinho.lojaId!, { ...endereco, uf: endereco.uf.toUpperCase() });
      consulta.then((f: any) => {
        if (!ativo) return;
        if (entregaNacional) {
          const c = f as CotacaoFreteNacional;
          setCotacaoNacional(c);
          setOpcaoNacionalId(c.opcoes[0]?.id ?? '');
        } else setFrete(f as Frete);
        setFreteStatus('');
      }).catch((e) => {
        if (!ativo) return;
        setFreteErro(mensagemDeErro(e));
        setFreteStatus('erro');
      });
    }, 600);
    return () => {
      ativo = false;
      clearTimeout(t);
    };
  }, [tipoEntrega, porDistancia, entregaNacional, enderecoPronto, chaveEndereco, chaveItens, carrinho.lojaId, usuario?.id, loja?.id, loja?.entregaNacionalDisponivel, loja?.ufsAtendidas]);

  if (carregando) return <ActivityIndicator color={cores.azulEletrico} style={{ marginTop: 40 }} />;
  if (!usuario) {
    return (
      <View style={estilos.centro}>
        <Text style={estilos.titulo}>Entre para finalizar o pedido</Text>
        <Botao
          titulo="Entrar"
          aoTocar={() => router.replace({ pathname: '/entrar', params: { voltar: '/checkout' } })}
          estilo={{ alignSelf: 'stretch' }}
        />
      </View>
    );
  }

  if (carrinho.itens.length === 0) {
    return (
      <View style={estilos.centro}>
        <Text style={estilos.titulo}>Seu carrinho está vazio</Text>
        <Botao titulo="Ver lojas" aoTocar={() => router.navigate('/')} estilo={{ alignSelf: 'stretch' }} />
      </View>
    );
  }

  const erros = tipoEntrega === 'RETIRADA' ? {} : errosDoFormulario(endereco, REGRAS_ENDERECO);
  const erroDe = (c: keyof Endereco) => (mostrarErros ? erros[c] : undefined);
  const mudar = (c: keyof Endereco) => (v: string) => setEndereco((e) => ({ ...e, [c]: v }));

  const taxa = tipoEntrega === 'RETIRADA' ? 0 : entregaNacional ? (opcaoNacional?.precoCentavos ?? 0) : frete ? frete.taxaCentavos : loja ? loja.taxaEntregaCentavos : 0;
  const total = Math.max(0, carrinho.subtotalCentavos - (cupom?.descontoCentavos ?? 0)) + taxa;
  // Por distância, só deixa pedir depois de saber o valor certo da entrega.
  const esperandoFrete = tipoEntrega === 'ENTREGA' && enderecoPronto && (entregaNacional ? !opcaoNacional : porDistancia && !frete);
  const textoEntrega = tipoEntrega === 'RETIRADA' ? 'Grátis · retirada no balcão' : !loja
    ? '...'
    : entregaNacional
      ? opcaoNacional ? `${formatarReais(opcaoNacional.precoCentavos)} · ${opcaoNacional.transportadora} ${opcaoNacional.modalidade} · ${opcaoNacional.prazoDias} dias` : freteStatus === 'erro' ? 'indisponível' : 'calculando...'
      : porDistancia && !frete
      ? freteStatus === 'calculando'
        ? 'calculando...'
        : `a partir de ${formatarReais(loja.taxaEntregaCentavos)}`
      : `${formatarReais(taxa)}${frete?.distanciaMetros ? ` · ${(frete.distanciaMetros / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km` : ''}`;

  async function fazerPedido() {
    setMostrarErros(true);
    setErroGeral('');
    if ((tipoEntrega !== 'RETIRADA' && !semErros(erros)) || !carrinho.lojaId || (entregaNacional && (!cotacaoNacional || !opcaoNacional)) || (porDistancia && !entregaNacional && tipoEntrega === 'ENTREGA' && !frete)) return;
    setEnviando(true);
    try {
      const pedido = await criarPedido({
        lojaId: carrinho.lojaId,
        itens: carrinho.itens,
        ...(tipoEntrega === 'ENTREGA' ? { endereco: { ...endereco, uf: endereco.uf.toUpperCase() } } : {}),
        pagamento,
        tipoEntrega,
        cupom: cupom?.codigo,
        ...(entregaNacional && cotacaoNacional && opcaoNacional ? { cotacaoFreteId: cotacaoNacional.cotacaoId, freteServicoId: opcaoNacional.id } : {}),
      });
      carrinho.limpar();
      router.dismissAll();
      router.push(`/pedido/${pedido.id}`);
    } catch (e) {
      setErroGeral(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.fundo }}>
      <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <View style={estilos.intro}>
          <View style={estilos.introIcone}><Ionicons name="shield-checkmark-outline" size={22} color={cores.azulEletrico} /></View>
          <View style={{ flex: 1 }}><Text style={estilos.introTitulo}>Finalize seu pedido</Text><Text style={estilos.introTexto}>Confira os dados antes de pagar.</Text></View>
        </View>
        <AvisoDev />

        <Text style={estilos.secao}>Como receber</Text>
        <View style={estilos.cartao}>
          <Tocavel onPress={() => setTipoEntrega('ENTREGA')} estilo={[estilos.opcao, tipoEntrega==='ENTREGA'&&estilos.opcaoAtiva]}>
            <View style={[estilos.radio,tipoEntrega==='ENTREGA'&&estilos.radioAtivo]} /><Text style={estilos.opcaoTexto}>Receber no endereço</Text>
          </Tocavel>
          {loja?.retiradaHabilitada && <Tocavel onPress={() => setTipoEntrega('RETIRADA')} estilo={[estilos.opcao,tipoEntrega==='RETIRADA'&&estilos.opcaoAtiva]}>
            <View style={[estilos.radio,tipoEntrega==='RETIRADA'&&estilos.radioAtivo]} /><Text style={estilos.opcaoTexto}>Retirar na loja · sem taxa</Text>
          </Tocavel>}
        </View>

        {tipoEntrega === 'ENTREGA' && <>
        <Text style={estilos.secao}>Endereço de entrega</Text>
        {!!enderecos.length && <View style={estilos.cartao}><Text style={estilos.nota}>Endereços salvos</Text><View style={estilos.enderecos}>
          {enderecos.map((e)=><Tocavel key={e.id} onPress={()=>setEndereco(e.endereco)} estilo={estilos.enderecoChip}><Text style={estilos.enderecoChipTexto}>{e.apelido}</Text></Tocavel>)}
        </View></View>}
        <View style={estilos.cartao}>
          <Campo
            rotulo="CEP"
            valor={endereco.cep}
            aoMudar={mudar('cep')}
            mascara={mascararCEP}
            teclado="number-pad"
            placeholder="00000-000"
            erro={erroDe('cep')}
            dica={
              cepStatus === 'buscando'
                ? 'Buscando endereço...'
                : cepStatus === 'nao-encontrado'
                  ? 'CEP não encontrado. Preencha o endereço abaixo.'
                  : cepStatus === 'falhou'
                    ? 'Não consegui consultar o CEP. Preencha o endereço abaixo.'
                    : undefined
            }
          />
          {cepStatus === 'buscando' && <ActivityIndicator color={cores.azul} style={{ marginBottom: 8 }} />}
          <Campo rotulo="Rua" valor={endereco.logradouro} aoMudar={mudar('logradouro')} palavras erro={erroDe('logradouro')} />
          <View style={estilos.duas}>
            <View style={{ flex: 1 }}>
              <Campo rotulo="Número" valor={endereco.numero} aoMudar={mudar('numero')} maiusculas erro={erroDe('numero')} />
            </View>
            <View style={{ flex: 2 }}>
              <Campo rotulo="Complemento" valor={endereco.complemento} aoMudar={mudar('complemento')} placeholder="Apto, bloco..." />
            </View>
          </View>
          <Campo rotulo="Bairro" valor={endereco.bairro} aoMudar={mudar('bairro')} palavras erro={erroDe('bairro')} />
          <View style={estilos.duas}>
            <View style={{ flex: 3 }}>
              <Campo rotulo="Cidade" valor={endereco.cidade} aoMudar={mudar('cidade')} palavras erro={erroDe('cidade')} />
            </View>
            <View style={{ flex: 1 }}>
              <Campo
                rotulo="UF"
                valor={endereco.uf}
                aoMudar={(v) => mudar('uf')(v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2))}
                maiusculas
                erro={erroDe('uf')}
              />
            </View>
          </View>
          <Campo rotulo="Salvar endereço com o nome (opcional)" valor={apelidoEndereco} aoMudar={setApelidoEndereco} placeholder="Casa, trabalho..." />
          <Botao titulo={salvandoEndereco?'Salvando...':'Salvar este endereço'} variante="secundario" desativado={salvandoEndereco||!enderecoPronto} aoTocar={async()=>{
            setSalvandoEndereco(true); setEnderecoStatus(''); try { const salvo=await salvarEndereco(apelidoEndereco,{...endereco,uf:endereco.uf.toUpperCase()}); setEnderecos((atual)=>[...atual.filter((x)=>x.id!==salvo.id),salvo]); setEnderecoStatus('Endereço salvo na sua conta.'); } catch(e) { setErroGeral(mensagemDeErro(e)); } finally { setSalvandoEndereco(false); }
          }} />
          {!!enderecoStatus && <Text style={estilos.sucessoTexto}>{enderecoStatus}</Text>}
        </View>
        </>}

        {entregaNacional && <View style={[estilos.cartao,{marginTop:12}]}>
          <Text style={estilos.nota}>Opções reais de transportadora</Text>
          {freteStatus === 'calculando' && <ActivityIndicator color={cores.azulEletrico} />}
          {cotacaoNacional?.opcoes.map((o)=>{
            const ativa=o.id===opcaoNacionalId;
            return <Tocavel key={o.id} accessibilityRole="radio" accessibilityState={{checked:ativa}} onPress={()=>setOpcaoNacionalId(o.id)} estilo={[estilos.opcao,ativa&&estilos.opcaoAtiva]}>
              <View style={[estilos.radio,ativa&&estilos.radioAtivo]} />
              <View style={{flex:1}}><Text style={estilos.opcaoTexto}>{o.transportadora} · {o.modalidade}</Text><Text style={estilos.nota}>Prazo da transportadora: {o.prazoDias} dias úteis · preparação: {loja?.prazoPreparacaoDias ?? 1} dias</Text></View>
              <Text style={estilos.opcaoTexto}>{formatarReais(o.precoCentavos)}</Text>
            </Tocavel>;
          })}
          {(!cotacaoNacional || !cotacaoNacional.opcoes.length) && freteStatus !== 'calculando' && <Text style={estilos.erro}>{freteErro || 'Nenhuma transportadora disponível.'}</Text>}
          <Text style={estilos.nota}>A cotação expira em 5 minutos e será conferida novamente antes do pagamento.</Text>
          {!!loja?.retiradaHabilitada && <Text style={estilos.nota}>Retirada na loja também está disponível: selecione essa opção acima.</Text>}
        </View>}

        <Text style={estilos.secao}>Pagamento</Text>
        <View style={estilos.cartao}>
          {(['PIX', 'CARTAO'] as FormaPagamento[]).map((f) => {
            const ativo = f === pagamento;
            return (
              <Tocavel
                key={f}
                accessibilityRole="radio"
                accessibilityState={{ checked: ativo }}
                onPress={() => setPagamento(f)}
                escala={0.98}
                estilo={[estilos.opcao, ativo && estilos.opcaoAtiva]}
              >
                <View style={[estilos.radio, ativo && estilos.radioAtivo]} />
                <Text style={estilos.opcaoTexto}>{f === 'PIX' ? 'Pix' : 'Cartão de crédito'}</Text>
              </Tocavel>
            );
          })}
          <Text style={estilos.nota}>
            {pagamento === 'PIX'
              ? 'No próximo passo aparece o Pix copia e cola para pagar no app do seu banco.'
              : 'No próximo passo abre a página segura do Mercado Pago para digitar o cartão. O Ilook não vê nem guarda os dados do cartão.'}
          </Text>
          <Text style={estilos.nota}>
            O pagamento é recebido pelo Ilook e só vai para a loja depois que você receber o pedido. Se o pedido for
            cancelado, o valor volta para você.
          </Text>
        </View>

        <Text style={estilos.secao}>Resumo</Text>
        <View style={estilos.cartao}>
          {carrinho.itens.map((item, i) => <View key={`${item.produto.id}-${i}`} style={estilos.linhaItem}><Text numberOfLines={1} style={estilos.itemResumo}>{item.quantidade}× {item.produto.nome}{item.variacao ? ` · ${item.variacao}` : ''}</Text><Text style={estilos.valorItem}>{formatarReais(item.produto.precoCentavos * item.quantidade)}</Text></View>)}
          <View style={estilos.resumoDivisor} />
          {rewards && carrinho.lojaId && <BeneficiosRewards key={usuario.id + carrinho.lojaId} lojaId={carrinho.lojaId}
            subtotal={carrinho.subtotalCentavos} codigo={cupom?.codigo} aplicar={aplicarCodigo} />}
          <Campo rotulo="Cupom de desconto" valor={codigoCupom} aoMudar={editarCodigo} placeholder="Código do cupom" maiusculas />
          <Botao titulo="Aplicar cupom" variante="secundario" carregando={validandoCupom}
            desativado={!codigoCupom.trim()} aoTocar={() => aplicarCodigo(codigoCupom)} />
          {!!cupomStatus && <Text style={estilos.nota}>{cupomStatus}</Text>}
          <Linha rotulo={`Produtos (${carrinho.lojaNome})`} valor={formatarReais(carrinho.subtotalCentavos)} />
          {!!cupom?.descontoCentavos && <Linha rotulo={`Cupom ${cupom.codigo}`} valor={`− ${formatarReais(cupom.descontoCentavos)}`} />}
          <Linha rotulo="Entrega" valor={textoEntrega} />
          <Pulsar chave={total}>
            <Linha rotulo="Total" valor={formatarReais(total)} forte />
          </Pulsar>
          {porDistancia && !enderecoPronto && <Text style={estilos.nota}>A entrega desta loja é pela distância: preencha o endereço para ver o valor.</Text>}
          {frete?.estimada && frete.distanciaMetros != null && (
            <Text style={estilos.nota}>Distância estimada em linha reta; o valor da entrega já está certo.</Text>
          )}
        </View>
        {freteStatus === 'erro' && (
          <Surgir deslocamento={4}>
            <Text style={estilos.erro}>{freteErro}</Text>
          </Surgir>
        )}
        {!!erroGeral && <Text style={estilos.erro}>{erroGeral}</Text>}
        {mostrarErros && !semErros(erros) && <Text style={estilos.erro}>Confira os campos do endereço.</Text>}
      </ScrollView>
      <SafeAreaView edges={['left', 'right', 'bottom']} style={estilos.rodape}>
        <Botao
          titulo={
            esperandoFrete && freteStatus !== 'erro'
              ? 'Calculando a entrega...'
              : pagamento === 'PIX'
                ? `Gerar QR Code Pix · ${formatarReais(total)}`
                : `Ir para o pagamento · ${formatarReais(total)}`
          }
          aoTocar={fazerPedido}
          carregando={enviando}
          desativado={!loja || esperandoFrete || validandoCupom}
        />
      </SafeAreaView>
    </View>
  );
}

function Linha({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <View style={estilos.linha}>
      <Text style={[estilos.rotulo, forte && estilos.forte]}>{rotulo}</Text>
      <Text style={[estilos.valor, forte && estilos.forte]}>{valor}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  centro: { flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center', gap: 16, backgroundColor: cores.fundo },
  titulo: { fontSize: fonte.media + 1, fontWeight: '700', color: cores.texto, textAlign: 'center' },
  secao: { fontSize: fonte.media, fontWeight: '700', color: cores.texto, marginTop: 18, marginBottom: 8 },
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, borderWidth: 1, borderColor: cores.borda },
  duas: { flexDirection: 'row', gap: 10 },
  opcao: {
    ...vidro.claro,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: raio.md,
    marginBottom: 8,
  },
  opcaoAtiva: { borderColor: cores.azulEletrico, borderTopColor: cores.azulEletrico, borderBottomColor: cores.azulEletrico, backgroundColor: cores.azulClaro },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: cores.borda },
  radioAtivo: { borderColor: cores.azulEletrico, borderWidth: 6 },
  opcaoTexto: { fontSize: fonte.normal + 1, fontWeight: '600', color: cores.texto },
  enderecos: { flexDirection:'row', flexWrap:'wrap', gap:8, marginTop:8 },
  enderecoChip: { ...vidro.claro, paddingHorizontal:12, paddingVertical:8, borderRadius:999 },
  enderecoChipTexto: { color:cores.azulEscuro, fontWeight:'700' },
  nota: { fontSize: fonte.pequena + 1, color: cores.textoSuave, marginTop: 6, lineHeight: 18 },
  linha: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, gap: 12 },
  rotulo: { color: cores.textoSuave, fontSize: fonte.normal, flexShrink: 1 },
  valor: { color: cores.texto, fontSize: fonte.normal },
  forte: { color: cores.texto, fontWeight: '800', fontSize: fonte.media },
  erro: { color: cores.erro, marginTop: 12, textAlign: 'center' },
  rodape: { ...vidro.rodape, padding: 16 },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 14, marginBottom: 8, borderRadius: raio.md, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda },
  introIcone: { width: 42, height: 42, borderRadius: raio.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.azulClaro },
  introTitulo: { color: cores.texto, fontSize: fonte.media, fontWeight: '900' },
  introTexto: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 2 },
  sucessoTexto: { color: cores.sucesso, fontSize: fonte.pequena + 1, marginTop: 8 },
  linhaItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 5 },
  itemResumo: { flex: 1, color: cores.texto, fontSize: fonte.pequena + 1 },
  valorItem: { color: cores.texto, fontSize: fonte.pequena + 1, fontWeight: '700' },
  resumoDivisor: { height: 1, backgroundColor: cores.borda, marginVertical: 8 },
});
