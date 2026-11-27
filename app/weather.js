(function () {
    'use strict';

    // City-center coordinates supplied with the launcher. No location lookup.
    var cities = {
        kathmandu: ['Kathmandu', '27.72', '85.32'],
        pokhara: ['Pokhara', '28.21', '83.99'],
        lalitpur: ['Lalitpur', '27.67', '85.33'],
        biratnagar: ['Biratnagar', '26.45', '87.27']
    };
    var types = [
        [[0, 1], 'clear'], [[2, 3], 'cloud'],
        [[45, 48], 'fog'], [[51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82], 'rain'],
        [[71, 73, 75, 77, 85, 86], 'snow'], [[95, 96, 99], 'storm']
    ];
    var storageKey = 'tsukuyomi.weather.v1';
    var refresh = 45 * 60000;
    var lifetime = 75 * 60000;
    var futureTolerance = 15 * 60000;
    var next = Object.create(null);
    var panel = document.getElementById('home-weather');
    var reading = document.getElementById('weather-reading');
    var qualifier = document.getElementById('weather-qualifier');
    var symbol = document.getElementById('weather-symbol');
    var request;
    var lastTime;
    var saved;

    try {
        saved = JSON.parse(window.localStorage.getItem(storageKey));
    } catch (error) {
        saved = null;
    }

    function icon(code) {
        for (var i = 0; i < types.length; i += 1) {
            if (types[i][0].indexOf(code) !== -1) {
                return types[i][1];
            }
        }
        return '';
    }

    function valid(item, key, now) {
        var observation = item && item.observed;
        return item && item.city === key && typeof item.at === 'number' &&
            isFinite(item.at) && now >= item.at && now - item.at < lifetime &&
            (observation === undefined || (typeof observation === 'number' && isFinite(observation) &&
                observation <= now + futureTolerance && now - observation < lifetime)) &&
            typeof item.temperature === 'number' && isFinite(item.temperature) &&
            item.temperature >= -90 && item.temperature <= 65 && icon(item.code);
    }

    function render(key, now) {
        panel.hidden = !valid(saved, key, now);
        if (!panel.hidden) {
            reading.textContent = Math.round(saved.temperature) + ' °C  ·  ' + cities[key][0];
            symbol.className = 'weather-' + icon(saved.code);
            qualifier.hidden = now - Math.min(saved.at, saved.observed || saved.at) < refresh;
        }
    }

    function stop() {
        if (request) {
            var xhr = request.xhr;
            request = null;
            xhr.onload = xhr.onerror = xhr.ontimeout = null;
            xhr.abort();
        }
        panel.hidden = true;
    }

    function fetch(key, now) {
        var city = cities[key];
        var xhr = new XMLHttpRequest();
        var pending = { xhr: xhr, city: key };
        request = pending;
        next[key] = now + refresh;

        function finish() {
            if (request !== pending) {
                return false;
            }
            request = null;
            return true;
        }

        xhr.onerror = xhr.ontimeout = finish;
        xhr.onload = function () {
            if (!finish() || xhr.status !== 200 || xhr.responseText.length > 4096) {
                return;
            }
            try {
                var data = JSON.parse(xhr.responseText);
                var current = data.current;
                var live = Date.now();
                if (!data.current_units || data.current_units.temperature_2m !== '°C' ||
                        !current || typeof current.time !== 'number') {
                    return;
                }
                var result = { city: key, at: live, observed: current.time * 1000,
                    temperature: current.temperature_2m, code: current.weather_code };
                if (valid(result, key, live)) {
                    saved = result;
                    render(key, live);
                    window.localStorage.setItem(storageKey, JSON.stringify(result));
                }
            } catch (error) {
                // Keep the previous valid reading until it expires.
            }
        };
        try {
            xhr.open('GET', 'https://api.open-meteo.com/v1/forecast?latitude=' + city[1] + '&longitude=' + city[2] +
                '&current=temperature_2m,weather_code&timeformat=unixtime&forecast_days=1', true);
            xhr.timeout = 7000;
            xhr.send();
        } catch (error) {
            finish();
        }
    }

    function update(key, now) {
        if (!cities[key]) {
            stop();
            return;
        }
        if (request && request.city !== key) {
            stop();
        }
        if (lastTime > now) {
            next = Object.create(null);
        }
        lastTime = now;
        render(key, now);
        var last = valid(saved, key, now) ? saved.at + refresh : 0;
        if (!request && navigator.onLine !== false && now >= Math.max(last, next[key] || 0)) {
            fetch(key, now);
        }
    }

    window.TsukuyomiWeather = {
        choices: Object.keys(cities).map(function (key) { return [key, cities[key][0]]; }),
        update: update,
        stop: stop
    };
}());
