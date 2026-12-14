import createOrder from '../../server/create-order.mjs';

export default function handleCreateOrder(request, context) {
  return createOrder(request, {
    env: process.env,
    ip: context?.ip,
    host: request.headers.get('host'),
  });
}
