// ナビゲーション補助: ページ内アンカーのスムーススクロール / 先頭へ戻る / 現在位置のハイライト / ライトボックス
$(function () {
    $('a[href^="#"]').not('[data-toggle]').on('click', function (e) {
        var target = this.hash;
        if (!target || !$(target).length) { return; }
        e.preventDefault();
        $('html, body').stop().animate({ scrollTop: $(target).offset().top - 50 }, 600, 'swing', function () {
            window.location.hash = target;
        });
    });

    var $backToTop = $('#back-to-top');
    $(window).on('scroll', function () {
        $backToTop.toggle($(this).scrollTop() > 250);
        var y = $(this).scrollTop();
        $('.ds-nav a[href^="/#"]').each(function () {
            var el = $(this.hash);
            if (el.length && y >= el.offset().top - 90) {
                $('.ds-nav a').removeClass('active');
                $(this).addClass('active');
            }
        });
    });
    $backToTop.on('click', function () { $('html, body').animate({ scrollTop: 0 }, 600); });

    $(document).on('click', '[data-toggle="lightbox"]', function (event) {
        event.preventDefault();
        $(this).ekkoLightbox();
    });
});
