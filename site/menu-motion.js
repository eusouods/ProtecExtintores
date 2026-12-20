(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const animations = new WeakMap();
  const effects = window.protecMotionFX;
  if (effects && window.CSS?.supports('transition-timing-function', effects.spring)) {
    document.documentElement.style.setProperty('--panel-glide', effects.spring);
  }

  // Only measure the selected row on navigation or when the rail actually resizes.
  // One persistent surface lets the browser retarget an interrupted slide.
  const rails = new WeakMap();
  function alignRail(nav, slide) {
    const selected = nav.querySelector('button[aria-current="page"]');
    const marker = rails.get(nav);
    if (!selected?.offsetWidth || !marker) {
      nav.removeAttribute('data-rail-ready');
      return;
    }
    marker.style.transitionDuration = slide && nav.hasAttribute('data-rail-ready') ? '' : '0s';
    marker.style.width = selected.offsetWidth + 'px';
    marker.style.height = selected.offsetHeight + 'px';
    marker.style.transform = `translate(${selected.offsetLeft}px,${selected.offsetTop}px)`;
    nav.setAttribute('data-rail-ready', '');
  }
  const sizes = window.ResizeObserver && new ResizeObserver(entries => {
    for (const {target} of entries) alignRail(target, false);
  });
  window.protecMotion = Object.freeze({
    highlight(nav) {
      if (!nav || !sizes) return;
      if (!rails.has(nav)) {
        const marker = document.createElement('i');
        marker.className = 'panel-nav-marker';
        marker.setAttribute('aria-hidden', 'true');
        nav.prepend(marker);
        rails.set(nav, marker);
        sizes.observe(nav);
      }
      alignRail(nav, true);
    },
    release(nav) {
      if (nav) sizes?.unobserve(nav);
    },
    transition(element, { axis = 'Y', direction = 1, duration = 285, delay = 0 } = {}) {
      if (!element) return;
      if (effects) return effects.enter(element, { axis, direction, duration, delay });
      animations.get(element)?.cancel();
      if (reducedMotion.matches || !element.animate) return;
      const animation = element.animate([
        { opacity: .78, transform: `translate${axis}(${direction * 10}px)` },
        { opacity: 1, transform: 'none' }
      ], { duration, delay, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' });
      animations.set(element, animation);
    },
    enterView(root) {
      if (!root || reducedMotion.matches) return;
      const groups = '.protec-overview, .inventory-page, .protec-overview-metrics, .protec-overview-columns, .protec-services-compact, .protec-overview-orders, .record-finance-layout, .record-alerts, [data-report-results], .record-report-summary, #opsTeamSummary, .workspace-metrics';
      const sections = [];
      function collect(parent) {
        for (const child of parent.children) {
          if (sections.length === 8) return;
          if (!child.getClientRects().length || child.getBoundingClientRect().top > innerHeight + 80) continue;
          if (child.matches(groups)) collect(child);
          else sections.push(child);
        }
      }
      collect(root);
      sections.forEach((section, index) => this.transition(section, { duration: 400, delay: Math.min(index * 42, 336) }));
    },
    countUp(element, from, to, format) {
      const text = element?.firstChild;
      if (!text || reducedMotion.matches || from === to || !Number.isFinite(to)) return;
      if (effects) return effects.count(element, from, to, format);
      const start = performance.now();
      function draw(value) {
        element.dataset.currentValue = value;
        text.data = format(value);
      }
      function frame(now) {
        if (!element.isConnected) return;
        const progress = reducedMotion.matches ? 1 : Math.min(1, Math.max(0, (now - start) / 740));
        const ease = 1 - (1 - progress) ** 3;
        draw(Math.round(from + (to - from) * ease));
        if (progress < 1) requestAnimationFrame(frame);
      }
      draw(from);
      requestAnimationFrame(frame);
    },
    dismiss() {
      const backdrop = document.querySelector('#modalRoot > .modal-back');
      const modal = backdrop?.querySelector('.modal');
      if (modal?.dataset.saving === 'true') return;
      if (!modal || reducedMotion.matches || !modal.animate) return window.closeModal();
      if (backdrop.dataset.closing) return;
      backdrop.dataset.closing = 'true';
      backdrop.animate([{opacity: 1}, {opacity: 0}], {duration: 205, fill: 'forwards'});
      const animation = modal.animate([
        { opacity: 1, transform: getComputedStyle(modal).transform },
        { opacity: 0, transform: 'translateY(12px) scale(.98)' }
      ], { duration: 205, easing: 'cubic-bezier(.4,0,.7,.3)', fill: 'forwards' });
      const finish = () => { if (document.querySelector('#modalRoot > .modal-back') === backdrop) window.closeModal(); };
      animation.finished.then(finish, finish);
    }
  });

  window.bindProtecMenuMotion = sheet => {
    let closing = false;

    function close(afterClose) {
      if (!sheet.isConnected || closing) return;
      if (!sheet.open) {
        afterClose?.();
        return;
      }
      if (reducedMotion.matches || typeof sheet.getAnimations !== 'function') {
        sheet.close();
        afterClose?.();
        return;
      }

      closing = true;
      const transform = getComputedStyle(sheet).transform;
      sheet.style.setProperty('--protec-sheet-exit-from', transform);
      sheet.style.setProperty('--protec-backdrop-exit-from', getComputedStyle(sheet, '::backdrop').opacity);
      sheet.dataset.sheetClosing = '';
      const animation = sheet.getAnimations().find(item => item.animationName === 'protec-more-exit');
      const finish = () => {
        if (!closing) return;
        closing = false;
        const proceed = sheet.open && sheet.isConnected;
        if (sheet.open) sheet.close();
        delete sheet.dataset.sheetClosing;
        sheet.style.removeProperty('--protec-sheet-exit-from');
        sheet.style.removeProperty('--protec-backdrop-exit-from');
        if (proceed) afterClose?.();
      };
      if (!animation) {
        finish();
        return;
      }
      animation.finished.then(finish, finish);
    }

    sheet.addEventListener('cancel', event => {
      event.preventDefault();
      close();
    });
    sheet.addEventListener('submit', event => {
      if (event.target.method !== 'dialog') return;
      event.preventDefault();
      close();
    });
    sheet.addEventListener('click', event => {
      if (event.target !== sheet) return;
      const { left, right, top, bottom } = sheet.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
    });
    return close;
  };
})();
