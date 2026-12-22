// Client book phone alerts. Shows a new-lead alert and opens the client book when it's tapped. Nothing is stored here.
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data.json(); } catch (err) {}
  e.waitUntil(self.registration.showNotification(d.title || "New lead", {
    body: d.body || "Open your client book to see who it is.", tag: d.tag || undefined,
    icon: "/assets/brand/icon-192.png", data: { url: "/crm/" } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    const w = ws.find(x => new URL(x.url).pathname.startsWith("/crm/"));
    return w ? w.focus() : self.clients.openWindow("/crm/");
  }));
});
