/* ============================================================
   AUDIENCE WITH HER MAJESTY · ask Liesl about her care
   A question is matched against the Baedeker's own rubrics:
   first by a small register of keywords and patterns, then by
   plain word overlap with each rubric's text. Nothing leaves the
   browser.
   ============================================================ */

const squash = s => (s || '').replace(/\s+/g, ' ').trim();

/* the register: a pattern, the chapter, and the start of the rubric heading it points to */
const REGISTER = [
  { re: /\b(feed|fed|food|meal|dinner|supper|evening|eat|eats|eating|hungry|pat[eé]|wet|lysine|plaque ?off|proden|scoop|tsp|spoon|supplement|powder|vitamin)/i, id: 'banquet', h: 'Das Abendmahl' },
  { re: /\b(dry|kibble|biscuit|crunch|dish|bowl|polish|feeder|automatic)/i, id: 'banquet', h: 'Trockene Gaben' },
  { re: /\b(treat|treats|churu|snack|catnip|katzenminze|nip|reward|drawer|media cabinet)/i, id: 'banquet', h: 'Nektar der Götter' },
  { re: /\b(water|drink|drinks|drinking|thirst|fountain|refill|hydrat)/i, id: 'banquet', h: 'Der Lebensbrunnen' },
  { re: /\b(laser|light beam|beam|flashlight|torch|dusk|firefly|chase|chasing|hunt|pointer|sparkle)/i, id: 'diversions', h: 'Die Jagd nach dem Sternenlicht' },
  { re: /\b(play|plays|playing|toy|toys|feather|feathers|ball|balls|orb|bored|boredom|game|games|entertain|exercise|wand)/i, id: 'diversions', h: 'Spiele der Musen' },
  { re: /\b(brush|brushing|comb|combing|groom|grooming|coat|fur|hair|mat|mats|matted|tangle|knot|shed|shedding)/i, id: 'rituals', h: 'Der Kaiserliche Mantel' },
  { re: /\b(eye|eyes|tear|tears|crust|goop|discharge|gunk|blemish)/i, id: 'rituals', h: 'Die Fenster zur Seele' },
  { re: /\b(rear|bum|butt|bottom|behind|wipe|wipes|messy|poop on|dingleberr|clean her)/i, id: 'rituals', h: 'Die Wacht am Rücken' },
  { re: /\b(litter|robot|litter-robot|box|poop|pee|waste|drawer|liner|bag|sand|blue light|azure|flash|blink|empty|emptying|omnisense|renew)/i, id: 'alchemy', h: 'Rite of the 5-Day Renewal' },
  { re: /\b(interrupt|interrupted|pause|paused|stuck|cycle|quietsift|inside the|while it)/i, id: 'alchemy', h: 'Die Kaiserliche Unterbrechung' },
  { re: /\b(vet|vets|doctor|physician|leib[aä]rzt|emergency|hospital|sick|ill|unwell|vomit|vomiting|(throw(s|ing)?|threw) up|puke|hurt|injur|bleed|blood|limp|letharg|poison|ate something|not eating|won'?t eat|breath|contact|contacts|phone|number|call|who do i|neighbou?r|sitter)/i, id: 'decree', h: '' },
  { re: /\b(beaut|beautiful|pretty|portrait|majesty|empress|kaiserin|who is|about her|hommage|crown)/i, id: 'hommage', h: '' }
];
const URGENT = /\b(emergency|sick|ill|unwell|vomit|vomiting|(throw(s|ing)?|threw) up|puke|hurt|injur|bleed|blood|limp|letharg|poison|ate something|not eating|won'?t eat|breath|seizure|collapse)/i;

const STOP = new Set(('a an and are as at be but by can could did do does for from get give go has have her hers how i if in into is it its '
  + 'me my of on or our please she should so that the their them then there this to up was we what when where which who why will with '
  + 'would you your liesl majesty kaiserin empress tell know about much many often').split(' '));
const stem = w => w.replace(/(ings|ing|ies|es|ed|s)$/, '') || w;
const words = s => (s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9]+/g) || [])
  .filter(w => w.length > 2 && !STOP.has(w)).map(stem);

/* read every rubric (and a summary leaf for chapters without rubrics) out of the parsed Baedeker */
export function indexCourt(court){
  const entries = [];
  for (const ch of Object.values(court.chapters)) {
    const sec = ch.section;
    const rubrics = [...sec.querySelectorAll('article.rubric')];
    if (rubrics.length) {
      for (const a of rubrics) {
        const h3 = a.querySelector('h3');
        const heading = squash(h3 && h3.textContent);
        const clone = a.cloneNode(true); clone.querySelectorAll('h3, button, .tel, a[href^="tel:"]').forEach(n => n.remove());
        const body = squash(clone.textContent);
        entries.push({ id: ch.id, chapter: ch.title, eyebrow: ch.eyebrow, heading, body, de: !!(h3 && h3.querySelector('[lang="de"]')),
          words: new Set(words(heading + ' ' + body)), head: new Set(words(heading)) });
      }
    } else {
      const sub = ch.subtitle || '';
      entries.push({ id: ch.id, chapter: ch.title, eyebrow: ch.eyebrow, heading: ch.title, body: sub, de: true,
        words: new Set(words(ch.title + ' ' + sub + ' ' + ch.eyebrow)), head: new Set(words(ch.title)) });
    }
  }
  return entries;
}

/* the Royal Decree carries telephone numbers; the audience never repeats them, it only points there */
const DECREE_NOTE = 'Her physicians, the night hospital (open 24 hours) and the trusted members of her court are all listed on the Royal Decree.';

export function consult(entries, question){
  const q = squash(question);
  if (!q) return { urgent: false, results: [] };
  const scores = new Map();
  const add = (e, n) => scores.set(e, (scores.get(e) || 0) + n);

  for (const r of REGISTER) {
    if (!r.re.test(q)) continue;
    const inChapter = entries.filter(e => e.id === r.id);
    const exact = r.h ? inChapter.find(e => e.heading.startsWith(r.h)) : null;
    if (exact) add(exact, 10);
    else inChapter.forEach((e, i) => add(e, i ? 3 : 8));
  }
  const qw = words(q);
  for (const e of entries) {
    let n = 0;
    for (const w of qw) { if (e.head.has(w)) n += 2; else if (e.words.has(w)) n += 1; }
    if (n) add(e, n);
  }
  const results = [...scores].sort((a, b) => b[1] - a[1]).filter(([, s], i, all) => s >= Math.max(2, all[0][1] * 0.34)).slice(0, 3)
    .map(([e, score]) => ({ ...e, score, snippet: e.id === 'decree' ? DECREE_NOTE : trim(e.body) }));
  return { urgent: URGENT.test(q), results };
}

function trim(s, n = 190){
  if (s.length <= n) return s;
  const cut = s.slice(0, n); const dot = cut.lastIndexOf('. ');
  return (dot > 80 ? cut.slice(0, dot + 1) : cut.replace(/\s+\S*$/, '') + '…');
}

/* the dialog itself */
export function createAudience({ court, root, onWalk, onRead, onOpen, onClose }){
  const entries = indexCourt(court);
  const form = root.querySelector('form'), input = root.querySelector('input'), out = root.querySelector('.audience-results');
  const closeBtn = root.querySelector('.audience-close');
  let lastFocus = null;

  function render(q){
    const { urgent, results } = consult(entries, q);
    out.innerHTML = '';
    const p = (cls, txt) => { const el = document.createElement('p'); el.className = cls; el.textContent = txt; out.appendChild(el); return el; };
    if (urgent) p('audience-urgent', 'If she seems unwell, telephone her physicians at once. The night hospital listed on the Royal Decree is open 24 hours.');
    if (!results.length) {
      p('audience-silence', 'Her Majesty regards you in gracious silence. Perhaps ask about her supper, her water, her coat, her games or her Fourth Throne.');
      return;
    }
    p('audience-says', results.length > 1 ? 'Her Majesty directs you to these passages of the Baedeker.' : 'Her Majesty directs you to this passage of the Baedeker.');
    for (const r of results) {
      const card = document.createElement('article'); card.className = 'audience-card';
      const h = document.createElement('h3'); h.textContent = r.heading; if (r.de) h.lang = 'de';
      const where = document.createElement('p'); where.className = 'audience-where'; const whole = r.heading === r.chapter;
      where.textContent = whole ? (r.eyebrow || 'The whole chapter') : (r.eyebrow ? r.eyebrow + ' · ' : '') + r.chapter;
      if (!whole && /[äöüß]|\b(die|der|das|eine)\b/i.test(r.chapter)) where.lang = 'de';
      const s = document.createElement('p'); s.className = 'audience-snippet'; s.textContent = r.snippet;
      const row = document.createElement('div'); row.className = 'audience-actions';
      const walkB = document.createElement('button'); walkB.type = 'button'; walkB.innerHTML = '<i class="ri-footprint-fill" aria-hidden="true"></i> Walk there';
      walkB.setAttribute('aria-label', 'Walk to the painting of ' + r.chapter);
      const readB = document.createElement('button'); readB.type = 'button'; readB.className = 'primary'; readB.innerHTML = '<i class="ri-book-open-fill" aria-hidden="true"></i> Read it';
      readB.setAttribute('aria-label', whole ? 'Read ' + r.chapter : 'Read ' + r.heading + ' in ' + r.chapter);
      walkB.addEventListener('click', () => { close(false); onWalk(r.id); });
      readB.addEventListener('click', () => { close(false); onRead(r.id, r.heading === r.chapter ? null : r.heading); });
      row.append(walkB, readB);
      card.append(h, where, s, row);
      out.appendChild(card);
    }
  }

  form.addEventListener('submit', e => { e.preventDefault(); render(input.value); });
  root.querySelectorAll('.audience-chips button').forEach(b => b.addEventListener('click', () => { input.value = b.dataset.q || b.textContent; render(input.value); }));
  closeBtn.addEventListener('click', () => close(true));
  root.addEventListener('click', e => { if (e.target === root) close(true); });
  root.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(true); } });

  function open(){
    if (root.classList.contains('open')) return;
    lastFocus = document.activeElement;
    out.innerHTML = ''; input.value = '';
    root.classList.add('open');
    onOpen && onOpen();
    setTimeout(() => input.focus({ preventScroll: true }), 30);
  }
  function close(restore){
    if (!root.classList.contains('open')) return;
    root.classList.remove('open');
    onClose && onClose();
    if (restore && lastFocus && lastFocus.focus) lastFocus.focus();
  }
  return { open, close, isOpen: () => root.classList.contains('open'), consult: q => consult(entries, q) };
}
