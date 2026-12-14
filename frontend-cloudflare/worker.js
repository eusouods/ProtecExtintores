// Servidor do painel: preserva o proxy do gestor e o fallback de navegação.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/gestor' || url.pathname === '/gestor/') {
      url.pathname = '/api/master/painel';
      return env.MASTER_API.fetch(new Request(url, request));
    }
    if (url.pathname.startsWith('/api/master/')) {
      return env.MASTER_API.fetch(request);
    }
    const response = await env.ASSETS.fetch(request);
    if (response.status === 404 && request.method === 'GET' && request.headers.get('Accept')?.includes('text/html') && !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/media/') && !url.pathname.split('/').pop().includes('.')) {
      url.pathname = '/';
      return env.ASSETS.fetch(new Request(url, request));
    }
    return response;
  }
};
