// Only handles taps on device alerts. It does not cache pages or receive server push.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "./notifications.html";
  event.waitUntil(self.clients.openWindow(link));
});
