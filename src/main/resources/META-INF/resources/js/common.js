/* 共通ユーティリティ (index / rewards 共用): HTML エスケープ, トースト設定, リワード会員メール, 堅牢な SSE 接続 */
var Droneshop = (function () {
    var STALE_MS = 45000;           // サーバは 15 秒ごとに ping を送る。その 3 倍無通信なら切断とみなす
    var MAX_BACKOFF_MS = 30000;

    toastr.options = {
        closeButton: true, progressBar: false, positionClass: 'toast-top-right',
        timeOut: '8000', extendedTimeOut: '1500', preventDuplicates: true
    };

    function escapeHtml(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function getRewardsEmail() { return $.cookie('rewards_email') || ''; }
    function setRewardsEmail(email) {
        $.cookie('rewards_email', email, { expires: 10, path: '/', secure: window.location.protocol === 'https:', sameSite: 'Strict' });
    }
    function clearRewardsEmail() { $.removeCookie('rewards_email', { path: '/' }); }
    function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || ''); }

    /* ---- SSE 接続状態バッジ ---- */
    var conns = {};   // name -> 'open' | 'retry' | 'down'
    function renderBadge() {
        var el = document.getElementById('conn_badge');
        if (!el) { return; }
        var states = Object.keys(conns).map(function (k) { return conns[k]; });
        var cls = 'ds-badge-wait', text = '接続しています…';
        if (states.length && states.every(function (x) { return x === 'open'; })) { cls = 'ds-badge-ok'; text = 'リアルタイム更新: 接続中'; }
        else if (states.indexOf('open') < 0 && states.indexOf('down') >= 0) { cls = 'ds-badge-err'; text = '切断されました (再接続を試行中)'; }
        else if (states.indexOf('retry') >= 0 || states.indexOf('down') >= 0) { cls = 'ds-badge-wait'; text = '再接続しています…'; }
        el.className = 'ds-badge ' + cls;
        el.textContent = text;
    }

    /**
     * EventSource を張り、(1) エラー時は指数バックオフで再接続 (2) STALE_MS 無通信なら強制再接続
     * (3) 状態を conn_badge に反映する。
     * opts: { name, onMessage(data), onReconnect(), events: {eventName: fn} }
     */
    function connectSse(url, opts) {
        var es = null, closed = false, failures = 0, watchdog = null, retryTimer = null;

        function setState(s) { conns[opts.name] = s; renderBadge(); }
        function armWatchdog() {
            clearTimeout(watchdog);
            watchdog = setTimeout(function () {
                console.warn('SSE stale, reconnecting:', opts.name);
                reconnect();
            }, STALE_MS);
        }
        function reconnect() {
            if (closed) { return; }
            if (es) { es.close(); }
            clearTimeout(watchdog);
            failures++;
            setState(failures >= 3 ? 'down' : 'retry');
            var delay = Math.min(MAX_BACKOFF_MS, 1000 * Math.pow(2, failures - 1));
            clearTimeout(retryTimer);
            retryTimer = setTimeout(open, delay);
        }
        function open() {
            if (closed) { return; }
            es = new EventSource(url);
            es.onopen = function () {
                var wasRetry = failures > 0;
                failures = 0;
                setState('open');
                armWatchdog();
                if (wasRetry && opts.onReconnect) { opts.onReconnect(); }
            };
            es.onmessage = function (e) {
                armWatchdog();
                var data;
                try { data = JSON.parse(e.data); } catch (err) { console.warn('SSE: invalid JSON from', opts.name, err); return; }
                try { opts.onMessage(data); } catch (err) { console.error('SSE handler error', opts.name, err); }
            };
            es.addEventListener('ping', armWatchdog);
            es.onerror = function () { reconnect(); };
        }
        setState('retry');
        open();
        return { close: function () { closed = true; clearTimeout(watchdog); clearTimeout(retryTimer); if (es) { es.close(); } delete conns[opts.name]; renderBadge(); } };
    }

    return { escapeHtml: escapeHtml, getRewardsEmail: getRewardsEmail, setRewardsEmail: setRewardsEmail,
             clearRewardsEmail: clearRewardsEmail, isEmail: isEmail, connectSse: connectSse };
})();
