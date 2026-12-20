import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const CURSOR_COLORS = [
  '#FFA94D', '#3BD9EC', '#A98BFF', '#FF7EB3',
  '#5EE6B0', '#FFD43B', '#FF8A80', '#7AA8FF',
];

function arrowSvg(color) {
  return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path d="M4 2.5L20 11.5L12.6 13.7L9.5 21L4 2.5Z" fill="${color}" stroke="#FFFFFF" stroke-width="1.7" stroke-linejoin="round"/>
  </svg>`;
}

function ibeamSvg() {
  return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path d="M8 4H16M12 4V20M8 20H16" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
}

export function createMultiAgentBuilder({ lenis, setSliderPct }) {
  const stage = document.getElementById('agent-stage');
  const cursorLayer = document.getElementById('agent-cursor-layer');
  const barDots = document.getElementById('ab-dots');
  const barAgents = document.getElementById('ab-agents');
  const barLayers = document.getElementById('ab-layers');
  const barFill = document.getElementById('ab-progress-fill');
  const barStatus = document.getElementById('ab-status');

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const allTargets = [...document.querySelectorAll('[data-build]')];

  if (reducedMotion) {
    allTargets.forEach((el) => el.classList.remove('build-hidden'));
    return {
      replay: () => {},
      toggleFilm: () => {},
      isFilm: () => false,
    };
  }

  let agents = [];
  let builtCount = 0;
  let activeBuilds = 0;
  let sliderSweeping = false;
  let heroDone = false;
  let merged = false;
  let filmMode = new URLSearchParams(window.location.search).has('film');
  let runId = 0;
  let triggers = [];
  let startedSections = new Set();

  function updateBar() {
    const total = allTargets.length;
    barAgents.textContent = `${agents.length} ${agents.length === 1 ? 'agent' : 'agents'}`;
    barLayers.textContent = `${builtCount} / ${total} layers`;
    barFill.style.width = `${total ? Math.round((builtCount / total) * 100) : 100}%`;
    if (merged) {
      barStatus.textContent = 'Live';
      barStatus.className = 'ab-status live';
    } else {
      barStatus.textContent = 'Building';
      barStatus.className = 'ab-status building';
    }
    barDots.innerHTML = agents
      .slice(0, 10)
      .map((a) => `<span style="background:${a.color}"></span>`)
      .join('');
  }

  function spawnAgent(color, x, y) {
    const el = document.createElement('div');
    el.className = 'agent-cursor';
    el.innerHTML = arrowSvg(color);

    const trail = document.createElement('div');
    trail.className = 'agent-trail';
    trail.innerHTML = arrowSvg(color);

    cursorLayer.appendChild(trail);
    cursorLayer.appendChild(el);

    const agent = {
      id: agents.length,
      color,
      el,
      trail,
      x,
      y,
      tx: x,
      ty: y,
      busy: false,
      ibeam: false,
      phase: Math.random() * Math.PI * 2,
      anchorRect: null,
    };
    setAgentPos(agent, x, y);
    agents.push(agent);
    return agent;
  }

  function setAgentPos(agent, x, y) {
    agent.x = x;
    agent.y = y;
    agent.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    agent.trail.style.transform = `translate3d(${x - 6}px, ${y - 6}px, 0)`;
  }

  function setAgentMode(agent, ibeam) {
    if (agent.ibeam === ibeam) return;
    agent.ibeam = ibeam;
    agent.el.innerHTML = ibeam ? ibeamSvg() : arrowSvg(agent.color);
    agent.trail.style.opacity = ibeam ? '0' : '0.38';
  }

  function pickNearestFree(x, y) {
    const free = agents.filter((a) => !a.busy);
    if (!free.length) return null;
    let best = free[0];
    let bestD = Math.hypot(best.x - x, best.y - y);
    for (let i = 1; i < free.length; i += 1) {
      const d = Math.hypot(free[i].x - x, free[i].y - y);
      if (d < bestD) {
        best = free[i];
        bestD = d;
      }
    }
    return best;
  }

  function moveAgent(agent, toX, toY, duration = 0.28) {
    return new Promise((resolve) => {
      gsap.to(agent, {
        x: toX,
        y: toY,
        duration,
        ease: 'power2.out',
        onUpdate: () => setAgentPos(agent, agent.x, agent.y),
        onComplete: resolve,
      });
    });
  }

  function wait(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function createSelectionBox(rect, isNumber = false) {
    const box = document.createElement('div');
    box.className = `sel-box${isNumber ? ' number-box' : ''}`;
    box.style.left = `${rect.left}px`;
    box.style.top = `${rect.top}px`;
    box.style.width = '8px';
    box.style.height = '8px';
    const badge = document.createElement('span');
    badge.className = 'sel-badge';
    badge.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)}`;
    box.appendChild(badge);
    stage.appendChild(box);
    return { box, badge };
  }

  async function typeElement(el, agent, myRun) {
    // Only type simple single-line or clean text elements without complex child tags
    const hasMarkup = el.children.length > 0;
    const fullText = el.textContent;
    if (hasMarkup || !fullText || fullText.length > 160) {
      el.classList.remove('build-hidden');
      gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.22 });
      return;
    }

    el.textContent = '';
    el.classList.remove('build-hidden');
    setAgentMode(agent, true);

    const stepMs = Math.max(10, Math.min(26, Math.round(320 / fullText.length)));
    const rect = el.getBoundingClientRect();
    for (let i = 1; i <= fullText.length; i += 1) {
      if (myRun !== runId) return;
      el.textContent = fullText.slice(0, i);
      const progress = i / fullText.length;
      setAgentPos(agent, rect.left + Math.min(rect.width, progress * rect.width), rect.top + Math.min(18, rect.height * 0.4));
      await wait(stepMs);
    }
    setAgentMode(agent, false);
  }

  async function countUpNumber(el, myRun) {
    const numSpan = el.querySelector('.stat-num');
    const target = parseFloat(el.dataset.target || '0');
    const decimals = parseInt(el.dataset.decimals || '0', 10);
    const suffix = el.dataset.suffix || '';
    el.classList.remove('build-hidden');
    if (!numSpan) return;

    const obj = { val: 0 };
    await new Promise((resolve) => {
      gsap.to(obj, {
        val: target,
        duration: 0.55,
        ease: 'power2.out',
        onUpdate: () => {
          if (myRun !== runId) return;
          numSpan.textContent = `${obj.val.toFixed(decimals)}${suffix}`;
        },
        onComplete: resolve,
      });
    });
  }

  async function wipePortfolioWord(el, agent, myRun) {
    const word = el.querySelector('.hero-word');
    el.classList.remove('build-hidden');
    if (!word) return;
    word.style.clipPath = 'inset(0 0 100% 0)';
    const rect = word.getBoundingClientRect();

    await new Promise((resolve) => {
      const state = { pct: 100 };
      gsap.to(state, {
        pct: 0,
        duration: 0.65,
        ease: 'power2.inOut',
        onUpdate: () => {
          if (myRun !== runId) return;
          word.style.clipPath = `inset(0 0 ${state.pct}% 0)`;
          const edgeY = rect.top + rect.height * (1 - state.pct / 100);
          setAgentPos(agent, rect.left + rect.width * (0.2 + (1 - state.pct / 100) * 0.6), edgeY);
        },
        onComplete: resolve,
      });
    });

    if (myRun !== runId) return;
    word.style.clipPath = 'none';
    word.classList.add('flicker-on');
    const spans = [...word.querySelectorAll('span')];
    [1, 4, 7].forEach((idx, k) => {
      if (spans[idx]) {
        setTimeout(() => spans[idx].classList.add('blink-once'), 220 + k * 140);
      }
    });
  }

  async function sweepDraftSlider(el, myRun) {
    el.classList.remove('build-hidden');
    sliderSweeping = true;
    const obj = { pct: 15 };
    await new Promise((resolve) => {
      gsap.to(obj, {
        pct: 85,
        duration: 0.9,
        ease: 'power1.inOut',
        onUpdate: () => {
          if (myRun === runId) setSliderPct(obj.pct);
        },
        onComplete: resolve,
      });
    });
    await new Promise((resolve) => {
      gsap.to(obj, {
        pct: 50,
        duration: 0.55,
        ease: 'power2.out',
        onUpdate: () => {
          if (myRun === runId) setSliderPct(obj.pct);
        },
        onComplete: resolve,
      });
    });
    sliderSweeping = false;
  }

  async function buildElement(el, myRun) {
    if (myRun !== runId || el.dataset.built === '1') return;
    el.dataset.built = '1';

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      el.classList.remove('build-hidden');
      builtCount += 1;
      updateBar();
      return;
    }

    const kind = el.dataset.build;
    const helperCount = parseInt(el.dataset.helpers || '0', 10);
    const mainAgent = pickNearestFree(rect.left, rect.top);
    const helpers = [];

    if (mainAgent) {
      mainAgent.busy = true;
      mainAgent.anchorRect = rect;
    }
    for (let h = 0; h < helperCount; h += 1) {
      const ha = pickNearestFree(rect.right, rect.bottom);
      if (ha) {
        ha.busy = true;
        ha.anchorRect = rect;
        helpers.push(ha);
      }
    }

    activeBuilds += 1;

    // Helpers fly to corners of larger pieces
    helpers.forEach((ha, idx) => {
      const cornerX = idx % 2 === 0 ? rect.right - 10 : rect.left + rect.width * 0.5;
      const cornerY = idx === 0 ? rect.top + 8 : rect.bottom - 10;
      moveAgent(ha, cornerX, cornerY, 0.25);
    });

    let sel = null;
    if (mainAgent) {
      await moveAgent(mainAgent, rect.left, rect.top, 0.22);
      if (myRun !== runId) return;

      sel = createSelectionBox(rect, kind === 'number');
      await new Promise((resolve) => {
        gsap.to(sel.box, {
          width: Math.max(12, rect.width),
          height: Math.max(12, rect.height),
          duration: 0.22,
          ease: 'power2.out',
          onUpdate: () => {
            if (myRun !== runId) return;
            const r = sel.box.getBoundingClientRect();
            setAgentPos(mainAgent, r.right - 2, r.bottom - 2);
            sel.badge.textContent = `${Math.round(r.width)} × ${Math.round(r.height)}`;
          },
          onComplete: resolve,
        });
      });
    }

    if (myRun !== runId) {
      sel?.box.remove();
      return;
    }

    if (kind === 'wipe' && mainAgent) {
      await wipePortfolioWord(el, mainAgent, myRun);
    } else if (kind === 'text' && mainAgent) {
      await typeElement(el, mainAgent, myRun);
    } else if (kind === 'number') {
      await countUpNumber(el, myRun);
    } else if (kind === 'slider') {
      await sweepDraftSlider(el, myRun);
    } else {
      el.classList.remove('build-hidden');
      gsap.fromTo(el, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out' });
    }

    if (sel) {
      gsap.to(sel.box, {
        opacity: 0,
        duration: 0.16,
        onComplete: () => sel.box.remove(),
      });
    }

    if (mainAgent) {
      mainAgent.busy = false;
      mainAgent.anchorRect = null;
      setAgentMode(mainAgent, false);
    }
    helpers.forEach((ha) => {
      ha.busy = false;
      ha.anchorRect = null;
    });

    activeBuilds = Math.max(0, activeBuilds - 1);
    builtCount += 1;
    updateBar();
    checkAllComplete(myRun);
  }

  function checkAllComplete(myRun) {
    if (myRun !== runId || merged || builtCount < allTargets.length) return;
    merged = true;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;

    agents.forEach((a, idx) => {
      a.busy = true;
      gsap.to(a, {
        x: cx,
        y: cy,
        duration: 0.65,
        ease: 'power3.inOut',
        onUpdate: () => setAgentPos(a, a.x, a.y),
        onComplete: () => {
          if (myRun !== runId) return;
          if (idx > 0) {
            a.el.remove();
            a.trail.remove();
          } else {
            a.color = '#FFFFFF';
            a.el.innerHTML = arrowSvg('#FFFFFF');
            a.trail.style.opacity = '0';
            agents = [a];
            updateBar();
          }
        },
      });
    });
  }

  async function buildSection(sectionEl, myRun) {
    const secName = sectionEl.dataset.section || sectionEl.id;
    if (startedSections.has(secName) || myRun !== runId) return;
    startedSections.add(secName);

    // Add 2 more cursors per new section after hero, up to 22
    if (secName !== 'hero' && agents.length < 22) {
      for (let k = 0; k < 2 && agents.length < 22; k += 1) {
        const col = CURSOR_COLORS[agents.length % CURSOR_COLORS.length];
        spawnAgent(col, Math.random() * window.innerWidth, window.innerHeight - 80);
      }
      updateBar();
    }

    const targets = [...sectionEl.querySelectorAll('[data-build]')];
    // Build container cards before inner children, in small concurrent waves
    const containers = targets.filter((t) => ['wipe', 'card', 'slider', 'picture'].includes(t.dataset.build));
    const leaves = targets.filter((t) => !containers.includes(t));

    // Hero wipe + portrait first
    for (const c of containers) {
      if (myRun !== runId) return;
      buildElement(c, myRun);
      await wait(110);
    }

    // Build leaf elements in lively overlapping batches of 4
    for (let i = 0; i < leaves.length; i += 4) {
      if (myRun !== runId) return;
      const chunk = leaves.slice(i, i + 4);
      await Promise.all(chunk.map((item, j) => wait(j * 45).then(() => buildElement(item, myRun))));
    }

    if (secName === 'hero') {
      heroDone = true;
    }
  }

  // Idle hover ticker keeps cursors alive near active/unbuilt work and moves with scroll
  let lastTick = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - lastTick) / 1000);
    lastTick = now;
    const t = now / 1000;

    if (!merged) {
      const nextUnbuilt = allTargets.find((el) => {
        if (el.dataset.built === '1') return false;
        const r = el.getBoundingClientRect();
        return r.bottom > 0 && r.top < window.innerHeight;
      });
      const fallbackRect = nextUnbuilt ? nextUnbuilt.getBoundingClientRect() : null;

      agents.forEach((a, idx) => {
        if (a.busy) return;
        const anchor = fallbackRect
          ? {
              x: Math.max(24, Math.min(window.innerWidth - 36, fallbackRect.left + (idx % 5) * 48)),
              y: Math.max(70, Math.min(window.innerHeight - 70, fallbackRect.top + (idx % 3) * 26)),
            }
          : {
              x: (window.innerWidth * ((idx * 17) % 90 + 5)) / 100,
              y: (window.innerHeight * ((idx * 23) % 75 + 12)) / 100,
            };
        const dx = anchor.x + Math.cos(t * 1.8 + a.phase) * 18 - a.x;
        const dy = anchor.y + Math.sin(t * 1.5 + a.phase) * 14 - a.y;
        setAgentPos(a, a.x + dx * Math.min(1, dt * 3.5), a.y + dy * Math.min(1, dt * 3.5));
      });
    }

    // ?film / F self-scroll mode
    if (filmMode && heroDone && !merged) {
      const speed = sliderSweeping ? 18 : activeBuilds > 0 ? 110 : 190;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const nextY = Math.min(maxScroll, window.scrollY + speed * dt);
      if (lenis) {
        lenis.scrollTo(nextY, { immediate: true });
      } else {
        window.scrollTo(0, nextY);
      }
      if (nextY >= maxScroll - 2) {
        // Trigger any remaining sections near bottom
        document.querySelectorAll('[data-section]').forEach((sec) => buildSection(sec, runId));
      }
    }

    requestAnimationFrame(tick);
  }

  function startBuild() {
    runId += 1;
    const myRun = runId;

    triggers.forEach((tr) => tr.kill());
    triggers = [];
    stage.innerHTML = '';
    cursorLayer.innerHTML = '';
    agents = [];
    builtCount = 0;
    activeBuilds = 0;
    sliderSweeping = false;
    heroDone = false;
    merged = false;
    startedSections = new Set();

    allTargets.forEach((el) => {
      delete el.dataset.built;
      el.classList.add('build-hidden');
    });

    // Spawn initial 18 chunky cursors
    for (let i = 0; i < 18; i += 1) {
      const col = CURSOR_COLORS[i % CURSOR_COLORS.length];
      spawnAgent(
        col,
        80 + (i % 6) * ((window.innerWidth - 160) / 5),
        110 + Math.floor(i / 6) * 150
      );
    }
    updateBar();

    // Header + Hero start right away
    const headerTargets = [...document.querySelectorAll('.site-header [data-build]')];
    headerTargets.forEach((el, idx) => setTimeout(() => buildElement(el, myRun), idx * 55));

    const heroEl = document.getElementById('hero');
    if (heroEl) buildSection(heroEl, myRun);

    // Clamped ScrollTriggers for every remaining section at 80% viewport height
    const sections = [...document.querySelectorAll('main [data-section]:not(#hero), footer[data-section]')];
    sections.forEach((sec) => {
      const st = ScrollTrigger.create({
        trigger: sec,
        start: () => `top ${Math.round(window.innerHeight * 0.8)}px`,
        once: true,
        onEnter: () => buildSection(sec, myRun),
      });
      triggers.push(st);
    });

    // Clamped bottom observer so footer always builds near bottom
    const bottomSt = ScrollTrigger.create({
      start: () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight - 80),
      once: true,
      onEnter: () => sections.forEach((sec) => buildSection(sec, myRun)),
    });
    triggers.push(bottomSt);
  }

  function applyFilmClass() {
    document.body.classList.toggle('film-mode', filmMode);
  }

  applyFilmClass();
  startBuild();
  requestAnimationFrame(tick);

  return {
    replay: () => {
      if (lenis) lenis.scrollTo(0, { immediate: true });
      else window.scrollTo(0, 0);
      setTimeout(startBuild, 80);
    },
    toggleFilm: () => {
      filmMode = !filmMode;
      applyFilmClass();
      return filmMode;
    },
    isFilm: () => filmMode,
  };
}
