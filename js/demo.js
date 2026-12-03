/* =====================================================================
 * ミアゲテ  demo.js — 自動デモの再生（作業計画「自動デモ仕様」、仮決め A28〜A30）
 *
 *  受付トップの「自動デモ」→ 確認ダイアログ → データを初期状態に戻す → js/demo_scenario.js を順に再生。
 *  ・画面上部の字幕バーに説明、画面下部の操作バーで 一時停止／再開・速度（0.5／1／2倍）・停止
 *  ・操作する項目は枠で強調し、文字は1文字ずつ入力する（input・change イベントを出すので、
 *    料金サマリなどは手で操作したときと同じように更新される）
 *  ・再生中は、操作バー以外のクリック・キー入力を受け付けない（A30）。停止するとその画面のまま手動に戻る
 *  ・操作はログイン中のユーザーとして行う（A29）。初期化後にそのユーザーが居なければ開始しない
 *  ・テスト・capture.py 用に speed: 'max'（待ち時間なし）と onShot(name)（スクリーンショットの差し込み口）
 *  SQL はここに書かない（repo.js の関数を呼ぶ）。
 * ===================================================================== */
(function () {
  'use strict';

  var ACTIONS = ['click', 'type', 'select', 'radio', 'check', 'wait', 'caption', 'shot'];
  var NEED_TARGET = ['click', 'type', 'select', 'radio', 'check'];
  var NEED_VALUE = ['type', 'select', 'shot'];
  // 1倍速のときの時間（ミリ秒）
  var LEAD = 1000;            // 強調表示してから操作するまで
  var CHAR = 180;            // 1文字の入力間隔
  var DEFAULT_WAIT = { click: 1800, type: 1000, select: 1400, radio: 1400, check: 1400, wait: 1000, caption: 3000, shot: 0 };
  var TARGET_TIMEOUT = 5000; // 操作対象が表示されるまで待つ上限（画面の切り替え待ち）
  var END_TEXT = '自動デモは以上です。ここからは自由に操作できます';
  var BLOCK_EVENTS = ['click', 'dblclick', 'auxclick', 'contextmenu', 'mousedown', 'mouseup', 'pointerdown',
                      'pointerup', 'touchstart', 'keydown', 'keypress', 'keyup', 'beforeinput', 'cancel'];

  var $ = function (sel) { return document.querySelector(sel); };

  var Demo = {
    state: 'idle',          // idle／running／paused／done／stopped／error
    speed: 1,               // 0.5／1／2／'max'
    defaultSpeed: 1,        // 「自動デモ」ボタンで開始したときの速度（テスト・capture.py は 'max'）
    stepIndex: -1,          // 実行中のステップ（0 から）
    lastError: null,
    onShot: function () {}, // shot のときに呼ぶ（Promise を返せば、終わるまで待ってから次へ進む）
    start: start,
    pause: pause,
    resume: resume,
    setSpeed: setSpeed,
    stop: stop,
    checkScenario: checkScenario,
    estimateSeconds: estimateSeconds
  };

  function Stop() {}        // 停止の合図（ステップの途中で打ち切るために投げる）

  function isActive() { return Demo.state === 'running' || Demo.state === 'paused'; }
  function isMax() { return Demo.speed === 'max'; }

  // ------------------------------------------------------------ 待ち時間（一時停止・速度・停止に対応）
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function checkStop() { if (!isActive()) throw new Stop(); }

  /** 1倍速で base ミリ秒に当たる時間だけ待つ。一時停止中は進まず、速度を変えるとすぐに反映される */
  async function delay(base) {
    checkStop();
    if (isMax()) { await sleep(0); checkStop(); return; }
    var remain = base;
    var last = performance.now();
    while (remain > 0) {
      await sleep(Math.min(40, Math.max(1, remain)));
      checkStop();
      var now = performance.now();
      if (Demo.state === 'running' && !isMax()) remain -= (now - last) * Demo.speed;
      else if (isMax()) remain = 0;
      last = now;
    }
  }

  async function waitWhilePaused() {
    while (Demo.state === 'paused') await sleep(50);
    checkStop();
  }

  // ------------------------------------------------------------ 操作対象
  function visible(el) {
    if (!el.getClientRects().length) return false;
    return window.getComputedStyle(el).visibility !== 'hidden';
  }

  /** セレクタに合う要素のうち、表示されている最初のもの（入力系は操作できる状態になるまで待つ） */
  async function findTarget(step) {
    var needEnabled = NEED_TARGET.indexOf(step.action) >= 0;
    var waited = 0;
    for (;;) {
      var list = document.querySelectorAll(step.target);
      for (var i = 0; i < list.length; i++) {
        if (visible(list[i]) && !(needEnabled && list[i].disabled)) return list[i];
      }
      if (waited >= TARGET_TIMEOUT) {
        throw new Error(list.length ? '「' + step.target + '」が表示されていないか、操作できません'
                                    : '「' + step.target + '」が見つかりません');
      }
      await sleep(40);
      if (Demo.state === 'running') waited += 40;
      checkStop();
    }
  }

  var highlighted = null;
  function highlight(el) {
    unhighlight();
    var box = (el.type === 'radio' || el.type === 'checkbox') ? (el.closest('label') || el) : el;
    box.classList.add('demo-highlight');
    box.scrollIntoView({ block: 'center', behavior: isMax() ? 'auto' : 'smooth' });
    highlighted = box;
  }
  function unhighlight() {
    if (highlighted) highlighted.classList.remove('demo-highlight');
    highlighted = null;
    var rest = document.querySelectorAll('.demo-highlight');
    for (var i = 0; i < rest.length; i++) rest[i].classList.remove('demo-highlight');
  }

  function fire(el, type) { el.dispatchEvent(new Event(type, { bubbles: true })); }

  // ------------------------------------------------------------ 各動作
  async function doType(el, text) {
    el.focus({ preventScroll: true });
    el.value = '';
    fire(el, 'input');
    if (isMax()) {
      el.value = text;
      fire(el, 'input');
    } else {
      for (var i = 0; i < text.length; i++) {
        await delay(CHAR);
        el.value += text.charAt(i);
        fire(el, 'input');
      }
    }
    fire(el, 'change');
  }

  function doSelect(el, value) {
    el.value = value;
    if (el.value !== value) throw new Error('「' + value + '」を選べません（' + el.id + '）');
    fire(el, 'input');
    fire(el, 'change');
  }

  async function runStep(step) {
    if (step.caption) setCaption(step.caption);
    var el = null;
    if (step.target && step.action !== 'shot' && step.action !== 'wait') {
      el = await findTarget(step);
      highlight(el);
      await delay(LEAD);
    }
    switch (step.action) {
      case 'click': el.click(); break;
      case 'type': await doType(el, String(step.value)); break;
      case 'select': doSelect(el, String(step.value)); break;
      case 'radio': if (!el.checked) el.click(); break;
      case 'check': if (el.checked !== (step.value !== false)) el.click(); break;
      case 'shot':
        unhighlight();
        await sleep(isMax() ? 50 : 0);      // 画面の描画を待つ
        await Promise.resolve(Demo.onShot(step.value));
        break;
      default: break;                        // wait・caption は待つだけ
    }
    await delay(step.wait != null ? step.wait : DEFAULT_WAIT[step.action]);
    unhighlight();
  }

  // ------------------------------------------------------------ 字幕バー・操作バー
  var chapters = [];
  function setChapter(name) {
    var n = chapters.indexOf(name);
    $('#demo-caption-step').textContent = (n + 1) + ' / ' + chapters.length + '　' + name;
  }
  function setCaption(text) { $('#demo-caption-text').textContent = text; }

  function showBars() {
    $('#demo-caption').hidden = false;
    $('#btn-demo-caption-close').hidden = true;
    $('#demo-bar').hidden = false;
    $('#btn-demo-pause').textContent = '一時停止';
    if (!isMax()) $('#demo-speed').value = String(Demo.speed);
    document.body.classList.add('demo-on');
  }
  function hideBars(keepCaption) {
    $('#demo-bar').hidden = true;
    if (!keepCaption) $('#demo-caption').hidden = true;
    unhighlight();
    document.body.classList.toggle('demo-on', !!keepCaption);
  }

  /** 再生中は、操作バー以外への利用者の操作（isTrusted のイベント）を止める（A30） */
  function blocker(ev) {
    if (!isActive() || !ev.isTrusted) return;
    var t = ev.target;
    if (t && t.closest && t.closest('#demo-bar')) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
  }

  // ------------------------------------------------------------ 開始・一時停止・速度・停止
  /**
   * 自動デモを開始する。opt = {speed, skipConfirm}
   *  skipConfirm が無ければ確認ダイアログを出し、OK でデータを初期状態に戻してから再生する。
   */
  function start(opt) {
    opt = opt || {};
    if (isActive()) return;
    var speed = opt.speed != null ? opt.speed : Demo.defaultSpeed;
    if (opt.skipConfirm) {
      prepare().then(function (ok) { if (ok) run(speed); });
      return;
    }
    var body = document.createElement('div');
    var p1 = document.createElement('p');
    p1.textContent = 'デモ用にデータを初期状態に戻します。よろしいですか？';
    var p2 = document.createElement('p');
    p2.className = 'form-hint';
    p2.textContent = '登録・変更したデータ（契約・店舗・店員）は消えます。再生中は画面を操作できません。' +
                     '画面下の操作バーで一時停止・速度の変更・停止ができます。';
    body.appendChild(p1);
    body.appendChild(p2);
    App.openConfirm({
      title: '自動デモの開始',
      body: body,
      okLabel: 'デモを開始する',
      onOk: function () {
        return prepare().then(function (ok) {
          // 確認ダイアログが閉じてから再生を始める
          if (ok) setTimeout(function () { run(speed); }, 0);
        });
      }
    });
  }

  /** データを初期状態に戻し、ログイン中のユーザーで続けられるか確かめる（A29） */
  function prepare() {
    var user = App.getUser();
    return window.MiageteDB.resetToInitial().then(function () {
      App.setState('contractId', null);
      App.go('top');                                   // 件数などを初期データで出し直す
      if (!user || !window.Repo.demoUserValid(user)) {
        window.FormParts.setMessage($('#top-demo-message'),
          'データを初期状態に戻しましたが、ログイン中のユーザー（' + (user ? user.loginId : '') +
          '）が初期データに無いため、自動デモを開始できません。初期データの店員（例：S00101）か管理者で' +
          'ログインし直してください', 'error');
        return false;
      }
      return true;
    });
  }

  async function run(speed) {
    var list = window.DEMO_SCENARIO || [];
    chapters = list.filter(function (s) { return s.chapter; }).map(function (s) { return s.chapter; });
    Demo.speed = speed === 'max' ? 'max' : Number(speed) || 1;
    Demo.state = 'running';
    Demo.stepIndex = -1;
    Demo.lastError = null;
    showBars();
    setCaption('');
    try {
      App.go('top');
      for (var i = 0; i < list.length; i++) {
        await waitWhilePaused();
        Demo.stepIndex = i;
        if (list[i].chapter) setChapter(list[i].chapter);
        await runStep(list[i]);
      }
      Demo.state = 'done';
      hideBars(true);
      $('#demo-caption-step').textContent = '完了';
      setCaption(END_TEXT);
      $('#btn-demo-caption-close').hidden = false;
    } catch (e) {
      if (e instanceof Stop) return;               // 停止ボタン（後片付けは stop で済んでいる）
      Demo.state = 'error';
      Demo.lastError = (e && e.message) || String(e);
      hideBars(false);
      App.showNotice('自動デモを続けられませんでした（ステップ ' + (Demo.stepIndex + 1) + '：' +
                     Demo.lastError + '）。ここからは手動で操作できます', 'error');
      if (window.console) console.warn(e);
    }
  }

  function pause() {
    if (Demo.state !== 'running') return;
    Demo.state = 'paused';
    $('#btn-demo-pause').textContent = '再開';
  }
  function resume() {
    if (Demo.state !== 'paused') return;
    Demo.state = 'running';
    $('#btn-demo-pause').textContent = '一時停止';
  }
  function setSpeed(x) {
    Demo.speed = x === 'max' ? 'max' : (Number(x) || 1);
    if (!isMax()) $('#demo-speed').value = String(Demo.speed);
  }
  function stop() {
    if (!isActive()) return;
    Demo.state = 'stopped';
    hideBars(false);
    App.showNotice('自動デモを停止しました。ここからは手動で操作できます', 'info');
  }

  // ------------------------------------------------------------ シナリオの確認・所要時間
  /** シナリオの形式を確かめる。問題ごとに1行の文字列を返す（無ければ空配列） */
  function checkScenario(list) {
    list = list || window.DEMO_SCENARIO || [];
    var errors = [];
    list.forEach(function (s, i) {
      var no = 'ステップ' + (i + 1) + '：';
      if (ACTIONS.indexOf(s.action) < 0) { errors.push(no + '動作「' + s.action + '」は使えません'); return; }
      if (NEED_TARGET.indexOf(s.action) >= 0 && !s.target) { errors.push(no + 'target がありません'); return; }
      if (NEED_VALUE.indexOf(s.action) >= 0 && (s.value == null || s.value === '')) {
        errors.push(no + 'value がありません');
        return;
      }
      if (s.target) {
        try { document.querySelector(s.target); } catch (e) { errors.push(no + 'セレクタ「' + s.target + '」が正しくありません'); }
      }
    });
    return errors;
  }

  /** 指定の速度で通しで再生したときのおおよその秒数（画面の切り替え時間は含まない） */
  function estimateSeconds(speed) {
    var ms = 0;
    (window.DEMO_SCENARIO || []).forEach(function (s) {
      if (s.target && s.action !== 'shot' && s.action !== 'wait') ms += LEAD;
      if (s.action === 'type') ms += String(s.value).length * CHAR;
      ms += s.wait != null ? s.wait : DEFAULT_WAIT[s.action];
    });
    return Math.round(ms / 1000 / (speed || 1));
  }

  // ------------------------------------------------------------ 画面との結び付け（起動時）
  function bind() {
    BLOCK_EVENTS.forEach(function (t) { window.addEventListener(t, blocker, true); });
    $('#btn-demo').addEventListener('click', function () {
      window.FormParts.setMessage($('#top-demo-message'), null);
      start();
    });
    $('#btn-demo-pause').addEventListener('click', function () {
      if (Demo.state === 'paused') resume(); else pause();
    });
    $('#demo-speed').addEventListener('change', function () { setSpeed($('#demo-speed').value); });
    $('#btn-demo-stop').addEventListener('click', stop);
    $('#btn-demo-caption-close').addEventListener('click', function () {
      $('#demo-caption').hidden = true;
      document.body.classList.remove('demo-on');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();

  window.MiageteDemo = Demo;
})();
