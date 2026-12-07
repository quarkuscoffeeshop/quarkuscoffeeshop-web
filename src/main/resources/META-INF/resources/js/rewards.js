/* Quarkus Drone Shop - リワードポイント画面 (/rewards) */
let currentEmail = '';
let rwConn = null;

function fmtPts(n) { return Math.round(Number(n) || 0).toLocaleString(); }

function renderSummary(s) {
    $('#rw_error').hide();
    $('#rw_total').text(fmtPts(s.totalPoints));
    $('#rw_orders').text(s.orderCount || 0);
    $('#rw_total_panel').show();
    var $body = $('#rw_body').empty();
    if (!s.entries || s.entries.length === 0) {
        $('#rw_table_wrap').hide();
        $('#rw_state').show().text('獲得履歴はまだありません。' + s.minItems + ' 点以上のご注文でポイントが付与されます。');
        return;
    }
    $('#rw_state').hide();
    s.entries.forEach(function (e) {
        $body.append($('<tr>')
            .append($('<td>').text(e.orderId))
            .append($('<td>').text(e.receivedAt ? new Date(e.receivedAt).toLocaleString() : '-'))
            .append($('<td class="text-right">').text('+' + fmtPts(e.amount) + ' pt')));
    });
    $('#rw_table_wrap').show();
}

function renderProfile(list) {
    if (!list || !list.length) { $('#rw_profile').hide(); return; }
    var p = list[0];
    $('#rw_profile_body').text('累計 ' + (p.totalOrders != null ? p.totalOrders : 0) + ' 件のご注文'
        + ' / 直近の注文: ' + (p.lastOrderId || '-') + ' (' + (p.lastLocation || '-') + ')');
    $('#rw_profile').show();
}

function loadSummary() {
    if (!currentEmail) { return; }
    $('#rw_state').show().text('読み込み中…');
    $('#rw_error').hide();
    $.getJSON('/rewards/summary', { name: currentEmail }).done(renderSummary).fail(function (xhr) {
        console.error('rewards summary failed', xhr.status);
        $('#rw_state').hide();
        $('#rw_total_panel').hide();
        $('#rw_table_wrap').hide();
        $('#rw_error').show();
    });
    // customer-360 由来のご利用状況は補足情報。取得できなくても履歴表示は妨げない
    $.getJSON('/history', { name: currentEmail }).done(renderProfile).fail(function () { $('#rw_profile').hide(); });
}

function start(email) {
    currentEmail = email;
    $('#rw_email').val(email);
    $('#rw_forget').show();
    loadSummary();
    if (rwConn) { rwConn.close(); }
    rwConn = Droneshop.connectSse('/dashboard/rewards/stream', {
        name: 'rewards',
        onMessage: function (r) {
            if (r && r.customerName && r.customerName.toLowerCase() === currentEmail.toLowerCase()) {
                toastr.success(fmtPts(r.rewardAmount) + ' pt を獲得しました！');
                setTimeout(loadSummary, 800);   // 履歴ストアへの反映を少し待ってから再取得
            }
        },
        onReconnect: loadSummary                // 切断中に取りこぼした分を再取得で補う
    });
}

$('#rw_form').on('submit', function (e) {
    e.preventDefault();
    var email = ($('#rw_email').val() || '').trim();
    var ok = Droneshop.isEmail(email);
    $('#rw_email_err').toggle(!ok);
    if (!ok) { return; }
    Droneshop.setRewardsEmail(email);
    start(email);
});
$('#rw_retry').on('click', loadSummary);
$('#rw_forget').on('click', function () {
    Droneshop.clearRewardsEmail();
    currentEmail = '';
    if (rwConn) { rwConn.close(); rwConn = null; }
    $('#rw_email').val('');
    $('#rw_forget, #rw_total_panel, #rw_profile, #rw_table_wrap, #rw_error').hide();
    $('#rw_state').show().text('メールアドレスを入力すると、獲得履歴が表示されます。');
});

$(function () {
    var email = Droneshop.getRewardsEmail();
    if (email) { start(email); }
});
