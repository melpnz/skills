// Проверка дизайнерских правил по рендеру (см. references/principles.md):
//  1. внутренний отступ не больше внешнего (карточки, плашки, кнопки в группе);
//  2. вложенные радиусы: внутренний ≈ внешний − отступ;
//  3. подпись ближе к своему полю, чем к предыдущему полю;
//  4. длина строки основного текста;
//  5. межстрочный интервал по роли;
//  6. русская типографика: висячие предлоги и союзы, прямые кавычки, дефис вместо тире,
//     обычный пробел между числом и единицей, висячее слово в заголовке;
//  7. цифры в таблицах без tabular-nums;
//  8. несколько основных (залитых акцентом) кнопок в одной группе;
//  9. тени: один источник света, число уровней, цветные ореолы, жёсткие тени;
// 10. анимации: длительности и кривые с отскоком;
// 11. текст, вылезающий из своего блока;
// 12. поля ввода на мобильном со шрифтом меньше 16px (iOS Safari увеличивает страницу);
// 13. только замечания: карточка в карточке, полоска сбоку, градиентный текст, эмодзи вместо иконок;
// 14. только замечания по текстам: «ОК», «Здесь», много одинаковых «Подробнее»;
// 15. transition: all и анимация свойств раскладки;
// 16. изображения: размытые, растянутые, без размеров;
// 17. прокрутка: горизонтальный скролл, лишние полосы, модалки без overscroll-behavior;
// 18. мобильное: запрет зума, touch-action, подсветка нажатия;
// 19. тёмная тема без color-scheme, светлые select, нет theme-color;
// 20. «...» вместо «…», цены в разном формате.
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
  const ownTextNode = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());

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

  // 9. тени: направление света и число уровней
  const shadowSet = new Map();
  let up = 0, down = 0;
  for (const el of all) {
    const v = getComputedStyle(el).boxShadow;
    if (!v || v === 'none') continue;
    const parts = v.split(/,(?![^(]*\))/).map((p) => p.trim()).filter((p) => !/inset/.test(p));
    for (const p of parts) {
      const color = (p.match(/rgba?\([^)]+\)/) || [''])[0];
      const nums = p.replace(color, '').trim().split(/\s+/).map(parseFloat);
      const [x = 0, y = 0, blur = 0, spread = 0] = nums;
      if (y > 0) down++; else if (y < 0) up++;
      const c = parse(color);
      const tinted = c && (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) > 40;
      if (x === 0 && y === 0 && blur > 0 && tinted) add('тени', sel(el) + ': цветной ореол без смещения (' + p + ') — это декор, а не глубина; отметить, стиль не убирать');
      if (blur === 0 && (x !== 0 || y !== 0) && spread === 0) add('тени', sel(el) + ': жёсткая тень без размытия (' + p + ') — уместна, только если это осознанный стиль проекта');
    }
    shadowSet.set(v, (shadowSet.get(v) || 0) + 1);
  }
  if (up && down) add('тени', 'тени падают в разные стороны: ' + down + ' вниз, ' + up + ' вверх — у системы теней должен быть один источник света');
  if (shadowSet.size > 5) add('тени', shadowSet.size + ' разных теней — обычно хватает 2–4 уровней (карточка, выпадающее, модальное); свести по ролям');

  // 10. анимации: длительности и «пружинки»
  const durs = new Map();
  for (const el of all) {
    const cs = getComputedStyle(el);
    const list = (cs.transitionDuration + ',' + cs.animationDuration).split(',').map((d) => d.trim()).filter((d) => d && d !== '0s');
    for (const d of list) {
      const ms = d.endsWith('ms') ? parseFloat(d) : parseFloat(d) * 1000;
      if (ms > 0) durs.set(ms, (durs.get(ms) || 0) + 1);
    }
    const tf = cs.transitionTimingFunction + ',' + cs.animationTimingFunction;
    const bez = [...tf.matchAll(/cubic-bezier\(([^)]+)\)/g)].map((m) => m[1].split(',').map(parseFloat));
    if (bez.some((b) => b[1] > 1.05 || b[3] > 1.05 || b[1] < -0.05 || b[3] < -0.05)) add('анимация', sel(el) + ': кривая с отскоком — «пружинки» только если это осознанный стиль');
  }
  const longOnes = [...durs.keys()].filter((ms) => ms > 600 && ms < 5000);
  if (longOnes.length) add('анимация', 'длительности переходов ' + longOnes.map((m) => m + 'мс').join(', ') + ' — для смены состояния обычно 150–300мс, для оверлеев 300–500мс; долгий отклик ощущается как торможение');
  if (durs.size > 5) add('анимация', durs.size + ' разных длительностей (' + [...durs.keys()].sort((a, b) => a - b).join(', ') + ' мс) — свести к 2–4 по ролям');

  // 11. устойчивость к контенту: текст вылезает из своего блока
  for (const el of all) {
    if (!ownTextNode(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis' || cs.display === 'inline' || el.clientWidth === 0) continue;
    if (el.scrollWidth > el.clientWidth + 2) {
      add('переполнение', sel(el) + ' «' + short(el) + '»: текст шире блока (' + el.scrollWidth + ' > ' + el.clientWidth + 'px) — overflow-wrap: anywhere, min-width: 0 у flex-ребёнка или обрезка с многоточием');
    }
  }

  // 12. поля ввода на мобильном: шрифт меньше 16px — iOS Safari увеличивает страницу при фокусе
  if (window.innerWidth <= 768) {
    for (const f of root.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=range]), select, textarea')) {
      if (!shown(f)) continue;
      const size = px(getComputedStyle(f).fontSize);
      if (size < 16) add('поля-ios', sel(f) + ': шрифт поля ' + size + 'px на ширине ' + window.innerWidth + ' — iOS Safari увеличит страницу при нажатии; на мобильном нужно ≥ 16px');
    }
  }

  // 13. типичные ошибки оформления — только замечания
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (/text/.test(cs.backgroundClip || cs.webkitBackgroundClip || '') && cs.backgroundImage !== 'none') add('оформление', sel(el) + ' «' + short(el) + '»: градиентный текст — только замечание');
    const bl = px(cs.borderLeftWidth), others = px(cs.borderTopWidth) + px(cs.borderRightWidth) + px(cs.borderBottomWidth);
    if (bl >= 2 && others === 0 && px(cs.borderTopLeftRadius) >= 4) add('оформление', sel(el) + ': цветная полоска сбоку у скруглённого блока — только замечание');
    if (px(cs.borderTopLeftRadius) >= 8 && isSurface(el, cs) && px(cs.paddingTop) >= 12) {
      for (let p = el.parentElement; p && p !== root.parentElement; p = p.parentElement) {
        const pcs = getComputedStyle(p);
        if (px(pcs.borderTopLeftRadius) >= 8 && isSurface(p, pcs) && px(pcs.paddingTop) >= 12) {
          add('оформление', sel(el) + ': карточка внутри карточки ' + sel(p) + ' — только замечание');
          break;
        }
      }
    }
  }
  const EMOJI = /\p{Extended_Pictographic}/u;
  for (const el of root.querySelectorAll('button, a, h1, h2, h3, h4, li, [role="button"]')) {
    if (!shown(el)) continue;
    const t = (el.textContent || '').trim();
    if (EMOJI.test(t.slice(0, 3)) || EMOJI.test(t.slice(-3))) add('оформление', sel(el) + ' «' + t.slice(0, 30) + '»: эмодзи вместо иконки — только замечание');
  }

  // 14. тексты интерфейса — только замечания
  const GENERIC = /^(ок|ok|да|нет|отправить|submit|click here|нажмите здесь|здесь|тут|далее|кнопка)$/i;
  const moreLinks = [];
  for (const el of root.querySelectorAll('button, a, input[type=submit], [role="button"]')) {
    if (!shown(el)) continue;
    const t = (el.innerText || el.value || '').trim().replace(/\s+/g, ' ');
    if (GENERIC.test(t)) add('тексты', sel(el) + ': «' + t + '» — кнопка или ссылка должна называть действие («Отправить заявку», «Скачать прайс»)');
    if (/^(подробнее|читать далее|узнать больше|learn more|read more)$/i.test(t)) moreLinks.push(sel(el));
  }
  if (moreLinks.length >= 3) add('тексты', moreLinks.length + ' одинаковых ссылок «Подробнее» — для скринридера и поиска неразличимы; лучше называть, о чём именно');

  // 15. что анимируется: transition: all и свойства раскладки
  const LAYOUT = /^(width|height|top|left|right|bottom|margin.*|padding.*|max-.*|min-.*|inset.*|font-size|line-height|gap)$/;
  const tAll = new Set(), tLayout = new Set();
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (!cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0)) continue;
    const props = cs.transitionProperty.split(',').map((p) => p.trim());
    const k = el.tagName.toLowerCase() + (el.classList[0] ? '.' + el.classList[0] : '');
    if (props.includes('all')) tAll.add(k);
    if (props.some((p) => LAYOUT.test(p))) tLayout.add(k + ' (' + props.filter((p) => LAYOUT.test(p)).join(', ') + ')');
  }
  if (tAll.size) add('анимация', 'transition: all у ' + [...tAll].slice(0, 5).join(', ') + (tAll.size > 5 ? ' и ещё ' + (tAll.size - 5) : '') + ' — анимировать только нужные свойства, перечислив их');
  if (tLayout.size) add('анимация', 'анимируются свойства раскладки: ' + [...tLayout].slice(0, 5).join('; ') + ' — дёргает вёрстку; по возможности transform и opacity');

  // 16. изображения: размытые, растянутые, без размеров (прыжок вёрстки)
  const dpr = window.devicePixelRatio || 1;
  for (const img of root.querySelectorAll('img')) {
    if (!shown(img) || !img.complete || !img.naturalWidth) continue;
    const r = img.getBoundingClientRect();
    const cs = getComputedStyle(img);
    if (/\.svg(\?|$)/i.test(img.currentSrc || img.src)) continue;
    if (img.naturalWidth < r.width * Math.min(dpr, 2) * 0.75 && r.width > 48) add('изображения', sel(img) + ': картинка ' + img.naturalWidth + 'px показана на ' + Math.round(r.width) + 'px (плотность экрана ' + dpr + ') — будет размытой; нужен файл крупнее или srcset');
    const natural = img.naturalWidth / img.naturalHeight, shownR = r.width / r.height;
    if (cs.objectFit === 'fill' && Math.abs(natural - shownR) / natural > 0.05) add('изображения', sel(img) + ': пропорции искажены (' + natural.toFixed(2) + ' → ' + shownR.toFixed(2) + ') — object-fit: cover или contain');
    if (!img.getAttribute('width') && !img.getAttribute('height') && cs.aspectRatio === 'auto') add('изображения', sel(img) + ': нет width/height и aspect-ratio — при загрузке вёрстка прыгнет');
  }

  // 17. прокрутка: горизонтальный скролл, бесполезные полосы, модалки прокручивают страницу
  if (document.documentElement.scrollWidth > window.innerWidth + 1) add('прокрутка', 'страница шире окна (' + document.documentElement.scrollWidth + ' > ' + window.innerWidth + 'px) — горизонтальный скролл');
  for (const el of all) {
    const cs = getComputedStyle(el);
    if ((cs.overflowY === 'scroll' && el.scrollHeight <= el.clientHeight) || (cs.overflowX === 'scroll' && el.scrollWidth <= el.clientWidth)) add('прокрутка', sel(el) + ': полоса прокрутки при содержимом, которое помещается (overflow: scroll) — auto');
    if ((el.getAttribute('role') === 'dialog' || el.getAttribute('aria-modal') === 'true' || el.tagName === 'DIALOG') && /auto|scroll/.test(cs.overflowY) && cs.overscrollBehaviorY === 'auto') add('прокрутка', sel(el) + ': в модальном окне прокрутка «проваливается» на страницу — overscroll-behavior: contain');
  }

  // 18. мобильные мелочи и зум
  const vp = (document.querySelector('meta[name="viewport"]') || {}).content || '';
  if (/user-scalable\s*=\s*(no|0)/i.test(vp) || (/maximum-scale\s*=\s*([\d.]+)/i.test(vp) && parseFloat(vp.match(/maximum-scale\s*=\s*([\d.]+)/i)[1]) < 2)) add('мобильное', 'viewport запрещает увеличение (' + vp + ') — убрать user-scalable=no и maximum-scale');
  if (window.innerWidth <= 768) {
    const btn = root.querySelector('a[href], button');
    if (btn && !/manipulation|none/.test(getComputedStyle(btn).touchAction)) add('мобильное', 'нет touch-action: manipulation у ссылок и кнопок — двойной тап может увеличивать страницу и задерживать нажатие');
    if (btn && /rgba\(0, 0, 0, 0\.1[0-9]*\)/.test(getComputedStyle(btn).webkitTapHighlightColor || '')) add('мобильное', 'подсветка нажатия — серая браузерная по умолчанию; задать осознанно (из палитры или прозрачную, если есть своё :active)');
  }

  // 19. тёмная тема и цвет панели браузера
  const pageBg = (() => { for (const n of [document.body, document.documentElement]) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) return c; } return { r: 255, g: 255, b: 255 }; })();
  const dark = (0.2126 * pageBg.r + 0.7152 * pageBg.g + 0.0722 * pageBg.b) / 255 < 0.35;
  const scheme = getComputedStyle(document.documentElement).colorScheme + ' ' + ((document.querySelector('meta[name="color-scheme"]') || {}).content || '');
  if (dark && !/dark/.test(scheme)) add('тема', 'тёмный фон без color-scheme: dark — полосы прокрутки, поля и выпадающие списки останутся светлыми');
  if (dark) for (const s of root.querySelectorAll('select')) { const c = parse(getComputedStyle(s).backgroundColor); if (c && c.r + c.g + c.b > 600) { add('тема', sel(s) + ': светлый выпадающий список на тёмной странице — задать background-color и color (только цвета, сам контрол не менять)'); break; } }
  const tc = document.querySelector('meta[name="theme-color"]');
  if (!tc) add('тема', 'нет <meta name="theme-color"> — панель мобильного браузера не в цвет страницы (замечание)');

  // 20. многоточие и формат цен
  let dots = 0; const dotEx = [];
  const prices = { withKop: 0, without: 0 };
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement && !n.parentElement.closest('script, style, code, pre') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const t = n.textContent;
    if (/[^.]\.\.\.(?!\.)/.test(t)) { dots++; if (dotEx.length < 3) dotEx.push(t.trim().slice(0, 30)); }
    for (const m of t.matchAll(/\d[\d\s ]*([.,]\d{1,2})?\s?(₽|руб|\$|€)/g)) { if (m[1]) prices.withKop++; else prices.without++; }
  }
  for (const el of root.querySelectorAll('input[placeholder], textarea[placeholder]')) if (/\.\.\.$/.test(el.placeholder)) { dots++; if (dotEx.length < 3) dotEx.push(el.placeholder); }
  if (dots) add('типографика', dots + ' мест с тремя точками «...» вместо многоточия «…»: ' + dotEx.join('; '));
  if (prices.withKop && prices.without) add('типографика', 'цены в разном формате: ' + prices.withKop + ' с копейками, ' + prices.without + ' без — в одном контексте один формат');

  return out;
})
