// =====================================================
// Ekantik Compounding Strategy · page behaviour
//   1. Reveal-on-scroll
//   2. Risk dial (figures precomputed by tools/edge_model.py)
//   3. Live record strip, read from the public options journal
// =====================================================
(function () {
    'use strict';
    var $ = function (id) { return document.getElementById(id); };
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ── 1. Reveal on scroll ─────────────────────────────────────────
    var revealEls = [].slice.call(document.querySelectorAll('.rv'));
    if (reduced || !('IntersectionObserver' in window)) {
        revealEls.forEach(function (el) { el.classList.add('in'); });
    } else {
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) {
                if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
            });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
        revealEls.forEach(function (el) { io.observe(el); });
    }

    // ── 2. Risk dial ────────────────────────────────────────────────
    // Each stop: [1-in-100 drawdown, paths of 200,000 that lost half, deepest drawdown]
    var PATHS = 200000, ACCOUNT = 50000, CEILING_INDEX = 3;
    var STOPS = [0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.04, 0.05, 0.075, 0.1, 0.15, 0.2];
    var DIAL = {"measured":[[0.027,0,0.0525],[0.0537,0,0.0967],[0.0796,0,0.1417],[0.1053,0,0.1795],[0.1302,0,0.2466],[0.1544,0,0.3188],[0.2019,0,0.3594],[0.2446,0,0.4664],[0.3503,18,0.5556],[0.4406,386,0.6603],[0.5958,14446,0.8145],[0.7135,73490,0.9157]],"half":[[0.0515,0,0.1151],[0.1003,0,0.1924],[0.1476,0,0.3088],[0.1923,0,0.3382],[0.2353,0,0.4195],[0.2774,0,0.4888],[0.354,23,0.5646],[0.4233,262,0.6567],[0.5714,8353,0.8065],[0.686,42553,0.9004],[0.8428,153255,0.9845],[0.9266,195794,0.9967]],"zero":[[0.1688,0,0.258],[0.3103,0,0.4588],[0.4293,181,0.5851],[0.5299,4031,0.7149],[0.6128,16995,0.8189],[0.685,38445,0.8497],[0.7911,88102,0.9182],[0.8632,130634,0.959],[0.9549,185654,0.9939],[0.9864,198133,0.9992],[0.999,199991,1.0],[1.0,200000,1.0]]};
    var WORLD_NAME = { measured: 'the edge as measured', half: 'half the measured edge', zero: 'no edge at all' };

    var chartEl = $('dial-chart'), slider = $('dial-risk');
    if (chartEl && slider) {
        var W = 560, H = 330, L = 48, R = 14, T = 34, B = 36;
        var n = STOPS.length;
        var X = function (i) { return L + (W - L - R) * i / (n - 1); };
        var Y = function (v) { return T + (H - T - B) * (1 - v); };
        var pct = function (f) { var p = f * 100; return (p % 1 ? p.toFixed(1) : p.toFixed(0)) + '%'; };
        var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '">';
        [0, 0.25, 0.5, 0.75, 1].forEach(function (v) {
            svg += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>';
            svg += '<text class="t" x="' + (L - 8) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + (v ? '−' : '') + (v * 100) + '%</text>';
        });
        svg += '<rect class="ceil" x="' + L + '" y="' + T + '" width="' + (X(CEILING_INDEX) - L) + '" height="' + (H - T - B) + '"/>';
        svg += '<line class="ceil-l" x1="' + X(CEILING_INDEX) + '" x2="' + X(CEILING_INDEX) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
        svg += '<text class="ceil-t" x="' + (X(CEILING_INDEX) + 8) + '" y="' + (T + 14) + '">CEILING · 2%</text>';
        svg += '<line class="half" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0.5) + '" y2="' + Y(0.5) + '"/>';
        svg += '<text class="half-t" x="' + (W - R) + '" y="' + (Y(0.5) - 7) + '" text-anchor="end">HALF THE ACCOUNT</text>';
        STOPS.forEach(function (f, i) {
            if (i % 2 === 1 || i === 0) svg += '<text class="t" x="' + X(i) + '" y="' + (H - B + 18) + '" text-anchor="middle">' + pct(f) + '</text>';
        });
        Object.keys(DIAL).forEach(function (w) {
            var d = DIAL[w].map(function (s, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(s[0]).toFixed(1); }).join('');
            svg += '<path class="ln" data-w="' + w + '" d="' + d + '"/>';
        });
        svg += '<line class="pick-l" id="pick-l" x1="0" x2="0" y1="0" y2="' + (H - B) + '"/><circle class="pick" id="pick" r="8" cx="0" cy="0"/>';
        svg += '<text class="t" x="' + L + '" y="14">1-in-100 drawdown over five years, by risk per trade</text></svg>';
        chartEl.innerHTML = svg;

        var world = 'measured';
        var buttons = [].slice.call(document.querySelectorAll('.seg button'));
        var odds = function (hits) {
            if (!hits) return '0 of ' + PATHS.toLocaleString('en-US');   // an observed count, not a probability bound
            var p = hits / PATHS;
            if (p >= 0.995) return '> 99%';
            if (p >= 0.01) return (p * 100).toFixed(p < 0.1 ? 1 : 0) + '%';
            var one = PATHS / hits, mag = Math.pow(10, Math.floor(Math.log10(one)) - 1);
            return '1 in ' + (Math.round(one / mag) * mag).toLocaleString('en-US');
        };
        var paint = function () {
            var i = +slider.value, f = STOPS[i], s = DIAL[world][i];
            $('dial-out').textContent = pct(f);
            slider.setAttribute('aria-valuetext', pct(f).replace('%', ' percent') + ' of the account per trade');
            $('ro-cost').textContent = '$' + Math.round(ACCOUNT * f).toLocaleString('en-US');
            $('ro-streak').textContent = Math.ceil(Math.log(0.5) / Math.log(1 - f));
            $('ro-dd').textContent = '−' + (s[0] * 100).toFixed(s[0] < 0.2 ? 1 : 0) + '%';
            $('ro-ruin').textContent = odds(s[1]);
            $('pick').setAttribute('cx', X(i)); $('pick').setAttribute('cy', Y(s[0]));
            $('pick-l').setAttribute('x1', X(i)); $('pick-l').setAttribute('x2', X(i)); $('pick-l').setAttribute('y1', Y(s[0]));
            [].forEach.call(chartEl.querySelectorAll('.ln'), function (p) { p.classList.toggle('on', p.getAttribute('data-w') === world); });
            var v = $('dial-verdict'), over = i > CEILING_INDEX, deep = '−' + Math.round(s[2] * 100) + '%';
            var msg;
            if (!over && world === 'measured') msg = (i === CEILING_INDEX ? 'At the ceiling' : 'Inside the ceiling') + ', with the edge as measured. The worst path in 200,000 lost ' + deep.slice(1) + '.';
            else if (!over && world === 'half') msg = 'Half the edge gone, and still no path in 200,000 lost half. The worst lost ' + deep.slice(1) + '.';
            else if (!over) msg = 'No edge and no tripwire. ' + (s[1] ? 'Now the account can lose half. ' : 'The drawdowns deepen. ') + 'This is the world the tripwires are built to end early.';
            else if (world === 'measured') msg = 'Above the ceiling. We do not trade here' + (s[1] ? ', and this is why: losing half is now on the table.' : '. The margin for error is thinner with every step.');
            else msg = 'Above the ceiling, with ' + WORLD_NAME[world] + '. ' + (s[1] ? 'Losing half is a live possibility.' : 'The cushion is nearly gone.') + ' This is where accounts are lost.';
            v.textContent = msg;
            v.setAttribute('data-tone', (over || (world === 'zero' && s[1])) ? 'warn' : 'ok');
        };
        slider.style.setProperty('--ceil', (CEILING_INDEX / (n - 1) * 100) + '%');
        slider.addEventListener('input', paint);
        buttons.forEach(function (b) {
            b.addEventListener('click', function () {
                world = b.getAttribute('data-world');
                buttons.forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
                paint();
            });
        });
        paint();
    }

    // ── 3. Live record strip ────────────────────────────────────────
    // The page's analysis is a dated snapshot. This strip alone follows the
    // public journal, so a visitor always sees the current record.
    var JOURNAL = 'https://accelerator.ekantikcapital.com/data/options_trades.json';
    var SNAPSHOT_FILLS = 38;
    if (window.fetch && $('rec-n')) {
        fetch(JOURNAL, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (all) {
            var t = (Array.isArray(all) ? all : []).filter(function (x) { return x && x.outcome !== 'Open'; });
            if (t.length < SNAPSHOT_FILLS) return;
            var gp = 0, gl = 0, wins = 0, rs = 0, rn = 0;
            t.forEach(function (x) {
                var pl = +x.dollar_pl || 0;
                if (pl > 0) { wins++; gp += pl; } else { gl -= pl; }
                if (x.risk_dollars > 0) { rs += pl / x.risk_dollars; rn++; }
            });
            var exp = rn ? rs / rn : 0;
            $('rec-n').textContent = t.length;
            $('rec-wr').textContent = (wins / t.length * 100).toFixed(1) + '%';
            $('rec-pf').textContent = gl > 0 ? (gp / gl).toFixed(2) : '∞';
            $('rec-exp').textContent = (exp < 0 ? '−$' : '+$') + Math.abs(exp).toFixed(2);
            $('rec-dot').classList.add('dot--live');
            $('rec-status').lastChild.textContent = '$10,000 model portfolio · live from the journal';
            if ($('prog-n')) { $('prog-n').textContent = t.length; $('prog-fill').style.setProperty('--w', Math.min(100, t.length) + '%'); }
        }).catch(function () { /* keep the dated snapshot */ });
    }
})();
