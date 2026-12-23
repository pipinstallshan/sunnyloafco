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

  const RETURN_KEY = 'slSignupReturn';
  // Every newsletter form on the page, including ones already showing their
  // server-rendered "thanks" (those have no email field left).
  const signupForms = () =>
    [...document.forms].filter(
      (f) =>
        f.querySelector('input[name="form_type"]')?.value === 'customer' &&
        !f.querySelector('input[name="customer[password]"]')
    );

  // On wide screens the theme locks the page and scrolls inside .page-wrapper.
  const scroller = () => {
    const pw = document.querySelector('.page-wrapper');
    if (pw && /(auto|scroll)/.test(getComputedStyle(pw).overflowY) && pw.scrollHeight > pw.clientHeight) return pw;
    return document.scrollingElement || document.documentElement;
  };
  const scrollToCenter = (el) => {
    const box = scroller();
    const isPage = box === document.scrollingElement || box === document.documentElement;
    const top = isPage ? 0 : box.getBoundingClientRect().top;
    const r = el.getBoundingClientRect();
    const view = isPage ? window.innerHeight : box.clientHeight;
    // Instant, not the theme's smooth scroll: no flying past the whole page.
    box.scrollTo({ top: box.scrollTop + r.top - top - Math.max(0, (view - r.height) / 2), behavior: 'instant' });
    if (!isPage && (window.scrollX || window.scrollY)) window.scrollTo(0, 0);
  };

  // The locked page itself must never scroll (a #link jump or scrollIntoView
  // can still push it, leaving a blank strip or a blank screen). Put it back.
  window.addEventListener(
    'scroll',
    () => {
      if ((window.scrollX || window.scrollY) && scroller() !== (document.scrollingElement || document.documentElement)) {
        window.scrollTo(0, 0);
      }
    },
    { passive: true }
  );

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
        // Shopify wants its "not a robot" page. It refuses to be shown inside
        // another page, so the browser has to go there (re-submitting would
        // reuse a spent token). Remember where we were so the way back lands
        // on this form with its confirmation, not at the top of the page.
        const forms = signupForms();
        try {
          sessionStorage.setItem(
            RETURN_KEY,
            JSON.stringify({ path: location.pathname, index: forms.indexOf(form), t: Date.now() })
          );
        } catch (e) {}
        let next = url;
        try {
          const u = new URL(url);
          u.searchParams.set('return_path', location.pathname + location.search);
          next = u.toString();
        } catch (e) {}
        window.location.assign(next);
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

  // Back from a sign-up that left the page (Shopify's "not a robot" page, or a
  // plain submit when this script couldn't help). On wide screens the theme
  // scrolls inside .page-wrapper, so the browser's own #form jump does
  // nothing and the visitor would land at the top. Bring them back to the
  // form they used and show the confirmation there.
  const posted = location.search.includes('customer_posted=true');
  const hash = location.hash.slice(1);

  const restore = () => {
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(RETURN_KEY) || 'null');
      sessionStorage.removeItem(RETURN_KEY);
    } catch (e) {}
    const fresh = saved && saved.path === location.pathname && Date.now() - saved.t < 15 * 60 * 1000;

    const pop = document.getElementById('SlPopup');
    const popSuccess = pop?.dataset.state === 'success';
    if (!fresh && !posted && !popSuccess) return;

    const forms = signupForms();
    let form = fresh ? forms[saved.index] : null;
    if (!form && hash) {
      const el = document.getElementById(hash);
      form = el instanceof HTMLFormElement ? el : el?.closest?.('form') || null;
    }
    if (!form || form.id === 'SlPopupForm') return; // the corner card confirms itself

    // It was a page form: confirm it there, and keep the corner card out of the way.
    if (popSuccess && !pop.hidden) pop.querySelector('[data-sl-pop-close]')?.click();
    showSuccess(form);
    const scroll = () => scrollToCenter(form);
    scroll();
    // Images and sections above may still be settling and push it down.
    if (document.readyState !== 'complete') window.addEventListener('load', scroll, { once: true });
    setTimeout(scroll, 700);
  };

  // The page Shopify opens from the "Confirm my email" button. Its text is
  // fixed ("Thank you for subscribing to our mailing list") and never mentions
  // the code, so say what happens next. Shopify's unsubscribe link stays.
  const confirmedPage = () => {
    if (!location.pathname.endsWith('/account/subscribe')) return;
    const main = document.getElementById('MainContent');
    const thanks = [...(main?.querySelectorAll('p, div, h1, h2') || [])].find(
      (el) => !el.children.length && /thank you for subscribing/i.test(el.textContent)
    );
    if (!thanks) return;

    const add = (parent, tag, cls, text) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      el.textContent = text;
      parent.append(el);
      return el;
    };
    const panel = document.createElement('div');
    panel.className = 'sl-confirmed';
    add(panel, 'h1', 'sl-heading', "You're confirmed");
    add(panel, 'p', '', 'Your 5% off code is on its way in a separate email. It usually lands within a few minutes.');
    add(panel, 'p', 'sl-confirmed__hint', "Can't see it? Look in your spam or promotions folder for an email from Sunny Loaf Co.");
    add(panel, 'a', 'button', 'Shop while you wait').href = '/collections/all';

    main.querySelectorAll('h1').forEach((h) => { h.hidden = true; });
    thanks.hidden = true;
    main.prepend(panel);
    main.classList.add('sl-confirmed-page');
  };
  confirmedPage();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', restore);
  else restore();
})();
