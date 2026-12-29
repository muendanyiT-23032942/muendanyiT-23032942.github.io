(() => {
  const root = document.documentElement;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  // Theme
  const themeButton = $('#theme-toggle');
  function setTheme(theme) {
    root.dataset.theme = theme;
    themeButton.textContent = theme === 'dark' ? '☀ Light' : '☾ Dark';
    themeButton.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`);
    drawDistribution();
  }
  themeButton.addEventListener('click', () => {
    const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(theme);
    try { localStorage.setItem('theme', theme); } catch { /* storage can be blocked */ }
  });

  // Mobile menu
  const menuButton = $('#menu-toggle');
  const navLinks = $('#nav-links');
  function setMenu(open) {
    navLinks.classList.toggle('open', open);
    menuButton.setAttribute('aria-expanded', String(open));
  }
  menuButton.addEventListener('click', () => setMenu(!navLinks.classList.contains('open')));
  navLinks.addEventListener('click', (event) => { if (event.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') setMenu(false); });

  // Scroll progress and active link
  const progress = $('#progress');
  const links = $$('.nav-links a');
  const sections = links.map((link) => $(link.getAttribute('href')));
  function onScroll() {
    const max = root.scrollHeight - window.innerHeight;
    progress.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
    let current = -1;
    sections.forEach((section, i) => {
      if (section.getBoundingClientRect().top < window.innerHeight * 0.4) current = i;
    });
    if (max > 0 && window.scrollY >= max - 2) current = sections.length - 1;
    links.forEach((link, i) => link.classList.toggle('active', i === current));
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  // Rotating headline
  const roleWord = $('#role-word');
  const roles = ['quantitative research.', 'mathematics.', 'data analytics.', 'problem solving.'];
  let roleIndex = 0;
  if (!reducedMotion) {
    setInterval(() => {
      roleIndex = (roleIndex + 1) % roles.length;
      roleWord.textContent = roles[roleIndex];
      roleWord.classList.remove('swap');
      void roleWord.offsetWidth; // restart the animation
      roleWord.classList.add('swap');
    }, 2600);
  }

  // Reveal on scroll and count-up numbers
  function countUp(element) {
    const target = Number(element.dataset.count);
    let start;
    function frame(time) {
      start ??= time;
      const t = Math.min((time - start) / 1200, 1);
      element.textContent = Math.round(target * (1 - (1 - t) ** 3)).toLocaleString('en-US');
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  if (!reducedMotion && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('visible');
        entry.target.querySelectorAll('[data-count]').forEach(countUp);
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.1 });
    root.classList.add('js-motion');
    $$('.reveal').forEach((element) => observer.observe(element));
  }

  // Skill filters and pointer spotlight
  const filterButtons = $$('.filters button');
  const cards = $$('.skill-card');
  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      filterButtons.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
      cards.forEach((card) => {
        const match = button.dataset.filter === 'all' || card.dataset.group === button.dataset.filter;
        card.classList.toggle('dimmed', !match);
      });
    });
  });
  cards.forEach((card) => {
    card.addEventListener('pointermove', (event) => {
      const box = card.getBoundingClientRect();
      card.style.setProperty('--x', `${event.clientX - box.left}px`);
      card.style.setProperty('--y', `${event.clientY - box.top}px`);
    });
    card.addEventListener('pointerleave', () => {
      card.style.removeProperty('--x');
      card.style.removeProperty('--y');
    });
  });

  // Fat-tails lab: Student-t (scaled to unit variance) against the standard normal
  const canvas = $('#distribution');
  const slider = $('#dof');

  function logGamma(z) {
    const c = [676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406,
      12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
    const x = z - 1;
    const sum = c.reduce((acc, value, i) => acc + value / (x + i + 1), 0.9999999999998099);
    const t = x + 7.5;
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(sum);
  }

  const normalPdf = (x) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);

  function studentPdf(x, v) {
    const scale = Math.sqrt((v - 2) / v);
    const norm = Math.exp(logGamma((v + 1) / 2) - logGamma(v / 2)) / Math.sqrt(v * Math.PI);
    return norm * (1 + (x / scale) ** 2 / v) ** (-(v + 1) / 2) / scale;
  }

  // Two-sided P(|X| > limit), using Simpson's rule over [0, limit]
  function tailProbability(pdf, limit) {
    const steps = 400;
    const h = limit / steps;
    let sum = pdf(0) + pdf(limit);
    for (let i = 1; i < steps; i += 1) sum += pdf(i * h) * (i % 2 ? 4 : 2);
    return 1 - 2 * sum * h / 3;
  }

  function drawDistribution() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);

    const v = Number(slider.value);
    const styles = getComputedStyle(root);
    const color = (name) => styles.getPropertyValue(name).trim();
    const base = height - 28;
    const peak = studentPdf(0, 3) * 1.05;
    const px = (x) => (x + 5) / 10 * width;
    const py = (y) => base - y / peak * (base - 10);

    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = color('--muted');
    ctx.strokeStyle = color('--line');
    ctx.beginPath();
    ctx.moveTo(0, base);
    ctx.lineTo(width, base);
    ctx.stroke();
    for (let x = -4; x <= 4; x += 2) ctx.fillText(`${x}σ`, px(x), base + 18);

    const curve = (pdf, stroke, dash) => {
      ctx.beginPath();
      for (let i = 0; i <= 300; i += 1) {
        const x = -5 + i / 30;
        ctx.lineTo(px(x), py(pdf(x)));
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.5;
      ctx.setLineDash(dash);
      ctx.stroke();
    };
    curve(normalPdf, color('--muted'), [6, 5]);
    curve((x) => studentPdf(x, v), color('--accent'), []);

    const tail = tailProbability((x) => studentPdf(x, v), 4);
    $('#dof-value').textContent = v;
    $('#tail').textContent = `${(tail * 100).toFixed(3)}%`;
    $('#ratio').textContent = `${Math.round(tail / tailProbability(normalPdf, 4))}×`;
    $('#kurtosis').textContent = v > 4 ? (6 / (v - 4)).toFixed(2) : '∞';
  }

  slider.addEventListener('input', drawDistribution);
  window.addEventListener('resize', () => { drawDistribution(); onScroll(); });

  $('#year').textContent = new Date().getFullYear();
  setTheme(root.dataset.theme);
  onScroll();
})();
