// ao_ekran.h - ortak ekran katmani (oda_unit ve oda_unit_pil icin)
// Desteklenen ekranlar ("ekran" secenegi) ve gorunumler ("gorunum" secenegi) kurulum sayfasindan secilir.
//   OLED (I2C):  sh1106 (1.3")  ssd1306 (0.96")  ssd1306_128x32 (0.91")  ssd1306_64x48 (0.66")
//                ssd1306_72x40 (0.42")  ssd1306_96x16 (0.69")
//   Nokia 3310/5110 (PCD8544, 84x48, SPI): pcd8544
//   Nokta matris (MAX7219, SPI): max7219_32x8 (4 modul yan yana)  max7219_8x8 (tek modul)
// Gorunumler: klasik | buyuk | detay | grafik | donen | kayan
// Bu dosya ortak/ klasorundedir; ortak-esitle.sh cihaz klasorlerine kopyalar. akilli_ortak.h'dan SONRA eklenmelidir.
#pragma once
#include <U8g2lib.h>

#define AO_EK_N 96                       // grafik icin saklanan olcum sayisi
#define AO_EK_ORNEK_MS 300000UL          // grafige 5 dakikada bir nokta eklenir (96 nokta = 8 saat)

#define AO_EKRAN_SECENEKLERI "yok|sh1106|ssd1306|ssd1306_128x32|ssd1306_64x48|ssd1306_72x40|ssd1306_96x16|pcd8544|max7219_32x8|max7219_8x8"
#define AO_GORUNUM_SECENEKLERI "klasik|buyuk|detay|grafik|donen|kayan"

struct AoEkranVeri {
  bool taze;            // sicaklik degeri guncel mi
  float t;              // sicaklik
  float nem;            // NAN ise yok
  float hedef;
  bool modKapali;       // panelden "Kapali" secildi
  bool kombiBilinmez;   // kombi cevrimdisi
  bool kombiAcik;
  bool wifi;
  bool sunucu;
  const char* sensor;
};

struct AoFontSatiri { const uint8_t* f; uint8_t h; };
// rakam fontlari (sicaklik icin), buyukten kucuge
static const AoFontSatiri AO_RAKAM[] = {
  {u8g2_font_logisoso38_tn, 38}, {u8g2_font_logisoso32_tn, 32}, {u8g2_font_logisoso28_tn, 28},
  {u8g2_font_logisoso24_tn, 24}, {u8g2_font_logisoso20_tn, 20}, {u8g2_font_logisoso16_tn, 16},
  {u8g2_font_helvB14_tn, 14}, {u8g2_font_6x12_tn, 12}, {u8g2_font_helvB10_tn, 10},
  {u8g2_font_5x8_tn, 8}, {u8g2_font_5x7_tn, 7}, {u8g2_font_4x6_tn, 6},
};
// yazi fontlari (kayan yazi ve metin satirlari), buyukten kucuge
static const AoFontSatiri AO_YAZI[] = {
  {u8g2_font_helvB18_tr, 18}, {u8g2_font_helvB12_tr, 12}, {u8g2_font_6x10_tf, 10},
  {u8g2_font_5x7_tr, 7}, {u8g2_font_4x6_tr, 6},
};

class AoEkran {
 public:
  U8G2* d = nullptr;
  int w = 0, h = 0;
  bool var = false;
  bool grafikYok = false;      // pilli unite: uykuda gecmis tutulmaz, grafik gorunumu klasige doner

