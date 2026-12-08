/**
 * Instantly update the product price (and compare-at) when a variant option
 * changes, using the JSON in #sl-variant-prices. The theme still fetches the
 * section afterwards and reconciles; we re-apply if morph briefly rolls back.
 * Also keeps the Color legend in sync with the selected swatch name.
 */
(function () {
  const PRICE_SEL =
    'product-price[data-product-id] [ref="priceContainer"] .price bdi, .sticky-add-to-cart__price [ref="priceContainer"] .price bdi, product-price[data-product-id] .price bdi, .sticky-add-to-cart__price .price bdi';
  const COMPARE_SEL =
    'product-price[data-product-id] .compare-at-price bdi, .sticky-add-to-cart__price .compare-at-price bdi';

  function loadVariants() {
    const el = document.getElementById('sl-variant-prices');
    if (!el) return [];
    try {
      return JSON.parse(el.textContent);
    } catch (e) {
      return [];
    }
  }

  function selectedOptions(root) {
    const opts = {};
    root.querySelectorAll('input:checked').forEach((input) => {
      const name = input.dataset.optionName || (input.name || '').split('-')[0];
      if (name) opts[name] = input.value;
    });
    return opts;
  }

  function findVariant(variants, opts) {
    const values = Object.values(opts);
    if (!values.length) return null;
    return (
      variants.find((v) => {
        const o = v.options || [];
        return values.every((val) => o.indexOf(val) !== -1);
      }) || null
    );
  }

  function setText(nodes, text) {
    nodes.forEach((n) => {
      if (n && n.textContent !== text) n.textContent = text;
    });
  }

  let expectedPrice = null;
  let expectedCompare = null;

  function applyPrice(variant) {
    if (!variant || !variant.price) return;
    expectedPrice = variant.price;
    expectedCompare = variant.compare_at || null;
    setText(document.querySelectorAll(PRICE_SEL), variant.price);
    const compareNodes = document.querySelectorAll(COMPARE_SEL);
    if (expectedCompare) setText(compareNodes, expectedCompare);
  }

  function updateFromPicker(picker) {
    const variants = loadVariants();
    if (!variants.length) return;
    const opts = selectedOptions(picker);
    const variant = findVariant(variants, opts);
    if (variant) applyPrice(variant);
    updateColorLegend(picker, opts);
  }

  function updateColorLegend(picker, opts) {
    picker.querySelectorAll('fieldset.variant-option').forEach((fs) => {
      const isColor = fs.querySelector('input[value="Gray"]') && fs.querySelector('input[value="Black"]');
      if (!isColor) return;
      const legend = fs.querySelector('legend');
      if (!legend) return;
      let span = legend.querySelector('.variant-option__swatch-value');
      if (!span) {
        span = document.createElement('span');
        span.className = 'variant-option__swatch-value';
        legend.appendChild(span);
      }
      const color = opts.Color || (fs.querySelector('input:checked') || {}).value || '';
      if (color && span.textContent !== color) span.textContent = color;
    });
  }

  function onChange(event) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const picker = input.closest('variant-picker');
    if (!picker) return;
    updateFromPicker(picker);
  }

  document.addEventListener('change', onChange, true);

  const observer = new MutationObserver(() => {
    if (expectedPrice) {
      document.querySelectorAll(PRICE_SEL).forEach((n) => {
        if (n.textContent !== expectedPrice) n.textContent = expectedPrice;
      });
      if (expectedCompare) {
        document.querySelectorAll(COMPARE_SEL).forEach((n) => {
          if (n.textContent !== expectedCompare) n.textContent = expectedCompare;
        });
      }
    }
    refreshLegends();
  });

  function refreshLegends() {
    document.querySelectorAll('variant-picker').forEach((picker) => {
      updateColorLegend(picker, selectedOptions(picker));
    });
  }

  function watchPrices() {
    document.querySelectorAll('product-price, .sticky-add-to-cart__price, variant-picker').forEach((el) => {
      observer.observe(el, { subtree: true, childList: true, characterData: true });
    });
  }

  function init() {
    document.querySelectorAll('variant-picker').forEach((picker) => {
      updateColorLegend(picker, selectedOptions(picker));
    });
    watchPrices();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
