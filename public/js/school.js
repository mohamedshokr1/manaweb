/* المدرسة — الحركة والتفاعل. كله اختياري: الصفحة بتشتغل من غيره. */
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ١. انعكاس الزجاج بيتبع المؤشر (CSS: .glass::after) */
  document.querySelectorAll('.glass').forEach(function (el) {
    el.addEventListener('pointermove', function (ev) {
      var b = el.getBoundingClientRect();
      el.style.setProperty('--mx', (((ev.clientX - b.left) / b.width) * 100).toFixed(1) + '%');
      el.style.setProperty('--my', (((ev.clientY - b.top) / b.height) * 100).toFixed(1) + '%');
    });
  });

  /* ٢. الهيدر بياخد ظل بعد أول تمرير */
  var hdr = document.querySelector('.hdr');
  if (hdr) {
    var onScroll = function () {
      hdr.classList.toggle('scrolled', window.scrollY > 8);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ٣. عدّاد الأرقام: <b data-count="15">٠</b> */
  document.querySelectorAll('[data-count]').forEach(function (el) {
    var target = Number(el.getAttribute('data-count')) || 0;
    if (reduce) return;
    var t0 = performance.now();
    var step = function (ts) {
      var p = Math.min(1, (ts - t0) / 760);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(target * e)).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; });
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  /* ٤. عناصر بتظهر وهي بتوصل للشاشة: <div class="rv" data-reveal> */
  if (!reduce && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (rows) {
      rows.forEach(function (r) {
        if (r.isIntersecting) { r.target.classList.add('rv'); io.unobserve(r.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('[data-reveal]').forEach(function (el) { io.observe(el); });
  }
})();
