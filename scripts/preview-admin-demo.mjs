import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const DEMO_EMAIL = process.env.DEMO_ADMIN_EMAIL || 'admin@amina.local';
const DEMO_PASSWORD = process.env.DEMO_ADMIN_PASSWORD || 'demo1234';
const MOCK_PORT = Number(process.env.DEMO_SUPABASE_PORT || 4321);
const VITE_PORT = Number(process.env.DEMO_VITE_PORT || 3000);

const adminUser = {
  id: ADMIN_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: DEMO_EMAIL,
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Демо-администратор' },
  created_at: '2026-01-01T00:00:00.000Z',
};

const now = Date.now();
const daysAgo = (days) => new Date(now - days * 86_400_000).toISOString();

let collections = [
  { id: 'col-spring', name: 'Весна–Лето', cover_url: '/catalog/look-main.jpg' },
  { id: 'col-baby', name: 'Нежность · Малышам', cover_url: '/catalog/body-nezhnost.jpg' },
  { id: 'col-festive', name: 'Праздничная капсула', cover_url: '/catalog/dress-oblako.jpg' },
];

let products = [
  {
    id: 'dress-amina',
    name: 'Платье «Амина» с вышивкой',
    category_id: 'girls',
    subcategory: 'Платья',
    price: 320,
    old_price: null,
    discount: null,
    rating: 4.9,
    reviews_count: 12,
    is_new: true,
    is_hit: true,
    in_stock: true,
    description: 'Нежное хлопковое платье с ажурной вышивкой по подолу.',
    composition: '100% органический хлопок',
    care: 'Деликатная стирка при 30°C',
    gender: 'girl',
    age_group: '2-5',
    show_on_home: true,
    show_in_catalog: true,
    collection_id: 'col-spring',
    archived_at: null,
    images: ['/catalog/dress-amina.jpg'],
    catalog_details: {
      country: 'Таджикистан',
      packageContents: 'Платье и хлопковые шортики',
      ageBands: ['1-2y', '2-3y', '3-5y'],
      sizeAges: [{ size: '92', age: '1-2y' }, { size: '98', age: '2-3y' }, { size: '104', age: '3-5y' }],
      defaultColor: 'Молочный',
      galleries: [{ color: 'Молочный', images: ['/catalog/dress-amina.jpg'] }],
    },
    created_at: daysAgo(12),
  },
  {
    id: 'romper-len',
    name: 'Ромпер «Лён»',
    category_id: 'babies',
    subcategory: 'Ромперы',
    price: 290,
    old_price: 340,
    discount: 15,
    rating: 4.8,
    reviews_count: 7,
    is_new: false,
    is_hit: true,
    in_stock: true,
    description: 'Лёгкий льняной ромпер с деревянными пуговицами.',
    composition: '70% лён, 30% хлопок',
    care: 'Ручная или бережная стирка',
    gender: 'unisex',
    age_group: '0-2',
    show_on_home: true,
    show_in_catalog: true,
    collection_id: 'col-baby',
    archived_at: null,
    images: ['/catalog/romper-len.jpg'],
    catalog_details: {
      country: 'Турция',
      packageContents: 'Ромпер',
      ageBands: ['0-6m', '6-12m', '1-2y'],
      sizeAges: [{ size: '68', age: '0-6m' }, { size: '80', age: '6-12m' }],
      defaultColor: 'Овсяный',
      galleries: [{ color: 'Овсяный', images: ['/catalog/romper-len.jpg'] }],
    },
    created_at: daysAgo(10),
  },
  {
    id: 'cardigan-shalfei',
    name: 'Кардиган «Шалфей»',
    category_id: 'boys',
    subcategory: 'Кардиганы',
    price: 350,
    old_price: null,
    discount: null,
    rating: 5,
    reviews_count: 5,
    is_new: true,
    is_hit: false,
    in_stock: true,
    description: 'Мягкий вязаный кардиган оттенка шалфей.',
    composition: '100% гребенной хлопок',
    care: 'Сушить в разложенном виде',
    gender: 'boy',
    age_group: '2-5',
    show_on_home: true,
    show_in_catalog: true,
    collection_id: 'col-spring',
    archived_at: null,
    images: ['/catalog/cardigan-shalfei.jpg'],
    catalog_details: {
      country: 'Турция',
      packageContents: 'Кардиган',
      ageBands: ['2-3y', '3-5y'],
      sizeAges: [{ size: '98', age: '2-3y' }, { size: '110', age: '3-5y' }],
      defaultColor: 'Шалфей',
      galleries: [{ color: 'Шалфей', images: ['/catalog/cardigan-shalfei.jpg'] }],
    },
    created_at: daysAgo(8),
  },
  {
    id: 'hat-solntse',
    name: 'Шляпка «Солнце»',
    category_id: 'accessories',
    subcategory: 'Головные уборы',
    price: 220,
    old_price: null,
    discount: null,
    rating: 4.9,
    reviews_count: 9,
    is_new: false,
    is_hit: false,
    in_stock: true,
    description: 'Соломенная шляпка для летних прогулок.',
    composition: '100% натуральная рафия',
    care: 'Сухая чистка',
    gender: 'girl',
    age_group: '2-5',
    show_on_home: false,
    show_in_catalog: true,
    collection_id: 'col-spring',
    archived_at: null,
    images: ['/catalog/hat-solntse.jpg'],
    catalog_details: {
      country: 'Таджикистан',
      packageContents: 'Шляпка с лентами',
      ageBands: ['1-2y', '2-3y', '3-5y'],
      sizeAges: [],
      defaultColor: 'Песочный',
      galleries: [{ color: 'Песочный', images: ['/catalog/hat-solntse.jpg'] }],
    },
    created_at: daysAgo(6),
  },
  {
    id: 'dress-oblako',
    name: 'Платье «Облако»',
    category_id: 'girls',
    subcategory: 'Нарядные платья',
    price: 490,
    old_price: null,
    discount: null,
    rating: 5,
    reviews_count: 4,
    is_new: true,
    is_hit: true,
    in_stock: true,
    description: 'Праздничное платье с воротничком для особых случаев.',
    composition: '100% хлопок-батист',
    care: 'Ручная стирка при 30°C',
    gender: 'girl',
    age_group: '2-5',
    show_on_home: true,
    show_in_catalog: true,
    collection_id: 'col-festive',
    archived_at: null,
    images: ['/catalog/dress-oblako.jpg'],
    catalog_details: {
      country: 'Турция',
      packageContents: 'Платье',
      ageBands: ['2-3y', '3-5y', '6-8y'],
      sizeAges: [{ size: '98', age: '2-3y' }, { size: '110', age: '3-5y' }],
      defaultColor: 'Кремовый',
      galleries: [{ color: 'Кремовый', images: ['/catalog/dress-oblako.jpg'] }],
    },
    created_at: daysAgo(4),
  },
];

