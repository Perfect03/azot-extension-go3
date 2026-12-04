import { DOMAINS, deviceHeaders, type Go3Domain, isGo3Domain } from './constants.js';

const LEGACY_DOMAIN: Go3Domain = 'go3.ee';
const LEGACY_TOKEN_KEY = 'token';
const LEGACY_PROFILE_KEY = 'profileuid';
const PENDING_DOMAIN_KEY = 'go3:pendingAuthDomain';

export type Go3Session = {
  token: string;
  profileuid: string;
};

const tokenKey = (domain: Go3Domain) => `go3:${domain}:token`;
const profileKey = (domain: Go3Domain) => `go3:${domain}:profileuid`;

/** Earlier versions kept a single Go3.ee session under unprefixed keys. */
const migrateLegacySession = () => {
  const token = localStorage.getItem(LEGACY_TOKEN_KEY);
  const profileuid = localStorage.getItem(LEGACY_PROFILE_KEY);

  if (!localStorage.getItem(tokenKey(LEGACY_DOMAIN)) && token && profileuid) {
    localStorage.setItem(tokenKey(LEGACY_DOMAIN), token);
    localStorage.setItem(profileKey(LEGACY_DOMAIN), profileuid);
  }

  localStorage.removeItem(LEGACY_TOKEN_KEY);
  localStorage.removeItem(LEGACY_PROFILE_KEY);
};

export const getSession = (domain: Go3Domain): Go3Session | undefined => {
  if (domain === LEGACY_DOMAIN) migrateLegacySession();

  const token = localStorage.getItem(tokenKey(domain));
  const profileuid = localStorage.getItem(profileKey(domain));
  return token && profileuid ? { token, profileuid } : undefined;
};

export const hasSession = (domain: Go3Domain) => !!getSession(domain);

export const setSession = (domain: Go3Domain, session: Go3Session) => {
  localStorage.setItem(tokenKey(domain), session.token);
  localStorage.setItem(profileKey(domain), session.profileuid);
  if (domain === LEGACY_DOMAIN) {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(LEGACY_PROFILE_KEY);
  }
};

export const clearSession = (domain: Go3Domain) => {
  localStorage.removeItem(tokenKey(domain));
  localStorage.removeItem(profileKey(domain));
  if (domain === LEGACY_DOMAIN) {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(LEGACY_PROFILE_KEY);
  }
};

export const clearAllSessions = () => {
  for (const domain of DOMAINS) clearSession(domain);
  localStorage.removeItem(PENDING_DOMAIN_KEY);
};

export const getAuthenticatedDomains = () => DOMAINS.filter((domain) => hasSession(domain));

/** The host calls auth.login() without a URL, so the failing request marks its domain here. */
export const setPendingAuthDomain = (domain: Go3Domain) =>
  localStorage.setItem(PENDING_DOMAIN_KEY, domain);

export const takePendingAuthDomain = (): Go3Domain | undefined => {
  const domain = localStorage.getItem(PENDING_DOMAIN_KEY);
  localStorage.removeItem(PENDING_DOMAIN_KEY);
  return domain && isGo3Domain(domain) ? domain : undefined;
};

export const sessionHeaders = (domain: Go3Domain): Record<string, string> => {
  const session = getSession(domain);
  return {
    ...deviceHeaders(),
    'API-Authentication': session?.token ?? '',
    'API-ProfileUid': session?.profileuid ?? '',
  };
};
