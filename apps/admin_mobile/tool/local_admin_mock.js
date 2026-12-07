/**
 * Local stand-in for the admin API. It never contacts production.
 * Password "errada" is rejected. Password "expira" signs in once and then
 * answers 401, so the browser session-expiry path can be checked.
 */
const http = require('http');

const page = (items) => ({
  items,
  page: 1,
  limit: 20,
  total: items.length,
  totalPages: 1,
});

const account = {
  id: 'u1',
  name: 'Ana Local',
  email: 'ana@after.local',
  role: 'USER',
  state: 'SP',
  city: 'São Paulo',
  createdAt: '2026-09-01T12:00:00.000Z',
  updatedAt: '2026-09-01T12:00:00.000Z',
};

const venueAccount = {
  id: 'u2',
  name: 'Bar Central',
  email: 'bar@after.local',
  role: 'VENUE',
  state: 'SP',
  city: 'São Paulo',
  createdAt: '2026-09-02T12:00:00.000Z',
  updatedAt: '2026-09-02T12:00:00.000Z',
  venueId: 'v1',
  venueName: 'Bar Central',
  venue: {
    id: 'v1',
    name: 'Bar Central',
    city: 'São Paulo',
    state: 'SP',
    creditBalance: 12,
    createdAt: '2026-09-02T12:00:00.000Z',
  },
};

const sale = {
  id: 's1',
  packageKey: 'combo_5',
  credits: 5,
  amountPaid: 115,
  currency: 'BRL',
  provider: 'pix',
  status: 'PAID',
  confirmedAt: '2026-09-03T11:14:00.000Z',
  createdAt: '2026-09-03T11:14:00.000Z',
  venueId: 'v1',
  venueName: 'Bar Central',
  refundKinds: [],
  refundAudits: [],
  venue: { id: 'v1', name: 'Bar Central', city: 'São Paulo', state: 'SP' },
};

const coupon = {
  id: 'c1',
  code: 'LOCAL10',
  creditAmount: 10,
  active: true,
  startsAt: null,
  expiresAt: null,
  maxRedemptions: 20,
  maxRedemptionsPerVenue: 1,
  redemptionCount: 1,
  createdAt: '2026-09-04T12:00:00.000Z',
  redemptions: [
    {
      id: 'red1',
      venueId: 'v1',
      venueName: 'Bar Central',
      city: 'São Paulo',
      creditAmount: 10,
      redeemedAt: '2026-09-05T12:00:00.000Z',
    },
  ],
};

const report = {
  id: 'r1',
  targetType: 'VENUE',
  targetId: 'v1',
  reason: 'SPAM',
  status: 'PENDING',
  createdAt: '2026-09-06T12:00:00.000Z',
  description: 'Conteúdo de teste local.',
  targetSnapshot: { name: 'Bar Central' },
  moderationAction: 'NONE',
  reporter: { id: 'u1', name: 'Ana Local' },
  venueHidden: false,
};

const dashboard = {
  totals: { accounts: 2, users: 1, venues: 1 },
  month: {
    yearMonth: '2026-09',
    newAccounts: 2,
    paidPurchases: 1,
    creditsSold: 5,
    grossRevenueBrl: 115,
    revenueByProvider: { google_play: 0, app_store: 0, pix: 115, card: 0 },
  },
  refundPosition: {
    yearMonth: '2026-09',
    paidSalesBrl: 115,
    fullRefundsBrl: 0,
    partialRefundsBrl: 0,
    partialsWithoutAmount: 0,
    revenueAfterRefundsBrl: 115,
    revenueComplete: true,
  },
  history: [
    {
      yearMonth: '2026-09',
      purchases: 1,
      credits: 5,
      grossRevenueBrl: 115,
      byProvider: { google_play: 0, app_store: 0, pix: 115, card: 0 },
    },
  ],
  recentAccounts: [account, venueAccount],
  recentSales: [sale],
  warnings: [],
};

const venueProfile = {
  id: 'v1',
  name: 'Bar Central',
  city: 'São Paulo',
  state: 'SP',
  logoUrl: null,
  coverUrl: null,
  menuUrl: null,
  contacts: {},
  hoursJson: {},
  photos: [],
  missingForProfile: [
    'logo cadastrada',
    'foto de capa cadastrada',
    'endereço no perfil (campo address em contacts)',
    'ao menos um dia com horário aberto válido (open/close HH:MM, não fechado)',
  ],
};

const sessions = new Map();

function readJson(req, done) {
  let raw = '';
  req.on('data', (chunk) => {
    raw += chunk;
  });
  req.on('end', () => {
    try {
      done(JSON.parse(raw || '{}'));
    } catch {
      done({});
    }
  });
}