let variants = [
  { id: 1, product_id: 'dress-amina', color_name: 'Молочный', color_hex: '#F5EFE6', size: '92', stock_quantity: 4 },
  { id: 2, product_id: 'dress-amina', color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 1 },
  { id: 3, product_id: 'dress-amina', color_name: 'Пыльная роза', color_hex: '#E2A69B', size: '104', stock_quantity: 5 },
  { id: 4, product_id: 'romper-len', color_name: 'Овсяный', color_hex: '#EFE7D8', size: '68', stock_quantity: 2 },
  { id: 5, product_id: 'romper-len', color_name: 'Овсяный', color_hex: '#EFE7D8', size: '80', stock_quantity: 6 },
  { id: 6, product_id: 'cardigan-shalfei', color_name: 'Шалфей', color_hex: '#8C9B8E', size: '98', stock_quantity: 1 },
  { id: 7, product_id: 'cardigan-shalfei', color_name: 'Шалфей', color_hex: '#8C9B8E', size: '110', stock_quantity: 7 },
  { id: 8, product_id: 'hat-solntse', color_name: 'Песочный', color_hex: '#D6B892', size: 'Единый', stock_quantity: 8 },
  { id: 9, product_id: 'dress-oblako', color_name: 'Кремовый', color_hex: '#FAF6F0', size: '98', stock_quantity: 4 },
  { id: 10, product_id: 'dress-oblako', color_name: 'Кремовый', color_hex: '#FAF6F0', size: '110', stock_quantity: 3 },
];
let nextVariantId = 11;

