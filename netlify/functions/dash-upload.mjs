// Receives the LMC dashboard files from the dealership (refresh_private_site.py) and keeps them in the Netlify Blobs
// store "dashboard" for dash.mjs to serve behind the password. Needs the secret upload key (env DASH_UPLOAD_KEY). (Roger, 8 Dec 2026)
import { getStore } from "@netlify/blobs";
import { timingSafeEqual } from "node:crypto";

const FILES = ["index.html", "dash_advertised.html", "dash_service.html", "screen_page_buyers.html", "screen_page_stock-control.html",
  "screen_page_vehicle-sales.html", "screen_page_workshop-motworld.html", "dashboard_data.js", "dashboard_settings.js", "service_data.js"];
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export default async (req) => {
  const key = (process.env.DASH_UPLOAD_KEY || "").trim();
  if (req.method !== "POST") return reply(405, { error: "POST only" });
  if (key.length < 32 || !same((req.headers.get("x-upload-key") || "").trim(), key)) return reply(403, { error: "Wrong upload key" });
  const data = await req.json().catch(() => null);
  const files = data && data.files;
  if (!files || typeof files !== "object") return reply(400, { error: "No files" });
  const names = Object.keys(files);
  const bad = names.filter((n) => !FILES.includes(n) || typeof files[n] !== "string");
  if (bad.length || !names.length) return reply(400, { error: "Unexpected files: " + bad.join(", ") });
  const store = getStore("dashboard");
  for (const n of names) await store.set("file/" + n, files[n]);
  await store.setJSON("uploaded", { at: new Date().toISOString(), files: names });
  return reply(200, { ok: true, saved: names.length });
};

export const config = { path: "/dash-upload" };
