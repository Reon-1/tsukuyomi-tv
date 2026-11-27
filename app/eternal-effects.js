(function () {
    'use strict';

    var mounts = {
        character: document.getElementById('eternal-character'),
        atmosphere: document.getElementById('eternal-atmosphere')
    };
    var rules = document.getElementById('eternal-motion');
    var pool = [];
    var eventNode = document.createElement('i');
    var previousScene;
    var previousLevel;
    var events = [];
    var lastEvent = -1;
    var eventTimer;
    var finishTimer;
    var eligible = false;
    var lastInput = -Infinity;

    function now() {
        return window.performance && window.performance.now ? window.performance.now() : Date.now();
    }

    function pixels(value) {
        return Math.round(value) + 'px';
    }

    function pose(x, y, scale, angle, opacity) {
        return '{opacity:' + opacity.toFixed(3) + ';transform:translate3d(' + pixels(x) + ',' +
            pixels(y) + ',0) rotate(' + angle.toFixed(1) + 'deg) scale(' + scale.toFixed(3) + ')}';
    }

    function sequence(spec, name, x, y, peak, spread) {
        var start = spec.scale[0];
        var end = spec.scale[1];
        var angle = spec.angle;
        var initial = peak * .22;
        var zero = pose(0, 0, start, 0, 0);
        var mid = pose(x * .52 + spread, y * .48, (start + end) / 2, angle * .45, peak);
        var finish = pose(x, y, end, angle, 0);
        var frames = '0%' + zero + '48%' + mid + '100%' + finish;
        if (spec.preset === 'aura-breathe') {
            frames = '0%,100%' + pose(0, 0, start, 0, initial) +
                '56%' + pose(x, y, end, angle, peak);
        } else if (spec.preset === 'leaf-drift') {
            frames = '0%' + zero + '22%' + pose(x * .25, y * .18, .95, angle * .72, peak) +
                '53%' + pose(x * .46 + spread, y * .52, 1.07, -angle * .28, peak * .83) +
                '75%' + pose(x * .81, y * .77, .91, angle * .85, peak * .78) + '100%' + finish;
        } else if (spec.preset === 'particle-twinkle' || spec.preset === 'reflection-shimmer') {
            frames = '0%' + zero + '28%' + pose(x * .28, y * .21, end, 0, peak * .76) +
                '47%' + pose(x * .48, y * .45, start, 0, peak * .23) +
                '69%' + pose(x * .7 + spread, y * .62, end, 0, peak) + '100%' + finish;
        } else if (spec.preset === 'rain-fall') {
            frames = '0%' + zero + '19%' + pose(x * .19, y * .19, 1, angle, peak) +
                '78%' + pose(x * .78, y * .78, 1, angle, peak * .66) + '100%' + finish;
        } else if (spec.preset === 'energy-ring') {
            frames = '0%' + zero + '37%' + pose(x * .36, y * .36, start + (end - start) * .44, 0, peak) +
                '71%' + pose(x * .76, y * .76, start + (end - start) * .83, angle, peak * .53) + '100%' + finish;
        } else if (spec.preset === 'lightning-glow') {
            frames = '0%' + zero + '33%' + pose(x * .3, y * .3, 1, 0, peak) +
                '77%' + pose(x * .75, y * .75, 1, 0, peak * .27) + '100%' + finish;
        }
        return '@keyframes ' + name + '{' + frames + '}';
    }

    function slot(spec, name, index, count) {
        var multiple = count > 1;
        var offset = multiple ? (index - (count - 1) / 2) : 0;
        var rain = spec.preset === 'rain-fall';
        var speed = multiple ? 1 + ((index * 7 % 9) - 4) * .047 : 1;
        var duration = Math.round(spec.duration * speed);
        var phase = spec.event ? 0 : Math.round(duration * ((.19 + index * .381966) % 1));
        var spread = rain ? 0 : offset * 13;
        var angle = spec.angle + (multiple && !rain ? offset * 11 : 0);
        var variant = {preset: spec.preset, scale: spec.scale, angle: angle};
        var linear = rain || spec.preset === 'particle-drift';
        return {
            spec: spec,
            box: [spec.box[0] + offset * (rain ? 124 : 48), spec.box[1] + offset * (rain ? 3 : 19),
                spec.box[2] * (multiple ? .82 + (index * 3 % 5) * .08 : 1),
                spec.box[3] * (multiple ? .82 + (index * 3 % 5) * .08 : 1)],
            duration: duration,
            rule: sequence(variant, name, spec.travel[0] + spread, spec.travel[1] + spread * .42,
                spec.peak * (multiple ? .78 + (index % 3) * .11 : 1), spread),
            animation: name + ' ' + duration + 'ms ' + (linear ? 'linear' : 'ease-in-out') +
                ' -' + phase + 'ms ' + (spec.event ? '1 both' : 'infinite')
        };
    }

    function reset(node) {
        node.hidden = true;
        node.style.cssText = '';
        node.removeAttribute('data-effect');
    }

    function apply(node, entry) {
        var spec = entry.spec;
        var box = entry.box;
        var mount = mounts[spec.layer];
        if (node.parentNode !== mount) {
            mount.appendChild(node);
        }
        node.setAttribute('data-effect', spec.id);
        node.style.left = pixels(box[0]);
        node.style.top = pixels(box[1]);
        node.style.width = pixels(box[2]);
        node.style.height = pixels(box[3]);
        node.style.backgroundImage = 'url("' + spec.texture + '")';
        node.style.animation = entry.animation;
        node.hidden = false;
    }

    function arm(delay) {
        clearTimeout(eventTimer);
        if (eligible && events.length) {
            eventTimer = setTimeout(play, delay || (240000 + Math.floor(Math.random() * 360001)));
        }
    }

    function stopEvent() {
        clearTimeout(eventTimer);
        clearTimeout(finishTimer);
        reset(eventNode);
    }

    function play() {
        if (!eligible || !events.length) {
            return;
        }
        var quiet = now() - lastInput;
        if (quiet < 12000) {
            arm(12000 - quiet);
            return;
        }
        var index = Math.floor(Math.random() * events.length);
        if (index === lastEvent && events.length > 1) {
            index = (index + 1) % events.length;
        }
        lastEvent = index;
        var entry = events[index];
        apply(eventNode, entry);
        finishTimer = setTimeout(function () {
            reset(eventNode);
            arm();
        }, entry.duration);
    }

    function present(scene, level, allowEvents) {
        var changed = scene !== previousScene || level !== previousLevel;
        if (changed) {
            previousScene = scene;
            previousLevel = level;
            stopEvent();
            pool.forEach(reset);
            events = [];
            var entries = [];
            var css = [];
            if (scene && level >= 0) {
                scene.effects.forEach(function (spec) {
                    var count = spec.counts[level];
                    for (var i = 0; i < count; i += 1) {
                        var entry = slot(spec, 'eternal-fx-' + css.length, i, count);
                        css.push(entry.rule);
                        (spec.event ? events : entries).push(entry);
                    }
                });
            }
            rules.textContent = css.join('\n');
            entries.forEach(function (entry, index) {
                if (!pool[index]) {
                    pool[index] = document.createElement('i');
                }
                apply(pool[index], entry);
            });
        }
        if (changed || allowEvents !== eligible) {
            eligible = allowEvents;
            stopEvent();
            lastEvent = -1;
            arm();
        }
    }

    function interact() {
        lastInput = now();
        if (!eventNode.hidden && eventNode.parentNode) {
            stopEvent();
            arm();
        }
    }

    window.TsukuyomiEternalEffects = {present: present, interact: interact};
}());
