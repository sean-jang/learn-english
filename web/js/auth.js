// Google OAuth for a static web app: the implicit flow with a full-page
// redirect (no popup), which also works from a home-screen web app on
// iPhone. There is no client secret and no refresh token; the access
// token lasts about an hour and is renewed with another redirect that
// skips the consent screen (prompt=none) while Google still has a
// session.
import { config } from './config.js';

const TOKEN_KEY = 'google.token';
const EXPIRY_KEY = 'google.expiry';
const SIGNED_IN_KEY = 'google.signedIn';
const STATE_KEY = 'google.state';
const RETURN_KEY = 'google.returnHash';

export class AuthError extends Error {}

export function redirectUri() {
  return `${location.origin}${location.pathname.replace(/index\.html$/, '')}`;
}

export function isSignedIn() {
  return localStorage.getItem(SIGNED_IN_KEY) === '1';
}

function randomState() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Leave the page for Google's sign-in; the app reloads on return. */
export function signIn({ silent = false } = {}) {
  if (!config.googleClientId) {
    throw new AuthError('js/config.js에 Google 클라이언트 ID를 넣어 주세요.');
  }
  const state = randomState();
  sessionStorage.setItem(STATE_KEY, state);
  sessionStorage.setItem(RETURN_KEY, location.hash);
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: config.scope,
    state,
    include_granted_scopes: 'true',
    prompt: silent ? 'none' : 'select_account',
  });
  location.assign(
    `https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

export function signOut() {
  const token = localStorage.getItem(TOKEN_KEY);
  [TOKEN_KEY, EXPIRY_KEY, SIGNED_IN_KEY].forEach(
    (k) => localStorage.removeItem(k));
  if (token) {
    fetch(`https://oauth2.googleapis.com/revoke?token=${token}`,
      { method: 'POST' }).catch(() => {});
  }
}

/**
 * Read the token Google put in the URL fragment after a redirect.
 * Returns an error message for a failed sign-in, otherwise null.
 */
export function handleRedirect() {
  if (!location.hash.includes('access_token=')
      && !location.hash.includes('error=')) {
    return null;
  }
  const params = new URLSearchParams(location.hash.slice(1));
  const expected = sessionStorage.getItem(STATE_KEY);
  const returnHash = sessionStorage.getItem(RETURN_KEY) ?? '';
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(RETURN_KEY);
  history.replaceState(null, '', `${location.pathname}${returnHash}`);
  if (!expected || params.get('state') !== expected) {
    return '로그인 응답을 확인하지 못했습니다. 다시 로그인해 주세요.';
  }
  const error = params.get('error');
  if (error) {
    // interaction_required / login_required: the silent renewal needs
    // the user, so fall back to the sign-in button.
    localStorage.removeItem(SIGNED_IN_KEY);
    return error === 'access_denied'
      ? '로그인을 취소했습니다.'
      : 'Google 로그인이 만료되었습니다. 다시 로그인해 주세요.';
  }
  const seconds = Number(params.get('expires_in') || 3600);
  localStorage.setItem(TOKEN_KEY, params.get('access_token'));
  localStorage.setItem(EXPIRY_KEY, String(Date.now() + seconds * 1000));
  localStorage.setItem(SIGNED_IN_KEY, '1');
  return null;
}

/**
 * A valid access token. When it has expired this starts a silent
 * renewal redirect and throws, since the page is about to unload.
 */
export function token() {
  const value = localStorage.getItem(TOKEN_KEY);
  const expiry = Number(localStorage.getItem(EXPIRY_KEY) || 0);
  if (value && expiry > Date.now() + 60 * 1000) return value;
  if (isSignedIn()) {
    signIn({ silent: true });
    throw new AuthError('Google 로그인을 갱신하는 중입니다…');
  }
  throw new AuthError('설정에서 Google로 로그인해 주세요.');
}

/** Forget the access token, e.g. after Google rejected it (401). */
export function expireToken() {
  localStorage.removeItem(EXPIRY_KEY);
}
