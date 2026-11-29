// Backend (API) adresi.
//
// YEREL TEST (varsayilan, DEGISTIRMEN GEREKMEZ):
//   Panel hangi adresten acildiysa API ayni bilgisayarin 3000 portunda aranir.
//   Bilgisayarda  http://localhost:8080        -> API http://localhost:3000
//   Telefonda     http://192.168.9.119:8080    -> API http://192.168.9.119:3000
//   Bilgisayarin IP'si degisse bile telefonda yeni IP ile acman yeterli.
//
// URETIM (Aşama 7, Cloudflare Pages): asagidaki satiri sil, yerine su satiri yaz:
//   API_URL: "https://evim.duckdns.org"
//   Sonunda / olmasin.
window.APP_CONFIG = {
  API_URL: (location.protocol === "http:" || location.protocol === "https:") && location.hostname
    ? "http://" + location.hostname + ":3000"
    : "http://localhost:3000"
};