  // --- kurulum: "ekran", "ekran_clk", "ekran_din", "ekran_cs", "ekran_dc", "ekran_rst", "ekran_bl", "ekran_donus", "gorunum" secenekleri
  bool basla() {
    var = !aoOptIs("ekran", "yok");
    if (!var) return false;
    if (d) return true;                              // ikinci cagri: zaten hazir
    const u8g2_cb_t* rot = aoOptIs("ekran_donus", "180") ? U8G2_R2 : U8G2_R0;
    uint8_t clk = pin("ekran_clk", 5), din = pin("ekran_din", 4), cs = pin("ekran_cs", 15), dc = pin("ekran_dc", 16), rst = pin("ekran_rst", 2);
    if (aoOptIs("ekran", "ssd1306"))                d = new U8G2_SSD1306_128X64_NONAME_F_HW_I2C(rot, U8X8_PIN_NONE);
    else if (aoOptIs("ekran", "ssd1306_128x32"))    d = new U8G2_SSD1306_128X32_UNIVISION_F_HW_I2C(rot, U8X8_PIN_NONE);
    else if (aoOptIs("ekran", "ssd1306_64x48"))     d = new U8G2_SSD1306_64X48_ER_F_HW_I2C(rot, U8X8_PIN_NONE);
    else if (aoOptIs("ekran", "ssd1306_72x40"))     d = new U8G2_SSD1306_72X40_ER_F_HW_I2C(rot, U8X8_PIN_NONE);
    else if (aoOptIs("ekran", "ssd1306_96x16"))     d = new U8G2_SSD1306_96X16_ER_F_HW_I2C(rot, U8X8_PIN_NONE);
    else if (aoOptIs("ekran", "pcd8544"))           { d = new U8G2_PCD8544_84X48_F_4W_SW_SPI(rot, clk, din, cs, dc, rst); spi = true; }
    else if (aoOptIs("ekran", "max7219_32x8"))      { d = new U8G2_MAX7219_32X8_F_4W_SW_SPI(rot, clk, din, cs, U8X8_PIN_NONE, U8X8_PIN_NONE); spi = true; }
    else if (aoOptIs("ekran", "max7219_8x8"))       { d = new U8G2_MAX7219_8X8_F_4W_SW_SPI(rot, clk, din, cs, U8X8_PIN_NONE, U8X8_PIN_NONE); spi = true; }
    else                                            d = new U8G2_SH1106_128X64_NONAME_F_HW_I2C(rot, U8X8_PIN_NONE);
    nokia = aoOptIs("ekran", "pcd8544");
    matris = aoOptIs("ekran", "max7219_32x8") || aoOptIs("ekran", "max7219_8x8");
    int b = aoOptInt("ekran_bl", -1);
    if (aoGoodPin(b)) { blPin = b; pinMode(blPin, OUTPUT); digitalWrite(blPin, LOW); }   // cogu Nokia modulunde LOW = isik acik
    const char* g = aoOpt("gorunum");
    gorunum = !strcmp(g, "buyuk") ? 1 : !strcmp(g, "detay") ? 2 : !strcmp(g, "grafik") ? 3 : !strcmp(g, "donen") ? 4 : !strcmp(g, "kayan") ? 5 : 0;
    d->begin();
    if (matris) d->setContrast(80);
    w = d->getDisplayWidth();
    h = d->getDisplayHeight();
    kayX = w;
    d->clearBuffer();
    return true;
  }
  bool i2c() const { return var && !spi; }

  // acilis ekrani
  void acilis() {
    if (!var) return;
    d->clearBuffer();
    if (h >= 48) {
      d->setFont(u8g2_font_helvB12_tr); const char* s = (w >= 100) ? "AKILLI EV" : "AKILLI";
      int cx = w / 2, ty = (w >= 100) ? 22 : 18;                   // ev simgesi: cati + govde + kapi
      d->drawTriangle(cx - 12, ty, cx, ty - 12, cx + 12, ty); d->drawFrame(cx - 8, ty, 17, 11); d->drawBox(cx - 2, ty + 5, 5, 6);
      d->drawStr((w - d->getStrWidth(s)) / 2, h - 8, s);
    }
    else yaziKayan("AKILLI EV", true);
    d->sendBuffer();
  }

  // ekrani tamamen kapat (pilli unite uykuya gecerken)
  void kapat() { if (!var || !d) return; d->setPowerSave(1); if (blPin >= 0) digitalWrite(blPin, HIGH); }

  // parlaklik azaltma (uyku): I2C OLED ve MAX7219 icin kontrast, Nokia icin arka isik
  void dim(bool k) {
    if (!var) return;
    if (blPin >= 0) digitalWrite(blPin, k ? HIGH : LOW);
    if (!nokia) d->setContrast(k ? (matris ? 0 : 20) : (matris ? 80 : 255));   // MAX7219: 0..255 -> parlaklik 0..15
  }

  // kac ms'de bir cizilmeli
  uint16_t aralik() const { return kayanMi() ? 70 : 300; }

  // grafik icin 5 dakikada bir cagrilir (kendi zaman sayacini tutar)
  void ornekle(bool taze, float t) {
    unsigned long n = millis();
    if (!taze || (sayi > 0 && n - sonOrnek < AO_EK_ORNEK_MS)) return;
    sonOrnek = n;
    gecmis[ix] = t; ix = (ix + 1) % AO_EK_N; if (sayi < AO_EK_N) sayi++;
  }

  // Sunucunun sakladigi son 8 saatlik gecmis ("20.1,20.3,,,21.0": bos = o sirada cihaz kapaliydi, en eski basta).
  // Yalnizca cihaz yeni acildiysa (kendi verisi yokken) uygulanir; eksik noktalar bos kalir.
  void gecmisYukle(const char* csv) {
    if (!var || grafikYok || sayi > 1 || !csv || !*csv) return;
    int n = 1;                                                 // alan sayisi
    for (const char* c = csv; *c; c++) if (*c == ',') n++;
    if (n > AO_EK_N) { csv += 0; }                             // fazlaysa en yeni AO_EK_N tanesini al
    int atla = n > AO_EK_N ? n - AO_EK_N : 0, bos = n < AO_EK_N ? AO_EK_N - n : 0, k = 0;
    for (int i = 0; i < bos; i++) gecmis[i] = NAN;
    const char* p = csv;
    while (k < n) {
      const char* e = strchr(p, ','); size_t l = e ? (size_t)(e - p) : strlen(p);
      if (k >= atla) gecmis[bos + k - atla] = l ? (float)atof(p) : NAN;
      k++; if (!e) break; p = e + 1;
    }
    ix = 0; sayi = AO_EK_N; sonOrnek = millis();
  }

