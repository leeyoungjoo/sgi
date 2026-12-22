/* 홈 화면 앱(PWA)용 서비스 워커
   - 같은 사이트의 파일만 다루고, 명단 데이터(Supabase)는 건드리지 않음
   - 항상 서버에서 최신 파일을 먼저 확인하고, 인터넷이 끊겼을 때만 저장해 둔 파일을 보여 줌 */
const CACHE = "sgi-v25";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      // 브라우저 캐시를 쓰지 않고 서버에 새 버전이 있는지 항상 확인 (바뀌지 않았으면 서버가 짧게 304로 응답)
      const res = await fetch(req, { cache: "no-cache" });
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch (err) {
      const cached = await caches.match(req);
      if (cached) return cached;
      if (req.mode === "navigate") {
        const home = await caches.match("./index.html") || await caches.match("./");
        if (home) return home;
      }
      throw err;
    }
  })());
});
