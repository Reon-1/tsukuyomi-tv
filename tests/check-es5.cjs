const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');

const root = path.resolve(__dirname, '..');
const names = fs.readdirSync(path.join(root, 'app')).filter(name => name.endsWith('.js'));
const files = names.sort().map(name => path.join('app', name));
files.push(path.join('tools', 'kagami', 'inspector-sample.js'));
for (const name of files) {
    try {
        acorn.parse(fs.readFileSync(path.join(root, name), 'utf8'), { ecmaVersion: 5 });
    } catch (error) {
        console.error(name + ' failed ES5 parsing at ' + error.loc?.line + ':' + error.loc?.column);
        process.exitCode = 1;
    }
}
if (!process.exitCode) console.log('ES5 parsing passed for ' + files.length + ' scripts.');
