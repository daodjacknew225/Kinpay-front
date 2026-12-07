export const CSRF_COOKIE = 'kp_csrf';
/** Cookie CSRF des espaces des titulaires (D43), distinct de celui de la console. */
export const SPACE_CSRF_COOKIE = 'kp_space_csrf';

/** Lit un cookie lisible par JavaScript (le cookie de rafraîchissement, lui, est httpOnly). */
export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}
