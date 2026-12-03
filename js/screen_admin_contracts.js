/* =====================================================================
 * ミアゲテ  screen_admin_contracts.js — SC09 契約一覧 ＋ SC10 契約詳細・受付履歴（管理者のみ）
 *
 *  設計書 第6.10節。キーワード（電話番号・氏名・カナ）と店舗（本部を含む：仮決め A26）で検索、50件／ページ。
 *  行をクリックすると SC10（ダイアログ）：契約内容・請求先・利用者・受付履歴（変更前後の差分）。
 *  暗証番号がロックされていれば「暗証番号ロック解除」（D04、Q9）。契約の変更はここではしない。
 *  SQL はここに書かない（repo.js の関数を呼ぶ）。
 * ===================================================================== */
(function () {
  'use strict';

  var F = window.FormParts;
  var $ = F.$;
  var Rules = window.Rules;

  var names = { SERVICE_TYPE: {}, GENDER: {}, RELATION: {}, CONTRACT_STATUS: {}, ORDER_TYPE: {} };
  var STATUS_TEXT = { ACTIVE: '有効', SUSPENDED: '利用停止', CANCELLED: '解約' };
  // 受付種別の表示（コードマスタの「新規契約」は画面の用語「新規加入」にそろえる）
  var ORDER_TEXT = { NEW: '新規加入', KIHEN: '機種変更', OPTION: 'オプション変更' };
  var state = { keyword: '', storeId: null, page: 1 };
  var current = null;   // SC10 で表示中の契約ID
  var PAGER = { prev: 'cl-prev', next: 'cl-next', page: 'cl-page' };

  function bind() {
    Object.keys(names).forEach(function (type) {
      window.Repo.codes(type).forEach(function (c) { names[type][c.code] = c.code_name; });
    });
    $('#cl-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      state.keyword = F.val('cl-keyword');
      var v = $('#cl-store').value;
      state.storeId = v === '' ? null : Number(v);
      state.page = 1;
      load();
    });
    $('#cl-prev').addEventListener('click', function () { state.page--; load(); });
    $('#cl-next').addEventListener('click', function () { state.page++; load(); });
    $('#btn-cd-close').addEventListener('click', function () { F.closeDialog($('#contract-dialog')); });
    $('#btn-cd-unlock').addEventListener('click', onUnlock);
  }

  function render() {
    // 店舗のプルダウン（全店舗／本部／各店舗）。店舗の増減を反映するため毎回作り直す
    var sel = $('#cl-store');
    var keep = sel.value;
    sel.textContent = '';
    sel.appendChild(F.el('option', { value: '' }, '全店舗'));
    sel.appendChild(F.el('option', { value: '0' }, '本部（管理者受付）'));
    window.Repo.storeOptions().forEach(function (s) {
      sel.appendChild(F.el('option', { value: String(s.store_id) }, s.store_cd + '　' + s.store_name));
    });
    sel.value = keep;
    if (sel.value !== keep) sel.value = '';
    load();
  }

  function statusText(s) { return names.CONTRACT_STATUS[s] || STATUS_TEXT[s] || s; }

  function load() {
    var r = window.Repo.contractList(state.keyword, state.storeId, state.page);
    var pages = Math.max(1, Math.ceil(r.total / window.Repo.PAGE_CONTRACTS));
    if (state.page > pages) { state.page = pages; r = window.Repo.contractList(state.keyword, state.storeId, state.page); }
    $('#cl-total').textContent = '全' + r.total + '件';
    F.fillTable($('#cl-table'), r.rows, function (c) {
      return [Rules.formatPhone(c.phone_no), c.contractor_name, c.device_name, c.plan_name, c.store_name,
              statusText(c.status), Rules.formatDateTime(c.updated_at)];
    }, function (c) {
      return { dataset: { contract: String(c.contract_id) } };
    }, function (c) { openDetail(c.contract_id); });
    $('#cl-empty').hidden = r.rows.length > 0;
    F.updatePager(PAGER, state.page, r.total, window.Repo.PAGE_CONTRACTS);
  }

  // ------------------------------------------------------------ SC10 契約詳細・受付履歴
  function text(id, v) { document.getElementById(id).textContent = v == null ? '' : v; }

  function openDetail(contractId) {
    var info = window.Repo.contractInfo(contractId);
    if (!info) return;
    current = contractId;
    var s = info.summary, d = info.detail;
    F.setMessage($('#cd-message'), null);
    text('cd-phone', Rules.formatPhone(s.phone_no));
    text('cd-status', statusText(s.status));
    text('cd-device', s.category_name + '　' + s.device_name + '（' + s.color_name + '／' + s.storage_name + '）');
    text('cd-service', names.SERVICE_TYPE[s.service_type]);
    text('cd-plan', s.plan_name + '（' + s.data_cap + '・' + Rules.yen(s.plan_fee) + '/月）');
    text('cd-name', s.contractor_name + '（' + s.contractor_kana + '）　' + (names.GENDER[d.gender] || ''));
    text('cd-birth', Rules.formatDate(d.birth_date));
    text('cd-address', '〒' + d.zip + ' ' + d.address + '　' + d.tel);
    text('cd-options', F.listText(info.options.map(function (o) { return o.option_name; })));
    text('cd-accessories', F.listText(info.accessories.map(function (a) { return a.accessory_name + ' ×' + a.qty; })));
    text('cd-billing', d.b_same_flg ? '契約者と同じ'
      : d.b_name + '（' + d.b_kana + '）　〒' + d.b_zip + ' ' + d.b_address + (d.b_tel ? '　' + d.b_tel : ''));
    text('cd-user', d.same_flg ? '契約者と同じ'
      : F.userText({ name: d.u_name, kana: d.u_kana, birth: d.u_birth, relation: d.u_relation }, names.RELATION));
    text('cd-store', s.store_name);
    text('cd-date', Rules.formatDate(s.contract_date));
    renderPin();
    renderHistory(window.Repo.contractHistory(contractId));
    F.openDialog($('#contract-dialog'));
  }

  function renderPin() {
    var lock = window.Repo.pinLock(current);
    text('cd-pin-state', lock.locked
      ? 'ロック中（' + lock.failCount + '回連続で誤り）'
      : 'ロックされていません' + (lock.failCount ? '（連続誤り ' + lock.failCount + '回）' : ''));
    $('#cd-pin-state').classList.toggle('text-error', lock.locked);
    $('#btn-cd-unlock').hidden = !lock.locked;
  }

  /** 受付履歴：受付ごとに「日時・種別・担当・店舗」と差分表 */
  function renderHistory(list) {
    var box = $('#cd-history');
    box.textContent = '';
    if (!list.length) { box.appendChild(F.el('p', { className: 'list-empty' }, '受付履歴はありません')); return; }
    list.forEach(function (o) {
      var item = F.el('div', { className: 'history-item' });
      var head = F.el('div', { className: 'history-head' });
      head.appendChild(F.el('strong', null, ORDER_TEXT[o.order_type] || names.ORDER_TYPE[o.order_type] || o.order_type));
      head.appendChild(F.el('span', null, Rules.formatDateTime(o.order_at)));
      head.appendChild(F.el('span', null, '受付番号 ' + o.order_no));
      head.appendChild(F.el('span', null, '担当 ' + o.operator_name + '（' + o.store_name + '）'));
      item.appendChild(head);
      if (o.details.length) item.appendChild(F.diffTable(o.details));
      box.appendChild(item);
    });
  }

  function onUnlock() {
    var id = current;
    App.openConfirm({
      title: '暗証番号ロック解除の確認',
      body: F.el('p', null, '電話番号 ' + $('#cd-phone').textContent + ' の暗証番号ロックを解除します。' +
                           'お客様ご本人であることを確認してから解除してください。'),
      okLabel: 'ロックを解除する',
      onOk: function () {
        return window.Repo.unlockPin(id, App.getUser()).then(function () {
          renderPin();
          F.setMessage($('#cd-message'), '暗証番号ロックを解除しました', 'success');
        });
      }
    });
  }

  App.registerRoute('contracts', { roles: ['ADMIN'], bind: bind, render: render });
})();