  // kurulum modu: baglanilacak ag bilgisi
  void kurulum(bool wifiSorunu, const char* ap, const char* sifre) {
    if (!var) return;
    d->clearBuffer();
    if (h >= 48) {
      const AoFontSatiri& f = (w >= 100) ? AO_YAZI[2] : AO_YAZI[3];
      d->setFont(f.f);
      int pitch = f.h + (w >= 100 ? 2 : 1), y = f.h;
      char sat[6][30];
      snprintf(sat[0], 30, "%s", wifiSorunu ? "WIFI SORUNU" : "KURULUM MODU");
      snprintf(sat[1], 30, "Wi-Fi'a baglan:");
      snprintf(sat[2], 30, "%s", ap);
      snprintf(sat[3], 30, "Sifre: %s", sifre);
      if (w >= 100) { snprintf(sat[4], 30, "Sonra 192.168.4.1"); sat[5][0] = 0; }
      else { snprintf(sat[4], 30, "Sonra"); snprintf(sat[5], 30, "192.168.4.1"); }
      for (int i = 0; i < 6 && sat[i][0] && y <= h; i++, y += pitch) d->drawStr(0, y, sat[i]);
    } else {
      char m[100];
      snprintf(m, sizeof(m), "KURULUM  Wi-Fi: %s  Sifre: %s  Adres: 192.168.4.1", ap, sifre);
      yaziKayan(m, false);
    }
    d->sendBuffer();
  }

  // sunucuyla eslesme bekleniyor (Wi-Fi tamam, panelde "Eslestirmeyi ac" bekleniyor)
  void eslesme() {
    if (!var) return;
    d->clearBuffer();
    if (h >= 48) {
      const AoFontSatiri& f = (w >= 100) ? AO_YAZI[2] : AO_YAZI[3];
      d->setFont(f.f);
      int pitch = f.h + (w >= 100 ? 2 : 1), y = f.h;
      const char* sat[5] = {"ESLESME", "Panelde: Ayarlar >", "Cihaz eslestirme >", "Eslestirmeyi ac", ""};
      if (w < 100) { sat[1] = "Panelde"; sat[2] = "Eslestirmeyi"; sat[3] = "ac"; }
      for (int i = 0; i < 5 && sat[i][0] && y <= h; i++, y += pitch) d->drawStr(0, y, sat[i]);
    } else {
      yaziKayan("ESLESME BEKLIYOR  Panelde Ayarlar > Cihaz eslestirme > Eslestirmeyi ac", false);
    }
    d->sendBuffer();
  }

  // ana ekran
  void ciz(const AoEkranVeri& v) {
    if (!var) return;
    d->clearBuffer();
    int g = gorunum;
    if (g == 4) { g = donenSecim(); }
    kare++;
    if (w >= 100 && h >= 48 && g != 5) {            // 128x64 gibi genis ekranlar: ikonlu, yeni tasarim
      if (g == 1) genisBuyuk(v); else if (g == 2) genisDetay(v); else if (g == 3 && !grafikYok) genisGrafik(v); else genisKlasik(v);
    }
    else if (g == 5 || w < 16) kayan(v);
    else if (g == 1) buyuk(v);
    else if (g == 2 && h >= 48) detay(v);
    else if (g == 3 && h >= 32 && !grafikYok) grafik(v);
    else klasik(v);
    d->sendBuffer();
  }

 private:
  bool spi = false, nokia = false, matris = false;
  int8_t blPin = -1;
  uint8_t gorunum = 0;
  float gecmis[AO_EK_N];
  uint8_t sayi = 0, ix = 0;
  unsigned long sonOrnek = 0, donenMs = 0;
  uint8_t donenNo = 0;
  int kayX = 0;
  uint8_t kare = 0;
  char kayYazi[100] = "";

  static uint8_t pin(const char* k, int def) { int p = aoOptInt(k, def); return aoGoodPin(p) ? (uint8_t)p : U8X8_PIN_NONE; }
  bool kayanMi() const { return var && (gorunum == 5 || w < 16); }

  int donenSecim() {                    // 4 sn'de bir klasik -> detay -> grafik
    unsigned long n = millis();
    if (n - donenMs > 4000) { donenMs = n; donenNo = (donenNo + 1) % 3; }
    if (donenNo == 1 && h >= 48) return 2;
    if (donenNo == 2 && h >= 32 && !grafikYok) return 3;
    return 0;
  }

  // sicakligi (maxW x maxH) icine sigan en buyuk fontla basar; bitis x'ini dondurur, -1: sigmadi
  int sicaklikYaz(const char* s, int x, int y0, int maxW, int maxH, int* fh = nullptr, bool ortala = false) {
    for (auto& f : AO_RAKAM) {
      if (f.h > maxH) continue;
      d->setFont(f.f);
      int sw = d->getStrWidth(s);
      if (sw > maxW) continue;
      int yy = y0 + (maxH + f.h) / 2;               // dikey ortala (taban cizgisi)
      if (ortala) x += (maxW - sw) / 2;
      d->drawStr(x, yy, s);
      if (fh) *fh = f.h;
      return x + sw;
    }
    return -1;
  }
  void derece(int x, int y, int fh) { d->drawCircle(x + 2, y + 2, fh >= 24 ? 2 : 1); }
  static const AoFontSatiri& kucuk(int w) { return (w >= 100) ? AO_YAZI[2] : AO_YAZI[3]; }

