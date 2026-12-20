export default {
  async fetch(request, env) {
    const incoming = new URL(request.url);
    if (!incoming.pathname.startsWith("/api/")) return new Response(null, { status: 404 });
    const upstream = URL.canParse(env.API_ORIGIN) && new URL(env.API_ORIGIN);
    if (!upstream || upstream.protocol !== "https:" || upstream.origin !== env.API_ORIGIN || upstream.host === incoming.host)
      return new Response("Backend origin is not configured.", { status: 503 });
    upstream.pathname = incoming.pathname;
    upstream.search = incoming.search;
    const headers = new Headers(request.headers);
    headers.delete("host");
    try {
      return await fetch(upstream, {
        method: request.method,
        headers,
        body: request.body,
        redirect: "manual",
        cache: "no-store"
      });
    } catch {
      return Response.json({error:"PrepMate could not reach the server. Check saved progress before retrying."},
        {status:503, headers:{"Cache-Control":"no-store"}});
    }
  }
};
