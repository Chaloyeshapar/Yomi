const { sealR2FromEnv } = require('./scripts/seal-r2');

/** Everything lives in app.json; this only adds the encrypted shared R2 storage. */
module.exports = ({ config }) => {
  const builtinR2 = sealR2FromEnv(process.env);
  // Left out entirely when unset: Expo would turn a null into an empty object.
  return builtinR2 ? { ...config, extra: { ...config.extra, builtinR2 } } : config;
};
