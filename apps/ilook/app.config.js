module.exports = ({ config }) => {
  const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY?.trim();
  const googleServices = process.env.GOOGLE_SERVICES_JSON?.trim();
  const iosMapsKey = process.env.GOOGLE_MAPS_IOS_API_KEY;
  const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (process.env.EAS_BUILD === 'true') {
    if (!apiUrl) throw new Error('Defina EXPO_PUBLIC_API_URL no ambiente EAS do perfil antes do build.');
    let url;
    try { url = new URL(apiUrl); } catch { throw new Error('EXPO_PUBLIC_API_URL precisa ser uma URL válida.'); }
    const host = url.hostname.replace(/\.$/, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        /(^|\.)localhost$|^127\.|^0\.0\.0\.0$/.test(host) || ['::1', '[::1]', '[::]'].includes(host)) {
      throw new Error('Build EAS exige uma API HTTPS alcançável pelo aparelho; localhost não funciona no celular.');
    }
    const perfil = process.env.EAS_BUILD_PROFILE;
    const staging = 'ilook-api-staging.onrender.com';
    if (perfil === 'production' && host === staging) {
      throw new Error('O perfil de produção não pode apontar para a API de homologação.');
    }
    if (['preview','teste-fechado'].includes(perfil) && (url.origin !== 'https://' + staging || url.pathname !== '/')) {
      throw new Error('O perfil de teste deve usar a API de homologação do iLook.');
    }
    const permitirPreviewSemMaps = perfil === 'preview' && process.env.EXPO_PUBLIC_PERMITIR_PREVIEW_SEM_MAPS === '1';
    if (process.env.EAS_BUILD_PLATFORM === 'android' && !androidMapsKey && !permitirPreviewSemMaps) {
      throw new Error('Defina GOOGLE_MAPS_ANDROID_API_KEY no ambiente EAS; a chave deve estar restrita ao pacote e ao certificado Android deste app.');
    }
  }
  const plugins = [...(config.plugins ?? [])];
  const mapsPluginIndex = plugins.findIndex((plugin) => plugin === 'react-native-maps' || (Array.isArray(plugin) && plugin[0] === 'react-native-maps'));
  const mapsOptions = {
    ...(Array.isArray(plugins[mapsPluginIndex]) ? plugins[mapsPluginIndex][1] : {}),
    ...(androidMapsKey ? { androidGoogleMapsApiKey: androidMapsKey } : {}),
    ...(iosMapsKey ? { iosGoogleMapsApiKey: iosMapsKey } : {}),
  };
  const mapsPlugin = ['react-native-maps', mapsOptions];
  if (mapsPluginIndex < 0) plugins.push(mapsPlugin);
  else plugins[mapsPluginIndex] = mapsPlugin;
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? config.extra?.eas?.projectId;
  return {
    ...config,
    ...(googleServices ? { android: { ...config.android, googleServicesFile: googleServices } } : {}),
    plugins,
    extra: {
      ...config.extra,
      // iOS MapView usa Apple Maps por padrão e não precisa de uma chave Google.
      mapsNativosConfigurados: { android: Boolean(androidMapsKey), ios: true },
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}),
    },
  };
};
