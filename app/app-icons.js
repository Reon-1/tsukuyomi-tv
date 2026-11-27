(function () {
    'use strict';

    var failures = Object.create(null);
    var spotify = 'assets/spotify.png';

    function localURL(path) {
        if (typeof path !== 'string') {
            return '';
        }
        path = path.trim();
        if (/^file:\/\/localhost\//i.test(path)) {
            return path.replace(/^file:\/\/localhost\//i, 'file:///');
        }
        if (/^file:\/(?:\/\/)?[^/]/i.test(path)) {
            // Accept local file:/path or file:///path, never file://host/path.
            return path.replace(/^file:\/(?:\/\/)?/i, 'file:///');
        }
        if (/^\/(?!\/)/.test(path)) {
            return 'file://' + path.split('/').map(encodeURIComponent).join('/');
        }
        return '';
    }

    function update(container, path, name, bundled, id) {
        var label = name.trim().charAt(0).toUpperCase() || '?';
        var official = id === 'rJeHak5zRg.Spotify';
        var source = official ? spotify : bundled || localURL(path);
        container.classList.toggle('spotify-icon', official);
        if (container.firstChild.textContent !== label) {
            container.firstChild.textContent = label;
        }
        if (container.iconSource === source) {
            return;
        }
        container.iconSource = source;
        if (container.iconImage) {
            container.iconImage.onload = container.iconImage.onerror = null;
            container.removeChild(container.iconImage);
            container.iconImage = null;
        }
        container.classList.remove('has-icon');
        load(source);

        function load(url) {
            if (!url || failures[url]) {
                return;
            }
            var image = document.createElement('img');
            image.alt = '';
            image.hidden = true;
            container.iconImage = image;
            container.appendChild(image);

            image.onerror = function () {
                if (container.iconImage === image) {
                    failures[url] = true;
                    image.onload = image.onerror = null;
                    container.removeChild(image);
                    container.iconImage = null;
                }
            };
            image.onload = function () {
                if (container.iconImage === image && image.naturalWidth && image.naturalHeight) {
                    image.hidden = false;
                    container.classList.add('has-icon');
                }
            };
            image.src = url;
        }
    }

    window.TsukuyomiIcons = { localURL: localURL, update: update };
}());
