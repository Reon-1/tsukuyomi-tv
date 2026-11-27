(function () {
    'use strict';

    var art = window.TsukuyomiSceneArt;
    var eternal = window.TsukuyomiEternalArt;
    var atmosphere = window.TsukuyomiEternalEffects;
    var rotation = window.TsukuyomiRotation;
    var themes = Object.create(null);
    [eternal.legacy, eternal.themes].forEach(function (group) {
        Object.keys(group).forEach(function (key) {
            var scene = group[key];
            scene.key = key;
            scene.layout = art[scene.id] || scene;
            scene.wallpaper = scene.wallpaper || (key === 'classic' ? 'assets/living/eclipse/wallpaper.jpg' :
                'assets/cinematic/' + scene.id + '/wallpaper.jpg');
            themes[key] = scene;
        });
    });
    var weather = window.TsukuyomiWeather;
    var content = window.TsukuyomiSceneContent;
    var eyes = window.TsukuyomiEyes;
    var stage = document.getElementById('stage');
    var wallpaper = document.getElementById('wallpaper');
    var curtain = document.getElementById('scene-curtain');
    var quote = document.getElementById('idle-quote');
    var readout = document.getElementById('home-readout');
    var clockDisplay = document.getElementById('home-clock');
    var clockValue = document.getElementById('clock-value');
    var clockPeriod = document.getElementById('clock-period');
    var aura = document.getElementById('scene-aura');
    var mist = document.getElementById('scene-mist');
    var mistFar = document.getElementById('scene-mist-far');
    var drifts = stage.querySelectorAll('.drift');
    var driftAssets = ['maple', 'leaf', 'maple', 'leaf', 'leaf'];
    var foliage = { konoha_woods: [2, 3], amber_dusk: [3, 5] };
    var wind = ['hair', 'cloak'].map(function (role) {
        return { role: role, element: document.getElementById('scene-' + role), frame: -1 };
    });
    var fallback = 'assets/wallpaper.jpg';
    var active;
    var ready = false;
    var lastInput = -Infinity;
    var quietPeriod = 8000;
    var desired;
    var request;
    var timer;
    var started;
    var effects = { home: false, busy: false, visible: false, lit: false, moving: false, full: false, idle: false };
    var options = {};
    var minuteTimer;
    var captionTimer;
    var captionSince;
    var captionAge = 0;
    var captionEarliestAge = 0;
    // Keep the fade and maximum entrance durations in step with scene.css.
    var captionFadeOut = 600;
    var captionFadeIn = 1150;
    var captionSimpleFade = 240;
    var captionDecks = Object.create(null);
    var captionBody;
    var target;
    var awake = !document.hidden;

    function background(element, url) {
        element.style.backgroundImage = url ? 'url("' + url + '")' : '';
        element.hidden = !url;
    }

    function place(element, box) {
        element.style.left = box[0] + 'px';
        element.style.top = box[1] + 'px';
        element.style.width = box[2] + 'px';
        element.style.height = box[3] + 'px';
    }

    function cancel() {
        if (request) {
            var duration = request.fadeIn || '';
            clearTimeout(request.timer);
            request.images.forEach(function (image) { image.onload = image.onerror = null; });
            request = null;
            stage.classList.remove('scene-curtained');
            curtain.style.opacity = '';
            curtain.style.transitionDuration = duration;
        }
    }

    function clock() {
        return window.performance && window.performance.now ? window.performance.now() : Date.now();
    }

    function tick() {
        var elapsed = Math.max(0, clock() - started);
        var next = Infinity;
        wind.forEach(function (layer) {
            var box = layer.box;
            if (layer.element.hidden) {
                return;
            }
            var frameTime = box[6] / box[5];
            var phase = elapsed % box[6];
            var index = Math.floor(phase / frameTime);
            if (layer.frame !== index) {
                layer.frame = index;
                layer.element.style.backgroundPosition =
                    -(index % box[4]) * box[2] + 'px ' + -Math.floor(index / box[4]) * box[3] + 'px';
            }
            next = Math.min(next, (index + 1) * frameTime - phase);
        });
        // Wake at the next frame boundary. Coalesce sheet deadlines that
        // fall within 12 ms of one another when Full plays both patches.
        timer = setTimeout(tick, Math.max(12, Math.ceil(next)));
    }

    function sync() {
        var id = ready && active.id;
        var layout = id && active.layout;
        var root = id && 'assets/cinematic/' + id + '/';
        var lit = effects.lit && layout && layout.aura;
        var moving = effects.moving && lit;
        stage.classList.toggle('scene-moving', Boolean(moving));
        stage.classList.toggle('scene-full', effects.full);
        background(aura, lit && root + 'aura.png');
        background(mist, moving && root + 'mist.png');
        background(mistFar, moving && effects.full && root + 'mist.png');
        stage.classList.toggle('scene-rain', Boolean(moving && id === 'amber_dusk'));
        var leafLimit = moving && foliage[id] ? foliage[id][effects.full ? 1 : 0] : 0;
        Array.prototype.forEach.call(drifts, function (layer, index) {
            background(layer, index < leafLimit && root + driftAssets[index] + '.png');
        });
        var animated = false;
        wind.forEach(function (layer) {
            var box = layout && layout[layer.role];
            var enabled = moving && box && (layer.role === 'hair' || effects.full);
            background(layer.element, enabled && root + layer.role + '.png');
            if (enabled) {
                animated = true;
                layer.box = box;
                place(layer.element, box);
                layer.element.style.backgroundSize = box[2] * box[4] + 'px ' + box[3] * box[5] / box[4] + 'px';
            }
        });
        atmosphere.present(id && active.effects ? active : null, effects.moving ? (effects.full ? 1 : 0) : -1,
            effects.home && !effects.busy && effects.moving && !request);
        if (!animated && timer) {
            clearTimeout(timer);
            timer = null;
        } else if (animated && !timer) {
            started = clock();
            tick();
        }
    }

    function aim(point, enabled) {
        target = enabled && point;
        eyes.aim(target);
    }

    function pauseCaption(now) {
        if (captionSince !== undefined) {
            captionAge += Math.max(0, now - captionSince);
            captionSince = undefined;
        }
    }

    function captionVisible() {
        return awake && effects.home && effects.visible && options.captions && captionBody;
    }

    function scheduleCaption(idleChanged) {
        clearTimeout(captionTimer);
        var now = clock();
        var wasVisible = captionSince !== undefined;
        var remainingFade = wasVisible ? Math.max(0, captionSince - now) : 0;
        var fadingOut = stage.classList.contains('caption-out');
        pauseCaption(now);
        stage.classList.remove('caption-out');
        if (idleChanged) {
            // Carry reading time across layouts without letting the shorter idle
            // interval expire the current line as soon as the layout changes.
            captionEarliestAge = Math.max(captionEarliestAge, captionAge + 20000);
        }
        var visible = captionVisible();
        if (captionBody && (!visible || !options.animated)) {
            captionBody.removeAttribute('class');
        }
        if (!visible) {
            return;
        }
        var settle = !wasVisible || fadingOut ?
            (options.animated ? captionFadeIn : captionSimpleFade) : remainingFade;
        var readingTime = effects.idle ? 36000 : 52000;
        captionSince = now + settle;
        captionTimer = setTimeout(function () {
            pauseCaption(clock());
            stage.classList.add('caption-out');
            captionTimer = setTimeout(nextCaption, options.animated ? captionFadeOut : captionSimpleFade);
        }, settle + Math.max(0, Math.max(readingTime, captionEarliestAge) - captionAge));
    }

    function captionWrap(node) {
        // Locate the natural wrap in the current font and layout. Inline parts
        // can still reflow when Idle changes the size or a local font settles.
        var range = document.createRange();
        range.setStart(node, 0);
        range.setEnd(node, 1);
        var top = range.getBoundingClientRect().top;
        range.setStart(node, node.length - 1);
        range.setEnd(node, node.length);
        if (range.getBoundingClientRect().top <= top + 1) {
            return 0;
        }
        var spaces = / /g;
        var space;
        while ((space = spaces.exec(node.data))) {
            var start = space.index + 1;
            range.setStart(node, start);
            range.setEnd(node, start + 1);
            if (range.getBoundingClientRect().top > top + 1) {
                return node.length - start >= 12 ? start : 0;
            }
        }
        return 0;
    }

    function nextCaption() {
        var text = '“' + captionDecks[active.key]() + '”';
        captionBody = document.createElement('span');
        captionBody.textContent = text;
        quote.textContent = '';
        quote.appendChild(captionBody);
        if (captionVisible() && options.animated) {
            var draw = Math.random();
            var split = draw >= .78 ? captionWrap(captionBody.firstChild) : 0;
            if (split || (draw >= .52 && draw < .78)) {
                var accent = document.createElement('span');
                accent.className = 'caption-accent';
                accent.textContent = text.charAt(0);
                captionBody.textContent = '';
                captionBody.appendChild(accent);
                captionBody.appendChild(document.createTextNode(text.slice(1, split || text.length)));
                captionBody.className = split ? 'caption-stagger' : 'caption-reveal';
                if (split) {
                    var tail = document.createElement('span');
                    tail.className = 'caption-tail';
                    tail.textContent = text.slice(split);
                    captionBody.appendChild(tail);
                }
            }
        }
        captionSince = undefined;
        captionAge = 0;
        captionEarliestAge = 0;
        scheduleCaption();
    }

    function render(theme, assets) {
        var id = theme.id;
        var layout = theme.layout;
        var eyesReady = layout.eyes.every(function (eye, index) { return assets['eye-' + index]; });
        ready = Boolean(assets.wallpaper && (id !== 'classic' || eyesReady));
        active = theme;
        stage.setAttribute('data-theme', id);
        stage.classList.toggle('eternal-identity', Boolean(theme.typography));
        if (theme.typography) {
            stage.setAttribute('data-identity', theme.typography);
        } else {
            stage.removeAttribute('data-identity');
        }
        if (!captionDecks[theme.key]) {
            captionDecks[theme.key] = content.captionDeck(theme.captions || content.captions[theme.key]);
        }
        nextCaption();
        wallpaper.src = ready ? assets.wallpaper : fallback;
        if (layout.aura) {
            place(aura, layout.aura);
            place(mist, layout.mist);
            var box = layout.mist;
            place(mistFar, [box[0] + 238, box[1] + 104, Math.round(box[2] * .86), Math.round(box[3] * .80)]);
        }
        if (ready && eyesReady && layout.eyes.length) {
            eyes.render(layout.eyes, assets);
        } else {
            eyes.clear();
        }
        clearTimeout(timer);
        timer = null;
        wind.forEach(function (layer) { layer.frame = -1; });
        eyes.aim(target);
        sync();
    }

    function veil(theme) {
        var presentation = theme.transition;
        curtain.style.backgroundColor = presentation ? presentation.color : '';
        curtain.style.opacity = presentation ? presentation.peakOpacity : '';
        curtain.style.transitionDuration = presentation ? presentation.fadeOutMs + 'ms' : '';
        stage.classList.add('scene-curtained');
        return presentation ? presentation.fadeOutMs : 220;
    }

    function choose(key, kind) {
        var theme = themes[key];
        if (!awake || !theme || desired === theme) {
            return;
        }
        cancel();
        desired = theme;
        if (ready && active === theme) {
            sync();
            return;
        }
        var layout = theme.layout;
        var root = 'assets/cinematic/' + theme.id + '/';
        var urls = { wallpaper: theme.wallpaper };
        layout.eyes.forEach(function (eye, index) { urls['eye-' + index] = root + 'eye-' + index + '.png'; });
        var roles = Object.keys(urls);
        var automatic = kind === 'fixed' || kind === 'rotation';
        var loading = { images: [], assets: {}, remaining: roles.length, automatic: automatic, kind: kind };
        request = loading;
        var fade = active && options.animated && (automatic ? effects.home : theme.effects);

        function usable() {
            return loading.assets.wallpaper && (theme.id !== 'classic' ||
                layout.eyes.every(function (eye, index) { return loading.assets['eye-' + index]; }));
        }

        function commit() {
            if (request !== loading) {
                return;
            }
            if (kind === 'rotation' && (!effects.home || (!effects.idle && clock() - lastInput < quietPeriod))) {
                cancel();
                desired = null;
                sync();
                return;
            }
            cancel();
            if (usable()) {
                if (kind === 'rotation' || kind === 'initial-rotation') {
                    rotation.committed(key, Date.now(), clock());
                }
                render(theme, loading.assets);
                return;
            }
            desired = null;
            if (kind === 'rotation' || kind === 'initial-rotation' || kind === 'restored') {
                rotation.fail(key, clock());
            }
            if (kind === 'manual' && options.onError) {
                options.onError(theme.name);
            }
            if (active) {
                sync();
            } else if (key !== 'normal') {
                choose('normal', 'fallback');
            } else {
                render(themes.normal, {});
            }
        }

        function prepared() {
            clearTimeout(loading.timer);
            loading.images.forEach(function (image) { image.onload = image.onerror = null; });
            if (fade && effects.visible && options.animated && usable()) {
                loading.fading = true;
                loading.fadeIn = theme.transition ? theme.transition.fadeInMs + 'ms' : '';
                loading.timer = setTimeout(commit, veil(theme));
            } else {
                commit();
            }
        }

        function load() {
            loading.timer = setTimeout(prepared, 2500);
            roles.forEach(function (role) {
                var image = new Image();
                loading.images.push(image);
                function settled(available) {
                    if (request !== loading) {
                        return;
                    }
                    if (available) {
                        loading.assets[role] = urls[role];
                    }
                    loading.remaining -= 1;
                    if (!loading.remaining) {
                        prepared();
                    }
                }
                image.onload = function () { settled(true); };
                image.onerror = function () { settled(false); };
                image.src = urls[role];
            });
        }
        sync();
        loading.timer = setTimeout(load, active && !fade ? 85 : 0);
    }

    function rotating(mode) {
        return mode === 'adaptive' || mode === 'shuffle';
    }

    function updateTime() {
        clearTimeout(minuteTimer);
        var now = new Date();
        var localTime = isFinite(now.getTime());
        var visibleHome = awake && effects.home;
        var showClock = localTime && visibleHome && options.clock;
        var showWeather = localTime && visibleHome && options.weather;
        readout.hidden = !showClock && !showWeather;
        clockDisplay.hidden = !showClock;
        if (showWeather) {
            weather.update(options.weather, now.getTime());
        } else {
            weather.stop();
        }
        if (!visibleHome || !(options.mode && options.mode !== 'manual' || options.clock || options.weather)) {
            return;
        }
        if (showClock) {
            var parts = content.clockText(now);
            clockValue.textContent = parts[0];
            clockPeriod.textContent = parts[1];
        }
        var delay = localTime ? 60000 - now.getSeconds() * 1000 - now.getMilliseconds() : 60000;
        if (!effects.busy && options.mode === 'auto') {
            choose(content.themeAt(now) || (!active && options.manual), 'fixed');
        } else if (!effects.busy && localTime && rotating(options.mode) && !request && rotation.due(clock())) {
            var wait = effects.idle ? 0 : quietPeriod - (clock() - lastInput);
            if (wait > 0) {
                delay = Math.min(delay, Math.ceil(wait));
            } else {
                var candidate = rotation.choose(now, options.mode, active && active.key, clock());
                if (candidate) {
                    choose(candidate, 'rotation');
                }
            }
        }
        minuteTimer = setTimeout(updateTime, delay);
    }

    function configure(next) {
        var previous = options;
        options = next;
        var modeChanged = previous.mode !== next.mode;
        var stopVeil = !next.animated && stage.classList.contains('scene-curtained');
        stage.classList.toggle('caption-simple', !next.animated);
        if (request && (modeChanged || stopVeil)) {
            cancel();
            desired = null;
        }
        if (modeChanged) {
            rotation.reset();
        }
        if (next.mode === 'manual') {
            choose(next.manual, 'manual');
        } else if (previous.manual === undefined || (!active && !request)) {
            var date = new Date();
            if (rotating(next.mode)) {
                var restored = rotation.resume(date, clock());
                var candidate = restored || rotation.choose(date, next.mode, rotation.last(), clock());
                choose(candidate || next.manual, restored ? 'restored' : candidate ? 'initial-rotation' : 'manual');
            } else {
                choose(content.themeAt(date) || next.manual, 'manual');
            }
        }
        if (stopVeil || modeChanged || previous.clock !== next.clock || previous.weather !== next.weather) {
            sync();
            updateTime();
        }
        if (previous.captions !== next.captions || previous.animated !== next.animated) {
            scheduleCaption();
        }
    }

    function present(home, lit, moving, full, idle, visible, busy) {
        visible = Boolean(visible);
        busy = Boolean(busy);
        var busyChanged = busy !== effects.busy;
        var foregrounded = visible && !effects.visible;
        var idleChanged = home && effects.home && idle !== effects.idle;
        var visibilityChanged = home !== effects.home || idle !== effects.idle;
        var atmosphereChanged = lit !== effects.lit || moving !== effects.moving || full !== effects.full;
        effects = { home: home, busy: busy, visible: visible, lit: lit, moving: moving, full: full, idle: idle };
        stage.classList.toggle('scene-home', home);
        stage.classList.toggle('scene-unavailable', !visible);
        if (request && ((!home || busy) && request.automatic || !visible && request.fading)) {
            cancel();
            desired = null;
        }
        if (foregrounded && options.mode === 'manual' && active && active.key !== options.manual &&
                !request && desired === null) {
            choose(options.manual, 'manual');
        }
        if (atmosphereChanged || visibilityChanged || busyChanged) {
            sync();
        }
        if (visibilityChanged || busyChanged) {
            updateTime();
        }
        if (visibilityChanged) {
            scheduleCaption(idleChanged);
        }
    }

    function interact() {
        lastInput = clock();
        atmosphere.interact();
        if (request && request.kind === 'rotation') {
            cancel();
            desired = null;
            sync();
        }
    }

    window.addEventListener('focus', function () {
        if (!document.hidden) {
            updateTime();
        }
    });

    window.TsukuyomiScene = {
        themes: Object.keys(themes).map(function (key) { return themes[key]; }),
        choices: Object.keys(themes).map(function (key) { return [key, themes[key].name]; }),
        interact: interact,
        configure: configure,
        aim: aim,
        present: present,
        suspend: function () {
            awake = false;
            cancel();
            desired = null;
            present(false, false, false, false, false);
        },
        resume: function () {
            awake = true;
            rotation.foreground(Date.now(), clock());
        }
    };
}());
