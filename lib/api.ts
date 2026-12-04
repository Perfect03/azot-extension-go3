import { ExtensionError, t, z } from 'azot';
import { apiParams, deviceHeaders, getGo3Config, type Go3Domain } from './constants.js';
import { clearSession, sessionHeaders, setPendingAuthDomain } from './session.js';
import { messages } from './messages.js';

const errorResponseSchema = z.object({ code: z.string().optional() }).passthrough();
const metadataSchema = z
  .object({
    id: z.number(),
    title: z.string().nullish(),
    originalTitle: z.string().nullish(),
    year: z.number().nullish(),
    seasonNumber: z.number().nullish(),
    episode: z.number().nullish(),
  })
  .passthrough();
const seasonSchema = z.object({ id: z.number(), number: z.number() }).passthrough();
const episodeSchema = z
  .object({
    id: z.number(),
    title: z.string().nullish(),
    originalTitle: z.string().nullish(),
    episode: z.number().nullish(),
    seasonNumber: z.number().nullish(),
  })
  .passthrough();
const playbackSchema = z
  .object({
    sources: z.record(z.string(), z.array(z.object({ src: z.string().min(1) }).passthrough())),
    drm: z
      .object({
        WIDEVINE: z
          .object({ src: z.string().min(1) })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export type Go3Metadata = z.infer<typeof metadataSchema>;
export type Go3Episode = z.infer<typeof episodeSchema>;
export type Go3Playback = z.infer<typeof playbackSchema>;

type RequestOptions = {
  /** A 401/403 from an authenticated endpoint means this domain's session expired. */
  authenticated?: boolean;
};

const parseResponse = async <T>(
  response: Response,
  schema: z.ZodType<T>,
  domain: Go3Domain,
  authenticated = false,
) => {
  const text = await response.text();
  let body: unknown;
  let validJson = true;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    validJson = false;
  }

  if (!response.ok) {
    const code = validJson ? errorResponseSchema.safeParse(body).data?.code : undefined;
    const authFailure =
      response.status === 401 || response.status === 403 || code === 'SESSION_EXPIRED';
    if (authenticated && authFailure) {
      clearSession(domain);
      setPendingAuthDomain(domain);
      throw new ExtensionError({
        code: 'AUTH_REQUIRED',
        message: t(messages.signInRequiredFor, { domain }),
      });
    }
    if (response.status === 404 || code === 'ITEM_NOT_AVAILABLE_ON_PLATFORM') {
      throw new ExtensionError({ code: 'MEDIA_UNAVAILABLE', message: t(messages.contentMissing) });
    }
    throw new ExtensionError({
      code: response.status === 429 ? 'RATE_LIMITED' : 'MEDIA_UNAVAILABLE',
      message: t(messages.requestFailed, { status: response.status }),
    });
  }

  if (!validJson) {
    throw new ExtensionError({
      code: 'MEDIA_UNAVAILABLE',
      message: t(messages.invalidResponse),
    });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ExtensionError({
      code: 'MEDIA_UNAVAILABLE',
      message: t(messages.invalidResponse),
      cause: parsed.error,
    });
  }
  return parsed.data;
};

const request = async <T>(
  domain: Go3Domain,
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
  options: RequestOptions = {},
): Promise<T> => {
  const response = await fetch(`${getGo3Config(domain).api}${path}`, {
    ...init,
    headers: { ...deviceHeaders(), ...init?.headers },
  });
  return parseResponse(response, schema, domain, options.authenticated);
};

export const fetchMovie = (domain: Go3Domain, id: string) => {
  const config = getGo3Config(domain);
  return request(
    domain,
    `/products/vods/${id}?${apiParams(config, { kids: 'false' })}`,
    metadataSchema,
  );
};

export const fetchSerial = (domain: Go3Domain, id: string) => {
  const config = getGo3Config(domain);
  return request(
    domain,
    `/products/vods/serials/${id}?${apiParams(config, { kids: 'false' })}`,
    metadataSchema,
  );
};

export const fetchSerialEpisodes = async (domain: Go3Domain, serialId: string) => {
  const config = getGo3Config(domain);
  const seasons = await request(
    domain,
    `/products/vods/serials/${serialId}/seasons?${apiParams(config)}`,
    z.array(seasonSchema),
  );
  const episodes: Go3Episode[] = [];
  for (const season of seasons) {
    // Sequential requests avoid bursts against the Go3 API.
    // eslint-disable-next-line no-await-in-loop
    const seasonEpisodes = await request(
      domain,
      `/products/vods/serials/${serialId}/seasons/${season.id}/episodes?${apiParams(config)}`,
      z.array(episodeSchema),
    );
    for (const episode of seasonEpisodes) {
      episodes.push({ ...episode, seasonNumber: episode.seasonNumber ?? season.number });
    }
  }
  return episodes;
};

export const fetchPlayback = (domain: Go3Domain, id: string) => {
  const config = getGo3Config(domain);
  return request(
    domain,
    `/products/${id}/videos/playlist/dai?${apiParams(config, { videoType: 'MOVIE' })}`,
    playbackSchema,
    { headers: sessionHeaders(domain) },
    { authenticated: true },
  );
};

/** Used by auth flow before a token for this domain is persisted. */
export const postJson = async <T>(
  domain: Go3Domain,
  path: string,
  schema: z.ZodType<T>,
  body: unknown,
) =>
  request(domain, path, schema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(body),
  });

export const postOtp = (domain: Go3Domain) => {
  const config = getGo3Config(domain);
  return request(
    domain,
    `/subscribers/devices/otc?${apiParams(config)}`,
    z.object({ code: z.string().min(1) }).passthrough(),
    { method: 'POST' },
  );
};

export const postLogin = (domain: Go3Domain, code: string) => {
  const config = getGo3Config(domain);
  return postJson(
    domain,
    `/subscribers/login?${apiParams(config)}`,
    z
      .object({
        token: z.string().min(1),
        profiles: z.array(z.object({ uid: z.string().min(1) }).passthrough()).min(1),
      })
      .passthrough(),
    { code, rememberMe: true },
  );
};

export const getManifestUrl = (sources: Record<string, { src: string }[]>) => {
  const hevc = sources.DASH_HEVC?.[0]?.src;
  const avc = sources.DASH?.[0]?.src;
  const src = hevc || avc;
  if (!src) return undefined;
  return src.startsWith('//') ? `https:${src}` : src;
};
