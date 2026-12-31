interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  API_ORIGIN?: string;
}

const DEFAULT_API_ORIGIN = 'https://itacare-tcg.onrender.com';

const BOT_USER_AGENT =
  /googlebot|bingbot|yandex|duckduckbot|baiduspider|slurp|whatsapp|telegrambot|facebookexternalhit|facebot|twitterbot|discordbot|slackbot|linkedinbot|applebot|pinterest|embedly|vkshare|meta-externalagent|gptbot|oai-searchbot|claudebot|perplexitybot/i;

function proxyToBackend(request: Request, url: URL, env: Env): Promise<Response> {
  const origin = (env.API_ORIGIN || DEFAULT_API_ORIGIN).replace(/\/+$/, '');
  const targetUrl = new URL(url.pathname + url.search, origin);

  const headers = new Headers(request.headers);
  headers.set('X-Forwarded-Host', url.host);
  headers.set('X-Forwarded-Proto', url.protocol.replace(':', ''));
  headers.delete('host');

  const isBodyless = request.method === 'GET' || request.method === 'HEAD';
  const upstreamRequest = new Request(targetUrl.toString(), {
    method: request.method,
    headers,
    body: isBodyless ? undefined : request.body,
    redirect: 'manual',
  });

  return fetch(upstreamRequest);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const cleanPath = url.pathname.replace(/\/+$/, '').toLowerCase() || '/';

    if (cleanPath === '/vendedores') {
      return Response.redirect(`https://itacaretcg.com.br/lojas${url.search}`, 301);
    }

    if (cleanPath === '/colecoes/starwars') {
      return Response.redirect('https://itacaretcg.com.br/colecoes/swunlimited', 301);
    }

    if (cleanPath === '/api' || cleanPath.startsWith('/api/') || cleanPath === '/sitemap.xml') {
      return proxyToBackend(request, url, env);
    }

    const isRead = request.method === 'GET' || request.method === 'HEAD';
    const userAgent = request.headers.get('user-agent') || '';
    if (isRead && BOT_USER_AGENT.test(userAgent)) {
      return proxyToBackend(request, url, env);
    }

    return env.ASSETS.fetch(request);
  },
};
