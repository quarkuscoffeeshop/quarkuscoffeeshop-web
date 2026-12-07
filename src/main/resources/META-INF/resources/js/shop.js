/* Quarkus Drone Shop - 注文画面 (index) */
const appvalues = document.querySelector('#appvalues');
const storeId = appvalues.dataset.storeId;
const rewardsEnabled = appvalues.dataset.rewardsEnabled === 'true';   // リワードサービス追加までは false

const PENDING_TIMEOUT_MS = 30000;   // 受付後、この時間 状況イベントが届かなければ「更新なし」と表示
const MAX_BOARD_ROWS = 200;
const BOARD_CLEAR_MS = 15000;       // 完了/キャンセル行を消すまでの時間

let cart = [];                      // { type: 'qdca10'|'qdca10pro', itemId, item, name, price }
let lastOrderName = null;
let orderInFlight = false;

function uuidv4() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

/* ---------- 表示用ヘルパ ---------- */
function displayFriendlyItem(item) {
    return item == null ? '' : String(item).replace(/_/g, '-');
}
function displayFriendlyStatus(status) {
    switch (status) {
        case 'IN_PROGRESS': return '<span class="ds-st ds-st-prog">準備中</span>';
        case 'FULFILLED': return '<span class="ds-st ds-st-ok">完了</span>';
        case 'CANCELLED': return '<span class="ds-st ds-st-err">在庫切れ</span>';
        default: return '<span class="ds-st ds-st-wait">' + Droneshop.escapeHtml(status) + '</span>';
    }
}
function displayFriendlyPreparedBy(v) {
    return (v === undefined || v === null || v === 'null') ? '' : Droneshop.escapeHtml(v);
}
function rowId(itemId) { return 'row-' + itemId; }

function line(state) {
    var cls = state.status === 'CANCELLED' ? ' class="table-danger"' : '';
    return '<tr id="' + Droneshop.escapeHtml(rowId(state.itemId)) + '"' + cls + '>'
        + '<td>' + Droneshop.escapeHtml(state.name) + '</td>'
        + '<td>' + Droneshop.escapeHtml(displayFriendlyItem(state.item)) + '</td>'
        + '<td>' + displayFriendlyStatus(state.status) + '</td>'
        + '<td>' + displayFriendlyPreparedBy(state.madeBy) + '</td></tr>';
}
function refreshBoardEmpty() {
    $('#board_empty').toggle($('#status_body tr').length === 0);
}

/* ---------- 注文バナー / エラー表示 ---------- */
function showBanner(type, html) {
    $('#order_banner').removeClass('alert-success alert-warning alert-danger alert-info')
        .addClass('alert-' + type).html(html).show();
}
function showOrderError(message) {
    $('#order_error').text(message).show();
}

/* ---------- モーダル: 商品選択 ---------- */
$('#myModal').on('show.bs.modal', function (event) {
    $('#item_added_alert').hide();
    $('#order_error').hide();
    var button = $(event.relatedTarget);
    if (button.data('whatever')) {   // 商品ボタン経由の場合のみ選択商品を更新 (再オープン時は保持)
        $(this).find('#item_label').text(button.data('display_name'));
        $(this).find('#item').val(button.data('whatever'));
        $(this).find('#item_type').val(button.data('item_type'));
        $(this).find('#item_price').val(button.data('item_price'));
    }
    displayCurrentOrder();
});

function displayCurrentOrder() {
    var $list = $('#current_order').empty();
    cart.slice().reverse().forEach(function (e) {
        $list.append($('<li>').text(displayFriendlyItem(e.item) + ' / ' + e.name + ' 様 ($' + e.price.toFixed(2) + ')'));
    });
    $('#order_submit').prop('disabled', orderInFlight);
}

/* カートに追加 */
$('#item_form').submit(function (event) {
    event.preventDefault();
    var name = ($('#name').val() || '').trim();
    var item = $('#item').val();
    var price = parseFloat($('#item_price').val());
    if (!name) { showOrderError('お名前を入力してください。'); return; }
    if (!item || isNaN(price)) { showOrderError('商品を選択してください。'); return; }
    $('#order_error').hide();

    cart.push({ type: $('#item_type').val(), itemId: uuidv4(), item: item, name: name, price: price });
    lastOrderName = name;
    displayCustomer360(name);
    displayCurrentOrder();

    $('#item_added_alert').text(displayFriendlyItem(item) + ' (' + name + ' 様) をカートに追加しました。').stop(true, true).show()
        .delay(2500).fadeOut(800);
});

/* ---------- 注文送信 ---------- */
function describeOrderError(jqxhr, errorStatus) {
    if (errorStatus === 'timeout') { return '通信がタイムアウトしました。ネットワークを確認して、もう一度お試しください。'; }
    if (jqxhr.status === 0) { return 'サーバーに接続できませんでした。ネットワークを確認して、もう一度お試しください。'; }
    var msg = jqxhr.responseJSON && jqxhr.responseJSON.message;
    if (msg) { return msg; }
    if (jqxhr.status >= 500) { return 'サーバーで問題が発生しました。時間をおいて再度お試しください。'; }
    return '注文を送信できませんでした (HTTP ' + jqxhr.status + ')。';
}