  void ayYaz(const AoEkranVeri& v, char* tb, size_t n) { if (v.taze) snprintf(tb, n, "%.1f", v.t); else snprintf(tb, n, "--.-"); }
  const char* ag(const AoEkranVeri& v) const { return !v.wifi ? (w >= 120 ? "WIFI YOK" : "WIFI?") : !v.sunucu ? (w >= 120 ? "SUNUCU YOK" : "SRV?") : (w >= 120 ? "ONLINE" : "OK"); }
  const char* kombi(const AoEkranVeri& v) const {
    bool u = w >= 120;
    if (v.modKapali) return u ? "MOD:KAPALI" : "KAPALI";
    if (v.kombiBilinmez) return u ? "KOMBI:YOK" : "K:YOK";
    return v.kombiAcik ? (u ? "KOMBI:ACIK" : "K:ACIK") : (u ? "KOMBI:KAPALI" : "K:KAPALI");
  }

  // ---- gorunumler
  void klasik(const AoEkranVeri& v) {
    char tb[12], line[24]; ayYaz(v, tb, sizeof(tb));
    if (h >= 48) {                                   // 128x64, 84x48, 64x48
      const AoFontSatiri& sf = kucuk(w);
      d->setFont(sf.f);
      if (w >= 100) {
        if (!isnan(v.nem)) snprintf(line, sizeof(line), "NEM %%%d", (int)(v.nem + 0.5f)); else snprintf(line, sizeof(line), "%s", v.sensor);
        d->drawStr(0, sf.h - 1, line);
        const char* n = ag(v); d->drawStr(w - d->getStrWidth(n), sf.h - 1, n);
      } else if (w >= 70) {
        if (!isnan(v.nem)) snprintf(line, sizeof(line), "N%%%d", (int)(v.nem + 0.5f)); else line[0] = 0;
        d->drawStr(0, sf.h, line);
        const char* n = ag(v); d->drawStr(w - d->getStrWidth(n), sf.h, n);
      }
      int top = sf.h + 2, lineY = h - sf.h - 3, areaH = lineY - top - 1;
      if (v.taze) {
        int fh = 0, ex = sicaklikYaz(tb, (w >= 100 ? 4 : 2), top, w - (w >= 100 ? 26 : 10), areaH - 3, &fh);
        if (ex >= 0) { if (w >= 100) { int ty = top + (areaH - 3 - fh) / 2; derece(ex + 3, ty, fh); d->setFont(sf.f); d->drawStr(ex + 10, ty + 10, "C"); } else derece(ex + 1, top + (areaH - 3 - fh) / 2, fh); }
      } else { d->setFont(AO_YAZI[w >= 100 ? 1 : 2].f); d->drawStr(2, top + areaH / 2 + 6, "SENSOR YOK"); }
      d->drawHLine(0, lineY, w);
      d->setFont(sf.f);
      snprintf(line, sizeof(line), w >= 100 ? "H:%.1f" : "H%.1f", v.hedef);
      d->drawStr(0, h - 1, line);
      const char* k = kombi(v); d->drawStr(w - d->getStrWidth(k), h - 1, k);
    } else if (h >= 28) {                           // 128x32, 72x40
      const AoFontSatiri& sf = AO_YAZI[3];
      d->setFont(sf.f);
      if (w >= 100) {
        int fh = 0, ex = sicaklikYaz(tb, 2, 0, w - 46, h, &fh);
        if (ex >= 0) derece(ex + 1, (h - fh) / 2, fh);
        d->setFont(sf.f);
        int x = w - 42;
        snprintf(line, sizeof(line), "H%.1f", v.hedef); d->drawStr(x, 8, line);
        if (!isnan(v.nem)) { snprintf(line, sizeof(line), "N%%%d", (int)(v.nem + 0.5f)); d->drawStr(x, 18, line); }
        { const char* kk = v.modKapali ? "KAPALI" : v.kombiBilinmez ? "K:YOK" : v.kombiAcik ? "K:ACIK" : "K:KAPALI"; d->drawStr(x, 28, kk); }
      } else {
        int fh = 0, ex = sicaklikYaz(tb, 2, 0, w - 8, h - 10, &fh);
        if (ex >= 0) derece(ex + 1, (h - 10 - fh) / 2, fh);
        d->setFont(sf.f);
        snprintf(line, sizeof(line), "H%.1f %s", v.hedef, kombi(v)); d->drawStr(0, h - 1, line);
      }
    } else if (h >= 14) {                           // 96x16
      d->setFont(AO_YAZI[3].f);
      int fh = 0, ex = sicaklikYaz(tb, 0, 0, w - 36, h, &fh);
      (void)ex;
      d->setFont(AO_YAZI[3].f);
      snprintf(line, sizeof(line), "H%.1f", v.hedef); d->drawStr(w - 34, 7, line);
      d->drawStr(w - 34, 15, kombi(v));
    } else {                                        // 32x8 matris
      d->setFont(u8g2_font_5x7_tn);
      d->drawStr((w - d->getStrWidth(tb)) / 2, 7, tb);
      if (!v.modKapali && !v.kombiBilinmez && v.kombiAcik) d->drawPixel(w - 1, 0);
    }
  }

