import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
export function support() {
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (
    ios &&
    !window.matchMedia("(display-mode: standalone)").matches &&
    !(navigator as Navigator & { standalone?: boolean }).standalone
  )
    return "请先在 Safari 里点共享，添加到主屏幕，再从图标打开。";
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  )
    return "请使用支持推送的浏览器，iPhone 需 iOS 16.4 或以上。";
  if (Notification.permission === "denied")
    return "请在系统设置的通知中允许 ROMIKU CRM 发送通知。";
  return "";
}
export async function currentDevice() {
  if (support()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return null;
  const db = getSupabaseClient();
  const { data, error } = await db
    .from("romiku_phone_devices")
    .select("id,session_id")
    .eq("endpoint", sub.endpoint)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const token = (await db.auth.getSession()).data.session?.access_token;
  if (!token) return null;
  const claims = JSON.parse(
    atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
  );
  return claims.session_id === data.session_id ? sub : null;
}
export async function togglePush(
  device: PushSubscription | null,
  key: string,
  uid: string,
) {
  const db = getSupabaseClient();
  if (device) {
    const { error } = await db
      .from("romiku_phone_devices")
      .delete()
      .eq("endpoint", device.endpoint);
    if (error) throw error;
    await device.unsubscribe();
    return null;
  }
  if (support() || !key) throw Error("无法订阅");
  if ((await Notification.requestPermission()) !== "granted")
    throw Error("需要授权");
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active) throw Error("服务尚未就绪");
  const prev = await registration.pushManager.getSubscription();
  if (prev) await prev.unsubscribe();
  const bytes = Uint8Array.from(
    atob(key.replace(/-/g, "+").replace(/_/g, "/")),
    (v) => v.charCodeAt(0),
  );
  const sub = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: bytes,
  });
  const { error } = await db
    .from("romiku_phone_devices")
    .insert({ user_id: uid, endpoint: sub.endpoint, keys: sub.toJSON().keys });
  if (error) {
    await sub.unsubscribe();
    throw error;
  }
  return sub;
}
export async function testDevice(sub: PushSubscription) {
  const { data, error } = await getSupabaseClient().functions.invoke(
    "romiku-reminders",
    { headers: { "x-romiku-test": "1" }, body: { endpoint: sub.endpoint } },
  );
  if (error || !data.sent) throw Error("推送未确认");
}
