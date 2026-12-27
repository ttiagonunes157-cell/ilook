import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { mensagemDeErro } from '../src/api';
import { Botao } from '../src/componentes/Botao';
import { Campo } from '../src/componentes/Campo';
import { Confirmacao } from '../src/componentes/Confirmacao';
import { CaixaAceite } from '../src/componentes/Termos';
import { useSessao } from '../src/estado/sessao';

/** Excluir a conta (direito da LGPD e exigência do Google Play e da App Store). */
export default function ExcluirConta() {
  const { usuario, excluirConta } = useSessao();
  const [entendi, setEntendi] = useState(false);
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const bloqueio = useRef(false);
  const [erro, setErro] = useState('');
  if (!usuario) return <Redirect href="/" />;

  async function excluir() {
    if (bloqueio.current || !confirmar || !entendi || senha.length < 8) return;
    bloqueio.current = true;
    setConfirmar(false);
    setEnviando(true);
    setErro('');
    try {
      await excluirConta(senha);
      router.dismissAll();
      router.replace('/');
    } catch (e) {
      setErro(mensagemDeErro(e));
      setSenha('');
    } finally {
      bloqueio.current = false;
      setEnviando(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.branco }} contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{title:'Excluir minha conta'}}/>
      <View style={estilos.icone}>
        <Ionicons name="trash-outline" size={30} color={cores.erro} />
      </View>
      <Text style={estilos.titulo}>Excluir minha conta</Text>
      <Text style={estilos.texto}>A exclusão é definitiva e vale para o iLook e o iLook Entregador.</Text>
      <View style={estilos.lista}>
        <Item texto="Seu nome, CPF, celular e e-mail são apagados e você sai do app em todos os aparelhos." />
        <Item texto="Pedidos e pagamentos antigos continuam guardados sem os seus dados, pelo prazo que a lei fiscal exige." />
        {!!usuario.loja && !usuario.loja.membro && <Item texto="A loja é fechada e a mensalidade é cancelada no Mercado Pago." />}
        {!!usuario.entregador && <Item texto="Seu cadastro de entregador é encerrado." />}
        <Item texto="Não dá para desfazer. Para usar o Ilook de novo, crie outra conta." />
      </View>
      <Text style={estilos.nota}>Não é possível excluir com pedido em andamento, corrida aberta ou dinheiro a receber.</Text>
      <CaixaAceite marcado={entendi} aoMudar={setEntendi}>
        <Text style={estilos.texto}>Entendi que a exclusão é definitiva.</Text>
      </CaixaAceite>
      <Campo rotulo="Sua senha" valor={senha} aoMudar={setSenha} senha dica="Para confirmar que é você." />
      {!!erro && <Text style={{ color: cores.erro }}>{erro}</Text>}
      <Botao titulo="Excluir minha conta" variante="perigo" desativado={!entendi || senha.length < 8} carregando={enviando} aoTocar={() => setConfirmar(true)} />
      <Botao titulo="Voltar" variante="texto" desativado={enviando} aoTocar={() => router.canGoBack()?router.back():router.replace('/')} />
      <Confirmacao
        visivel={confirmar}
        titulo="Excluir a conta agora?"
        mensagem="Você está excluindo a conta dos dois aplicativos do iLook. Não será possível desfazer."
        confirmar="Sim, excluir"
        perigo
        aoCancelar={() => setConfirmar(false)}
        aoConfirmar={excluir}
      />
    </ScrollView>
  );
}

function Item({ texto }: { texto: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Text style={estilos.texto}>•</Text>
      <Text style={[estilos.texto, { flex: 1 }]}>{texto}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  icone: { width: 56, height: 56, borderRadius: 16, backgroundColor: cores.erroClaro, alignItems: 'center', justifyContent: 'center' },
  titulo: { fontSize: fonte.titulo, fontWeight: '800', color: cores.texto },
  texto: { color: cores.texto, fontSize: fonte.normal, lineHeight: 21 },
  lista: { gap: 6, backgroundColor: cores.fundo, borderRadius: raio.md, padding: 12 },
  nota: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
});
