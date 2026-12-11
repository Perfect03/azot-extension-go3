import { defineExtension, defineProvider, ExtensionError, Input, UrlSource, t, utils } from 'azot';
import { EME } from 'eme';
import {
  fetchMovie,
  fetchPlayback,
  fetchSerial,
  fetchSerialEpisodes,
  getManifestUrl,
} from './lib/api.js';
import { getDomainFromUrl, type Go3Domain } from './lib/constants.js';
import { sessionHeaders } from './lib/session.js';
import { ensureSession, getAuthState, login, signOut } from './lib/auth.js';
import { messages } from './lib/messages.js';

type EntryData = { id: string; kind: 'movie' | 'episode'; domain: Go3Domain };

type ParsedUrl = { id: string; kind: 'movie' | 'series'; domain: Go3Domain };

const parseUrl = (url: string): ParsedUrl | null => {
  const m =
    /^(?:https?:\/\/(?:[^/]+\.)?go3\.(?:ee|lt|lv)(?:\/[a-z]{2})?\/)?(?:(?:movies|series|watch|deeplink\/detail\/vod)\/)?(?:[^/?#]*?)?(?:(vod|serial)-|(?:,(vod|serial)-))?(\d+)(?:[/?#].*)?$/i.exec(
      url,
    );
  if (!m) return null;
  const type = (m[1] ?? m[2] ?? '').toLowerCase();
  const id = m[3];
  if (!id) return null;
  const domain = getDomainFromUrl(url) ?? 'go3.ee';
  if (type === 'serial') return { id, kind: 'series', domain };
  if (type === 'vod') return { id, kind: 'movie', domain };
  if (/\/series\//i.test(url)) return { id, kind: 'series', domain };
  return { id, kind: 'movie', domain };
};

const titleOf = (meta: { title?: string | null; originalTitle?: string | null }) =>
  utils.sanitizeString(meta.title || meta.originalTitle || 'Go3');

export default defineExtension({
  title: 'Go3',
  icon: 'https://play-lh.googleusercontent.com/xOw6ZhzUzW9dmEmk9jKbErspc_moD-hoZcpgBvt8AbW8ZY4rcyorMcYgMgjWkFCLe2Ve39rdeqQP4ifc5-8m=w240-h480-rw',
  go3: defineProvider<EntryData>()({
    shortName: 'GO3',
    matches: ['https://*.go3.ee/*', 'https://*.go3.lt/*', 'https://*.go3.lv/*'],
    async list({ url, options }) {
      const parsed = parseUrl(url);
      if (!parsed)
        throw new ExtensionError({
          code: 'MEDIA_UNAVAILABLE',
          message: t(messages.contentMissing),
        });

      ensureSession(parsed.domain);

      if (parsed.kind === 'movie') {
        const meta = await fetchMovie(parsed.domain, parsed.id);
        return [
          {
            id: String(meta.id),
            title: titleOf(meta),
            kind: meta.seasonNumber || meta.episode ? ('episode' as const) : ('movie' as const),
            year: meta.year ?? undefined,
            seasonNumber: meta.seasonNumber ?? undefined,
            episodeNumber: meta.episode ?? undefined,
            pageUrl: url,
            data: {
              id: String(meta.id),
              kind: (meta.seasonNumber || meta.episode ? 'episode' : 'movie') as
                | 'movie'
                | 'episode',
              domain: parsed.domain,
            },
          },
        ];
      }

      const serial = await fetchSerial(parsed.domain, parsed.id);
      const episodes = await fetchSerialEpisodes(parsed.domain, parsed.id);
      const selected = utils.extendEpisodes(options.episodes);
      return episodes
        .filter(
          (ep) =>
            !selected.items.size ||
            selected.has(ep.episode ?? undefined, ep.seasonNumber ?? undefined),
        )
        .map((ep) => ({
          id: String(ep.id),
          title: titleOf(serial),
          kind: 'episode' as const,
          seasonNumber: ep.seasonNumber ?? undefined,
          episodeNumber: ep.episode ?? undefined,
          episodeTitle: utils.sanitizeString(ep.title || ep.originalTitle || ''),
          pageUrl: url,
          data: { id: String(ep.id), kind: 'episode' as const, domain: parsed.domain },
        }));
    },

    async resolve({ entry }) {
      const domain =
        entry.data.domain ?? getDomainFromUrl(entry.pageUrl ?? '') ?? ('go3.ee' as const);
      ensureSession(domain);

      const playback = await fetchPlayback(domain, entry.data.id);
      const manifestUrl = getManifestUrl(playback.sources);
      if (!manifestUrl)
        throw new ExtensionError({
          code: 'MEDIA_UNAVAILABLE',
          message: t(messages.playbackMissing),
        });

      const licenseUrl = playback.drm?.WIDEVINE?.src;
      const headers = sessionHeaders(domain);
      const input = new Input({
        source: new UrlSource(manifestUrl, { requestInit: { headers } }),
      });

      return {
        input,
        async resolveKeys({ psshBoxes }) {
          if (!psshBoxes?.length) return [];
          if (!licenseUrl) return [];
          await using eme = new EME();
          await eme.configure({
            servers: { 'com.widevine.alpha': licenseUrl },
            advanced: { 'com.widevine.alpha': { headers } },
          });
          await eme.load(psshBoxes);
          return new Map(Object.entries(await eme.getKeys()));
        },
      };
    },

    auth: {
      methods: ['interactive'],
      getState: getAuthState,
      login: async () => void (await login()),
      logout: signOut,
    },
  }),
});
