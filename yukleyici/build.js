// Tek dosyalik yukleyici uretir: ../frontend/yukleyici.html  (kutuphane + .bin dosyalari icinde, internet gerekmez)
//   cd yukleyici && npm install && node build.js
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

(async () => {
  const binDir = path.join(__dirname, '..', 'firmware', 'bin');
  const man = JSON.parse(fs.readFileSync(path.join(binDir, 'manifest.json'), 'utf8'));
  const fw = {};
  for (const [k, m] of Object.entries(man)) {
    if (/_12$/.test(k) && k !== 'temel_12') continue; // kablosuzla gelen 4 MB rol yazilimlari yukleyiciye gomulmez
    const bin = fs.readFileSync(path.join(binDir, m.file));
    fw[k] = { version: m.version, label: m.label, size: bin.length, b64: bin.toString('base64') };
  }
  const out = await esbuild.build({
    entryPoints: [path.join(__dirname, 'src', 'app.js')], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020', legalComments: 'none',
  });
  const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const data = 'window.__YK=' + JSON.stringify({ fw, build: new Date().toISOString().slice(0, 10) }) + ';';
  let html = fs.readFileSync(path.join(__dirname, 'src', 'sablon.html'), 'utf8');
  html = html.split('/*__VERI__*/').join(data).split('/*__PAKET__*/').join(js);
  const dest = path.join(__dirname, '..', 'frontend', 'yukleyici.html');
  fs.writeFileSync(dest, html);
  console.log('yazildi:', dest, (html.length / 1024).toFixed(0) + ' KB', Object.entries(fw).map(([k, v]) => `${k} v${v.version}`).join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
