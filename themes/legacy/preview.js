(function () {
    'use strict';

    var viewport = document.getElementById('viewport');
    var scene = document.getElementById('scene');
    var plate = document.getElementById('plate');
    var hair = document.getElementById('hair');
    var cloak = document.getElementById('cloak');
    var shifts = document.querySelectorAll('.eclipse-shift');
    var theme = document.getElementById('theme');
    var profile = document.getElementById('profile');
    var pause = document.getElementById('pause');
    var loadedTheme = 'normal';
    var request = 0;

    function fit() {
        var zoom = Math.min(viewport.clientWidth / 1920, viewport.clientHeight / 1080);
        scene.style.left = (viewport.clientWidth - 1920 * zoom) / 2 + 'px';
        scene.style.top = (viewport.clientHeight - 1080 * zoom) / 2 + 'px';
        scene.style.transform = 'scale(' + zoom + ')';
    }

    function changeTheme() {
        var version = ++request;
        var target = theme.value;
        if (target === loadedTheme) {
            return;
        }
        var files = ['wallpapers/eclipse-' + target + '.jpg',
            'wind/' + target + '-hair.png', 'wind/' + target + '-cloak.png'];
        var loaded = 0;
        var preloads = files.map(function (path) {
            var image = new Image();
            image.onload = function () {
                loaded += 1;
                if (loaded === files.length && version === request) {
                    plate.src = files[0];
                    hair.src = files[1];
                    cloak.src = files[2];
                    loadedTheme = target;
                }
            };
            image.onerror = function () {
                if (version === request) {
                    request += 1;
                    theme.value = loadedTheme;
                }
            };
            image.src = path;
            return image;
        });
        // Retain the current batch until selection changes.
        scene.themePreloads = preloads;
    }

    function changeProfile() {
        scene.classList.toggle('eclipse-light', profile.value === 'light');
        scene.classList.toggle('eclipse-static', profile.value === 'static');
        pause.disabled = profile.value === 'static';
        center();
    }

    function syncPause() {
        var paused = pause.getAttribute('aria-pressed') === 'true';
        scene.classList.toggle('eclipse-paused', paused || document.hidden);
        pause.textContent = paused ? 'Resume' : 'Pause';
    }

    function aim(x, y) {
        for (var i = 0; i < shifts.length; i += 1) {
            shifts[i].style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
        }
    }

    function center() {
        aim(0, 0);
    }

    scene.addEventListener('click', function (event) {
        if (profile.value === 'static' || scene.classList.contains('eclipse-paused')) {
            return;
        }
        var rect = scene.getBoundingClientRect();
        var x = (event.clientX - rect.left) / rect.width;
        var y = (event.clientY - rect.top) / rect.height;
        aim((x * 2 - 1) * 4.2, (y * 2 - 1) * 1.55);
    });
    pause.addEventListener('click', function () {
        pause.setAttribute('aria-pressed', pause.getAttribute('aria-pressed') === 'false' ? 'true' : 'false');
        syncPause();
    });
    document.getElementById('gaze').addEventListener('click', center);
    theme.addEventListener('change', changeTheme);
    profile.addEventListener('change', changeProfile);
    document.addEventListener('visibilitychange', syncPause);
    window.addEventListener('resize', fit);
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        profile.value = 'static';
    }
    changeProfile();
    syncPause();
    fit();
}());
