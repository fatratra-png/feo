import { useEffect, useState } from 'react';
import { Logo } from '../components/ui/Logo';
import { QrCode } from '../components/ui/QrCode';

/*
 * Public pages, also rendered to static HTML at build time (vite.config.ts):
 * no router or store imports, plain <a> links.
 */
export const SITE = 'https://feo-swart.vercel.app';
export const INSTALL_URL = `${SITE}/install`;
export const APK_URL = 'https://github.com/fatratra-png/feo/releases/latest/download/feo.apk';

const FEATURES = [
  { title: 'Une radio qui ne s’arrête jamais', body: 'Quand la file se vide, l’IA choisit la suite, sans jamais boucler sur le même artiste.', img: 'nowplaying' },
  { title: 'Une playlist à partir d’une phrase', body: '« Une soirée entre amis à Tana, salegy et afro » : FEO compose 10, 20 ou 30 titres à écouter et à garder.', img: 'create-empty' },
  { title: 'Cherche comme tu parles', body: '« La chanson de la Coupe du monde 2010 qui fait waka waka » : l’IA retrouve le titre.', img: 'search-playing' },
  { title: 'Des mix faits pour toi', body: 'L’accueil apprend de ce que tu écoutes, aimes ou passes, et se renouvelle tout seul.', img: 'mix' },
];

const FACTS = [
  ['Prix', 'Gratuit'],
  ['Où', 'Web, Android, iPhone'],
  ['Catalogue', 'Toute la musique de YouTube'],
  ['Sans', 'Films, sketchs ni compilations'],
];

const primary = 'inline-flex h-12 items-center bg-accent px-6 font-display text-xl text-on-accent transition-[filter] duration-150 hover:brightness-110';
const secondary = 'inline-flex h-12 items-center border border-fg/70 px-6 font-display text-xl transition-colors duration-150 hover:border-fg hover:bg-fg/[0.06]';

