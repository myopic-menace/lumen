// The app's scripts in the order index.html loads them, so every smoke harness runs exactly what the phone runs
// and a new module only has to be added to the page.
var fs = require('fs'), path = require('path');
var html = fs.readFileSync(path.join(__dirname, '..', 'assets', 'web', 'index.html'), 'utf8'), list = [], m, re = /<script src="js\/([\w.-]+\.js)"><\/script>/g;
while ((m = re.exec(html))) list.push(m[1]);
if (list.length < 10 || list[list.length - 1] !== 'app.js') throw new Error('index.html script list looks wrong: ' + list.join(', '));
module.exports = list;
