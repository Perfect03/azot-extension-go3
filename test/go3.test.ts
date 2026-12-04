import { invoke } from 'azot/vitest';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal('fetch', fetchMock);

const eme = vi.hoisted(() => ({
  configure: vi.fn<() => Promise<void>>(),
  load: vi.fn<() => Promise<void>>(),
  getKeys: vi.fn<() => Promise<Record<string, string>>>(async () => ({
    '00112233445566778899aabbccddeeff': 'ffeeddccbbaa99887766554433221100',
  })),
  dispose: vi.fn<() => Promise<void>>(),
}));
vi.mock('eme', () => ({
  EME: class {
    configure = eme.configure;
    load = eme.load;
    getKeys = eme.getKeys;
    [Symbol.asyncDispose] = eme.dispose;
  },
}));

import extension from '../go3.js';
const provider = extension.go3;

const okJson = (data: unknown) =>
  new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const setSession = (domain: string, token: string, profileuid = 'profile') => {
  localStorage.setItem(`go3:${domain}:token`, token);
  localStorage.setItem(`go3:${domain}:profileuid`, profileuid);
};

beforeEach(() => {
  fetchMock.mockReset();
  localStorage.clear();
  setSession('go3.ee', 'ee-token');
  localStorage.setItem('deviceUid', 'device123');
  eme.configure.mockClear();
  eme.load.mockClear();
  eme.getKeys.mockClear();
  eme.dispose.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

test('lists movie by Go3 URL', async () => {
  fetchMock.mockResolvedValueOnce(okJson({ id: 1023638, title: 'Stretch', year: 2014 }));
  const entries = await invoke(() =>
    provider.list({ url: 'https://go3.ee/en/movies/stretch,vod-1023638', options: {} }),
  );
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    id: '1023638',
    title: 'Stretch',
    kind: 'movie',
    data: { id: '1023638', kind: 'movie', domain: 'go3.ee' },
  });
  expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
    'https://go3.ee/api/products/vods/1023638',
  );
});

test('lists serial episodes and respects episode selection', async () => {
  fetchMock
    .mockResolvedValueOnce(okJson({ id: 11437913, title: 'Death and Other Details' }))
    .mockResolvedValueOnce(okJson([{ id: 11437914, number: 1 }]))
    .mockResolvedValueOnce(
      okJson([
        { id: 11437922, title: 'Rare', episode: 1, seasonNumber: 1 },
        { id: 11437923, title: 'Sordid', episode: 2, seasonNumber: 1 },
      ]),
    );

  const episodesBySeason = new Map<number, Set<number>>([[1, new Set([2])]]);
  const entries = await invoke(() =>
    provider.list({
      url: 'https://go3.ee/en/series/death-and-other-details,serial-11437913',
      options: { episodes: episodesBySeason },
    }),
  );

  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    id: '11437923',
    kind: 'episode',
    seasonNumber: 1,
    episodeNumber: 2,
    title: 'Death and Other Details',
    episodeTitle: 'Sordid',
    data: { id: '11437923', kind: 'episode', domain: 'go3.ee' },
  });
});

test('uses the selected country domain and tenant', async () => {
  setSession('go3.lt', 'lt-token');
  fetchMock.mockResolvedValueOnce(okJson({ id: 1023638, title: 'Stretch', year: 2014 }));

  const entries = await invoke(() =>
    provider.list({ url: 'https://go3.lt/en/movies/stretch,vod-1023638', options: {} }),
  );

  expect(entries[0]).toMatchObject({
    data: { id: '1023638', kind: 'movie', domain: 'go3.lt' },
  });
  const url = String(fetchMock.mock.calls[0]?.[0]);
  expect(url).toContain('https://go3.lt/api/products/vods/1023638');
  expect(url).toContain('tenant=OM_LT');
});

test('keeps sessions independent and asks for the failing domain', async () => {
  localStorage.clear();
  setSession('go3.lt', 'lt-token');
  localStorage.setItem('deviceUid', 'device123');

  await expect(
    invoke(() =>
      provider.list({ url: 'https://go3.ee/en/movies/stretch,vod-1023638', options: {} }),
    ),
  ).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });

  expect(localStorage.getItem('go3:pendingAuthDomain')).toBe('go3.ee');
  expect(localStorage.getItem('go3:go3.lt:token')).toBe('lt-token');
  expect(fetchMock).not.toHaveBeenCalled();

  const state = await invoke(() => provider.auth.getState());
  expect(state).toMatchObject({ authenticated: true, user: 'go3.lt' });
});

test('expired session clears only its own domain', async () => {
  setSession('go3.ee', 'expired-token');
  setSession('go3.lt', 'lt-token');
  fetchMock.mockResolvedValueOnce(new Response('', { status: 403 }));

  const entry = {
    id: '1023638',
    kind: 'movie' as const,
    title: 'Stretch',
    data: { id: '1023638', kind: 'movie' as const, domain: 'go3.ee' as const },
  };

  await expect(invoke(() => provider.resolve({ entry, options: {} }))).rejects.toMatchObject({
    code: 'AUTH_REQUIRED',
  });

  expect(localStorage.getItem('go3:go3.ee:token')).toBeNull();
  expect(localStorage.getItem('go3:go3.lt:token')).toBe('lt-token');
  expect(localStorage.getItem('go3:pendingAuthDomain')).toBe('go3.ee');
});

test('resolves playback and returns resolveKeys that uses EME', async () => {
  fetchMock.mockResolvedValueOnce(
    okJson({
      sources: {
        DASH_HEVC: [{ src: '//cdn.example/stream_hevc.mpd?token=1' }],
        DASH: [{ src: '//cdn.example/stream_avc.mpd?token=1' }],
      },
      drm: {
        WIDEVINE: {
          src: 'https://go3.ee/api/products/1023638/drm/widevine?platform=ANDROID_TV&type=MOVIE&tenant=OM_EE',
        },
      },
    }),
  );

  const entry = {
    id: '1023638',
    kind: 'movie' as const,
    title: 'Stretch',
    data: { id: '1023638', kind: 'movie' as const, domain: 'go3.ee' as const },
  };

  const resource = await invoke(() => provider.resolve({ entry, options: {} }));
  try {
    const psshBoxes = [
      { systemId: 'edef8ba979d64acea3c827dcd51d21ed', keyIds: [], data: new Uint8Array([1]) },
    ];
    const keys = await invoke(() =>
      resource.resolveKeys({
        keyIds: [],
        psshBoxes,
        sourceUrl: 'https://cdn.example/stream_hevc.mpd?token=1',
      }),
    );
    expect(keys).toBeInstanceOf(Map);
    if (!(keys instanceof Map)) throw new Error('Expected a key map');
    expect(keys.get('00112233445566778899aabbccddeeff')).toBe('ffeeddccbbaa99887766554433221100');
    expect(eme.configure).toHaveBeenCalled();
    expect(eme.dispose).toHaveBeenCalledOnce();
  } finally {
    resource.input.dispose();
  }
});
