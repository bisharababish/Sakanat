// Dynamic layer on top of app.json: injects build-time keys that must not live in git.
// GOOGLE_MAPS_ANDROID_KEY → set locally in .env or in EAS:  eas env:create --name GOOGLE_MAPS_ANDROID_KEY --environment production
module.exports = ({ config }) => {
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ['react-native-maps', mapsKey ? { androidGoogleMapsApiKey: mapsKey } : {}],
    ],
  };
};
