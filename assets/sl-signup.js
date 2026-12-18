/*
 * Email sign-up without a page reload.
 *
 * Shopify's customer (newsletter) form is a plain HTML form: submitting it
 * reloads the page at ?customer_posted=true#form-id. This catches the submit
 * of every sign-up form on the page (the corner card, the home section and the
 * footer), posts it in the background and shows the result in place.
 *
 * Shopify's hCaptcha bot check stays in charge: it stops the first submit,
 * gets a token, then calls form.submit(); that call is caught here and sent in
 * the background with the token. If Shopify still wants a visible captcha it
 * answers with /challenge, and the browser goes there just like a normal
 * submit would.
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

  const TOKEN_FIELDS = ['h-captcha-response', 'g-recaptcha-response', 'recaptcha-v3-token'];
  const nativeSubmit = HTMLFormElement.prototype.submit;

  const send = async (form) => {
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

      if (res.ok && url.includes('customer_posted=true')) {
        showSuccess(form);
        return;
      }
      if (url.includes('/challenge')) {
        // Shopify wants a visible captcha. Go to its challenge page, exactly
        // where a normal submit would have landed; Shopify finishes the
        // sign-up from there. (Re-submitting would reuse a spent token.)
        window.location.assign(url);
        return;
      }
      showError(form, res.status === 400 || res.status === 403 || res.status === 429 ? MSG.network : MSG.error);
    } catch (e) {
      showError(form, MSG.network);
    } finally {
      // Captcha tokens are single use: clear them so a retry gets a fresh one.
      for (const name of TOKEN_FIELDS) {
        const field = form.elements[name];
        if (field && 'value' in field) field.value = '';
      }
      delete form.dataset.slBusy;
      form.removeAttribute('aria-busy');
      button?.removeAttribute('disabled');
    }
  };

  // Plain submit (no bot check on this form, or the check already passed).
  // If Shopify's hCaptcha has stopped the submit to fetch a token, step aside:
  // it calls form.submit() once it has the token, which is caught below.
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!isSignupForm(form) || form.dataset.slNative === '1') return;
    if (!window.fetch || !window.FormData) return;
    if (event.defaultPrevented) return;
    event.preventDefault();
    send(form);
  });

  // hCaptcha (and Shopify's form script) finish with form.submit(), which
  // would reload the page. For sign-up forms, send it in the background with
  // the token it just added instead.
  HTMLFormElement.prototype.submit = function () {
    if (isSignupForm(this) && this.dataset.slNative !== '1' && window.fetch && window.FormData) {
      send(this);
      return;
    }
    return nativeSubmit.call(this);
  };
})();
