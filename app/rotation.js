(function () {
    'use strict';

    var data = window.TsukuyomiEternalArt;
    var catalog = Object.create(null);
    var keys = [];
    var key = 'tsukuyomi.eternal.rotation.v1';
    var minimum = 30 * 60000;
    var maximum = 75 * 60000;
    var record;
    var deadline;
    var cooldown;
    var failed = Object.create(null);

    [data.legacy, data.themes].forEach(function (group) {
        Object.keys(group).forEach(function (id) {
            if (group[id].weights.length) {
                catalog[id] = group[id].weights;
                keys.push(id);
            }
        });
    });

    function load() {
        try {
            var item = JSON.parse(window.localStorage.getItem(key));
            if (item && catalog[item.last] && typeof item.at === 'number' && isFinite(item.at) &&
                    typeof item.due === 'number' && item.due - item.at >= minimum &&
                    item.due - item.at <= maximum && Array.isArray(item.recent)) {
                item.recent = item.recent.slice(0, 3).filter(function (id, index, list) {
                    return typeof id === 'string' && catalog[id] && list.indexOf(id) === index;
                });
                return item;
            }
        } catch (error) {
            // Keep rotation usable in this session when storage is unavailable.
        }
        return {recent: []};
    }

    record = load();

    function choose(date, mode, active, now) {
        if (!isFinite(date.getTime())) {
            return null;
        }
        var hour = date.getHours();
        var band = hour < 6 || hour >= 22 ? 3 : hour < 12 ? 0 : hour < 18 ? 1 : 2;
        var candidates = keys.filter(function (id) {
            return id !== active && !(failed[id] > now);
        });
        var weighted = candidates.filter(function (id) { return catalog[id][band] > 0; });
        var pool = mode === 'adaptive' && weighted.length ? weighted : candidates;
        var total = 0;
        var limits = pool.map(function (id) {
            var rank = record.recent.indexOf(id);
            var weight = mode === 'adaptive' ? Math.max(1, catalog[id][band]) : 1;
            total += weight * (rank < 0 ? 1 : [.12, .36, .68][rank]);
            return total;
        });
        var draw = Math.random() * total;
        return pool.filter(function (id, index) { return draw < limits[index]; })[0] || null;
    }

    function resume(date, now) {
        var wall = date.getTime();
        if (record.last && isFinite(wall) && wall >= record.at - 60000 && wall < record.due) {
            if (deadline === undefined) {
                deadline = now + Math.min(maximum, record.due - wall);
            }
            return record.last;
        }
        return null;
    }

    function due(now) {
        return now >= (cooldown || 0) && (deadline === undefined || now >= deadline);
    }

    function committed(id, wall, now) {
        var dwell = minimum + Math.floor(Math.random() * (maximum - minimum + 1));
        deadline = now + dwell;
        if (!isFinite(wall) || !catalog[id]) {
            return;
        }
        var recent = [id].concat(record.recent.filter(function (previous) { return previous !== id; }));
        record = {last: id, at: wall, due: wall + dwell, recent: recent.slice(0, 3)};
        try {
            window.localStorage.setItem(key, JSON.stringify(record));
        } catch (error) {
            // The elapsed-time deadline still applies for this session.
        }
    }

    function fail(id, now) {
        deadline = undefined;
        failed[id] = now + 15 * 60000;
        cooldown = now + 60000;
    }

    function foreground(wall, now) {
        // A suspended engine may stop its monotonic clock. A missed wall deadline
        // then permits a single decision, regardless of how long it was hidden.
        if (deadline !== undefined && isFinite(wall) && record.due <= wall) {
            deadline = Math.min(deadline, now);
        }
    }

    function reset() {
        deadline = undefined;
        cooldown = undefined;
    }

    window.TsukuyomiRotation = {choose: choose, committed: committed, due: due,
        fail: fail, resume: resume, foreground: foreground, reset: reset,
        last: function () { return record.last; }};
}());
