// =====================================================
// Ekantik Compounding Strategy · page behaviour
//   1. Reveal-on-scroll
//   2. Risk dial (figures precomputed by tools/edge_model.py)
//   3. Live record strip and latest alert, read from the public options journal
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
        var buttons = [].slice.call(document.querySelectorAll('#dial .seg button'));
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
    // The example alert in "Try the edge" is whichever alert closed most recently,
    // win or loss. Journal text is written with textContent only.
    var MODEL = 10000, MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var showAlert = function (x) {
        if (!$('al-name') || !x || !x.ticker || !(x.risk_dollars > 0) || !(+x.entry_price > 0)) return;
        var d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(x.trade_date || ''));
        if (!d || !MONTHS[d[1] - 1]) return;
        var pl = +x.dollar_pl || 0, r = pl / x.risk_dollars, sign = pl < 0 ? '−' : '+';
        var name = [String(x.ticker).slice(0, 8) + (x.strike ? ' ' + x.strike : '') + (x.option_type ? ' ' + String(x.option_type).slice(0, 4) : ''), x.expiry ? String(x.expiry).slice(0, 12) : ''].filter(Boolean).join(' · ');
        $('al-tag').textContent = 'The latest closed alert · ' + MONTHS[d[1] - 1] + ' ' + (+d[2]) + ', ' + d[3];
        $('al-name').textContent = name;
        $('al-entry').textContent = (x.direction ? String(x.direction).slice(0, 8) : 'Buy') + ' at $' + (+x.entry_price).toFixed(2);
        $('al-risk').textContent = '$' + Math.round(x.risk_dollars).toLocaleString('en-US') + ' · ' + (x.risk_dollars / MODEL * 100).toFixed(1) + '% of the $10,000 model';
        $('al-result').textContent = sign + '$' + Math.abs(Math.round(pl)).toLocaleString('en-US') + ' · ' + sign + Math.abs(r).toFixed(2) + 'R';
        $('al-dot').classList.add('dot--live');
    };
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
            showAlert(t[t.length - 1]);
        }).catch(function () { /* keep the dated snapshot */ });
    }

    // ── 4. Compounding ladder ───────────────────────────────────────
    // Arithmetic only, with the edge held constant. Risk per trade is held in
    // dollars until the account has banked the profit buffer; risk is then
    // raised in proportion to the account. The time to bank a buffer is an
    // output: buffer ÷ (pace of the edge × risk per trade). A larger buffer
    // therefore takes longer and compounds more slowly.
    //   stake (1×)   = ten trades of risk (the deepest simulated drawdown at the
    //                  measured edge was about ten trades of risk)
    //   record pace  = +0.514R a trade × 54.2 fills a year ≈ 27.8R a year
    var LD = { start: 50000, ceiling: 0.02, stakeTrades: 10, recordPace: 27.8, goal: 0.36 };
    var usd = function (v) { return '$' + Math.round(v).toLocaleString('en-US'); };
    var trim = function (v, d) { return v.toFixed(d).replace(/\.?0+$/, ''); };
    var usdAxis = function (v) {
        if (v >= 1e6) return '$' + trim(v / 1e6, 2) + 'M';
        if (v >= 1e3) return '$' + trim(v / 1e3, 1) + 'K';
        return '$' + Math.round(v);
    };
    var span = function (years) {
        var mo = years * 12;
        if (mo < 24) return trim(mo, 1) + (Math.abs(mo - 1) < 0.05 ? ' month' : ' months');
        return trim(years, 1) + ' years';
    };
    var when = function (years) {
        var mo = Math.round(years * 12), y = Math.floor(mo / 12), m = mo - y * 12;
        return (y ? y + ' yr' : '') + (y && m ? ' ' : '') + (m || !y ? m + ' mo' : '');
    };
    // risk: share of the account risked per trade · buf: profit buffer as a share
    // of the account · edge: share of the record's pace · years: time frame
    var ladder = function (risk, buf, edge, years) {
        var pace = LD.recordPace * edge;
        var stepYears = buf / (pace * risk);                   // time to bank one buffer
        var steps = Math.floor(years / stepYears + 1e-9);      // buffers banked in the time frame
        var part = years / stepYears - steps;                  // progress toward the next one
        var nodes = [{ k: 0, t: 0, acct: LD.start }];
        for (var k = 1; k <= steps; k++) nodes.push({ k: k, t: k * stepYears, acct: LD.start * Math.pow(1 + buf, k) });
        var lastAcct = nodes[nodes.length - 1].acct;
        var end = lastAcct * (1 + buf * Math.max(0, part));
        var stake = LD.start * risk * LD.stakeTrades;
        return {
            pace: pace, stepYears: stepYears, steps: steps, nodes: nodes, end: end,
            riskStart: LD.start * risk, riskEnd: lastAcct * risk,
            cagr: Math.pow(end / LD.start, 1 / years) - 1,
            goalEnd: LD.start * Math.pow(1 + LD.goal, years),
            stake: stake, buffer: LD.start * buf, reserveX: (LD.start - stake) / stake
        };
    };

    var ldEls = { risk: $('ld-risk'), buf: $('ld-buf'), years: $('ld-years') };
    if (ldEls.risk && ldEls.buf && ldEls.years && $('ld-chart')) {
        var CW = 560, CH = 330, CL = 62, CR = 16, CT = 16, CB = 36;
        var ldEdge = 1;
        var EDGE_NAME = { '1': 'the edge as measured', '0.75': 'three quarters of the measured edge', '0.5': 'half the measured edge' };
        var PACE_NOTE = { '1': "The record's pace so far", '0.75': "Three quarters of the record's pace", '0.5': "Half the record's pace" };
        var edgeButtons = [].slice.call(document.querySelectorAll('#ladder-calc .seg button'));
        var axisStep = function (v) {
            var raw = v / 4, pow = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / pow;
            return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * pow;
        };
        var frame = function (yMax, step, yrs, X, Y) {
            var s = '<svg viewBox="0 0 ' + CW + ' ' + CH + '">';
            for (var v = 0; v <= yMax + 1e-6; v += step) {
                s += '<line class="grid" x1="' + CL + '" x2="' + (CW - CR) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/>';
                s += '<text class="t" x="' + (CL - 8) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + (v ? usdAxis(v) : '$0') + '</text>';
            }
            var every = yrs > 5 ? 2 : 1;
            for (var y = 0; y <= yrs; y += every) {
                s += '<text class="t" x="' + X(y).toFixed(1) + '" y="' + (CH - CB + 20) + '" text-anchor="' + (y === 0 ? 'start' : (y + every > yrs ? 'end' : 'middle')) + '">' + (y ? 'Year ' + y : 'Start') + '</text>';
            }
            return s;
        };
        var paintLadder = function () {
            var r = +ldEls.risk.value / 100, bufUsd = +ldEls.buf.value, b = bufUsd / LD.start, yrs = +ldEls.years.value;
            var m = ladder(r, b, ldEdge, yrs);

            // controls
            $('ld-risk-out').innerHTML = trim(r * 100, 2) + '% <small>' + usd(m.riskStart) + '</small>';
            $('ld-buf-out').innerHTML = usd(bufUsd) + ' <small>' + trim(b * 100, 1) + '%</small>';
            $('ld-years-out').textContent = yrs + (yrs === 1 ? ' year' : ' years');
            $('ld-time-out').textContent = span(m.stepYears);
            ldEls.risk.setAttribute('aria-valuetext', trim(r * 100, 2) + ' percent of the account, ' + Math.round(m.riskStart) + ' dollars to start');
            ldEls.buf.setAttribute('aria-valuetext', bufUsd.toLocaleString('en-US') + ' dollars for every 50,000 dollars of account, ' + trim(b * 100, 1) + ' percent');
            ldEls.years.setAttribute('aria-valuetext', yrs + (yrs === 1 ? ' year' : ' years'));
            Object.keys(ldEls).forEach(function (key) {
                var el = ldEls[key];
                el.style.setProperty('--ceil', ((+el.value - +el.min) / (+el.max - +el.min) * 100) + '%');
            });

            // the three layers
            $('ld-x-buf').textContent = trim(m.buffer / m.stake, 1) + '×';
            $('ld-a-buf').textContent = usd(m.buffer);
            $('ld-a-stake').textContent = usd(m.stake);
            $('ld-x-res').textContent = trim(m.reserveX, 1) + '×';
            $('ld-a-res').textContent = usd(LD.start - m.stake);
            $('ld-res-note').textContent = 'Capital standing behind the stake. ' + (m.reserveX > 10 + 1e-9 ? 'Deeper than the 6 to 10× working band: more cushion, slower growth.' : m.reserveX < 6 - 1e-9 ? 'Thinner than the 6 to 10× working band, though still inside the 2% ceiling.' : 'Inside the 6 to 10× working band.');

            // readout
            $('ld-end').textContent = usd(m.end);
            $('ld-cagr').textContent = (m.cagr * 100).toFixed(1) + '%';
            $('ld-goal').textContent = usd(m.goalEnd);
            $('ld-steps').textContent = m.steps;
            $('ld-risk-range').textContent = usd(m.riskStart) + ' → ' + usd(m.riskEnd);
            $('ld-pace').innerHTML = trim(m.pace, 1) + 'R a year<small>' + PACE_NOTE[String(ldEdge)] + '</small>';
            $('ld-total').textContent = 'Total profit ' + usd(m.end - LD.start) + ', before fees and taxes';
            var lead = ldEdge === 1 ? 'At these terms' : 'With ' + EDGE_NAME[String(ldEdge)] + ',';
            var msg;
            if (!m.steps) msg = lead + ' the buffer takes about ' + span(m.stepYears) + ' to bank. That is longer than this time frame, so size is never raised.';
            else if (m.end >= m.goalEnd) msg = lead + ' each buffer takes about ' + span(m.stepYears) + ' to bank, and the ladder ends ahead of the 36% goal path.' + (ldEdge === 1 ? ' The goal is set below what the measured edge implies, on purpose.' : ' Even a weaker edge clears the goal at this risk.');
            else msg = lead + ' each buffer takes about ' + span(m.stepYears) + ' to bank, and the ladder ends behind the 36% goal path. A smaller buffer or more risk per trade closes the gap. The ceiling stays at 2%.';
            $('ld-verdict').textContent = msg;

            // chart 1: account value against the 36% goal path
            var top = Math.max(m.end, m.goalEnd), step = axisStep(top), yMax = Math.ceil(top / step - 1e-9) * step;
            var X = function (t) { return CL + (CW - CL - CR) * t / yrs; };
            var Y = function (v) { return CT + (CH - CT - CB) * (1 - v / yMax); };
            var s = frame(yMax, step, yrs, X, Y), g = '', d = '';
            for (var i = 0; i <= yrs * 12; i++) g += (i ? 'L' : 'M') + X(i / 12).toFixed(1) + ' ' + Y(LD.start * Math.pow(1 + LD.goal, i / 12)).toFixed(1);
            m.nodes.forEach(function (n, j) { d += (j ? 'L' : 'M') + X(n.t).toFixed(1) + ' ' + Y(n.acct).toFixed(1); });
            d += 'L' + X(yrs).toFixed(1) + ' ' + Y(m.end).toFixed(1);
            s += '<path class="ld-area" d="' + d + 'L' + X(yrs).toFixed(1) + ' ' + Y(0).toFixed(1) + 'L' + X(0).toFixed(1) + ' ' + Y(0).toFixed(1) + 'Z"/>';
            s += '<path class="ld-goal" d="' + g + '"/><path class="ld-line" d="' + d + '"/>';
            s += '<circle class="ld-dot" r="5" cx="' + X(yrs).toFixed(1) + '" cy="' + Y(m.end).toFixed(1) + '"/></svg>';
            $('ld-chart').innerHTML = s;

            // chart 2: risk per trade in dollars, a staircase of banked buffers
            var rStep = axisStep(m.riskEnd), rMax = Math.ceil(m.riskEnd / rStep - 1e-9) * rStep;
            var RY = function (v) { return CT + (CH - CT - CB) * (1 - v / rMax); };
            s = frame(rMax, rStep, yrs, X, RY); d = '';
            m.nodes.forEach(function (n, j) {
                var t1 = j + 1 < m.nodes.length ? m.nodes[j + 1].t : yrs, y = RY(n.acct * r).toFixed(1);
                d += (j ? 'L' : 'M') + X(n.t).toFixed(1) + ' ' + y + 'L' + X(t1).toFixed(1) + ' ' + y;
            });
            s += '<path class="ld-area" d="' + d + 'L' + X(yrs).toFixed(1) + ' ' + RY(0).toFixed(1) + 'L' + X(0).toFixed(1) + ' ' + RY(0).toFixed(1) + 'Z"/>';
            s += '<path class="ld-line ld-line--thin" d="' + d + '"/></svg>';
            $('ld-risk-chart').innerHTML = s;

            // every step
            $('ld-rows').innerHTML = m.nodes.map(function (n) {
                return '<tr><td>' + (n.k ? n.k : 'Start') + '</td><td>' + (n.k ? when(n.t) : '') + '</td><td>' + usd(n.acct) + '</td><td>' + usd(n.acct * r) + '</td><td>' + usd(n.acct * b) + '</td></tr>';
            }).join('') + '<tr><td>End</td><td>' + when(yrs) + '</td><td>' + usd(m.end) + '</td><td></td><td></td></tr>';
        };
        Object.keys(ldEls).forEach(function (key) { ldEls[key].addEventListener('input', paintLadder); });
        edgeButtons.forEach(function (btn) {
            btn.addEventListener('click', function () {
                ldEdge = +btn.getAttribute('data-edge');
                edgeButtons.forEach(function (o) { o.setAttribute('aria-pressed', o === btn ? 'true' : 'false'); });
                paintLadder();
            });
        });
        paintLadder();
    }
})();
