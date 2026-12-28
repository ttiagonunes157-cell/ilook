// Deixa o app usar os pacotes compartilhados em ../../packages (validações e cores)
// sem precisar publicar nada no npm.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const pacotes = path.resolve(__dirname, '../../packages');
const appComprador = path.resolve(__dirname, '../ilook');
const nodeModulesEntregador = path.resolve(__dirname, 'node_modules');
const reactUnico = path.resolve(__dirname, 'node_modules/react');

config.watchFolders = [pacotes, appComprador];
config.resolver.nodeModulesPaths = [nodeModulesEntregador];
config.resolver.extraNodeModules = {
  '@ilook/shared': path.join(pacotes, 'shared'),
  '@ilook/ui': path.join(pacotes, 'ui'),
};

// As telas compartilhadas ficam dentro de apps/ilook. No EAS Build da nuvem,
// somente apps/entregador/node_modules existe (e localmente evita duas instâncias React).
// Redireciona qualquer import de pacote (não-relativo) vindo de apps/ilook ou packages
// para resolver sempre a partir de apps/entregador/node_modules.
const resolverPadrao = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, nomeModulo, plataforma) => {
  const ehImportPacote = !nomeModulo.startsWith('.') && !nomeModulo.startsWith('/') && !path.isAbsolute(nomeModulo);
  const origemExterna = context.originModulePath &&
    (context.originModulePath.startsWith(appComprador) || context.originModulePath.startsWith(pacotes)) &&
    !context.originModulePath.includes(`${path.sep}node_modules${path.sep}`);
  if (ehImportPacote && (origemExterna || nomeModulo === 'expo-router' || nomeModulo.startsWith('expo-router/') ||
      nomeModulo === 'react-native' || nomeModulo === 'react-native-web' ||
      nomeModulo === 'react-native-safe-area-context')) {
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
