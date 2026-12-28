// Deixa o app usar os pacotes compartilhados em ../../packages (validações e cores)
// sem precisar publicar nada no npm.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const pacotes = path.resolve(__dirname, '../../packages');

config.watchFolders = [pacotes];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
config.resolver.extraNodeModules = {
  '@ilook/shared': path.join(pacotes, 'shared'),
  '@ilook/ui': path.join(pacotes, 'ui'),
};

module.exports = config;