$('#order_form').submit(function (event) {
    event.preventDefault();
    if (orderInFlight) { return; }
    $('#order_error').hide();

    if (cart.length === 0) {
        showOrderError('カートが空です。商品を選んで「カートに追加」を押してください。');
        return;
    }

    var order = {
        commandType: 'PLACE_ORDER',
        id: uuidv4(),
        orderSource: 'WEB',
        storeId: storeId,
        rewardsId: rewardsEnabled ? (Droneshop.getRewardsEmail() || $('#rewards_id').val() || undefined) : undefined,
        qdca10Items: [], qdca10proItems: []
    };
    cart.forEach(function (e) {
        var line = { itemId: e.itemId, name: e.name, item: e.item, price: e.price };
        (e.type === 'qdca10pro' ? order.qdca10proItems : order.qdca10Items).push(line);
    });

    orderInFlight = true;
    $('#order_submit').prop('disabled', true).text('送信中…');
    var sentItems = cart.slice();

    $.ajax({
        type: 'POST', url: '/order', data: JSON.stringify(order),
        contentType: 'application/json', dataType: 'json', timeout: 20000
    }).done(function (res) {
        cart = [];
        $('#myModal').modal('hide');
        trackPendingItems(sentItems);
        showBanner('success', 'ご注文を受け付けました。状況は下の表に表示されます。');
        toastr.success('ご注文を受け付けました。');
        if (rewardsEnabled && res && res.reward && res.reward.rewardAmount != null) {
            toastr.info('リワードポイント ' + Math.round(res.reward.rewardAmount) + ' pt が付与される予定です。');
        }
    }).fail(function (jqxhr, errorStatus) {
        // カートは保持したまま、ダイアログ内に原因を表示して再試行できるようにする
        console.error('order failed', errorStatus, jqxhr.status, jqxhr.responseText);
        showOrderError(describeOrderError(jqxhr, errorStatus));
    }).always(function () {
        orderInFlight = false;
        $('#order_submit').prop('disabled', false).text('注文する');
    });
});

/* 受付済みだが状況イベント (web-updates) がまだ届いていない明細を、表に仮表示してタイムアウトを監視する */
function trackPendingItems(items) {
    items.forEach(function (e) {
        var id = rowId(e.itemId);
        $('#status_body').prepend(
            '<tr id="' + id + '" class="pending" data-pending="1"><td>' + Droneshop.escapeHtml(e.name) + '</td><td>'
            + Droneshop.escapeHtml(displayFriendlyItem(e.item)) + '</td><td><span class="ds-st ds-st-wait">受付済み</span></td><td></td></tr>');
        setTimeout(function () {
            var $row = $('#' + id);
            if ($row.attr('data-pending') === '1') {   // まだ仮表示のまま = 状況イベント未着
                $row.removeClass('pending').addClass('stale').find('td:nth-child(3)')
                    .html('<span class="ds-st ds-st-warn">状況が届いていません</span>');
                showBanner('warning', 'ご注文は受け付けましたが、処理状況の通知がまだ届いていません。接続が回復すると自動で更新されます。'
                    + '長時間変わらない場合は、時間をおいてページを再読み込みしてください。');
            }
        }, PENDING_TIMEOUT_MS);
    });
    refreshBoardEmpty();
}

/* ---------- 注文状況ボード (SSE) ---------- */
function display(state) {
    $('#' + rowId(state.itemId)).replaceWith(line(state));
    setTimeout(function () { $('#' + rowId(state.itemId)).remove(); refreshBoardEmpty(); }, BOARD_CLEAR_MS);
}

$(function () {
    Droneshop.connectSse('/dashboard/stream', {
        name: 'board',
        onMessage: function (state) {
            if (!state || state.itemId == null) { return; }
            var $existing = $('#' + rowId(state.itemId));
            if (state.status === 'IN_PROGRESS') {
                if ($existing.length) { $existing.replaceWith(line(state)); }
                else if ($('#status_body tr').length < MAX_BOARD_ROWS) { $('#status_body').append(line(state)); }
            } else if (state.status === 'FULFILLED' || state.status === 'CANCELLED') {
                if (!$existing.length && $('#status_body tr').length >= MAX_BOARD_ROWS) { return; }
                if (!$existing.length) { $('#status_body').append(line(state)); }
                display(state);
            }
            refreshBoardEmpty();
        },
        onReconnect: function () { toastr.info('リアルタイム更新に再接続しました。'); }
    });

    if (rewardsEnabled) Droneshop.connectSse('/dashboard/loyaltystream', {
        name: 'loyalty',
        onMessage: function (r) {
            toastr.success(r && r.reward ? '特典が付与されました: ' + r.reward : 'リワード特典が付与されました。');
        }
    });
    refreshBoardEmpty();
});

