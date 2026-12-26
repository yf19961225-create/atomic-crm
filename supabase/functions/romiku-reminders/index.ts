import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.99.1";
import {
  notificationBatch,
  occurrenceKey,
  preferences,
  validEndpoint,
  type Source,
  type Push,
} from "../_shared/romikuPhone.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const vapidDetails = {
  subject: "https://crm2.romiku.com",
  publicKey: env("ROMIKU_PUSH_PUBLIC"),
  privateKey: env("ROMIKU_PUSH_PRIVATE"),
};
type Device = {
  id: string;
  user_id: string;
  endpoint: string;
  keys: { auth: string; p256dh: string };
  created_at: string;
};
async function send(d: Device, p: Push) {
  if (!validEndpoint(d.endpoint)) return false;
  const match = { device_id: d.id, key: p.key };
  const { error } = await db
    .from("romiku_phone_deliveries")
    .insert({ ...match, kind: p.kind });
  if (error) {
    if (error.code === "23505") return false;
    throw error;
  }
  try {
    await webpush.sendNotification(
      { endpoint: d.endpoint, keys: d.keys },
      JSON.stringify(p),
      { vapidDetails, TTL: 900, timeout: 7000 },
    );
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 410 || code === 404)
      await db.from("romiku_phone_devices").delete().eq("id", d.id);
    else await db.from("romiku_phone_deliveries").delete().match(match);
    console.warn("push failed", code ?? "transport");
    return false;
  }
  const result = await db
    .from("romiku_phone_deliveries")
    .update({ sent_at: new Date().toISOString() })
    .match(match);
  if (result.error) throw result.error;
  return true;
}
async function dispatch(req: Request) {
  if (req.method !== "POST")
    return new Response("POST required", { status: 405 });
  try {
    const test = req.headers.get("x-romiku-test") === "1";
    let selected: string | undefined, endpoint: string | undefined;
    if (test) {
      const { data, error } = await db.auth.getUser(
        (req.headers.get("authorization") || "").replace(/^Bearer /, ""),
      );
      if (error || !data.user)
        return new Response("Unauthorized", { status: 401 });
      selected = data.user.id;
      endpoint = (await req.json()).endpoint;
      if (!endpoint || !validEndpoint(endpoint))
        return new Response("Bad device", { status: 400 });
    } else if (
      !env("ROMIKU_TICK") ||
      req.headers.get("x-romiku-tick") !== env("ROMIKU_TICK")
    )
      return new Response("Unauthorized", { status: 401 });
    const { data, error } = await db.rpc("romiku_phone_targets");
    if (error) throw error;
    const devices = (data as Device[]).filter(
      (d) => !selected || (selected === d.user_id && endpoint === d.endpoint),
    );
    const now = Date.now();
    let sent = 0;
    for (const uid of new Set(devices.map((d) => d.user_id))) {
      const { data, error } = await db.rpc("romiku_phone_worker_source", {
        p_user: uid,
      });
      if (error || !data) {
        console.warn("snapshot unavailable");
        continue;
      }
      const source: Source = { ...data, prefs: preferences(data.prefs) };
      const list = notificationBatch(source, now);
      for (const device of devices.filter((d) => d.user_id === uid)) {
        if (test) {
          if (
            await send(device, {
              key: "test:" + Math.floor(now / 60000),
              kind: "task",
              title: "ROMIKU CRM",
              body: "测试通知已送达，点按打开消息中心",
              href: "/?phone=messages",
              badge: 0,
            })
          )
            sent++;
          continue;
        }
        if (!list.length) continue;
        const ledger = await db
          .from("romiku_phone_deliveries")
          .select("key,sent_at")
          .eq("device_id", device.id)
          .gte("created_at", new Date(now - 10 * 86400000).toISOString())
          .order("created_at", { ascending: false })
          .limit(1000);
        if (ledger.error) continue;
        const delivered = new Set(ledger.data.map((x) => occurrenceKey(x.key)));
        const pending = list.filter((p) => !delivered.has(p.key));
        // Coalesce simultaneous notices, retaining per-occurrence ids for deduplication.
        if (pending.length > 2) {
          const keys = pending.map((p) => p.key).sort();
          const bundle = {
            key: "bundle:" + keys.join("|").slice(0, 1000),
            kind: "digest" as const,
            title: "ROMIKU CRM",
            body: "有 " + pending.length + " 条新提醒，点按查看",
            badge: pending[0].badge,
            href: "/?phone=messages",
          };
          if (await send(device, bundle)) {
            sent++;
            await db.from("romiku_phone_deliveries").upsert(
              pending.map((p) => ({
                key: p.key,
                kind: p.kind,
                device_id: device.id,
                sent_at: new Date().toISOString(),
              })),
              { ignoreDuplicates: true },
            );
          }
        } else for (const p of pending) if (await send(device, p)) sent++;
      }
    }
    return Response.json({ devices: devices.length, sent });
  } catch {
    console.error("reminder run failed");
    return new Response("Reminder service unavailable", { status: 503 });
  }
}
Deno.serve(async (req) => {
  const res =
    req.method === "OPTIONS"
      ? new Response(null, { status: 204 })
      : await dispatch(req);
  res.headers.set("Access-Control-Allow-Origin", "*");
  res.headers.set(
    "Access-Control-Allow-Headers",
    "authorization,x-romiku-test,apikey,content-type,x-client-info",
  );
  res.headers.set("Access-Control-Allow-Methods", "POST,OPTIONS");
  return res;
});
