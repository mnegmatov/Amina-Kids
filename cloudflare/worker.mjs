import createOrder from '../server/create-order.mjs';

export default {
  fetch(request, env) {
    const { host, pathname } = new URL(request.url);
    if (pathname === '/api/create-order') {
      return createOrder(request, { env, host, ip: request.headers.get('cf-connecting-ip') });
    }
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return Response.json({ message: 'Not found' }, {
        status: 404,
        headers: { 'cache-control': 'no-store' },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
