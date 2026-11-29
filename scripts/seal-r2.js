/**
 * Expo config-time helper: encrypts shared R2 credentials with R2PASS. Expo resolves this config
 * during both EAS Build and EAS Update, allowing R2PASS to be rotated through an OTA update.
 * Neither the plaintext password nor plaintext keys are written into the update manifest.
 */
const { createCipheriv, pbkdf2Sync, randomBytes } = require('node:crypto');

const ITERATIONS = 10_000;

const VARIABLES = {
  accountId: 'R2_ACCOUNT_ID',
  bucket: 'R2_BUCKET',
  accessKeyId: 'R2_ACCESS_KEY_ID',
  secretAccessKey: 'R2_SECRET_ACCESS_KEY',
};

function sealR2(credentials, password) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const sealed = Buffer.concat([iv, cipher.update(JSON.stringify(credentials), 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return { salt: salt.toString('hex'), iterations: ITERATIONS, data: sealed.toString('base64') };
}

/** Returns null, with a config warning, unless every variable is set. */
function sealR2FromEnv(env) {
  const password = (env.R2PASS ?? '').trim();
  const credentials = Object.fromEntries(Object.entries(VARIABLES).map(([field, name]) => [field, (env[name] ?? '').trim()]));
  const missing = Object.entries(VARIABLES).filter(([field]) => !credentials[field]).map(([, name]) => name);
  if (!password) missing.unshift('R2PASS');
  if (missing.length) {
    // Say nothing when the feature is not being used at all.
    if (missing.length <= Object.keys(VARIABLES).length) console.warn(`Shared R2 storage is left out of this config. Missing: ${missing.join(', ')}`);
    return null;
  }
  if (!/^\d+$/.test(password)) console.warn('R2PASS should be digits only: the app asks for it with a number keypad.');
  if (password.length < 12) console.warn('R2PASS is short and could be guessed from the app file. Use 16 or more digits.');
  return sealR2(credentials, password);
}

module.exports = { sealR2, sealR2FromEnv };