  void buyuk(const AoEkranVeri& v) {
    char tb[12]; ayYaz(v, tb, sizeof(tb));
    int rez = (h >= 24 && w >= 60) ? 8 : 0;
    int fh = 0, ex = sicaklikYaz(tb, 0, 0, w - rez, h, &fh, true);
    (void)ex;
    if (rez && v.taze && ex >= 0) derece(ex + 1, (h - fh) / 2, fh);
    if (!v.modKapali && !v.kombiBilinmez && v.kombiAcik) d->drawDisc(w - 3, h - 3, h >= 24 ? 2 : 0);
  }

  void detay(const AoEkranVeri& v) {
    char tb[12], line[28]; ayYaz(v, tb, sizeof(tb));
    const AoFontSatiri& sf = kucuk(w);
    int tH = (h >= 64) ? 24 : 16;
    int fh = 0, ex = sicaklikYaz(tb, 2, 0, w - 10, tH, &fh);
    if (ex >= 0) derece(ex + 1, (tH - fh) / 2, fh);
    d->setFont(sf.f);
    int pitch = sf.h + 2, y = tH + sf.h + 1, k = 0;
    const char* satirlar[4]; char s0[24], s1[24], s2[24], s3[24];
    snprintf(s0, 24, !isnan(v.nem) ? "Nem   %%%d" : "Nem   --", (int)(v.nem + 0.5f));
    snprintf(s1, 24, "Hedef %.1f", v.hedef);
    snprintf(s2, 24, "Kombi %s", v.modKapali ? "KAPALI" : v.kombiBilinmez ? "YOK" : v.kombiAcik ? "ACIK" : "KAPALI");
    snprintf(s3, 24, "Ag    %s", !v.wifi ? "WIFI YOK" : !v.sunucu ? "SUNUCU YOK" : "ONLINE");
    satirlar[0] = s0; satirlar[1] = s1; satirlar[2] = s2; satirlar[3] = s3;
    (void)line;
    for (; k < 4 && y <= h; k++, y += pitch) d->drawStr(0, y, satirlar[k]);
  }

  void grafik(const AoEkranVeri& v) {
    char tb[12], line[16]; ayYaz(v, tb, sizeof(tb));
    const AoFontSatiri& sf = (h >= 48 && w >= 100) ? AO_YAZI[2] : AO_YAZI[3];
    d->setFont(sf.f);
    snprintf(line, sizeof(line), "%s C", tb);
    d->drawStr(0, sf.h - 1, line);
    snprintf(line, sizeof(line), "H%.1f", v.hedef);
    d->drawStr(w - d->getStrWidth(line), sf.h - 1, line);
    int y0 = sf.h + 2, y1 = h - 1, gh = y1 - y0;
    if (gh < 8) return;
    d->drawFrame(0, y0, w, gh + 1);
    int gecerli = 0;
    for (uint8_t i = 0; i < sayi; i++) if (!isnan(gecmis[i])) gecerli++;
    if (gecerli < 2) { d->setFont(AO_YAZI[3].f); d->drawStr(3, y0 + gh / 2 + 3, "veri toplaniyor"); return; }
    float mn = 1000, mx = -1000;
    for (uint8_t i = 0; i < sayi; i++) { float t = gecmis[i]; if (isnan(t)) continue; if (t < mn) mn = t; if (t > mx) mx = t; }
    if (v.hedef < mn) mn = v.hedef;
    if (v.hedef > mx) mx = v.hedef;
    if (mx - mn < 2.0f) { float o = (2.0f - (mx - mn)) / 2; mn -= o; mx += o; }
    int px = -1, py = -1;
    for (uint8_t i = 0; i < sayi; i++) {
      uint8_t k = (sayi < AO_EK_N) ? i : (ix + i) % AO_EK_N;
      int x = 1 + (int)((long)i * (w - 3) / (sayi - 1 > 0 ? sayi - 1 : 1));
      if (isnan(gecmis[k])) { px = -1; continue; }              // bos: cizgi kopar (cihaz kapaliydi)
      int y = y1 - 1 - (int)((gecmis[k] - mn) * (gh - 3) / (mx - mn));
      if (px >= 0) d->drawLine(px, py, x, y); else d->drawPixel(x, y);
      px = x; py = y;
    }
    int hy = y1 - 1 - (int)((v.hedef - mn) * (gh - 3) / (mx - mn));
    for (int x = 2; x < w - 2; x += 4) d->drawPixel(x, hy);       // kesikli hedef cizgisi
  }

