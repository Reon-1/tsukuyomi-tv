(function () {
    'use strict';

    var mount = document.getElementById('portrait-eyes');
    var irises = [];

    function clear() {
        mount.textContent = '';
        mount.hidden = true;
        irises = [];
    }

    function render(eyes, assets) {
        clear();
        eyes.forEach(function (eye, index) {
            var socket = document.createElement('div');
            var iris = document.createElement('div');
            var lids = document.createElement('div');
            var background = 'url("' + assets['eye-' + index] + '")';
            socket.className = 'portrait-eye';
            iris.className = 'portrait-iris portrait-shift';
            lids.className = 'portrait-lids';
            socket.style.left = eye[0] + 'px';
            socket.style.top = eye[1] + 'px';
            socket.style.width = eye[2] + 'px';
            socket.style.height = eye[3] + 'px';
            iris.style.backgroundImage = lids.style.backgroundImage = socket.style.backgroundImage = background;
            iris.style.backgroundPosition = -eye[2] + 'px 0';
            lids.style.backgroundPosition = -2 * eye[2] + 'px 0';
            socket.appendChild(iris);
            socket.appendChild(lids);
            mount.appendChild(socket);
            irises.push({ node: iris, x: eye[4], y: eye[5] });
        });
        mount.hidden = false;
    }

    // Ease into the travel limit so adjacent dock positions still produce
    // distinct targets near the ends of the screen.
    function gaze(value) {
        return value / (.65 + Math.abs(value));
    }

    function aim(point) {
        var x = point ? gaze((point.x - 540) / 425) : 0;
        var y = point ? gaze((point.y - 690) / 220) : 0;
        irises.forEach(function (iris) {
            var transform = 'translate(' + (x * iris.x).toFixed(2) + 'px,' + (y * iris.y).toFixed(2) + 'px)';
            if (iris.transform !== transform) {
                iris.transform = transform;
                iris.node.style.transform = transform;
            }
        });
    }

    window.TsukuyomiEyes = { render: render, clear: clear, aim: aim };
}());