/** Reveals elements marked [data-reveal] as they scroll into view (hidden only once html.js is set). */
function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>('[data-reveal]');
    if (!('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('is-in')); return; }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    }, { threshold: 0.2 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

/** Inline delay for one step of an entrance sequence. */
const at = (ms: number) => ({ '--d': `${ms}ms` }) as React.CSSProperties;

function Footer() {
  return (
    <footer className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6 border-t border-line-strong px-5 py-10 text-sm text-fg-3">
      <Logo className="text-4xl" />
      <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Liens légaux">
        <a href="/privacy" className="hover:text-fg">Confidentialité</a>
        <a href="/terms" className="hover:text-fg">Conditions d’utilisation</a>
        <a href="mailto:nyfatratrar@gmail.com" className="hover:text-fg">Contact</a>
      </nav>
    </footer>
  );
}

export function Landing() {
  useReveal();

  return (
    <div className="min-h-dvh bg-bg text-fg">
      {/* Played once per session: the head script sets html.intro (index.html). */}
      <div className="landing-intro fixed inset-0 z-50 grid place-items-center bg-bg" aria-hidden>
        <Logo className="landing-intro-logo text-7xl sm:text-8xl" />
      </div>

      <header className="hero-in mx-auto flex max-w-6xl items-center justify-between px-5 py-5" style={at(0)}>
        <Logo className="text-3xl" />
        <nav className="flex items-center gap-1 text-sm font-semibold">
          <a href="#installer" className="hidden px-4 py-2 hover:bg-fg/[0.06] sm:block">Installer l’app</a>
          <a href="/login" className="px-4 py-2 hover:bg-fg/[0.06]">Se connecter</a>
          <a href="/register" className="bg-accent px-4 py-2 text-on-accent hover:brightness-110">Créer un compte</a>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 pt-6 pb-20 sm:pt-10">
          <h1 className="font-display text-[clamp(5.5rem,19vw,15rem)] leading-[0.85]">
            <span className="hero-line"><span className="hero-word" style={at(120)}>Henoy</span></span>{' '}
            <span className="hero-line"><span className="hero-word" style={at(240)}>ara<span className="hero-dot text-accent" style={at(820)}>.</span></span></span>
          </h1>
          <div className="mt-8 grid items-start gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="hero-in max-w-md text-lg text-fg-2" style={at(560)}>
                Toute la musique, de Madagascar et d’ailleurs, avec une IA qui compose tes playlists et garde la musique en route.
              </p>
              <div className="hero-in mt-8 flex flex-wrap gap-3" style={at(680)}>
                <a href="/register" className={primary}>Commencer gratuitement</a>
                <a href="#installer" className={secondary}>Installer l’app</a>
              </div>
            </div>
            {/* The print develops: it rises from the tray while the ground clears off it. */}
            <div className="print relative overflow-hidden border border-line-strong lg:col-span-7" style={at(300)}>
              <img src="/assets/landing/banner.webp" alt="FEO sur ordinateur et sur téléphone" width={1800} height={825} className="block w-full" fetchPriority="high" />
              <span className="print-veil absolute inset-0 bg-bg" style={at(500)} aria-hidden />
              <span className="print-light absolute inset-0 border-b border-accent" style={at(450)} aria-hidden />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-10" aria-label="Ce que fait FEO">
          {FEATURES.map((f, i) => (
            <article key={f.title} data-reveal className="reveal grid items-start gap-6 border-t border-line-strong py-12 lg:grid-cols-12 lg:gap-8">
              <p className="reveal-item figure font-display text-8xl text-fg-3 lg:col-span-2" style={at(0)} aria-hidden>{String(i + 1).padStart(2, '0')}</p>
              <div className="reveal-item lg:col-span-4" style={at(90)}>
                <h2 className="font-display text-4xl sm:text-5xl">{f.title}</h2>
                <p className="mt-4 max-w-md text-lg text-fg-2">{f.body}</p>
              </div>
              <div className="reveal-item plate overflow-hidden border border-line-strong lg:col-span-6" style={at(180)}>
                <img src={`/assets/landing/${f.img}.webp`} alt="" loading="lazy" width={1200} height={750} className="block w-full" />
              </div>
            </article>
          ))}
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16" aria-labelledby="fiche">
          <h2 id="fiche" data-reveal className="reveal font-display text-5xl sm:text-6xl">La fiche</h2>
          <dl data-reveal className="reveal mt-8">
            {FACTS.map(([k, v], i) => (
              <div key={k} className="reveal-item grid grid-cols-[8rem_1fr] items-baseline gap-4 border-t border-line-strong py-5 sm:grid-cols-[12rem_1fr]" style={at(i * 80)}>
                <dt className="text-fg-3">{k}</dt>
                <dd className="font-display text-3xl sm:text-4xl">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="installer" className="mx-auto max-w-6xl px-5 py-16">
          <div data-reveal className="reveal grid items-center gap-10 bg-surface-2 p-8 sm:p-12 lg:grid-cols-[auto_1fr]">
            <div className="reveal-item mx-auto bg-accent p-4" style={at(0)}>
              <QrCode value={INSTALL_URL} size={220} className="block" />
            </div>
            <div className="reveal-item" style={at(120)}>
              <h2 className="font-display text-5xl sm:text-6xl">FEO dans ta poche</h2>
              <p className="mt-4 max-w-md text-lg text-fg-2">Scanne le code avec l’appareil photo de ton téléphone, ou ouvre <a href="/install" className="font-semibold text-fg underline decoration-line-strong underline-offset-4 hover:decoration-accent">feo-swart.vercel.app/install</a>.</p>
              <ul className="mt-5 space-y-2 text-fg-2">
                <li><strong className="text-fg">Android</strong> : télécharge et installe l’application.</li>
                <li><strong className="text-fg">iPhone</strong> : ajoute FEO à ton écran d’accueil depuis Safari.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 pt-10 pb-24">
          <div data-reveal className="reveal flex flex-wrap items-end justify-between gap-8">
            <h2 className="reveal-item font-display text-[clamp(3.5rem,10vw,8rem)] leading-[0.9]" style={at(0)}>La musique<br />ne s’arrête pas</h2>
            <a href="/register" className={`reveal-item ${primary}`} style={at(160)}>Créer un compte</a>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

export function Install() {
  const [os, setOs] = useState<'android' | 'ios' | 'other'>('other');
  useEffect(() => {
    document.title = 'Installer FEO — Android et iPhone';
    const ua = navigator.userAgent;
    setOs(/android/i.test(ua) ? 'android' : /iphone|ipad|ipod/i.test(ua) ? 'ios' : 'other');
  }, []);
  const card = 'rounded-3xl bg-surface p-6 sm:p-8';
  const android = (
    <section key="android" className={card}>
      <h2 className="font-display text-2xl font-extrabold">Android</h2>
      <ol className="mt-4 list-decimal space-y-2 pl-5 text-fg-2">
        <li>Télécharge l'application avec le bouton ci-dessous.</li>
        <li>Ouvre le fichier téléchargé. Si Android le demande, autorise l'installation depuis ton navigateur.</li>
        <li>Lance FEO et connecte-toi.</li>
      </ol>
      <a href={APK_URL} className="mt-6 inline-block bg-accent px-7 py-3.5 font-bold text-on-accent transition-[filter] hover:brightness-110">Télécharger pour Android (APK)</a>
    </section>
  );
  const ios = (
    <section key="ios" className={card}>
      <h2 className="font-display text-2xl font-extrabold">iPhone et iPad</h2>
      <ol className="mt-4 list-decimal space-y-2 pl-5 text-fg-2">
        <li>Ouvre <a href="/" className="font-semibold text-accent-fg underline">feo-swart.vercel.app</a> dans <strong className="text-fg">Safari</strong>.</li>
        <li>Touche le bouton <strong className="text-fg">Partager</strong> (le carré avec une flèche vers le haut).</li>
        <li>Choisis <strong className="text-fg">Sur l'écran d'accueil</strong>, puis <strong className="text-fg">Ajouter</strong>.</li>
      </ol>
      <p className="mt-4 text-sm text-fg-3">FEO s'ouvre alors en plein écran, comme une application.</p>
    </section>
  );
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
        <a href="/" aria-label="FEO, accueil"><Logo className="text-3xl" /></a>
        <a href="/login" className="px-4 py-2 text-sm font-semibold hover:bg-fg/[0.06]">Se connecter</a>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 px-5 pt-6 pb-16">
        <h1 className="font-display text-5xl font-extrabold tracking-tight">Installer FEO</h1>
        <p className="text-lg text-fg-2">Gratuit, sans passer par un store.</p>
        {os === 'ios' ? [ios, android] : [android, ios]}
        <section className={`${card} hidden items-center gap-6 sm:flex`}>
          <QrCode value={INSTALL_URL} size={130} className="shrink-0 rounded-xl" />
          <p className="text-fg-2">Sur ordinateur ? Scanne ce code avec ton téléphone pour ouvrir cette page.</p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
