import { useState } from 'react';
import { Text, View } from 'react-native';
import { cores } from '@ilook/ui';
import { mensagemDeErro } from '../api';
import { useSessao } from '../estado/sessao';
import { Campo } from './Campo';
import { Botao } from './Botao';

export function SairDeTodos({ desativado }: { desativado: boolean }) {
  const { sairDeTodos } = useSessao();
  const [senha, setSenha] = useState('');
  const [aberto, abrir] = useState(false);
  const [ocupado, aguardar] = useState(false);
  const [erro, avisar] = useState('');

  async function confirmar() {
    if (!senha || ocupado || desativado) return;
    aguardar(true);
    avisar('');
    try { await sairDeTodos(senha); }
    catch (e) { avisar(mensagemDeErro(e)); }
    finally { setSenha(''); aguardar(false); }
  }

  if (!aberto) return <Botao variante="texto" titulo="Sair de todos os dispositivos"
    desativado={desativado} aoTocar={() => abrir(true)} />;
  return <View style={{ gap: 8, marginVertical: 12 }}>
    <Text style={{color:cores.azulEscuro}}>Você vai sair deste aparelho e dos demais. Os avisos ficarão desligados até o próximo acesso.</Text>
    <Campo rotulo="Senha atual" valor={senha} aoMudar={setSenha} senha editavel={!ocupado} />
    {!!erro && <Text accessibilityRole="alert" style={{color:cores.erro}}>{erro}</Text>}
    <Botao titulo="Encerrar todos os acessos" aoTocar={confirmar} carregando={ocupado} desativado={!senha || desativado} />
    <Botao variante="texto" titulo="Cancelar" desativado={ocupado} aoTocar={() => { abrir(false); setSenha(''); avisar(''); }} />
  </View>;
}
