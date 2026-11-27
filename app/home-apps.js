(function () {
    'use strict';

    var key = 'tsukuyomi.home-apps.v1';
    var pins = ['@youtube', '@netflix'];
    var draft;
    var known = Object.create(null);
    var removed = Object.create(null);
    var apps = Object.create(null);
    var baseline = 0;
    var lastSaved = '';

    function appKey(id) {
        if (typeof id !== 'string' || !id) {
            return false;
        }
        return id.charAt(0) !== '@' || id === '@youtube' || id === '@netflix';
    }

    function rememberKeys(values, target) {
        if (Array.isArray(values)) {
            values.forEach(function (id) {
                if (appKey(id)) {
                    target[id] = true;
                }
            });
        }
    }

    try {
        lastSaved = window.localStorage.getItem(key) || '';
        var saved = JSON.parse(lastSaved);
        if (saved && Array.isArray(saved.pins)) {
            pins = saved.pins.filter(function (id, index, all) {
                return appKey(id) && all.indexOf(id) === index;
            });
            baseline = Number(saved.baseline) || 0;
            rememberKeys(saved.known, known);
            rememberKeys(saved.removed, removed);
            if (Array.isArray(saved.cached)) {
                saved.cached.forEach(function (app) {
                    if (app && typeof app.id === 'string' && typeof app.name === 'string' &&
                            pins.indexOf(app.key) !== -1 && window.TsukuyomiTV.canLaunch(app)) {
                        apps[app.key] = app;
                    }
                });
            }
        }
    } catch (error) {
        // Keep the defaults when storage is unavailable.
    }

    function save() {
        var serialized = JSON.stringify({
            pins: pins,
            known: Object.keys(known),
            removed: Object.keys(removed),
            baseline: baseline,
            cached: pins.filter(function (id) { return apps[id] && id.charAt(0) !== '@'; })
                .map(function (id) { return apps[id]; })
        });
        if (serialized !== lastSaved) {
            try {
                window.localStorage.setItem(key, serialized);
                lastSaved = serialized;
            } catch (error) {
                // Changes are still available during this session.
            }
        }
    }

    function visiblePins() {
        return (draft || pins).filter(function (id) { return id.charAt(0) === '@' || apps[id]; });
    }

    function scan(entries, auto, lookup, total) {
        var present = Object.create(null);
        var currentIds = Object.create(null);
        var scannedAt = Date.now();
        entries.forEach(function (entry) {
            var app = entry.app;
            if (app.key !== app.id) {
                var at = pins.indexOf(app.id);
                if (at !== -1) {
                    if (pins.indexOf(app.key) === -1) {
                        pins[at] = app.key;
                    } else {
                        pins.splice(at, 1);
                    }
                }
                if (removed[app.id]) {
                    removed[app.key] = true;
                }
            }
            present[app.key] = true;
            currentIds[app.id] = true;
            apps[app.key] = app;
        });
        entries.forEach(function (entry) {
            var id = entry.app.key;
            if (baseline && !known[id] && !removed[id] && auto && id.charAt(0) !== '@' &&
                    pins.indexOf(id) === -1 &&
                    (!entry.installedAt || entry.installedAt >= baseline)) {
                pins.push(id);
            }
            known[id] = true;
        });
        Object.keys(apps).forEach(function (id) {
            if (!present[id]) {
                var result = currentIds[apps[id].id] ? null : lookup(apps[id]);
                if (result === null) {
                    delete apps[id];
                    var index = pins.indexOf(id);
                    if (index !== -1) {
                        pins.splice(index, 1);
                    }
                } else if (result) {
                    apps[id] = result;
                }
            }
        });
        // A completely empty platform response cannot even see the launcher.
        if (!baseline && total > 0) {
            baseline = scannedAt;
        }
        save();
    }

    function toggle(id) {
        if (!appKey(id)) {
            return;
        }
        var index = pins.indexOf(id);
        if (index !== -1) {
            pins.splice(index, 1);
            removed[id] = true;
        } else {
            pins.push(id);
            delete removed[id];
        }
        save();
    }

    function move(id, by) {
        var shown = visiblePins();
        var index = shown.indexOf(id);
        var other = shown[index + by];
        if (index === -1 || !other) {
            return false;
        }
        var order = draft || pins;
        var from = order.indexOf(id);
        order[order.indexOf(other)] = id;
        order[from] = other;
        if (!draft) {
            save();
        }
        return true;
    }

    function beginMove() {
        draft = pins.slice();
    }

    function finishMove(commit) {
        if (commit && draft) {
            pins = draft;
            save();
        }
        draft = null;
    }

    window.TsukuyomiHome = {
        scan: scan, visiblePins: visiblePins, toggle: toggle, move: move,
        beginMove: beginMove, finishMove: finishMove,
        get: function (id) { return apps[id]; },
        items: function () {
            return Object.keys(apps).map(function (id) { return apps[id]; }).sort(function (a, b) {
                return a.name.localeCompare(b.name);
            });
        }
    };
}());
