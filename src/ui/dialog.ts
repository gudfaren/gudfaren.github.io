/**
 * Egen bekreftelsesdialog i stedet for window.confirm().
 *
 * confirm() vises ikke alltid i appen installert på iPhone (og i enkelte innebygde
 * nettleservisninger), og svarer da «nei» uten å spørre. Knapper som «Slett synkdata»
 * så da ut til ikke å gjøre noe. Denne dialogen virker likt overalt og ser ut som resten av appen.
 *
 * Den legges utenfor #root, så den ikke berøres når siden tegnes på nytt.
 */
import { esc } from '../format';

export interface AskOptions {
  title: string;
  body?: string;
  ok?: string;
  cancel?: string;
  /** Rød handlingsknapp for ting som sletter noe */
  danger?: boolean;
}

let open: Promise<boolean> | null = null;

export function ask(o: AskOptions): Promise<boolean> {
  if (open) return Promise.resolve(false);
  const prevFocus = document.activeElement as HTMLElement | null;
  const el = document.createElement('div');
  el.className = 'dlg-wrap';
  el.innerHTML = `<div class="dlg-back" data-dlg="no"></div>
<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t"${o.body ? ' aria-describedby="dlg-b"' : ''}>
  <h3 id="dlg-t">${esc(o.title)}</h3>
  ${o.body ? `<p id="dlg-b">${esc(o.body)}</p>` : ''}
  <div class="dlg-act">
    <button type="button" class="ghost" data-dlg="no">${esc(o.cancel ?? 'Avbryt')}</button>
    <button type="button" class="${o.danger ? 'danger-solid' : ''}" data-dlg="yes">${esc(o.ok ?? 'OK')}</button>
  </div>
</div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add('dlg-open');

  open = new Promise<boolean>((resolve) => {
    const done = (yes: boolean): void => {
      el.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey, true);
      el.remove();
      document.documentElement.classList.remove('dlg-open');
      open = null;
      prevFocus?.focus?.({ preventScroll: true });
      resolve(yes);
    };
    const onClick = (e: Event): void => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-dlg]');
      if (b) {
        e.stopPropagation();
        done(b.dataset.dlg === 'yes');
      }
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done(false);
      } else if (e.key === 'Tab') {
        // Holder tabulatoren inne i dialogen
        const btns = [...el.querySelectorAll<HTMLButtonElement>('button')];
        const i = btns.indexOf(document.activeElement as HTMLButtonElement);
        e.preventDefault();
        btns[(i + (e.shiftKey ? btns.length - 1 : 1)) % btns.length]?.focus();
      }
    };
    el.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey, true);
  });
  // Avbryt får fokus for slettehandlinger, så Enter ikke sletter ved et uhell
  el.querySelector<HTMLButtonElement>(o.danger ? '[data-dlg="no"].ghost' : '[data-dlg="yes"]')?.focus({ preventScroll: true });
  return open;
}