function send(res, status, body) {
  const payload = body == null ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': res.reqOrigin || '*',
    'Access-Control-Allow-Headers': 'authorization, content-type, accept',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

const server = http.createServer((req, res) => {
  res.reqOrigin = req.headers.origin;
  if (req.method === 'OPTIONS') {
    send(res, 204, null);
    return;
  }
  const url = new URL(req.url, 'http://127.0.0.1');
  const path = url.pathname;
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';

  if (path === '/admin/auth/login' && req.method === 'POST') {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      const password = String(body.password || '');
      console.log('login password length', password.length);
      if (password === 'errada' || password.length === 0) {
        send(res, 401, { message: 'Credenciais inválidas' });
        return;
      }
      const issued = body.password === 'expira' ? 'expiring' : 'local-admin';
      sessions.set(issued, { uses: 0, max: issued === 'expiring' ? 1 : 1000 });
      send(res, 200, {
        accessToken: issued,
        user: { id: 'admin-local', email: body.email, role: 'ADMIN' },
      });
    });
    return;
  }

  const session = sessions.get(token);
  if (!session) {
    send(res, 401, { message: 'Sessão expirada. Entre novamente.' });
    return;
  }
  session.uses += 1;
  if (session.uses > session.max) {
    sessions.delete(token);
    send(res, 401, { message: 'Sessão expirada. Entre novamente.' });
    return;
  }

  if (path === '/admin/me') {
    send(res, 200, {
      id: 'admin-local',
      email: 'admin@after.local',
      role: 'ADMIN',
    });
    return;
  }
  if (path === '/admin/dashboard') {
    send(res, 200, dashboard);
    return;
  }
  if (path === '/admin/accounts' && req.method === 'GET') {
    send(res, 200, page([account, venueAccount]));
    return;
  }
  if (path.startsWith('/admin/accounts/')) {
    const id = decodeURIComponent(path.split('/').pop());
    send(res, 200, id === 'u2' ? venueAccount : account);
    return;
  }
  if (path === '/admin/sales' && req.method === 'GET') {
    send(res, 200, page([sale]));
    return;
  }
  if (path.startsWith('/admin/sales/')) {
    send(res, 200, sale);
    return;
  }
  if (path === '/admin/coupons' && req.method === 'GET') {
    send(res, 200, page([coupon]));
    return;
  }
  if (path.startsWith('/admin/coupons/')) {
    send(res, 200, coupon);
    return;
  }
  if (path === '/admin/reports' && req.method === 'GET') {
    send(res, 200, page([report]));
    return;
  }
  if (path.startsWith('/admin/reports/')) {
    send(res, 200, report);
    return;
  }
  const venueProfilePath = path.match(/^\/admin\/venues\/([^/]+)\/profile$/);
  if (venueProfilePath && req.method === 'GET') {
    send(res, 200, venueProfile);
    return;
  }
  if (venueProfilePath && req.method === 'PATCH') {
    readJson(req, (body) => {
      venueProfile.name = body.name ?? venueProfile.name;
      venueProfile.city = body.city ?? venueProfile.city;
      venueProfile.state = body.state ?? venueProfile.state;
      venueProfile.logoUrl = body.logoUrl ?? venueProfile.logoUrl;
      venueProfile.coverUrl = body.coverUrl ?? venueProfile.coverUrl;
      venueProfile.menuUrl = body.menuUrl ?? venueProfile.menuUrl;
      venueProfile.contacts = {
        ...venueProfile.contacts,
        ...(body.contacts || {}),
      };
      venueProfile.hoursJson = body.hoursJson ?? venueProfile.hoursJson;
      venueProfile.missingForProfile = [];
      send(res, 200, venueProfile);
    });
    return;
  }
  const venuePhotoPath = path.match(/^\/admin\/venues\/([^/]+)\/photos(?:\/([^/]+))?$/);
  if (venuePhotoPath && req.method === 'POST') {
    readJson(req, (body) => {
      const photo = {
        id: `p${venueProfile.photos.length + 1}`,
        url: body.url,
        kind: body.kind || 'GALLERY',
        mediaType: 'IMAGE',
        sortOrder: venueProfile.photos.length,
      };
      venueProfile.photos.push(photo);
      send(res, 201, photo);
    });
    return;
  }
  if (venuePhotoPath && req.method === 'DELETE') {
    const photoId = venuePhotoPath[2];
    venueProfile.photos = venueProfile.photos.filter((photo) => photo.id !== photoId);
    send(res, 200, { ok: true });
    return;
  }
  if (path === '/uploads' && req.method === 'POST') {
    req.on('data', () => {});
    req.on('end', () => {
      send(res, 201, { url: 'https://cdn.example/local-upload.jpg' });
    });
    return;
  }
  send(res, 404, { message: 'Rota local não encontrada' });
});

server.listen(4017, '127.0.0.1', () => {
  console.log('admin mock listening on http://127.0.0.1:4017');
});
