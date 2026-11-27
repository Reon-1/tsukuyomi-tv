(function () {
    'use strict';

    var captions = {
        normal: [
            'In the stillness, every choice leaves a trace.',
            'Outside the gate, he loosened his grip on the letter.',
            'Resolve is quiet when no one is watching.',
            'He turned the seal inward before knocking.',
            'What we give away can still guide us.',
            'A shadow can shelter what the light cannot.',
            'There is room for mercy in a difficult choice.',
            'Red light lingers after the sky goes dark.',
            'The weight of a choice is rarely seen by those it protects.',
            'He took the blame so his brother could keep the morning.',
            'A village can sleep through the hardest decision of its life.',
            'Even a necessary choice leaves someone missing at the table.',
            'The truth stayed behind his teeth until it could do less harm.',
            'He knew how a false story grows around a true wound.',
            'His orders were clear enough to leave room for doubt.',
            'He stood watch over people who spoke his name with anger.',
            'It was easier to be feared than to explain whom he was protecting.',
            'Some victories are tallied by the windows that still have light.',
            'He could bear the accusation longer than his brother could bear the answer.',
            'The village seal looked small against the cost of wearing it.',
            'Before he chose a side, he counted the people between them.',
            'Doubt walked beside him all the way to the gate.',
            'There were names he could still write when he could no longer speak them.',
            'His brother kept the future he had once imagined for himself.',
            'The mask hid his grief well enough for him to finish his watch.',
            'A debt of loyalty can come due on both sides of a door.',
            'He kept enough mercy for the moment no one expected him to use it.',
            'No order could carry the part of the choice that belonged to him.'
        ],
        night: [
            'The quiet night has its own kind of courage.',
            'Rain gives the silence somewhere to go.',
            'When the rain let up, he could hear the river again.',
            'Some answers arrive after the rain.',
            'The moon keeps no record of our waiting.',
            'A little solitude makes room for thought.',
            'In the dark, the smallest light is enough.',
            'By dawn, the wick had burned down to the brass.',
            'Understanding begins where judgment ends.',
            'From the roof, the village sounded like people instead of a cause.',
            'He had mistaken his brother’s silence for agreement.',
            'Some nights he listened for footsteps he knew would never come.',
            'Only in the quiet could he hear how young he had been.',
            'He let the tea cool while he considered what he owed the living.',
            'A bitter memory can change when another witness is allowed to speak.',
            'He could remember the worst of a man without forgetting the rest.',
            'The night gave him time to ask whose peace he meant.',
            'He folded an unwritten letter and set it beside the lamp.',
            'There was a little relief in an answer he could stop rehearsing.',
            'The gentlest voice from his childhood was the hardest to remember.',
            'He listened until the anger had words he could understand.',
            'The farther he traveled, the more carefully he remembered the road.',
            'The hour before dawn belonged to things he could admit only to himself.',
            'He kept two cups out on the night his brother was due.',
            'There was comfort in leaving one question for morning.',
            'By lamplight, he could forgive the boy who had wanted certainty.',
            'Silence felt different once he stopped expecting it to answer.',
            'Some grief sits quietly beside you after the arguments are over.'
        ],
        forest: [
            'Every leaf follows the wind in its own way.',
            'Some paths always lead us home.',
            'Old trees make room for new footsteps.',
            'The little bridge still creaked in the same two places.',
            'A familiar road can still surprise us.',
            'Peace returns in small, ordinary moments.',
            'The wind remembers the way through the trees.',
            'Sunlight reached the moss where they used to hide their sandals.',
            'Even from afar, home remains worth protecting.',
            'He heard his brother running before he saw him through the trees.',
            'He remembered the path by the places where they used to race.',
            'Peace was the sound of children quarreling over a game.',
            'He walked at his brother’s pace on the way home.',
            'The village he missed was mostly kitchens with the doors open.',
            'He wanted his brother to grow older than their quarrel.',
            'Someone had mended the fence where they slipped through as children.',
            'He recognized the bend in the road by the smell of cooking rice.',
            'Once, an afternoon together had been easy to promise.',
            'A scraped knee had been the worst thing they brought home that summer.',
            'He left the best rice ball wrapped for the brother who was late.',
            'The first friendly voice at the gate mattered more than the welcome banner.',
            'On the long road back, he recalled the names of the village shopkeepers.',
            'He remembered how his brother trusted him to catch the falling practice blade.',
            'The lantern outside their door once meant somebody was waiting.',
            'He had learned the village by wandering it with a smaller hand in his.',
            'On quiet mornings, even the training ground belonged to the birds.',
            'He remembered his mother laughing when the two of them tracked mud indoors.',
            'He hoped his brother would find a home he could choose for himself.'
        ],
        dusk: [
            'Even at dusk, the path remains before us.',
            'The road held the warmth of the sun after the fields went cool.',
            'The last light is warm enough to keep.',
            'Let the evening take what you can put down.',
            'The hills hold the color a little longer.',
            'A farewell can be gentle.',
            'The sky changes. We learn to follow.',
            'From the hill, the old house was only one warm window.',
            'Some farewells are acts of love.',
            'He wished his brother more good years than he could picture.',
            'Forgiveness came slowly enough for both of them to grow into it.',
            'He let the conversation end before he could turn it into another lesson.',
            'The last thing he offered his brother was a choice of his own.',
            'Years later, the walk home was easier to remember than the fight.',
            'The evening smelled of rain on the steps where they had parted.',
            'He had carried the apology so long that its words sounded young.',
            'He hoped he would be remembered for an ordinary afternoon.',
            'His brother was free to tell their story in his own words.',
            'He could finally let the promise end with him.',
            'He kept the good memory without asking it to explain the rest.',
            'Late light found the empty seat before anyone mentioned who was missing.',
            'The one goodbye he remembered clearly was said in the middle of a laugh.',
            'It took years for the old house to feel like a place he could visit.',
            'At the gate he turned once, and his brother was still there.',
            'The future he wanted for his brother grew beyond anything he could plan.',
            'He was grateful to be seen clearly near the end.',
            'There was time to listen once more before the light left the room.',
            'His brother stayed a while after there was nothing left to say.'
        ],
        classic: [
            'Even a practiced eye can mistake a shadow for the truth.',
            'The distance between us can still hold a promise.',
            'A familiar face can carry a quiet secret.',
            'Remember the road, even after leaving it.',
            'There is time to be gentle.',
            'What remains is what we make room for.',
            'A ripple gave away what the mirror had concealed.',
            'The reflection moved a fraction too late.',
            'True strength does not demand recognition.',
            'He noticed the opening and chose to let the other man pass.',
            'A flawless illusion can still tell you what its maker fears.',
            'He stepped closer to learn what the distance had concealed.',
            'A lesson learned in combat can be tested more gently at home.',
            'He had to look past the reflection to see who stood beside him.',
            'The mistake was his, even though the illusion belonged to someone else.',
            'Sometimes the best use of a sure hand is to lower the blade.',
            'He could recognize an ambush more easily than he could recognize kindness.',
            'He listened for the breath that gave the illusion away.',
            'Knowing how the trick worked made him less eager to use it.',
            'The version of events he preferred deserved a closer look.',
            'He asked for a second account before trusting the first clear picture.',
            'A clear view of the field still leaves the other person’s reasons out of sight.',
            'He was old enough to hear a correction from someone younger.',
            'The finest aim was of little use before deciding what deserved a strike.',
            'He could show his brother a way through without deciding where it led.',
            'His memory of the lesson changed when he became the one teaching it.',
            'He watched his own hand before asking why the other reached for a weapon.',
            'The strongest person in the room could afford to leave first.'
        ]
    };

    // Indexed by stage theme. Each row supplies the same UI roles, in the order below.
    var palettes = {
        eclipse:      ['#f5e8df', '#d9bbb9', '#baa5ab', '#efa8ae', '#e58492', '#3b252e', '#f19aa4', '#1c161d', '#59434e', '#281318', '#efd3ce', '#f1ded4', '#d4b4b7'],
        deep_night:   ['#edeaf7', '#c5bfd9', '#aaa6c3', '#c9baf2', '#ad9dea', '#302a48', '#c0aff6', '#191827', '#49435f', '#19162b', '#ddd7ee', '#e8e4f6', '#c3b9e0'],
        konoha_woods: ['#edf1e3', '#c3d3cb', '#9eb9af', '#a4d7c4', '#8fc2ae', '#253d36', '#a1d5bd', '#151f1e', '#3b544b', '#111f1d', '#dce9da', '#edf1e2', '#b5d2c3'],
        amber_dusk:   ['#fbefdf', '#e0c7ad', '#c1a690', '#edba94', '#dea57e', '#432e25', '#efb489', '#241b17', '#604737', '#2c1b14', '#f2d9c0', '#f8e8d5', '#e0bda0'],
        classic:      ['#f7e6e5', '#dfbcc4', '#c4a6ae', '#f2a2ae', '#ea7184', '#3e222d', '#fc8396', '#20161d', '#5e4050', '#2d111b', '#efd0d6', '#f5dde1', '#dcb5c0']
    };
    Object.keys(window.TsukuyomiEternalArt.themes).forEach(function (id) {
        palettes[id] = window.TsukuyomiEternalArt.themes[id].palette;
    });
    var paletteRoles = [
        ['color', '.interface'],
        ['color', '.copy, .dock-position, .tile small, #status'],
        ['color', '#pin-options, #setting-guide, #move-guide'],
        ['color', '.row > [data-value], .row > span[aria-hidden="true"]:not(.app-icon), .app-icon, #clock-period, .masthead, #move-guide b, .caption-accent'],
        ['border-color', 'button:focus, button.selected'],
        ['background-color', 'button:focus, button.selected, .app-icon b'],
        ['background-color', 'button.selected::before'],
        ['background-color', 'button'],
        ['border-color', 'button, .dock-heading, .settings-list, #move-guide, .app-icon b'],
        ['background-image', '.transition', 'radial-gradient(ellipse at center, ', ', #090a0d 56%)'],
        ['color', '#idle-quote'],
        ['color', '#home-clock'],
        ['color', '#home-weather'],
        ['border-color', '#idle-quote', '', '', 3]
    ];

    function installPalettes() {
        // Scope every selector. Emit base roles before the focus overrides below.
        var order = [0, 1, 2, 3, 7, 8, 4, 5, 6, 9, 10, 11, 12, 13];
        document.getElementById('theme-palette').textContent = Object.keys(palettes).map(function (id) {
            var colors = palettes[id];
            var theme = window.TsukuyomiEternalArt.themes[id];
            var scope = '#stage[data-theme="' + id + '"]';
            var identity = theme ? scope + '.cinematic-idle .shade{opacity:' + theme.idleShade + '}' : '';
            return identity + order.map(function (index) {
                var role = paletteRoles[index];
                var selectors = role[1].split(', ').map(function (selector) {
                    return scope + ' ' + selector;
                }).join(',');
                return selectors + '{' + role[0] + ':' + (role[2] || '') +
                    colors[role[4] || index] + (role[3] || '') + '}';
            }).join('');
        }).join('');
    }

    // These fixed periods follow the TV's local civil time.
    function themeAt(date) {
        var hour = date.getHours();
        if (!isFinite(hour)) {
            return null;
        }
        if (hour < 6 || hour >= 22) {
            return 'night';
        }
        if (hour < 12) {
            return 'forest';
        }
        return hour < 18 ? 'dusk' : 'normal';
    }

    function clockText(date) {
        var hour = date.getHours();
        var minute = date.getMinutes();
        return [(hour % 12 || 12) + ':' + (minute < 10 ? '0' : '') + minute, hour < 12 ? 'AM' : 'PM'];
    }

    function shuffle(lines) {
        var order = lines.slice();
        for (var i = order.length - 1; i > 0; i -= 1) {
            var j = Math.floor(Math.random() * (i + 1));
            var swap = order[i];
            order[i] = order[j];
            order[j] = swap;
        }
        return order;
    }

    function captionDeck(lines) {
        var queue = [lines[0]].concat(shuffle(lines.slice(1)));
        var recent = [];
        return function () {
            if (!queue.length) {
                var order = shuffle(lines);
                // Shield the start of each cycle, then let recent lines rejoin the shuffle.
                var head = order.filter(function (line) { return recent.indexOf(line) < 0; }).slice(0, recent.length);
                queue = head.concat(order.filter(function (line) { return head.indexOf(line) < 0; }));
            }
            var line = queue.shift();
            recent.push(line);
            if (recent.length > 5) {
                recent.shift();
            }
            return line;
        };
    }

    installPalettes();
    window.TsukuyomiSceneContent = { captions: captions, themeAt: themeAt, clockText: clockText, captionDeck: captionDeck };
}());
