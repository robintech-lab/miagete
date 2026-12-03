/* =====================================================================
 * ミアゲテ  screen_admin_stores.js — SC11 店舗管理 ＋ SC12 店舗登録・編集（管理者のみ）
 *
 *  設計書 第6.10節。キーワード検索、20件／ページ。有効店舗が上限（MAX_STORES＝100）なら「追加」をグレー表示
 *  （上限は DB トリガー trg_store_limit でも保証）。店舗コードは自動採番（削除済みの番号は再利用しない）。
 *  削除は論理削除で、所属店員もトリガーで論理削除される。契約は残る。
 *  SQL はここに書かない（repo.js の関数を呼ぶ）。
 * ===================================================================== */
(function () {
  'use strict';

  var F = window.FormParts;
  var $ = F.$;
  var Rules = window.Rules;

  var state = { keyword: '', page: 1 };
  var editing = null;   // 編集中の店舗（新規なら null）
  var PAGER = { prev: 'st-prev', next: 'st-next', page: 'st-page' };
  var FIELDS = ['sd-name', 'sd-pref', 'sd-address', 'sd-tel'];

  function bind() {
    F.fillSelect($('#sd-pref'), Rules.PREFS.map(function (p) { return { v: p }; }), 'v',
                 function (p) { return p.v; }, '選択してください');
    $('#st-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      state.keyword = F.val('st-keyword');
      state.page = 1;
      load();
    });
    $('#st-prev').addEventListener('click', function () { state.page--; load(); });
    $('#st-next').addEventListener('click', function () { state.page++; load(); });
    $('#btn-st-add').addEventListener('click', function () { openEdit(null); });
    $('#sd-form').addEventListener('submit', function (ev) { ev.preventDefault(); onSave(); });
    $('#btn-sd-cancel').addEventListener('click', function () { F.closeDialog($('#store-dialog')); });
    $('#btn-sd-delete').addEventListener('click', onDelete);
  }

  function render() { load(); }

  function load() {
    var Repo = window.Repo;
    var r = Repo.storeList(state.keyword, state.page);
    var pages = Math.max(1, Math.ceil(r.total / Repo.PAGE_STORES));
    if (state.page > pages) { state.page = pages; r = Repo.storeList(state.keyword, state.page); }
    $('#st-total').textContent = '全' + r.total + '件';
    F.fillTable($('#st-table'), r.rows, function (s) {
      return [s.store_cd, s.store_name, s.pref, s.address, s.tel,
              { text: String(s.staff_cnt), className: 'num' }, { text: String(s.contract_cnt), className: 'num' },
              s.status === 'OPEN' ? '営業中' : { text: '停止', className: 'text-error' }];
    }, function (s) {
      return { dataset: { storeCd: s.store_cd } };
    }, openEdit);
    $('#st-empty').hidden = r.rows.length > 0;
    F.updatePager(PAGER, state.page, r.total, Repo.PAGE_STORES);

    // 上限（キーワードに関係なく有効店舗の総数で判定する）
    var max = Repo.settings().MAX_STORES;
    var all = Repo.storeOptions().length;
    var full = all >= max;
    $('#btn-st-add').disabled = full;
    $('#st-add-note').textContent = full
      ? '店舗数が上限（' + max + '店舗）に達しているため、追加できません。追加するには、先に不要な店舗を削除してください'
      : '有効店舗 ' + all + '／' + max + '店舗';
  }

  // ------------------------------------------------------------ SC12 店舗登録・編集
  function openEdit(store) {
    editing = store;
    var form = $('#sd-form');
    form.reset();
    F.clearErrors(form);
    F.setMessage($('#sd-error'), null);
    $('#sd-title').textContent = store ? '店舗の編集' : '店舗の登録';
    $('#sd-code').textContent = store ? store.store_cd : window.Repo.nextStoreCd();
    $('#btn-sd-delete').hidden = !store;
    if (store) {
      $('#sd-name').value = store.store_name;
      $('#sd-pref').value = store.pref;
      $('#sd-address').value = store.address;
      $('#sd-tel').value = store.tel;
      F.setRadio('sd_status', store.status);
    }
    F.openDialog($('#store-dialog'));
    $('#sd-name').focus();
  }

  function validate() {
    var e = {};
    e['sd-name'] = F.checkName(F.val('sd-name'), '店舗名');
    if (!$('#sd-pref').value) e['sd-pref'] = '都道府県を選択してください';
    e['sd-address'] = F.checkAddress(F.val('sd-address'));
    e['sd-tel'] = F.checkTel(F.val('sd-tel'), true);
    return F.showErrors($('#sd-form'), FIELDS, e);
  }

  function onSave() {
    F.setMessage($('#sd-error'), null);
    if (!validate()) return;
    var s = {
      store_name: F.val('sd-name'), pref: $('#sd-pref').value, address: F.val('sd-address'),
      tel: F.val('sd-tel'), status: F.radioValue('sd_status')
    };
    var btn = $('#btn-sd-save');
    btn.disabled = true;
    var user = App.getUser();
    var p = editing ? window.Repo.updateStore(editing.store_id, s, user) : window.Repo.addStore(s, user);
    p.then(function () {
      F.closeDialog($('#store-dialog'));
      load();
    }, function (e) {
      F.setMessage($('#sd-error'), App.errorText(e), 'error');
    }).then(function () { btn.disabled = false; });
  }

  function onDelete() {
    var s = editing;
    App.openConfirm({
      title: '店舗削除の確認',
      body: F.el('p', null, '「' + s.store_cd + '　' + s.store_name + '」を削除します。所属店員 ' + s.staff_cnt +
                           ' 名も削除されます。契約は残ります（受付店舗の表示はそのまま）。'),
      okLabel: '削除する',
      onOk: function () {
        return window.Repo.deleteStore(s.store_id, App.getUser()).then(function () {
          F.closeDialog($('#store-dialog'));
          load();
        });
      }
    });
  }

  App.registerRoute('stores', { roles: ['ADMIN'], bind: bind, render: render });
})();
