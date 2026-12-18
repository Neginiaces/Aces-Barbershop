/**
 * Barber application delivery for /join.
 *
 * Hosting: Vercel Serverless Function (same project as the static site).
 * The browser posts to /api/join. This function checks the application and
 * forwards it to Web3Forms, which emails the shop.
 *
 * Required environment variable (Vercel → Settings → Environment Variables):
 *   WEB3FORMS_ACCESS_KEY
 * Create the key at https://web3forms.com with the inbox that should receive
 * applications (menace_inc@yahoo.ca). Do not put the key in frontend code.
 */

const WINDOW_MS = 15 * 60 * 1000;
const MAX_HITS = 8;
const hits = new Map();

const DELIVERY_ERROR =
  "We couldn't send your application. Please email menace_inc@yahoo.ca or call (905) 989-1028 and we will add you to the list.";

function cleanLine(value, max) {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

function cleanAbout(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim();
}

function torontoToday() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function isRealIsoDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function latestStartDate(today) {
  const [year, month, day] = today.split('-').map(Number);
  const date = new Date(Date.UTC(year + 2, month - 1, day));
  return date.toISOString().slice(0, 10);
}

function isValidPortfolio(value) {
  if (value.length > 200) return false;
  if (/^@?[A-Za-z0-9._]{2,30}$/.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function validate(body) {
  const errors = {};
  const nameRaw = String(body.name ?? '').trim();
  const emailRaw = String(body.email ?? '').trim();
  const phoneRaw = String(body.phone ?? '').trim();
  const portfolioRaw = String(body.portfolio ?? '').trim();
  const experienceRaw = String(body.experience ?? '').trim();
  const startRaw = String(body.startDate ?? '').trim();
  const about = cleanAbout(body.about);

  const name = cleanLine(nameRaw, 80);
  if (nameRaw.length < 2 || nameRaw.length > 80 || !/^[\p{L}][\p{L}\s.'’-]*$/u.test(nameRaw)) {
    errors.name = 'Enter your full name.';
  }

  const email = cleanLine(emailRaw, 120);
  if (emailRaw.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailRaw)) {
    errors.email = 'Enter a valid email address.';
  }

  const phoneDigits = phoneRaw.replace(/\D/g, '');
  const phoneOk = phoneDigits.length === 10 || (phoneDigits.length === 11 && phoneDigits.startsWith('1'));
  if (phoneRaw.length > 30 || !phoneOk) {
    errors.phone = 'Enter a phone number with at least 10 digits.';
  }

  if (!isValidPortfolio(portfolioRaw)) {
    errors.portfolio = 'Enter an Instagram handle, like @yourname, or a full https:// link.';
  }

  let experience = '';
  if (!/^\d{1,2}(\.\d)?$/.test(experienceRaw)) {
    errors.experience = 'Enter your years of experience, like 3 or 2.5.';
  } else {
    const years = Number(experienceRaw);
    if (!Number.isFinite(years) || years < 0 || years > 60) {
      errors.experience = 'Enter a number of years up to 60.';
    } else {
      experience = experienceRaw;
    }
  }

  const today = torontoToday();
  if (!isRealIsoDate(startRaw) || startRaw < today || startRaw > latestStartDate(today)) {
    errors.startDate = 'Choose today or a start date within the next two years.';
  }

  if (about.length < 40) {
    errors.about = 'Tell us a bit more about yourself (at least 40 characters).';
  } else if (about.length > 2000) {
    errors.about = 'Please keep this to 2000 characters or less.';
  }

  return {
    errors,
    value: {
      name,
      email,
      phone: cleanLine(phoneRaw, 30),
      portfolio: cleanLine(portfolioRaw, 200),
      experience,
      startDate: startRaw,
      about,
    },
  };
}

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

function isRateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((time) => now - time < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);

  if (hits.size > 500) {
    for (const [key, times] of hits) {
      if (!times.some((time) => now - time < WINDOW_MS)) hits.delete(key);
    }
  }

  return recent.length > MAX_HITS;
}

function prefersHtml(req) {
  const type = String(req.headers['content-type'] || '');
  const accept = String(req.headers.accept || '');
  return type.includes('application/x-www-form-urlencoded') && accept.includes('text/html');
}

function htmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function htmlPage({ title, message, showContact }) {
  const contact = showContact
    ? '<p><a href="mailto:menace_inc@yahoo.ca">menace_inc@yahoo.ca</a><br><a href="tel:+19059891028">(905) 989-1028</a></p>'
    : '';

  return `<!DOCTYPE html>
<html lang="en-CA">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${htmlEscape(title)} | Aces Barbershop by Menace</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500&family=Manrope:wght@400;600&display=swap">
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #fff; color: #1d1d1f; font-family: Manrope, sans-serif; padding: 2rem; }
    main { max-width: 36rem; }
    h1 { font-family: "Cormorant Garamond", Georgia, serif; font-weight: 500; font-size: clamp(2.2rem, 5vw, 3.2rem); line-height: 1.05; margin: 0 0 1rem; }
    p { font-size: 1.05rem; line-height: 1.6; color: rgba(29, 29, 31, 0.78); }
    a { color: #a8893f; }
  </style>
</head>
<body>
  <main>
    <h1>${htmlEscape(title)}</h1>
    <p>${htmlEscape(message)}</p>
    ${contact}
    <p><a href="/join">Back to Join the Team</a></p>
  </main>
</body>
</html>`;
}

function send(res, status, body, contentType) {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-store');
  if (contentType.includes('json') && typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(status).json(body);
    return;
  }
  if (typeof res.status === 'function' && typeof res.send === 'function') {
    res.status(status).send(body);
    return;
  }
  res.statusCode = status;
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function respond(req, res, status, payload, page) {
  if (prefersHtml(req)) {
    send(res, status, htmlPage(page), 'text/html; charset=utf-8');
    return;
  }
  send(res, status, payload, 'application/json; charset=utf-8');
}

async function readBody(req) {
  const existing = req.body;
  if (Buffer.isBuffer(existing)) {
    return JSON.parse(existing.toString('utf8'));
  }
  if (typeof existing === 'string' && existing.trim()) {
    return JSON.parse(existing);
  }
  if (existing && typeof existing === 'object') return existing;
  if (!req.on || req.readableEnded || req.complete) return {};

  const raw = await new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 20000) {
        const error = new Error('too_large');
        error.code = 'too_large';
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });

  if (!raw) return {};
  const type = String(req.headers['content-type'] || '');
  if (type.includes('application/json')) return JSON.parse(raw);
  if (type.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(raw));
  }
  return {};
}

