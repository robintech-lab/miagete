/* =====================================================================
 * ミアゲテ  demo_scenario.js — 自動デモのシナリオ（作業計画「自動デモ仕様」）
 *
 *  1ステップ = {caption, action, target, value, wait, chapter}
 *    caption : 字幕バーに出す説明（省略時は前の字幕のまま）
 *    action  : click（押す）／type（1文字ずつ入力）／select（プルダウン）／radio（ラジオボタン）／
 *              check（チェックボックス。value: true/false、省略時 true）／wait（待つ）／
 *              caption（字幕だけ。target があれば強調表示）／shot（スクリーンショットの差し込み口。value＝名前）
 *    target  : 操作する要素の CSS セレクタ
 *    value   : 入力する値・選ぶ値
 *    wait    : 操作のあとに待つ時間（ミリ秒、1倍速のとき）。省略時は動作ごとの既定値（js/demo.js）
 *    chapter : 区切りの名前（字幕バーに「3 / 7 契約情報」のように出す）
 *
 *  デモの氏名・住所などはすべて架空のもの。shot の名前は docs/img/<名前>.png になる（ステップ8の capture.py）。
 * ===================================================================== */
window.DEMO_SCENARIO = [
  // ---------------------------------------------------------------- 1. 受付トップ
  { chapter: '受付トップ', action: 'caption', wait: 4000,
    caption: 'ミアゲテの自動デモを始めます。新規加入から機種変更・オプション変更まで、受付の流れを順にご覧いただけます' },
  { action: 'caption', target: '.top-actions', wait: 3500,
    caption: '受付トップです。お客様のご用件に合わせて「照会」か「新規加入」を選びます' },
  { action: 'shot', value: 'sc02_top' },

  // ---------------------------------------------------------------- 2. 新規加入
  { chapter: '新規加入', action: 'click', target: '#btn-new', wait: 1500,
    caption: 'まず、新しいお客様の「新規加入」を受け付けます' },
  { action: 'caption', target: '#cat-tabs', wait: 3000,
    caption: '新規加入は1ページで入力します。右側の料金サマリは、入力に合わせてすぐに計算されます' },
  { action: 'click', target: '#device .device-card[data-device="IP17"]',
    caption: '機種を選びます。今回は iPhone 17 です' },
  { action: 'select', target: '#color', value: 'WH', caption: 'カラーと容量を選びます' },
  { action: 'select', target: '#storage', value: '256' },
  { action: 'select', target: '#plan', value: 'P_STD', wait: 1500,
    caption: '料金プランはプルダウンから選びます。機種の種類に合うプランだけが表示されます' },
  { action: 'radio', target: 'input[name=service_type][value=DUAL]', wait: 1500,
    caption: '役務情報はスマートフォンなので、初めからデュアルが選ばれています' },
  { action: 'check', target: 'input[name=option][value=O_HOSHO]', value: true, wait: 1500,
    caption: 'オプションサービスに端末補償を付けます。月額合計がすぐに変わります' },
  { action: 'type', target: '#acc-A_CASE', value: '1', wait: 1200,
    caption: 'アクセサリはスマホケースを1個。本日のお支払いに加わります' },
  { action: 'type', target: '#c-name', value: '春野 さくら',
    caption: '契約者の情報を入力します（デモ用の架空のお客様です）' },
  { action: 'type', target: '#c-kana', value: 'ハルノ サクラ' },
  { action: 'radio', target: 'input[name=c_gender][value=F]' },
  { action: 'type', target: '#c-birth', value: '1992/07/15' },
  { action: 'type', target: '#c-zip', value: '100-0001' },
  { action: 'type', target: '#c-address', value: '東京都千代田区ミアゲテ町1-2-3' },
  { action: 'type', target: '#c-tel', value: '090-0000-1234' },
  { action: 'select', target: '#c-iddoc', value: 'DL', caption: '本人確認書類を選びます' },
  { action: 'type', target: '#c-pin', value: '2580',
    caption: '暗証番号は、お客様ご自身に入力していただきます（画面には表示されません）' },
  { action: 'type', target: '#c-pin2', value: '2580' },
  { action: 'radio', target: 'input[name=billing][value=OTHER]', wait: 1500,
    caption: '請求先がご家族の場合は「その他」を選び、請求先の情報を入力します' },
  { action: 'type', target: '#b-name', value: '春野 大地' },
  { action: 'type', target: '#b-kana', value: 'ハルノ ダイチ' },
  { action: 'type', target: '#b-zip', value: '100-0001' },
  { action: 'type', target: '#b-address', value: '東京都千代田区ミアゲテ町1-2-3' },
  { action: 'shot', value: 'sc03_new' },
  { action: 'click', target: '#btn-register', wait: 1500,
    caption: '「登録」を押すと、入力内容がチェックされ、確認ダイアログが開きます' },
  { action: 'caption', target: '#confirm-amounts', wait: 4000,
    caption: '登録する内容と、月額合計・本日のお支払いをお客様と一緒に確認します' },
  { action: 'shot', value: 'sc08_confirm' },
  { action: 'click', target: '#btn-confirm-ok', wait: 1500,
    caption: '内容に問題がなければ登録します' },

  // ---------------------------------------------------------------- 3. 契約情報
  { chapter: '契約情報', action: 'caption', target: '.ci-phone-box', wait: 4500,
    caption: '登録が完了しました。新しい電話番号が払い出され、契約情報画面に切り替わります' },
  { action: 'shot', value: 'sc05_info' },
  { action: 'click', target: '#btn-to-top', wait: 1200,
    caption: '受付トップに戻り、次のお客様を受け付けます' },

  // ---------------------------------------------------------------- 4. 照会
  { chapter: '照会', action: 'click', target: '#btn-lookup', wait: 1200,
    caption: 'ご契約中のお客様は「照会」から呼び出します' },
  { action: 'type', target: '#inq-phone', value: '020-1234-5678',
    caption: '電話番号と、お客様が入力した暗証番号で照会します' },
  { action: 'type', target: '#inq-pin', value: '1234' },
  { action: 'shot', value: 'sc04_lookup' },
  { action: 'click', target: '#btn-inquiry', wait: 1200 },
  { action: 'caption', target: '.ci-actions', wait: 3500,
    caption: '契約情報が表示されました。機種変更・オプション変更はこの画面から始めます' },

  // ---------------------------------------------------------------- 5. 機種変更
  { chapter: '機種変更', action: 'click', target: '#btn-kihen', wait: 1500,
    caption: '「機種変更」を押します。今の契約内容が入った状態で画面が開きます' },
  { action: 'click', target: '#k-cat-ANDROID', wait: 1200,
    caption: 'iPhone から Android に乗り換えます' },
  { action: 'click', target: '#k-device .device-card[data-device="PX10"]',
    caption: '新しい機種は Google Pixel 10 です' },
  { action: 'select', target: '#k-color', value: 'IN' },
  { action: 'select', target: '#k-storage', value: '256' },
  { action: 'select', target: '#k-plan', value: 'P_MAX', wait: 1500,
    caption: '料金プランも使い放題に変更します。右側には現在のプランも表示されています' },
  { action: 'caption', target: '.summary-card', wait: 3000,
    caption: '変更後の月額と、本日のお支払いがすぐに分かります' },
  { action: 'shot', value: 'sc06_kihen' },
  { action: 'click', target: '#btn-k-submit', wait: 1500,
    caption: '「変更」を押すと、変更前と変更後の違いが一覧で表示されます' },
  { action: 'caption', target: '#confirm-body', wait: 4500,
    caption: '変わる項目だけが並ぶので、お客様への説明もれを防げます' },
  { action: 'click', target: '#btn-confirm-ok', wait: 1500,
    caption: '確認できたら変更します' },

  // ---------------------------------------------------------------- 6. オプション変更
  { chapter: 'オプション変更', action: 'caption', target: '#ci-message', wait: 3000,
    caption: '機種変更が完了し、契約情報画面に戻りました' },
  { action: 'click', target: '#btn-option', wait: 1500,
    caption: '続けて「オプション変更」です。料金プラン・オプション・アクセサリを変更できます' },
  { action: 'select', target: '#o-plan', value: 'P_MINI', wait: 1200,
    caption: '料金プランを見直して、スマホミニプランにします' },
  { action: 'check', target: 'input[name=o_option][value=O_RUSU]', value: true, wait: 1200,
    caption: '留守番電話を追加します' },
  { action: 'type', target: '#o-acc-A_CASE', value: '2', wait: 1500,
    caption: 'スマホケースを2個に増やします。増えた1個分だけお支払いいただきます' },
  { action: 'shot', value: 'sc07_option' },
  { action: 'click', target: '#btn-o-submit', wait: 1500,
    caption: '「変更」を押して、変更内容を確認します' },
  { action: 'caption', target: '#confirm-body', wait: 3500 },
  { action: 'click', target: '#btn-confirm-ok', wait: 1500,
    caption: '変更します' },

  // ---------------------------------------------------------------- 7. おわりに
  { chapter: 'おわりに', action: 'caption', target: '#ci-message', wait: 3500,
    caption: 'オプション変更も完了しました。変更の履歴は、管理者の「契約一覧」からいつでも確認できます' },
  { action: 'shot', value: 'demo_running' },
  { action: 'caption', wait: 3500,
    caption: '店舗・店員の管理や、データの初期化・エクスポートは管理者メニューから行えます' }
];
