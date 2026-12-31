/*
 * Tracker rail for /bug-bounty/.
 *
 * Four jobs, all progressive enhancement. With this file blocked the page is still a
 * complete document with a working list of anchor links.
 *
 *   1. Scroll-spy: highlight the rail entry for the section currently in view.
 *   2. Progress: a count and a bar, driven by whichever is further along, how far you
 *      have read or how many steps you have ticked.
 *   3. Tick marks: optional per-step "done", kept in this browser's localStorage only.
 *      Nothing is sent anywhere, and there is nothing to send it to.
 *   4. Find: filter the 100 tool cards by name, with the rail dimming the stages that
 *      have dropped out so the filter reads as a view of the same page, not a new one.
 */

const rail = document.querySelector('[data-bb-rail]');
if (rail) {
  const KEY = 'bb-progress-v1';
  const items = Array.from(rail.querySelectorAll('[data-bb-item]'));
  const byId = new Map(items.map((li) => [li.dataset.bbItem, li]));
  const order = items.map((li) => li.dataset.bbItem);
  const total = Number(rail.dataset.bbTotal) || order.length;

  const countEl = rail.querySelector('[data-bb-count]');
  const barEl = rail.querySelector('[data-bb-bar]');
  const resetEl = rail.querySelector('[data-bb-reset]');
  const hintEl = rail.querySelector('[data-bb-hint]');
  const doneEl = rail.querySelector('[data-bb-done]');

  /* ---- stored ticks ------------------------------------------------------ */

  let done = new Set();
  let storage = null;
  try {
    storage = window.localStorage;
    const raw = storage.getItem(KEY);
    if (raw) done = new Set(JSON.parse(raw).filter((id) => byId.has(id)));
  } catch (e) {
    /* Private window, or storage disabled. The rail still tracks position, it just
       cannot remember ticks between visits. Not worth telling the reader about. */
    storage = null;
  }

  const save = () => {
    if (!storage) return;
    try {
      storage.setItem(KEY, JSON.stringify(Array.from(done)));
    } catch (e) {
      /* Quota or a mid-session permission change. Ignore: the tick still shows. */
    }
  };

  /* ---- progress ---------------------------------------------------------- */

  /* Which step you are in right now, 1-based, and 0 while the header is still on screen
     above the first one. It follows the page in both directions.

     This used to be a high-water mark that only ever went up, and it was also added to
     the number of ticked steps. Two consequences, both wrong under a heading that says
     "Where you are": once you had scrolled to the foot of the page it read 29 / 29 for
     the rest of the visit, including back at the top, and the figure disagreed with the
     entry the rail was highlighting. */
  let position = 0;

  const paint = () => {
    if (countEl) countEl.textContent = `${position} / ${total}`;
    if (barEl) barEl.style.width = `${Math.round((position / total) * 100)}%`;
    /* Ticks are counted separately on purpose. Marking a step done is a claim about the
       work; the figure above is about where you are on the page. Adding them together
       produced a number that answered neither question. */
    if (doneEl) {
      doneEl.textContent = done.size ? `${done.size} ticked` : '';
      doneEl.hidden = done.size === 0;
    }
    if (resetEl) resetEl.hidden = done.size === 0;
  };

  /* ---- tick buttons ------------------------------------------------------ */

  if (storage) {
    if (hintEl) hintEl.hidden = false;
    items.forEach((li) => {
      const btn = li.querySelector('[data-bb-tick]');
      if (!btn) return;
      btn.hidden = false;
      const id = btn.dataset.bbTick;
      const sync = () => {
        const on = done.has(id);
        li.classList.toggle('is-done', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      };
      btn.addEventListener('click', () => {
        if (done.has(id)) done.delete(id);
        else done.add(id);
        sync();
        save();
        paint();
      });
      sync();
    });
  }

  if (resetEl) {
    resetEl.addEventListener('click', () => {
      done.clear();
      items.forEach((li) => {
        li.classList.remove('is-done');
        const btn = li.querySelector('[data-bb-tick]');
        if (btn) btn.setAttribute('aria-pressed', 'false');
      });
      save();
      paint();
    });
  }

  /* ---- scroll-spy -------------------------------------------------------- */

  const sections = order
    .map((id) => document.getElementById(id))
    .filter(Boolean)
    .reverse();

  const narrow = window.matchMedia('(max-width: 1023px)');
  const railScroll = rail.querySelector('.hx-bbrail__scroll');
  const revealItem = (li) => {
    const strip = narrow.matches;
    const container = strip ? li.parentElement : railScroll;
    const bounds = container.getBoundingClientRect();
    const item = li.getBoundingClientRect();
    if (strip) {
      if (item.left < bounds.left) container.scrollLeft += item.left - bounds.left;
      else if (item.right > bounds.right) container.scrollLeft += item.right - bounds.right;
    } else {
      if (item.top < bounds.top) container.scrollTop += item.top - bounds.top;
      else if (item.bottom > bounds.bottom) container.scrollTop += item.bottom - bounds.bottom;
    }
  };

  let current = null;
  const setCurrent = (id) => {
    if (id === current) return;
    if (current && byId.has(current)) byId.get(current).classList.remove('is-current');
    current = id;
    if (id && byId.has(id)) {
      const li = byId.get(id);
      li.classList.add('is-current');
      revealItem(li);
    }
    /* indexOf(null) is -1, so leaving the first section behind on the way back up puts
       this at 0, which is the honest answer while the header is on screen. */
    const idx = order.indexOf(id);
    if (idx + 1 !== position) {
      position = idx + 1;
      paint();
    }
  };

  if (sections.length) {
    let frame = 0;
    let offset = 0;
    const track = () => {
      frame = 0;
      const section = sections.find((el) =>
        !el.hidden && el.getBoundingClientRect().top <= offset + 1
      );
      setCurrent(section ? section.id : null);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(track);
    };
    const resize = () => {
      offset = parseFloat(getComputedStyle(sections[0]).scrollMarginTop);
      if (current) revealItem(byId.get(current));
      schedule();
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', resize);
    if ('ResizeObserver' in window) {
      new ResizeObserver(resize).observe(document.querySelector('.hx-bb__doc'));
    }
    resize();
  }

  paint();
}

/* ---- copy buttons on the commands ---------------------------------------- */

document.querySelectorAll('[data-bb-copy]').forEach((btn) => {
  if (!navigator.clipboard) return;
  btn.hidden = false;
  btn.addEventListener('click', async () => {
    const code = btn.parentElement && btn.parentElement.querySelector('code');
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.textContent.trim());
      const was = btn.textContent;
      btn.textContent = 'copied';
      btn.classList.add('is-copied');
      setTimeout(() => {
        btn.textContent = was;
        btn.classList.remove('is-copied');
      }, 1400);
    } catch (e) {
      btn.textContent = 'select it';
      /* Clipboard permission refused. Say so rather than failing silently. */
    }
  });
});