function safeLog(message) {
  const key = process.env.WEB3FORMS_ACCESS_KEY || '';
  const text = String(message || '');
  return key ? text.split(key).join('[redacted]') : text;
}

async function handle(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    respond(
      req,
      res,
      405,
      { ok: false, error: 'Method not allowed.' },
      { title: 'Method not allowed', message: 'Use the application form to apply.', showContact: false }
    );
    return;
  }

  let body;
  try {
    body = await readBody(req);
  } catch (error) {
    if (error instanceof SyntaxError) {
      respond(
        req,
        res,
        400,
        { ok: false, error: 'We could not read that submission.' },
        { title: 'Try again', message: 'We could not read that submission.', showContact: true }
      );
      return;
    }
    throw error;
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    respond(
      req,
      res,
      400,
      { ok: false, error: 'We could not read that submission.' },
      { title: 'Try again', message: 'We could not read that submission.', showContact: true }
    );
    return;
  }

  if (String(body.b_hp_7k || '').trim()) {
    respond(
      req,
      res,
      200,
      { ok: true },
      {
        title: 'Application received',
        message: 'Application received. You are on our list.',
        showContact: false,
      }
    );
    return;
  }

  const started = Number(body.startedAt);
  if (Number.isFinite(started)) {
    const delta = Date.now() - started;
    if (delta >= 0 && delta < 400) {
      const message = 'Please wait a moment and submit the form again.';
      respond(req, res, 400, { ok: false, error: message }, { title: 'Try again', message, showContact: false });
      return;
    }
  }

  const { errors, value } = validate(body);
  if (Object.keys(errors).length) {
    respond(
      req,
      res,
      400,
      { ok: false, error: 'Please fix the highlighted fields.', fields: errors },
      {
        title: 'Check your application',
        message: 'Some fields need another look. Go back and correct the form.',
        showContact: true,
      }
    );
    return;
  }

  if (isRateLimited(clientIp(req))) {
    const message = 'You have sent several applications. Please wait a little while, or email menace_inc@yahoo.ca.';
    respond(req, res, 429, { ok: false, error: message }, { title: 'Please wait', message, showContact: true });
    return;
  }

  const accessKey = process.env.WEB3FORMS_ACCESS_KEY;
  if (!accessKey) {
    console.error('WEB3FORMS_ACCESS_KEY is not set. Join applications are not being delivered.');
    respond(
      req,
      res,
      503,
      { ok: false, error: DELIVERY_ERROR },
      { title: 'Application not sent', message: DELIVERY_ERROR, showContact: true }
    );
    return;
  }

  const message = [
    `Name: ${value.name}`,
    `Email: ${value.email}`,
    `Phone: ${value.phone}`,
    `Instagram / portfolio: ${value.portfolio}`,
    `Years of barbering experience: ${value.experience}`,
    `Preferred start date: ${value.startDate}`,
    '',
    'About:',
    value.about,
    '',
    'Waiting list: this application is accepted whether or not a chair is open.',
  ].join('\n');

  let response;
  try {
    response = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        access_key: accessKey,
        subject: `Barber chair application — ${value.name}`,
        from_name: value.name,
        email: value.email,
        phone: value.phone,
        portfolio: value.portfolio,
        experience: `${value.experience} years`,
        start_date: value.startDate,
        message,
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    console.error('Web3Forms request failed', safeLog(error && error.message));
    respond(
      req,
      res,
      502,
      { ok: false, error: DELIVERY_ERROR },
      { title: 'Application not sent', message: DELIVERY_ERROR, showContact: true }
    );
    return;
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) {
    console.error('Web3Forms rejected the application', safeLog(result.message || response.status));
    respond(
      req,
      res,
      502,
      { ok: false, error: DELIVERY_ERROR },
      { title: 'Application not sent', message: DELIVERY_ERROR, showContact: true }
    );
    return;
  }

  const success = 'Application received. You are on our list — we will be in touch about a chair at Aces, whether one is open now or you are on the waiting list.';
  respond(req, res, 200, { ok: true, message: success }, { title: 'Application received', message: success, showContact: false });
}

module.exports = async function handler(req, res) {
  try {
    await handle(req, res);
  } catch (error) {
    if (error && error.code === 'too_large') {
      const message = 'That application is too long to send.';
      respond(req, res, 413, { ok: false, error: message }, { title: 'Application too long', message, showContact: true });
      return;
    }
    console.error('Join form failed', safeLog(error && error.stack));
    respond(
      req,
      res,
      500,
      { ok: false, error: DELIVERY_ERROR },
      { title: 'Application not sent', message: DELIVERY_ERROR, showContact: true }
    );
  }
};

module.exports.validate = validate;
module.exports.torontoToday = torontoToday;