  // ================= genis ekranlar (128x64): ikonlu gorunumler =================
  void ikonSu(int x, int y) { d->drawTriangle(x + 3, y, x, y + 5, x + 6, y + 5); d->drawDisc(x + 3, y + 6, 3); }      // damla 7x10
  void ikonHedef(int x, int y) {                                                                                      // nisan 11x11
    d->drawCircle(x + 4, y + 4, 4); d->drawPixel(x + 4, y + 4);
    d->drawHLine(x - 1, y + 4, 3); d->drawHLine(x + 7, y + 4, 3); d->drawVLine(x + 4, y - 1, 3); d->drawVLine(x + 4, y + 7, 3);
  }
  void ikonAlev(int x, int y, bool acik) {                                                                            // alev 9x12: yanarken dolu ve titrek, sonukken ana hat
    static const char* const R[12] = {"....#....", "...##....", "..###..#.", "..####.##", ".#####.##", ".########",
                                      ".########", ".########", "..#######", "..#######", "...#####.", "....###.."};
    int sal = acik ? (kare / 2) % 2 : 0;
    for (int r = 0; r < 12; r++) for (int c = 0; c < 9; c++) {
      if (R[r][c] != '#') continue;
      bool kenar = !acik && ((c == 0 || R[r][c - 1] != '#') || (c == 8 || R[r][c + 1] != '#') || (r == 0 || R[r - 1][c] != '#') || (r == 11 || R[r + 1][c] != '#'));
      if (acik || kenar) d->drawPixel(x + c + ((sal && r < 3) ? (r == 0 ? -1 : 0) : 0), y + r);
    }
    if (acik) { d->setDrawColor(0); d->drawVLine(x + 4, y + 8, 3); d->drawPixel(x + 4, y + 7); d->setDrawColor(1); }
  }
  void ikonAg(int xr, int y, const AoEkranVeri& v) {                                                                  // dort cubuk, sag hizali
    int lvl = !v.wifi ? 0 : !v.sunucu ? 2 : 4, x = xr - 11;
    for (int i = 0; i < 4; i++) { int bh = 2 + 2 * i; if (i < lvl) d->drawBox(x + 3 * i, y + 9 - bh, 2, bh); else d->drawHLine(x + 3 * i, y + 8, 2); }
  }
  // ust serit: solda nem (yoksa sensor adi), sagda ag cubuklari; sorun varsa tersli uyari kutusu
  void ustSerit(const AoEkranVeri& v) {
    d->setFont(AO_YAZI[2].f);
    char s[16];
    if (!isnan(v.nem)) { ikonSu(0, 0); snprintf(s, sizeof(s), "%d%%", (int)(v.nem + 0.5f)); d->drawStr(10, 9, s); }
    else d->drawStr(0, 9, v.sensor);
    ikonAg(w - 1, 0, v);
    if (!v.wifi || !v.sunucu) {
      const char* m = !v.wifi ? "WIFI YOK" : "SUNUCU YOK";
      int tw = d->getStrWidth(m), x = w - 15 - tw - 5;
      bool ters = !v.wifi || ((kare / 3) % 2 == 0);
      if (ters) { d->drawBox(x, 0, tw + 5, 10); d->setDrawColor(0); d->drawStr(x + 3, 9, m); d->setDrawColor(1); }
      else d->drawStr(x + 3, 9, m);
    }
  }
  // konfor cetveli: orta cizgi hedef, isaretci sicakligin hedefe gore (+-3 derece) konumu
  void konfor(const AoEkranVeri& v, int y) {
    int x0 = 4, x1 = w - 5, cx = (x0 + x1) / 2;
    d->drawHLine(x0, y + 3, x1 - x0 + 1);
    for (int i = -3; i <= 3; i++) { int tx = cx + i * (x1 - cx) / 3; if (i == 0) d->drawVLine(tx, y, 7); else d->drawVLine(tx, y + 2, 3); }
    if (!v.taze) return;
    float dl = v.t - v.hedef; if (dl < -3) dl = -3; if (dl > 3) dl = 3;
    int mx = cx + (int)(dl * (x1 - cx) / 3);
    d->setDrawColor(0); d->drawBox(mx - 5, y - 1, 11, 9); d->setDrawColor(1);
    d->drawTriangle(mx - 4, y + 3, mx, y - 1, mx + 4, y + 3); d->drawTriangle(mx - 4, y + 3, mx, y + 7, mx + 4, y + 3);
  }
  const char* kombiKisa(const AoEkranVeri& v) const { return v.modKapali ? "KAPALI" : v.kombiBilinmez ? "YOK" : v.kombiAcik ? "ACIK" : "KAPALI"; }
  bool alevAcik(const AoEkranVeri& v) const { return !v.modKapali && !v.kombiBilinmez && v.kombiAcik; }
  void hedefYaz(const AoEkranVeri& v, char* s, size_t n) { if (v.modKapali) snprintf(s, n, "--.-"); else snprintf(s, n, "%.1f", v.hedef); }

