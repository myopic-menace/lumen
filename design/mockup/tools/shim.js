// Minimal stand-in for the design canvas runtime (support.js), enough to render the
// *.dc.html artboards as plain pages: {{name}} placeholders, <sc-for>, <sc-if>, onClick and setState.
(function () {
  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (patch) { Object.assign(this.state, patch); this.__render(); };
  DCLogic.prototype.renderVals = function () { return {}; };

  function lookup(expr, scope) {
    expr = expr.trim();
    if (expr === 'true') return true;
    if (expr === 'false') return false;
    return expr.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, scope);
  }
  function whole(s) { var m = /^\s*\{\{([^}]+)\}\}\s*$/.exec(s || ''); return m ? m[1] : null; }
  function fill(s, scope) {
    return s.replace(/\{\{([^}]+)\}\}/g, function (_, e) { var v = lookup(e, scope); return v == null ? '' : String(v); });
  }
  function kids(node, scope) {
    var out = [];
    Array.prototype.forEach.call(node.childNodes, function (c) { out = out.concat(build(c, scope)); });
    return out;
  }
  function build(node, scope) {
    if (node.nodeType === 3) return [document.createTextNode(fill(node.nodeValue, scope))];
    if (node.nodeType !== 1) return [];
    var tag = node.tagName.toLowerCase();
    if (tag === 'helmet') return [];
    if (tag === 'sc-for') {
      var list = lookup(whole(node.getAttribute('list')), scope) || [], as = node.getAttribute('as'), out = [];
      list.forEach(function (item) { var s = Object.create(scope); s[as] = item; out = out.concat(kids(node, s)); });
      return out;
    }
    if (tag === 'sc-if') return lookup(whole(node.getAttribute('value')), scope) ? kids(node, scope) : [];
    var el = node.cloneNode(false);
    Array.prototype.forEach.call(node.attributes, function (a) {
      if (a.name.toLowerCase() === 'onclick') {
        var fn = lookup(whole(a.value) || '', scope);
        el.removeAttribute(a.name);
        if (typeof fn === 'function') el.addEventListener('click', fn);
      } else if (a.value.indexOf('{{') >= 0) el.setAttribute(a.name, fill(a.value, scope));
    });
    kids(node, scope).forEach(function (k) { el.appendChild(k); });
    return [el];
  }

  document.addEventListener('DOMContentLoaded', function () {
    var host = document.querySelector('x-dc'), tpl = host.cloneNode(true);
    var helmet = host.querySelector('helmet');
    if (helmet) Array.prototype.forEach.call(helmet.children, function (c) { document.head.appendChild(c.cloneNode(true)); });
    var src = document.querySelector('script[data-dc-script]');
    var Component = src ? new Function('DCLogic', src.textContent + '\nreturn Component;')(DCLogic) : DCLogic;
    var inst = new Component({});
    inst.__render = function () {
      var top = (host.querySelector('.scroll') || {}).scrollTop || 0;
      host.textContent = '';
      kids(tpl, inst.renderVals()).forEach(function (k) { host.appendChild(k); });
      var sc = host.querySelector('.scroll'); if (sc) sc.scrollTop = top;
    };
    host.style.display = 'block';
    inst.__render();
  });
})();
