export const DOMAINS = ['go3.ee', 'go3.lt', 'go3.lv'] as const;
export type Go3Domain = (typeof DOMAINS)[number];

export type Go3Config = {
  domain: Go3Domain;
  api: string;
  tenant: string;
  activationUrl: string;
};

const CONFIGS: Record<Go3Domain, Go3Config> = {
  'go3.ee': {
    domain: 'go3.ee',
    api: 'https://go3.ee/api',
    tenant: 'OM_EE',
    activationUrl: 'https://go3.ee/add',
  },
  'go3.lt': {
    domain: 'go3.lt',
    api: 'https://go3.lt/api',
    tenant: 'OM_LT',
    activationUrl: 'https://go3.lt/add',
  },
  'go3.lv': {
    domain: 'go3.lv',
    api: 'https://go3.lv/api',
    tenant: 'OM_LV',
    activationUrl: 'https://go3.lv/add',
  },
};

export const LANGUAGE = 'EN';
export const PLATFORM = 'ANDROID_TV';
export const USER_AGENT = 'okhttp/3.3.1 Android';
export const DEVICE_INFO =
  'AOSP TV on x86;goldfish_x86;Android;16 | BT2A.260319.001 dev-keys;Google;1.38.1-(587);';

export const isGo3Domain = (value: string): value is Go3Domain =>
  DOMAINS.includes(value as Go3Domain);

export const getGo3Config = (domain: Go3Domain) => CONFIGS[domain];

/** Detects the country domain from a public Go3 URL. */
export const getDomainFromUrl = (url: string): Go3Domain | undefined => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return DOMAINS.find((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return DOMAINS.find((domain) => url.toLowerCase().includes(domain));
  }
};

export const apiParams = (config: Go3Config, extra: Record<string, string> = {}) =>
  new URLSearchParams({
    platform: PLATFORM,
    lang: LANGUAGE,
    tenant: config.tenant,
    ...extra,
  }).toString();

/** One device identity per installation, reused for OTP pairing and API headers. */
export const getDeviceUid = () => {
  const existing = localStorage.getItem('deviceUid');
  if (existing) return existing;
  const uid = crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  localStorage.setItem('deviceUid', uid);
  return uid;
};

export const deviceHeaders = (): Record<string, string> => ({
  'User-Agent': USER_AGENT,
  'API-DeviceUid': getDeviceUid(),
  'API-DeviceInfo': DEVICE_INFO,
});
