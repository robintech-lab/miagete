/* =====================================================================
 * ミアゲテ  db.js — ブラウザ内 SQLite（sql.js asm 版）と保存処理
 *
 *  - 起動時：IndexedDB（DB名 miagete_db）から .db を読込。無ければ 01→02 を実行して保存
 *  - COMMIT 後：db.export() を IndexedDB に保存（repo.js の tx から呼ばれる）
 *  - .db のエクスポート／インポート、初期データ復元
 *  - SHA-256（crypto.subtle が使えない環境では純JS実装にフォールバック）
 *
 *  業務SQL は repo.js にだけ置く。ここにあるのは DB 基盤用の最小限の SQL のみ。
 *  file:// で動かすため、ES Module・fetch・wasm は使わない。
 * ===================================================================== */
(function () {
  'use strict';

  var IDB_NAME = 'miagete_db';
  var IDB_STORE = 'sqlite';
  var IDB_KEY = 'main';

  var SQL = null;        // initSqlJs() の結果
  var db = null;         // 現在の SQL.Database
  var rev = 0;           // 読み込んだ／保存した版の番号（他タブの保存を検知する）

  var M = {
    storageMode: 'memory',   // 'indexeddb' | 'memory'（IndexedDB が使えない環境）
    loadedFrom: null,        // 'indexeddb' | 'init'
    warning: null            // 画面に出す注意（保存できない等）
  };

  // ------------------------------------------------------------ IndexedDB
  var idb = null;

  function idbOpen() {
    return new Promise(function (resolve, reject) {
      var req;
      try {
        if (!window.indexedDB) { reject(new Error('IndexedDB がありません')); return; }
        req = window.indexedDB.open(IDB_NAME, 1);
      } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () { req.result.createObjectStore(IDB_STORE); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () { reject(new Error('IndexedDB が他のタブでブロックされています')); };
    });
  }

  function idbGet() {
    return new Promise(function (resolve, reject) {
      var req = idb.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function idbPut(record) {
    return new Promise(function (resolve, reject) {
      var tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record, IDB_KEY);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error('保存が中断されました')); };
    });
  }

  // ------------------------------------------------------------ DB の版（仮決め A15）
  /**
   * 01_ddl＋02_dml_init の内容から計算した版番号（FNV-1a、31ビットの正の整数）。
   * 初期データ作成時に PRAGMA user_version（.db ファイルの中に保存される）へ書き込み、
   * 起動時・インポート時に一致を確認する。SQL を変えると版番号が変わる。
   */
  function schemaVersion() {
    var text = window.SQL_DDL + '\n' + window.SQL_DML_INIT;
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 1) || 1;   // 0 は「版の記録なし」と区別するため使わない
  }
  var SCHEMA_VERSION = null;

  /** 版が違う .db を開こうとしたときの例外 */
  function SchemaError(message) {
    this.name = 'SchemaError';
    this.message = message;
  }
  SchemaError.prototype = Object.create(Error.prototype);

  // ------------------------------------------------------------ DB の生成・差し替え
  /** 接続ごとの設定。PRAGMA は .db に保存されず、export() でも接続が開き直されるため毎回設定する */
  function applyPragmas(d) {
    d.run('PRAGMA foreign_keys = ON');
  }

  function createInitialDb() {
    var d = new SQL.Database();
    d.exec(window.SQL_DDL);
    d.exec(window.SQL_DML_INIT);
    d.run('PRAGMA user_version = ' + SCHEMA_VERSION);
    applyPragmas(d);
    return d;
  }

  /** .db のバイト列を開き、ミアゲテのDBで版が一致するか確認する。違えば例外 */
  function openBytes(bytes) {
    var d, ver;
    try {
      d = new SQL.Database(bytes);
      var r = d.exec("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('t_contract','m_setting','t_store')");
      if (!r.length || r[0].values[0][0] !== 3) throw new Error('必要なテーブルがありません');
      ver = d.exec('PRAGMA user_version')[0].values[0][0];
    } catch (e) {
      if (d) d.close();
      throw new Error('ミアゲテのデータファイルではありません（' + e.message + '）');
    }
    if (ver !== SCHEMA_VERSION) {
      d.close();
      throw new SchemaError('このデータファイルは別の版のミアゲテで作成されたため、取り込めません');
    }
    applyPragmas(d);
    return d;
  }

  function replaceDb(d) {
    if (db) db.close();
    db = d;
  }

  // ------------------------------------------------------------ 公開API
  /** 起動処理。sql.js を初期化し、IndexedDB から読込（無ければ初期データを作成して保存） */
  M.open = function () {
    if (typeof window.initSqlJs !== 'function') {
      return Promise.reject(new Error('lib/sql-asm.js が読み込まれていません'));
    }
    return window.initSqlJs().then(function (S) {
      SQL = S;
      SCHEMA_VERSION = schemaVersion();
      M.schemaVersion = SCHEMA_VERSION;
      return idbOpen().then(function (handle) {
        idb = handle;
        M.storageMode = 'indexeddb';
        return idbGet();
      }, function (e) {
        // IndexedDB が使えない環境：メモリだけで動かす（再読込でデータは消える）
        M.storageMode = 'memory';
        M.warning = 'この環境ではデータを保存できません。ブラウザを閉じると入力内容は消えます。';
        if (window.console) console.warn('IndexedDB を使えません:', e);
        return null;
      });
    }).then(function (record) {
      if (record && record.bytes) {
        try {
          replaceDb(openBytes(new Uint8Array(record.bytes)));
          rev = record.rev || 0;
          M.loadedFrom = 'indexeddb';
          return;
        } catch (e) {
          if (e instanceof SchemaError) {
            // 以前の版で保存されたデータ：表やマスタが合わないため初期データで作り直す
            M.warning = 'システムが更新されたため、データを初期状態に戻しました。';
          } else {
            // 保存データが壊れている：初期データで作り直す
            M.warning = '保存データを読み込めなかったため、初期データで起動しました。';
            if (window.console) console.warn(e);
          }
        }
      }
      replaceDb(createInitialDb());
      M.loadedFrom = 'init';
      return M.save();
    });
  };

  /** 現在のDBを IndexedDB に保存する（COMMIT 後に呼ぶ。トランザクション中は呼ばない） */
  M.save = function () {
    var bytes = db.export();
    applyPragmas(db);   // export() で接続が開き直されるので設定し直す
    if (M.storageMode !== 'indexeddb') return Promise.resolve();
    return idbGet().then(function (cur) {
      rev = Math.max(rev, cur && cur.rev || 0) + 1;
      return idbPut({ bytes: bytes, rev: rev, savedAt: new Date().toISOString() });
    });
  };

  /**
   * 他のタブが新しい版を保存していれば読み直す（書込みトランザクションの直前に repo.js が呼ぶ）。
   * 2つのタブで同じ契約を変更したとき、後の方が最新の version を見て楽観ロックで競合になる。
   */
  M.refreshIfStale = function () {
    if (M.storageMode !== 'indexeddb') return Promise.resolve(false);
    return idbGet().then(function (cur) {
      if (!cur || !cur.bytes || (cur.rev || 0) <= rev) return false;
      replaceDb(openBytes(new Uint8Array(cur.bytes)));
      rev = cur.rev;
      return true;
    });
  };

  /** SQL を実行する（DB基盤・テスト用。業務SQLは repo.js から実行すること） */
  M.exec = function (sql, params) {
    db.run(sql, params || {});
  };

  /** SELECT の結果を [{列名: 値}] で返す */
  M.query = function (sql, params) {
    var st = db.prepare(sql);
    var rows = [];
    try {
      if (params) st.bind(params);
      while (st.step()) rows.push(st.getAsObject());
    } finally {
      st.free();
    }
    return rows;
  };

  /** SELECT の先頭行・先頭列の値 */
  M.scalar = function (sql, params) {
    var st = db.prepare(sql);
    try {
      if (params) st.bind(params);
      return st.step() ? st.get()[0] : null;
    } finally {
      st.free();
    }
  };

  /** 直前の文で変更された行数・最後に INSERT した行のID */
  M.changes = function () { return db.getRowsModified(); };
  M.lastInsertId = function () { return M.scalar('SELECT last_insert_rowid()'); };

  /** .db のバイト列（Uint8Array） */
  M.exportBytes = function () {
    var bytes = db.export();
    applyPragmas(db);
    return bytes;
  };

  /** .db のバイト列で置き換えて保存する。ミアゲテのDBでなければ例外（現在のデータはそのまま） */
  M.importBytes = function (bytes) {
    var d;
    try {
      d = openBytes(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
    } catch (e) {
      return Promise.reject(e);
    }
    replaceDb(d);
    return M.save();
  };

  /** 初期データ（01→02 を実行した状態）に戻して保存する */
  M.resetToInitial = function () {
    replaceDb(createInitialDb());
    return M.save();
  };

  /** .db ファイルとしてダウンロードさせる（ファイル名：miagete_YYYYMMDD_HHMM.db） */
  M.exportFile = function () {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    var name = 'miagete_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      '_' + p(d.getHours()) + p(d.getMinutes()) + '.db';
    var url = URL.createObjectURL(new Blob([M.exportBytes()], { type: 'application/x-sqlite3' }));
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return name;
  };

  /** <input type=file> で選んだ .db を取り込む */
  M.importFile = function (file) {
    return file.arrayBuffer().then(function (buf) { return M.importBytes(new Uint8Array(buf)); });
  };

  // ------------------------------------------------------------ SHA-256
  function toHex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return s;
  }

  /** 純JS の SHA-256（UTF-8）。crypto.subtle が使えない環境用 */
  M.sha256Pure = function (text) {
    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var msg = new TextEncoder().encode(text);
    var bitLen = msg.length * 8;
    var total = ((msg.length + 9 + 63) >> 6) << 6;   // 末尾の 0x80 と長さ8バイトを含めて64の倍数
    var buf = new Uint8Array(total);
    buf.set(msg);
    buf[msg.length] = 0x80;
    var hi = Math.floor(bitLen / 0x100000000), lo = bitLen >>> 0;
    buf[total - 8] = hi >>> 24; buf[total - 7] = hi >>> 16; buf[total - 6] = hi >>> 8; buf[total - 5] = hi;
    buf[total - 4] = lo >>> 24; buf[total - 3] = lo >>> 16; buf[total - 2] = lo >>> 8; buf[total - 1] = lo;

    var W = new Array(64);
    var rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };
    for (var off = 0; off < total; off += 64) {
      for (var t = 0; t < 16; t++) {
        var j = off + t * 4;
        W[t] = (buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3];
      }
      for (t = 16; t < 64; t++) {
        var s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        var s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[t] + W[t]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = new Uint8Array(32);
    for (var i = 0; i < 8; i++) {
      out[i * 4] = H[i] >>> 24; out[i * 4 + 1] = H[i] >>> 16; out[i * 4 + 2] = H[i] >>> 8; out[i * 4 + 3] = H[i];
    }
    return toHex(out);
  };

  /** SHA-256 の16進文字列（Promise）。crypto.subtle が無い・失敗する環境では純JS実装を使う */
  M.sha256 = function (text) {
    var subtle = window.crypto && window.crypto.subtle;
    if (!subtle) return Promise.resolve(M.sha256Pure(text));
    return subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      return toHex(new Uint8Array(buf));
    }, function () {
      return M.sha256Pure(text);
    });
  };

  window.MiageteDB = M;
})();
