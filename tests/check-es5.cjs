const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');

const root = path.resolve(__dirname, '..');
const appDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'app');
const names = fs.readdirSync(appDir).filter(name => name.endsWith('.js'));
const files = names.sort().map(name => path.join(appDir, name));
files.push(path.join(root, 'tools', 'kagami', 'inspector-sample.js'));
for (const name of files) {
    try {
        acorn.parse(fs.readFileSync(name, 'utf8'), { ecmaVersion: 5 });
    } catch (error) {
        console.error(path.basename(name) + ' failed ES5 parsing at ' + error.loc?.line + ':' + error.loc?.column);
        process.exitCode = 1;
    }
}
if (!process.exitCode) console.log('ES5 parsing passed for ' + files.length + ' scripts.');