/* ---- find a tool by name -------------------------------------------------
 *
 * The box is pinned to the viewport, so it works from the top of the methodology as
 * well as from inside the toolkit. Two things happen on every keystroke:
 *
 *   - the tool cards filter in place, stages that lose every card hide, and their
 *     rail entries dim, so the page keeps its shape rather than collapsing into an
 *     unrecognisable list;
 *   - a short results list opens above the box. That list is the part that makes the
 *     search usable from the top of the page, where the cards being filtered are
 *     several thousand pixels away and nobody can see what just happened.
 *
 * Matching is a plain substring over name + kind + stage name + note, prepared in the
 * template. Deliberately not name-only, and not name-wins-over-note: "bucket" has to
 * find S3Scanner and "wordlist" has to find the whole wordlists stage, neither of which
 * works if a stray name match suppresses the rest. The count says how wide the net
 * caught, and the results list puts name matches at the top, so finding a tool you can
 * already name stays exact.
 */

const find = document.querySelector('[data-bb-find]');
const findInput = document.getElementById('bb-find');
if (find && findInput) {
  const cards = Array.from(document.querySelectorAll('[data-bb-tool]'));
  const stageEls = Array.from(document.querySelectorAll('.hx-bbstage'));
  const pipe = document.querySelector('.hx-bbpipe');
  const countEl = document.querySelector('[data-bb-find-count]');
  const emptyEl = document.querySelector('[data-bb-find-empty]');
  const clearEls = Array.from(document.querySelectorAll('[data-bb-find-clear]'));
  const clearBtn = find.querySelector('.hx-bbfind__clear');
  const keyHint = find.querySelector('[data-bb-find-key]');
  const resultsEl = find.querySelector('[data-bb-find-results]');
  const railItem = (slug) => document.querySelector(`[data-bb-item="${slug}"]`);
  const MAX_RESULTS = 7;

  find.hidden = false;

  /* Two homes, one element. On a wide screen the box belongs in the tracker rail: it is
     already sticky there, so the search is permanently on screen without covering a
     single line of what you are reading. Below 1024px the rail is a horizontal strip
     with no column to sit in, so the box goes back to the top of the reading column and
     sticks there instead. Moving the node keeps one input, one listener, one state. */
  const slot = document.querySelector('[data-bb-find-slot]');
  const column = find.parentElement;
  const wide = window.matchMedia('(min-width: 1024px)');
  const WIDE_HINT = 'Find a tool';
  const COLUMN_HINT = findInput.getAttribute('placeholder');
  const place = () => {
    if (!slot) return;
    if (wide.matches) {
      if (find.parentElement !== slot) slot.appendChild(find);
      find.classList.add('is-in-rail');
      /* The examples do not fit in a 15rem rail, and a truncated list of them reads
         as a bug rather than a hint. */
      findInput.setAttribute('placeholder', WIDE_HINT);
    } else {
      if (find.parentElement !== column) column.insertBefore(find, column.firstChild);
      find.classList.remove('is-in-rail');
      findInput.setAttribute('placeholder', COLUMN_HINT);
    }
  };
  place();
  wide.addEventListener('change', place);

  /* Take me to this card: scroll to it, then flash it, because landing mid-page with no
     indication of which of eight cards you asked for is disorienting. */
  let flashTimer = null;
  const goTo = (card) => {
    if (!card) return;
    resultsEl.hidden = true;
    findInput.setAttribute('aria-expanded', 'false');
    card.scrollIntoView({ block: 'start' });
    cards.forEach((c) => c.classList.remove('is-found'));
    card.classList.add('is-found');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => card.classList.remove('is-found'), 1800);
  };

  let shown = [];     // the cards currently listed, in list order
  let active = -1;    // index into shown, for arrow-key navigation

  const paintActive = () => {
    if (!resultsEl) return;
    Array.from(resultsEl.children).forEach((li, i) => {
      li.classList.toggle('is-active', i === active);
      const btn = li.querySelector('button');
      if (btn) btn.setAttribute('aria-selected', i === active ? 'true' : 'false');
    });
  };

  const renderResults = (hits, q) => {
    if (!resultsEl) return;
    if (!q) {
      resultsEl.hidden = true;
      resultsEl.textContent = '';
      findInput.setAttribute('aria-expanded', 'false');
      shown = [];
      active = -1;
      return;
    }
    /* Name matches first, then the rest, each group keeping page order. */
    const named = hits.filter((c) => c.dataset.bbTool.includes(q));
    const others = hits.filter((c) => !c.dataset.bbTool.includes(q));
    shown = named.concat(others).slice(0, MAX_RESULTS);
    active = shown.length ? 0 : -1;

    resultsEl.textContent = '';
    shown.forEach((card) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hx-bbfind__hit';
      btn.setAttribute('role', 'option');
      const name = document.createElement('span');
      name.className = 'hx-bbfind__hit-name';
      name.textContent = card.dataset.bbLabel;
      const stage = document.createElement('span');
      stage.className = 'hx-bbfind__hit-stage';
      stage.textContent = card.dataset.bbStagename;
      btn.append(name, stage);
      btn.addEventListener('click', () => goTo(card));
      li.appendChild(btn);
      resultsEl.appendChild(li);
    });

    const more = hits.length - shown.length;
    if (more > 0) {
      const li = document.createElement('li');
      li.className = 'hx-bbfind__more';
      li.textContent = `and ${more} more below`;
      resultsEl.appendChild(li);
    }

    resultsEl.hidden = shown.length === 0;
    findInput.setAttribute('aria-expanded', shown.length ? 'true' : 'false');
    paintActive();
    if (!resultsEl.hidden) {
      const overflow = resultsEl.getBoundingClientRect().bottom + 8 - window.innerHeight;
      if (overflow > 0) window.scrollBy({ top: overflow, behavior: 'instant' });
    }
  };

  const apply = (raw) => {
    const q = raw.trim().toLowerCase();
    const filtering = q.length > 0;

    const hits = filtering ? cards.filter((c) => c.dataset.bbHay.includes(q)) : cards;
    const hitSet = new Set(hits);
    cards.forEach((c) => {
      c.hidden = filtering && !hitSet.has(c);
    });

    let shownStages = 0;
    stageEls.forEach((s) => {
      const alive = Array.from(s.querySelectorAll('[data-bb-tool]')).some((c) => !c.hidden);
      s.hidden = filtering && !alive;
      if (!s.hidden) shownStages += 1;
      const item = railItem(s.id);
      if (item) item.classList.toggle('is-dimmed', filtering && !alive);
    });

    if (pipe) pipe.hidden = filtering;
    if (emptyEl) emptyEl.hidden = !(filtering && hits.length === 0);
    if (clearBtn) clearBtn.hidden = !filtering;
    if (keyHint) keyHint.hidden = filtering;

    if (countEl) {
      countEl.textContent = filtering
        ? `${hits.length} of ${cards.length}, in ${shownStages} stage${shownStages === 1 ? '' : 's'}`
        : '';
    }

    renderResults(hits, q);
    return hits;
  };

  const clear = () => {
    findInput.value = '';
    apply('');
    findInput.focus();
  };

  findInput.addEventListener('input', () => apply(findInput.value));

  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      clear();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (resultsEl.hidden) apply(findInput.value);
      if (!shown.length) return;
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
      paintActive();
      return;
    }
    if (e.key === 'Enter') {
      /* Enter jumps rather than submitting anything, so the box doubles as "take me to
         this tool", whether you picked from the list or just typed a name and hit go. */
      e.preventDefault();
      if (resultsEl.hidden) apply(findInput.value);
      goTo(shown[active] || shown[0]);
    }
  });

  /* Clicking away closes the list but keeps the filter, so the toolkit stays narrowed
     to what you searched for while you read it. */
  document.addEventListener('click', (e) => {
    if (!resultsEl || resultsEl.hidden) return;
    if (!find.contains(e.target)) {
      resultsEl.hidden = true;
      findInput.setAttribute('aria-expanded', 'false');
    }
  });

  findInput.addEventListener('focus', () => {
    if (findInput.value.trim()) apply(findInput.value);
  });

  findInput.addEventListener('click', () => {
    if (resultsEl.hidden && findInput.value.trim()) apply(findInput.value);
  });

  clearEls.forEach((b) => b.addEventListener('click', clear));

  /* "/" focuses the box, the convention everywhere else a page has a filter. Ignored
     while you are typing in a field, so it never steals a literal slash. */
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = document.activeElement;
    const tag = el ? el.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (el && el.isContentEditable)) return;
    e.preventDefault();
    findInput.focus();
    findInput.select();
  });
}
