import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { mascararTelefone } from '@ilook/shared';
import { cores, fonte, marca, raio } from '@ilook/ui';
import { Botao } from '../../src/componentes/Botao';
import { SairDeTodos } from '../../src/componentes/SairDeTodos';
import { IdentidadeGoogle } from '../../src/componentes/IdentidadeGoogle';
import { Carregando } from '../../src/componentes/Carregando';
import { LogoMarca } from '../../src/componentes/LogoMarca';
import { Tocavel } from '../../src/animacao';
import { useSessao } from '../../src/estado/sessao';
import { useLocalizacao } from '../../src/estado/localizacao';
import { useRecursos } from '../../src/recursos';
import { mensagemDeErro } from '../../src/api';
import { ESTUDIO_SONS_ATIVO } from '../../src/sons';

const SITUACAO = { EM_ANALISE: 'Em análise', APROVADA: 'Aprovada', REPROVADA: 'Reprovada' } as const;

export default function Perfil() {
  const recursos = useRecursos();
  const { usuario, sair, carregando } = useSessao();
  const [saindo, setSaindo] = useState(false);
  const [erroSaida, setErroSaida] = useState('');
  const { preferencia } = useLocalizacao();
  if (carregando) return <Carregando />;
  if (!usuario) return (
    <ScrollView style={{flex:1}} contentContainerStyle={[estilos.visitante,{flex:undefined,flexGrow:1}]}>
      <LogoMarca />
      <View style={estilos.avatarVisitante}><Ionicons name="person-outline" size={34} color={cores.azulEletrico} /></View>
      <Text style={estilos.tituloVisitante}>Entre na sua conta</Text>
      <Text style={estilos.textoVisitante}>Acompanhe seus pedidos, salve seus favoritos e gerencie seus endereços.</Text>
      <Botao titulo="Entrar" aoTocar={() => router.push('/entrar')} estilo={{ alignSelf: 'stretch', marginTop: 8 }} />
      <Botao titulo="Criar conta" variante="secundario" aoTocar={() => router.push('/cadastro')} estilo={{ alignSelf: 'stretch' }} />
      {ESTUDIO_SONS_ATIVO && (
        <Botao titulo="Estúdio Sonoro (Homologação)" variante="secundario" aoTocar={() => router.push('/dev-sons')} estilo={{ alignSelf: 'stretch' }} />
      )}
      <Tocavel accessibilityRole="link" onPress={() => router.push({ pathname: '/termos', params: { doc: 'PRIVACIDADE' } })} estilo={{ marginTop: 10 }}><Text style={estilos.link}>Política de Privacidade</Text></Tocavel>
      <Tocavel accessibilityRole="link" onPress={() => router.push({ pathname: '/termos', params: { doc: 'TERMOS_USO' } })}><Text style={estilos.link}>Termos de Uso</Text></Tocavel>
    </ScrollView>
  );

  const itensCompra = [
    { icone: 'map-outline', nome: 'Cidade e região', detalhe: preferencia ? `${preferencia.municipio.nome}/${preferencia.municipio.uf} · busca ${preferencia.modoBusca === 'LOCAL' ? 'local' : 'nacional'}` : 'Escolha onde quer encontrar lojas', aoTocar: () => router.push('/localizacao') },
    { icone: 'bag-outline', nome: 'Minhas compras', detalhe: 'Acompanhe seus pedidos', aoTocar: () => router.navigate('/pedidos') },
    { icone: 'location-outline', nome: 'Meus endereços', detalhe: 'Gerencie destinos salvos', aoTocar: () => router.push('/enderecos') },
    { icone: 'heart-outline', nome: 'Favoritos', detalhe: 'Lojas e produtos salvos', aoTocar: () => router.navigate('/favoritos') },
    ...(recursos.reservas||recursos.pendenciaCliente ? [{icone: 'calendar-outline' as const, nome: 'Minhas reservas', detalhe: 'Horários e códigos para experimentar na loja', aoTocar: () => router.push('/reservas')}] : []),
    ...(recursos.rewards ? [{icone: 'ribbon-outline' as const, nome: 'iLook Rewards', detalhe: 'Pontos, níveis e benefícios', aoTocar: () => router.push('/rewards')}] : []),
    { icone: 'pricetag-outline', nome: 'Cupons e descontos', detalhe: 'Consulte os cupons na página de cada loja', aoTocar: () => router.navigate('/') },
    { icone: 'card-outline', nome: 'Formas de pagamento', detalhe: 'Pix e cartão pelo checkout seguro', aoTocar: () => router.push('/pagamentos') },
  ] as const;
  const itensConfig = [
    { icone: 'volume-high-outline', nome: 'Sons e vibração', detalhe: 'Notificações, alertas, microinterações e modo silencioso', aoTocar: () => router.push('/configuracoes-sons') },
    ...(ESTUDIO_SONS_ATIVO
      ? [{ icone: 'musical-notes-outline', nome: 'Estúdio Sonoro (Homologação)', detalhe: 'Compare as 12 propostas e ouça todos os 34 eventos', aoTocar: () => router.push('/dev-sons') }]
      : []),
    { icone: 'help-circle-outline', nome: 'Ajuda e suporte', detalhe: 'Dúvidas frequentes sobre compras', aoTocar: () => router.push('/suporte') },
    { icone: 'information-circle-outline', nome: 'Sobre o iLook', detalhe: 'Conheça o aplicativo', aoTocar: () => router.push('/sobre') },
    { icone: 'document-text-outline', nome: 'Termos de Uso', detalhe: 'Consulte as regras do aplicativo', aoTocar: () => router.push({ pathname: '/termos', params: { doc: 'TERMOS_USO' } }) },
    { icone: 'shield-checkmark-outline', nome: 'Política de Privacidade', detalhe: 'Entenda como seus dados são usados', aoTocar: () => router.push({ pathname: '/termos', params: { doc: 'PRIVACIDADE' } }) },
  ] as const;

  return (
    <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo} showsVerticalScrollIndicator={false}>
      <Stack.Screen options={{ title: 'Perfil' }} />
      <View style={estilos.perfilCard}>
        <View style={estilos.avatar}><Text style={estilos.letra}>{usuario.nome.trim().charAt(0).toUpperCase()}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={estilos.ola}>Olá,</Text>
          <Text numberOfLines={1} style={estilos.nome}>{usuario.nome}</Text>
          <Text numberOfLines={1} style={estilos.email}>{usuario.email}</Text>
        </View>
          <Ionicons name="person-circle-outline" size={22} color={cores.azulEletrico} />
      </View>
      <View style={estilos.dados}>
        <Linha rotulo="Celular" valor={mascararTelefone(usuario.celular)} />
        <Linha rotulo="CPF" valor={usuario.cpf} />
      </View>

      {usuario.loja ? (
        <View style={estilos.lojaCard}>
          <View style={estilos.lojaMarca}><Ionicons name="storefront-outline" size={23} color={cores.branco} /></View>
          <View style={{ flex: 1 }}><Text style={estilos.lojaNome}>{usuario.loja.nomeFantasia}</Text><Text style={estilos.lojaDetalhe}>Loja · {SITUACAO[usuario.loja.situacao]}</Text></View>
          <Botao titulo="Abrir" variante="secundario" aoTocar={() => router.push('/lojista')} estilo={estilos.botaoLoja} />
        </View>
      ) : <Tocavel accessibilityRole="button" onPress={() => router.push('/lojista/cadastro')} estilo={estilos.conviteLoja}>
        <View style={estilos.iconeLinha}><Ionicons name="storefront-outline" size={20} color={cores.azulEletrico} /></View>
        <View style={{ flex: 1 }}><Text style={estilos.nomeLinha}>Tem uma loja?</Text><Text style={estilos.detalheLinha}>Cadastre seu negócio no iLook</Text></View>
        <Ionicons name="chevron-forward" size={18} color={cores.textoSuave} />
      </Tocavel>}

      {usuario.entregador ? <Tocavel accessibilityRole="button" onPress={() => router.push('/entregador')} estilo={estilos.conviteLoja}>
        <View style={estilos.iconeLinha}><Ionicons name="bicycle-outline" size={20} color={cores.azulEletrico} /></View>
        <View style={{ flex: 1 }}><Text style={estilos.nomeLinha}>Modo entregador</Text><Text style={estilos.detalheLinha}>{usuario.entregador.situacao}</Text></View>
        <Ionicons name="chevron-forward" size={18} color={cores.textoSuave} />
      </Tocavel> : <Tocavel accessibilityRole="button" onPress={() => router.push('/entregador/cadastro')} estilo={estilos.conviteLoja}>
        <View style={estilos.iconeLinha}><Ionicons name="bicycle-outline" size={20} color={cores.azulEletrico} /></View>
        <View style={{ flex: 1 }}><Text style={estilos.nomeLinha}>Quero fazer entregas</Text><Text style={estilos.detalheLinha}>Conheça o cadastro de entregador</Text></View>
        <Ionicons name="chevron-forward" size={18} color={cores.textoSuave} />
      </Tocavel>}

      <Grupo titulo="Minha conta" itens={itensCompra} />
      <Grupo titulo="Configurações e ajuda" itens={itensConfig} />

      {usuario.admin && <Botao titulo="Administração" variante="secundario" aoTocar={() => router.push('/admin')} estilo={{ marginTop: 12 }} />}
      {!!usuario.aceitesPendentes?.length && <Botao titulo="Revisar termos pendentes" variante="secundario" aoTocar={() => router.push('/termos')} estilo={{ marginTop: 12 }} />}
      {!!erroSaida && <Text accessibilityRole="alert" style={{color:cores.erro}}>{erroSaida}</Text>}
      <Botao titulo="Sair da conta" variante="secundario" carregando={saindo} aoTocar={async()=>{
        setErroSaida(''); setSaindo(true);
        try { await sair(); } catch (e) { setErroSaida(mensagemDeErro(e)); } finally { setSaindo(false); }
      }} estilo={{ marginTop: 14 }} />
      <IdentidadeGoogle vincular/>
      <SairDeTodos desativado={saindo} />
      <Botao titulo="Excluir minha conta" variante="texto" desativado={saindo} aoTocar={()=>router.push('/excluir-conta')} />
      <Text style={estilos.versao}>{marca.nome} · Moda ao seu alcance</Text>
    </ScrollView>
  );
}

