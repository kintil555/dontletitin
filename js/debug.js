// Panel debug filter layar: geser nilai sambil melihat hasilnya, lalu salin dan kirim.
import { FILTER_DEFAULT } from './filter.js';

const SLIDERS = [['blur', 'Blur', 0, 2, .05], ['hblur', 'Blur horizontal', 0, 4, .1], ['sharp', 'Unsharp kekuatan', 0, 3, .05], ['radius', 'Unsharp radius', .5, 4, .25]];

const CSS = `#debug-open{position:fixed;top:64px;right:16px;z-index:4;padding:6px 10px;background:#000a;border:1px solid #fff6;font-size:12px}
#debug{position:fixed;top:100px;right:16px;z-index:4;width:250px;max-height:calc(100% - 116px);overflow:auto;padding:10px;background:#000d;border:1px solid #fff6;font-size:13px}
#debug input[type=range]{width:100%}
#debug output{float:right}
#debug textarea{width:100%;box-sizing:border-box;background:#111;color:#eee;font:12px monospace;resize:none;user-select:text}
#debug button{padding:6px 10px}`;

export function createDebug({ values, onChange, onToggle }) {
  const el = (tag, props, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };
  const text = el('textarea', { readOnly: true, rows: 2 });
  const rows = SLIDERS.map(([key, label, min, max, step]) => {
    const input = el('input', { type: 'range', min, max, step }), out = el('output');
    input.oninput = () => { values[key] = +input.value; refresh(); onChange(values); };
    return { key, input, out, row: el('label', {}, label, out, input) };
  });
  function refresh() {
    for (const { key, input, out } of rows) input.value = out.value = values[key];
    text.value = rows.map(r => `${r.key}=${values[r.key]}`).join(' ');
  }
  const copy = el('button', { textContent: 'Salin' });
  copy.onclick = () => {
    text.select();
    navigator.clipboard?.writeText(text.value).then(() => { copy.textContent = 'Tersalin'; setTimeout(() => copy.textContent = 'Salin', 1200); }, () => {});
  };
  const reset = el('button', { textContent: 'Reset' });
  reset.onclick = () => { Object.assign(values, FILTER_DEFAULT); refresh(); onChange(values); };
  const panel = el('div', { id: 'debug', hidden: true }, ...rows.map(r => r.row), text, copy, reset);
  const open = el('button', { id: 'debug-open', textContent: 'DEBUG [F2]' });
  const toggle = () => { panel.hidden = !panel.hidden; open.blur(); onToggle(!panel.hidden); };
  open.onclick = toggle;
  addEventListener('keydown', e => { if (e.code === 'F2' && !e.repeat) { e.preventDefault(); toggle(); } });
  document.head.append(el('style', { textContent: CSS }));
  document.body.append(open, panel);
  refresh();
  return { toggle, get open() { return !panel.hidden; } };
}
