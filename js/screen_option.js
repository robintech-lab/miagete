/* =====================================================================
 * ミアゲテ  screen_option.js — SC07 オプション変更（1ページ）＋ SC08 確認ダイアログ（差分）
 *
 *  設計書 第6.7節・第6.8節。機種は表示のみ。変更できるのは料金プラン・オプション・アクセサリ保有数。
 *  アクセサリは「変更後の保有数」を入力し、増えた分だけ計上する（仮決め A22）。事務手数料は FEE_OPTION。
 *  変更 → 入力チェック → 差分（無ければ「変更がありません」）→ 確認ダイアログ →
 *  Repo.changeOption（1トランザクション＋楽観ロック）→ SC05。競合したら SC04 照会へ戻す。
 *  SQL はここに書かない（repo.js の関数を呼ぶ）。
 * ===================================================================== */
(function () {
  'use strict';

  var F = window.FormParts;
  var $ = F.$, find = F.find;
  var Rules = window.Rules;

  var m = { settings: {}, plans: [], options: [], accessories: [] };
  var before = null;   // 画面を開いたときの契約内容（差分の「変更前」と楽観ロックの version）

  function bind() {
    var form = $('#o-form');
    form.addEventListener('input', updateSummary);
    form.addEventListener('change', updateSummary);
    form.addEventListener('submit', function (ev) { ev.preventDefault(); onSubmit(); });
    $('#btn-o-cancel').addEventListener('click', function () { App.go('contract'); });
  }

  // ------------------------------------------------------------ 画面を開いたとき
  function render() {
    var Repo = window.Repo;
    var id = App.getState('contractId');
    var info = id ? Repo.contractInfo(id) : null;
    if (!info || info.summary.status !== 'ACTIVE') {
      setTimeout(function () { App.go(info ? 'contract' : 'top'); }, 0);
      return;
    }
    var s = info.summary;
    m.settings = Repo.settings();
    $('#o-sum-times').textContent = String(m.settings.INSTALLMENT_TIMES);
    var qty = {};
    info.accessories.forEach(function (a) { qty[a.accessory_cd] = a.qty; });
    before = {
      contractId: s.contract_id, version: s.version, category: s.category_cd,
      plan: s.plan_cd, planName: s.plan_name, service: s.service_type, devicePrice: s.device_price,
      options: info.options.map(function (o) { return o.option_cd; }),
      optionNames: info.options.map(function (o) { return o.option_name; }),
      accessories: info.accessories, qty: qty
    };
    $('#o-phone').textContent = Rules.formatPhone(s.phone_no);
    $('#o-name').textContent = s.contractor_name + '（' + s.contractor_kana + '）';
    $('#o-device').textContent = s.category_name + '　' + s.device_name + '（' + s.color_name + '／' + s.storage_name + '）';

    // 料金プラン：機種の種類に合うものだけ。初期値は現在のプラン
    m.plans = Repo.plans(s.category_cd);
    F.fillSelect($('#o-plan'), m.plans, 'plan_cd', F.planLabel);
    $('#o-plan').value = before.plan;
    $('#o-plan-current').textContent = '現在：' + s.plan_name;

    // オプション：契約中のものにチェックと「契約中」バッジ
    m.options = Repo.options(s.category_cd);
    F.renderOptions($('#o-option-list'), 'o_option', m.options, before.options, before.options);

    // アクセサリ：保有数を入力（初期値は現在の数）。横に現在の数
    m.accessories = Repo.accessories(s.category_cd);
    var al = $('#o-acc-list');
    al.textContent = '';
    m.accessories.forEach(function (a) {
      var n = qty[a.accessory_cd] || 0;
      var row = F.el('label', { className: 'acc-item', for: 'o-acc-' + a.accessory_cd });
      row.appendChild(F.el('span', { className: 'acc-name' }, a.accessory_name));
      row.appendChild(F.el('span', { className: 'acc-price' }, Rules.yen(a.price)));
      row.appendChild(F.el('input', { type: 'number', id: 'o-acc-' + a.accessory_cd, min: '0', max: '9', step: '1',
                                      value: String(n), dataset: { acc: a.accessory_cd } }));
      row.appendChild(F.el('span', { className: 'acc-current', id: 'o-acc-' + a.accessory_cd + '-current' },
                           '現在 ' + n + '個'));
      al.appendChild(row);
    });

    F.clearErrors($('#o-form'));
    F.setMessage($('#o-message'), null);
    updateSummary();
  }

  // ------------------------------------------------------------ 選択内容と料金
  function selectedOptions() {
    return m.options.filter(function (o) { return F.checkedValues('o_option').indexOf(o.option_cd) >= 0; });
  }

  /** アクセサリごとの {accessory_cd, name, price, before: 現在の数, after: 入力した数} */
  function accessoryRows() {
    return m.accessories.map(function (a) {
      var v = document.getElementById('o-acc-' + a.accessory_cd).value;
      return { accessory_cd: a.accessory_cd, name: a.accessory_name, price: a.price,
               before: before.qty[a.accessory_cd] || 0, after: v === '' ? NaN : Number(v) };
    });
  }

  function calc() {
    var plan = find(m.plans, 'plan_cd', $('#o-plan').value);
    return Rules.calcChange('OPTION', {
      planFee: plan ? plan.monthly_fee : 0,
      optionFees: selectedOptions().map(function (o) { return o.monthly_fee; }),
      dual: before.service === 'DUAL',
      devicePrice: before.devicePrice,
      deviceChanged: false,
      accessories: accessoryRows().filter(function (a) { return F.isQty(a.after); })
    }, m.settings);
  }

  function updateSummary() {
    if (!before) return;
    var r = calc();
    var set = function (id, n) { document.getElementById(id).textContent = Rules.yen(n); };
    set('o-sum-monthly', r.monthly);
    set('o-sum-plan', r.planFee);
    set('o-sum-option', r.optionTotal);
    set('o-sum-dual', r.dualFee);
    set('o-sum-installment', r.installment);
    set('o-sum-today', r.today);
    set('o-sum-acc', r.accessoryAmount);
    set('o-sum-fee', r.fee);
  }

  // ------------------------------------------------------------ 入力チェック・差分
  function validate() {
    var e = {};
    if (!$('#o-plan').value) e['o-plan'] = '料金プランを選択してください';
    if (accessoryRows().some(function (a) { return !F.isQty(a.after); })) {
      e['o-acc-list'] = 'アクセサリの保有数は 0〜9 で入力してください';
    }
    return F.showErrors($('#o-form'), ['o-plan', 'o-acc-list'], e);
  }

  /** 差分（仮決め A23）：料金プラン・オプション・アクセサリ */
  function diff() {
    var plan = find(m.plans, 'plan_cd', $('#o-plan').value);
    var opts = selectedOptions();
    var beforeOpt = F.listText(before.optionNames);
    var sameOpts = F.sameSet(before.options, opts.map(function (o) { return o.option_cd; }));
    var rows = accessoryRows();
    var accText = function (key) {
      return F.listText(rows.filter(function (a) { return a[key] > 0; })
                            .map(function (a) { return a.name + ' ×' + a[key]; }));
    };
    return Rules.diffItems([
      ['料金プラン', before.planName, plan.plan_name],
      ['オプション', beforeOpt, sameOpts ? beforeOpt : F.listText(opts.map(function (o) { return o.option_name; }))],
      ['アクセサリ', accText('before'), accText('after')]
    ]);
  }

  // ------------------------------------------------------------ 変更
  function onSubmit() {
    F.setMessage($('#o-message'), null);
    if (!validate()) return;
    var items = diff();
    if (!items.length) {
      F.setMessage($('#o-message'), '変更がありません。変更する項目を選んでください', 'info');
      $('#o-message').scrollIntoView({ block: 'center' });
      return;
    }
    var r = calc();
    var input = {
      plan_cd: $('#o-plan').value,
      options: selectedOptions().map(function (o) { return o.option_cd; }),
      accessories: accessoryRows().map(function (a) { return { accessory_cd: a.accessory_cd, qty: a.after }; }),
      amounts: { accessory: r.accessoryAmount, fee: r.fee, monthly: r.monthly },
      details: items
    };
    App.openConfirm({
      title: 'オプション変更の確認',
      body: F.diffTable(items),
      amounts: [['変更後の月額', Rules.yen(r.monthly), 'confirm-monthly'],
                ['本日のお支払い', Rules.yen(r.today), 'confirm-today']],
      okLabel: 'この内容で変更する',
      onOk: function () {
        return window.Repo.changeOption(before.contractId, before.version, input, App.getUser())
          .then(function (res) {
            App.setFlash({ kind: 'option', orderNo: res.orderNo,
                           items: items.map(function (d) { return d.item; }) });
            App.go('contract');
          }, F.handleConflict);
      }
    });
  }

  App.registerRoute('option', { roles: ['ADMIN', 'STAFF'], bind: bind, render: render });
})();