function Grupo({ titulo, itens }: { titulo: string; itens: readonly { icone: string; nome: string; detalhe: string; aoTocar: () => void }[] }) {
  return <View style={estilos.grupo}><Text style={estilos.grupoTitulo}>{titulo}</Text><View style={estilos.grupoCard}>
    {itens.map((item, i) => <Tocavel key={item.nome} accessibilityRole="button" onPress={item.aoTocar} estilo={[estilos.item, i > 0 && estilos.itemBorda]}>
      <View style={estilos.iconeLinha}><Ionicons name={item.icone as keyof typeof Ionicons.glyphMap} size={20} color={cores.azul} /></View>
      <View style={{ flex: 1 }}><Text style={estilos.nomeLinha}>{item.nome}</Text><Text style={estilos.detalheLinha}>{item.detalhe}</Text></View>
      <Ionicons name="chevron-forward" size={18} color={cores.textoSuave} />
    </Tocavel>)}
  </View></View>;
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) { return <View style={estilos.linhaDado}><Text style={estilos.rotulo}>{rotulo}</Text><Text style={estilos.valor}>{valor}</Text></View>; }

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { padding: 16, paddingBottom: 32 },
  visitante: { flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center', gap: 12, backgroundColor: cores.fundo },
  avatarVisitante: { width: 76, height: 76, borderRadius: 38, marginTop: 16, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  tituloVisitante: { color: cores.texto, fontSize: fonte.titulo, fontWeight: '900', textAlign: 'center' },
  textoVisitante: { color: cores.textoSuave, fontSize: fonte.normal, textAlign: 'center', lineHeight: 22, marginBottom: 6 },
  link: { color: cores.azulEletrico, textDecorationLine: 'underline', textAlign: 'center' },
  perfilCard: { flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: cores.branco, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: 16 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: cores.azul, alignItems: 'center', justifyContent: 'center' },
  letra: { color: cores.branco, fontSize: 26, fontWeight: '800' },
  ola: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  nome: { color: cores.texto, fontSize: fonte.media, fontWeight: '900', marginTop: 1 },
  email: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 2 },
  dados: { backgroundColor: cores.branco, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 14, marginTop: 9 },
  linhaDado: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: cores.borda },
  rotulo: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  valor: { color: cores.texto, fontSize: fonte.pequena + 1, fontWeight: '600' },
  lojaCard: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, padding: 12, backgroundColor: cores.azul, borderRadius: raio.md },
  lojaMarca: { width: 40, height: 40, borderRadius: 12, backgroundColor: cores.azulMedio, alignItems: 'center', justifyContent: 'center' },
  lojaNome: { color: cores.branco, fontWeight: '800' },
  lojaDetalhe: { color: cores.azulTextoClaro, fontSize: fonte.pequena, marginTop: 2 },
  botaoLoja: { minHeight: 40, paddingHorizontal: 14 },
  conviteLoja: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginTop: 10, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md },
  grupo: { marginTop: 20 },
  grupoTitulo: { fontSize: fonte.media, fontWeight: '800', color: cores.texto, marginBottom: 8, marginLeft: 2 },
  grupoCard: { backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: 12 },
  item: { minHeight: 65, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  itemBorda: { borderTopWidth: 1, borderTopColor: cores.borda },
  iconeLinha: { width: 38, height: 38, borderRadius: 12, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  nomeLinha: { color: cores.texto, fontSize: fonte.normal, fontWeight: '700' },
  detalheLinha: { color: cores.textoSuave, fontSize: fonte.pequena, marginTop: 2 },
  versao: { textAlign: 'center', color: cores.textoSuave, fontSize: fonte.pequena, marginTop: 18 },
});
