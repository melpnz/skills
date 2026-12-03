// Группировка по близости: реальные вертикальные зазоры между соседними блоками
// (чипс, заголовок, текст, медиа, кнопка) в порядке чтения.
// Зазор считается по рендеру, а не по margin: учтены схлопывание отступов, gap,
// padding родителей; к зазору прибавлены межстрочные поля текста (половина разницы
// line-height и font-size), то есть это расстояние, которое видит глаз, между строками.
//
// Использование (Playwright):
//   const src = fs.readFileSync('check-rhythm.js', 'utf8');
//   const r = await page.evaluate(`(${src})({ root: 'main' })`);
// Снимать на каждой проверяемой ширине — мобильные стили часто обнуляют отступы.
(function checkRhythm(opts) {
  const root = document.querySelector((opts && opts.root) || 'body');
  if (!root) return { error: 'root not found: ' + ((opts && opts.root) || 'body') };
  const minGap = (opts && opts.minGap) || 8;

  const sel = (el) => {
    if (el.id) return '#' + el.id;
    const parts = [];
    for (let n = el; n && n !== document.body && parts.length < 3; n = n.parentElement) {
      const cls = [...n.classList].slice(0, 2).join('.');
      parts.unshift(n.tagName.toLowerCase() + (cls ? '.' + cls : ''));
    }
    return parts.join(' > ');
  };
  const visible = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0 && r.width > 0 && r.height > 0;
  };
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const ATOM = /^(H[1-6]|P|LI|IMG|SVG|VIDEO|PICTURE|CANVAS|BUTTON|INPUT|TEXTAREA|SELECT|TABLE|BLOCKQUOTE)$/;

  const role = (el, cs) => {
    if (/^(IMG|SVG|VIDEO|PICTURE|CANVAS)$/.test(el.tagName)) return 'media';
    if (/^(BUTTON|INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return 'control';
    const size = parseFloat(cs.fontSize), weight = parseInt(cs.fontWeight, 10);
    if (/^H[1-6]$/.test(el.tagName) || (size >= 20 && weight >= 600)) return 'heading';
    const r = el.getBoundingClientRect();
    const framed = (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(cs.borderTopWidth) > 0) && r.height < 48;
    if (framed && el.textContent.trim().length < 60) return 'chip';
    return 'text';
  };
  const halfLeading = (el, cs, rl) => {
    if (rl === 'media' || rl === 'chip' || rl === 'control') return 0;
    const lh = parseFloat(cs.lineHeight);
    return isNaN(lh) ? 0 : Math.max(0, (lh - parseFloat(cs.fontSize)) / 2);
  };

  // атомы: блоки нижнего уровня в порядке документа, без вложенных друг в друга
  const atoms = [];
  const walk = (el) => {
    for (const ch of el.children) {
      if (!visible(ch)) continue;
      const cs = getComputedStyle(ch);
      const isAtom = ATOM.test(ch.tagName) || (ownText(ch) && cs.display !== 'inline' && cs.display !== 'contents');
      if (isAtom) {
        const rl = role(ch, cs);
        const r = ch.getBoundingClientRect();
        atoms.push({ el: ch, role: rl, kind: rl + ' ' + cs.fontSize + ' ' + cs.fontWeight + ' ' + cs.color, top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right, hl: halfLeading(ch, cs, rl) });
      } else walk(ch);
    }
  };
  walk(root);

  // цепочки: соседние атомы одной колонки, следующий ниже предыдущего
  const seq = [];
  for (let i = 0; i < atoms.length; i++) {
    const a = atoms[i], prev = atoms[i - 1];
    const item = { selector: sel(a.el), role: a.role, kind: a.kind, text: (a.el.textContent || a.el.alt || '').trim().replace(/\s+/g, ' ').slice(0, 40) };
    if (prev && a.top >= prev.bottom - 2 && Math.min(a.right, prev.right) - Math.max(a.left, prev.left) > 0) {
      item.gapAbove = Math.round(a.top - prev.bottom + prev.hl + a.hl);
    }
    seq.push(item);
  }

  const problems = [];
  for (let i = 0; i < seq.length; i++) {
    const cur = seq[i], next = seq[i + 1];
    if (cur.gapAbove !== undefined && cur.gapAbove < minGap && seq[i - 1].role !== cur.role) {
      problems.push('впритык (' + cur.gapAbove + 'px): «' + seq[i - 1].text + '» → «' + cur.text + '»');
    }
    // чипс или надзаголовок над заголовком — часть группы заголовка: правило «над заголовком больше» к нему не применяем
    if (cur.role === 'heading' && cur.gapAbove !== undefined && seq[i - 1].role !== 'chip' && next && next.gapAbove !== undefined && next.role !== 'heading') {
      if (cur.gapAbove <= next.gapAbove) {
        problems.push('заголовок «' + cur.text + '» ближе к предыдущему блоку (' + cur.gapAbove + 'px), чем к своему содержимому (' + next.gapAbove + 'px): над заголовком отступ должен быть заметно больше, чем под ним');
      } else if (cur.gapAbove < next.gapAbove * 1.5) {
        problems.push('заголовок «' + cur.text + '»: отступ над ним (' + cur.gapAbove + 'px) лишь немного больше, чем под ним (' + next.gapAbove + 'px) — группы читаются слабо');
      }
    }
  }
  // содержимое под заголовком должно быть ближе к нему, чем к следующей группе
  for (let i = 0; i < seq.length - 1; i++) {
    const h = seq[i], body = seq[i + 1];
    if (h.role !== 'heading' || body.role === 'heading' || body.gapAbove === undefined) continue;
    let j = i + 2;
    while (j < seq.length && seq[j].gapAbove !== undefined && seq[j].role !== 'heading') j++;
    const nextHead = seq[j];
    if (nextHead && nextHead.role === 'heading' && nextHead.gapAbove !== undefined && body.gapAbove >= nextHead.gapAbove) {
      problems.push('«' + body.text + '» дальше от своего заголовка «' + h.text + '» (' + body.gapAbove + 'px), чем группа от следующего заголовка «' + nextHead.text + '» (' + nextHead.gapAbove + 'px): внутри группы отступ должен быть меньше, чем между группами');
    }
  }
  // один и тот же шаг между разными по роли блоками (мета, подпись, описание, список) — группы не читаются
  let run = [];
  const flush = () => {
    const gaps = run.filter((x) => x.boundary).map((x) => x.gap);
    if (gaps.length >= 3 && Math.max(...gaps) - Math.min(...gaps) <= 4) {
      problems.push('одинаковый шаг ' + Math.min(...gaps) + '–' + Math.max(...gaps) + 'px между разными блоками подряд: «' + run[0].from + '» … «' + run[run.length - 1].to + '» — связанное должно стоять ближе, разные группы дальше');
    }
    run = [];
  };
  for (let i = 1; i < seq.length; i++) {
    if (seq[i].gapAbove === undefined) { flush(); continue; }
    run.push({ gap: seq[i].gapAbove, boundary: seq[i].kind !== seq[i - 1].kind, from: seq[i - 1].text, to: seq[i].text });
  }
  flush();
  return { sequence: seq.map(({ kind, ...x }) => x), problems };
})
