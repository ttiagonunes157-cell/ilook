// Deixa o app usar os pacotes compartilhados em ../../packages (validações e cores)
// sem precisar publicar nada no npm.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const pacotes = path.resolve(__dirname, '../../packages');
const appComprador = path.resolve(__dirname, '../ilook');
const reactUnico = path.resolve(__dirname, 'node_modules/react');

config.watchFolders = [pacotes, appComprador];
config.resolver.extraNodeModules = {
  '@ilook/shared': path.join(pacotes, 'shared'),
  '@ilook/ui': path.join(pacotes, 'ui'),
};

// As telas compartilhadas ficam dentro de apps/ilook, que tem seu próprio
// node_modules. Força todo o código (inclusive esse app compartilhado) a usar
// a única instância React do aplicativo Entregador; sem isso o React Native Web
// enxerga dois dispatchers e a tela quebra com “Invalid hook call”.
const resolverPadrao = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, nomeModulo, plataforma) => {
  // Os hooks das telas compartilhadas precisam do mesmo contexto do Stack
  // do Entregador. Resolver pelo diretório do comprador cria outro Router.
  if (nomeModulo === 'expo-router' || nomeModulo.startsWith('expo-router/') ||
      nomeModulo === 'react-native' || nomeModulo === 'react-native-web' ||
      nomeModulo === 'react-native-safe-area-context') {
    context = { ...context, originModulePath: path.join(__dirname, 'app', '_layout.tsx') };
  }
  if (nomeModulo === 'react' || nomeModulo.startsWith('react/')) {
    const relativo = nomeModulo === 'react' ? 'index.js' : `${nomeModulo.slice('react/'.length)}.js`;
    return context.resolveRequest(context, path.join(reactUnico, relativo), plataforma);
  }
  return resolverPadrao
    ? resolverPadrao(context, nomeModulo, plataforma)
    : context.resolveRequest(context, nomeModulo, plataforma);
};

module.exports = config;
