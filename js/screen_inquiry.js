/* =====================================================================
 * ミアゲテ  screen_inquiry.js — SC04 照会（電話番号＋暗証番号）
 *
 *  設計書 第6.4節。認証OKで SC05 契約情報へ。暗証番号を PIN_LOCK_COUNT 回（5回）続けて誤るとロック。
 *  解約・利用停止中の回線は、暗証番号が正しければ SC05 を表示し、変更はさせない（仮決め A19）。
 *  機種変更・オプション変更が楽観ロックで競合したときも、ここに戻して理由を表示する。
 *  SQL はここに書かない（repo.js の関数を呼ぶ）。
 * ===================================================================== */
(function () {
  'use strict';

  var F = window.FormParts;
  var $ = F.$;
  var busy = false;

  function message(text) { F.setMessage($('#inq-message'), text, 'error'); }

  /** 照会できなかった理由 → 画面に出す文言 */
  function failMessage(r) {
    if (r.reason === 'LOCKED') {
      return '暗証番号を' + r.lockCount + '回続けて間違えたため、ロックされています。管理者にお問い合わせください';
    }
    return '電話番号または暗証番号が正しくありません' +
           (r.remaining ? '（あと' + r.remaining + '回間違えるとロックされます）' : '');
  }

  /** 入力チェック（形式の誤りは失敗回数に数えない）。OK なら {phone, pin} */
  function validate() {
    var phone = F.val('inq-phone').replace(/[-\s]/g, '');
    var pin = $('#inq-pin').value;
    var e = {};
    if (!phone) e['inq-phone'] = '電話番号を入力してください';
    else if (!/^020\d{8}$/.test(phone)) e['inq-phone'] = '電話番号は 020 から始まる11桁で入力してください';
    if (!pin) e['inq-pin'] = '暗証番号を入力してください';
    else if (!/^\d{4}$/.test(pin)) e['inq-pin'] = '暗証番号は数字4桁で入力してください';
    return F.showErrors($('#inq-form'), ['inq-phone', 'inq-pin'], e) ? { phone: phone, pin: pin } : null;
  }

  function submit(ev) {
    ev.preventDefault();
    if (busy) return;
    message(null);
    var v = validate();
    if (!v) return;
    busy = true;
    $('#btn-inquiry').disabled = true;
    window.MiageteDB.sha256(v.pin).then(function (hash) {
      return window.Repo.inquiry(v.phone, hash, App.getUser());
    }).then(function (r) {
      if (r.ok || r.reason === 'INACTIVE') {
        App.setState('contractId', r.contractId);
        App.go('contract');
      } else {
        $('#inq-pin').value = '';
        message(failMessage(r));
        $('#inq-pin').focus();
      }
    }).catch(function (e) {
      message('照会でエラーが発生しました：' + App.errorText(e));
      if (window.console) console.error(e);
    }).then(function () {
      busy = false;
      $('#btn-inquiry').disabled = false;
    });
  }

  function bind() {
    $('#inq-form').addEventListener('submit', submit);
    $('#btn-inq-back').addEventListener('click', function () { App.go('top'); });
  }

  function render() {
    $('#inq-form').reset();
    F.clearErrors($('#inq-form'));
    // 楽観ロックの競合で戻ってきたときは、その理由を表示する
    var flash = App.takeFlash();
    message(flash && flash.kind === 'conflict' ? flash.message : null);
    setTimeout(function () { $('#inq-phone').focus(); }, 0);
  }

  App.registerRoute('inquiry', { roles: ['ADMIN', 'STAFF'], bind: bind, render: render });
})();
