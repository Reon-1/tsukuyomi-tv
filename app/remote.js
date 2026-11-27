(function () {
    'use strict';

    var stage = document.getElementById('stage');
    var wallpaper = document.getElementById('wallpaper');
    var face = document.getElementById('portrait-eyes');
    var tv = window.TsukuyomiTV;
    var home = window.TsukuyomiHome;
    var icons = window.TsukuyomiIcons;
    var scene = window.TsukuyomiScene;
    var dockPosition = document.getElementById('dock-position');
    var overlay = document.getElementById('transition');
    var handoff = document.getElementById('handoff');
    var frame = document.getElementById('frame');
    var status = document.getElementById('status');
    var pinOptionsHint = document.getElementById('pin-options');
    var settingGuide = document.getElementById('setting-guide');
    var moveGuide = document.getElementById('move-guide');
    var motionPreference = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    var storageKey = 'tsukuyomi.preferences.v1';
    var eternalKey = 'tsukuyomi.eternal.preferences.v1';
    var eternalThemes = window.TsukuyomiEternalArt.themes;
    var legacyWallpaper = 'night';
    var choices = {
        wallpaper: scene.choices,
        themeMode: [['manual', 'Manual'], ['auto', 'Fixed Schedule'],
            ['adaptive', 'Adaptive — Eternal Cycle'], ['shuffle', 'Shuffle']],
        weatherCity: window.TsukuyomiWeather.choices,
        motion: [['light', 'Light'], ['full', 'Full'], ['static', 'Static']],
        idleSeconds: [[15, '15 sec'], [30, '30 sec'], [60, '60 sec'], [120, '120 sec']]
    };
    var settings = {
        intro: true, handoff: true, tracking: true, ambient: true, reduced: false, wallpaper: 'night',
        themeMode: 'manual', clock: true, weather: false, weatherCity: 'kathmandu', autoPin: true, motion: 'light', idle: true, idleSeconds: 30, idleQuote: true
    };
    var pages = {};
    var page;
    var selected = 0;
    var focusIndicator;
    var homeSelection = 0;
    var dockSelection = -1;
    var utilitySelection = 0;
    var shortcuts = { youtube: null, netflix: null };
    var catalogRequest;
    var pendingCatalog;
    var catalogMessage = 'Checking available apps…';
    var menuApp;
    var menuFromHome;
    var movingPin;
    var slidingCard;
    var appsListKey;
    var pickerIndex = 0;
    var viewTrail = [];
    var sourceRequest;
    var idleTimer;
    var idle = false;
    var suspended = document.hidden;
    var wakeCode;
    var pressed = Object.create(null);
    var actionPulseTimer;
    var pulsingButton;
    var external;
    var handoffTimer;
    var handoffRevealTimer;
    var transitionTimer;
    var pendingImage;
    var transitionMode;
    var frameCount = 12;
    var frameTime = 65;
    var frameSize = 256;
    var framesPerRow = 6;

    try {
        var stored = window.localStorage.getItem(storageKey);
        var saved = JSON.parse(stored);
        Object.keys(settings).forEach(function (key) {
            if (!saved) {
                return;
            }
            var value = saved[key];
            if (key === 'wallpaper' && typeof value === 'boolean') {
                value = value ? 'night' : 'normal';
            }
            if (choices[key] ? choices[key].some(function (option) { return option[0] === value; }) :
                    typeof value === 'boolean') {
                settings[key] = value;
            }
        });
        if (eternalThemes[settings.wallpaper]) {
            settings.wallpaper = legacyWallpaper;
        }
        if (settings.themeMode !== 'manual' && settings.themeMode !== 'auto') {
            settings.themeMode = 'manual';
        }
        legacyWallpaper = settings.wallpaper;
        var eternal = JSON.parse(window.localStorage.getItem(eternalKey));
        if (stored === null) {
            settings.themeMode = 'adaptive';
        } else if (eternal && eternal.base === legacyWallpaper && eternal.baseMode === settings.themeMode) {
            if (typeof eternal.wallpaper === 'string' &&
                    Object.prototype.hasOwnProperty.call(eternalThemes, eternal.wallpaper)) {
                settings.wallpaper = eternal.wallpaper;
            }
            if (eternal.mode === 'adaptive' || eternal.mode === 'shuffle') {
                settings.themeMode = eternal.mode;
            }
        }
    } catch (error) {
        // Storage may be disabled. Settings still work for the current session.
    }

    function resize() {
        var width = window.innerWidth;
        var height = window.innerHeight;
        var scale = Math.min(width / 1920, height / 1080);
        stage.style.left = Math.round((width - 1920 * scale) / 2) + 'px';
        stage.style.top = Math.round((height - 1080 * scale) / 2) + 'px';
        stage.style.transform = 'scale(' + scale + ')';
    }

    function lookAtFocus() {
        var enabled = page === pages.home && !idle && !external && !transitionMode &&
            !suspended && !document.hidden && settings.tracking && !reducedMotion() && settings.motion !== 'static';
        var point;
        if (enabled && focusIndicator) {
            // Read the stage-space center independent of the focus scale transition.
            var tile = focusIndicator;
            point = { x: tile.offsetWidth / 2, y: tile.offsetHeight / 2 };
            while (tile && tile !== stage) {
                point.x += tile.offsetLeft;
                point.y += tile.offsetTop;
                tile = tile.offsetParent;
                if (tile && tile !== stage) {
                    point.x -= tile.scrollLeft;
                    point.y -= tile.scrollTop;
                }
            }
        }
        scene.aim(point, enabled);
    }

    function updateHints(button) {
        var action = button.getAttribute('data-action');
        var options = page === pages.home && !movingPin && button.parentNode === page.list;
        var adjustable = page === pages.settings && action !== 'wallpaper' &&
            Object.prototype.hasOwnProperty.call(settings, action);
        if (pinOptionsHint.hidden === options) {
            pinOptionsHint.hidden = !options;
        }
        if (settingGuide.hidden === adjustable) {
            settingGuide.hidden = !adjustable;
        }
    }

    function select(index) {
        var button = page.buttons[index];
        if (!button) {
            return;
        }
        selected = index;
        if (page === pages.home) {
            if (button.parentNode === page.list) {
                dockSelection = index;
            } else {
                utilitySelection = index;
            }
        }
        if (page === pages.apps && button.itemKey) {
            appsListKey = button.itemKey;
        }
        if (focusIndicator !== button) {
            if (focusIndicator) {
                focusIndicator.classList.remove('selected');
            }
            focusIndicator = button;
            focusIndicator.classList.add('selected');
        }
        if (page === pages.home && focusIndicator.parentNode === page.list) {
            var left = focusIndicator.offsetLeft;
            var right = left + focusIndicator.offsetWidth;
            if (left < page.list.scrollLeft) {
                page.list.scrollLeft = left;
            } else if (right > page.list.scrollLeft + page.list.clientWidth) {
                page.list.scrollLeft = right - page.list.clientWidth;
            }
        } else if (page.list && focusIndicator.parentNode === page.list) {
            var top = focusIndicator.offsetTop;
            var bottom = top + focusIndicator.offsetHeight;
            if (top < page.list.scrollTop) {
                page.list.scrollTop = top;
            } else if (bottom > page.list.scrollTop + page.list.clientHeight) {
                page.list.scrollTop = bottom - page.list.clientHeight;
            }
        }
        updateHints(button);
        refreshVisibleIcons(page);
        if (page === pages.themes) {
            refreshThemeThumbnails();
        }
        lookAtFocus();
    }

    function focus(index) {
        select(index);
        page.buttons[index].focus();
    }

    function openView(name, index) {
        viewTrail.push({ name: page.element.id, button: page.buttons[selected], index: selected });
        show(name, index);
    }

    function show(name, index) {
        var next = pages[name];
        if (!next || !next.buttons.length) {
            return;
        }
        setIdle(false);
        clearExternal();
        if (page) {
            if (page === pages.home) {
                homeSelection = selected;
            } else if (page === pages.themes) {
                clearThemeThumbnails();
            } else if (page === pages.sources) {
                cancelSourceDiscovery();
                tv.closePreview();
            }
            page.element.hidden = true;
        }
        status.textContent = '';
        page = next;
        stage.setAttribute('data-view', name);
        page.element.hidden = false;
        if (page === pages.about) {
            document.getElementById('youtube-diagnostic').textContent = tv.youtubeDiagnostics();
        }
        focus(typeof index === 'number' ? index : name === 'home' ? homeSelection : 0);
        scheduleAmbient();
    }

    function reducedMotion() {
        return settings.reduced || Boolean(motionPreference && motionPreference.matches);
    }

    function setIdle(value) {
        if (idle !== value) {
            idle = value;
            stage.classList.toggle('cinematic-idle', idle);
            scheduleAmbient();
        }
    }

    function scheduleIdle() {
        clearTimeout(idleTimer);
        if (settings.idle && page === pages.home && !idle && !external && !movingPin &&
                !transitionMode && !suspended && !document.hidden) {
            idleTimer = setTimeout(function () { setIdle(true); }, settings.idleSeconds * 1000);
        }
    }

    function stopAmbient() {
        clearTimeout(idleTimer);
        scene.present(false, false, false, false, false);
        scene.aim(null, false);
    }

    function scheduleAmbient() {
        scheduleIdle();
        var visible = Boolean(page && !external && !transitionMode && !suspended && !document.hidden);
        scene.present(visible && page === pages.home, visible && settings.ambient, visible && settings.ambient &&
            !reducedMotion() && settings.motion !== 'static', settings.motion === 'full', idle, visible, Boolean(movingPin));
        lookAtFocus();
    }

    function stopActionPulse() {
        clearTimeout(actionPulseTimer);
        if (pulsingButton) {
            pulsingButton.classList.remove('action-pulse');
            pulsingButton = null;
        }
    }

    function actionPulse() {
        stopActionPulse();
        if (!reducedMotion()) {
            pulsingButton = focusIndicator;
            pulsingButton.classList.add('action-pulse');
            actionPulseTimer = setTimeout(stopActionPulse, 285);
        }
    }

    function applySettings() {
        var indicators = document.querySelectorAll('[data-value]');

        stage.classList.toggle('reduced', reducedMotion());
        stage.classList.toggle('still-portrait', reducedMotion() || settings.motion === 'static' || !settings.tracking);
        stage.classList.toggle('quote-enabled', settings.idleQuote);
        scene.configure({
            manual: settings.wallpaper,
            mode: settings.themeMode,
            clock: settings.clock,
            weather: settings.weather && settings.weatherCity,
            captions: settings.idleQuote,
            onError: function (name) { reportStatus(name + ' could not load.'); },
            animated: !reducedMotion() && settings.motion !== 'static'
        });
        Array.prototype.forEach.call(indicators, function (indicator) {
            var key = indicator.getAttribute('data-value');
            if (choices[key]) {
                var option = choices[key].filter(function (value) { return value[0] === settings[key]; })[0];
                indicator.textContent = option[1];
            } else {
                indicator.textContent = settings[key] ? 'On' : 'Off';
                indicator.parentNode.setAttribute('aria-pressed', String(settings[key]));
            }
        });
        lookAtFocus();
        scheduleAmbient();
    }

    function changeSetting(key, direction) {
        if (!choices[key]) {
            setSetting(key, direction ? direction > 0 : !settings[key]);
            return;
        }
        var options = choices[key];
        var previous = options.map(function (option) { return option[0]; }).indexOf(settings[key]);
        var next = (previous + (direction || 1) + options.length) % options.length;
        setSetting(key, options[next][0]);
    }

    function setSetting(key, enabled) {
        if (settings[key] === enabled && (key !== 'wallpaper' || settings.themeMode === 'manual')) {
            return;
        }
        settings[key] = enabled;
        if (key === 'wallpaper') {
            settings.themeMode = 'manual';
            if (!eternalThemes[enabled]) {
                legacyWallpaper = enabled;
            }
        }
        try {
            var legacyMode = settings.themeMode === 'auto' ? 'auto' : 'manual';
            window.localStorage.setItem(storageKey, JSON.stringify(settings, function (name, value) {
                return name === 'wallpaper' ? legacyWallpaper : name === 'themeMode' ? legacyMode : value;
            }));
            if (eternalThemes[settings.wallpaper] || settings.themeMode !== legacyMode) {
                window.localStorage.setItem(eternalKey, JSON.stringify({
                    base: legacyWallpaper, baseMode: legacyMode, wallpaper: settings.wallpaper, mode: settings.themeMode
                }));
            } else {
                window.localStorage.removeItem(eternalKey);
            }
        } catch (error) {
            status.textContent = 'Settings are available for this session.';
        }
        applySettings();
    }

    function clearTransition() {
        clearTimeout(transitionTimer);
        if (pendingImage) {
            pendingImage.onload = null;
            pendingImage.onerror = null;
            pendingImage = null;
        }
        transitionMode = null;
        frame.style.backgroundImage = '';
        overlay.hidden = true;
        overlay.classList.remove('reveal');
    }

    function hideHandoff() {
        handoff.hidden = true;
        handoff.classList.remove('handoff-reveal');
        stage.classList.remove('app-handoff');
    }

    function clearExternal(reason) {
        clearTimeout(handoffTimer);
        clearTimeout(handoffRevealTimer);
        hideHandoff();
        stopActionPulse();
        tv.cancelLaunch(reason);
        external = null;
        if (reason !== 'launcher hidden') {
            applyPendingCatalog();
        }
    }

    function applyPendingCatalog() {
        if (pendingCatalog && !movingPin && !external && !suspended && !document.hidden) {
            var apply = pendingCatalog;
            pendingCatalog = null;
            apply();
        }
    }

    function startExternal(app) {
        if (!tv.canLaunch(app)) {
            reportStatus('This app cannot be opened here. Use Samsung Home → Apps.');
            return;
        }
        var request = { dispatched: false };
        external = request;
        stopAmbient();
        actionPulse();
        reportStatus('Opening ' + app.name + '…');

        function dispatch() {
            if (external !== request || suspended || document.hidden) {
                return;
            }
            request.dispatched = true;
            tv.launch(app, function (message) {
                if (external !== request) {
                    return;
                }
                clearExternal();
                focus(selected);
                reportStatus(message);
                scheduleAmbient();
            });
            if (external === request && !handoff.hidden) {
                handoffRevealTimer = setTimeout(function () {
                    // Avoid a dark screen if the platform accepts without foregrounding the app.
                    handoff.classList.add('handoff-reveal');
                    stage.classList.remove('app-handoff');
                    handoffRevealTimer = setTimeout(hideHandoff, 110);
                }, 225);
            }
        }

        request.dispatch = dispatch;
        // Keep the verified stock YouTube path in the OK handler. On this TV
        // launching it must not depend on an animation timer or visibility event.
        if (settings.handoff && !reducedMotion() && app.name.trim().toLowerCase() !== 'youtube') {
            stage.classList.add('app-handoff');
            handoff.hidden = false;
            handoffTimer = setTimeout(dispatch, 190);
        } else {
            dispatch();
        }
    }

    function exitApp() {
        clearTransition();
        try {
            window.tizen.application.getCurrentApplication().exit();
        } catch (error) {
            viewTrail.length = 0;
            show('home', homeSelection);
            status.textContent = 'Exit is available from the Samsung TV app.';
            scheduleAmbient();
        }
    }

    function playSequence(mode) {
        var url = 'assets/' + mode + '.png';
        var started;

        function finish() {
            if (mode === 'close') {
                exitApp();
            } else {
                overlay.classList.add('reveal');
                transitionTimer = setTimeout(function () {
                    clearTransition();
                    scheduleAmbient();
                }, 180);
            }
        }

        function tick() {
            var elapsed = Date.now() - started;
            var index = Math.floor(elapsed / frameTime);

            if (index >= frameCount) {
                finish();
                return;
            }
            frame.style.backgroundPosition = (-index % framesPerRow * frameSize) + 'px ' +
                (-Math.floor(index / framesPerRow) * frameSize) + 'px';
            transitionTimer = setTimeout(tick, Math.max(1, (index + 1) * frameTime - elapsed));
        }

        clearTransition();
        stopAmbient();
        transitionMode = mode;
        overlay.hidden = false;
        pendingImage = new Image();
        pendingImage.onload = function () {
            clearTimeout(transitionTimer);
            frame.style.backgroundImage = 'url(' + url + ')';
            started = Date.now();
            tick();
        };
        pendingImage.onerror = function () {
            clearTimeout(transitionTimer);
            finish();
        };
        transitionTimer = setTimeout(function () {
            pendingImage.onload = null;
            pendingImage.onerror = null;
            finish();
        }, 390);
        pendingImage.src = url;
    }

    function returnToPrevious() {
        if (page === pages.sources && tv.hasPreview()) {
            tv.closePreview();
            status.textContent = '';
        } else if (page === pages.home) {
            openView('confirm');
        } else {
            if (page === pages['app-actions']) {
                menuApp = null;
                menuFromHome = false;
            }
            var origin = viewTrail.pop();
            if (origin && origin.name !== 'home') {
                show(origin.name, restoredIndex(origin.button, origin.index, pages[origin.name]));
            } else {
                show('home', homeSelection);
            }
        }
    }

    function openAppOptions(item) {
        menuApp = item;
        menuFromHome = page === pages.home;
        renderAppActions();
        openView('app-actions');
    }

    function beginDockMove() {
        movingPin = menuApp.key;
        home.beginMove();
        moveGuide.hidden = false;
        stage.classList.add('dock-moving');
        returnToPrevious();
    }

    function clearCardSlide() {
        if (slidingCard) {
            slidingCard.classList.remove('slide-from-left', 'slide-from-right');
            slidingCard = null;
        }
    }

    function shiftDockPin(by) {
        if (!home.move(movingPin, by)) {
            return;
        }
        clearCardSlide();
        if (settings.motion !== 'static' && !reducedMotion()) {
            slidingCard = page.buttons[selected + by];
            slidingCard.classList.add(by < 0 ? 'slide-from-left' : 'slide-from-right');
        }
        renderDock();
    }

    function finishDockMove(commit) {
        home.finishMove(commit);
        movingPin = null;
        clearCardSlide();
        moveGuide.hidden = true;
        stage.classList.remove('dock-moving');
        renderDock();
        applyPendingCatalog();
        scheduleAmbient();
    }

    function activate(action, button) {
        scene.interact();
        if (transitionMode === 'close' || external || suspended || document.hidden) {
            return;
        }
        if (idle) {
            setIdle(false);
            focus(selected);
            scheduleIdle();
            return;
        }
        if (transitionMode === 'open') {
            clearTransition();
            scheduleAmbient();
        }

        if (action === 'youtube' || action === 'netflix') {
            var target = shortcut(action);
            if (target) {
                startExternal(target);
            } else {
                reportStatus('Open ' + (action === 'youtube' ? 'YouTube' : 'Netflix') + ' from Samsung Home → Apps.');
            }
        } else if (action === 'app') {
            startExternal(button.tvItem);
        } else if (action === 'app-menu' && button.tvItem) {
            openAppOptions(button.tvItem);
        } else if (action === 'move-on-home' && menuApp && menuFromHome) {
            beginDockMove();
        } else if (action === 'open-app') {
            var app = menuApp && menuTarget(menuApp.key);
            if (app) {
                startExternal(app);
            } else {
                reportStatus('This app is unavailable here. Try Samsung Home → Apps.');
            }
        } else if (action === 'toggle-pin' || action === 'pin-left' || action === 'pin-right') {
            if (!menuApp || !canManage(menuApp.key)) {
                reportStatus('This app is unavailable here.');
                return;
            }
            if (action === 'toggle-pin') {
                home.toggle(menuApp.key);
            } else {
                home.move(menuApp.key, action === 'pin-left' ? -1 : 1);
            }
            reportStatus('');
            renderCatalog();
        } else if (action === 'source') {
            tv.showSource(button.tvItem, reportStatus);
        } else if (action === 'sources') {
            openView('sources');
            discoverSources();
        } else if (action === 'apps') {
            openView('apps', appsRowIndex());
        } else if (action === 'refresh') {
            discoverApps(true);
        } else if (action === 'wallpaper') {
            pickerIndex = scene.themes.map(function (theme) { return theme.key; }).indexOf(settings.wallpaper);
            openView('themes', Math.max(0, pickerIndex));
        } else if (action === 'choose-theme') {
            setSetting('wallpaper', button.sceneKey);
            returnToPrevious();
        } else if (Object.prototype.hasOwnProperty.call(settings, action)) {
            changeSetting(action, 0);
        } else if (action === 'back') {
            returnToPrevious();
        } else if (action === 'exit') {
            if (reducedMotion()) {
                exitApp();
            } else {
                playSequence('close');
            }
        } else if (action === 'settings' || action === 'about' || action === 'confirm') {
            openView(action);
        }
    }

    function menuTarget(key) {
        return key.charAt(0) === '@' ? shortcut(key.slice(1)) : home.get(key);
    }

    function canManage(key) {
        return key === '@youtube' || key === '@netflix' || tv.canLaunch(home.get(key));
    }

    function shortcut(name) {
        if (name === 'youtube') {
            return tv.youtube() || shortcuts.youtube;
        }
        // Preserve the Netflix app-control route even if the catalog renames it.
        return shortcuts.netflix && { id: shortcuts.netflix.id, name: 'Netflix' };
    }

    function reportStatus(message) {
        status.textContent = message;
    }

    function replaceList(name, items, action, label) {
        var entry = pages[name];
        var onPage = page === entry;
        var backWasOnly = entry.buttons.length === 1;
        entry.list.textContent = '';
        items.forEach(function (item) {
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'row';
            button.setAttribute('data-action', action);
            button.textContent = label(item);
            button.tvItem = item;
            wireButton(entry, button);
            entry.list.appendChild(button);
        });
        entry.buttons = Array.prototype.slice.call(entry.element.querySelectorAll('button'));
        // The Back button is already wired and resolves its current index on use.
        if (onPage) {
            focus(backWasOnly ? 0 : Math.min(selected, entry.buttons.length - 1));
        }
    }

    var defaultApps = [
        { key: '@youtube', action: 'youtube', name: 'YouTube', icon: 'assets/youtube.png' },
        { key: '@netflix', action: 'netflix', name: 'Netflix', icon: 'assets/netflix.png' }
    ];
    function defaultApp(id) {
        return defaultApps[id === '@youtube' ? 0 : 1];
    }

    function findButton(buttons, key) {
        for (var i = 0; key && i < buttons.length; i += 1) {
            if (buttons[i].itemKey === key) {
                return i;
            }
        }
        return -1;
    }

    function appsRowIndex() {
        var entry = pages.apps;
        var index = findButton(entry.buttons, appsListKey);
        if (index !== -1) {
            return index;
        }
        return entry.list.firstElementChild ? entry.buttons.indexOf(entry.list.firstElementChild) : 0;
    }

    function restoredIndex(oldButton, index, entry) {
        var exact = oldButton ? entry.buttons.indexOf(oldButton) : -1;
        return exact === -1 ? Math.min(index, entry.buttons.length - 1) : exact;
    }

    function refreshThemeThumbnails() {
        var entry = pages.themes;
        var list = entry.list;
        if (selected < scene.themes.length) {
            pickerIndex = selected;
        }
        var theme = scene.themes[pickerIndex];
        var collection = document.getElementById('theme-collection');
        collection.textContent = theme.collection || (theme.effects ? 'Eternal Cycle' : 'Legacy collection');
        var first = list.firstElementChild;
        var stride = first.offsetHeight + 12;
        var start = Math.floor(list.scrollTop / stride) * entry.columns;
        var end = start + (Math.ceil(list.clientHeight / stride) + 1) * entry.columns;
        scene.themes.forEach(function (item, index) {
            var button = entry.buttons[index];
            button.setAttribute('aria-pressed', String(item.key === settings.wallpaper));
            if (index >= start && index < end && !button.firstChild.getAttribute('src')) {
                button.firstChild.src = item.thumbnail;
            } else if ((index < start || index >= end) && button.firstChild.getAttribute('src')) {
                button.firstChild.removeAttribute('src');
            }
        });
    }

    function clearThemeThumbnails() {
        Array.prototype.forEach.call(pages.themes.list.children, function (button) {
            button.firstChild.removeAttribute('src');
        });
    }

    function buildThemePicker(list) {
        scene.themes.forEach(function (theme) {
            var button = document.createElement('button');
            var image = document.createElement('img');
            var name = document.createElement('span');
            button.type = 'button';
            button.className = 'theme-tile';
            button.setAttribute('data-action', 'choose-theme');
            button.sceneKey = theme.key;
            image.alt = '';
            name.textContent = theme.name;
            button.appendChild(image);
            button.appendChild(name);
            list.appendChild(button);
        });
    }

    function refreshVisibleIcons(entry) {
        if (entry !== pages.home && entry !== pages.apps) {
            return;
        }
        var horizontal = entry === pages.home;
        var list = entry.list;
        var first = list.firstElementChild;
        var step = first ? (horizontal ? first.offsetWidth + 21 : first.offsetHeight + 6) : 1;
        var columns = horizontal ? 1 : entry.columns;
        var start = Math.floor((horizontal ? list.scrollLeft : list.scrollTop) / step) * columns;
        var viewport = horizontal ? list.clientWidth : list.clientHeight;
        var visible = Array.prototype.slice.call(list.children, start,
            start + (Math.ceil(viewport / step) + 1) * columns);
        (entry.visibleIcons || []).forEach(function (button) {
            if (visible.indexOf(button) === -1) {
                icons.update(button.firstChild, '', button.tvItem.name);
            }
        });
        visible.forEach(function (button) {
            var item = button.tvItem;
            icons.update(button.firstChild, item.icon, item.name, item.action && item.icon, item.id);
        });
        entry.visibleIcons = visible;
        if (horizontal) {
            dockPosition.hidden = list.scrollWidth <= viewport;
            if (!dockPosition.hidden) {
                dockPosition.textContent = (dockSelection - entry.toolbar.children.length + 1) + ' / ' + list.children.length;
            }
        }
    }

    function updateButtons(entry, items, action) {
        var previous = entry.buttons.slice();
        var isHome = entry === pages.home;
        var nodes = Object.create(null);
        previous.forEach(function (button) {
            if (button.itemKey) {
                nodes[button.itemKey] = button;
            }
        });

        items.forEach(function (item, index) {
            var button = nodes[item.key];
            var detail = item.detail || '';
            if (!button) {
                button = document.createElement('button');
                button.type = 'button';
                button.itemKey = item.key;
                button.className = isHome ? 'tile' : 'row library-row';
                button.setAttribute('data-action', item.action && isHome ? item.action : action);
                wireButton(entry, button);
                var icon = document.createElement('span');
                icon.className = 'app-icon';
                icon.setAttribute('aria-hidden', 'true');
                icon.appendChild(document.createElement('b'));
                button.appendChild(icon);
                var label = document.createElement('span');
                label.className = 'app-name';
                button.appendChild(label);
                if (isHome) {
                    button.appendChild(document.createElement('small'));
                }
            }
            delete nodes[item.key];
            button.tvItem = item;
            if (button.children[1].textContent !== item.name) {
                button.children[1].textContent = item.name;
                button.title = item.name;
            }
            if (isHome && button.lastChild.textContent !== detail) {
                button.lastChild.textContent = detail;
            }
            if (entry.list.children[index] !== button) {
                entry.list.insertBefore(button, entry.list.children[index] || null);
            }
        });
        Object.keys(nodes).forEach(function (key) { entry.list.removeChild(nodes[key]); });
        entry.buttons = Array.prototype.slice.call(entry.element.querySelectorAll('button'));
        if (isHome) {
            homeSelection = restoredIndex(previous[homeSelection], homeSelection, entry);
            var firstPin = entry.toolbar.children.length;
            dockSelection = items.length ?
                Math.max(firstPin, restoredIndex(previous[dockSelection], dockSelection, entry)) : -1;
            if (homeSelection >= firstPin && !items.length) {
                homeSelection = 0;
            }
            document.getElementById('home-empty').hidden = Boolean(items.length);
        }
        if (page === entry) {
            var index = restoredIndex(previous[selected], selected, entry);
            if (isHome && !items.length && previous[selected] && previous[selected].itemKey) {
                index = 0;
            } else if (isHome && items.length && !previous[selected]) {
                index = dockSelection;
            }
            if (focusIndicator !== entry.buttons[index] || document.activeElement !== entry.buttons[index]) {
                focus(index);
            } else if (isHome && index !== selected) {
                // The browser can keep focus while a neighboring node moves around it.
                select(index);
            } else {
                selected = index;
                updateHints(entry.buttons[index]);
                refreshVisibleIcons(entry);
            }
        }
    }

    function renderAppActions() {
        var entry = pages['app-actions'];
        var previous = entry.buttons[selected];
        var pins = home.visiblePins();
        var index = pins.indexOf(menuApp.key);
        var manageable = canManage(menuApp.key);
        var item = home.get(menuApp.key) || menuApp;
        entry.element.querySelector('h2').textContent = item.name;
        entry.element.querySelector('[data-action="open-app"]').hidden = !tv.canLaunch(menuTarget(menuApp.key));
        var toggle = entry.element.querySelector('[data-action="toggle-pin"]');
        toggle.textContent = index === -1 ? 'Pin to Home' : 'Remove from Home';
        toggle.hidden = !manageable;
        entry.element.querySelector('[data-action="move-on-home"]').hidden =
            !menuFromHome || !manageable || index === -1 || pins.length < 2;
        entry.element.querySelector('[data-action="pin-left"]').hidden = menuFromHome || !manageable || index <= 0;
        entry.element.querySelector('[data-action="pin-right"]').hidden =
            menuFromHome || !manageable || index === -1 || index === pins.length - 1;
        entry.buttons = Array.prototype.slice.call(entry.element.querySelectorAll('button:not([hidden])'));
        if (page === entry) {
            focus(restoredIndex(previous, selected, entry));
        }
    }

    function renderDock() {
        var dock = home.visiblePins().map(function (id) {
            return id.charAt(0) === '@' ? defaultApp(id) : home.get(id);
        });
        updateButtons(pages.home, dock, 'app');
    }

    function renderCatalog() {
        var items = home.items();
        defaultApps.forEach(function (app) {
            app.detail = shortcut(app.action) ? '' : 'Use Samsung Home';
        });
        renderDock();
        defaultApps.forEach(function (app) {
            if (!home.get(app.key)) {
                items.push(app);
            }
        });
        items.sort(function (a, b) { return a.name.localeCompare(b.name); });
        updateButtons(pages.apps, items, 'app-menu');
        document.getElementById('app-help').textContent = catalogMessage;
        if (page === pages['app-actions']) {
            renderAppActions();
        }
    }

    function catalogEntry(item, forcedKey) {
        var key = forcedKey || item.id;
        var icon = typeof item.iconPath === 'string' ? item.iconPath : '';
        return {
            app: { key: key, id: item.id, name: item.name.trim(), icon: icon },
            installedAt: item.installDate && Number(item.installDate)
        };
    }

    function discoverApps(explicit) {
        if (catalogRequest) {
            return;
        }
        if (explicit) {
            document.getElementById('app-help').textContent = 'Refreshing apps…';
        }
        var request = {};
        catalogRequest = request;

        function finish(apply) {
            if (catalogRequest !== request) {
                return;
            }
            clearTimeout(request.timer);
            catalogRequest = null;
            if (external || movingPin || suspended || document.hidden) {
                pendingCatalog = apply;
            } else {
                pendingCatalog = null;
                apply();
            }
        }

        function failed(name) {
            finish(function () {
                catalogMessage = 'Refresh unavailable (' + name + '). Try Refresh Apps or Samsung Home.';
                renderCatalog();
            });
        }

        request.timer = setTimeout(function () { failed('No response'); }, 3000);
        tv.discover(function (items, report) {
            finish(function () {
                var found = Object.create(null);
                var entries = [];
                var aliases = Object.create(null);
                Object.keys(shortcuts).forEach(function (name) {
                    var previous = shortcuts[name];
                    var match = items.filter(function (item) {
                        return tv.shortcutKind(item) === name;
                    })[0] || items.filter(function (item) {
                        return previous && previous.id === item.id;
                    })[0] || items.filter(function (item) {
                        return item.name.trim().toLowerCase() === name;
                    })[0];
                    if (match) {
                        shortcuts[name] = match;
                        aliases[match.id] = '@' + name;
                    }
                });
                items.forEach(function (item) {
                    var entry = catalogEntry(item, aliases[item.id]);
                    var key = entry.app.key;
                    if (!found[key]) {
                        found[key] = true;
                        entries.push(entry);
                    }
                });
                // Keep prior entries through transient omissions. An explicit
                // per-ID lookup can confirm removal or update a missing row.
                home.scan(entries, settings.autoPin, function (app) {
                    var checked = report.blocked[app.id] ? null : tv.lookup(app.id);
                    var kind = app.key.slice(1);
                    if (checked === null && app.key.charAt(0) === '@' &&
                            shortcuts[kind] && shortcuts[kind].id === app.id) {
                        shortcuts[kind] = null;
                    }
                    return checked ? catalogEntry(checked, app.key).app : checked;
                }, report.total);
                catalogMessage = items.length ? (explicit ? 'Installed apps updated.' : '') :
                    'No apps reported by the TV. Try Refresh Apps or Samsung Home.';
                renderCatalog();
            });
        }, failed);
    }

    function cancelSourceDiscovery() {
        if (sourceRequest) {
            clearTimeout(sourceRequest.timer);
            sourceRequest = null;
        }
    }

    function discoverSources() {
        cancelSourceDiscovery();
        var request = {};
        var help = document.getElementById('source-help');
        sourceRequest = request;
        replaceList('sources', [], 'source', String);
        help.textContent = 'Checking connected HDMI inputs…';

        function finish(inputs, message) {
            if (sourceRequest === request) {
                cancelSourceDiscovery();
                replaceList('sources', inputs, 'source', function (input) { return 'HDMI ' + input.number; });
                help.textContent = message;
            }
        }

        request.timer = setTimeout(function () {
            finish([], 'The TV did not report inputs. Use Samsung Home → Source.');
        }, 3000);
        tv.sources(function (inputs) {
            finish(inputs, inputs.length ? 'Select an input to preview it.' :
                'No connected HDMI inputs reported. Use Samsung Home → Source.');
        }, function (name) {
            finish([], 'Input list unavailable (' + name + '). Use Samsung Home → Source.');
        });
    }

    function move(code) {
        var columns = page.columns;
        var next = selected;
        var column = selected % columns;
        var action = page.buttons[selected].getAttribute('data-action');

        if (page === pages.home) {
            var firstPin = page.toolbar.children.length;
            var inDock = selected >= firstPin;
            var first = inDock ? firstPin : 0;
            var last = inDock ? page.buttons.length - 1 : firstPin - 1;
            if (code === 38 && inDock) {
                next = utilitySelection;
            } else if (code === 40 && inDock) {
                openAppOptions(page.buttons[selected].tvItem);
                return;
            } else if (code === 40 && !inDock && dockSelection >= firstPin) {
                next = dockSelection;
            } else if (code === 37) {
                next = Math.max(first, selected - 1);
            } else if (code === 39) {
                next = Math.min(last, selected + 1);
            }
        } else if (page === pages.apps) {
            var firstApp = page.toolbar.children.length;
            var appColumn = (selected - firstApp) % columns;
            if (selected < firstApp) {
                if (code === 40 && page.list.firstElementChild) {
                    next = appsRowIndex();
                } else if (code === 37) {
                    next = 0;
                } else if (code === 39) {
                    next = firstApp - 1;
                }
            } else if ((code === 37 && appColumn === 0) || (code === 38 && selected < firstApp + columns)) {
                next = 0;
            } else if (code === 37) {
                next -= 1;
            } else if (code === 39 && appColumn < columns - 1) {
                next += 1;
            } else if (code === 38) {
                next -= columns;
            } else if (code === 40 && selected + columns - appColumn < page.buttons.length) {
                next = Math.min(selected + columns, page.buttons.length - 1);
            }
        } else if (page === pages.themes && selected >= scene.themes.length) {
            if (code === 38) {
                next = pickerIndex;
            }
        } else if (page === pages.themes && code === 40 && selected + columns >= scene.themes.length) {
            next = scene.themes.length;
        } else if (code === 38) {
            next -= columns;
        } else if (code === 40) {
            next += columns;
        } else if (page === pages.settings && action !== 'wallpaper' &&
                Object.prototype.hasOwnProperty.call(settings, action)) {
            changeSetting(action, code === 39 ? 1 : -1);
            return;
        } else if (code === 37 && column > 0) {
            next -= 1;
        } else if (code === 39 && column < columns - 1) {
            next += 1;
        }
        if (next >= 0 && next < page.buttons.length && next !== selected) {
            focus(next);
        }
    }

    function handleKey(event) {
        var code = event.keyCode;
        var arrow = code >= 37 && code <= 40;
        var back = code === 10009 || code === 27;
        var enter = code === 13;

        if (!arrow && !back && !enter) {
            return;
        }
        event.preventDefault();
        if (document.hidden || ((enter || back) && (event.repeat || pressed[code])) || wakeCode === code) {
            return;
        }
        scene.interact();
        if (enter || back) {
            pressed[code] = true;
        }
        if (idle) {
            wakeCode = code;
            setIdle(false);
            focus(selected);
            scheduleIdle();
            return;
        }
        scheduleIdle();
        if (external) {
            if (back && !external.dispatched) {
                clearExternal();
                reportStatus('');
                scheduleAmbient();
            }
            return;
        }
        if (transitionMode === 'close') {
            if (back) {
                clearTransition();
                returnToPrevious();
                scheduleAmbient();
            }
            return;
        }
        if (transitionMode === 'open') {
            clearTransition();
            scheduleAmbient();
        }
        if (movingPin) {
            if (enter || back) {
                finishDockMove(enter);
            } else if (code === 37 || code === 39) {
                shiftDockPin(code === 37 ? -1 : 1);
            }
            return;
        }
        if (arrow) {
            move(code);
        } else if (back) {
            returnToPrevious();
        } else {
            page.buttons[selected].click();
        }
    }

    function wireButton(entry, button) {
        button.addEventListener('focus', function () {
            if (page === entry && movingPin && button.itemKey !== movingPin) {
                page.buttons[selected].focus();
            } else if (page === entry && focusIndicator !== button) {
                select(entry.buttons.indexOf(button));
            }
        });
        button.addEventListener('click', function () {
            if (page === entry && movingPin) {
                if (button.itemKey === movingPin && !suspended && !document.hidden) {
                    finishDockMove(true);
                }
                return;
            }
            if (page === entry && !external && entry.buttons.indexOf(button) !== -1) {
                if (!idle) {
                    focus(entry.buttons.indexOf(button));
                }
                activate(button.getAttribute('data-action'), button);
            }
        });
    }

    buildThemePicker(document.getElementById('theme-list'));
    ['home', 'settings', 'themes', 'about', 'confirm', 'apps', 'sources', 'app-actions'].forEach(function (name) {
        var element = document.getElementById(name);
        var buttons = Array.prototype.slice.call(element.querySelectorAll('button'));
        var entry = {
            element: element,
            buttons: buttons,
            list: element.querySelector('.device-list, .tiles, .settings-list'),
            toolbar: element.querySelector('.apps-toolbar, .home-utilities'),
            columns: name === 'confirm' || name === 'apps' || name === 'themes' ? 2 : 1
        };
        buttons.forEach(function (button) { wireButton(entry, button); });
        pages[name] = entry;
    });

    wallpaper.addEventListener('error', function () {
        status.textContent = 'Wallpaper unavailable.';
        face.hidden = true;
    });
    window.addEventListener('resize', resize);
    document.addEventListener('keydown', handleKey);
    document.addEventListener('keyup', function (event) {
        delete pressed[event.keyCode];
        if (event.keyCode === wakeCode) {
            wakeCode = null;
        }
    });
    function suspendEffects() {
        suspended = true;
        if (movingPin) {
            finishDockMove(false);
        }
        scene.suspend();
        clearExternal('launcher hidden');
        setIdle(false);
        wakeCode = null;
        pressed = Object.create(null);
        cancelSourceDiscovery();
        clearTransition();
        stopAmbient();
        stopActionPulse();
        tv.closePreview();
        status.textContent = '';
    }

    function resumeEffects() {
        if (suspended && !document.hidden) {
            suspended = false;
            scene.resume();
            clearExternal();
            focus(selected);
            applySettings();
            discoverApps();
            if (page === pages.sources) {
                discoverSources();
            }
        }
    }

    window.addEventListener('pagehide', suspendEffects);
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            suspendEffects();
        } else {
            resumeEffects();
        }
    });
    window.addEventListener('pageshow', resumeEffects);
    window.addEventListener('blur', function () {
        pressed = Object.create(null);
        wakeCode = null;
    });
    if (motionPreference && motionPreference.addListener) {
        motionPreference.addListener(function () {
            if (reducedMotion() && external) {
                clearTimeout(handoffTimer);
                clearTimeout(handoffRevealTimer);
                hideHandoff();
                if (!external.dispatched) {
                    external.dispatch();
                }
            }
            if (reducedMotion() && transitionMode) {
                if (transitionMode === 'close') {
                    exitApp();
                } else {
                    clearTransition();
                }
            }
            applySettings();
        });
    }

    resize();
    renderCatalog();
    show('home', dockSelection === -1 ? 0 : dockSelection);
    applySettings();
    discoverApps();
    if (settings.intro && !reducedMotion() && !document.hidden) {
        playSequence('open');
    }
}());
