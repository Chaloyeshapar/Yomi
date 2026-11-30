/**
 * Render base URL is public app configuration. The password and bucket keys are kept on Render, never in this app's source or build.
 */
module.exports = ({ config }) => {
  const projectId = config.extra?.eas?.projectId;
  const baseUrl = (process.env.BASE_URL ?? '').trim().replace(/\/+$/, '');
  if (baseUrl && !/^https:\/\/[^/]+$/i.test(baseUrl)) {
    throw new Error('BASE_URL must be the root HTTPS URL of the Render bot service.');
  }
  const extra = { ...(config.extra ?? {}) };
  delete extra.builtinR2;
  delete extra.sharedDriveBaseUrl;
  if (baseUrl) extra.sharedDriveBaseUrl = baseUrl;
  return {
    ...config,
    runtimeVersion: { policy: 'appVersion' },
    updates: {
      ...config.updates,
      url: `https://u.expo.dev/${projectId}`,
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 0,
    },
    extra,
  };
};
