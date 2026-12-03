/* =====================================================================
 * ミアゲテ  rules.js — 業務ルール（画面に依存しない純関数）
 *
 *  入力チェック・料金計算・表示の整形。DOM も DB も触らないので、E2E から直接テストできる。
 *  チェックの内容は設計書 第6.3節、料金計算は第8.2節。
 * ===================================================================== */
(function () {
  'use strict';

  var R = {};

  // ------------------------------------------------------------ 文字の種類
  /** 全角カタカナ（長音・中黒を含む）と、半角／全角スペースだけなら true */
  R.isKana = function (s) {
    return typeof s === 'string' && /^[゠-ヿ　 ]+$/.test(s) && /[ァ-ヺ]/.test(s);
  };

  /** 文字数（サロゲートペアを1文字と数える） */
  R.length = function (s) { return Array.from(s || '').length; };

  // ------------------------------------------------------------ 日付・年齢
  /** 'YYYY/MM/DD' を検査し、実在する日付なら 'YYYY-MM-DD'、そうでなければ null */
  R.parseDate = function (s) {
    var m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(s || '');
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var dt = new Date(y, mo - 1, d);
    if (y < 1900 || dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return m[1] + '-' + m[2] + '-' + m[3];
  };

  /** 今日（ローカル時刻）の 'YYYY-MM-DD' */
  R.today = function () {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  };

  /** 満年齢（birthIso・todayIso は 'YYYY-MM-DD'）。誕生日当日に1つ増える */
  R.age = function (birthIso, todayIso) {
    var b = birthIso.split('-').map(Number), t = (todayIso || R.today()).split('-').map(Number);
    var a = t[0] - b[0];
    if (t[1] < b[1] || (t[1] === b[1] && t[2] < b[2])) a--;
    return a;
  };

  // ------------------------------------------------------------ 郵便番号・電話・メール
  /** 999-9999 または7桁数字なら '999-9999'、そうでなければ null */
  R.normalizeZip = function (s) {
    var m = /^(\d{3})-?(\d{4})$/.exec((s || '').trim());
    return m ? m[1] + '-' + m[2] : null;
  };

  /** ハイフンを除いて0から始まる10〜11桁なら数字だけの文字列、そうでなければ null */
  R.normalizeTel = function (s) {
    var t = (s || '').replace(/[-\s]/g, '');
    return /^0\d{9,10}$/.test(t) ? t : null;
  };

  R.isEmail = function (s) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s || '');
  };

  // ------------------------------------------------------------ 暗証番号
  /** 問題なければ null、だめならエラー文言（数字4桁、同一数字と 1234 は不可） */
  R.checkPin = function (pin) {
    if (!/^\d{4}$/.test(pin || '')) return '暗証番号は数字4桁で入力してください';
    if (/^(\d)\1{3}$/.test(pin)) return '同じ数字4つ（0000・1111 など）は使えません';
    if (pin === '1234') return '1234 は使えません';
    return null;
  };

  // ------------------------------------------------------------ 管理機能（ステップ5）
  /** 都道府県（店舗の登録・編集のプルダウン。仮決め A25） */
  R.PREFS = ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県',
    '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
    '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県',
    '三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県',
    '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県',
    '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'];

  /** 店員のパスワード：4〜32文字（仮決め A27）。問題なければ null */
  R.checkPassword = function (pw) {
    if (!pw) return 'パスワードを入力してください';
    var n = R.length(pw);
    if (n < 4 || n > 32) return 'パスワードは4〜32文字で入力してください';
    return null;
  };

  /** 日時 'YYYY-MM-DD HH:MM:SS' → 'YYYY/MM/DD HH:MM' */
  R.formatDateTime = function (s) {
    return s ? String(s).slice(0, 16).replace(/-/g, '/') : '';
  };

  // ------------------------------------------------------------ 料金計算（設計書 第8.2節）
  /**
   * 新規加入の料金。
   *  sel = {planFee, optionFees: [月額], dual: true/false, devicePrice, accessories: [{price, qty}]}
   *  st  = {DUAL_FEE, FEE_NEW, INSTALLMENT_TIMES}（m_setting の値）
   *  月額合計 = プラン + Σオプション + デュアル料金 + ceil(端末代金 / 分割回数)
   *  本日のお支払い = Σ(アクセサリ数量 × 単価) + 事務手数料
   */
  R.calcNew = function (sel, st) {
    var times = Number(st.INSTALLMENT_TIMES) || 1;
    var installment = sel.devicePrice ? Math.ceil(sel.devicePrice / times) : 0;
    var optionTotal = (sel.optionFees || []).reduce(function (a, b) { return a + Number(b); }, 0);
    var dualFee = sel.dual ? Number(st.DUAL_FEE) : 0;
    var accessoryAmount = (sel.accessories || []).reduce(function (a, x) {
      return a + Number(x.price) * Number(x.qty || 0);
    }, 0);
    var fee = Number(st.FEE_NEW);
    return {
      planFee: Number(sel.planFee || 0),
      optionTotal: optionTotal,
      dualFee: dualFee,
      installment: installment,
      devicePrice: Number(sel.devicePrice || 0),
      monthly: Number(sel.planFee || 0) + optionTotal + dualFee + installment,
      accessoryAmount: accessoryAmount,
      fee: fee,
      today: accessoryAmount + fee
    };
  };

  /**
   * 機種変更・オプション変更の料金（設計書 第8.2節、仮決め A20〜A22）。
   *  kind = 'KIHEN' | 'OPTION'
   *  sel = {planFee, optionFees: [月額], dual, devicePrice: 変更後に使う端末の価格,
   *         deviceChanged: 機種・カラー・容量が変わったか, accessories: [{price, before, after}]}
   *  月額目安 = プラン + Σオプション + デュアル料金 + ceil(変更後の端末代金 / 分割回数)
   *  端末代金 = 機種変更で機種が変わったときだけ計上
   *  アクセサリ = 増えた分だけ計上（減らしても返金なし）
   *  事務手数料 = 機種変更 FEE_KIHEN、オプション変更 FEE_OPTION
   */
  R.calcChange = function (kind, sel, st) {
    var times = Number(st.INSTALLMENT_TIMES) || 1;
    var installment = sel.devicePrice ? Math.ceil(sel.devicePrice / times) : 0;
    var optionTotal = (sel.optionFees || []).reduce(function (a, b) { return a + Number(b); }, 0);
    var dualFee = sel.dual ? Number(st.DUAL_FEE) : 0;
    var accessoryAmount = (sel.accessories || []).reduce(function (a, x) {
      return a + Number(x.price) * Math.max(0, Number(x.after || 0) - Number(x.before || 0));
    }, 0);
    var fee = Number(kind === 'KIHEN' ? st.FEE_KIHEN : st.FEE_OPTION);
    var planFee = Number(sel.planFee || 0);
    return {
      planFee: planFee,
      optionTotal: optionTotal,
      dualFee: dualFee,
      installment: installment,
      devicePrice: kind === 'KIHEN' && sel.deviceChanged ? Number(sel.devicePrice || 0) : 0,
      monthly: planFee + optionTotal + dualFee + installment,
      accessoryAmount: accessoryAmount,
      fee: fee,
      today: accessoryAmount + fee
    };
  };

  /**
   * 変更の差分（仮決め A23）。rows = [[項目名, 変更前の表示, 変更後の表示]]
   * 変わった項目だけを [{item, before, after}] で返す。空なら「変更がありません」。
   */
  R.diffItems = function (rows) {
    return rows.filter(function (r) { return r[1] !== r[2]; })
               .map(function (r) { return { item: r[0], before: r[1], after: r[2] }; });
  };

  // ------------------------------------------------------------ 表示の整形
  R.yen = function (n) {
    return '¥' + Number(n || 0).toLocaleString('ja-JP');
  };

  /** 02012345678 → 020-1234-5678 */
  R.formatPhone = function (p) {
    return p && p.length === 11 ? p.slice(0, 3) + '-' + p.slice(3, 7) + '-' + p.slice(7) : (p || '');
  };

  /** 1990-05-20 → 1990/05/20 */
  R.formatDate = function (iso) {
    return iso ? String(iso).slice(0, 10).replace(/-/g, '/') : '';
  };

  window.Rules = R;
})();
