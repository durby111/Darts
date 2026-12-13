export const BACKEND_KEY = 'blakeout-public-v2-local';
export function requireCurrentBackend(session) {
  if (session?.backendKey !== BACKEND_KEY) throw new Error('This record is from a different build.');
}
