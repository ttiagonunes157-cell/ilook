module.exports = ({ config }) => {
  const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  const iosMapsKey = process.env.GOOGLE_MAPS_IOS_API_KEY;
  const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (process.env.EAS_BUILD === 'true') {
    if (!apiUrl) throw new Error('Defina EXPO_PUBLIC_API_URL no ambiente EAS do perfil antes do build.');
    let url;
    try { url = new URL(apiUrl); } catch { throw new Error('EXPO_PUBLIC_API_URL precisa ser uma URL válida.'); }
    if (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)) {
      throw new Error('Build EAS exige uma API HTTPS alcançável pelo aparelho; localhost não funciona no celular.');
    }
  }
  const plugins = [...(config.plugins ?? [])];
  if (!plugins.some((plugin) => Array.isArray(plugin) && plugin[0] === 'react-native-maps')) {
    plugins.push(['react-native-maps', {
      ...(androidMapsKey ? { androidGoogleMapsApiKey: androidMapsKey } : {}),
      ...(iosMapsKey ? { iosGoogleMapsApiKey: iosMapsKey } : {}),
    }]);
  }
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? config.extra?.eas?.projectId;
  return {
    ...config,
    plugins,
    extra: {
      ...config.extra,
      mapsNativosConfigurados: { android: Boolean(androidMapsKey), ios: Boolean(iosMapsKey) },
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}),
    },
  };
};