let orders = [
  {
    id: '8c210000-0000-4000-8000-000000000001',
    customer_id: null,
    full_name: 'Нилуфар Саидова',
    phone: '+992 92 777-00-11',
    email: null,
    city: 'Худжанд',
    address: 'ул. И. Сомони 42, кв. 18',
    delivery_method: 'courier',
    payment_method: 'cash',
    comment: 'Позвоните за 15 минут до доставки',
    promo_code: null,
    privacy_policy_version: 'v1',
    privacy_accepted_at: daysAgo(0),
    subtotal: 540,
    discount_amount: 0,
    delivery_amount: 0,
    total_amount: 540,
    status: 'pending',
    created_at: daysAgo(0),
  },
  {
    id: '8c190000-0000-4000-8000-000000000002',
    customer_id: null,
    full_name: 'Дильноза Мирзоева',
    phone: '+992 93 512-40-88',
    email: null,
    city: 'Худжанд',
    address: null,
    delivery_method: 'showroom',
    payment_method: 'card',
    comment: 'Заберём сегодня после 17:00',
    promo_code: null,
    privacy_policy_version: 'v1',
    privacy_accepted_at: daysAgo(1),
    subtotal: 290,
    discount_amount: 0,
    delivery_amount: 0,
    total_amount: 290,
    status: 'pending',
    created_at: daysAgo(1),
  },
  {
    id: '8c150000-0000-4000-8000-000000000003',
    customer_id: null,
    full_name: 'Мадина Рахимова',
    phone: '+992 92 401-19-20',
    email: null,
    city: 'Душанбе',
    address: 'пр. Рудаки 85',
    delivery_method: 'courier',
    payment_method: 'card',
    comment: null,
    promo_code: 'AMINA10',
    privacy_policy_version: 'v1',
    privacy_accepted_at: daysAgo(3),
    subtotal: 670,
    discount_amount: 67,
    delivery_amount: 0,
    total_amount: 603,
    status: 'confirmed',
    created_at: daysAgo(3),
  },
  {
    id: '8c080000-0000-4000-8000-000000000004',
    customer_id: null,
    full_name: 'Зарина Каримова',
    phone: '+992 90 112-33-44',
    email: null,
    city: 'Душанбе',
    address: 'ул. Айни 14',
    delivery_method: 'courier',
    payment_method: 'cash',
    comment: null,
    promo_code: null,
    privacy_policy_version: 'v1',
    privacy_accepted_at: daysAgo(5),
    subtotal: 490,
    discount_amount: 0,
    delivery_amount: 0,
    total_amount: 490,
    status: 'shipped',
    created_at: daysAgo(5),
  },
  {
    id: '8c050000-0000-4000-8000-000000000005',
    customer_id: null,
    full_name: 'Шахноза Азизова',
    phone: '+992 92 888-22-11',
    email: null,
    city: 'Худжанд',
    address: null,
    delivery_method: 'showroom',
    payment_method: 'cash',
    comment: null,
    promo_code: null,
    privacy_policy_version: 'v1',
    privacy_accepted_at: daysAgo(9),
    subtotal: 350,
    discount_amount: 0,
    delivery_amount: 0,
    total_amount: 350,
    status: 'delivered',
    created_at: daysAgo(9),
  },
];

