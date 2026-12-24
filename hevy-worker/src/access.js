/**
 * Quem entrou pelo Cloudflare Access.
 * Com arquivos estáticos ([assets]), a Cloudflare não entrega `ctx.access` ao Worker. Nesse caso vale o token assinado
 * que o Access põe em cada pedido, conferido aqui: assinatura, emissor, aplicação e validade.
 */
const KEYS_MAX_AGE_MS = 60 * 60 * 1000;
const KEYS_RETRY_MS = 60 * 1000;
const CLOCK_SKEW_S = 60;
const MAX_TOKEN_LENGTH = 16_384;
let cache = { issuer: "", at: 0, keys: [] };

const bytesOf = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
const jsonOf = (text) => JSON.parse(new TextDecoder().decode(bytesOf(text)));

async function findKey(issuer, kid) {
  const known = () => (cache.issuer === issuer ? cache.keys.find((key) => key.kid === kid) : undefined);
  const age = cache.issuer === issuer ? Date.now() - cache.at : Infinity;
  // Chave desconhecida pode ser uma troca de chaves: busca de novo, mas no máximo uma vez por minuto.
  if (age < KEYS_MAX_AGE_MS && (known() || age < KEYS_RETRY_MS)) return known();
  const response = await fetch(`${issuer}/cdn-cgi/access/certs`);
  if (!response.ok) return undefined;
  const { keys } = await response.json();
  cache = { issuer, at: Date.now(), keys: Array.isArray(keys) ? keys : [] };
  return known();
}

async function readToken(request, env) {
  const issuer = env.ACCESS_TEAM_DOMAIN;
  const audience = env.ACCESS_AUD;
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!issuer || !audience || !token || token.length > MAX_TOKEN_LENGTH) return null;
  try {
    const [head, body, signature, extra] = token.split(".");
    if (!signature || extra !== undefined) return null;
    const { alg, kid } = jsonOf(head);
    if (alg !== "RS256" || typeof kid !== "string") return null;
    const jwk = await findKey(issuer, kid);
    if (!jwk) return null;
    const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, algorithm, false, ["verify"]);
    if (!await crypto.subtle.verify(algorithm, key, bytesOf(signature), new TextEncoder().encode(`${head}.${body}`))) return null;
    const claims = jsonOf(body);
    const now = Date.now() / 1000;
    const forThisApp = Array.isArray(claims.aud) ? claims.aud.includes(audience) : claims.aud === audience;
    if (claims.iss !== issuer || !forThisApp || typeof claims.exp !== "number" || claims.exp <= now) return null;
    if (claims.nbf !== undefined && !(claims.nbf <= now + CLOCK_SKEW_S)) return null;
    return claims;
  } catch {
    return null;
  }
}

/** Devolve um `ctx` com `access` quando o login é válido; sem login, devolve o original. */
export async function withAccess(request, env, ctx) {
  if (ctx?.access) return ctx;
  const claims = await readToken(request, env);
  return claims ? { access: { getIdentity: async () => ({ email: claims.email }) } } : ctx;
}
