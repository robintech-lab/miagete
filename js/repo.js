/* =====================================================================
 * ミアゲテ  repo.js — データアクセス層（処理ID → 業務SQL）
 *
 *  業務SQL の正本は sql/03_dml_business.sql。build_sql.py が処理ID単位に分割して
 *  window.SQL_BUSINESS（sql/03_dml_business.js）に入れる。
 *  SQL_BUSINESS を参照するのはこのファイルだけ。画面コード（app.js など）には SQL を書かず、
 *  ここの処理ID別の関数を呼ぶ（設計書 第8.3節）。
 *
 *  - 登録・変更は tx() で1トランザクション。COMMIT 後に IndexedDB へ保存する
 *  - 機種変更・オプション変更の UPDATE は runOptimistic()。更新0件なら ConflictError
 * ===================================================================== */
(function () {
  'use strict';

  var DB = window.MiageteDB;
  var inTx = false;

  /** 楽観ロックの競合（他の端末で先に更新された） */
  function ConflictError(message) {
    this.name = 'ConflictError';
    this.message = message || '他の端末で更新されました。照会からやり直してください';
    this.stack = (new Error(this.message)).stack;
  }
  ConflictError.prototype = Object.create(Error.prototype);
  ConflictError.prototype.constructor = ConflictError;

  /** 処理IDの idx 番目の文 {sql, params} を取り出す */
  function stmt(id, idx) {
    var list = window.SQL_BUSINESS && window.SQL_BUSINESS[id];
    if (!list) throw new Error('処理ID ' + id + ' の SQL がありません');
    var s = list[idx || 0];
    if (!s) throw new Error('処理ID ' + id + ' に ' + (idx || 0) + ' 番目の SQL がありません');
    return s;
  }

  /** {name: 値} を sql.js のバインド形式 {':name': 値} に変換する。不足していれば例外（null は可） */
  function bindParams(id, idx, s, params) {
    params = params || {};
    var bind = {};
    var missing = [];
    s.params.forEach(function (n) {
      if (params[n] === undefined) missing.push(n);
      else bind[':' + n] = params[n];
    });
    if (missing.length) {
      throw new Error('処理ID ' + id + '[' + (idx || 0) + '] のパラメータが不足しています: ' + missing.join(', '));
    }
    return bind;
  }

  var R = {
    ConflictError: ConflictError,

    /** 参照系：処理IDの SELECT を実行し [{列名: 値}] を返す */
    query: function (id, params, idx) {
      var s = stmt(id, idx);
      return DB.query(s.sql, bindParams(id, idx, s, params));
    },

    /** 更新系：処理IDの文を実行し {changes: 変更行数, lastId: 最後に INSERT した行ID} を返す */
    run: function (id, params, idx) {
      var s = stmt(id, idx);
      DB.exec(s.sql, bindParams(id, idx, s, params));
      return { changes: DB.changes(), lastId: DB.lastInsertId() };
    },

    /** version 条件付きの UPDATE。更新0件なら ConflictError（呼び出し側の tx がロールバックする） */
    runOptimistic: function (id, params, idx) {
      var r = R.run(id, params, idx);
      if (r.changes === 0) throw new ConflictError();
      return r;
    },

    /**
     * fn を1トランザクションで実行する（Promise）。
     *  1. 他のタブが保存した新しい版があれば読み直す（楽観ロックを正しく効かせるため）
     *  2. BEGIN → fn() → COMMIT → IndexedDB へ保存
     *  fn の中で例外が起きたら ROLLBACK して、その例外をそのまま返す。
     *  COMMIT 後に保存だけが失敗した場合は、登録・変更は済んでいるので成功として返し、
     *  'miagete-save-failed' イベントで画面に知らせる（エラーにすると再実行で二重登録になるため）。
     *  メモリ上のDBは最新なので、次に保存が成功したときに今回の内容もまとめて保存される。
     *  fn は同期処理にすること（await を挟むとトランザクションが途中で切れるため）。
     */
    tx: function (fn) {
      if (inTx) return Promise.reject(new Error('トランザクションの中で tx を呼ぶことはできません'));
      inTx = true;
      return DB.refreshIfStale().then(function () {
        var result;
        DB.exec('BEGIN');
        try {
          result = fn();
          if (result && typeof result.then === 'function') {
            throw new Error('tx に渡す処理は同期処理にしてください');
          }
          DB.exec('COMMIT');
        } catch (e) {
          try { DB.exec('ROLLBACK'); } catch (ignore) { /* 既に終了している場合 */ }
          throw e;
        }
        return DB.save().then(function () { return result; }, function (e) {
          if (window.console) console.warn('保存に失敗しました（登録・変更は完了しています）:', e);
          try {
            window.dispatchEvent(new CustomEvent('miagete-save-failed', { detail: { error: e } }));
          } catch (ignore) { /* 通知できなくても登録結果は返す */ }
          return result;
        });
      }).then(function (result) {
        inTx = false;
        return result;
      }, function (e) {
        inTx = false;
        throw e;
      });
    },

    // ==================================================================
    //  処理ID別の関数（設計書 第8.3節）。各ステップで必要になったものを実装する。
    //   A 認証・操作ログ ……… ステップ2（A01〜A03・A06〜A08）、ステップ4（A04・A05）
    //   B 画面用マスタ ………… ステップ3（B01〜B08）
    //   C 新規加入 ……………… ステップ3（C01〜C03）
    //   D 契約情報 ……………… ステップ3（D01〜D03）
    //   E 機種変更 ……………… ステップ4
    //   F オプション変更 ……… ステップ4
    //   G 店舗管理・H 店員管理・I 契約一覧 … ステップ5（I03 はトップ画面で使用）
    // ==================================================================

    // ------------------------------------------------------------ A 認証・操作ログ
    /** [A06] 操作ログを1件追加する（tx の中で呼ぶ） */
    log: function (actorType, actorId, action, target, message) {
      R.run('A06', {
        actor_type: actorType, actor_id: actorId, action: action,
        target: target == null ? null : target, message: message == null ? null : message
      });
    },

    /**
     * [A01] 管理者ログイン（Promise）。管理者はロックしない（仮決め A13）。
     * 結果：{ok: true, user} ／ {ok: false, reason: 'BAD'}
     */
    /**
     * [A10] ログイン中のユーザーが、今のデータにも有効なまま居るか。
     * 自動デモの開始時（仮決め A29）と、データの取り込み・初期化のあと（コードレビュー指摘4）に使う
     */
    userStillValid: function (user) {
      var r = user.role === 'ADMIN'
        ? R.query('A10', { admin_id: user.adminId, login_id: user.loginId }, 0)
        : R.query('A10', { staff_id: user.staffId, login_id: user.loginId }, 1);
      return r[0].n === 1;
    },
    /** 旧名（自動デモ用）。userStillValid と同じ */
    demoUserValid: function (user) { return R.userStillValid(user); },

    adminLogin: function (loginId, passwordHash) {
      return R.tx(function () {
        var row = R.query('A01', { login_id: loginId, password_hash: passwordHash })[0];
        if (!row) {
          R.log('ADMIN', loginId, 'LOGIN_FAIL', null, 'BAD');
          return { ok: false, reason: 'BAD' };
        }
        R.log('ADMIN', row.login_id, 'LOGIN');
        return {
          ok: true,
          user: { role: 'ADMIN', adminId: row.admin_id, loginId: row.login_id, name: row.admin_name,
                  storeId: null, storeName: null }
        };
      });
    },

    /**
     * [A02] 店員ログイン（Promise）。成功時は [A03]、失敗時は [A08] で理由を判定し、
     * パスワード誤りなら [A07] で失敗回数を加算する。ログインの成否は [A06] に記録する。
     * 結果：{ok: true, user}
     *      {ok: false, reason: 'BAD', remaining: あと何回でロックか（ID が無いときは null）}
     *      {ok: false, reason: 'LOCKED', lockCount: ロック回数}
     *      {ok: false, reason: 'STORE_CLOSED' | 'STAFF_INACTIVE'}
     * 停止中の理由はパスワードが正しい場合だけ返す（仮決め A14）。
     */
    staffLogin: function (loginId, passwordHash) {
      return R.tx(function () {
        var p = { login_id: loginId, password_hash: passwordHash };
        var row = R.query('A02', p)[0];
        if (row) {
          R.run('A03', { staff_id: row.staff_id });
          R.log('STAFF', row.login_id, 'LOGIN');
          return {
            ok: true,
            user: { role: 'STAFF', staffId: row.staff_id, loginId: row.login_id, name: row.staff_name,
                    staffRole: row.staff_role, storeId: row.store_id, storeCd: row.store_cd,
                    storeName: row.store_name }
          };
        }
        var result;
        var st = R.query('A08', p)[0];
        if (!st) {
          result = { ok: false, reason: 'BAD', remaining: null };
        } else if (st.login_fail_cnt >= st.lock_count) {
          result = { ok: false, reason: 'LOCKED', lockCount: st.lock_count };
        } else if (!st.pw_ok) {
          R.run('A07', { login_id: loginId });
          var remaining = st.lock_count - (st.login_fail_cnt + 1);
          result = remaining <= 0 ? { ok: false, reason: 'LOCKED', lockCount: st.lock_count }
                                  : { ok: false, reason: 'BAD', remaining: remaining };
        } else if (st.store_status !== 'OPEN' || st.store_del_flg) {
          result = { ok: false, reason: 'STORE_CLOSED' };
        } else {
          result = { ok: false, reason: 'STAFF_INACTIVE' };
        }
        R.log('STAFF', loginId, 'LOGIN_FAIL', null, result.reason);
        return result;
      });
    },

    /**
     * [A04] 照会（電話番号＋暗証番号）（Promise）。成功時は [A05] で失敗回数をクリア、
     * 失敗時は [A09] で理由を判定し、暗証番号誤りなら [A05] で失敗回数を加算する。結果は [A06] に記録する。
     * 結果：{ok: true, contractId}
     *      {ok: false, reason: 'BAD', remaining: あと何回でロックか（番号が無いときは null）}
     *      {ok: false, reason: 'LOCKED', lockCount}
     *      {ok: false, reason: 'INACTIVE', contractId, status}（解約・利用停止中。暗証番号が正しい場合だけ：A19）
     */
    inquiry: function (phoneNo, pinHash, user) {
      return R.tx(function () {
        var actor = user.role === 'ADMIN' ? 'ADMIN' : 'STAFF';
        var p = { phone_no: phoneNo, pin_hash: pinHash };
        var row = R.query('A04', p)[0];
        if (row) {
          R.run('A05', { contract_id: row.contract_id }, 1);
          R.log(actor, user.loginId, 'INQUIRY', phoneNo);
          return { ok: true, contractId: row.contract_id };
        }
        var result;
        var st = R.query('A09', p)[0];
        if (!st) {
          result = { ok: false, reason: 'BAD', remaining: null };
        } else if (st.pin_fail_cnt >= st.lock_count) {
          result = { ok: false, reason: 'LOCKED', lockCount: st.lock_count };
        } else if (!st.pin_ok) {
          R.run('A05', { phone_no: phoneNo }, 0);
          var remaining = st.lock_count - (st.pin_fail_cnt + 1);
          result = remaining <= 0 ? { ok: false, reason: 'LOCKED', lockCount: st.lock_count }
                                  : { ok: false, reason: 'BAD', remaining: remaining };
        } else {
          // 暗証番号は正しいが、解約・利用停止中（契約情報は表示し、変更はさせない）
          R.run('A05', { contract_id: st.contract_id }, 1);
          result = { ok: false, reason: 'INACTIVE', contractId: st.contract_id, status: st.status };
        }
        R.log(actor, user.loginId, result.reason === 'INACTIVE' ? 'INQUIRY' : 'INQUIRY_FAIL', phoneNo,
              result.reason);
        return result;
      });
    },

    // ------------------------------------------------------------ B 画面用マスタ
    /** [B08] 機種の種類（タブ） */
    categories: function () { return R.query('B08', {}); },
    /** [B01] 種類ごとの機種（最低価格つき） */
    devices: function (categoryCd) { return R.query('B01', { category_cd: categoryCd }); },
    /** [B02] 機種のカラー */
    colors: function (deviceCd) { return R.query('B02', { device_cd: deviceCd }, 0); },
    /** [B02] 機種の容量／タイプ（価格つき） */
    storages: function (deviceCd) { return R.query('B02', { device_cd: deviceCd }, 1); },
    /** [B03] 種類に合う料金プラン */
    plans: function (categoryCd) { return R.query('B03', { category_cd: categoryCd }); },
    /** [B04] 種類に合うオプション */
    options: function (categoryCd) { return R.query('B04', { category_cd: categoryCd }); },
    /** [B05] 種類に合うアクセサリ */
    accessories: function (categoryCd) { return R.query('B05', { category_cd: categoryCd }); },
    /** [B06] コード値（ID_DOC・RELATION など） */
    codes: function (codeType) { return R.query('B06', { code_type: codeType }); },
    /** [B07] システム設定を {キー: 値} で返す。金額・回数は数値に変換（'020' のような0始まりは文字列のまま） */
    settings: function () {
      var out = {};
      R.query('B07', {}).forEach(function (r) {
        var v = r.setting_value;
        out[r.setting_key] = /^(0|[1-9]\d*)$/.test(v) ? Number(v) : v;
      });
      return out;
    },

    // ------------------------------------------------------------ C 新規加入
    /** 電話番号の乱数部分（8桁）。crypto.getRandomValues が無い環境では Math.random */
    randomDigits8: function () {
      var n;
      if (window.crypto && window.crypto.getRandomValues) {
        n = window.crypto.getRandomValues(new Uint32Array(1))[0] % 100000000;
      } else {
        n = Math.floor(Math.random() * 100000000);
      }
      return ('0000000' + n).slice(-8);
    },

    /**
     * 新規加入（Promise）。1トランザクションで C01 電話番号採番 → C02 受付番号 → C03 登録。
     *  input = {category_cd, plan_cd, service_type, device_cd, color_cd, storage_cd, pin_hash,
     *           contractor: {name, kana, birth, gender, zip, address, tel, email, id_doc},
     *           user: null（契約者と同じ）| {name, kana, birth, relation},
     *           billing: null（契約者と同じ）| {name, kana, zip, address, tel},
     *           options: [option_cd], accessories: [{accessory_cd, qty}],
     *           amounts: {device, accessory, fee, monthly}}
     *  user = ログイン中のユーザー（店員は店舗・店員を、管理者は admin_id を記録。店舗は本部＝NULL）
     *  結果：{contractId, phoneNo, orderNo}
     */
    newContract: function (input, user) {
      var isAdmin = user.role === 'ADMIN';
      var storeId = isAdmin ? null : user.storeId;
      var staffId = isAdmin ? null : user.staffId;
      var adminId = isAdmin ? user.adminId : null;
      var prefix = String(R.settings().PHONE_PREFIX || '020');
      return R.tx(function () {
        // [C01] 電話番号：'020' + 乱数8桁。使用済みなら再生成（最大10回）
        var phone = null;
        for (var i = 0; i < 10 && !phone; i++) {
          var cand = prefix + R.randomDigits8();
          if (R.query('C01', { phone_no: cand })[0].used === 0) phone = cand;
        }
        if (!phone) throw new Error('電話番号を払い出せませんでした。もう一度お試しください');
        // [C02] 受付番号
        var orderNo = R.query('C02', {})[0].next_order_no;

        // [C03] 登録（契約 → 契約者 → 利用者 → 請求先 → 端末 → オプション → アクセサリ → 受付）
        var c = input.contractor, u = input.user, b = input.billing, a = input.amounts;
        var cid = R.run('C03', {
          phone_no: phone, pin_hash: input.pin_hash, category_cd: input.category_cd, plan_cd: input.plan_cd,
          service_type: input.service_type, store_id: storeId, staff_id: staffId, operator: user.loginId
        }, 0).lastId;
        R.run('C03', {
          contract_id: cid, c_name: c.name, c_kana: c.kana, c_birth: c.birth, c_gender: c.gender,
          c_zip: c.zip, c_address: c.address, c_tel: c.tel, c_email: c.email || null, c_id_doc: c.id_doc
        }, 1);
        R.run('C03', {
          contract_id: cid, same_flg: u ? 0 : 1, u_name: u ? u.name : null, u_kana: u ? u.kana : null,
          u_birth: u ? u.birth : null, u_relation: u ? u.relation : null
        }, 2);
        R.run('C03', {
          contract_id: cid, b_same_flg: b ? 0 : 1, b_name: b ? b.name : null, b_kana: b ? b.kana : null,
          b_zip: b ? b.zip : null, b_address: b ? b.address : null, b_tel: b && b.tel ? b.tel : null
        }, 3);
        var dev = R.run('C03', {
          contract_id: cid, color_cd: input.color_cd, device_cd: input.device_cd, storage_cd: input.storage_cd
        }, 4);
        if (dev.changes !== 1) throw new Error('機種の登録に失敗しました（機種・容量の組み合わせが不正です）');
        input.options.forEach(function (cd) { R.run('C03', { contract_id: cid, option_cd: cd }, 5); });
        input.accessories.forEach(function (x) {
          if (x.qty > 0) R.run('C03', { contract_id: cid, accessory_cd: x.accessory_cd, qty: x.qty }, 6);
        });
        var orderId = R.run('C03', {
          order_no: orderNo, contract_id: cid, store_id: storeId, staff_id: staffId, admin_id: adminId,
          device_amount: a.device, accessory_amount: a.accessory, fee_amount: a.fee, monthly_amount: a.monthly
        }, 7).lastId;
        R.run('C03', { order_id: orderId, contract_id: cid }, 8);
        return { contractId: cid, phoneNo: phone, orderNo: orderNo };
      });
    },

    // ------------------------------------------------------------ D 契約情報
    /** [D01]〜[D03] 契約情報画面に出す内容をまとめて返す（無ければ null） */
    contractInfo: function (contractId) {
      var p = { contract_id: contractId };
      var summary = R.query('D01', p)[0];
      if (!summary) return null;
      return {
        summary: summary,
        detail: R.query('D02', p)[0],
        options: R.query('D03', p, 0),
        accessories: R.query('D03', p, 1)
      };
    },

    // ------------------------------------------------------------ E 機種変更・F オプション変更 共通
    /** 受付を記録した店舗・店員・管理者（管理者は本部＝店舗 NULL） */
    orderActor: function (user) {
      var isAdmin = user.role === 'ADMIN';
      return {
        store_id: isAdmin ? null : user.storeId,
        staff_id: isAdmin ? null : user.staffId,
        admin_id: isAdmin ? user.adminId : null
      };
    },

    /**
     * 機種変更（Promise）。1トランザクション＋楽観ロック（設計書 第8.4節）。
     *  input = {category_cd, plan_cd, service_type, deviceChanged, device_cd, color_cd, storage_cd,
     *           options: [option_cd], user: null（契約者と同じ）| {name, kana, birth, relation},
     *           amounts: {device, fee, monthly}, details: [{item, before, after}]}
     *  version = 画面を開いたときの version。他の端末が先に更新していたら ConflictError（全件ロールバック）
     *  結果：{orderNo}
     */
    changeDevice: function (contractId, version, input, user) {
      var who = R.orderActor(user);
      return R.tx(function () {
        var p = { contract_id: contractId };
        // [E01] 契約本体（version 条件付き）
        R.runOptimistic('E01', {
          category_cd: input.category_cd, plan_cd: input.plan_cd, service_type: input.service_type,
          operator: user.loginId, contract_id: contractId, version: version
        });
        // [E02] 機種が変わったときだけ、旧端末をクローズして新端末を登録（仮決め A20）
        if (input.deviceChanged) {
          R.run('E02', p, 0);
          var dev = R.run('E02', {
            contract_id: contractId, color_cd: input.color_cd, device_cd: input.device_cd, storage_cd: input.storage_cd
          }, 1);
          if (dev.changes !== 1) throw new Error('機種の登録に失敗しました（機種・容量の組み合わせが不正です）');
        }
        // [E03] 種類に合わなくなったオプション・アクセサリを解除
        R.run('E03', { contract_id: contractId, category_cd: input.category_cd }, 0);
        R.run('E03', { contract_id: contractId, category_cd: input.category_cd }, 1);
        // [E04] オプションを画面の選択で置き換え
        R.run('E04', p, 0);
        input.options.forEach(function (cd) { R.run('E04', { contract_id: contractId, option_cd: cd }, 1); });
        // [E05] 利用者
        var u = input.user;
        R.run('E05', {
          same_flg: u ? 0 : 1, u_name: u ? u.name : null, u_kana: u ? u.kana : null,
          u_birth: u ? u.birth : null, u_relation: u ? u.relation : null, contract_id: contractId
        });
        // [C02] 受付番号 → [E06] 受付・差分明細
        var orderNo = R.query('C02', {})[0].next_order_no;
        var orderId = R.run('E06', {
          order_no: orderNo, contract_id: contractId, store_id: who.store_id, staff_id: who.staff_id,
          admin_id: who.admin_id, device_amount: input.amounts.device, fee_amount: input.amounts.fee,
          monthly_amount: input.amounts.monthly
        }, 0).lastId;
        input.details.forEach(function (d, i) {
          R.run('E06', { order_id: orderId, seq: i + 1, item_name: d.item, before_value: d.before,
                         after_value: d.after }, 1);
        });
        // 新端末にこの受付を紐づける（新規加入と同じ [C03] の最後の文）
        if (input.deviceChanged) R.run('C03', { order_id: orderId, contract_id: contractId }, 8);
        return { orderNo: orderNo };
      });
    },

    /**
     * オプション変更（Promise）。1トランザクション＋楽観ロック。機種は変更しない。
     *  input = {plan_cd, options: [option_cd], accessories: [{accessory_cd, qty: 変更後の保有数}],
     *           amounts: {accessory, fee, monthly}, details: [{item, before, after}]}
     *  結果：{orderNo}
     */
    changeOption: function (contractId, version, input, user) {
      var who = R.orderActor(user);
      return R.tx(function () {
        // [F01] プラン（version 条件付き。種類に合わないプランも0件になる）
        R.runOptimistic('F01', {
          plan_cd: input.plan_cd, operator: user.loginId, contract_id: contractId, version: version
        });
        // [F02] オプションを全置換
        R.run('F02', { contract_id: contractId }, 0);
        input.options.forEach(function (cd) { R.run('F02', { contract_id: contractId, option_cd: cd }, 1); });
        // [F03] アクセサリの保有数（0 は削除）
        input.accessories.forEach(function (a) {
          if (a.qty > 0) R.run('F03', { contract_id: contractId, accessory_cd: a.accessory_cd, qty: a.qty }, 0);
          else R.run('F03', { contract_id: contractId, accessory_cd_zero: a.accessory_cd }, 1);
        });
        // [C02] 受付番号 → [F04] 受付・差分明細
        var orderNo = R.query('C02', {})[0].next_order_no;
        var orderId = R.run('F04', {
          order_no: orderNo, contract_id: contractId, store_id: who.store_id, staff_id: who.staff_id,
          admin_id: who.admin_id, accessory_amount: input.amounts.accessory, fee_amount: input.amounts.fee,
          monthly_amount: input.amounts.monthly
        }, 0).lastId;
        input.details.forEach(function (d, i) {
          R.run('F04', { order_id: orderId, seq: i + 1, item_name: d.item, before_value: d.before,
                         after_value: d.after }, 1);
        });
        return { orderNo: orderNo };
      });
    },

    // ------------------------------------------------------------ D 暗証番号ロック（管理者・SC10）
    /** [D04] 暗証番号ロックの状態 {failCount, lockCount, locked} */
    pinLock: function (contractId) {
      var r = R.query('D04', { contract_id: contractId }, 0)[0];
      return r ? { failCount: r.pin_fail_cnt, lockCount: r.lock_count, locked: r.pin_fail_cnt >= r.lock_count } : null;
    },
    /** [D04] 暗証番号ロックを解除する（Promise） */
    unlockPin: function (contractId, user) {
      return R.tx(function () {
        R.run('D04', { contract_id: contractId }, 1);
        R.log('ADMIN', user.loginId, 'PIN_UNLOCK', String(contractId));
      });
    },

    // ------------------------------------------------------------ G 店舗管理（管理者のみ）
    PAGE_STORES: 20,
    PAGE_CONTRACTS: 50,

    /** SQLite のエラー（トリガー・UNIQUE 制約）を画面に出す日本語にする */
    friendlyError: function (e) {
      var msg = e && e.message ? e.message : String(e);
      var st = R.settings();
      if (msg.indexOf('E_STORE_LIMIT') >= 0) return new Error('店舗数が上限（' + st.MAX_STORES + '）に達しているため追加できません');
      if (msg.indexOf('E_STAFF_LIMIT') >= 0) {
        return new Error('この店舗の店員数が上限（' + st.MAX_STAFF_PER_STORE + '名）に達しているため追加できません');
      }
      if (msg.indexOf('t_store.store_name') >= 0) return new Error('同じ店舗名がすでにあります。別の名前にしてください');
      return e;
    },

    /** 管理者の更新処理を1トランザクションで実行し、エラーは日本語にする */
    adminTx: function (fn) {
      return R.tx(fn).catch(function (e) { throw R.friendlyError(e); });
    },

    /** [G01]・[G06] 店舗一覧（keyword は null 可）→ {rows, total} */
    storeList: function (keyword, page) {
      var k = keyword || null;
      return {
        rows: R.query('G01', { keyword: k, page: page }),
        total: R.query('G06', { keyword: k })[0].total
      };
    },
    /** [G07] 有効な全店舗（プルダウン用） */
    storeOptions: function () { return R.query('G07', {}); },
    /** [G02] 次の店舗コード */
    nextStoreCd: function () { return R.query('G02', {})[0].next_store_cd; },

    /** [G02]・[G03] 店舗を登録（Promise）。s = {store_name, pref, address, tel, status} → 店舗コード */
    addStore: function (s, user) {
      return R.adminTx(function () {
        var cd = R.query('G02', {})[0].next_store_cd;
        R.run('G03', { store_cd: cd, store_name: s.store_name, pref: s.pref, address: s.address, tel: s.tel,
                       status: s.status, operator: user.loginId });
        R.log('ADMIN', user.loginId, 'STORE_ADD', cd, s.store_name);
        return cd;
      });
    },
    /** [G04] 店舗を更新（Promise） */
    updateStore: function (storeId, s, user) {
      return R.adminTx(function () {
        R.run('G04', { store_id: storeId, store_name: s.store_name, pref: s.pref, address: s.address, tel: s.tel,
                       status: s.status, operator: user.loginId });
        R.log('ADMIN', user.loginId, 'STORE_UPDATE', String(storeId), s.store_name);
      });
    },
    /** [G05] 店舗を論理削除（Promise）。所属店員はトリガーで論理削除、契約は残る */
    deleteStore: function (storeId, user) {
      return R.adminTx(function () {
        R.run('G05', { store_id: storeId, operator: user.loginId });
        R.log('ADMIN', user.loginId, 'STORE_DELETE', String(storeId));
      });
    },

    // ------------------------------------------------------------ H 店員管理（管理者のみ）
    /** [H01] 店舗の店員一覧（locked＝ロック中を付ける） */
    staffList: function (storeId) {
      return R.query('H01', { store_id: storeId }).map(function (r) {
        r.locked = r.login_fail_cnt >= r.lock_count;
        return r;
      });
    },
    /** [H02] 次の店員ID */
    nextStaffId: function (storeId) {
      var r = R.query('H02', { store_id: storeId })[0];
      return r ? r.next_login_id : null;
    },
    /** [H02]・[H03] 店員を登録（Promise）。f = {staff_name, staff_kana, staff_role, password_hash, status} → 店員ID */
    addStaff: function (storeId, f, user) {
      return R.adminTx(function () {
        var id = R.query('H02', { store_id: storeId })[0].next_login_id;
        R.run('H03', { login_id: id, store_id: storeId, staff_name: f.staff_name, staff_kana: f.staff_kana,
                       staff_role: f.staff_role, password_hash: f.password_hash, status: f.status,
                       operator: user.loginId });
        R.log('ADMIN', user.loginId, 'STAFF_ADD', id, f.staff_name);
        return id;
      });
    },
    /** [H04] 店員を更新（Promise）。password_hash が null ならパスワードは変えない */
    updateStaff: function (staffId, f, user) {
      return R.adminTx(function () {
        R.run('H04', { staff_id: staffId, staff_name: f.staff_name, staff_kana: f.staff_kana,
                       staff_role: f.staff_role, status: f.status, password_hash: f.password_hash || null,
                       operator: user.loginId });
        R.log('ADMIN', user.loginId, 'STAFF_UPDATE', String(staffId), f.staff_name);
      });
    },
    /** [H05] パスワード初期化（1234）。ログインのロックも解除する（Promise） */
    resetStaffPassword: function (staffId, user) {
      return R.adminTx(function () {
        R.run('H05', { staff_id: staffId, operator: user.loginId });
        R.log('ADMIN', user.loginId, 'STAFF_PW_RESET', String(staffId));
      });
    },
    /** [H06] 店員を論理削除（Promise） */
    deleteStaff: function (staffId, user) {
      return R.adminTx(function () {
        R.run('H06', { staff_id: staffId, operator: user.loginId });
        R.log('ADMIN', user.loginId, 'STAFF_DELETE', String(staffId));
      });
    },

    // ------------------------------------------------------------ I 契約一覧・履歴（管理者のみ）
    /**
     * [I01]・[I04] 契約一覧 → {rows, total}
     *  keyword：電話番号・氏名・カナ（空白とハイフンは除く。null 可）
     *  storeId：null＝全店舗、0＝本部（管理者受付）、それ以外＝店舗ID
     */
    contractList: function (keyword, storeId, page) {
      var k = keyword ? keyword.replace(/[\s　-]/g, '') : '';
      var p = { keyword: k || null, store_id: storeId == null ? null : storeId };
      return {
        rows: R.query('I01', { keyword: p.keyword, store_id: p.store_id, page: page }),
        total: R.query('I04', p)[0].total
      };
    },
    /** [I02] 受付履歴を受付ごとにまとめる → [{order_no, order_type, order_at, operator_name, store_name, details: [...]}] */
    contractHistory: function (contractId) {
      var out = [], byNo = {};
      R.query('I02', { contract_id: contractId }).forEach(function (r) {
        var o = byNo[r.order_no];
        if (!o) {
          o = byNo[r.order_no] = { order_no: r.order_no, order_type: r.order_type, order_at: r.order_at,
                                   operator_name: r.operator_name, store_name: r.store_name, details: [] };
          out.push(o);
        }
        if (r.seq != null) o.details.push({ item: r.item_name, before: r.before_value, after: r.after_value });
      });
      return out;
    },

    // ------------------------------------------------------------ I 集計
    /** [I03] 本日の受付件数（storeId が null なら全店＝管理者） */
    todayOrderCount: function (storeId) {
      return R.query('I03', { store_id: storeId == null ? null : storeId })[0].today_orders;
    }
  };

  window.Repo = R;
})();
