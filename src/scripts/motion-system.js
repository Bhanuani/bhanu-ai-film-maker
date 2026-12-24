/* ==========================================================================
   CINEMOTION STUDIO — Independent Motion & Navigation Controller
   Provides:
   1. Shared IntersectionObserver scroll reveals + staggered vault cards
   2. Passive header scrolled-state detection (threshold: 40px)
   3. Architectural flash-dissolve view transition (#landing <-> #studio)
   4. Browser Back / Forward / direct-hash / scroll restoration support
   5. Strict prefers-reduced-motion compliance
   ========================================================================== */

(() => {
  'use strict';

  const REDUCED_MOTION_QUERY = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  const isReducedMotion = () => !!REDUCED_MOTION_QUERY.matches;
  const SCROLL_THRESHOLD = 40;
  const FLASH_IN_MS = 300;
  const FLASH_HOLD_MS = 80;
  const FLASH_OUT_MS = 550;

  let isTransitioning = false;
  let savedLandingScrollY = 0;
  let savedStudioScrollY = 0;

  function ensureFlashOverlay() {
    let el = document.getElementById('cmViewFlash');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cmViewFlash';
      el.className = 'cm-view-flash';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    return el;
  }

  function runViewFlashTransition(swapFn) {
    if (isReducedMotion() || isTransitioning) {
      swapFn();
      return;
    }
    isTransitioning = true;
    const flash = ensureFlashOverlay();
    flash.classList.remove('is-exiting');
    // Force layout flush so the entering transition always fires cleanly
    void flash.offsetWidth;
    flash.classList.add('is-entering');

    window.setTimeout(() => {
      swapFn();
      window.setTimeout(() => {
        flash.classList.remove('is-entering');
        flash.classList.add('is-exiting');
        window.setTimeout(() => {
          flash.classList.remove('is-exiting');
          isTransitioning = false;
        }, FLASH_OUT_MS);
      }, FLASH_HOLD_MS);
    }, FLASH_IN_MS);
  }

  /* ---------- 1. Header Scroll-State Controller ---------- */
  function initHeaderScrollStates() {
    const landing = document.getElementById('cinemotionLanding');
    const landingNavShell = landing ? landing.querySelector('.lp-nav-shell') : null;
    const studioHeader = document.querySelector('body > header');

    if (landing && landingNavShell) {
      const syncLandingHeader = () => {
        landingNavShell.classList.toggle('cm-header-scrolled', landing.scrollTop > SCROLL_THRESHOLD);
      };
      landing.addEventListener('scroll', syncLandingHeader, { passive: true });
      syncLandingHeader();
    }

    if (studioHeader) {
      const syncStudioHeader = () => {
        studioHeader.classList.toggle('cm-header-scrolled', window.scrollY > SCROLL_THRESHOLD);
      };
      window.addEventListener('scroll', syncStudioHeader, { passive: true });
      syncStudioHeader();
    }
  }

  /* ---------- 2. Shared IntersectionObserver Scroll Reveals ---------- */
  function initScrollReveals() {
    const targets = document.querySelectorAll('.cm-reveal, .cm-reveal-left, .cm-reveal-scale');
    if (isReducedMotion() || !('IntersectionObserver' in window)) {
      targets.forEach((el) => el.classList.add('is-visible'));
      return null;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -36px 0px' }
    );

    targets.forEach((el) => observer.observe(el));
    return observer;
  }

  function observeVaultCards(observer) {
    const grid = document.getElementById('movementsGrid');
    if (!grid) return;

    const tagCards = () => {
      const cards = grid.querySelectorAll('.movement-card:not([data-cm-observed])');
      cards.forEach((card, idx) => {
        card.setAttribute('data-cm-observed', '1');
        if (isReducedMotion() || !observer) {
          card.classList.add('is-visible');
          return;
        }
        // Only stagger above/near-fold batch gently so long grids stay snappy
        const delay = Math.min(idx % 6, 5) * 45;
        card.style.setProperty('--cm-reveal-delay', `${delay}ms`);
        card.classList.add('cm-reveal');
        observer.observe(card);
      });
    };

    tagCards();
    if ('MutationObserver' in window) {
      const mo = new MutationObserver(() => tagCards());
      mo.observe(grid, { childList: true });
    }
  }

  /* ---------- 3. Navigation, Hash Routing & Scroll Restoration ---------- */
  function applyViewState(view, options = {}) {
    const landing = document.getElementById('cinemotionLanding');
    if (!landing) return;
    const { updateHash = false, pushHistory = false } = options;

    if (view === 'studio') {
      savedLandingScrollY = landing.scrollTop;
      landing.classList.add('is-hidden');
      landing.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('cinemotion-landing-active');
      const gate = document.getElementById('authGateModal');
      if (gate && !window.__cinemotionAuthStateResolved) {
        gate.style.display = 'flex';
      }
      requestAnimationFrame(() => {
        window.scrollTo({ top: savedStudioScrollY || 0, behavior: 'auto' });
      });
      if (updateHash && window.location.hash !== '#studio') {
        const fn = pushHistory ? 'pushState' : 'replaceState';
        history[fn]({ cmView: 'studio' }, '', '#studio');
      }
    } else {
      savedStudioScrollY = window.scrollY;
      landing.classList.remove('is-hidden');
      landing.setAttribute('aria-hidden', 'false');
      document.body.classList.add('cinemotion-landing-active');
      requestAnimationFrame(() => {
        landing.scrollTop = savedLandingScrollY || 0;
      });
      if (updateHash && window.location.hash !== '#landing' && window.location.hash !== '') {
        const fn = pushHistory ? 'pushState' : 'replaceState';
        history[fn]({ cmView: 'landing' }, '', '#landing');
      }
    }
  }

  function initViewTransitions() {
    const landing = document.getElementById('cinemotionLanding');
    if (!landing) return;

    // Respect direct URL access (#studio opens straight into the app)
    if (window.location.hash === '#studio') {
      applyViewState('studio', { updateHash: false });
    }

    // Intercept [data-enter-cinemotion] with the architectural flash transition
    landing.querySelectorAll('[data-enter-cinemotion]').forEach((control) => {
      control.addEventListener(
        'click',
        (event) => {
          event.preventDefault();
          event.stopImmediatePropagation();
          runViewFlashTransition(() => {
            applyViewState('studio', { updateHash: true, pushHistory: true });
          });
        },
        true
      );
    });

    // Preserve external programmatic entry hook used by auth callbacks
    const origEnter = window.cinemotionLandingEnter;
    window.cinemotionLandingEnter = () => {
      if (typeof origEnter === 'function') {
        runViewFlashTransition(() => applyViewState('studio', { updateHash: true, pushHistory: false }));
      } else {
        applyViewState('studio', { updateHash: true, pushHistory: false });
      }
    };

    // Browser Back / Forward navigation
    window.addEventListener('popstate', () => {
      const targetView = window.location.hash === '#studio' ? 'studio' : 'landing';
      runViewFlashTransition(() => applyViewState(targetView, { updateHash: false }));
    });
  }

  /* ---------- 4. Keyboard Escape Support for Mobile Drawer ---------- */
  function initKeyboardA11y() {
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      const mobileMenu = document.getElementById('landingMobileMenu');
      const openBtn = document.getElementById('landingMenuOpen');
      if (mobileMenu && mobileMenu.classList.contains('open')) {
        mobileMenu.classList.remove('open');
        mobileMenu.setAttribute('aria-hidden', 'true');
        openBtn?.setAttribute('aria-expanded', 'false');
        openBtn?.focus();
      }
    });
  }

  function boot() {
    initHeaderScrollStates();
    const observer = initScrollReveals();
    observeVaultCards(observer);
    initViewTransitions();
    initKeyboardA11y();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
