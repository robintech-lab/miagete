/* =====================================================================
 * ミアゲテ  screen_kihen.js — SC06 機種変更（1ページ）＋ SC08 確認ダイアログ（差分）
 *
 *  設計書 第6.6節・第6.8節。初期値は現在の契約内容。変更できるのは機種・料金プラン・役務情報・
 *  オプション・利用者。機種の種類が変わるとプランは選び直し、合わないオプション・アクセサリは解除する。
 *  変更 → 入力チェック → 差分（無ければ「変更がありません」）→ 確認ダイアログ →
 *  Repo.changeDevice（1トランザクション＋楽観ロック）→ SC05。競合したら SC04 照会へ戻す。
 *  SQL はここに書かない（repo.js の関数を呼ぶ）。
 * ===================================================================== */
(function () {
  'use strict';

  var F = window.FormParts;
  var $ = F.$, $$ = F.$$, find = F.find, radioValue = F.radioValue;
  var Rules = window.Rules;
  var P = 'k-';   // 利用者欄の部品IDの接頭辞

  var m = {
    categories: [], settings: {}, serviceNames: {}, relationNames: {},
    devices: [], plans: [], options: [], accessories: [], colors: [], storages: []
  };
  var cur = { category: null, device: null };
  var before = null;   // 画面を開いたときの契約内容（差分の「変更前」と楽観ロックの version）

  function category() { return find(m.categories, 'category_cd', cur.category); }

  // ------------------------------------------------------------ 起動時（DB 準備後に1回）
  function bind() {
    var Repo = window.Repo;
    m.categories = Repo.categories();
    Repo.codes('SERVICE_TYPE').forEach(function (c) { m.serviceNames[c.code] = c.code_name; });
    var relations = Repo.codes('RELATION');
    relations.forEach(function (c) { m.relationNames[c.code] = c.code_name; });

    var tabs = $('#k-cat-tabs');
    m.categories.forEach(function (c) {
      var b = F.el('button', { type: 'button', role: 'tab', id: 'k-cat-' + c.category_cd, className: 'tab',
                               'aria-selected': 'false' }, c.category_name);
      b.addEventListener('click', function () { if (c.category_cd !== cur.category) selectCategory(c.category_cd); });
      tabs.appendChild(b);
    });
    F.fillSelect($('#k-u-relation'), relations, 'code', function (c) { return c.code_name; }, '選択してください');

    var form = $('#k-form');
    form.addEventListener('input', updateSummary);
    form.addEventListener('change', updateSummary);
    $$('input[name=k_line_user]').forEach(function (r) {
      r.addEventListener('change', function () { F.toggleUser(P); });
    });
    $('#k-u-birth').addEventListener('input', function () { F.toggleUser(P); });
    form.addEventListener('submit', function (ev) { ev.preventDefault(); onSubmit(); });
    $('#btn-k-cancel').addEventListener('click', function () { App.go('contract'); });
  }

  // ------------------------------------------------------------ 画面を開いたとき
  function render() {
    var id = App.getState('contractId');
    var info = id ? window.Repo.contractInfo(id) : null;
    if (!info || info.summary.status !== 'ACTIVE') {
      setTimeout(function () { App.go(info ? 'contract' : 'top'); }, 0);
      return;
    }
    var s = info.summary, d = info.detail;
    m.settings = window.Repo.settings();
    $('#k-sum-times').textContent = String(m.settings.INSTALLMENT_TIMES);
    before = {
      contractId: s.contract_id, version: s.version,
      category: s.category_cd, categoryName: s.category_name,
      device: s.device_cd, color: s.color_cd, storage: s.storage_cd, devicePrice: s.device_price,
      deviceText: s.device_name + '（' + s.color_name + '／' + s.storage_name + '）',
      plan: s.plan_cd, planName: s.plan_name, service: s.service_type,
      options: info.options.map(function (o) { return o.option_cd; }),
      optionNames: info.options.map(function (o) { return o.option_name; }),
      accessories: info.accessories,
      user: d.same_flg ? null : { name: d.u_name, kana: d.u_kana, birth: d.u_birth, relation: d.u_relation }
    };
    $('#k-phone').textContent = Rules.formatPhone(s.phone_no);
    $('#k-name').textContent = s.contractor_name + '（' + s.contractor_kana + '）';
    $('#k-plan-current').textContent = '現在：' + s.plan_name;

    F.clearErrors($('#k-form'));
    F.setMessage($('#k-message'), null);
    F.writeUser(P, before.user);
    selectCategory(before.category, true);
  }

  // ------------------------------------------------------------ 機種の種類・機種
  /**
   * 機種の種類を替える。initial は画面を開いたとき（現在の契約内容を初期値にする）。
   * 種類が変わったらプランは未選択に戻す（T12）。役務情報は第6.6節のとおり自動で切り替える。
   */
  function selectCategory(cd, initial) {
    var Repo = window.Repo;
    var prev = category();
    var keepOptions = initial ? before.options : F.checkedValues('k_option');
    cur.category = cd;
    cur.device = null;
    $$('#k-cat-tabs .tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.id === 'k-cat-' + cd)); });

    m.devices = Repo.devices(cd);
    F.renderDeviceCards($('#k-device'), m.devices, before.device, function (dcd) { selectDevice(dcd); });
    F.fillSelect($('#k-color'), [], 'color_cd', null, '機種を選んでください');
    F.fillSelect($('#k-storage'), [], 'storage_cd', null, '機種を選んでください');
    $('#k-color').disabled = true;
    $('#k-storage').disabled = true;
    m.colors = [];
    m.storages = [];

    m.plans = Repo.plans(cd);
    F.fillSelect($('#k-plan'), m.plans, 'plan_cd', F.planLabel, '選択してください');
    if (initial) $('#k-plan').value = before.plan;

    // 役務情報：シングル機器はシングル固定。シングル機器 → スマホはデュアル、スマホ同士は今の選択を保つ
    var dualOk = !!category().dual_ok;
    var dual = $('input[name=k_service_type][value=DUAL]');
    var single = $('input[name=k_service_type][value=SINGLE]');
    var selected = radioValue('k_service_type');
    dual.disabled = !dualOk;
    dual.closest('label').classList.toggle('is-disabled', !dualOk);
    if (!dualOk) single.checked = true;
    else if (initial) F.setRadio('k_service_type', before.service);
    else if (!prev || !prev.dual_ok || !selected) dual.checked = true;
    $('#k-service-hint').textContent = dualOk
      ? 'デュアルは月額＋' + Rules.yen(m.settings.DUAL_FEE) + '。シングルにも変更できます'
      : 'シングル機器はシングルのみです';

    // オプション：種類に合うものだけ。選んでいたもののうち、新しい種類でも使えるものは残す
    m.options = Repo.options(cd);
    F.renderOptions($('#k-option-list'), 'k_option', m.options, keepOptions, before.options);
    m.accessories = Repo.accessories(cd);
    updateReleaseNote();

    if (initial) selectDevice(before.device, true);
    else updateSummary();
  }

  /** 機種を選ぶ：カラー・容量のプルダウンを用意する（現在の機種なら現在のカラー・容量を初期選択） */
  function selectDevice(cd, initial) {
    var Repo = window.Repo;
    cur.device = cd;
    F.markDevice($('#k-device'), cd);
    m.colors = Repo.colors(cd);
    m.storages = Repo.storages(cd);
    F.fillSelect($('#k-color'), m.colors, 'color_cd', function (c) { return c.color_name; });
    F.fillSelect($('#k-storage'), m.storages, 'storage_cd', function (s) {
      return s.storage_name + '　' + Rules.yen(s.price);
    });
    if (cd === before.device) {
      $('#k-color').value = before.color;
      $('#k-storage').value = before.storage;
    }
    $('#k-color').disabled = false;
    $('#k-storage').disabled = false;
    if (!initial) App.setFieldError('k-device', null);
    updateSummary();
  }

  // ------------------------------------------------------------ 解除されるオプション・アクセサリ
  function releasedOptions() {
    return before.optionNames.filter(function (n, i) { return !find(m.options, 'option_cd', before.options[i]); });
  }
  function keptAccessories() {
    return before.accessories.filter(function (a) { return !!find(m.accessories, 'accessory_cd', a.accessory_cd); });
  }
  function releasedAccessories() {
    return before.accessories.filter(function (a) { return !find(m.accessories, 'accessory_cd', a.accessory_cd); });
  }

  function updateReleaseNote() {
    var names = releasedOptions().concat(releasedAccessories().map(function (a) { return a.accessory_name; }));
    var note = $('#k-release-note');
    note.hidden = !names.length;
    note.textContent = names.length
      ? '機種の種類が変わるため、次のオプション・アクセサリは解除されます：' + names.join('、') : '';
  }

  // ------------------------------------------------------------ 選択内容と料金
  function deviceChanged() {
    return cur.device !== before.device || $('#k-color').value !== before.color ||
           $('#k-storage').value !== before.storage;
  }

  function selectedOptions() {
    return m.options.filter(function (o) { return F.checkedValues('k_option').indexOf(o.option_cd) >= 0; });
  }

  function calc() {
    var plan = find(m.plans, 'plan_cd', $('#k-plan').value);
    var changed = deviceChanged();
    var storage = cur.device ? find(m.storages, 'storage_cd', $('#k-storage').value) : null;
    var price = !cur.device ? 0 : (changed ? (storage ? storage.price : 0) : before.devicePrice);
    return Rules.calcChange('KIHEN', {
      planFee: plan ? plan.monthly_fee : 0,
      optionFees: selectedOptions().map(function (o) { return o.monthly_fee; }),
      dual: radioValue('k_service_type') === 'DUAL',
      devicePrice: price,
      deviceChanged: changed,
      accessories: []                       // 機種変更ではアクセサリを購入しない（Q3）
    }, m.settings);
  }

  function updateSummary() {
    if (!before || !cur.category) return;
    var r = calc();
    var set = function (id, n) { document.getElementById(id).textContent = Rules.yen(n); };
    set('k-sum-monthly', r.monthly);
    set('k-sum-plan', r.planFee);
    set('k-sum-option', r.optionTotal);
    set('k-sum-dual', r.dualFee);
    set('k-sum-installment', r.installment);
    set('k-sum-today', r.today);
    set('k-sum-fee', r.fee);
    set('k-sum-device', r.devicePrice);
  }

  // ------------------------------------------------------------ 入力チェック・差分
  function validate() {
    var e = {};
    if (!cur.device) e['k-device'] = '機種を選択してください';
    if (!$('#k-plan').value) {
      e['k-plan'] = category().category_cd !== before.category
        ? '機種の種類が変わったため、料金プランを選び直してください' : '料金プランを選択してください';
    }
    F.validateUser(P, e);
    return F.showErrors($('#k-form'), ['k-device', 'k-plan'].concat(F.userErrorIds(P)), e);
  }

  /** 差分（仮決め A23）：機種・役務情報・料金プラン・オプション・アクセサリ・利用者 */
  function diff() {
    var dev = find(m.devices, 'device_cd', cur.device);
    var color = find(m.colors, 'color_cd', $('#k-color').value);
    var storage = find(m.storages, 'storage_cd', $('#k-storage').value);
    var plan = find(m.plans, 'plan_cd', $('#k-plan').value);
    var service = radioValue('k_service_type');
    var opts = selectedOptions();
    var sameOpts = F.sameSet(before.options, opts.map(function (o) { return o.option_cd; }));
    var accText = function (list) {
      return F.listText(list.map(function (a) { return a.accessory_name + ' ×' + a.qty; }));
    };
    var beforeOpt = F.listText(before.optionNames);
    var beforeAcc = accText(before.accessories);
    return Rules.diffItems([
      ['機種', before.deviceText,
       deviceChanged() ? dev.device_name + '（' + color.color_name + '／' + storage.storage_name + '）' : before.deviceText],
      ['役務情報', m.serviceNames[before.service], m.serviceNames[service]],
      ['料金プラン', before.planName, plan.plan_name],
      ['オプション', beforeOpt, sameOpts ? beforeOpt : F.listText(opts.map(function (o) { return o.option_name; }))],
      ['アクセサリ', beforeAcc, releasedAccessories().length ? accText(keptAccessories()) : beforeAcc],
      ['利用者', F.userText(before.user, m.relationNames), F.userText(F.readUser(P), m.relationNames)]
    ]);
  }

  // ------------------------------------------------------------ 変更
  function onSubmit() {
    F.setMessage($('#k-message'), null);
    if (!validate()) return;
    var items = diff();
    if (!items.length) {
      F.setMessage($('#k-message'), '変更がありません。変更する項目を選んでください', 'info');
      $('#k-message').scrollIntoView({ block: 'center' });
      return;
    }
    var r = calc();
    var input = {
      category_cd: cur.category,
      plan_cd: $('#k-plan').value,
      service_type: radioValue('k_service_type'),
      deviceChanged: deviceChanged(),
      device_cd: cur.device,
      color_cd: $('#k-color').value,
      storage_cd: $('#k-storage').value,
      options: selectedOptions().map(function (o) { return o.option_cd; }),
      user: F.readUser(P),
      amounts: { device: r.devicePrice, fee: r.fee, monthly: r.monthly },
      details: items
    };
    var amounts = [['変更後の月額', Rules.yen(r.monthly), 'confirm-monthly'],
                   ['本日のお支払い', Rules.yen(r.today), 'confirm-today']];
    if (r.devicePrice) amounts.push(['端末代金（総額）', Rules.yen(r.devicePrice), 'confirm-device']);
    App.openConfirm({
      title: '機種変更の確認',
      body: F.diffTable(items),
      amounts: amounts,
      okLabel: 'この内容で変更する',
      onOk: function () {
        return window.Repo.changeDevice(before.contractId, before.version, input, App.getUser())
          .then(function (res) {
            App.setFlash({ kind: 'kihen', orderNo: res.orderNo,
                           items: items.map(function (d) { return d.item; }) });
            App.go('contract');
          }, F.handleConflict);
      }
    });
  }

  App.registerRoute('kihen', { roles: ['ADMIN', 'STAFF'], bind: bind, render: render });
})();
