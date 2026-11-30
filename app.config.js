/**
 * Render base URL is public app configuration. R2 passwords and bucket keys stay on Render.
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
