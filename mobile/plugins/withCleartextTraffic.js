const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * HTTP cleartext hanya dibutuhkan saat testing ke server lokal di LAN
 * (mis. EXPO_PUBLIC_DEV_API_BASE_URL=http://192.168.x.x:3001). Plugin ini
 * membukanya HANYA bila URL dev tersebut berupa http://, sehingga build
 * production (tanpa env itu) tetap menolak cleartext.
 */
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (cfg) => {
    const devUrl = (
      process.env.EXPO_PUBLIC_DEV_API_BASE_URL ||
      process.env.EXPO_PUBLIC_DEV_API_URL ||
      ''
    ).trim();
    if (!devUrl.startsWith('http://')) return cfg;
    const application = cfg.modResults.manifest.application?.[0];
    if (application?.$) {
      application.$['android:usesCleartextTraffic'] = 'true';
    }
    return cfg;
  });
};
