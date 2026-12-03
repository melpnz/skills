// Снимок элементов управления на странице: видимость и размер чекбоксов, радио,
// полей, переключателей; цвета текста и фона кнопок с контрастом.
// Контраст проверяется по порогу читаемости (по умолчанию 2:1), а не по WCAG: ниже — почти не видно.
// Строгий режим: { minContrast: 'wcag' } — 4.5:1 для текста, 3:1 для крупного текста и иконок.
// Запускать в браузере ДО и ПОСЛЕ правок и сравнивать: ни один контрол не должен
// пропасть, сжаться или поменять цвет текста/фона, если это не было в плане.
//
// Использование (Playwright):
//   const src = fs.readFileSync('check-controls.js', 'utf8');
//   const snap = await page.evaluate(`(${src})({ root: 'body' })`);
// В консоли браузера: вставить файл целиком, затем вызвать (…)({ root: 'main' }).
(function checkControls(opts) {
  const root = document.querySelector((opts && opts.root) || 'body');
  if (!root) return { error: 'root not found: ' + ((opts && opts.root) || 'body') };

  const sel = (el) => {
    if (el.id) return '#' + el.id;
    const parts = [];
    let n = el;
    while (n && n !== document.body && parts.length < 4) {
      let p = n.tagName.toLowerCase();
      const cls = [...n.classList].slice(0, 2).join('.');
      if (cls) p += '.' + cls;
      const parent = n.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === n.tagName);
        if (same.length > 1) p += ':nth-of-type(' + (same.indexOf(n) + 1) + ')';
      }
      parts.unshift(p);
      n = parent;
    }
    return parts.join(' > ');
  };

  const parse = (c) => {
    const m = c && c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  // фон: первый непрозрачный у элемента или предков (картинки и градиенты не учитываются)
  const bgOf = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return { color: cs.backgroundColor, image: true };
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) return { color: cs.backgroundColor, image: false };
    }
    return { color: 'rgb(255, 255, 255)', image: false };
  };
  const ratio = (fg, bg) => {
    const a = parse(fg), b = parse(bg);
    if (!a || !b) return null;
    const l1 = lum(a), l2 = lum(b);
    return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
  };
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  };
  const shown = (el) => {
    const cs = getComputedStyle(el);
    const b = box(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0 && b.w > 0 && b.h > 0;
  };
  // нарисованная замена нативного чекбокса: псевдоэлементы метки или соседний элемент
  const customVisual = (input) => {
    const label = input.closest('label') || (input.id && document.querySelector('label[for="' + CSS.escape(input.id) + '"]'));
    const cands = [];
    if (label) {
      for (const pseudo of ['::before', '::after']) {
        const cs = getComputedStyle(label, pseudo);
        if (cs.content && cs.content !== 'none' && parseFloat(cs.width) >= 8 && parseFloat(cs.height) >= 8) {
          cands.push('label' + pseudo + ' ' + Math.round(parseFloat(cs.width)) + 'x' + Math.round(parseFloat(cs.height)));
        }
      }
    }
    for (const sib of [input.nextElementSibling, input.previousElementSibling]) {
      if (sib && shown(sib)) {
        const b = box(sib);
        if (b.w >= 8 && b.w <= 48 && b.h >= 8 && b.h <= 48) cands.push(sel(sib) + ' ' + b.w + 'x' + b.h);
      }
    }
    return cands;
  };

  const wcag = opts && opts.minContrast === 'wcag';
  const minC = (large) => (wcag ? (large ? 3 : 4.5) : (opts && +opts.minContrast) || 2);
  const out = { controls: [], buttons: [], problems: [] };

  root.querySelectorAll('input, select, textarea, [role="checkbox"], [role="radio"], [role="switch"]').forEach((el) => {
    const type = (el.getAttribute('type') || el.tagName).toLowerCase();
    if (type === 'hidden') return;
    const cs = getComputedStyle(el);
    const item = {
      selector: sel(el), type, ...box(el), visible: shown(el),
      appearance: cs.appearance || cs.webkitAppearance, opacity: cs.opacity, flexShrink: cs.flexShrink,
      required: el.required || el.getAttribute('aria-required') === 'true',
    };
    if (['checkbox', 'radio'].includes(type) || ['checkbox', 'radio', 'switch'].includes(el.getAttribute('role'))) {
      item.custom = customVisual(el);
      const nativeOk = item.visible && item.w >= 10 && item.h >= 10 && item.appearance !== 'none';
      if (!nativeOk && item.custom.length === 0) {
        out.problems.push(item.selector + ': ' + type + ' не виден (' + item.w + 'x' + item.h + ', appearance ' + item.appearance + ', opacity ' + item.opacity + ') и нет нарисованной замены');
      }
      if (item.visible && item.w > 0 && Math.abs(item.w - item.h) > 2) {
        out.problems.push(item.selector + ': ' + type + ' сплющен ' + item.w + 'x' + item.h);
      }
    }
    out.controls.push(item);
  });

  root.querySelectorAll('button, [role="button"], a[class*="btn"], a[class*="button"], input[type="submit"], input[type="button"]').forEach((el) => {
    if (!shown(el)) return;
    const cs = getComputedStyle(el);
    const bg = bgOf(el);
    const size = parseFloat(cs.fontSize), weight = parseInt(cs.fontWeight, 10);
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const r = bg.image ? null : ratio(cs.color, bg.color);
    const item = {
      selector: sel(el), text: (el.innerText || el.value || '').trim().slice(0, 40), ...box(el),
      color: cs.color, background: bg.color, backgroundImage: bg.image, contrast: r, large,
    };
    // текст кнопки не должен переноситься: несколько кнопок в ряд, не помещаются — ставить друг под другом
    const lh = parseFloat(cs.lineHeight) || size * 1.2;
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top))).size;
    item.lines = lines;
    if (lines > 1 || el.scrollWidth > el.clientWidth + 1) {
      out.problems.push(item.selector + ' «' + item.text + '»: текст кнопки в ' + lines + ' строки или обрезан — кнопки, не помещающиеся в ряд, ставить друг под другом');
    }
    if (r !== null && r < minC(large)) {
      out.problems.push(item.selector + ' «' + item.text + '»: контраст ' + r + ' (' + cs.color + ' на ' + bg.color + ') — почти не читается; только в «Требует решения», цвет текста кнопки самостоятельно не менять');
    }
    out.buttons.push(item);
  });

  // иконки и маркеры со смыслом (галочки списков, иконки статусов): не ниже порога читаемости
  root.querySelectorAll('svg').forEach((svg) => {
    if (!shown(svg)) return;
    const b = box(svg);
    if (b.w > 48 || b.h > 48 || svg.closest('button, a')) return;
    const shape = svg.querySelector('path, circle, rect, polyline, line, polygon') || svg;
    const cs = getComputedStyle(shape);
    const paint = cs.stroke && cs.stroke !== 'none' && !cs.stroke.startsWith('url') ? cs.stroke : cs.fill;
    if (!paint || paint === 'none' || paint.startsWith('url')) return;
    const bg = bgOf(svg);
    if (bg.image) return;
    const r = ratio(paint, bg.color);
    const opacity = parseFloat(getComputedStyle(svg).opacity) * parseFloat(cs.opacity);
    if (r !== null && (r < minC(true) || opacity < 0.4)) {
      out.problems.push(sel(svg) + ': иконка ' + b.w + 'x' + b.h + ' контраст ' + r + (opacity < 1 ? ', opacity ' + opacity : '') + ' (' + paint + ' на ' + bg.color + ') — почти не видна; затемнять в пределах оттенка, через план');
    }
  });
  return out;
})
