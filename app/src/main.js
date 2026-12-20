import Lenis from 'lenis';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import gsap from 'gsap';
import { createMultiAgentBuilder } from './agents.js';
import './style.css';

gsap.registerPlugin(ScrollTrigger);

// 1. Lenis smooth scrolling synced with ScrollTrigger
const lenis = new Lenis({
  duration: 1.1,
  smoothWheel: true,
});
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);

// 2. Smooth anchor nav links
document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
  anchor.addEventListener('click', (e) => {
    const target = anchor.getAttribute('href');
    if (target && target.length > 1) {
      const el = document.querySelector(target);
      if (el) {
        e.preventDefault();
        lenis.scrollTo(el);
      }
    }
  });
});

// 3. Project filter tabs & live search
const tabs = [...document.querySelectorAll('.tab-btn')];
const searchInput = document.getElementById('project-search');
const cards = [...document.querySelectorAll('.project-card, .mini-proj')];
let activeFilter = 'all';

function applyProjectFilters() {
  const q = (searchInput?.value || '').trim().toLowerCase();
  cards.forEach((card) => {
    const cats = (card.dataset.category || '').split(/\s+/);
    const hay = `${card.textContent} ${card.dataset.keywords || ''}`.toLowerCase();
    const matchCat = activeFilter === 'all' || cats.includes(activeFilter);
    const matchQ = !q || hay.includes(q);
    card.classList.toggle('hidden', !(matchCat && matchQ));
  });
  ScrollTrigger.refresh();
}

tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    tabs.forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    activeFilter = tab.dataset.filter || 'all';
    applyProjectFilters();
  });
});
searchInput?.addEventListener('input', applyProjectFilters);

// 4. "From draft. To live." interactive slider
const stage = document.getElementById('dl-stage');
const draftPane = document.getElementById('dl-draft');
const divider = document.getElementById('dl-divider');

function setSliderPct(pct) {
  const clamped = Math.max(4, Math.min(96, pct));
  if (draftPane) draftPane.style.clipPath = `inset(0 ${100 - clamped}% 0 0)`;
  if (divider) {
    divider.style.left = `${clamped}%`;
    divider.setAttribute('aria-valuenow', String(Math.round(clamped)));
  }
}

if (stage && divider) {
  let dragging = false;
  const updateFromClientX = (clientX) => {
    const rect = stage.getBoundingClientRect();
    setSliderPct(((clientX - rect.left) / rect.width) * 100);
  };
  divider.addEventListener('pointerdown', (e) => {
    dragging = true;
    divider.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (dragging) updateFromClientX(e.clientX);
  });
  window.addEventListener('pointerup', () => {
    dragging = false;
  });
  stage.addEventListener('click', (e) => updateFromClientX(e.clientX));
  divider.addEventListener('keydown', (e) => {
    const cur = parseFloat(divider.getAttribute('aria-valuenow') || '50');
    if (e.key === 'ArrowLeft') setSliderPct(cur - 5);
    if (e.key === 'ArrowRight') setSliderPct(cur + 5);
  });
}

// 5. Expandable Journey accordion
document.querySelectorAll('.j-trigger').forEach((btn) => {
  btn.addEventListener('click', () => {
    const item = btn.closest('.journey-item');
    if (!item) return;
    const isOpen = item.classList.toggle('open');
    btn.setAttribute('aria-expanded', String(isOpen));
    ScrollTrigger.refresh();
  });
});

// 6. Start Multi-Agent Live Construction + Film Mode controls
const builder = createMultiAgentBuilder({ lenis, setSliderPct });

document.getElementById('ab-replay')?.addEventListener('click', () => builder.replay());
document.getElementById('replay-card-btn')?.addEventListener('click', () => builder.replay());
const filmBtn = document.getElementById('film-toggle-btn');
const syncFilmBtn = () => {
  if (filmBtn) filmBtn.textContent = builder.isFilm() ? 'Stop film (F)' : 'Film mode (F)';
};
syncFilmBtn();
filmBtn?.addEventListener('click', () => {
  builder.toggleFilm();
  syncFilmBtn();
});

window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 'f' || e.key === 'F') {
    builder.toggleFilm();
    syncFilmBtn();
  }
});