/* ---------- リワード (チップ表示) ---------- */
let rewardConn = null;
let rewardTotal = 0;

function showRewardChip(total) {
    rewardTotal = total;
    $('#rewardPoints').text(Math.round(total));
    $('#rewardPointsItem').show();
}

function displayRewardPoint(email) {
    if (!email) { return; }
    $('#rewards_display_id').text(email);
    if (rewardConn) { rewardConn.close(); }

    $.getJSON('/rewards/summary', { name: email })
        .done(function (s) { showRewardChip(Number(s.totalPoints) || 0); })
        .fail(function () { console.warn('reward summary unavailable'); });

    rewardConn = Droneshop.connectSse('/dashboard/rewards/stream', {
        name: 'rewards',
        onMessage: function (reward) {
            if (!reward || reward.rewardAmount == null || !reward.customerName
                || reward.customerName.toLowerCase() !== email.toLowerCase()) { return; }
            showRewardChip(rewardTotal + Number(reward.rewardAmount));
            toastr.success(Math.round(reward.rewardAmount) + ' pt を獲得しました！');
            var bell = document.querySelector('.reward-bell-wrap');
            var pts = document.getElementById('rewardPoints');
            [[bell, 'bell-ring'], [pts, 'pts-pop']].forEach(function (p) {
                if (p[0]) { p[0].classList.remove(p[1]); void p[0].offsetWidth; p[0].classList.add(p[1]); }
            });
        }
    });
}

/* ---------- customer-360 (注文ダイアログ内のお客様情報) ---------- */
let customer360Conn = null;
function displayCustomer360(customerName) {
    if (!customerName) { return; }
    if (customer360Conn) { customer360Conn.close(); }
    $('#customer360_display').hide();
    customer360Conn = Droneshop.connectSse('/dashboard/customer360/stream', {
        name: 'customer360',
        onMessage: function (p) {
            if (p && p.customerName === customerName) {
                $('#c360_totalOrders').text(p.totalOrders != null ? p.totalOrders : '0');
                $('#c360_lastOrderId').text(p.lastOrderId || '-');
                $('#c360_lastLocation').text(p.lastLocation || '-');
                $('#customer360_display').show();
            }
        }
    });
}

/* ---------- リワード会員登録 ---------- */
$('#rewards_modal').on('submit', function (e) {
    e.preventDefault();
    var email = ($('#rewards_id').val() || '').trim();
    if (!Droneshop.isEmail(email)) { toastr.error('正しいメールアドレスを入力してください。'); return; }
    Droneshop.setRewardsEmail(email);
    $('#btn_cancel').click();
    displayRewardPoint(email);
});
$('#rewardsModal').on('shown.bs.modal', function () { $('#rewards_id').focus(); });

$(function () {
    var email = Droneshop.getRewardsEmail();
    if (rewardsEnabled && email) { $('#rewards_id').val(email); displayRewardPoint(email); }
});

/* ---------- 購入履歴 ---------- */
function renderHistory(profiles) {
    var list = document.getElementById('history_list');
    var empty = document.getElementById('history_empty');
    list.innerHTML = '';
    $('#history_error').hide();
    if (!profiles || profiles.length === 0) { empty.style.display = ''; return; }
    empty.style.display = 'none';
    profiles.forEach(function (p) {
        var li = document.createElement('li');
        li.className = 'list-group-item';
        var updatedAt = p.updatedAt ? new Date(p.updatedAt).toLocaleString() : '-';
        var lastOrderAt = p.lastOrderAt ? new Date(p.lastOrderAt).toLocaleString() : '-';
        li.innerHTML = '累計 <strong>' + Droneshop.escapeHtml(p.totalOrders != null ? p.totalOrders : 0) + '</strong> 件'
            + ' &middot; 直近の注文 <strong>' + Droneshop.escapeHtml(p.lastOrderId || '-') + '</strong>'
            + ' (' + Droneshop.escapeHtml(p.lastLocation || '-') + ')'
            + '<div class="small ds-muted">注文日時: ' + Droneshop.escapeHtml(lastOrderAt) + ' / 更新: ' + Droneshop.escapeHtml(updatedAt) + '</div>';
        list.appendChild(li);
    });
}

$('#historyModal').on('show.bs.modal', function () {
    var name = lastOrderName || ($('#name').val() || '').trim() || Droneshop.getRewardsEmail();
    if (!name) { renderHistory([]); return; }
    $.getJSON('/history', { name: name })
        .done(renderHistory)
        .fail(function (xhr) {
            console.error('Failed to load history', xhr.status);
            document.getElementById('history_list').innerHTML = '';
            $('#history_empty').hide();
            $('#history_error').show();
        });
});
