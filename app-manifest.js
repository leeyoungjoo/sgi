/* 홈 화면 바로가기(앱) 정보
   - 지금 보고 있는 주소(지부 파라미터 포함)를 그대로 시작 주소로 저장
   - 이름: 메인은 "창가청년지부 달성현황", 지부 화면은 "○○지부 달성현황"
   <head> 안에서 바로 실행되도록 defer/async 없이 불러옵니다. */
(function () {
  var BR = { ara: "아라지부", ido: "이도지부", seogwangyang: "서광양지부", ildo: "일도지부", jungang: "중앙지부",
             donggwangyang: "동광양지부", samhwa: "삼화지부", jocheon: "조천지부", gujwa: "구좌지부" };
  var q = (new URLSearchParams(location.search).get("branch") || "").trim();
  var branchName = BR[q] || (/지부$/.test(q) ? q : "");
  var isSub = /sub\.html$/i.test(location.pathname);
  var title = branchName ? branchName + " 달성현황" : "창가청년지부 달성현황";
  window.APP_TITLE = title;

  var here = location.href.split("#")[0];
  var base = new URL("./", location.href).href;
  var abs = function (p) { return new URL(p, base).href; };
  var manifest = {
    id: here,
    name: title,
    short_name: title,
    description: branchName ? branchName + " 4부 정규좌담회 · 청년부 도전 명단과 달성률"
                            : "동제주권 9개 지부의 창가청년지부 도전 현황과 달성률",
    lang: "ko",
    dir: "ltr",
    display: "standalone",
    start_url: here,
    scope: base,
    background_color: "#f4f7fb",
    theme_color: "#1a4d8f",
    icons: [
      { src: abs("icons/icon-192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: abs("icons/icon-512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: abs("icons/icon-maskable-512.png"), sizes: "512x512", type: "image/png", purpose: "maskable" }
    ]
  };

  var link = document.createElement("link");
  link.rel = "manifest";
  link.href = "data:application/manifest+json;charset=utf-8," + encodeURIComponent(JSON.stringify(manifest));
  document.head.appendChild(link);

  var meta = document.createElement("meta");
  meta.name = "apple-mobile-web-app-title";
  meta.content = title;
  document.head.appendChild(meta);

  if (isSub && branchName) document.title = title;
})();
