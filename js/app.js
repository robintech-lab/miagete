/* =====================================================================
 * ミアゲテ  app.js — 画面制御
 *
 *  起動：DB を準備 → 画面を表示 → body に data-ready="1"（E2E テストはこれを待つ）
 *  画面の切替は URL の # で行う（#login・#top など）。各画面に「開けるロール」を持たせ、
 *  権限のない画面を開いたときは受付トップ（未ログインならログイン画面）に戻す。
 *  ログイン情報は sessionStorage（タブを閉じるとログアウト。設計書 第10章）。
 *  SQL はここに書かない（repo.js の関数を呼ぶ）。
 * ===================================================================== */
(function () {
  'use strict';

  var $ = function (sel) { return document.querySelector(sel); };
  var SESSION_KEY = 'miagete_session';
  var ROLE_NAME = { ADMIN: '管理者', STAFF: '店員' };

  // ------------------------------------------------------------ セッション
  var memoryUser = null;   // sessionStorage が使えない環境ではメモリだけで保持する
  function getUser() {
    try {
      var s = window.sessionStorage.getItem(SESSION_KEY);
      return s ? JSON.parse(s) : null;
    } catch (e) {
      return memoryUser;
    }
  }
  function setUser(user) {
    memoryUser = user;
    try {
      if (user) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
      else window.sessionStorage.removeItem(SESSION_KEY);
    } catch (e) { /* メモリだけで保持する */ }
  }

  // ------------------------------------------------------------ メッセージ
  /** 画面上部のお知らせ。sticky でないものは画面を切り替えると消える */
  function showNotice(text, kind, sticky) {
    var div = document.createElement('div');
    div.className = 'notice' + (kind ? ' notice-' + kind : '');
    div.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    if (sticky) div.setAttribute('data-sticky', '1');
    div.textContent = text;
    $('#app-notice').appendChild(div);
  }
  function clearNotices() {
    var list = document.querySelectorAll('#app-notice .notice:not([data-sticky])');
    for (var i = 0; i < list.length; i++) list[i].remove();
  }

  /** 項目の直下にエラーを表示する（赤字＋アイコン）。message が空なら消す */
  function setFieldError(inputId, message) {
    var input = document.getElementById(inputId);
    var err = document.getElementById(inputId + '-error');
    var row = input.closest('.form-row');
    if (message) {
      err.textContent = message;
      err.hidden = false;
      row.classList.add('has-error');
      input.setAttribute('aria-invalid', 'true');
    } else {
      err.textContent = '';
      err.hidden = true;
      row.classList.remove('has-error');
      input.removeAttribute('aria-invalid');
    }
  }

  /** 最初のエラー項目までスクロールしてフォーカスする（設計書 第4.3節） */
  function focusFirstError(container) {
    var row = container.querySelector('.form-row.has-error');
    if (!row) return;
    row.scrollIntoView({ block: 'center' });
    var input = row.querySelector('input:not([disabled]), select, textarea, button');
    if (input) input.focus({ preventScroll: true });
  }

  /** タブ内で保持する画面の状態（表示中の契約IDなど）。再読込しても残る */
  var STATE_KEY = 'miagete_state';
  var memoryState = {};
  function getState(key) {
    try {
      var s = JSON.parse(window.sessionStorage.getItem(STATE_KEY) || '{}');
      return s[key];
    } catch (e) {
      return memoryState[key];
    }
  }
  function setState(key, value) {
    memoryState[key] = value;
    try {
      var s = JSON.parse(window.sessionStorage.getItem(STATE_KEY) || '{}');
      s[key] = value;
      window.sessionStorage.setItem(STATE_KEY, JSON.stringify(s));
    } catch (e) { /* メモリだけで保持する */ }
  }

  /** エラーの内容を画面に出す文字列にする */
  function errorText(e) {
    return e && e.message ? e.message : String(e);
  }

  // ------------------------------------------------------------ 画面の定義と切替
  /**
   * 画面ID → {roles: 開けるロール（null は未ログインのときだけ）, render: 表示処理, bind: 起動時に1回}
   * 画面ファイル（js/screen_*.js）は App.registerRoute で自分を登録する。
   */
  function noop() {}
  var routes = {
    login:     { roles: null, render: renderLogin },
    top:       { roles: ['ADMIN', 'STAFF'], render: renderTop },
    contracts: { roles: ['ADMIN'], render: noop },
    stores:    { roles: ['ADMIN'], render: noop },
    staff:     { roles: ['ADMIN'], render: noop }
  };
  function registerRoute(name, def) {
    routes[name] = def;
  }

  function showScreen(id) {
    var screens = document.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) screens[i].hidden = (screens[i].id !== 'screen-' + id);
  }

  /** 履歴を増やさずに # を書き換える（hashchange は発生しない） */
  function replaceHash(name) {
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
  }

  /** 画面を切り替える */
  function go(name) {
    if (location.hash === '#' + name) route();
    else location.hash = '#' + name;   // hashchange → route()
  }

  /** 現在の # とログイン状態から表示する画面を決める */
  function route() {
    var user = getUser();
    var name = (location.hash || '').replace(/^#/, '');
    var def = routes[name];
    if (!user) {
      name = 'login';                        // 未ログインは常にログイン画面
    } else if (!def || !def.roles || def.roles.indexOf(user.role) < 0) {
      name = 'top';                          // 不明な画面・権限のない画面は受付トップへ
    }
    replaceHash(name);
    clearNotices();
    renderHeader(user);
    routes[name].render(user);
    showScreen(name);
  }

  // ------------------------------------------------------------ ヘッダー
  function renderHeader(user) {
    var isAdmin = !!user && user.role === 'ADMIN';
    ['#nav-contracts', '#nav-stores', '#nav-staff'].forEach(function (sel) { $(sel).hidden = !isAdmin; });
    $('#hdr-info').hidden = !user;
    $('#btn-logout').hidden = !user;
    if (user) {
      $('#hdr-role').textContent = ROLE_NAME[user.role];
      $('#hdr-user').textContent = user.storeName ? user.storeName + '　' + user.name : user.name;
    }
  }

  /** ログアウトしてログイン画面へ。message（文字列）があればログイン画面に表示する */
  var pendingLoginMessage = null;
  function logout(message) {
    var user = getUser();
    if (user) loginRole = user.role === 'ADMIN' ? 'ADMIN' : 'STAFF';   // 同じ種別のタブで開き直す
    pendingLoginMessage = typeof message === 'string' ? message : null;  // ボタンから呼ばれたときはイベントが来る
    setUser(null);
    setState('contractId', null);
    go('login');
  }

  // ------------------------------------------------------------ 画面をまたぐ一度きりのメッセージ
  // 例：新規加入の完了 → 契約情報画面で「登録が完了しました」。メモリだけに置くので再読込すると消える
  var flash = null;
  function setFlash(value) { flash = value; }
  function takeFlash() { var f = flash; flash = null; return f; }

  // ------------------------------------------------------------ SC08 確認ダイアログ（共通部品）
  /**
   * 確認ダイアログを開く。
   *  opt = {title, body: Node, amounts: [[見出し, 金額文字列]], okLabel, onOk: () => Promise}
   *  onOk が失敗したらダイアログ内にエラーを表示して開いたままにする。成功したら閉じる。
   */
  function openConfirm(opt) {
    var dlg = $('#confirm-dialog');
    $('#confirm-title').textContent = opt.title;
    var body = $('#confirm-body');
    body.textContent = '';
    body.appendChild(opt.body);
    var am = $('#confirm-amounts');
    am.textContent = '';
    (opt.amounts || []).forEach(function (a) {
      var div = document.createElement('div');
      div.className = 'confirm-amount';
      var label = document.createElement('span');
      label.textContent = a[0];
      var val = document.createElement('strong');
      val.textContent = a[1];
      if (a[2]) val.id = a[2];
      div.appendChild(label);
      div.appendChild(val);
      am.appendChild(div);
    });
    $('#confirm-error').textContent = '';
    var ok = $('#btn-confirm-ok');
    ok.textContent = opt.okLabel || 'OK';
    ok.disabled = false;
    confirmHandler = opt.onOk;
    if (!dlg.open) dlg.showModal();
    ok.focus();
  }
  var confirmHandler = null;

  function bindConfirm() {
    var dlg = $('#confirm-dialog');
    $('#btn-confirm-back').addEventListener('click', function () { dlg.close(); });
    $('#btn-confirm-ok').addEventListener('click', function () {
      var ok = $('#btn-confirm-ok');
      if (ok.disabled || !confirmHandler) return;
      ok.disabled = true;                       // 二重押し防止
      $('#confirm-error').textContent = '';
      Promise.resolve().then(confirmHandler).then(function () {
        dlg.close();
      }, function (e) {
        var div = document.createElement('div');
        div.className = 'notice notice-error';
        div.setAttribute('role', 'alert');
        div.textContent = errorText(e);
        $('#confirm-error').appendChild(div);
        if (window.console) console.warn(e);
      }).then(function () {
        ok.disabled = false;
      });
    });
  }

  // ------------------------------------------------------------ SC01 ログイン
  var loginRole = 'STAFF';
  var LOGIN_HINT = {
    STAFF: '店員ID（例：S00101 … S＋店舗番号3桁＋連番2桁）',
    ADMIN: '管理者ID'
  };

  function setLoginMessage(text) {
    var box = $('#login-message');
    box.textContent = '';
    if (!text) return;
    var div = document.createElement('div');
    div.className = 'notice notice-error';
    div.setAttribute('role', 'alert');
    div.textContent = text;
    box.appendChild(div);
  }

  function clearLoginErrors() {
    setLoginMessage(null);
    setFieldError('login-id', null);
    setFieldError('login-pw', null);
  }

  function selectLoginTab(role) {
    loginRole = role;
    $('#tab-staff').setAttribute('aria-selected', String(role === 'STAFF'));
    $('#tab-admin').setAttribute('aria-selected', String(role === 'ADMIN'));
    $('#login-id-hint').textContent = LOGIN_HINT[role];
    $('#login-id').value = '';
    $('#login-pw').value = '';
    clearLoginErrors();
  }

  function renderLogin() {
    selectLoginTab(loginRole);
    if (pendingLoginMessage) {
      setLoginMessage(pendingLoginMessage);
      pendingLoginMessage = null;
    }
    setTimeout(function () { $('#login-id').focus(); }, 0);
  }

  /** 入力チェック。エラーがあれば項目の直下に表示して false */
  function validateLogin(id, pw) {
    var idErr = null, pwErr = null;
    if (!id) idErr = 'IDを入力してください';
    else if (loginRole === 'STAFF' && !/^S\d{5}$/.test(id)) {
      idErr = '店員IDは「S」と数字5桁で入力してください（例：S00101）';
    }
    if (!pw) pwErr = 'パスワードを入力してください';
    setFieldError('login-id', idErr);
    setFieldError('login-pw', pwErr);
    return !idErr && !pwErr;
  }

  /** ログインできなかった理由 → 画面に出す文言 */
  function loginFailMessage(r) {
    switch (r.reason) {
      case 'LOCKED':
        return 'パスワードを' + r.lockCount + '回続けて間違えたため、ロックされています。' +
               '管理者にパスワードの初期化を依頼してください';
      case 'STORE_CLOSED':
        return '所属店舗が停止中のため、ログインできません';
      case 'STAFF_INACTIVE':
        return 'この店員IDは停止中のため、ログインできません';
      default:
        return 'IDまたはパスワードが違います' +
               (r.remaining ? '（あと' + r.remaining + '回間違えるとロックされます）' : '');
    }
  }

  var loginBusy = false;
  function submitLogin(ev) {
    ev.preventDefault();
    if (loginBusy) return;
    var id = $('#login-id').value.trim();
    if (loginRole === 'STAFF') id = id.toUpperCase();
    var pw = $('#login-pw').value;
    setLoginMessage(null);
    if (!validateLogin(id, pw)) {
      focusFirstError($('#login-form'));
      return;
    }
    loginBusy = true;
    $('#btn-login').disabled = true;
    window.MiageteDB.sha256(pw).then(function (hash) {
      return loginRole === 'ADMIN' ? window.Repo.adminLogin(id, hash) : window.Repo.staffLogin(id, hash);
    }).then(function (r) {
      if (r.ok) {
        setUser(r.user);
        go('top');
      } else {
        $('#login-pw').value = '';
        setLoginMessage(loginFailMessage(r));
        $('#login-pw').focus();
      }
    }).catch(function (e) {
      setLoginMessage('ログイン処理でエラーが発生しました：' + (e && e.message ? e.message : e));
      if (window.console) console.error(e);
    }).then(function () {
      loginBusy = false;
      $('#btn-login').disabled = false;
    });
  }

  function bindLogin() {
    $('#tab-staff').addEventListener('click', function () { selectLoginTab('STAFF'); $('#login-id').focus(); });
    $('#tab-admin').addEventListener('click', function () { selectLoginTab('ADMIN'); $('#login-id').focus(); });
    $('#login-form').addEventListener('submit', submitLogin);   // ボタン押下・Enter キー
  }

  // ------------------------------------------------------------ SC02 受付トップ
  function renderTop(user) {
    // 本日の受付件数：管理者は全店、店員は自店舗のみ
    var storeId = user.role === 'ADMIN' ? null : user.storeId;
    $('#top-today-count').textContent = String(window.Repo.todayOrderCount(storeId));
    // データ管理は管理者だけ（仮決め A24）
    $('#top-admin').hidden = user.role !== 'ADMIN';
    dataMessage(null);
    window.FormParts.setMessage($('#top-demo-message'), null);
  }

  /** データ管理欄のメッセージ（kind：success／error） */
  function dataMessage(text, kind) {
    window.FormParts.setMessage($('#top-data-message'), text, kind);
  }

  /** データ初期化・インポートの後：表示中の契約を忘れ、件数を出し直す */
  /**
   * 取り込み・初期化のあと。ログイン中のユーザーが新しいデータにも有効なまま居るか確認し（処理 A10）、
   * 居なければログアウトする（コードレビュー指摘4）。source = 'import' | 'reset'
   */
  function afterDataReplaced(text, source) {
    var user = getUser();
    if (user && !window.Repo.userStillValid(user)) {
      logout((source === 'reset' ? '初期データ' : '取り込んだデータ') + 'に現在のユーザー（' + user.loginId +
             '）がいないため、ログアウトしました。もう一度ログインしてください');
      return;
    }
    setState('contractId', null);
    renderTop(getUser());
    dataMessage(text, 'success');
  }

  function bindTop() {
    $('#btn-lookup').addEventListener('click', function () { go('inquiry'); });
    $('#btn-new').addEventListener('click', function () { go('new'); });

    // データ初期化：確認 → 初期データ（01→02）で作り直す
    $('#btn-data-reset').addEventListener('click', function () {
      dataMessage(null);
      openConfirm({
        title: 'データ初期化の確認',
        body: textNode('登録・変更したデータ（契約・店舗・店員）をすべて消し、初期データに戻します。元に戻すことはできません。' +
                       '必要なら先にエクスポートしてください。'),
        okLabel: '初期データに戻す',
        onOk: function () {
          return window.MiageteDB.resetToInitial().then(function () {
            afterDataReplaced('初期データに戻しました', 'reset');
          });
        }
      });
    });

    // エクスポート：.db ファイルをダウンロード
    $('#btn-data-export').addEventListener('click', function () {
      try {
        var name = window.MiageteDB.exportFile();
        dataMessage('「' + name + '」をダウンロードしました', 'success');
      } catch (e) {
        dataMessage('エクスポートできませんでした：' + errorText(e), 'error');
      }
    });

    // インポート：ファイルを選ぶ → 確認 → 取り込み（版の違うファイル・壊れたファイルは取り込まない）
    var file = $('#data-import-file');
    $('#btn-data-import').addEventListener('click', function () { file.value = ''; file.click(); });
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      dataMessage(null);
      openConfirm({
        title: 'インポートの確認',
        body: textNode('「' + f.name + '」を取り込みます。現在のデータはすべて置き換わります。'),
        okLabel: '取り込む',
        onOk: function () {
          return window.MiageteDB.importFile(f).then(function () {
            afterDataReplaced('「' + f.name + '」を取り込みました', 'import');
          }, function (e) {
            dataMessage('このファイルは取り込めません：' + errorText(e), 'error');
          }).then(function () { file.value = ''; });
        }
      });
    });
  }

  function textNode(text) {
    var p = document.createElement('p');
    p.textContent = text;
    return p;
  }

  // ------------------------------------------------------------ 画面ファイルに公開する共通部品
  window.App = {
    registerRoute: registerRoute,
    go: go,
    getUser: getUser,
    getState: getState,
    setState: setState,
    showNotice: showNotice,
    clearNotices: clearNotices,
    setFieldError: setFieldError,
    focusFirstError: focusFirstError,
    errorText: errorText,
    setFlash: setFlash,
    takeFlash: takeFlash,
    openConfirm: openConfirm
  };

  // ------------------------------------------------------------ 保存失敗の注意
  /** COMMIT 後にブラウザへの保存だけ失敗したとき（repo.js の tx が通知）。画面を切り替えても残す */
  var SAVE_FAILED_TEXT = 'データをブラウザに保存できませんでした。この画面を閉じると、今回の登録・変更は失われます。' +
                         '管理者はエクスポートでデータを保存してください';
  function onSaveFailed() {
    if (document.querySelector('#app-notice [data-save-failed]')) return;   // 同じ注意を重ねて出さない
    showNotice(SAVE_FAILED_TEXT, 'error', true);
    var list = document.querySelectorAll('#app-notice .notice');
    list[list.length - 1].setAttribute('data-save-failed', '1');
  }

  // ------------------------------------------------------------ 起動
  function boot() {
    window.MiageteDB.open().then(function () {
      if (window.MiageteDB.warning) showNotice(window.MiageteDB.warning, 'error', true);
      bindLogin();
      bindTop();
      bindConfirm();
      window.addEventListener('miagete-save-failed', onSaveFailed);
      Object.keys(routes).forEach(function (k) { if (routes[k].bind) routes[k].bind(); });
      $('#btn-logout').addEventListener('click', logout);
      window.addEventListener('hashchange', route);
      route();
      document.body.setAttribute('data-ready', '1');
    }).catch(function (e) {
      showScreen('none');
      showNotice('起動できませんでした：' + (e && e.message ? e.message : e), 'error', true);
      if (window.console) console.error(e);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
