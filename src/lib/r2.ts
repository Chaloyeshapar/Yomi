import { naturalCompare } from './format';
import { listSharedDrivePage } from './shared-drive';
import { bytesToHex, hmacSha256, sha256Hex, utf8Bytes } from './r2-crypto';
import { canonicalQuery, encodeS3Key, encodeS3Segment, parseR2ListPage, videosWithPosters, type R2ListedObject } from './r2-utils';

export type R2Credentials = {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

/** R2 copies at most about 5 GiB in one request, which is how a rename works. */
const COPY_LIMIT = 4.99 * 1024 ** 3;

const EMPTY_SHA256 = sha256Hex('');

type SignedRequest = { url: string; headers: Record<string, string> };

const hostOf = (credentials: R2Credentials) => `${credentials.accountId}.r2.cloudflarestorage.com`;
const pathOf = (credentials: R2Credentials, key?: string) => {
  // URL handling would collapse these and reach a different object.
  if (key?.split('/').some((part) => part === '.' || part === '..')) throw new Error('Files inside "." or ".." folders are not supported.');
  return `/${encodeS3Segment(credentials.bucket)}${key === undefined ? '' : `/${encodeS3Key(key)}`}`;
};
const amzTime = (date: Date) => date.toISOString().replace(/[:-]|\.\d{3}/g, '');

function sign(credentials: R2Credentials, amzDate: string, canonicalRequest: string) {
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const signingKey = ['auto', 's3', 'aws4_request'].reduce(
    (key, part) => hmacSha256(key, part),
    hmacSha256(utf8Bytes(`AWS4${credentials.secretAccessKey}`), dateStamp),
  );
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  return { scope, signature: bytesToHex(hmacSha256(signingKey, stringToSign)) };
}

/** A temporary link that plays or downloads one object. */
export function presignR2Url(credentials: R2Credentials, key: string, expires = 43_200, now = new Date()): string {
  const amzDate = amzTime(now);
  const path = pathOf(credentials, key);
  const query = canonicalQuery([
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${credentials.accessKeyId}/${amzDate.slice(0, 8)}/auto/s3/aws4_request`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', 'host'],
  ]);
  const request = ['GET', path, query, `host:${hostOf(credentials)}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  return `https://${hostOf(credentials)}${path}?${query}&X-Amz-Signature=${sign(credentials, amzDate, request).signature}`;
}

function signedRequest(
  method: 'GET' | 'HEAD' | 'PUT' | 'DELETE',
  credentials: R2Credentials,
  objectKey?: string,
  query: readonly [string, string][] = [],
  extraHeaders: Record<string, string> = {},
): SignedRequest {
  const host = hostOf(credentials);
  const canonicalUri = pathOf(credentials, objectKey);
  const queryString = canonicalQuery(query);
  const amzDate = amzTime(new Date());
  const payloadHash = EMPTY_SHA256;

  const normalizedExtra: Record<string, string> = {};
  for (const [name, value] of Object.entries(extraHeaders)) {
    normalizedExtra[name.toLowerCase()] = value.trim().replace(/\s+/g, ' ');
  }
  const canonicalHeaders: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...normalizedExtra,
  };
  const signedHeaderNames = Object.keys(canonicalHeaders).sort();
  const signedHeaders = signedHeaderNames.join(';');
  const headerBlock = signedHeaderNames.map((name) => `${name}:${canonicalHeaders[name]}\n`).join('');
  const canonicalRequest = [method, canonicalUri, queryString, headerBlock, signedHeaders, payloadHash].join('\n');

  const { scope, signature } = sign(credentials, amzDate, canonicalRequest);
  const url = `https://${host}${canonicalUri}${queryString ? `?${queryString}` : ''}`;

  return {
    url,
    headers: {
      ...normalizedExtra,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

function xmlValue(xml: string, tag: string): string {
  const elements = xml.matchAll(/<(?:[\w.-]+:)?([\w.-]+)\b[^>]*>([^<]*)<\/(?:[\w.-]+:)?[\w.-]+\s*>/gi);
  for (const match of elements) {
    if (match[1].toLowerCase() === tag.toLowerCase()) return match[2].replace(/&amp;/g, '&');
  }
  return '';
}

/** Sends a signed request with a time limit and a readable error when the network fails. */
async function send(request: SignedRequest, method: string, timeout = 30_000) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    const response = await fetch(request.url, { method, headers: request.headers, signal: abort.signal });
    const body = method === 'HEAD' ? '' : await response.text();
    return { response, body };
  } catch {
    throw new Error(
      abort.signal.aborted
        ? 'R2 took too long to answer. Try again.'
        : 'Could not reach R2. Check your internet connection and the Account ID.',
    );
  } finally {
    clearTimeout(timer);
  }
}

async function assertOk(response: Response, body = ''): Promise<void> {
  if (response.ok) return;
  if (body.includes('RequestTimeTooSkewed')) throw new Error("Your phone's clock is wrong. Set date and time to automatic.");
  const serverMessage = xmlValue(body, 'Message');
  if (response.status === 401 || response.status === 403) {
    throw new Error('R2 denied this request. Check the Access Key ID, Secret Access Key, and Object Read & Write permission for this bucket.');
  }
  if (response.status === 404) {
    throw new Error('The R2 bucket or object was not found. Check the account ID, bucket name, and object key.');
  }
  throw new Error(serverMessage || `R2 request failed (HTTP ${response.status}).`);
}

export async function testR2Connection(credentials: R2Credentials): Promise<void> {
  const request = signedRequest('GET', credentials, undefined, [['list-type', '2'], ['max-keys', '1']]);
  const { response, body } = await send(request, 'GET');
  await assertOk(response, body);
  if (!/<(?:[\w.-]+:)?ListBucketResult\b/i.test(body)) {
    throw new Error('R2 responded, but did not return a valid bucket listing. Check the bucket name and API token permissions.');
  }
}

export async function listR2Videos(credentials: R2Credentials): Promise<R2ListedObject[]> {
  const objects: R2ListedObject[] = [];
  let continuationToken: string | undefined;
  let pageCount = 0;

  do {
    if (++pageCount > 10000) throw new Error('The R2 listing is unexpectedly large. Narrow the bucket contents and try again.');
    const query: [string, string][] = [['list-type', '2'], ['max-keys', '1000']];
    if (continuationToken) query.push(['continuation-token', continuationToken]);

    const request = signedRequest('GET', credentials, undefined, query);
    const { response, body } = await send(request, 'GET');
    await assertOk(response, body);
    if (!/<(?:[\w.-]+:)?ListBucketResult\b/i.test(body)) {
      throw new Error('R2 returned an invalid bucket listing. Check the bucket and token permissions.');
    }
    const page = parseR2ListPage(body);
    objects.push(...page.objects);

    if (!page.isTruncated) break;
    if (!page.nextContinuationToken || page.nextContinuationToken === continuationToken) {
      throw new Error('R2 returned an incomplete pagination token. Refresh the bucket and try again.');
    }
    continuationToken = page.nextContinuationToken;
  } while (true);

  return videosWithPosters(objects).sort((a, b) => naturalCompare(a.key, b.key));
}

/** List the password-protected shared drive through the Render API. */
export async function listSharedR2Videos(): Promise<R2ListedObject[]> {
  const objects: R2ListedObject[] = [];
  let continuationToken: string | undefined;
  let pageCount = 0;
  do {
    if (++pageCount > 10000) throw new Error('The shared-drive listing is unexpectedly large. Narrow the bucket contents and try again.');
    const page = await listSharedDrivePage(continuationToken);
    objects.push(...page.objects);
    if (!page.isTruncated) break;
    if (!page.nextContinuationToken || page.nextContinuationToken === continuationToken) throw new Error('The shared-drive listing is incomplete. Refresh and try again.');
    continuationToken = page.nextContinuationToken;
  } while (true);
  return videosWithPosters(objects).sort((a, b) => naturalCompare(a.key, b.key));
}

export async function deleteR2Object(credentials: R2Credentials, key: string): Promise<void> {
  const request = signedRequest('DELETE', credentials, key);
  const { response, body } = await send(request, 'DELETE');
  await assertOk(response, body);
}

export async function renameR2Object(credentials: R2Credentials, oldKey: string, newKey: string, expectedSize = 0): Promise<void> {
  if (!newKey || newKey === oldKey || newKey.startsWith('/') || newKey.endsWith('/') || newKey.split('/').some((part) => !part || part === '.' || part === '..') || newKey.includes(String.fromCharCode(92)) || /[\u0000-\u001f]/.test(newKey)) {
    throw new Error('Enter a valid, different file name.');
  }

  if (expectedSize > COPY_LIMIT) {
    throw new Error('Files larger than about 5 GB cannot be renamed from Yomi. Rename this one in the Cloudflare dashboard or with a desktop tool.');
  }

  const { response: checkResponse } = await send(signedRequest('HEAD', credentials, newKey), 'HEAD');
  if (checkResponse.ok) throw new Error('A file with that name already exists.');
  if (checkResponse.status !== 404) await assertOk(checkResponse);

  const copySource = `/${encodeS3Segment(credentials.bucket)}/${encodeS3Key(oldKey)}`;
  const copyRequest = signedRequest('PUT', credentials, newKey, [], {
    'x-amz-copy-source': copySource,
    'x-amz-metadata-directive': 'COPY',
  });
  // The server copies the whole file before answering, so allow plenty of time.
  const { response: copyResponse, body: copyBody } = await send(copyRequest, 'PUT', 10 * 60_000);
  if (!copyResponse.ok || /<(?:[\w.-]+:)?Error\b/i.test(copyBody)) {
    await assertOk(copyResponse, copyBody);
    const message = xmlValue(copyBody, 'Message');
    throw new Error(message || 'R2 could not copy the file to its new name.');
  }

  const { response: verifyResponse } = await send(signedRequest('HEAD', credentials, newKey), 'HEAD');
  if (!verifyResponse.ok) {
    try {
      await assertOk(verifyResponse);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`R2 may have created the new copy, but verification failed. The original was kept. ${detail}`);
    }
    throw new Error('R2 may have created the new copy, but verification failed. The original was kept. Refresh the bucket and check both names.');
  }
  const copiedSizeHeader = verifyResponse.headers.get('content-length');
  const copiedSize = copiedSizeHeader === null ? null : Number(copiedSizeHeader);
  if (expectedSize > 0 && copiedSize !== null && Number.isFinite(copiedSize) && copiedSize !== expectedSize) {
    throw new Error('The renamed copy size does not match the original. Both copies were left untouched; refresh the bucket and check both names.');
  }

  try {
    await deleteR2Object(credentials, oldKey);
  } catch {
    throw new Error('The new copy was created, but R2 could not remove the original. Both names may now exist; refresh the list and remove the old copy manually.');
  }
}
