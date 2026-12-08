// LMC private dashboard at motworld.co.uk/dash (Roger, 8 Dec 2026). Settings DASH_PASSWORD and DASH_UPLOAD_KEY are in Netlify.
// The password is checked here on Netlify (env DASH_PASSWORD, set by Roger in Netlify); the page files live in the
// Netlify Blobs store "dashboard", put there by dash-upload.mjs. Nothing about the dashboard is in the public site files.
import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual } from "node:crypto";

const FILES = ["index.html", "dash_advertised.html", "dash_service.html", "screen_page_buyers.html", "screen_page_stock-control.html",
  "screen_page_vehicle-sales.html", "screen_page_workshop-motworld.html", "dashboard_data.js", "dashboard_settings.js", "service_data.js"];
const COOKIE = "lmcdash", DAYS = 30, MAX_FAILS = 10;
const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "X-Frame-Options": "SAMEORIGIN" };

const pass = () => (process.env.DASH_PASSWORD || "").trim();
const secret = () => pass() + "|" + (process.env.DASH_UPLOAD_KEY || "").trim();
const sign = (exp) => createHmac("sha256", secret()).update("lmcdash:" + exp).digest("hex");
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

function signedIn(req) {
  const m = (req.headers.get("cookie") || "").match(/(?:^|;\s*)lmcdash=(\d+)\.([0-9a-f]{64})/);
  return !!m && Number(m[1]) > Date.now() && same(m[2], sign(m[1]));
}

function loginPage(msg = "", status = 200) {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>LMC Dashboard</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0e141c;color:#f3f1ea;font-family:Segoe UI,Arial,sans-serif}
form{background:#16202c;padding:28px;border-radius:10px;width:min(320px,86vw)} h1{font-size:20px;margin:0 0 16px}
label{display:block;font-size:14px;margin-bottom:6px;color:#c4ccd6} input{width:100%;box-sizing:border-box;font-size:18px;padding:10px;border-radius:6px;border:1px solid #3a4a62;background:#0e141c;color:#f3f1ea}
button{margin-top:14px;width:100%;font-size:17px;font-weight:600;padding:11px;border:0;border-radius:6px;background:#c9a24b;color:#0e141c;cursor:pointer}
p{color:#ff6b6b;font-size:14px;margin:12px 0 0}</style></head><body>
<form method="post" action="/dash/"><h1>LMC Dashboard</h1><label for="pw">Password</label>
<input id="pw" name="password" type="password" autocomplete="current-password" required autofocus><button type="submit">Open</button>${msg ? `<p role="alert">${msg}</p>` : ""}</form></body></html>`;
  return new Response(html, { status, headers: { ...HEAD, "Content-Type": "text/html; charset=utf-8" } });
}

export default async (req) => {
  const url = new URL(req.url);
  if (url.pathname === "/dash") return Response.redirect(url.origin + "/dash/", 301);
  if (!pass() || !(process.env.DASH_UPLOAD_KEY || "").trim()) return new Response("Dashboard not set up yet.", { status: 503, headers: HEAD });
  const store = getStore("dashboard");

  if (req.method === "POST") {
    const hour = new Date().toISOString().slice(0, 13);
    const fails = (await store.get("login-fails", { type: "json" })) || {};
    if (fails.hour === hour && fails.n >= MAX_FAILS) return loginPage("Too many wrong tries. Please wait an hour.", 429);
    const form = await req.formData().catch(() => null);
    if (form && same((form.get("password") || "").toString().trim(), pass())) {
      const exp = String(Date.now() + DAYS * 86400000);
      return new Response(null, { status: 303, headers: { ...HEAD, Location: "/dash/",
        "Set-Cookie": `${COOKIE}=${exp}.${sign(exp)}; Path=/dash; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` } });
    }
    await store.setJSON("login-fails", { hour, n: fails.hour === hour ? fails.n + 1 : 1 });
    await new Promise((r) => setTimeout(r, 1500));
    return loginPage("Wrong password.", 401);
  }

  if (!signedIn(req)) return loginPage();
  const name = url.pathname.replace(/^\/dash\/?/, "") || "index.html";
  if (!FILES.includes(name)) return new Response("Not found", { status: 404, headers: HEAD });
  const body = await store.get("file/" + name);
  if (body === null) return new Response("This page has not been uploaded yet.", { status: 404, headers: HEAD });
  const type = name.endsWith(".js") ? "text/javascript; charset=utf-8" : "text/html; charset=utf-8";
  return new Response(body, { headers: { ...HEAD, "Content-Type": type } });
};

export const config = { path: ["/dash", "/dash/*"] };
