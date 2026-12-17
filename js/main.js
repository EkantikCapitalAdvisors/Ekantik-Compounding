// =====================================================
// Ekantik Compounding Strategy · page behaviour
//   1. Reveal-on-scroll
//   2. Risk dial (figures precomputed by tools/edge_model.py)
//   3. Live record strip, read from the public options journal
//   4. Compounding ladder (arithmetic illustration the visitor sets)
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

    // ── 4. Compounding ladder ───────────────────────────────────────
    // Arithmetic only. Each step every unit banks one profit buffer, then one
    // unit is added if total risk per trade stays inside the 2% ceiling.
    //   stake (1×)   = ten trades of risk (the deepest simulated drawdown at the
    //                  measured edge was about ten trades of risk)
    //   record pace  = +0.514R a trade × 54.2 fills a year ≈ 27.8R a year
    var LD = { start: 50000, ceiling: 0.02, stakeTrades: 10, recordPace: 27.8, goal: 0.36 };
    var usd = function (v) { return '$' + Math.round(v).toLocaleString('en-US'); };
    var usdShort = function (v) {
        if (v >= 1e6) return '$' + (v / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M';
        return '$' + Math.round(v / 1e3) + 'K';
    };
    var trim = function (v, d) { return v.toFixed(d).replace(/\.?0+$/, ''); };
    var span = function (months) {
        var y = Math.floor(months / 12 + 1e-9), m = Math.round(months - y * 12);
        if (m === 12) { y++; m = 0; }
        return (y ? y + ' yr' : '') + (y && m ? ' ' : '') + (m || !y ? m + ' mo' : '');
    };
    var ladder = function (riskPct, bufX, months, years) {
        var u = LD.start * riskPct, stake = u * LD.stakeTrades, buffer = stake * bufX;
        var total = years * 12, whole = Math.floor(total / months + 1e-9), part = (total - whole * months) / months;
        var acct = LD.start, units = 1, rows = [], peak = 0, t = 0;
        for (var k = 1; k <= whole + (part > 1e-9 ? 1 : 0); k++) {
            var f = k <= whole ? 1 : part, share = units * u / acct, profit = units * buffer * f;
            t += months * f;
            peak = Math.max(peak, share);
            rows.push({ k: k, t0: t - months * f, t: t, units: units, risk: units * u, share: share, profit: profit, acct: acct + profit, part: f < 1 });
            acct += profit;
            units = Math.max(units, Math.min(units + 1, Math.floor(LD.ceiling * acct / u + 1e-9)));
        }
        var last = rows[rows.length - 1];
        return {
            u: u, stake: stake, buffer: buffer, rows: rows, end: acct, peak: peak, endShare: last.share, endUnits: last.units,
            cagr: Math.pow(acct / LD.start, 1 / years) - 1,
            goalEnd: LD.start * Math.pow(1 + LD.goal, years),
            pace: LD.stakeTrades * bufX * 12 / months,
            reserveX: (LD.start - stake) / stake
        };
    };

    var ldEls = { risk: $('ld-risk'), buf: $('ld-buf'), time: $('ld-time'), years: $('ld-years') };
    if (ldEls.risk && ldEls.buf && ldEls.time && ldEls.years && $('ld-chart')) {
        var CW = 560, CH = 330, CL = 62, CR = 16, CT = 16, CB = 36;
        var axisStep = function (v) {
            var raw = v / 4, pow = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / pow;
            return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * pow;
        };
        var yearTicks = function (years, X) {
            var s = '', every = years > 5 ? 2 : 1;
            for (var y = 0; y <= years; y += every) {
                s += '<text class="t" x="' + X(y * 12).toFixed(1) + '" y="' + (CH - CB + 20) + '" text-anchor="' + (y === 0 ? 'start' : (y + every > years ? 'end' : 'middle')) + '">' + (y ? 'Year ' + y : 'Start') + '</text>';
            }
            return s;
        };
        var paintLadder = function () {
            var r = +ldEls.risk.value / 100, bx = +ldEls.buf.value, mo = +ldEls.time.value, yrs = +ldEls.years.value;
            var m = ladder(r, bx, mo, yrs), total = yrs * 12;
            var fast = m.pace > LD.recordPace + 1e-9;

            // controls
            $('ld-risk-out').innerHTML = trim(r * 100, 2) + '% <small>' + usd(m.u) + '</small>';
            $('ld-buf-out').innerHTML = trim(bx, 1) + '× <small>' + usd(m.buffer) + '</small>';
            $('ld-time-out').textContent = mo + ' months';
            $('ld-years-out').textContent = yrs + (yrs === 1 ? ' year' : ' years');
            ldEls.risk.setAttribute('aria-valuetext', trim(r * 100, 2) + ' percent of the starting account, ' + Math.round(m.u) + ' dollars');
            ldEls.buf.setAttribute('aria-valuetext', trim(bx, 1) + ' times the working stake, ' + Math.round(m.buffer) + ' dollars');
            ldEls.time.setAttribute('aria-valuetext', mo + ' months');
            ldEls.years.setAttribute('aria-valuetext', yrs + (yrs === 1 ? ' year' : ' years'));
            Object.keys(ldEls).forEach(function (key) {
                var el = ldEls[key];
                el.style.setProperty('--ceil', ((+el.value - +el.min) / (+el.max - +el.min) * 100) + '%');
            });

            // the three layers
            $('ld-x-buf').textContent = trim(bx, 1) + '×';
            $('ld-a-buf').textContent = usd(m.buffer);
            $('ld-a-stake').textContent = usd(m.stake);
            $('ld-x-res').textContent = trim(m.reserveX, 1) + '×';
            $('ld-a-res').textContent = usd(LD.start - m.stake);
            $('ld-res-note').textContent = 'Capital standing behind the stake. ' + (m.reserveX > 10 + 1e-9 ? 'Deeper than the 6 to 10× working band: more cushion, a slower ladder.' : m.reserveX < 6 - 1e-9 ? 'Thinner than the 6 to 10× working band, though still inside the 2% ceiling.' : 'Inside the 6 to 10× working band.');

            // readout
            $('ld-end').textContent = usd(m.end);
            $('ld-cagr').textContent = (m.cagr * 100).toFixed(1) + '%';
            $('ld-goal').textContent = usd(m.goalEnd);
            $('ld-units').textContent = m.endUnits + (m.endUnits === 1 ? ' unit' : ' units');
            $('ld-share').textContent = (m.peak * 100).toFixed(1) + '% → ' + (m.endShare * 100).toFixed(1) + '%';
            $('ld-pace').innerHTML = trim(m.pace, 1) + 'R a year<small>The record has run at about 28R</small>';
            $('ld-total').textContent = 'Total profit ' + usd(m.end - LD.start) + ', before fees and taxes';
            var gap = m.end >= m.goalEnd ? 'ahead of' : 'behind';
            $('ld-verdict').textContent = fast
                ? 'Faster than the record. These terms ask ' + trim(m.pace, 1) + 'R a year of each unit, and the record has run at about 28. Read every figure on this panel as beyond the evidence.'
                : 'Inside the record. Each unit is asked for ' + trim(m.pace, 1) + 'R a year, and the record has run at about 28. The ladder ends ' + gap + ' the 36% goal path, with risk per trade never above ' + (m.peak * 100).toFixed(1) + '% of the account.';
            $('ld-verdict').setAttribute('data-tone', fast ? 'warn' : 'ok');
            $('ladder-calc').setAttribute('data-tone', fast ? 'warn' : 'ok');

            // chart 1: account value against the 36% goal path
            var top = Math.max(m.end, m.goalEnd), step = axisStep(top), yMax = Math.ceil(top / step - 1e-9) * step;
            var X = function (t) { return CL + (CW - CL - CR) * t / total; };
            var Y = function (v) { return CT + (CH - CT - CB) * (1 - v / yMax); };
            var s = '<svg viewBox="0 0 ' + CW + ' ' + CH + '">';
            for (var v = 0; v <= yMax + 1e-6; v += step) {
                s += '<line class="grid" x1="' + CL + '" x2="' + (CW - CR) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/>';
                s += '<text class="t" x="' + (CL - 8) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + (v ? usdShort(v) : '$0') + '</text>';
            }
            s += yearTicks(yrs, X);
            var g = '';
            for (var t = 0; t <= total; t++) g += (t ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(LD.start * Math.pow(1 + LD.goal, t / 12)).toFixed(1);
            var d = 'M' + X(0).toFixed(1) + ' ' + Y(LD.start).toFixed(1);
            m.rows.forEach(function (row) { d += 'L' + X(row.t).toFixed(1) + ' ' + Y(row.acct).toFixed(1); });
            s += '<path class="ld-area" d="' + d + 'L' + X(total).toFixed(1) + ' ' + Y(0).toFixed(1) + 'L' + X(0).toFixed(1) + ' ' + Y(0).toFixed(1) + 'Z"/>';
            s += '<path class="ld-goal" d="' + g + '"/><path class="ld-line" d="' + d + '"/>';
            s += '<circle class="ld-dot" r="5" cx="' + X(total).toFixed(1) + '" cy="' + Y(m.end).toFixed(1) + '"/></svg>';
            $('ld-chart').innerHTML = s;

            // chart 2: risk per trade as a share of the account
            var rTop = 0.025, RY = function (v) { return CT + (CH - CT - CB) * (1 - v / rTop); };
            s = '<svg viewBox="0 0 ' + CW + ' ' + CH + '">';
            [0, 0.005, 0.01, 0.015, 0.02, 0.025].forEach(function (v) {
                s += '<line class="grid" x1="' + CL + '" x2="' + (CW - CR) + '" y1="' + RY(v).toFixed(1) + '" y2="' + RY(v).toFixed(1) + '"/>';
                s += '<text class="t" x="' + (CL - 8) + '" y="' + (RY(v) + 4).toFixed(1) + '" text-anchor="end">' + trim(v * 100, 1) + '%</text>';
            });
            s += yearTicks(yrs, X);
            s += '<line class="ceil-l" x1="' + CL + '" x2="' + (CW - CR) + '" y1="' + RY(LD.ceiling).toFixed(1) + '" y2="' + RY(LD.ceiling).toFixed(1) + '"/>';
            s += '<text class="ceil-t" x="' + (CW - CR) + '" y="' + (RY(LD.ceiling) - 8).toFixed(1) + '" text-anchor="end">CEILING · 2%</text>';
            d = ''; var a = 'M' + X(0).toFixed(1) + ' ' + RY(0).toFixed(1);
            m.rows.forEach(function (row, i) {
                d += (i ? 'L' : 'M') + X(row.t0).toFixed(1) + ' ' + RY(row.share).toFixed(1) + 'L' + X(row.t).toFixed(1) + ' ' + RY(row.share).toFixed(1);
                a += 'L' + X(row.t0).toFixed(1) + ' ' + RY(row.share).toFixed(1) + 'L' + X(row.t).toFixed(1) + ' ' + RY(row.share).toFixed(1);
            });
            s += '<path class="ld-area" d="' + a + 'L' + X(total).toFixed(1) + ' ' + RY(0).toFixed(1) + 'Z"/><path class="ld-line ld-line--thin" d="' + d + '"/></svg>';
            $('ld-risk-chart').innerHTML = s;

            // every step
            $('ld-rows').innerHTML = m.rows.map(function (row) {
                return '<tr><td>' + row.k + (row.part ? ' (part)' : '') + '</td><td>' + span(row.t) + '</td><td>' + row.units + '</td><td>' + usd(row.risk) + '</td><td>' + (row.share * 100).toFixed(2) + '%</td><td>' + usd(row.profit) + '</td><td>' + usd(row.acct) + '</td></tr>';
            }).join('');
        };
        Object.keys(ldEls).forEach(function (key) { ldEls[key].addEventListener('input', paintLadder); });
        paintLadder();
    }
})();
