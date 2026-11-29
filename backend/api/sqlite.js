'use strict';
/*
  SQLite surucusu secici.
  - Once better-sqlite3 (Docker'da kurulur, hizlidir).
  - O yoksa veya derlenmemisse Node'un yerlesik "node:sqlite" modulu (Node 22.5+). Derleme gerektirmez,
    Termux (Android) gibi ortamlarda bu kullanilir.
  Ikisi de server.js'in kullandigi ayni kucuk arayuzu sunar: pragma, exec, prepare(run/get/all), transaction, close.
*/
function fromNodeSqlite() {
  let DatabaseSync;
  try {
    ({ DatabaseSync } = require('node:sqlite'));
  } catch (e) {
    console.error('SQLite surucusu bulunamadi: better-sqlite3 kurulu degil ve Node surumu node:sqlite desteklemiyor.');
    console.error('Node 22.5 veya daha yeni gerekir (node -v ile bak).');
    process.exit(1);
  }
  return class NodeSqliteDb {
    constructor(file) { this.d = new DatabaseSync(file); }
    pragma(s) { this.d.exec('PRAGMA ' + s); }
    exec(sql) { this.d.exec(sql); }
    prepare(sql) {
      const st = this.d.prepare(sql);
      return {
        run: (...a) => st.run(...a),
        get: (...a) => st.get(...a),
        all: (...a) => st.all(...a),
      };
    }
    transaction(fn) {
      return (...a) => {
        this.d.exec('BEGIN');
        try { const r = fn(...a); this.d.exec('COMMIT'); return r; }
        catch (e) { try { this.d.exec('ROLLBACK'); } catch (_) { /* yoksay */ } throw e; }
      };
    }
    close() { this.d.close(); }
  };
}

let Database;
if (process.env.FORCE_NODE_SQLITE === '1') {
  Database = fromNodeSqlite();
} else {
  try { Database = require('better-sqlite3'); }
  catch (e) { Database = fromNodeSqlite(); }
}
module.exports = Database;
