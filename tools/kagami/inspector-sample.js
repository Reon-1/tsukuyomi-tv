/* Paste once into an already attached TV Web Inspector Console. */
(function () {
    'use strict';
    var intervals = [];
    var previous;
    var frame;
    var timer;
    var done = false;

    function role(value) {
        if (/\/eclipse\/hair-packed\.png(?:["')]|$)/.test(value)) { return 'packed_hair'; }
        if (/\/eclipse\/hair\.png(?:["')]|$)/.test(value)) { return 'original_hair'; }
        if (/\/crimson_moon\/moon_halo\.png(?:["')]|$)/.test(value)) { return 'moon_halo'; }
        return null;
    }

    function finish(reason) {
        if (done) { return; }
        done = true;
        window.cancelAnimationFrame(frame);
        window.clearTimeout(timer);
        document.removeEventListener('visibilitychange', visibility);
        var stage = document.getElementById('stage');
        var scene = stage && stage.getAttribute('data-theme');
        var hair = document.getElementById('scene-hair');
        var perf = window.performance;
        var loads = null;
        if (perf && typeof perf.getEntriesByType === 'function') {
            loads = { packed_hair: 0, original_hair: 0, moon_halo: 0 };
            perf.getEntriesByType('resource').forEach(function (entry) {
                var key = role(entry.name);
                if (key) { loads[key] += 1; }
            });
        }
        intervals.sort(function (a, b) { return a - b; });
        function percentile(n) {
            return intervals.length ? Math.round(intervals[Math.ceil(n * intervals.length) - 1] * 100) / 100 : null;
        }
        console.log(JSON.stringify({
            metric: 'animation_callback_interval_ms',
            status: reason,
            scene: scene === 'eclipse' || scene === 'crimson_moon' ? scene : null,
            viewport: [window.innerWidth, window.innerHeight],
            samples: intervals.length,
            p50: percentile(0.5),
            p95: percentile(0.95),
            max: percentile(1),
            visible_hair: hair && !hair.hidden ? role(window.getComputedStyle(hair).backgroundImage) : null,
            resource_timing_entries: loads
        }));
    }

    function visibility() {
        if (document.hidden) { finish('hidden'); }
    }

    function sample(timestamp) {
        if (previous !== undefined && timestamp > previous) {
            intervals.push(timestamp - previous);
        }
        previous = timestamp;
        if (intervals.length >= 2400) { finish('limit'); }
        else { frame = window.requestAnimationFrame(sample); }
    }

    if (!window.requestAnimationFrame || !window.cancelAnimationFrame || document.hidden) {
        console.log('KAGAMI sampler unavailable on this page.');
        return;
    }
    document.addEventListener('visibilitychange', visibility);
    timer = window.setTimeout(function () { finish('timeout'); }, 10000);
    frame = window.requestAnimationFrame(sample);
}());