const orderItemsByOrder = {
  '8c210000-0000-4000-8000-000000000001': [
    { id: 1, order_id: '8c210000-0000-4000-8000-000000000001', product_id: 'dress-amina', product_name: 'Платье «Амина» с вышивкой', color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', quantity: 1, unit_price: 320, total_price: 320 },
    { id: 2, order_id: '8c210000-0000-4000-8000-000000000001', product_id: 'hat-solntse', product_name: 'Шляпка «Солнце»', color_name: 'Песочный', color_hex: '#D6B892', size: 'Единый', quantity: 1, unit_price: 220, total_price: 220 },
  ],
  '8c190000-0000-4000-8000-000000000002': [
    { id: 3, order_id: '8c190000-0000-4000-8000-000000000002', product_id: 'romper-len', product_name: 'Ромпер «Лён»', color_name: 'Овсяный', color_hex: '#EFE7D8', size: '68', quantity: 1, unit_price: 290, total_price: 290 },
  ],
  '8c150000-0000-4000-8000-000000000003': [
    { id: 4, order_id: '8c150000-0000-4000-8000-000000000003', product_id: 'dress-amina', product_name: 'Платье «Амина» с вышивкой', color_name: 'Пыльная роза', color_hex: '#E2A69B', size: '104', quantity: 1, unit_price: 320, total_price: 320 },
    { id: 5, order_id: '8c150000-0000-4000-8000-000000000003', product_id: 'cardigan-shalfei', product_name: 'Кардиган «Шалфей»', color_name: 'Шалфей', color_hex: '#8C9B8E', size: '98', quantity: 1, unit_price: 350, total_price: 350 },
  ],
  '8c080000-0000-4000-8000-000000000004': [
    { id: 6, order_id: '8c080000-0000-4000-8000-000000000004', product_id: 'dress-oblako', product_name: 'Платье «Облако»', color_name: 'Кремовый', color_hex: '#FAF6F0', size: '98', quantity: 1, unit_price: 490, total_price: 490 },
  ],
  '8c050000-0000-4000-8000-000000000005': [
    { id: 7, order_id: '8c050000-0000-4000-8000-000000000005', product_id: 'cardigan-shalfei', product_name: 'Кардиган «Шалфей»', color_name: 'Шалфей', color_hex: '#8C9B8E', size: '110', quantity: 1, unit_price: 350, total_price: 350 },
  ],
};

let promoCodes = [
  {
    id: 'promo-1',
    code: 'AMINA10',
    discount_percentage: 10,
    fixed_amount: null,
    minimum_subtotal: 300,
    assigned_phone: null,
    is_active: true,
    expires_at: null,
    usage_limit: 50,
    usage_count: 4,
    created_at: daysAgo(15),
  },
  {
    id: 'promo-2',
    code: 'WELCOME50',
    discount_percentage: null,
    fixed_amount: 50,
    minimum_subtotal: 500,
    assigned_phone: null,
    is_active: true,
    expires_at: null,
    usage_limit: null,
    usage_count: 1,
    created_at: daysAgo(7),
  },
];

let reviews = [
  {
    id: 'rev-1',
    product_id: 'dress-amina',
    author: 'Малика',
    rating: 5,
    comment: 'Очень нежная ткань и аккуратная вышивка, дочка носит с удовольствием.',
    status: 'pending',
    created_at: daysAgo(1),
  },
  {
    id: 'rev-2',
    product_id: 'romper-len',
    author: 'Сабина',
    rating: 5,
    comment: 'Лёгкий ромпер на лето, идеально сел по размеру.',
    status: 'approved',
    created_at: daysAgo(4),
  },
];

let shopLooks = [
  {
    id: 'look-1',
    title: 'Солнечная прогулка',
    subtitle: 'Лёгкое хлопковое платье, кардиган и шляпка',
    image_url: '/catalog/look-main.jpg',
    image_width: 1408,
    image_height: 768,
    is_published: true,
    is_active: true,
    sort_order: 0,
    created_at: daysAgo(5),
  },
  {
    id: 'look-2',
    title: 'Нежное утро',
    subtitle: 'Мягкий льняной ромпер на каждый день',
    image_url: '/catalog/romper-len.jpg',
    image_width: 1024,
    image_height: 1280,
    is_published: true,
    is_active: false,
    sort_order: 1,
    created_at: daysAgo(2),
  },
];

let shopLookPins = [
  { id: 'pin-1', look_id: 'look-1', product_id: 'cardigan-shalfei', color_name: 'Шалфей', label: 'Кардиган', x_percent: 37, y_percent: 44, sort_order: 1 },
  { id: 'pin-2', look_id: 'look-1', product_id: 'dress-amina', color_name: 'Молочный', label: 'Платье', x_percent: 56, y_percent: 63, sort_order: 2 },
  { id: 'pin-3', look_id: 'look-1', product_id: 'hat-solntse', color_name: 'Песочный', label: 'Шляпка', x_percent: 64, y_percent: 23, sort_order: 3 },
  { id: 'pin-4', look_id: 'look-2', product_id: 'romper-len', color_name: 'Овсяный', label: 'Ромпер', x_percent: 50, y_percent: 55, sort_order: 1 },
];

function sendJson(req, res, status, payload) {
  const wantsObject = String(req.headers.accept || '').includes('application/vnd.pgrst.object+json');
  const body = wantsObject && Array.isArray(payload) ? (payload[0] ?? null) : payload;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  });
  res.end(body === null && status === 204 ? '' : JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolveBody) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolveBody({});
      try {
        resolveBody(JSON.parse(raw));
      } catch {
        resolveBody({});
      }
    });
  });
}

