import { esc, inputValue } from '../format';

const idFor = (path: string): string => 'f-' + path.replace(/\./g, '-');

export function kpi(label: string, value: string, sub = '', cls = ''): string {
  const v = value.replace(/ \/ mnd$/, ' <span class="u">/ mnd</span>');
  return `<div class="card kpi"><div class="l">${label}</div><div class="v num ${cls}">${v}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`;
}

export function pill(text: string, kind: '' | 'pos' | 'neg' | 'warn' = ''): string {
  return `<span class="pill ${kind}">${text}</span>`;
}

/** Tallfelt bundet til en sti i tilstanden. */
export function numInput(path: string, value: unknown, label: string, opts: { cls?: string; optional?: boolean; placeholder?: string } = {}): string {
  return `<input type="text" inputmode="decimal" autocomplete="off" id="${idFor(path)}" class="${opts.cls ?? ''}" aria-label="${esc(label)}" data-p="${path}"${opts.optional ? ' data-opt="1"' : ''} value="${esc(inputValue(value, path))}" placeholder="${esc(opts.placeholder ?? '0')}">`;
}

/** Tekstfelt bundet til en sti i tilstanden. */
export function textInput(path: string, value: unknown, label: string, cls = 'name'): string {
  return `<input type="text" autocomplete="off" id="${idFor(path)}" class="${cls}" aria-label="${esc(label)}" data-t="s" data-p="${path}" value="${esc(value)}">`;
}

export function monthInput(path: string, value: string, label: string): string {
  return `<input type="month" id="${idFor(path)}" aria-label="${esc(label)}" data-t="s" data-p="${path}" value="${esc(value)}">`;
}

/** Nedtrekksliste bundet til en tekstverdi i tilstanden. */
export function selectInput(path: string, value: string, options: [string, string][], label: string, cls = ''): string {
  return `<select id="${idFor(path)}" class="${cls}" aria-label="${esc(label)}" data-t="s" data-p="${path}">${options
    .map(([k, l]) => `<option value="${esc(k)}"${k === value ? ' selected' : ''}>${esc(l)}</option>`)
    .join('')}</select>`;
}

export function checkbox(path: string, checked: boolean, label: string): string {
  return `<label class="chk"><input type="checkbox" id="${idFor(path)}" data-p="${path}"${checked ? ' checked' : ''}> ${label}</label>`;
}

/** Rad med etikett til venstre og tallfelt til høyre. */
export function field(label: string, path: string, value: unknown, hint = '', unit = ''): string {
  return `<div class="field"><label for="${idFor(path)}">${label}${hint ? `<small>${hint}</small>` : ''}</label><span class="fin">${numInput(path, value, label)}${unit ? `<span class="unit">${unit}</span>` : ''}</span></div>`;
}

export function readField(label: string, value: string, hint = '', cls = ''): string {
  return `<div class="field"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><b class="num ${cls}">${value}</b></div>`;
}

export function removeButton(act: string, i: number, label: string, extra = ''): string {
  return `<button class="x" data-act="${act}" data-i="${i}"${extra} aria-label="${esc(label)}">×</button>`;
}

export function ghostButton(act: string, label: string, extra = ''): string {
  return `<p class="actions"><button class="ghost" data-act="${act}"${extra}>${label}</button></p>`;
}

/** Tabellcelle med etikett som brukes når tabellen vises som kort på mobil. */
export function td(label: string, content: string, cls = ''): string {
  return `<td data-label="${esc(label)}"${cls ? ` class="${cls}"` : ''}>${content}</td>`;
}

export function table(headers: string[], body: string, opts: { stack?: boolean } = {}): string {
  return `<div class="tw"><table${opts.stack ? ' class="cards"' : ''}><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function segmented(act: string, current: string, options: [string, string][], label: string): string {
  return `<div class="seg" role="group" aria-label="${esc(label)}">${options
    .map(([k, l]) => `<button data-act="${act}" data-k="${k}"${current === k ? ' class="on" aria-pressed="true"' : ''}>${l}</button>`)
    .join('')}</div>`;
}
