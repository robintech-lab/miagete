/* =====================================================================
 * ミアゲテ  screen_contract.js — SC05 契約情報（新規加入後・照会後の共通画面）
 *
 *  設計書 第6.5節。表示する契約の ID は App の状態（sessionStorage）に持ち、再読込しても同じ契約を出す。
 *  機種変更（SC06）・オプション変更（SC07）はここから開始し、完了後ここに戻る。
 *  解約・利用停止中の回線は変更ボタンをグレーにする（仮決め A19）。
 * ===================================================================== */
(function () {
  'use strict';

  var $ = function (sel) { return document.querySelector(sel); };
  var Rules = window.Rules;
  var names = { SERVICE_TYPE: {}, GENDER: {}, RELATION: {} };
  var STATUS_TEXT = { SUSPENDED: '利用停止中', CANCELLED: '解約済み' };
  var CHANGE_TEXT = { kihen: '機種変更', option: 'オプション変更' };

  function text(id, value) { document.getElementById(id).textContent = value == null ? '' : value; }

  function bind() {
    Object.keys(names).forEach(function (type) {
      window.Repo.codes(type).forEach(function (c) { names[type][c.code] = c.code_name; });
    });
    $('#btn-kihen').addEventListener('click', function () { App.go('kihen'); });
    $('#btn-option').addEventListener('click', function () { App.go('option'); });
    $('#btn-print').addEventListener('click', function () { window.print(); });
    $('#btn-to-top').addEventListener('click', function () { App.go('top'); });
  }

  function render() {
    var id = App.getState('contractId');
    var info = id ? window.Repo.contractInfo(id) : null;
    if (!info) {
      // 表示する契約が無い（直接 URL を開いた等）：受付トップへ
      setTimeout(function () { App.go('top'); }, 0);
      return;
    }
    var s = info.summary, d = info.detail;

    // 完了メッセージ（新規加入・変更の直後だけ）
    var flash = App.takeFlash();
    var msg = $('#ci-message');
    if (flash && flash.kind === 'new') {
      msg.textContent = '登録が完了しました。電話番号 ' + Rules.formatPhone(flash.phoneNo) +
                        ' を払い出しました（受付番号 ' + flash.orderNo + '）';
      msg.hidden = false;
    } else if (flash && CHANGE_TEXT[flash.kind]) {
      msg.textContent = CHANGE_TEXT[flash.kind] + 'が完了しました（受付番号 ' + flash.orderNo + '）。' +
                        '変更項目：' + flash.items.join('・');
      msg.hidden = false;
    } else {
      msg.hidden = true;
      msg.textContent = '';
    }

    text('ci-phone', Rules.formatPhone(s.phone_no));
    text('ci-device', s.device_name + '（' + s.color_name + '／' + s.storage_name + '）');
    text('ci-service', names.SERVICE_TYPE[s.service_type]);
    text('ci-plan', s.plan_name + '（' + s.data_cap + '・' + Rules.yen(s.plan_fee) + '/月）');
    text('ci-name', s.contractor_name + '（' + s.contractor_kana + '）');
    text('ci-birth', Rules.formatDate(d.birth_date));
    text('ci-address', '〒' + d.zip + ' ' + d.address);

    // 詳細
    text('ci-gender', names.GENDER[d.gender]);
    text('ci-options', info.options.map(function (o) {
      return o.option_name + (o.monthly_fee ? '（' + Rules.yen(o.monthly_fee) + '/月）' : '');
    }).join('、') || 'なし');
    text('ci-accessories', info.accessories.map(function (a) {
      return a.accessory_name + ' ×' + a.qty;
    }).join('、') || 'なし');
    text('ci-billing', d.b_same_flg ? '契約者と同じ'
      : d.b_name + '（' + d.b_kana + '）　〒' + d.b_zip + ' ' + d.b_address + (d.b_tel ? '　' + d.b_tel : ''));
    text('ci-user', d.same_flg ? '契約者と同じ'
      : d.u_name + '（' + d.u_kana + '）　' + Rules.formatDate(d.u_birth) + '　' + (names.RELATION[d.u_relation] || ''));
    text('ci-store', s.store_name);
    text('ci-date', Rules.formatDate(s.contract_date));
    $('#ci-details').open = false;

    // 解約・利用停止中の回線は変更できない
    var active = s.status === 'ACTIVE';
    var note = $('#ci-status-note');
    note.hidden = active;
    note.textContent = active ? '' : 'この回線は' + (STATUS_TEXT[s.status] || s.status) + 'のため変更できません';
    $('#btn-kihen').disabled = !active;
    $('#btn-option').disabled = !active;
  }

  App.registerRoute('contract', { roles: ['ADMIN', 'STAFF'], bind: bind, render: render });
})();
