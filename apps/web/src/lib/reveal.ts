/** Reveals elements marked [data-reveal] as they scroll into view (they are hidden only under html.js). */
export function observeReveals(): () => void {
  const els = document.querySelectorAll<HTMLElement>('[data-reveal]');
  if (!('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('is-in'));
    return () => {};
  }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }, { threshold: 0.2 });
  els.forEach((el) => io.observe(el));
  return () => io.disconnect();
}
