import { confirm, ExtensionError, prompt, sleep, t } from 'azot';
import { DOMAINS, getGo3Config, isGo3Domain, type Go3Domain } from './constants.js';
import { postLogin, postOtp } from './api.js';
import {
  clearAllSessions,
  getAuthenticatedDomains,
  hasSession,
  setPendingAuthDomain,
  setSession,
  takePendingAuthDomain,
} from './session.js';
import { messages } from './messages.js';

const POLL_INTERVAL_MS = 7000;
const MAX_ATTEMPTS = 90; // ~10.5 minutes

const normalizeDomain = (value: string): Go3Domain | undefined => {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[/?#].*$/, '');
  if (isGo3Domain(normalized)) return normalized;

  const match = /^(?:go3\.)?(ee|lt|lv)$/.exec(normalized);
  return match ? (`go3.${match[1]}` as Go3Domain) : undefined;
};

const chooseDomain = async (): Promise<Go3Domain> => {
  const result = await prompt(t(messages.chooseDomain), {
    title: t(messages.authorization),
    form: {
      domain: {
        type: 'text',
        title: t(messages.domainField),
        description: DOMAINS.join(', '),
        defaultValue: 'go3.ee',
        autoFocus: true,
      },
    },
  });
  const domain = normalizeDomain(result.domain);
  if (!domain) {
    throw new ExtensionError({ code: 'AUTH_REQUIRED', message: t(messages.invalidDomain) });
  }
  return domain;
};

const loginDomain = async (domain: Go3Domain) => {
  if (hasSession(domain)) return;
  const config = getGo3Config(domain);

  const otp = await postOtp(domain);
  const accepted = await confirm(
    t(messages.signIn, { url: config.activationUrl, code: otp.code, domain }),
    { title: t(messages.authorization) },
  );
  if (!accepted) {
    throw new ExtensionError({
      code: 'AUTH_REQUIRED',
      message: t(messages.signInRequiredFor, { domain }),
    });
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    // Poll until the user confirms the code in browser.
    // eslint-disable-next-line no-await-in-loop
    await sleep(POLL_INTERVAL_MS);
    try {
      // eslint-disable-next-line no-await-in-loop
      const session = await postLogin(domain, otp.code);
      setSession(domain, {
        token: session.token,
        profileuid: session.profiles[0]!.uid,
      });
      return;
    } catch (error) {
      if (error instanceof ExtensionError && error.code === 'AUTH_REQUIRED') throw error;
      // Not activated yet or transient error; keep polling.
    }
  }

  throw new ExtensionError({
    code: 'AUTH_REQUIRED',
    message: t(messages.activationFailedFor, { domain }),
  });
};

/** Azot calls login() without a URL, so a failed request selects the domain to sign in to. */
export const login = async () => {
  const domain = takePendingAuthDomain() ?? (await chooseDomain());
  await loginDomain(domain);
};

export const signOut = async () => {
  clearAllSessions();
};

export const getAuthState = async () => {
  const domains = getAuthenticatedDomains();
  return {
    authenticated: domains.length > 0,
    user: domains.length ? domains.join(', ') : undefined,
  };
};

export const ensureSession = (domain: Go3Domain) => {
  if (!hasSession(domain)) {
    setPendingAuthDomain(domain);
    throw new ExtensionError({
      code: 'AUTH_REQUIRED',
      message: t(messages.signInRequiredFor, { domain }),
    });
  }
};