function paramEq(searchParams, key) {
  const val = searchParams.get(key);
  return val?.startsWith('eq.') ? val.slice(3) : null;
}

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    });
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://127.0.0.1:${MOCK_PORT}`);
  const { pathname, searchParams } = url;

  if (pathname === '/auth/v1/token') {
    const body = await readJson(req);
    const grant = searchParams.get('grant_type');
    const validPassword =
      grant === 'password' &&
      String(body.email || '').trim().toLowerCase() === DEMO_EMAIL.toLowerCase() &&
      body.password === DEMO_PASSWORD;
    const validRefresh = grant === 'refresh_token' && Boolean(body.refresh_token);

    if (!validPassword && !validRefresh) {
      return sendJson(req, res, 400, {
        error: 'invalid_grant',
        error_description: 'Invalid login credentials',
      });
    }

    return sendJson(req, res, 200, {
      access_token: 'local-demo-access-token',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: 'local-demo-refresh-token',
      user: adminUser,
    });
  }

  if (pathname === '/auth/v1/user') return sendJson(req, res, 200, adminUser);
  if (pathname === '/auth/v1/logout') return sendJson(req, res, 204, null);

  if (pathname === '/rest/v1/rpc/get_staff_session') return sendJson(req, res, 200, { role: 'owner', display_name: 'QA', allowed: true, can_manage_staff: true });

  if (pathname === '/rest/v1/products') return sendJson(req, res, 200, products);

  if (pathname === '/rest/v1/product_variants') {
    const productId = paramEq(searchParams, 'product_id');
    const list = productId ? variants.filter((v) => v.product_id === productId) : variants;
    return sendJson(req, res, 200, list);
  }

  if (pathname === '/rest/v1/product_collections') {
    if (req.method === 'POST') {
      const body = await readJson(req);
      const row = Array.isArray(body) ? body[0] : body;
      const created = { id: `col-${randomUUID().slice(0, 8)}`, name: row.name, cover_url: row.cover_url };
      collections = [...collections, created];
      return sendJson(req, res, 201, created);
    }
    if (req.method === 'PATCH') {
      const id = paramEq(searchParams, 'id');
      const body = await readJson(req);
      collections = collections.map((c) => (c.id === id ? { ...c, ...body } : c));
      return sendJson(req, res, 200, collections.find((c) => c.id === id) ?? null);
    }
    return sendJson(req, res, 200, collections);
  }

  if (pathname === '/rest/v1/orders') {
    if (req.method === 'PATCH') {
      const id = paramEq(searchParams, 'id');
      const expectedStatus = paramEq(searchParams, 'status');
      const body = await readJson(req);
      const match = orders.find((o) => o.id === id && (!expectedStatus || o.status === expectedStatus));
      if (!match) return sendJson(req, res, 200, null);
      Object.assign(match, body);
      return sendJson(req, res, 200, { id: match.id });
    }
    return sendJson(req, res, 200, orders);
  }

  if (pathname === '/rest/v1/order_items') {
    const orderId = paramEq(searchParams, 'order_id');
    return sendJson(req, res, 200, orderId ? orderItemsByOrder[orderId] ?? [] : []);
  }

  if (pathname === '/rest/v1/promo_codes') {
    if (req.method === 'GET') return sendJson(req, res, 200, promoCodes);
    if (req.method === 'POST') {
      const body = await readJson(req);
      const values = Array.isArray(body) ? body[0] : body;
      const created = { ...values, id: randomUUID(), usage_count: 0, created_at: new Date().toISOString() };
      promoCodes = [created, ...promoCodes];
      return sendJson(req, res, 201, created);
    }
    if (req.method === 'PATCH') {
      const id = paramEq(searchParams, 'id');
      const body = await readJson(req);
      promoCodes = promoCodes.map((p) => (p.id === id ? { ...p, ...body } : p));
      return sendJson(req, res, 200, promoCodes.find((p) => p.id === id) ?? null);
    }
    if (req.method === 'DELETE') {
      const id = paramEq(searchParams, 'id');
      const removed = promoCodes.find((p) => p.id === id) ?? null;
      promoCodes = promoCodes.filter((p) => p.id !== id);
      return sendJson(req, res, 200, removed ? { id: removed.id } : null);
    }
  }

  if (pathname === '/rest/v1/reviews') {
    if (req.method === 'GET') return sendJson(req, res, 200, reviews);
    if (req.method === 'PATCH') {
      const id = paramEq(searchParams, 'id');
      const body = await readJson(req);
      reviews = reviews.map((r) => (r.id === id ? { ...r, ...body } : r));
      return sendJson(req, res, 200, reviews.find((r) => r.id === id) ?? null);
    }
    if (req.method === 'DELETE') {
      const id = paramEq(searchParams, 'id');
      reviews = reviews.filter((r) => r.id !== id);
      return sendJson(req, res, 200, { id });
    }
  }

  if (pathname.startsWith('/storage/v1/object/product-images')) {
    if (req.method === 'DELETE') {
      return sendJson(req, res, 200, []);
    }
    return sendJson(req, res, 200, { Key: pathname.replace('/storage/v1/object/', '') });
  }

  if (pathname === '/rest/v1/shop_looks') {
    if (req.method === 'PATCH') {
      const id = paramEq(searchParams, 'id');
      const body = await readJson(req);
      shopLooks = shopLooks.map((l) => (l.id === id ? { ...l, ...body } : l));
      return sendJson(req, res, 200, shopLooks.find((l) => l.id === id) ?? null);
    }
    const publishedOnly = paramEq(searchParams, 'is_published') === 'true';
    const rows = publishedOnly ? shopLooks.filter((l) => l.is_published) : shopLooks;
    return sendJson(req, res, 200, rows);
  }

  if (pathname === '/rest/v1/shop_look_pins') {
    return sendJson(req, res, 200, shopLookPins);
  }

  if (pathname === '/rest/v1/rpc/delete_admin_product_collection') {
    const body = await readJson(req);
    const id = body.p_id;
    const target = collections.find((c) => c.id === id) ?? null;
    let detached = 0;
    let movedToCatalog = 0;
    products = products.map((p) => {
      if (p.collection_id !== id) return p;
      detached += 1;
      if (!p.show_on_home && !p.show_in_catalog) movedToCatalog += 1;
      return {
        ...p,
        collection_id: null,
        show_in_catalog: p.show_in_catalog || !p.show_on_home,
      };
    });
    collections = collections.filter((c) => c.id !== id);
    return sendJson(req, res, 200, {
      deleted: Boolean(target),
      detached_products: detached,
      moved_to_catalog: movedToCatalog,
      removed_cover_url: target?.cover_url ?? null,
    });
  }

  if (pathname === '/rest/v1/rpc/is_storage_image_unused') {
    const body = await readJson(req);
    const targetUrl = String(body.p_url || '').trim();
    const used =
      collections.some((c) => c.cover_url === targetUrl) ||
      shopLooks.some((l) => l.image_url === targetUrl) ||
      products.some(
        (p) =>
          (p.images || []).includes(targetUrl) ||
          (p.catalog_details?.galleries || []).some((g) => (g.images || []).includes(targetUrl)),
      );
    return sendJson(req, res, 200, !used);
  }

  if (pathname === '/rest/v1/rpc/save_admin_shop_look') {
    const body = await readJson(req);
    const id = body.p_id || `look-${randomUUID().slice(0, 8)}`;
    const lookInput = body.p_look || {};
    if (lookInput.is_active) {
      shopLooks = shopLooks.map((l) => (l.id === id ? l : { ...l, is_active: false }));
    }
    const existing = shopLooks.find((l) => l.id === id);
    const savedLook = {
      id,
      title: lookInput.title,
      subtitle: lookInput.subtitle ?? null,
      image_url: lookInput.image_url ?? null,
      image_width: lookInput.image_width ?? null,
      image_height: lookInput.image_height ?? null,
      is_published: Boolean(lookInput.is_published),
      is_active: Boolean(lookInput.is_active),
      sort_order: Number(lookInput.sort_order ?? 0),
      created_at: existing?.created_at ?? new Date().toISOString(),
    };
    shopLooks = existing ? shopLooks.map((l) => (l.id === id ? savedLook : l)) : [savedLook, ...shopLooks];
    shopLookPins = [
      ...shopLookPins.filter((pin) => pin.look_id !== id),
      ...(body.p_pins || []).map((pin, idx) => ({
        id: pin.id || `pin-${randomUUID().slice(0, 8)}`,
        look_id: id,
        product_id: pin.product_id,
        color_name: pin.color_name ?? null,
        label: pin.label ?? null,
        x_percent: Number(pin.x_percent),
        y_percent: Number(pin.y_percent),
        sort_order: Number(pin.sort_order ?? idx + 1),
      })),
    ];
    return sendJson(req, res, 200, id);
  }

  if (pathname === '/rest/v1/rpc/set_active_shop_look') {
    const body = await readJson(req);
    shopLooks = shopLooks.map((l) => ({ ...l, is_active: l.id === body.p_id }));
    return sendJson(req, res, 200, null);
  }

  if (pathname === '/rest/v1/rpc/delete_admin_shop_look') {
    const body = await readJson(req);
    const removed = shopLooks.find((l) => l.id === body.p_id) ?? null;
    shopLooks = shopLooks.filter((l) => l.id !== body.p_id);
    shopLookPins = shopLookPins.filter((pin) => pin.look_id !== body.p_id);
    return sendJson(req, res, 200, {
      deleted: Boolean(removed),
      removed_image_url: removed?.image_url ?? null,
    });
  }

  if (pathname === '/rest/v1/rpc/set_admin_variant_stock') {
    const body = await readJson(req);
    variants = variants.map((v) =>
      v.id === body.p_variant_id && v.product_id === body.p_product_id
        ? { ...v, stock_quantity: Number(body.p_stock) }
        : v,
    );
    return sendJson(req, res, 200, null);
  }

  if (pathname === '/rest/v1/rpc/set_admin_product_archived') {
    const body = await readJson(req);
    products = products.map((p) =>
      p.id === body.p_id ? { ...p, archived_at: body.p_archived ? new Date().toISOString() : null } : p,
    );
    return sendJson(req, res, 200, null);
  }

  if (pathname === '/rest/v1/rpc/save_admin_product_placement') {
    const body = await readJson(req);
    const id = body.p_id;
    const productPatch = body.p_product || {};
    const newVars = (body.p_variants || []).map((v) => ({
      id: nextVariantId++,
      product_id: id,
      color_name: v.color_name,
      color_hex: v.color_hex,
      size: v.size,
      stock_quantity: Number(v.stock_quantity) || 0,
    }));
    variants = [...variants.filter((v) => v.product_id !== id), ...newVars];
    if (body.p_create) {
      products = [{ id, archived_at: null, created_at: new Date().toISOString(), ...productPatch }, ...products];
    } else {
      products = products.map((p) => (p.id === id ? { ...p, ...productPatch } : p));
    }
    return sendJson(req, res, 200, null);
  }

  if (pathname === '/rest/v1/rpc/delete_admin_product') {
    const body = await readJson(req);
    products = products.filter((p) => p.id !== body.p_id);
    variants = variants.filter((v) => v.product_id !== body.p_id);
    return sendJson(req, res, 200, null);
  }

  if (pathname === '/rest/v1/rpc/issue_review_invite') {
    return sendJson(req, res, 200, `http://127.0.0.1:${VITE_PORT}/review#${randomUUID()}`);
  }

  if (pathname === '/rest/v1/rpc/get_privacy_policy') {
    return sendJson(req, res, 200, [{ version: 'demo-v1', body: 'Демо-политика конфиденциальности для локального просмотра.' }]);
  }

  return sendJson(req, res, 200, []);
});

let viteChild = null;

function shutdown() {
  if (viteChild && !viteChild.killed) viteChild.kill('SIGTERM');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(MOCK_PORT, '127.0.0.1', () => {
  const viteBin = resolve(process.cwd(), 'node_modules/vite/bin/vite.js');
  viteChild = spawn(process.execPath, [viteBin, '--port', String(VITE_PORT), '--host', '127.0.0.1'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_SUPABASE_URL: `http://127.0.0.1:${MOCK_PORT}`,
      VITE_SUPABASE_PUBLISHABLE_KEY: 'local-demo-publishable-key',
    },
  });

  viteChild.on('exit', (code) => {
    server.close(() => process.exit(code ?? 0));
  });

  console.log('\n==============================================================');
  console.log('  AMINA OS — Локальный демо-режим админки и витрины');
  console.log(`  Админка:  http://localhost:${VITE_PORT}/admin`);
  console.log(`  Магазин:  http://localhost:${VITE_PORT}/`);
  console.log(`  Логин:    ${DEMO_EMAIL}`);
  console.log(`  Пароль:   ${DEMO_PASSWORD}`);
  console.log('  База:     локальный мок (production Supabase не затрагивается)');
  console.log('==============================================================\n');
});
