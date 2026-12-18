/*
 * Email sign-up without a page reload.
 *
 * Shopify's customer (newsletter) form is a plain HTML form: submitting it
 * reloads the page at ?customer_posted=true#form-id. This catches the submit
 * of every sign-up form on the page (the corner card, the home section and the
 * footer), posts it in the background and shows the result in place.
 *
 * If Shopify answers with its bot check (/challenge), the form is submitted the
 * normal way instead, so a sign-up is never lost.
 *
 * Messages come from the data attributes on the script tag
 * (Theme settings > Email sign-up offer), or from data-sl-success on a form.
 */
(() => {
  const script = document.currentScript;
  const MSG = {
    successHeading: script?.dataset.successHeading || 'Check your inbox',
    success:
      script?.dataset.success ||
      "We've sent you a quick email to confirm it's really you. Tap the link inside and your code will follow.",
    error: script?.dataset.error || 'Please check your email address and try again.',
    network: "Something went wrong on our side. Please try again in a moment.",
  };

  const isSignupForm = (form) =>
    form instanceof HTMLFormElement &&
    form.querySelector('input[name="form_type"]')?.value === 'customer' &&
    form.querySelector('input[name="contact[email]"]') &&
    !form.querySelector('input[name="customer[password]"]');

  const messageEl = (form) => {
    let el = form.querySelector('[data-sl-signup-msg]');
    if (!el) {
      el = document.createElement('p');
      el.className = 'sl-form-message';
      el.setAttribute('data-sl-signup-msg', '');
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      form.append(el);
    }
    return el;
  };

  const showError = (form, text) => {
    const input = form.querySelector('input[name="contact[email]"]');
    input?.setAttribute('aria-invalid', 'true');
    const el = messageEl(form);
    el.classList.add('sl-form-message--error');
    el.textContent = text;
    input?.focus();
  };

  const showSuccess = (form) => {
    form.dispatchEvent(new CustomEvent('sl:signup-success', { bubbles: true }));
    // The corner card swaps itself to its own success state (sl-signup-popup).
    if (form.id === 'SlPopupForm') return;

    const box = document.createElement('div');
    box.className = 'sl-signup-done';
    box.setAttribute('role', 'status');
    box.setAttribute('tabindex', '-1');
    const strong = document.createElement('strong');
    strong.textContent = MSG.successHeading;
    const p = document.createElement('span');
    p.textContent = form.dataset.slSuccess || MSG.success;
    box.append(strong, p);
    form.replaceChildren(box);
    box.focus({ preventScroll: true });
  };

  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (!isSignupForm(form) || form.dataset.slNative === '1') return;
    if (!window.fetch || !window.FormData) return;

    event.preventDefault();
    if (form.dataset.slBusy === '1') return;

    const button = form.querySelector('[type="submit"], button:not([type])');
    const input = form.querySelector('input[name="contact[email]"]');
    form.dataset.slBusy = '1';
    form.setAttribute('aria-busy', 'true');
    button?.setAttribute('disabled', '');
    input?.removeAttribute('aria-invalid');
    const old = form.querySelector('[data-sl-signup-msg]');
    if (old) old.textContent = '';

    try {
      const res = await fetch(form.getAttribute('action') || '/contact', {
        method: 'POST',
        body: new FormData(form),
        credentials: 'same-origin',
        headers: { Accept: 'text/html' },
      });
      const url = res.url || '';

      if (url.includes('/challenge')) {
        // Shopify wants a bot check: hand over to the normal submit.
        form.dataset.slNative = '1';
        HTMLFormElement.prototype.submit.call(form);
        return;
      }
      if (res.ok && url.includes('customer_posted=true')) {
        showSuccess(form);
        return;
      }
      showError(form, MSG.error);
    } catch (e) {
      showError(form, MSG.network);
    } finally {
      delete form.dataset.slBusy;
      form.removeAttribute('aria-busy');
      button?.removeAttribute('disabled');
    }
  });
})();
