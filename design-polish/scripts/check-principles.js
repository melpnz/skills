// Проверка дизайнерских правил по рендеру (см. references/principles.md):
//  1. внутренний отступ не больше внешнего (карточки, плашки, кнопки в группе);
//  2. вложенные радиусы: внутренний ≈ внешний − отступ;
//  3. подпись ближе к своему полю, чем к предыдущему полю;
//  4. длина строки основного текста;
//  5. межстрочный интервал по роли;
//  6. русская типографика: висячие предлоги и союзы, прямые кавычки, дефис вместо тире,
//     обычный пробел между числом и единицей, висячее слово в заголовке;
//  7. цифры в таблицах без tabular-nums;
//  8. несколько основных (залитых акцентом) кнопок в одной группе.
// Каждая находка — кандидат в аудит, а не приказ к правке: решать по SKILL.md и principles.md.
//
// Использование (Playwright):
//   const src = fs.readFileSync('check-principles.js', 'utf8');
//   const r = await page.evaluate(`(${src})({ root: 'main' })`);
// Снимать на каждой проверяемой ширине.
(function checkPrinciples(opts) {
  const root = document.querySelector((opts && opts.root) || 'body');
  if (!root) return { error: 'root not found: ' + ((opts && opts.root) || 'body') };
  const out = { problems: [], counts: {} };
  const add = (rule, msg) => {
    out.counts[rule] = (out.counts[rule] || 0) + 1;
    if (out.counts[rule] <= 15) out.problems.push('[' + rule + '] ' + msg);
  };

  const sel = (el) => {
    if (el.id) return '#' + el.id;
    const parts = [];
    for (let n = el; n && n !== document.body && parts.length < 3; n = n.parentElement) {
      const cls = [...n.classList].slice(0, 2).join('.');
      parts.unshift(n.tagName.toLowerCase() + (cls ? '.' + cls : ''));
    }
    return parts.join(' > ');
  };
  const shown = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0 && r.width > 0 && r.height > 0;
  };
  const short = (el) => (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const px = (v) => parseFloat(v) || 0;
  const parse = (c) => {
    const m = c && c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  };
  const all = [...root.querySelectorAll('*')].filter(shown);

  // поверхность: свой фон, рамка или тень
  const isSurface = (el, cs) => {
    const bg = parse(cs.backgroundColor);
    const ownBg = bg && bg.a > 0 && el.parentElement && cs.backgroundColor !== getComputedStyle(el.parentElement).backgroundColor;
    return ownBg || px(cs.borderTopWidth) > 0 || cs.boxShadow !== 'none' || cs.backgroundImage !== 'none';
  };

  // 1. внутренний ≤ внешний: поверхности-соседи одного родителя (карточки в ряду или столбце)
  const seenParents = new Set();
  for (const el of all) {
    const parent = el.parentElement;
    if (!parent || seenParents.has(parent)) continue;
    seenParents.add(parent);
    const kids = [...parent.children].filter((k) => shown(k) && isSurface(k, getComputedStyle(k)) && /^(DIV|LI|ARTICLE|SECTION|A|FIGURE)$/.test(k.tagName));
    if (kids.length < 2) continue;
    let outer = Infinity;
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
        const hOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0;
        const vOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0;
        if (vOverlap && !hOverlap) outer = Math.min(outer, Math.max(b.left - a.right, a.left - b.right));
        if (hOverlap && !vOverlap) outer = Math.min(outer, Math.max(b.top - a.bottom, a.top - b.bottom));
      }
    }
    if (!isFinite(outer) || outer < 0) continue;
    const cs = getComputedStyle(kids[0]);
    const inner = Math.min(px(cs.paddingTop), px(cs.paddingLeft), px(cs.paddingRight), px(cs.paddingBottom));
    if (inner > 0 && inner > outer + 1) {
      add('внутренний-внешний', sel(kids[0]) + ' (' + kids.length + ' шт.): отступ внутри ' + Math.round(inner) + 'px больше зазора между ними ' + Math.round(outer) + 'px — блоки сливаются в одну массу');
    }
  }

  // 2. вложенные радиусы
  for (const el of all) {
    const cs = getComputedStyle(el);
    const R = px(cs.borderTopLeftRadius);
    if (R < 8 || !isSurface(el, cs)) continue;
    const pr = el.getBoundingClientRect();
    for (const ch of el.querySelectorAll('*')) {
      if (!shown(ch)) continue;
      const ccs = getComputedStyle(ch);
      const r = px(ccs.borderTopLeftRadius);
      if (r <= 0 || !(isSurface(ch, ccs) || /^(IMG|VIDEO|PICTURE|CANVAS)$/.test(ch.tagName))) continue;
      const cr = ch.getBoundingClientRect();
      const inset = Math.min(cr.left - pr.left, cr.top - pr.top);
      if (inset < 2 || inset >= R || cr.width < pr.width * 0.5) continue; // только крупные вложенные блоки рядом с углом
      const expected = Math.max(R - inset, 0);
      if (Math.abs(r - expected) > Math.max(4, R * 0.25)) {
        add('вложенные-радиусы', sel(ch) + ': радиус ' + Math.round(r) + 'px внутри ' + sel(el) + ' (радиус ' + Math.round(R) + ', отступ ' + Math.round(inset) + ') — ожидается около ' + Math.round(expected) + 'px');
      }
      break;
    }
  }

  // 3. подпись ближе к своему полю
  const fields = [...root.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea')].filter(shown);
  for (let i = 1; i < fields.length; i++) {
    const f = fields[i], prev = fields[i - 1];
    const label = (f.id && root.querySelector('label[for="' + CSS.escape(f.id) + '"]')) || f.closest('label');
    if (!label || label.contains(prev) || !shown(label)) continue;
    const lr = label.getBoundingClientRect(), fr = f.getBoundingClientRect(), pr = prev.getBoundingClientRect();
    if (lr.bottom > fr.top + 1 || pr.bottom > lr.top + 1) continue; // подпись не над полем
    const own = fr.top - lr.bottom, toPrev = lr.top - pr.bottom;
    if (own >= toPrev) {
      add('подпись-поле', '«' + short(label) + '»: до своего поля ' + Math.round(own) + 'px, до предыдущего поля ' + Math.round(toPrev) + 'px — подпись должна быть ближе к своему полю');
    }
  }

  // 4–5. длина строки и интервал
  const lineCount = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top))).size;
  };
  for (const el of root.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, blockquote, dd')) {
    if (!shown(el)) continue;
    const cs = getComputedStyle(el);
    const size = px(cs.fontSize), lh = px(cs.lineHeight);
    const text = (el.textContent || '').trim();
    const lines = lineCount(el);
    const heading = /^H\d$/.test(el.tagName) || size >= 24;
    if (!heading && size <= 20 && lines >= 3) {
      const cpl = Math.round(text.length / lines);
      if (cpl > 85) add('длина-строки', sel(el) + ': ~' + cpl + ' знаков в строке — длинно, удобно 45–75; сузить max-width, сетку не трогать');
      if (cpl < 20) add('длина-строки', sel(el) + ': ~' + cpl + ' знаков в строке — колонка слишком узкая, текст рассыпается');
    }
    if (lh && lines >= 2) {
      const k = Math.round((lh / size) * 100) / 100;
      if (!heading && size <= 20 && (k < 1.3 || k > 1.85)) add('интервал', sel(el) + ': line-height ' + k + ' у основного текста — удобно 1.4–1.6');
      if (heading && (k < 1.0 || k > 1.45)) add('интервал', sel(el) + ' «' + short(el) + '»: line-height ' + k + ' у заголовка — удобно 1.1–1.3');
    }
    // висячее слово в последней строке заголовка
    if (heading && lines >= 2) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let last = null;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent.trim()) last = n;
      if (last) {
        const t = last.textContent.replace(/\s+$/, '');
        const sp = Math.max(t.lastIndexOf(' '), t.lastIndexOf(' '));
        if (sp > 0) {
          const r1 = document.createRange(); r1.setStart(last, sp + 1); r1.setEnd(last, t.length);
          const r0 = document.createRange(); r0.setStart(last, Math.max(0, sp - 1)); r0.setEnd(last, sp);
          const a = r1.getClientRects()[0], b = r0.getClientRects()[0];
          if (a && b && a.top > b.top + 2 && t.length - sp - 1 <= 12) {
            add('висячее-слово', sel(el) + ' «' + short(el) + '»: последнее слово одно на строке — text-wrap: balance или неразрывный пробел');
          }
        }
      }
    }
  }

  // 6. русская типографика по текстовым узлам
  const PREP = /(^|[\s(«„"])(в|во|и|а|но|с|со|к|ко|о|об|от|до|на|по|за|из|у|не|ни|для|без|при|над|под|про|или|же|что|как|это)( )(?=\S)/gi;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && !n.parentElement.closest('script, style, code, pre, textarea') && n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const examples = { предлоги: [], кавычки: [], тире: [], единицы: [] };
  let nPrep = 0, nQuote = 0, nDash = 0, nUnit = 0;
  const around = (t, re) => { const m = t.match(re); if (!m) return ''; const i = t.indexOf(m[0]); return '«…' + t.slice(Math.max(0, i - 15), i + m[0].length + 15).replace(/\s+/g, ' ').trim() + '…»'; };
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!shown(n.parentElement)) continue;
    const t = n.textContent;
    const m1 = t.match(PREP);
    if (m1) { nPrep += m1.length; if (examples.предлоги.length < 3) examples.предлоги.push('«…' + m1[0].trim() + ' …» в ' + sel(n.parentElement)); }
    if (/"[^"\n]+"/.test(t) && /[а-яё]/i.test(t)) { nQuote++; if (examples.кавычки.length < 3) examples.кавычки.push(around(t, /"[^"\n]+"/)); }
    if (/\s-\s/.test(t)) { nDash++; if (examples.тире.length < 3) examples.тире.push(around(t, /\s-\s/)); }
    if (/\d [а-яё₽$€]/i.test(t)) { nUnit++; if (examples.единицы.length < 3) examples.единицы.push(around(t, /\d [а-яё₽$€]/i)); }
  }
  if (nPrep) add('типографика', nPrep + ' коротких предлогов и союзов с обычным пробелом после — могут повиснуть в конце строки; нужен неразрывный пробел. Примеры: ' + examples.предлоги.join('; '));
  if (nQuote) add('типографика', nQuote + ' фрагментов с прямыми кавычками "…" в русском тексте — нужны «ёлочки». Примеры: ' + examples.кавычки.join('; '));
  if (nDash) add('типографика', nDash + ' фрагментов с дефисом вместо тире (« - »). Примеры: ' + examples.тире.join('; '));
  if (nUnit) add('типографика', nUnit + ' мест с обычным пробелом между числом и словом после него («30 человек», «6 часов», «100 ₽») — нужен неразрывный. Примеры: ' + examples.единицы.join('; '));

  // 7. цифры в таблицах
  for (const table of root.querySelectorAll('table')) {
    if (!shown(table)) continue;
    const cells = [...table.querySelectorAll('td')].filter((td) => /^[\s\d.,%₽$€+\-−:]+$/.test(td.textContent) && /\d/.test(td.textContent));
    if (cells.length >= 3 && !/tabular-nums/.test(getComputedStyle(cells[0]).fontVariantNumeric)) {
      add('цифры', sel(table) + ': ' + cells.length + ' числовых ячеек без font-variant-numeric: tabular-nums');
    }
  }

  // 8. несколько основных кнопок в одной группе
  const saturated = (c) => {
    const p = parse(c);
    if (!p || p.a < 0.5) return false;
    const mx = Math.max(p.r, p.g, p.b), mn = Math.min(p.r, p.g, p.b);
    return mx > 0 && (mx - mn) / mx > 0.35;
  };
  const groups = new Map();
  for (const b of root.querySelectorAll('button, a[class*="btn"], a[class*="button"], [role="button"]')) {
    if (!shown(b) || !b.parentElement) continue;
    const bg = getComputedStyle(b).backgroundColor;
    if (!saturated(bg)) continue;
    const key = b.parentElement;
    groups.set(key, (groups.get(key) || []).concat(b));
  }
  for (const [parent, list] of groups) {
    if (list.length >= 2) add('главный-акцент', sel(parent) + ': ' + list.length + ' залитые акцентом кнопки рядом («' + list.map(short).join('», «') + '») — обычно основная одна; только в «Требует решения»');
  }

  return out;
})
