/* =====================================================================
 * ミアゲテ  form_parts.js — 入力画面の共通部品（SC03 新規加入・SC06 機種変更・SC07 オプション変更）
 *
 *  DOM 部品の組み立て（機種カード・プルダウン・チェックボックス）、入力チェック、
 *  利用者欄の読み取りなど、複数の画面で同じものを使う処理をまとめる。
 *  SQL はここに書かない。
 * ===================================================================== */
(function () {
  'use strict';

  var Rules = window.Rules;

  var F = {};

  // ------------------------------------------------------------ DOM の小さな部品
  F.$ = function (sel) { return document.querySelector(sel); };
  F.$$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

  F.el = function (tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'className') e.className = attrs[k];
      else if (k === 'dataset') Object.keys(attrs[k]).forEach(function (d) { e.dataset[d] = attrs[k][d]; });
      else e.setAttribute(k, attrs[k]);
    });
    if (text != null) e.textContent = text;
    return e;
  };

  F.fillSelect = function (sel, items, valueKey, labelFn, placeholder) {
    sel.textContent = '';
    if (placeholder) sel.appendChild(F.el('option', { value: '' }, placeholder));
    items.forEach(function (it) { sel.appendChild(F.el('option', { value: it[valueKey] }, labelFn(it))); });
  };

  F.radioValue = function (name) {
    var r = document.querySelector('input[name="' + name + '"]:checked');
    return r ? r.value : null;
  };

  F.setRadio = function (name, value) {
    var r = document.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (r) r.checked = true;
  };

  F.val = function (id) { return document.getElementById(id).value.trim(); };

  F.find = function (list, key, value) {
    for (var i = 0; i < list.length; i++) if (list[i][key] === value) return list[i];
    return null;
  };

  /** フォーム内のエラー表示をすべて消す */
  F.clearErrors = function (form) {
    form.querySelectorAll('.field-error').forEach(function (e) { e.hidden = true; e.textContent = ''; });
    form.querySelectorAll('.has-error').forEach(function (e) { e.classList.remove('has-error'); });
    form.querySelectorAll('[aria-invalid]').forEach(function (e) { e.removeAttribute('aria-invalid'); });
  };

  /** errors = {項目ID: 文言}。ids の順に表示し（エラーの無い項目は消す）、最初のエラーへスクロール。OK なら true */
  F.showErrors = function (form, ids, errors) {
    var ok = true;
    ids.forEach(function (id) {
      App.setFieldError(id, errors[id] || null);
      if (errors[id]) ok = false;
    });
    if (!ok) App.focusFirstError(form);
    return ok;
  };

  /** 画面内のお知らせ欄（「変更がありません」など）。text が空なら消す */
  F.setMessage = function (box, text, kind) {
    box.textContent = '';
    if (!text) return;
    var div = F.el('div', { className: 'notice notice-' + (kind || 'info'),
                            role: kind === 'error' ? 'alert' : 'status' }, text);
    box.appendChild(div);
  };

  // ------------------------------------------------------------ 表示用の文字列
  F.planLabel = function (p) {
    return p.plan_name + '（' + p.data_cap + '）' + Rules.yen(p.monthly_fee) + '/月';
  };
  F.optionLabel = function (o) {
    return o.option_name + '（' + (o.monthly_fee ? Rules.yen(o.monthly_fee) + '/月' : '無料') + '）';
  };

  // ------------------------------------------------------------ 機種・オプションの部品
  /**
   * 機種カードを並べる。currentCd の機種には「現在の機種」バッジを付ける（機種変更）。
   * onSelect(device_cd) はカードを押したときに呼ぶ。
   */
  F.renderDeviceCards = function (container, devices, currentCd, onSelect) {
    container.textContent = '';
    devices.forEach(function (d) {
      var card = F.el('button', { type: 'button', className: 'device-card', 'aria-pressed': 'false',
                                  dataset: { device: d.device_cd } });
      card.appendChild(F.el('span', { className: 'device-name' }, d.device_name));
      card.appendChild(F.el('span', { className: 'device-maker' }, d.maker));
      card.appendChild(F.el('span', { className: 'device-price' }, Rules.yen(d.min_price) + '〜'));
      if (d.device_cd === currentCd) card.appendChild(F.el('span', { className: 'badge-current' }, '現在の機種'));
      card.addEventListener('click', function () { onSelect(d.device_cd); });
      container.appendChild(card);
    });
  };

  F.markDevice = function (container, cd) {
    container.querySelectorAll('.device-card').forEach(function (c) {
      c.setAttribute('aria-pressed', String(c.dataset.device === cd));
    });
  };

  /**
   * オプションのチェックボックスを並べる。checked の中のものにチェック、
   * badgeCds の中のものに「契約中」バッジを付ける。
   */
  F.renderOptions = function (container, name, options, checked, badgeCds) {
    container.textContent = '';
    options.forEach(function (o) {
      var lb = F.el('label');
      var cb = F.el('input', { type: 'checkbox', name: name, value: o.option_cd });
      cb.checked = (checked || []).indexOf(o.option_cd) >= 0;
      lb.appendChild(cb);
      lb.appendChild(document.createTextNode(' ' + F.optionLabel(o)));
      if ((badgeCds || []).indexOf(o.option_cd) >= 0) lb.appendChild(F.el('span', { className: 'badge-current' }, '契約中'));
      container.appendChild(lb);
    });
  };

  F.checkedValues = function (name) {
    return F.$$('input[name="' + name + '"]:checked').map(function (c) { return c.value; });
  };

  // ------------------------------------------------------------ 入力チェック（設計書 第6.3節）
  /** 氏名（漢字）：1〜40文字 */
  F.checkName = function (v, label) {
    if (!v) return label + 'を入力してください';
    if (Rules.length(v) > 40) return label + 'は40文字以内で入力してください';
    return null;
  };
  F.checkKana = function (v) {
    if (!v) return 'カナを入力してください';
    if (!Rules.isKana(v)) return '全角カタカナとスペースで入力してください';
    return null;
  };
  F.checkZip = function (v) {
    if (!v) return '郵便番号を入力してください';
    return Rules.normalizeZip(v) ? null : '郵便番号は 999-9999 または7桁の数字で入力してください';
  };
  F.checkAddress = function (v) {
    if (!v) return '住所を入力してください';
    return Rules.length(v) > 120 ? '住所は120文字以内で入力してください' : null;
  };
  F.checkTel = function (v, required) {
    if (!v) return required ? '電話番号を入力してください' : null;
    return Rules.normalizeTel(v) ? null : '0から始まる10〜11桁の電話番号を入力してください';
  };
  F.checkBirth = function (v, adultOnly) {
    if (!v) return '生年月日を入力してください';
    var iso = Rules.parseDate(v);
    if (!iso) return '実在する日付を YYYY/MM/DD で入力してください（例：1985/04/12）';
    if (iso > Rules.today()) return '未来の日付は入力できません';
    if (adultOnly && Rules.age(iso) < 18) return '契約者は18歳以上の方に限ります';
    return null;
  };
  /** アクセサリ数量：0〜9 の整数 */
  F.isQty = function (q) { return Number.isInteger(q) && q >= 0 && q <= 9; };

  // ------------------------------------------------------------ 利用者欄（SC03 の⑤、SC06 の③）
  /**
   * 利用者欄の部品ID。prefix は SC03 が ''、SC06 が 'k-'。
   * ラジオの name は prefix の '-' を '_' にしたもの（line_user ／ k_line_user）。
   */
  F.userIds = function (prefix) {
    return {
      radio: prefix.replace(/-/g, '_') + 'line_user',
      box: prefix + 'user-other',
      name: prefix + 'u-name', kana: prefix + 'u-kana', birth: prefix + 'u-birth',
      relation: prefix + 'u-relation', note: prefix + 'u-filter-note'
    };
  };

  F.isUserOther = function (prefix) { return F.radioValue(F.userIds(prefix).radio) === 'OTHER'; };

  /** 「その他」のときだけ入力欄を出し、18歳未満ならあんしんフィルターをすすめる */
  F.toggleUser = function (prefix) {
    var ids = F.userIds(prefix);
    var other = F.isUserOther(prefix);
    document.getElementById(ids.box).hidden = !other;
    var iso = Rules.parseDate(F.val(ids.birth));
    document.getElementById(ids.note).hidden = !(other && iso && Rules.age(iso) < 18);
  };

  /** 利用者欄の入力チェック結果を errors に入れる（「その他」のときだけ） */
  F.validateUser = function (prefix, errors) {
    if (!F.isUserOther(prefix)) return;
    var ids = F.userIds(prefix);
    errors[ids.name] = F.checkName(F.val(ids.name), '利用者氏名');
    errors[ids.kana] = F.checkKana(F.val(ids.kana));
    errors[ids.birth] = F.checkBirth(F.val(ids.birth), false);
    if (!document.getElementById(ids.relation).value) errors[ids.relation] = '続柄を選択してください';
  };

  F.userErrorIds = function (prefix) {
    var ids = F.userIds(prefix);
    return [ids.name, ids.kana, ids.birth, ids.relation];
  };

  /** 利用者欄の値（保存用に整形）。「契約者と同じ」なら null */
  F.readUser = function (prefix) {
    if (!F.isUserOther(prefix)) return null;
    var ids = F.userIds(prefix);
    return {
      name: F.val(ids.name), kana: F.val(ids.kana), birth: Rules.parseDate(F.val(ids.birth)),
      relation: document.getElementById(ids.relation).value
    };
  };

  /** 利用者欄に値を入れる（機種変更の初期値＝現在の利用者） */
  F.writeUser = function (prefix, u) {
    var ids = F.userIds(prefix);
    F.setRadio(ids.radio, u ? 'OTHER' : 'SAME');
    document.getElementById(ids.name).value = u ? u.name : '';
    document.getElementById(ids.kana).value = u ? u.kana : '';
    document.getElementById(ids.birth).value = u ? Rules.formatDate(u.birth) : '';
    document.getElementById(ids.relation).value = u ? u.relation : '';
    F.toggleUser(prefix);
  };

  /** 利用者の表示文字列（確認ダイアログ・差分・契約情報） */
  F.userText = function (u, relationNames) {
    if (!u) return '契約者と同じ';
    return u.name + '（' + u.kana + '）　' + Rules.formatDate(u.birth) + '　' + (relationNames[u.relation] || '');
  };

  // ------------------------------------------------------------ 確認ダイアログの表
  /** 「項目／内容」の表（新規加入） */
  F.confirmTable = function (rows) {
    var table = F.el('table', { className: 'confirm-table' });
    rows.forEach(function (r) {
      var tr = F.el('tr');
      tr.appendChild(F.el('th', { scope: 'row' }, r[0]));
      tr.appendChild(F.el('td', null, r[1]));
      table.appendChild(tr);
    });
    return table;
  };

  /** 「項目／変更前／変更後」の差分表（機種変更・オプション変更） */
  F.diffTable = function (items) {
    var table = F.el('table', { className: 'confirm-table diff-table' });
    var head = F.el('thead');
    var htr = F.el('tr');
    ['項目', '変更前', '変更後'].forEach(function (h) { htr.appendChild(F.el('th', { scope: 'col' }, h)); });
    head.appendChild(htr);
    table.appendChild(head);
    var body = F.el('tbody');
    items.forEach(function (d) {
      var tr = F.el('tr');
      tr.appendChild(F.el('th', { scope: 'row' }, d.item));
      tr.appendChild(F.el('td', { className: 'diff-before' }, d.before));
      tr.appendChild(F.el('td', { className: 'diff-after' }, d.after));
      body.appendChild(tr);
    });
    table.appendChild(body);
    return table;
  };

  // ------------------------------------------------------------ 変更の確定（機種変更・オプション変更）
  /**
   * 楽観ロックの競合（他の端末で先に更新された）なら、照会（SC04）へ戻して理由を表示する。
   * それ以外のエラーはそのまま投げ直す（確認ダイアログの中に表示される）。
   */
  F.handleConflict = function (e) {
    if (e && e.name === 'ConflictError') {
      App.setFlash({ kind: 'conflict', message: e.message });
      App.go('inquiry');
      return;
    }
    throw e;
  };

  /** 一覧の表示（「、」でつなぐ。空なら「なし」） */
  F.listText = function (names) { return names.length ? names.join('、') : 'なし'; };

  /** 2つのコード一覧が同じ集合なら true（並び順は問わない） */
  F.sameSet = function (a, b) {
    if (a.length !== b.length) return false;
    var x = a.slice().sort(), y = b.slice().sort();
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  };

  // ------------------------------------------------------------ 一覧（管理画面 SC09・SC11・SC13）
  /**
   * 一覧の表に行を入れる。rows の各要素から cellsFn(row) → [セルの文字列] を作る。
   * attrsFn(row) → 行（tr）に付ける属性（data-* など）。onClick(row) は行のクリック・Enter キーで呼ぶ。
   */
  F.fillTable = function (table, rows, cellsFn, attrsFn, onClick) {
    var body = table.querySelector('tbody');
    body.textContent = '';
    rows.forEach(function (r) {
      var tr = F.el('tr', attrsFn ? attrsFn(r) : null);
      cellsFn(r).forEach(function (c) {
        var td = F.el('td', c && c.className ? { className: c.className } : null,
                      c && typeof c === 'object' ? c.text : c);
        tr.appendChild(td);
      });
      if (onClick) {
        tr.tabIndex = 0;
        tr.addEventListener('click', function () { onClick(r); });
        tr.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') onClick(r); });
      }
      body.appendChild(tr);
    });
  };

  /** ページ送り。ids = {prev, next, page}。総ページ数を返す */
  F.updatePager = function (ids, page, total, size) {
    var pages = Math.max(1, Math.ceil(total / size));
    document.getElementById(ids.page).textContent = page + ' / ' + pages + ' ページ';
    document.getElementById(ids.prev).disabled = page <= 1;
    document.getElementById(ids.next).disabled = page >= pages;
    return pages;
  };

  /** モーダルダイアログ（SC10・SC12・SC14）を開く／閉じる */
  F.openDialog = function (dlg) { if (!dlg.open) dlg.showModal(); };
  F.closeDialog = function (dlg) { if (dlg.open) dlg.close(); };

  window.FormParts = F;
})();
