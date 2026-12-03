/* =====================================================================
 * ミアゲテ  screen_admin_staff.js — SC13 店員管理 ＋ SC14 店員登録・編集（管理者のみ）
 *
 *  設計書 第6.10節。店舗をプルダウンで選び、その店舗の店員を一覧表示。店員数が上限
 *  （MAX_STAFF_PER_STORE＝10）なら「追加」をグレー表示（DB トリガー trg_staff_limit でも保証）。
 *  店員IDは自動採番。パスワードは SHA-256 で保存し、編集時は入力したときだけ変更する（仮決め A27）。
 *  パスワード初期化（1234）はログインのロックも解除する。
 *  SQL はここに書かない（repo.js の関数を呼ぶ）。
 * ===================================================================== */
(function () {
  'use strict';

  var F = window.FormParts;
  var $ = F.$;
  var Rules = window.Rules;

  var roleNames = {};
  var editing = null;     // 編集中の店員（新規なら null）
  var FIELDS = ['fd-name', 'fd-kana', 'fd-pw'];

  function storeId() { return Number($('#sf-store').value); }
  function storeLabel() {
    var o = $('#sf-store').selectedOptions[0];
    return o ? o.textContent : '';
  }

  function bind() {
    window.Repo.codes('STAFF_ROLE').forEach(function (c) { roleNames[c.code] = c.code_name; });
    $('#sf-store').addEventListener('change', load);
    $('#btn-sf-add').addEventListener('click', function () { openEdit(null); });
    $('#fd-form').addEventListener('submit', function (ev) { ev.preventDefault(); onSave(); });
    $('#btn-fd-cancel').addEventListener('click', function () { F.closeDialog($('#staff-dialog')); });
    $('#btn-fd-reset').addEventListener('click', onReset);
    $('#btn-fd-delete').addEventListener('click', onDelete);
  }

  function render() {
    // 店舗のプルダウン（店舗の増減を反映するため毎回作り直す。選択中の店舗は保つ）
    var sel = $('#sf-store');
    var keep = sel.value;
    F.fillSelect(sel, window.Repo.storeOptions(), 'store_id', function (s) {
      return s.store_cd + '　' + s.store_name + (s.status === 'OPEN' ? '' : '（停止中）');
    });
    if (keep) sel.value = keep;
    if (!sel.value && sel.options.length) sel.selectedIndex = 0;
    load();
  }

  function statusCell(s) {
    if (s.status !== 'ACTIVE') return { text: '無効', className: 'text-sub' };
    if (s.locked) return { text: 'ロック中', className: 'text-error' };
    return '有効';
  }

  function load() {
    var Repo = window.Repo;
    if (!$('#sf-store').value) return;
    var rows = Repo.staffList(storeId());
    var max = Repo.settings().MAX_STAFF_PER_STORE;
    $('#sf-total').textContent = rows.length + '名（上限 ' + max + '名）';
    F.fillTable($('#sf-table'), rows, function (s) {
      return [s.login_id, s.staff_name, s.staff_kana, roleNames[s.staff_role] || s.staff_role, statusCell(s),
              s.last_login_at ? Rules.formatDateTime(s.last_login_at) : '－'];
    }, function (s) {
      return { dataset: { login: s.login_id } };
    }, openEdit);
    $('#sf-empty').hidden = rows.length > 0;
    var full = rows.length >= max;
    $('#btn-sf-add').disabled = full;
    $('#sf-add-note').textContent = full
      ? 'この店舗の店員数が上限（' + max + '名）に達しているため、追加できません。追加するには、先に不要な店員を削除してください'
      : '';
  }

  // ------------------------------------------------------------ SC14 店員登録・編集
  function openEdit(staff) {
    editing = staff;
    var form = $('#fd-form');
    form.reset();
    F.clearErrors(form);
    F.setMessage($('#fd-error'), null);
    $('#fd-title').textContent = staff ? '店員の編集' : '店員の登録';
    $('#fd-store').textContent = storeLabel();
    $('#fd-id').textContent = staff ? staff.login_id : window.Repo.nextStaffId(storeId());
    $('#fd-pw-req').hidden = !!staff;
    $('#fd-pw-hint').textContent = staff ? '変更する場合だけ入力してください（4〜32文字）' : '4〜32文字';
    $('#btn-fd-reset').hidden = !staff;
    $('#btn-fd-delete').hidden = !staff;
    if (staff) {
      $('#fd-name').value = staff.staff_name;
      $('#fd-kana').value = staff.staff_kana;
      F.setRadio('fd_role', staff.staff_role);
      F.setRadio('fd_status', staff.status);
    }
    F.openDialog($('#staff-dialog'));
    $('#fd-name').focus();
  }

  function validate() {
    var e = {};
    e['fd-name'] = F.checkName(F.val('fd-name'), '氏名');
    e['fd-kana'] = F.checkKana(F.val('fd-kana'));
    var pw = $('#fd-pw').value;
    if (!editing || pw) e['fd-pw'] = Rules.checkPassword(pw);
    return F.showErrors($('#fd-form'), FIELDS, e);
  }

  function onSave() {
    F.setMessage($('#fd-error'), null);
    if (!validate()) return;
    var pw = $('#fd-pw').value;
    var btn = $('#btn-fd-save');
    btn.disabled = true;
    var user = App.getUser();
    var hashP = pw ? window.MiageteDB.sha256(pw) : Promise.resolve(null);
    hashP.then(function (hash) {
      var f = { staff_name: F.val('fd-name'), staff_kana: F.val('fd-kana'), staff_role: F.radioValue('fd_role'),
                status: F.radioValue('fd_status'), password_hash: hash };
      return editing ? window.Repo.updateStaff(editing.staff_id, f, user) : window.Repo.addStaff(storeId(), f, user);
    }).then(function () {
      F.closeDialog($('#staff-dialog'));
      load();
    }, function (e) {
      F.setMessage($('#fd-error'), App.errorText(e), 'error');
    }).then(function () { btn.disabled = false; });
  }

  function onReset() {
    var s = editing;
    App.openConfirm({
      title: 'パスワード初期化の確認',
      body: F.el('p', null, '「' + s.login_id + '　' + s.staff_name + '」のパスワードを 1234 に戻します。' +
                           'ログインのロックも解除されます。'),
      okLabel: '初期化する',
      onOk: function () {
        return window.Repo.resetStaffPassword(s.staff_id, App.getUser()).then(function () {
          F.closeDialog($('#staff-dialog'));
          load();
        });
      }
    });
  }

  function onDelete() {
    var s = editing;
    App.openConfirm({
      title: '店員削除の確認',
      body: F.el('p', null, '「' + s.login_id + '　' + s.staff_name + '」を削除します。この店員はログインできなくなります。' +
                           '店員IDは再利用しません。'),
      okLabel: '削除する',
      onOk: function () {
        return window.Repo.deleteStaff(s.staff_id, App.getUser()).then(function () {
          F.closeDialog($('#staff-dialog'));
          load();
        });
      }
    });
  }

  App.registerRoute('staff', { roles: ['ADMIN'], bind: bind, render: render });
})();
