const { sealR2FromEnv } = require('./scripts/seal-r2');

/**
 * Keep native compatibility tied to the app version. Bump expo.version whenever
 * a change requires a new native binary; JavaScript/config-only changes can use EAS Update.
 */
module.exports = ({ config }) => {
  // Runs for both EAS Build and EAS Update. Rotating R2PASS re-seals the same shared credentials
  // into the update manifest, so the password change does not require a new native binary.
  const builtinR2 = sealR2FromEnv(process.env);
  const projectId = config.extra?.eas?.projectId;

  return {
    ...config,
    runtimeVersion: { policy: 'appVersion' },
    updates: {
      ...config.updates,
      url: `https://u.expo.dev/${projectId}`,
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 0,
    },
    ...(builtinR2 ? { extra: { ...config.extra, builtinR2 } } : {}),
  };
};
