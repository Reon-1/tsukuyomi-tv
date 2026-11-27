(function () {
    'use strict';

    var api = window.tizen || {};
    var self = 'h3R7p2N8vQ.RemoteCheck';
    var preview;
    var pendingLaunch;
    var launchTimer;
    // The stock YouTube ID was observed in the UA50MU6100's SDB app list.
    // Its catalog entry may be hidden from the Web Application API.
    var stockYouTube = { name: 'YouTube', id: '9Ur5IzDKqV.TizenYouTube' };
    var netflixFrontDoor = 'org.tizen.netflix-app';
    var netflixHelper = 'org.tizen.netflixlowmem';
    var blockedIds = Object.create(null);
    var catalogState = 'catalog pending';
    var youtubeTrace;
    var directOnNextYouTubePress = false;
    var traceKey = 'tsukuyomi.youtube.v132';

    function errorName(error) {
        return error && error.name ? error.name : 'Unavailable';
    }

    function saveTrace() {
        try {
            window.localStorage.setItem(traceKey, JSON.stringify(youtubeTrace));
        } catch (error) {
            // The current trace is still available in memory.
        }
    }

    function trace(request, event) {
        if (request.youtube) {
            request.trace.events.push(event + ' +' + (Date.now() - request.started) + 'ms');
            saveTrace();
        }
    }

    function youtubeDiagnostics() {
        var latest = youtubeTrace;
        try {
            latest = latest || JSON.parse(window.localStorage.getItem(traceKey));
        } catch (error) {
            // Ignore disabled storage or invalid contents.
        }
        return latest && Array.isArray(latest.events) ?
            'YouTube [' + latest.catalog + '; context ' + latest.context + ']: ' +
            latest.events.join(' → ') : '';
    }

    function probeContext(request, id) {
        function record(value) {
            if (youtubeTrace === request.trace) {
                request.trace.context = value;
                saveTrace();
            }
        }
        try {
            api.application.getAppsContext(function (contexts) {
                record(contexts.some(function (context) {
                    return context.appId === id;
                }) ? 'running reported' : 'not listed');
            }, function () { record('unavailable'); });
        } catch (error) {
            record('unavailable');
        }
    }

    function filteredReason(entry) {
        if (!entry || typeof entry.id !== 'string' || !entry.id ||
                typeof entry.name !== 'string' || !entry.name.trim()) {
            return 'Incomplete metadata';
        }
        if (entry.id === self) {
            return 'Current launcher';
        }
        if (entry.show === false) {
            return 'Hidden by Tizen';
        }
        if (entry.id === netflixHelper || entry.id === 'rJeHak5zRg.SpotifyService') {
            return 'Companion service';
        }
        // Technical diagnostics may be marked visible even though they are
        // unsuitable launcher destinations. Leave consumer app prefixes alone.
        var system = /^(?:org\.(?:tizen|samsung)|com\.samsung)\./i.test(entry.id);
        var label = entry.name.trim().replace(/[._/()-]+/g, ' ').replace(/ +/g, ' ').trim();
        var diagnostic = /^(?:samsung +)?(?:tv +)?(?:factory(?: (?:mode|test|menu|burn in))?|service menu|(?:rgb(?: panel)?|panel|picture|screen|display) +test(?: pattern)?|diagnostics?)$/i;
        var internalId = /(?:^|[. _-])(?:factory(?:[ _-]?(?:test|mode|menu))?|service[ _-]?menu|(?:rgb|panel|picture|screen|display)[ _-]?test|diagnostics?)(?:$|[. _-])/i;
        if (entry.id !== stockYouTube.id && entry.id !== netflixFrontDoor &&
                (diagnostic.test(label) || (system && internalId.test(entry.id)))) {
            return 'System diagnostics';
        }
        return '';
    }

    function canLaunch(app) {
        if (!app || filteredReason(app)) {
            return false;
        }
        return app.id === stockYouTube.id || !blockedIds[app.id];
    }

    function discover(done, fail) {
        try {
            api.application.getAppsInfo(function (entries) {
                if (!Array.isArray(entries)) {
                    catalogState = 'catalog unavailable';
                    fail('Invalid catalog');
                    return;
                }
                catalogState = entries.some(function (entry) {
                    return entry && entry.id === stockYouTube.id && entry.show !== false;
                }) ? 'catalog listed YouTube' : 'catalog omitted YouTube';
                var visible = Object.create(null);
                var blocked = Object.create(null);
                entries.forEach(function (entry) {
                    var reason = filteredReason(entry);
                    if (reason) {
                        if (entry && entry.id && reason !== 'Incomplete metadata') {
                            blocked[entry.id] = true;
                        }
                    } else if (!visible[entry.id]) {
                        visible[entry.id] = entry;
                    }
                });
                // A same-package service paired with an exact front door is a
                // stronger signal than the vendor prefix or its display name.
                Object.keys(visible).forEach(function (id) {
                    var app = visible[id];
                    var front = /Service$/.test(id) && visible[id.slice(0, -7)];
                    if (front && app.packageId && app.packageId === front.packageId) {
                        blocked[id] = true;
                        delete visible[id];
                    } else {
                        delete blocked[id];
                    }
                });
                blockedIds = blocked;
                done(Object.keys(visible).map(function (id) { return visible[id]; }).sort(function (a, b) {
                    return a.name.localeCompare(b.name);
                }), { total: entries.length, blocked: blocked });
            }, function (error) {
                catalogState = 'catalog rejected';
                fail(errorName(error));
            });
        } catch (error) {
            catalogState = 'catalog unavailable';
            fail(errorName(error));
        }
    }

    function lookup(id) {
        try {
            var entry = api.application.getAppInfo(id);
            if (!entry || entry.id !== id) {
                return undefined;
            }
            var reason = filteredReason(entry);
            if (reason === 'Incomplete metadata') {
                return undefined;
            }
            return reason ? null : entry;
        } catch (error) {
            // Only an explicit NotFound proves an omission was a removal.
            return errorName(error) === 'NotFoundError' ? null : undefined;
        }
    }

    function cancelLaunch(reason) {
        if (pendingLaunch && pendingLaunch.youtube) {
            trace(pendingLaunch, reason || 'cancelled');
            if (reason === 'launcher hidden') {
                directOnNextYouTubePress = false;
            }
        }
        clearTimeout(launchTimer);
        pendingLaunch = null;
    }

    function launch(app, report) {
        if (pendingLaunch) {
            return;
        }
        if (!canLaunch(app)) {
            report('This app cannot be opened here. Use Samsung Home → Apps.');
            return;
        }
        var request = {
            accepted: false,
            youtube: app.id === stockYouTube.id,
            started: Date.now()
        };
        pendingLaunch = request;
        if (request.youtube) {
            youtubeTrace = { catalog: catalogState, context: 'pending', events: [] };
            request.trace = youtubeTrace;
            probeContext(request, app.id);
        }
        function accepted() {
            if (pendingLaunch === request) {
                request.accepted = true;
                trace(request, 'accepted');
            }
        }

        function failed(error) {
            if (pendingLaunch === request) {
                var name = errorName(error);
                var canTryDirect = request.youtube && request.method === 'default' &&
                    name === 'UnknownError';
                if (canTryDirect) {
                    directOnNextYouTubePress = true;
                }
                cancelLaunch('rejected ' + (/^[A-Za-z]{1,32}$/.test(name) ? name : 'Error'));
                report(app.name + ' could not open here (' + name + '). ' +
                    (canTryDirect ? 'Press OK to try direct launch.' : 'Use Samsung Home → Apps.'));
            }
        }

        function observeHandoff() {
            clearTimeout(launchTimer);
            launchTimer = setTimeout(function () {
                if (pendingLaunch === request) {
                    if (request.youtube) {
                        directOnNextYouTubePress = request.method === 'default';
                    }
                    cancelLaunch(request.accepted ? 'accepted, no handoff' : 'no response');
                    report(request.accepted ? app.name + ' launch requested. Press OK to retry.' :
                        app.name + ' did not respond. Press OK to retry.');
                }
            }, 2800);
        }

        function direct(label) {
            request.method = 'direct';
            trace(request, label);
            observeHandoff();
            try {
                api.application.launch(app.id, accepted, failed);
            } catch (error) {
                failed(error);
            }
        }

        function youtubeControlRejected(error) {
            if (pendingLaunch !== request || request.method !== 'default') {
                return;
            }
            var name = errorName(error);
            if (name === 'NotSupportedError' || name === 'NotFoundError') {
                trace(request, 'default rejected ' + name);
                direct('direct fallback');
            } else {
                failed(error);
            }
        }

        function launchYouTube() {
            var useDirect = directOnNextYouTubePress;
            directOnNextYouTubePress = false;
            if (useDirect || typeof api.ApplicationControl !== 'function' ||
                    typeof api.application.launchAppControl !== 'function') {
                direct(useDirect ? 'direct on next OK' : 'direct, no control API');
                return;
            }
            request.method = 'default';
            trace(request, 'default control');
            observeHandoff();
            try {
                var control = new api.ApplicationControl('http://tizen.org/appcontrol/operation/default');
                api.application.launchAppControl(control, app.id, function () {
                    if (request.method === 'default') {
                        accepted();
                    }
                }, youtubeControlRejected);
            } catch (error) {
                youtubeControlRejected(error);
            }
        }

        try {
            if (typeof app.id !== 'string' || !app.id) {
                failed({ name: 'Invalid app ID' });
                return;
            }
            if (request.youtube) {
                launchYouTube();
                return;
            }
            observeHandoff();
            if (app.name.trim().toLowerCase() === 'netflix' &&
                    typeof api.ApplicationControl === 'function' &&
                    typeof api.application.launchAppControl === 'function') {
                var control = new api.ApplicationControl('http://tizen.org/appcontrol/operation/default');
                api.application.launchAppControl(control, app.id, accepted, failed);
            } else {
                api.application.launch(app.id, accepted, failed);
            }
        } catch (error) {
            failed(error);
        }
    }

    function sources(done, fail) {
        try {
            api.systeminfo.getPropertyValue('VIDEOSOURCE', function (info) {
                done((info.connected || []).filter(function (input) {
                    return input.type === 'HDMI';
                }).sort(function (a, b) { return a.number - b.number; }));
            }, function (error) { fail(errorName(error)); });
        } catch (error) {
            fail(errorName(error));
        }
    }

    function hideWindow() {
        try {
            api.tvwindow.hide(function () {}, function () {}, 'MAIN');
        } catch (error) {
            // The API can disappear while a Web app is suspended.
        }
    }

    function closePreview() {
        if (preview) {
            clearTimeout(preview.timer);
            preview = null;
            hideWindow();
        }
    }

    function showSource(input, report) {
        closePreview();
        var request = {};
        preview = request;

        function failed(error) {
            if (preview === request) {
                closePreview();
                report('HDMI preview unavailable (' + errorName(error) + '). Use Samsung Home → Source.');
            }
        }

        function shown() {
            if (preview !== request) {
                if (!preview) {
                    hideWindow();
                }
                return;
            }
            try {
                api.tvwindow.setSource(input, function () {
                    if (preview === request) {
                        clearTimeout(request.timer);
                        report('HDMI ' + input.number + ' preview requested. Return closes it.');
                    }
                }, failed, 'MAIN');
            } catch (error) {
                failed(error);
            }
        }

        request.timer = setTimeout(function () { failed({ name: 'No response' }); }, 4500);
        try {
            report('Opening HDMI ' + input.number + ' preview…');
            api.tvwindow.show(shown, failed, ['56%', '53%', '40%', '40%'], 'MAIN', 'FRONT');
        } catch (error) {
            failed(error);
        }
    }

    window.TsukuyomiTV = {
        discover: discover,
        lookup: lookup,
        shortcutKind: function (entry) {
            if (entry.id === stockYouTube.id) { return 'youtube'; }
            if (entry.id === netflixFrontDoor) { return 'netflix'; }
            return '';
        },
        youtube: function () {
            return api.application && typeof api.application.launch === 'function' ? stockYouTube : null;
        },
        youtubeDiagnostics: youtubeDiagnostics,
        canLaunch: canLaunch,
        launch: launch,
        cancelLaunch: cancelLaunch,
        sources: sources,
        showSource: showSource,
        closePreview: closePreview,
        hasPreview: function () { return Boolean(preview); }
    };
}());
