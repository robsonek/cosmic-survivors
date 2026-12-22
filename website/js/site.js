// Clips play only while they are on the screen, and not at all when the visitor prefers less motion.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const visible = new Set();
const videos = [...document.querySelectorAll('video')];

function updateVideos() {
  for (const video of videos) {
    if (visible.has(video) && !calm.matches) video.play().catch(() => {});
    else video.pause();
    // Without autoplay the visitor still gets to choose
    if (!video.closest('.hero')) video.controls = calm.matches;
  }
}
const watcher = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting) visible.add(target);
    else visible.delete(target);
  }
  updateVideos();
}, { threshold: 0.2 });
videos.forEach((video) => watcher.observe(video));
calm.addEventListener('change', updateVideos);
updateVideos();

const tabs = [...document.querySelectorAll('[role=tab]')];
function select(tab) {
  for (const other of tabs) {
    const active = other === tab;
    other.setAttribute('aria-selected', active);
    other.tabIndex = active ? 0 : -1;
    document.getElementById(other.getAttribute('aria-controls')).hidden = !active;
  }
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => select(tab));
  tab.addEventListener('keydown', (event) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    select(next);
    next.focus();
  });
});

// The game shares this address, so the page can tell whether Nightmare is open already.
let progress = null;
try {
  progress = JSON.parse(localStorage.getItem('cosmic_survivors_difficulty'));
} catch { /* storage blocked or empty */ }
if (progress?.nightmareUnlocked) {
  document.getElementById('nightmare-note').textContent = 'You have opened Nightmare. Good luck.';
} else {
  document.querySelector('[data-mode=nightmare] .go').textContent = 'Locked';
}
