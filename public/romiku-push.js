/* global self */
self.addEventListener("push", event => {
  const p = event.data?.json() || {};
  const href = /^\/(?:\?phone=messages|(?:orders|production|packing-shipping|pi|quotes|calendar\/tasks)\/[\w-]+(?:\?tab=payments)?|outbound-development\?record=[\w-]+)$/.test(p.href) ? p.href : "/?phone=messages";
  const badge = Math.max(0, Number(p.badge) || 0);
  event.waitUntil(Promise.all([
    self.registration.showNotification(p.title || "ROMIKU CRM", {
      body: p.body || "有新的待办事项", icon:"/appIcon/192.png",
      tag: p.key, data: {href},
    }),
    self.navigator.setAppBadge?.(badge)?.catch(()=>{}),
  ]));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const href=event.notification.data?.href || "/?phone=messages";
  const url=new URL("/#"+href,self.location.origin);
  event.waitUntil(self.clients.openWindow(url.href));
});
