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
    if (h >= 48) { d->setFont(u8g2_font_helvB12_tr); const char* s = (w >= 100) ? "AKILLI EV" : "AKILLI"; d->drawStr((w - d->getStrWidth(s)) / 2, h / 2 + 5, s); }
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
    if (g == 5 || w < 16) kayan(v);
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
