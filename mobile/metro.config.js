const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const icons = path.join(__dirname, 'assets/fonts/norbi-icones.ttf');
const next = config.resolver.resolveRequest;
/** No navegador, a fonte de ícones é a reduzida por `npm run icones`. No Android fica a original, que já vem no app. */
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === 'web' && name.endsWith('/MaterialSymbols_400Regular.ttf')) return { type: 'assetFiles', filePaths: [icons] };
  return (next ?? context.resolveRequest)(context, name, platform);
};
module.exports = config;
