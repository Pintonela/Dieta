/** Entrega o instalador do Android. Cada arquivo da Cloudflare tem limite de 25 MB, então ele fica guardado em partes. */
const missing = () => new Response("Arquivo não encontrado.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

async function join(parts, writable, get) {
  try {
    for (const part of parts) {
      const response = await get(part);
      if (!response.ok || !response.body) throw new Error("part_missing");
      await response.body.pipeTo(writable, { preventClose: true });
    }
    await writable.close();
  } catch (error) {
    await writable.abort(error).catch(() => {});
  }
}

export default {
  async fetch(request, env, ctx) {
    const { pathname, origin } = new URL(request.url);
    if (pathname !== "/Norbi.apk") return missing();
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    const get = (path) => env.ASSETS.fetch(new Request(`${origin}/${path}`));
    const listed = await get("norbi-apk.json");
    if (!listed.ok) return missing();
    const { size, parts } = await listed.json();
    const headers = {
      "Content-Type": "application/vnd.android.package-archive", "Content-Disposition": 'attachment; filename="Norbi.apk"',
      "Content-Length": String(size), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    };
    if (request.method === "HEAD") return new Response(null, { headers });
    const { readable, writable } = new FixedLengthStream(size);
    ctx.waitUntil(join(parts, writable, get));
    return new Response(readable, { headers });
  },
};
