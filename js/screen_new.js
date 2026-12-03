/* =====================================================================
 * ミアゲテ  screen_new.js — SC03 新規加入（1ページ）＋ SC08 確認ダイアログ（新規加入）
 *
 *  設計書 第6.3節。各行は「左：項目名、右：入力部品」。右側の料金サマリは入力のたびに更新する。
 *  登録 → 入力チェック → 確認ダイアログ → Repo.newContract（1トランザクション）→ SC05 契約情報。
 *  SQL はここに書かない（repo.js の関数を呼ぶ）。
 * ===================================================================== */
(function () {
  'use strict';

  var F = window.FormParts;
  var $ = F.$, $$ = F.$$, el = F.el, fillSelect = F.fillSelect, radioValue = F.radioValue, val = F.val, find = F.find;
  var Rules = window.Rules;

  var JUNIOR_PLAN = 'P_JR';         // ジュニアプラン選択時は…
  var FILTER_OPTION = 'O_FILTER';   // …あんしんフィルターを自動でチェック

  // 画面で使うマスタ（起動時・機種の種類を替えたときに読み込む）
  var m = {
    categories: [],   // [B08]
    settings: {},     // [B07]
    serviceNames: {}, // [B06] SERVICE_TYPE
    genderNames: {},  // [B06] GENDER
    relationNames: {},// [B06] RELATION
    idDocs: [],       // [B06] ID_DOC
    relations: [],    // [B06] RELATION
    devices: [], plans: [], options: [], accessories: [], colors: [], storages: []
  };
  var cur = { category: null, device: null };   // 選択中の機種の種類・機種

  function category() { return find(m.categories, 'category_cd', cur.category); }

  // ------------------------------------------------------------ 起動時（DB 準備後に1回）
  function bind() {
    var Repo = window.Repo;
    m.categories = Repo.categories();
    m.settings = Repo.settings();
    Repo.codes('SERVICE_TYPE').forEach(function (c) { m.serviceNames[c.code] = c.code_name; });
    Repo.codes('GENDER').forEach(function (c) { m.genderNames[c.code] = c.code_name; });
    m.idDocs = Repo.codes('ID_DOC');
    m.relations = Repo.codes('RELATION');
    m.relations.forEach(function (c) { m.relationNames[c.code] = c.code_name; });

    // 機種の種類タブ
    var tabs = $('#cat-tabs');
    m.categories.forEach(function (c) {
      var b = el('button', { type: 'button', role: 'tab', id: 'cat-' + c.category_cd, className: 'tab',
                             'aria-selected': 'false' }, c.category_name);
      b.addEventListener('click', function () { selectCategory(c.category_cd); });
      tabs.appendChild(b);
    });
    fillSelect($('#c-iddoc'), m.idDocs, 'code', function (c) { return c.code_name; }, '選択してください');
    fillSelect($('#u-relation'), m.relations, 'code', function (c) { return c.code_name; }, '選択してください');
    $('#sum-times').textContent = String(m.settings.INSTALLMENT_TIMES);

    var form = $('#new-form');
    form.addEventListener('input', updateSummary);
    form.addEventListener('change', updateSummary);
    $('#color').addEventListener('change', updateSummary);
    $('#storage').addEventListener('change', updateSummary);
    $('#plan').addEventListener('change', onPlanChange);
    $$('input[name=billing]').forEach(function (r) { r.addEventListener('change', toggleOthers); });
    $$('input[name=line_user]').forEach(function (r) { r.addEventListener('change', toggleOthers); });
    $('#u-birth').addEventListener('input', function () { F.toggleUser(''); });
    form.addEventListener('submit', function (ev) { ev.preventDefault(); onRegister(); });
    $('#btn-clear').addEventListener('click', resetForm);
  }

  // ------------------------------------------------------------ 画面を開いたとき
  function render() {
    resetForm();
  }

  /** 入力をすべて初期状態に戻す（機種の種類は先頭＝iPhone、機種・プランは未選択。仮決め A17） */
  function resetForm() {
    $('#new-form').reset();
    F.clearErrors($('#new-form'));
    selectCategory(m.categories[0].category_cd);
    toggleOthers();
  }

  // ------------------------------------------------------------ 機種の種類・機種
  /** 機種の種類を替える：機種・プラン・オプション・アクセサリをその種類だけにし、選択をリセット（T06） */
  function selectCategory(cd) {
    var Repo = window.Repo;
    cur.category = cd;
    cur.device = null;
    $$('#cat-tabs .tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.id === 'cat-' + cd)); });

    m.devices = Repo.devices(cd);
    F.renderDeviceCards($('#device'), m.devices, null, selectDevice);
    fillSelect($('#color'), [], 'color_cd', null, '機種を選んでください');
    fillSelect($('#storage'), [], 'storage_cd', null, '機種を選んでください');
    $('#color').disabled = true;
    $('#storage').disabled = true;
    m.colors = [];
    m.storages = [];

    // 料金プラン：種類に合うものだけ。選択はリセット
    m.plans = Repo.plans(cd);
    fillSelect($('#plan'), m.plans, 'plan_cd', F.planLabel, '選択してください');

    // 役務情報：iPhone・Android は初期値デュアル、シングル機器はシングル固定（デュアルはグレー表示）
    var dualOk = !!category().dual_ok;
    var dual = $('input[name=service_type][value=DUAL]');
    var single = $('input[name=service_type][value=SINGLE]');
    dual.disabled = !dualOk;
    dual.closest('label').classList.toggle('is-disabled', !dualOk);
    (dualOk ? dual : single).checked = true;
    $('#service-hint').textContent = dualOk
      ? 'デュアルは月額＋' + Rules.yen(m.settings.DUAL_FEE) + '。シングルにも変更できます'
      : 'シングル機器はシングルのみです';

    // オプション・アクセサリ：種類に合うものだけ
    m.options = Repo.options(cd);
    F.renderOptions($('#option-list'), 'option', m.options, [], []);
    m.accessories = Repo.accessories(cd);
    var al = $('#acc-list');
    al.textContent = '';
    m.accessories.forEach(function (a) {
      var row = el('label', { className: 'acc-item', for: 'acc-' + a.accessory_cd });
      row.appendChild(el('span', { className: 'acc-name' }, a.accessory_name));
      row.appendChild(el('span', { className: 'acc-price' }, Rules.yen(a.price)));
      row.appendChild(el('input', { type: 'number', id: 'acc-' + a.accessory_cd, min: '0', max: '9', step: '1',
                                    value: '0', dataset: { acc: a.accessory_cd } }));
      al.appendChild(row);
    });
    App.setFieldError('acc-list', null);
    updateSummary();
  }

  /** 機種を選ぶ：カラー・容量のプルダウンを用意し、先頭を初期選択 */
  function selectDevice(cd) {
    var Repo = window.Repo;
    cur.device = cd;
    F.markDevice($('#device'), cd);
    m.colors = Repo.colors(cd);
    m.storages = Repo.storages(cd);
    fillSelect($('#color'), m.colors, 'color_cd', function (c) { return c.color_name; });
    fillSelect($('#storage'), m.storages, 'storage_cd', function (s) {
      return s.storage_name + '　' + Rules.yen(s.price);
    });
    $('#color').disabled = false;
    $('#storage').disabled = false;
    App.setFieldError('device', null);
    updateSummary();
  }

  function onPlanChange() {
    if ($('#plan').value === JUNIOR_PLAN) {
      var f = $('input[name=option][value="' + FILTER_OPTION + '"]');
      if (f) f.checked = true;
    }
    updateSummary();
  }

  // ------------------------------------------------------------ 請求先・利用者の「その他」
  function toggleOthers() {
    $('#billing-other').hidden = radioValue('billing') !== 'OTHER';
    F.toggleUser('');
  }

  // ------------------------------------------------------------ 選択内容と料金
  function selectedAccessories() {
    return m.accessories.map(function (a) {
      var q = Number(document.getElementById('acc-' + a.accessory_cd).value || 0);
      return { accessory_cd: a.accessory_cd, name: a.accessory_name, price: a.price, qty: q };
    });
  }

  function selectedOptions() {
    return $$('input[name=option]:checked').map(function (c) { return find(m.options, 'option_cd', c.value); });
  }

  function calc() {
    var plan = find(m.plans, 'plan_cd', $('#plan').value);
    var storage = cur.device ? find(m.storages, 'storage_cd', $('#storage').value) : null;
    return Rules.calcNew({
      planFee: plan ? plan.monthly_fee : 0,
      optionFees: selectedOptions().map(function (o) { return o.monthly_fee; }),
      dual: radioValue('service_type') === 'DUAL',
      devicePrice: storage ? storage.price : 0,
      accessories: selectedAccessories().filter(function (a) { return a.qty > 0 && a.qty <= 9; })
    }, m.settings);
  }

  function updateSummary() {
    if (!cur.category) return;
    var r = calc();
    var set = function (id, n) { document.getElementById(id).textContent = Rules.yen(n); };
    set('sum-monthly', r.monthly);
    set('sum-plan', r.planFee);
    set('sum-option', r.optionTotal);
    set('sum-dual', r.dualFee);
    set('sum-installment', r.installment);
    set('sum-today', r.today);
    set('sum-acc', r.accessoryAmount);
    set('sum-fee', r.fee);
    set('sum-device', r.devicePrice);
  }

  // ------------------------------------------------------------ 入力チェック（設計書 第6.3節）
  var checkName = F.checkName, checkKana = F.checkKana, checkZip = F.checkZip, checkAddress = F.checkAddress,
      checkTel = F.checkTel, checkBirth = F.checkBirth;

  /** すべての項目をチェックし、エラーを項目の直下に表示する。エラーが無ければ true */
  function validate() {
    var e = {};
    if (!cur.device) e['device'] = '機種を選択してください';
    if (!$('#plan').value) e['plan'] = '料金プランを選択してください';
    var badAcc = selectedAccessories().filter(function (a) {
      return !F.isQty(a.qty);
    });
    if (badAcc.length) e['acc-list'] = 'アクセサリの数量は 0〜9 で入力してください';

    e['c-name'] = checkName(val('c-name'), '氏名');
    e['c-kana'] = checkKana(val('c-kana'));
    if (!radioValue('c_gender')) e['c-gender'] = '性別を選択してください';
    e['c-birth'] = checkBirth(val('c-birth'), true);
    e['c-zip'] = checkZip(val('c-zip'));
    e['c-address'] = checkAddress(val('c-address'));
    e['c-tel'] = checkTel(val('c-tel'), true);
    if (val('c-email') && !Rules.isEmail(val('c-email'))) e['c-email'] = 'メールアドレスの形式が正しくありません';
    if (!$('#c-iddoc').value) e['c-iddoc'] = '本人確認書類を選択してください';
    var pin = $('#c-pin').value, pin2 = $('#c-pin2').value;
    e['c-pin'] = Rules.checkPin(pin);
    if (!pin2) e['c-pin2'] = '確認のため、もう一度入力してください';
    else if (pin !== pin2) e['c-pin2'] = '暗証番号が一致しません';

    if (radioValue('billing') === 'OTHER') {
      e['b-name'] = checkName(val('b-name'), '請求先氏名');
      e['b-kana'] = checkKana(val('b-kana'));
      e['b-zip'] = checkZip(val('b-zip'));
      e['b-address'] = checkAddress(val('b-address'));
      e['b-tel'] = checkTel(val('b-tel'), false);
    }
    F.validateUser('', e);

    // 表示（エラーの無い項目は消す）
    var ids = ['device', 'plan', 'acc-list', 'c-name', 'c-kana', 'c-gender', 'c-birth', 'c-zip', 'c-address',
               'c-tel', 'c-email', 'c-iddoc', 'c-pin', 'c-pin2', 'b-name', 'b-kana', 'b-zip', 'b-address',
               'b-tel', 'u-name', 'u-kana', 'u-birth', 'u-relation'];
    return F.showErrors($('#new-form'), ids, e);
  }

  // ------------------------------------------------------------ 登録
  /** 画面の入力から Repo.newContract に渡す値を作る（保存用に整形） */
  function buildInput() {
    var r = calc();
    var billingOther = radioValue('billing') === 'OTHER';
    return {
      category_cd: cur.category,
      plan_cd: $('#plan').value,
      service_type: radioValue('service_type'),
      device_cd: cur.device,
      color_cd: $('#color').value,
      storage_cd: $('#storage').value,
      contractor: {
        name: val('c-name'), kana: val('c-kana'), birth: Rules.parseDate(val('c-birth')),
        gender: radioValue('c_gender'), zip: Rules.normalizeZip(val('c-zip')), address: val('c-address'),
        tel: Rules.normalizeTel(val('c-tel')), email: val('c-email') || null, id_doc: $('#c-iddoc').value
      },
      billing: billingOther ? {
        name: val('b-name'), kana: val('b-kana'), zip: Rules.normalizeZip(val('b-zip')),
        address: val('b-address'), tel: val('b-tel') ? Rules.normalizeTel(val('b-tel')) : null
      } : null,
      user: F.readUser(''),
      options: selectedOptions().map(function (o) { return o.option_cd; }),
      accessories: selectedAccessories().filter(function (a) { return a.qty > 0; }),
      amounts: { device: r.devicePrice, accessory: r.accessoryAmount, fee: r.fee, monthly: r.monthly }
    };
  }

  /** 確認ダイアログに出す「項目／内容」の表 */
  function confirmTable(input) {
    var dev = find(m.devices, 'device_cd', input.device_cd);
    var color = find(m.colors, 'color_cd', input.color_cd);
    var storage = find(m.storages, 'storage_cd', input.storage_cd);
    var plan = find(m.plans, 'plan_cd', input.plan_cd);
    var c = input.contractor, b = input.billing, u = input.user;
    var idDoc = find(m.idDocs, 'code', c.id_doc).code_name;
    var rows = [
      ['機種', category().category_name + '　' + dev.device_name + '（' + color.color_name + '／' +
               storage.storage_name + '）' + Rules.yen(storage.price)],
      ['料金プラン', plan.plan_name + '（' + plan.data_cap + '）' + Rules.yen(plan.monthly_fee) + '/月'],
      ['役務情報', m.serviceNames[input.service_type]],
      ['オプション', selectedOptions().map(function (o) { return o.option_name; }).join('、') || 'なし'],
      ['アクセサリ', input.accessories.map(function (a) { return a.name + ' ×' + a.qty; }).join('、') || 'なし'],
      ['契約者', c.name + '（' + c.kana + '）　' + m.genderNames[c.gender] + '　' + Rules.formatDate(c.birth)],
      ['住所', '〒' + c.zip + ' ' + c.address],
      ['連絡先', c.tel + (c.email ? '　' + c.email : '')],
      ['本人確認書類', idDoc],
      ['請求先', b ? b.name + '（' + b.kana + '）　〒' + b.zip + ' ' + b.address + (b.tel ? '　' + b.tel : '')
                   : '契約者と同じ'],
      ['利用者', F.userText(u, m.relationNames)]
    ];
    return F.confirmTable(rows);
  }

  function onRegister() {
    if (!validate()) return;
    var input = buildInput();
    var r = calc();
    var pin = $('#c-pin').value;
    App.openConfirm({
      title: '登録内容の確認',
      body: confirmTable(input),
      amounts: [['月額合計', Rules.yen(r.monthly), 'confirm-monthly'],
                ['本日のお支払い', Rules.yen(r.today), 'confirm-today']],
      okLabel: 'この内容で登録する',
      onOk: function () {
        return window.MiageteDB.sha256(pin).then(function (hash) {
          input.pin_hash = hash;
          return window.Repo.newContract(input, App.getUser());
        }).then(function (res) {
          App.setState('contractId', res.contractId);
          App.setFlash({ kind: 'new', phoneNo: res.phoneNo, orderNo: res.orderNo });
          App.go('contract');
        });
      }
    });
  }

  App.registerRoute('new', { roles: ['ADMIN', 'STAFF'], bind: bind, render: render });
})();
