// Admin only: the online MOT bookings the website remembers, by registration. They stop the
// same car being booked online twice (see mentor-book.js). Staff can free up a registration
// after a booking is cancelled or moved in Mentor, so the customer can book online again.
// GET lists upcoming entries; POST {"reg":"AB12CDE"} frees one up.
// Requires a valid admin session token from check-pin.js.
const { getStore } = require('@netlify/blobs');
const { verifySession } = require('./check-pin');

// Lets the admin page kept on the office server use this. It is opened as a file,
// so the browser reports its origin as "null".
const CORS = { 'Access-Control-Allow-Origin': 'null', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const withCors = (fn) => async (event, context) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  const res = await fn(event, context);
  return { ...res, headers: { ...CORS, ...(res.headers || {}) } };
};

const reply = (statusCode, obj) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });

function store() {
  return (process.env.BLOBS_SITE_ID && process.env.BLOBS_TOKEN)
    ? getStore({ name: 'online-mot-bookings', siteID: process.env.BLOBS_SITE_ID, token: process.env.BLOBS_TOKEN })
    : getStore('online-mot-bookings');
}

function getToken(event) {
  const auth = event.headers && (event.headers.authorization || event.headers.Authorization);
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7);
  return null;
}

const ukToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

exports.handler = withCors(async (event) => {
  if (!(await verifySession(getToken(event)))) return reply(401, { error: 'Please unlock the admin page again.' });
  const s = store();
  try {
    if (event.httpMethod === 'GET') {
      const today = ukToday();
      const { blobs } = await s.list();
      const out = [];
      for (const b of blobs) {
        const v = await s.get(b.key, { type: 'json' }).catch(() => null);
        if (v && v.date >= today) out.push({ reg: b.key, date: v.date, time: v.time || '', jobNumber: v.jobNumber || '' });
        else await s.delete(b.key).catch(() => {}); // tidy up bookings whose date has passed
      }
      out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      return reply(200, { bookings: out });
    }
    if (event.httpMethod === 'POST') {
      let body;
      try { body = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { error: 'Invalid request' }); }
      const reg = String(body.reg || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!/^[A-Z0-9]{2,8}$/.test(reg)) return reply(400, { error: 'Please enter a registration.' });
      const existing = await s.get(reg, { type: 'json' }).catch(() => null);
      if (!existing) return reply(404, { error: 'No online booking is held for ' + reg + '.' });
      await s.delete(reg);
      return reply(200, { ok: true, reg });
    }
    return reply(405, { error: 'Method not allowed' });
  } catch (e) {
    console.error('admin-registrations:', e.message);
    return reply(500, { error: 'Something went wrong. Please try again.' });
  }
});