  void genisKlasik(const AoEkranVeri& v) {
    char tb[12], s[12]; ayYaz(v, tb, sizeof(tb));
    int x0 = w - 46;                                  // sag sutun
    ustSerit(v);
    if (v.taze) {
      int fh = 0, ex = sicaklikYaz(tb, 2, 12, x0 - 14, 40, &fh);
      if (ex >= 0) derece(ex + 2, 12 + (40 - fh) / 2, fh);
    } else { d->setFont(AO_YAZI[1].f); d->drawStr(8, 38, "SENSOR YOK"); }
    d->drawVLine(x0 - 3, 14, 38);
    d->setFont(AO_YAZI[2].f);
    ikonHedef(x0 + 1, 16); hedefYaz(v, s, sizeof(s)); d->drawStr(x0 + 14, 25, s);   // 6x10: 4 hane = 24 px
    ikonAlev(x0 + 1, 36, alevAcik(v));
    d->setFont(AO_YAZI[3].f); d->drawStr(x0 + 13, 47, kombiKisa(v));
    konfor(v, 55);
  }

  void genisBuyuk(const AoEkranVeri& v) {
    char tb[12]; ayYaz(v, tb, sizeof(tb));
    ustSerit(v);
    if (v.taze) {
      int fh = 0, ex = sicaklikYaz(tb, 0, 12, w - 14, 40, &fh, true);
      if (ex >= 0) derece(ex + 2, 12 + (40 - fh) / 2, fh);
    } else { d->setFont(AO_YAZI[0].f); d->drawStr((w - d->getStrWidth("SENSOR YOK")) / 2, 40, "SENSOR YOK"); }
    if (alevAcik(v)) ikonAlev(1, 30, true);
    konfor(v, 55);
  }

  // son 30 dakikadaki egilim: 1 yukseliyor, -1 dusuyor, 0 sabit
  int egilim(const AoEkranVeri& v) {
    if (!v.taze || sayi < 2) return 0;
    uint8_t son = (sayi < AO_EK_N) ? sayi - 1 : (ix + AO_EK_N - 1) % AO_EK_N;
    for (int geri = 6; geri >= 2; geri--) {
      if (geri >= sayi) continue;
      uint8_t k = (son + AO_EK_N - geri) % AO_EK_N;
      if (isnan(gecmis[k])) continue;
      float df = v.t - gecmis[k];
      return df > 0.25f ? 1 : df < -0.25f ? -1 : 0;
    }
    return 0;
  }

  void genisDetay(const AoEkranVeri& v) {
    char tb[12], s[16]; ayYaz(v, tb, sizeof(tb));
    if (v.taze) {
      int fh = 0, ex = sicaklikYaz(tb, 3, 0, 64, 30, &fh);
      if (ex >= 0) {
        derece(ex + 2, (30 - fh) / 2, fh);
        int e = egilim(v), ax = ex + 12, ay = 15;                      // egilim oku
        if (e > 0) d->drawTriangle(ax, ay + 6, ax + 4, ay, ax + 8, ay + 6);
        else if (e < 0) d->drawTriangle(ax, ay, ax + 4, ay + 6, ax + 8, ay);
      }
    } else { d->setFont(AO_YAZI[1].f); d->drawStr(3, 20, "SENSOR YOK"); }
    ikonAg(w - 1, 1, v);
    if (!v.wifi || !v.sunucu) { d->setFont(AO_YAZI[3].f); const char* m = !v.wifi ? "WIFI YOK" : "SUNUCU YOK"; d->drawStr(w - 15 - d->getStrWidth(m), 7, m); }
    d->setFont(AO_YAZI[3].f); d->drawStr(w - d->getStrWidth(v.sensor) - 1, 28, v.sensor);
    // alt: uc kutucuk
    int ty = 35, th = 28, gen[3] = {34, 40, w - 2 - 34 - 40 - 4}, x = 1;
    for (int i = 0; i < 3; i++) {
      int tw = gen[i]; if (i) x += gen[i - 1] + 2;
      d->drawRFrame(x, ty, tw, th, 3);
      d->setFont(AO_YAZI[4].f);
      const char* lb = i == 0 ? "NEM" : i == 1 ? "HEDEF" : "KOMBI";
      d->drawStr(x + (tw - d->getStrWidth(lb)) / 2, ty + 9, lb);
      if (i == 0) { if (isnan(v.nem)) snprintf(s, sizeof(s), "--"); else snprintf(s, sizeof(s), "%%%d", (int)(v.nem + 0.5f)); }
      else if (i == 1) hedefYaz(v, s, sizeof(s));
      if (i < 2) { d->setFont(u8g2_font_helvB10_tr); d->drawStr(x + (tw - d->getStrWidth(s)) / 2, ty + 23, s); }
      else { ikonAlev(x + 4, ty + 12, alevAcik(v)); d->setFont(AO_YAZI[3].f); d->drawStr(x + 16, ty + 22, kombiKisa(v)); }
    }
  }

