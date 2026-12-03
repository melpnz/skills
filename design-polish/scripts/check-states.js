// Состояния всех интерактивных элементов: наведение, фокус, нажатие, disabled.
// Как работает: правила стилей с :hover, :focus, :focus-visible, :active копируются с заменой
// псевдокласса на атрибут (data-dp-hover и т.п.), атрибут ставится на элемент, и вычисленные
// стили сравниваются с покоем. Курсор и клавиатура не нужны, страница не меняется (атрибуты и
// временный <style> снимаются).
// Проверяет:
//  - есть ли видимое изменение в наведении (для ссылок и кнопок), в фокусе (для всего, что
//    получает фокус), в нажатии (замечание);
//  - фокус убран (outline: none) без замены;
//  - в состоянии контраст не падает ниже, чем в покое, и не уходит ниже порога читаемости;
//  - индикатор фокуса различим на фоне;
//  - disabled отличается от обычного элемента того же вида;
//  - липкая шапка не закрывает якоря и элемент в фокусе (scroll-margin / scroll-padding);
//  - «мёртвые зоны»: карточка реагирует на наведение, а нажимается только ссылка внутри;
//    подпись рядом с чекбоксом или радио не связана с ним.
// Ограничения: стили с других доменов (CDN) недоступны для чтения — их число в `skipped`;
// поведение, заданное скриптами (JS-ховеры), не видно. Для таких мест и для итоговой проверки —
// реальные наведение и Tab в браузере со скриншотами.
//
// Использование (Playwright):
//   const src = fs.readFileSync('check-states.js', 'utf8');
//   const r = await page.evaluate(`(${src})({ root: 'main' })`);
(function checkStates(opts) {
  const root = document.querySelector((opts && opts.root) || 'body');
  if (!root) return { error: 'root not found: ' + ((opts && opts.root) || 'body') };
  const minC = (opts && +opts.minContrast) || 2;
  const out = { checked: 0, skipped: 0, problems: [], notes: [] };

  const sel = (el) => {
    if (el.id) return '#' + el.id;
    const parts = [];
    for (let n = el; n && n !== document.body && parts.length < 3; n = n.parentElement) {
      const cls = [...n.classList].slice(0, 2).join('.');
      parts.unshift(n.tagName.toLowerCase() + (cls ? '.' + cls : ''));
    }
    return parts.join(' > ');
  };
  const kindOf = (el) => el.tagName.toLowerCase() + (el.getAttribute('type') ? '[' + el.getAttribute('type') + ']' : '') + (el.classList[0] ? '.' + el.classList[0] : '');
  const shown = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0 && r.width > 0 && r.height > 0;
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
  const ratio = (fg, bg) => {
    const a = parse(fg), b = parse(bg);
    if (!a || !b || a.a < 0.1) return null;
    const l1 = lum(a), l2 = lum(b);
    return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
  };
  const bgOf = (el, own) => {
    for (let n = own ? el : el.parentElement; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage !== 'none') return null;
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0.5) return cs.backgroundColor;
    }
    return 'rgb(255, 255, 255)';
  };

  // 1. копии правил состояний с атрибутами вместо псевдоклассов
  const STATES = { hover: /:hover\b/g, focus: /:focus-visible\b|:focus\b(?!-)/g, active: /:active\b/g };
  const css = [];
  const outlineKillers = [];
  const walk = (rules, wrapOpen, wrapClose) => {
    for (const r of rules) {
      if (r.cssRules && (r.media || r.conditionText !== undefined) && !r.selectorText) {
        const cond = r.media ? '@media ' + r.media.mediaText : '@supports ' + r.conditionText;
        walk(r.cssRules, wrapOpen + cond + '{', wrapClose + '}');
        continue;
      }
      if (!r.selectorText) continue;
      let s = r.selectorText, touched = false;
      for (const [name, re] of Object.entries(STATES)) {
        if (re.test(s)) { touched = true; s = s.replace(re, '[data-dp-' + name + ']'); }
        re.lastIndex = 0;
      }
      if (touched) css.push(wrapOpen + s + '{' + r.style.cssText + '}' + wrapClose);
      else if (/outline/.test(r.style.cssText) && (r.style.outlineStyle === 'none' || /^(none|0(px)?)(\s|$)/.test(r.style.outline || ''))) outlineKillers.push(r.selectorText);
    }
  };
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules, '', ''); } catch (e) { out.skipped++; }
  }
  const style = document.createElement('style');
  style.textContent = css.join('\n');
  document.head.appendChild(style);

  const KEYS = ['color', 'backgroundColor', 'backgroundImage', 'borderTopColor', 'borderBottomColor', 'boxShadow', 'outlineStyle', 'outlineWidth', 'outlineColor', 'textDecorationLine', 'textDecorationColor', 'opacity', 'transform', 'filter'];
  const snap = (el) => { const cs = getComputedStyle(el); const o = {}; for (const k of KEYS) o[k] = cs[k]; return o; };
  const diff = (a, b) => KEYS.filter((k) => a[k] !== b[k]);
  const inState = (el, name, fn) => { el.setAttribute('data-dp-' + name, ''); const r = fn(); el.removeAttribute('data-dp-' + name); return r; };

  // 2. обход интерактивных элементов, по одному представителю на вид (тег + тип + первый класс)
  const Q = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=switch], [role=checkbox], [tabindex]:not([tabindex="-1"])';
  const byKind = new Map();
  for (const el of root.querySelectorAll(Q)) {
    if (!shown(el)) continue;
    const k = kindOf(el);
    if (!byKind.has(k)) byKind.set(k, []);
    byKind.get(k).push(el);
  }
  const report = (list, msg) => list.push(msg);
  for (const [kind, els] of byKind) {
    const el = els.find((e) => !e.disabled && e.getAttribute('aria-disabled') !== 'true') || els[0];
    out.checked++;
    const n = els.length > 1 ? ' (' + els.length + ' шт.)' : '';
    const rest = snap(el);
    const fg = rest.color, bgRest = bgOf(el, true);
    const cRest = bgRest ? ratio(fg, bgRest) : null;
    const textual = !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || /^(submit|button|reset)$/.test(el.type);

    // наведение
    const hov = inState(el, 'hover', () => ({ s: snap(el), bg: bgOf(el, true) }));
    const hovDiff = diff(rest, hov.s);
    const clickable = /^(A|BUTTON|SUMMARY)$/.test(el.tagName) || /^(submit|button|reset)$/.test(el.type) || /^(button|link|tab|menuitem)$/.test(el.getAttribute('role') || '');
    if (clickable && !el.disabled && !hovDiff.length) {
      report(out.problems, sel(el) + n + ': нет состояния наведения — ничего не меняется');
    }
    if (hovDiff.length && hov.bg && cRest) {
      const c = ratio(hov.s.color, hov.bg);
      if (c !== null && c < minC) report(out.problems, sel(el) + n + ': при наведении текст почти не виден (' + c + ':1)');
      else if (c !== null && c < cRest * 0.8) report(out.notes, sel(el) + n + ': при наведении контраст ниже, чем в покое (' + cRest + ' → ' + c + ') — обычно состояние делают заметнее покоя, а не бледнее');
    }

    // фокус
    const foc = inState(el, 'focus', () => ({ s: snap(el), bg: bgOf(el, false) }));
    const focDiff = diff(rest, foc.s);
    const killed = outlineKillers.some((s) => { try { return el.matches(s); } catch (e) { return false; } });
    if (!focDiff.length) {
      if (killed) report(out.problems, sel(el) + n + ': фокус убран (outline: none) и ничем не заменён — с клавиатуры не видно, где находишься');
      else report(out.notes, sel(el) + n + ': фокус — браузерный по умолчанию (своего стиля нет); проверить на скриншоте, что он виден на этом фоне');
    } else {
      const onlyColor = focDiff.every((k) => k === 'color' || k === 'textDecorationColor');
      if (onlyColor) report(out.notes, sel(el) + n + ': фокус отличается только цветом текста — слабый индикатор; обычно нужна обводка или тень');
      if (foc.s.outlineStyle !== 'none' && parseFloat(foc.s.outlineWidth) > 0 && foc.bg) {
        const c = ratio(foc.s.outlineColor, foc.bg);
        if (c !== null && c < minC) report(out.problems, sel(el) + n + ': обводка фокуса почти не видна на фоне (' + c + ':1)');
      }
    }

    // нажатие
    const act = inState(el, 'active', () => snap(el));
    if (textual && /^(BUTTON)$|button/.test(el.tagName + (el.getAttribute('role') || '')) && !diff(rest, act).length && !hovDiff.length) {
      report(out.notes, sel(el) + n + ': нет отклика на нажатие');
    }

    // disabled: сравнить с обычным элементом того же вида
    const dis = els.find((e) => e.disabled || e.getAttribute('aria-disabled') === 'true');
    if (dis && dis !== el) {
      if (!diff(snap(dis), rest).length) report(out.problems, sel(dis) + ': disabled выглядит так же, как обычный — непонятно, что недоступно');
    }
  }
  style.remove();

  // 3. липкая шапка и якоря
  const vw = window.innerWidth;
  let header = 0;
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
    const r = el.getBoundingClientRect();
    if (shown(el) && r.top <= 5 && r.width > vw * 0.5 && r.height < 200) header = Math.max(header, r.height);
  }
  if (header) {
    const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const targets = [...root.querySelectorAll('a[href^="#"]')].map((a) => { try { return document.querySelector(a.getAttribute('href')); } catch (e) { return null; } }).filter(Boolean);
    const bad = targets.filter((t) => Math.max(pad, parseFloat(getComputedStyle(t).scrollMarginTop) || 0) < header - 4);
    if (bad.length) report(out.problems, 'липкая шапка ' + Math.round(header) + 'px закроет ' + bad.length + ' якорных заголовков (' + bad.slice(0, 3).map(sel).join(', ') + ') — нужен scroll-margin-top у цели или scroll-padding-top у html');
    if (pad < header - 4) report(out.notes, 'липкая шапка ' + Math.round(header) + 'px: при переходе по Tab элемент в фокусе может уйти под неё — scroll-padding-top у html');
  }

  // 4. мёртвые зоны
  const hoverable = new Set();
  for (const rule of css) {
    const m = rule.match(/^(?:@[^{]+\{)*([^{]+)\{/);
    if (!m) continue;
    const s = m[1].split(',').filter((x) => /\[data-dp-hover\]/.test(x)).map((x) => x.split('[data-dp-hover]')[0].trim()).filter((x) => x && !/\s$/.test(x));
    for (const base of s) { try { root.querySelectorAll(base).forEach((e) => hoverable.add(e)); } catch (e) {} }
  }
  for (const card of hoverable) {
    if (card.matches(Q) || !shown(card)) continue;
    const links = [...card.querySelectorAll('a[href], button')].filter(shown);
    if (links.length !== 1) continue;
    const a = links[0].getBoundingClientRect(), c = card.getBoundingClientRect();
    if (a.width * a.height < c.width * c.height * 0.5) {
      report(out.problems, sel(card) + ': реагирует на наведение как кнопка, но нажимается только «' + (links[0].textContent || '').trim().slice(0, 30) + '» внутри — остальная площадь «мёртвая»');
    }
  }
  for (const input of root.querySelectorAll('input[type=checkbox], input[type=radio]')) {
    const linked = input.closest('label') || (input.id && document.querySelector('label[for="' + CSS.escape(input.id) + '"]')) || input.getAttribute('aria-labelledby');
    if (!linked) report(out.problems, sel(input) + ': подпись рядом с ' + input.type + ' не связана с ним — нажатие на текст ничего не делает');
  }

  if (out.skipped) out.notes.push(out.skipped + ' таблиц стилей с других доменов не прочитаны — их состояния не проверены, смотреть вручную');
  return out;
})
