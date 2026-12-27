const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const icons = path.join(__dirname, 'assets/fonts/norbi-icones.ttf');
const codes = path.join(__dirname, 'assets/fonts/norbi-icones-codigos.json');
const next = config.resolver.resolveRequest;
/** No navegador, a fonte de ícones e a tabela de nomes são as reduzidas por `npm run icones`. No Android ficam as originais, que já vêm no app. */
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === 'web' && name.endsWith('/MaterialSymbols_400Regular.ttf')) return { type: 'assetFiles', filePaths: [icons] };
  if (platform === 'web' && name.endsWith('/symbols.json')) return { type: 'sourceFile', filePath: codes };
  return (next ?? context.resolveRequest)(context, name, platform);
};
module.exports = config;
