/* Sunny Loaf: backstop for the "limit 2 per customer" rule on discounted products.
   The quantity inputs already stop at 2 (see snippets/quantity-selector.liquid). This catches
   other ways of adding, such as quick add on cards or an old cart. After any cart change it
   trims a limited product back to 2 in total. Limited = tag "limit-2" or any variant on sale. */
(function () {
  var LIMIT = 2;
  var TAG = 'limit-2';
  var origFetch = window.fetch.bind(window);
  var cache = {};
  var busy = false;

  function isLimited(handle) {
    if (!cache[handle]) {
      cache[handle] = origFetch('/products/' + encodeURIComponent(handle) + '.js')
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (p) {
          if (!p) return false;
          var tags = (p.tags || []).map(function (t) { return String(t).toLowerCase(); });
          if (tags.indexOf(TAG) !== -1) return true;
          return (p.variants || []).some(function (v) { return v.compare_at_price && v.compare_at_price > v.price; });
        })
        .catch(function () { return false; });
    }
    return cache[handle];
  }

  async function enforce() {
    if (busy) return;
    busy = true;
    try {
      var cart = await origFetch('/cart.js', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); });
      var byProduct = {};
      cart.items.forEach(function (it) { (byProduct[it.product_id] = byProduct[it.product_id] || []).push(it); });
      var updates = {};
      var changed = false;
      for (var pid in byProduct) {
        var lines = byProduct[pid];
        var total = lines.reduce(function (n, l) { return n + l.quantity; }, 0);
        if (total <= LIMIT || !(await isLimited(lines[0].handle))) continue;
        var left = LIMIT;
        lines.forEach(function (l) {
          var keep = Math.min(l.quantity, left);
          left -= keep;
          if (keep !== l.quantity) { updates[l.key] = keep; changed = true; }
        });
      }
      if (changed) {
        await origFetch('/cart/update.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ updates: updates })
        });
        try { sessionStorage.setItem('sl-qty-limit-msg', '1'); } catch (e) {}
        window.location.reload();
      }
    } catch (e) {
      /* never block the shopper */
    } finally {
      busy = false;
    }
  }

  window.fetch = function (input) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var p = origFetch.apply(null, arguments);
    if (/\/cart\/(add|change|update)(\.js)?(\?|$)/.test(url)) {
      p.then(function () { setTimeout(enforce, 150); }, function () {});
    }
    return p;
  };

  function showMessage() {
    try {
      if (!sessionStorage.getItem('sl-qty-limit-msg')) return;
      sessionStorage.removeItem('sl-qty-limit-msg');
    } catch (e) { return; }
    var el = document.createElement('div');
    el.setAttribute('role', 'status');
    el.textContent = 'This item is limited to ' + LIMIT + ' per customer, so we adjusted your cart.';
    el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;max-width:90vw;' +
      'padding:12px 18px;border-radius:8px;background:#2a231c;color:#f8f1e3;font-size:14px;line-height:1.4;' +
      'box-shadow:0 4px 16px rgb(42 35 28 / 0.25)';
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 6000);
  }

  function init() { showMessage(); enforce(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
