// Сбор фактических вычисленных стилей видимых элементов страницы.
// Выполнять в контексте страницы, например в Playwright:
//   const src = fs.readFileSync('collect-styles.js', 'utf8');
//   const data = await page.evaluate(`(${src})({ root: 'main' })`);
// Аргумент (необязательный): { root: CSS-селектор области, top: сколько значений на свойство, maxElements }.
// Только читает DOM, ничего не меняет и никуда не отправляет.
(function collectStyles(opts) {
  opts = opts || {};
  var rootSel = opts.root || 'body';
  var top = opts.top || 40;
  var maxElements = opts.maxElements || 5000;
  var root = document.querySelector(rootSel);
  if (!root) return { error: 'root not found: ' + rootSel };

  var buckets = {};
  function add(prop, value, el) {
    if (value === undefined || value === null || value === '') return;
    var b = buckets[prop] || (buckets[prop] = {});
    var e = b[value] || (b[value] = { count: 0, example: describe(el) });
    e.count++;
  }
  function describe(el) {
    var s = el.tagName.toLowerCase();
    if (el.id) return s + '#' + el.id;
    var cls = (typeof el.className === 'string' ? el.className : (el.getAttribute('class') || ''))
      .trim().split(/\s+/).filter(Boolean).slice(0, 3);
    return cls.length ? s + '.' + cls.join('.') : s;
  }
  function visible(el, cs) {
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function hasOwnText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue.trim()) return true;
    }
    return false;
  }
  function transparent(c) {
    return c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
  }
  function nonZero(v) { return v && v !== '0px' && v !== 'normal' && v !== 'auto'; }

  var els = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')));
  var scanned = 0;
  for (var i = 0; i < els.length && scanned < maxElements; i++) {
    var el = els[i];
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|META|LINK|BR)$/.test(el.tagName)) continue;
    var cs = getComputedStyle(el);
    if (!visible(el, cs)) continue;
    scanned++;

    if (hasOwnText(el)) {
      add('fontFamily', cs.fontFamily, el);
      add('fontSize', cs.fontSize, el);
      add('fontWeight', cs.fontWeight, el);
      add('lineHeight', cs.lineHeight, el);
      if (cs.letterSpacing !== 'normal') add('letterSpacing', cs.letterSpacing, el);
      if (cs.textTransform !== 'none') add('textTransform', cs.textTransform, el);
      add('color', cs.color, el);
      add('typeStyles', [cs.fontSize, cs.fontWeight, cs.lineHeight, cs.letterSpacing, cs.fontFamily.split(',')[0].trim()].join(' / '), el);
    }
    if (!transparent(cs.backgroundColor)) add('backgroundColor', cs.backgroundColor, el);
    ['Top', 'Right', 'Bottom', 'Left'].forEach(function (side) {
      var w = cs['border' + side + 'Width'];
      if (w !== '0px' && cs['border' + side + 'Style'] !== 'none') {
        add('borderWidth', w, el);
        add('borderColor', cs['border' + side + 'Color'], el);
      }
      if (nonZero(cs['margin' + side])) add('margin', cs['margin' + side], el);
      if (nonZero(cs['padding' + side])) add('padding', cs['padding' + side], el);
    });
    if (/flex|grid/.test(cs.display)) {
      if (nonZero(cs.rowGap)) add('gap', cs.rowGap, el);
      if (nonZero(cs.columnGap) && cs.columnGap !== cs.rowGap) add('gap', cs.columnGap, el);
    }
    if (nonZero(cs.borderTopLeftRadius)) add('borderRadius', cs.borderRadius, el);
    if (cs.boxShadow !== 'none') add('boxShadow', cs.boxShadow, el);
  }

  var out = {
    url: location.href,
    viewport: innerWidth + 'x' + innerHeight,
    root: rootSel,
    scannedElements: scanned,
    uniqueCounts: {},
    values: {}
  };
  Object.keys(buckets).forEach(function (prop) {
    var list = Object.keys(buckets[prop]).map(function (v) {
      return { value: v, count: buckets[prop][v].count, example: buckets[prop][v].example };
    });
    out.uniqueCounts[prop] = list.length;
    list.sort(function (a, b) {
      var na = parseFloat(a.value), nb = parseFloat(b.value);
      if (/^(margin|padding|gap|fontSize|lineHeight|borderWidth)$/.test(prop) && !isNaN(na) && !isNaN(nb)) return na - nb;
      return b.count - a.count;
    });
    out.values[prop] = list.length > top && !/^(margin|padding|gap|fontSize)$/.test(prop) ? list.slice(0, top) : list;
  });
  return out;
})