  void genisGrafik(const AoEkranVeri& v) {
    char tb[12], s[12]; ayYaz(v, tb, sizeof(tb));
    d->setFont(u8g2_font_helvB12_tr);
    d->drawStr(0, 12, tb);
    int tx = d->getStrWidth(tb);
    if (v.taze) derece(tx + 2, 1, 16);
    int e = egilim(v), ax = tx + 9;
    if (e > 0) d->drawTriangle(ax, 10, ax + 3, 4, ax + 6, 10); else if (e < 0) d->drawTriangle(ax, 4, ax + 3, 10, ax + 6, 4);
    d->setFont(AO_YAZI[2].f);
    hedefYaz(v, s, sizeof(s));
    int hw = d->getStrWidth(s), hx = w - 13 - hw - 16;
    ikonHedef(hx + 1, 2); d->drawStr(hx + 14, 9, s);
    ikonAg(w - 1, 1, v);
    if (alevAcik(v)) ikonAlev(hx - 12, 0, true);
    const int gx = 16, gy = 17, gb = h - 5, gh = gb - gy;           // cizim alani
    d->drawVLine(gx - 2, gy, gh + 3); d->drawHLine(gx - 2, gb + 2, w - gx + 2);
    int gecerli = 0;
    for (uint8_t i = 0; i < sayi; i++) if (!isnan(gecmis[i])) gecerli++;
    if (gecerli < 2) { d->setFont(AO_YAZI[3].f); d->drawStr(gx + 6, gy + gh / 2, "veri toplaniyor"); return; }
    float mn = 1000, mx = -1000;
    for (uint8_t i = 0; i < sayi; i++) { float t = gecmis[i]; if (isnan(t)) continue; if (t < mn) mn = t; if (t > mx) mx = t; }
    if (!v.modKapali) { if (v.hedef < mn) mn = v.hedef; if (v.hedef > mx) mx = v.hedef; }
    if (mx - mn < 2.0f) { float o = (2.0f - (mx - mn)) / 2; mn -= o; mx += o; }
    d->setFont(AO_YAZI[4].f);
    snprintf(s, sizeof(s), "%d", (int)(mx + 0.5f)); d->drawStr(gx - 4 - d->getStrWidth(s), gy + 6, s);
    snprintf(s, sizeof(s), "%d", (int)(mn + 0.5f)); d->drawStr(gx - 4 - d->getStrWidth(s), gb + 1, s);
    int gw = w - gx - 3, px = -1, py = -1, lx = -1, ly = -1;
    for (uint8_t i = 0; i < sayi; i++) {
      uint8_t k = (sayi < AO_EK_N) ? i : (ix + i) % AO_EK_N;
      int x = gx + (int)((long)(AO_EK_N - sayi + i) * (gw - 1) / (AO_EK_N - 1));     // en yeni her zaman sagda
      if (isnan(gecmis[k])) { px = -1; continue; }
      int y = gb - (int)((gecmis[k] - mn) * (gh - 2) / (mx - mn));
      if (!(x & 1)) for (int yy = y + 3; yy <= gb; yy += 3) d->drawPixel(x, yy);   // seyrek dolgu
      if (px >= 0) d->drawLine(px, py, x, y); else d->drawPixel(x, y);
      px = x; py = y; lx = x; ly = y;
    }
    for (int i = 1; i < 4; i++) { int x = gx + gw - 1 - i * 24 * (gw - 1) / (AO_EK_N - 1); if (x > gx) d->drawVLine(x, gb + 2, 2); }   // her 2 saatte bir isaret
    if (!v.modKapali) { int hy = gb - (int)((v.hedef - mn) * (gh - 2) / (mx - mn)); for (int x = gx; x < w - 2; x += 5) d->drawHLine(x, hy, 2); }
    if (lx >= 0) { d->setDrawColor(0); d->drawDisc(lx, ly, 3); d->setDrawColor(1); d->drawCircle(lx, ly, 3); d->drawDisc(lx, ly, 1); }
  }

  void yaziKayan(const char* s, bool sifirla) { if (sifirla) kayX = w; yaziKayanSabit(s); }

  void kayan(const AoEkranVeri& v) {
    char m[100];
    if (!v.taze) snprintf(m, sizeof(m), "SENSOR YOK");
    else {
      int n = snprintf(m, sizeof(m), "%.1fC", v.t);
      if (!isnan(v.nem)) n += snprintf(m + n, sizeof(m) - n, "  N%%%d", (int)(v.nem + 0.5f));
      n += snprintf(m + n, sizeof(m) - n, "  H%.1f", v.hedef);
      snprintf(m + n, sizeof(m) - n, "  %s", v.modKapali ? "KAPALI" : v.kombiBilinmez ? "K:YOK" : v.kombiAcik ? "K:ACIK" : "K:KAPALI");
    }
    yaziKayanSabit(m);
  }
  // kayan metin: icerik guncellenirken konumu korur
  void yaziKayanSabit(const char* s) {
    const AoFontSatiri* f = &AO_YAZI[4];
    for (auto& c : AO_YAZI) if (c.h <= h && c.h >= (h >= 16 ? 10 : 7)) { f = &c; break; }
    strncpy(kayYazi, s, sizeof(kayYazi) - 1); kayYazi[sizeof(kayYazi) - 1] = 0;
    d->setFont(f->f);
    int tw = d->getStrWidth(kayYazi);
    d->drawStr(kayX, (h + f->h) / 2 - (h <= 8 ? 0 : 1), kayYazi);
    kayX -= 1;
    if (kayX < -tw) kayX = w;
  }
};
