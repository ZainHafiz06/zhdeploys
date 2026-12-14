import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { setMeta } from "../lib/meta";
import { CONF_TOTAL, OVERHEAD, RESULTS } from "../research/data";
import { MUN_ANSWER, MUN_QUERY } from "../stage/apps/MunApp";
import { Sphere } from "./mun/Sphere";
import {
  BUILD_STEPS, BUNDLES, OFFICIAL_TOOLS, fmtCtx, fmtNum, fmtUsd, summarize, useMunData,
  type App, type Model, type Source,
} from "./mun/data";
import "../styles/mun-router.css";

const APP_URL = "https://www.getmun.com";
const NAV = [
  ["home", "home"],
  ["chat", "chat"],
  ["bundles", "bundles"],
  ["build", "build"],
  ["marketplace", "marketplace"],
  ["models", "models"],
] as const;

const SOCIALS = [
  { label: "LinkedIn", icon: "bxl-linkedin", color: "rgb(10, 102, 194)", href: "https://www.linkedin.com/in/zain-h-747124296/" },
  { label: "GitHub", icon: "bxl-github", color: "#B46CC9", href: "https://github.com/ZainHafiz06" },
  { label: "X", icon: "x", color: "#FFFFFF", href: "https://x.com/zainhafiz_" },
];

/* The original draft's type and icon sources. */
const FONT_CSS = [
  "https://cdn.jsdelivr.net/gh/vista9083/mun@main/fonts/config.css",
  "https://fonts.cdnfonts.com/css/satoshi",
  "https://fonts.googleapis.com/css2?family=Source+Code+Pro:wght@200..900&display=swap",
  "https://unpkg.com/boxicons@2.1.4/css/boxicons.min.css",
];

function useStylesheets(hrefs: string[]) {
  useEffect(() => {
    const links = hrefs.map((href) => {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = href;
      document.head.appendChild(l);
      return l;
    });
    return () => links.forEach((l) => l.remove());
  }, [hrefs]);
}

/**
 * Intro scroll behaviour:
 *  - the moon and the MŪN block stay in the intro and scroll away with it;
 *  - the socials and nav scroll up with the hero until their top reaches 5% of
 *    the viewport, then stay pinned, as in the original GSAP setup
 *    (narrow screens: they scroll away too).
 */
function useIntroScroll() {
  const vis = useRef<HTMLDivElement>(null);
  const scl = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      const y = window.scrollY;
      const wide = window.innerWidth > 860;
      const pinAt = window.innerHeight * 0.05;
      const pin = (el: HTMLElement | null) => {
        if (!el) return;
        const lift = wide ? Math.min(y, Math.max(0, el.offsetTop - pinAt)) : y;
        el.style.transform = `translate3d(0, ${-lift}px, 0)`;
      };
      pin(scl.current);
      pin(nav.current);
      for (const el of [top.current, vis.current]) if (el) el.style.transform = `translate3d(0, ${-y}px, 0)`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return { vis, scl, nav, top };
}

/* ── scroll helpers ─────────────────────────────────────────────────────── */

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const typed = (s: string, t: number) => s.slice(0, Math.round(clamp(t) * s.length));

/** Progress 0..1 through a tall section, as a pure function of scroll. */
function useProgress<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const next = Math.round(clamp(-r.top / Math.max(1, r.height - window.innerHeight)) * 400) / 400;
      setP((prev) => (prev === next ? prev : next));
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      cancelAnimationFrame(raf);
    };
  }, []);
  return [ref, p] as const;
}

/** Fades `.rv` elements in once as they enter. */
function useReveal() {
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))),
      { rootMargin: "0px 0px -10% 0px" },
    );
    const watch = () => document.querySelectorAll(".mx .rv:not(.in)").forEach((el) => io.observe(el));
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(document.querySelector(".mx")!, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);
}

/** Which section is under the upper third of the screen. */
function useActive(ids: readonly string[]) {
  const [active, setActive] = useState("");
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: "-30% 0px -65% 0px" },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [ids]);
  return active;
}

const Badge = ({ src, at }: { src: Source; at: string }) => (
  <span className={`mx-src ${src}`} title={src === "live" ? "Pulled from MŪN just now" : `Bundled copy from ${at}`}>
    {src === "live" ? "live" : `snapshot · ${at}`}
  </span>
);

function Head({ k, title, children }: { k: string; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mx-head rv">
      <span className="mx-k">{k}</span>
      <h2>{title}</h2>
      {children && <div className="mx-lede">{children}</div>}
    </header>
  );
}

/* ── chat + router (pinned) ─────────────────────────────────────────────── */

const ROUTE = [
  ["Embed the prompt", `${OVERHEAD[0].median} ms`],
  ["Score 12 alternatives", `${OVERHEAD[1].median} ms`],
  ["Gate on risk and saving", "pass / hold"],
] as const;

function ChatScene() {
  const [ref, p] = useProgress<HTMLElement>();
  const type = seg(p, 0.04, 0.3);
  const sent = ease(seg(p, 0.32, 0.4));
  const routeT = seg(p, 0.4, 0.64);
  const decided = routeT > 0.98;
  const answerT = seg(p, 0.68, 0.92);
  const stage = answerT > 0 ? 2 : sent > 0.5 ? 1 : 0;

  return (
    <section ref={ref} id="chat" className="mx-pin" style={{ height: "340svh" }}>
      <div className="mx-stick">
        <div className="mx-copy">
          <span className="mx-k">01 · Chat</span>
          <h2>Ask once. The router picks the model.</h2>
          <p>Before anything answers, MŪN reads the prompt, scores the alternatives and only moves off the strongest model when a cheaper one is safe.</p>
          <ol className="mx-beats">
            {["You type", "It routes", "It answers"].map((b, i) => (
              <li key={b} className={i === stage ? "on" : i < stage ? "done" : ""}>{b}</li>
            ))}
          </ol>
        </div>

        <div className="mx-win mx-chat" aria-hidden="true">
          <div className="mx-win-top">
            <span>mūn</span>
            <em>Everyday · Free</em>
          </div>
          <div className="mx-chat-body">
            {sent < 0.5 && <p className="mx-greet" style={{ opacity: 1 - sent * 2 }}>What’s on the docket today?</p>}
            {sent > 0 && (
              <div className="mx-bubble" style={{ opacity: sent, transform: `translateY(${(1 - sent) * 10}px)` }}>{MUN_QUERY}</div>
            )}
            {routeT > 0 && (
              <div className="mx-route" style={{ opacity: ease(seg(p, 0.4, 0.46)) }}>
                <div className="mx-route-h">
                  <span>Routing</span>
                  <b>{decided ? `${OVERHEAD[2].median} ms` : "…"}</b>
                </div>
                {ROUTE.map(([k, v], i) => {
                  const done = routeT > (i + 1) / 3 - 0.02;
                  return (
                    <div key={k} className={`mx-rs ${done ? "done" : ""}`}>
                      <i>{done ? "✓" : "·"}</i>
                      <span>{k}</span>
                      <em>{done ? v : ""}</em>
                    </div>
                  );
                })}
                <div className="mx-verdict" style={{ opacity: decided ? 1 : 0 }}>
                  Stays on GPT-5. That’s the call for {(100 - RESULTS.offloadRate).toFixed(1)}% of prompts.
                </div>
              </div>
            )}
            {answerT > 0 && <p className="mx-answer">{typed(MUN_ANSWER, answerT)}</p>}
          </div>
          <div className="mx-composer">
            <span>+</span>
            <span className="mx-field">
              {sent < 0.5 && type > 0 ? typed(MUN_QUERY, type) : <span className="mx-ph">Ask anything…</span>}
              {sent < 0.5 && <i className="mx-caret" />}
            </span>
            <span className="mx-send">↑</span>
          </div>
        </div>

        <div className="mx-metrics" style={{ opacity: ease(seg(p, 0.86, 0.96)) }}>
          <span><b>{RESULTS.offloads}</b> of {fmtNum(CONF_TOTAL)} prompts offloaded in testing</span>
          <span><b>−{RESULTS.costRed}%</b> cost</span>
          <span><b>{RESULTS.dAcc}</b> pt accuracy</span>
          <Link to="/research/beyond-best-single">Read the paper →</Link>
        </div>
      </div>
    </section>
  );
}

/* ── bundles (interactive) ──────────────────────────────────────────────── */

function Bundles() {
  const [i, setI] = useState(1);
  return (
    <section id="bundles" className="mx-sec">
      <Head k="02 · Bundles & budget" title="Steer it with a bundle.">
        <p>Tell MŪN what kind of work you’re doing and it leans on the models built for it. Everyday on Free is the default.</p>
      </Head>
      <div className="mx-bundles rv">
        <div className="mx-chips" role="tablist" aria-label="Bundles">
          {BUNDLES.map(([n], j) => (
            <button key={n} role="tab" aria-selected={i === j} className={i === j ? "on" : ""} onClick={() => setI(j)}>
              {n}
            </button>
          ))}
        </div>
        <div className="mx-card mx-bundle" role="tabpanel">
          <b>{BUNDLES[i][0]}</b>
          <p>{BUNDLES[i][1]}</p>
          <div className="mx-budget">
            <span>Budget</span>
            <div className="mx-steps5">{[0, 1, 2, 3, 4].map((s) => <i key={s} className={s === 0 ? "on" : ""} />)}</div>
            <em>Starts at Free · 5 steps</em>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── build (pinned) ─────────────────────────────────────────────────────── */

function BuildScene() {
  const [ref, p] = useProgress<HTMLElement>();
  const step = p < 0.26 ? 0 : p < 0.44 ? 1 : 2;
  const name = typed("Pocket Metronome", seg(p, 0.04, 0.2));
  const logT = seg(p, 0.48, 0.84);
  const pub = ease(seg(p, 0.86, 0.96));
  return (
    <section ref={ref} id="build" className="mx-pin flip" style={{ height: "320svh" }}>
      <div className="mx-stick">
        <div className="mx-copy">
          <span className="mx-k">03 · Apollo</span>
          <h2>Describe a tool. MŪN builds it.</h2>
          <p>Name it, pick what it is, and MŪN plans, builds, tests and fixes it, sending each stage to the best model on your plan.</p>
          <ol className="mx-beats">
            {["Name", "Type", "Build"].map((b, i) => (
              <li key={b} className={i === step ? "on" : i < step ? "done" : ""}>{b}</li>
            ))}
          </ol>
        </div>

        <div className="mx-win mx-build" aria-hidden="true">
          <div className="mx-win-top">
            <span>New project</span>
            <em>{["Name", "Type", "Code"][step]}</em>
          </div>
          <div className="mx-wiz">
            {step === 0 && (
              <>
                <label>What’s it called?</label>
                <div className="mx-input">{name}<i className="mx-caret" /></div>
              </>
            )}
            {step === 1 && (
              <>
                <label>What are you making?</label>
                <div className="mx-input on">Web app</div>
              </>
            )}
            {step === 2 && (
              <>
                <label>Routed to the best models on your plan</label>
                <ul className="mx-log">
                  {BUILD_STEPS.map(([k, v], i) => {
                    const done = logT > (i + 1) / BUILD_STEPS.length - 0.03;
                    const on = !done && logT > i / BUILD_STEPS.length;
                    return (
                      <li key={k} className={done ? "done" : on ? "on" : ""}>
                        <i>{done ? "✓" : on ? "•" : ""}</i>
                        <b>{k}</b>
                        <span>{v}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mx-publish" style={{ opacity: pub }}>Publish to the Marketplace →</div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── marketplace (live) ─────────────────────────────────────────────────── */

function Marketplace({ apps, src, at, sort, setSort }: { apps: App[]; src: Source; at: string; sort: "popular" | "new"; setSort: (s: "popular" | "new") => void }) {
  const [tab, setTab] = useState<"mun" | "community">("mun");
  return (
    <section id="marketplace" className="mx-sec">
      <Head k="04 · Marketplace" title="Then publish it.">
        <p>Your tools sit next to MŪN’s own, sorted by what they do.</p>
      </Head>
      <div className="mx-bar rv">
        <div className="mx-seg" role="tablist" aria-label="Who made it">
          <button role="tab" aria-selected={tab === "mun"} className={tab === "mun" ? "on" : ""} onClick={() => setTab("mun")}>By MŪN</button>
          <button role="tab" aria-selected={tab === "community"} className={tab === "community" ? "on" : ""} onClick={() => setTab("community")}>Community</button>
        </div>
        {tab === "community" && (
          <div className="mx-seg sm" aria-label="Sort">
            {(["popular", "new"] as const).map((s) => (
              <button key={s} className={sort === s ? "on" : ""} onClick={() => setSort(s)}>{s === "popular" ? "Popular" : "New"}</button>
            ))}
            <Badge src={src} at={at} />
          </div>
        )}
      </div>
      <div className="mx-grid rv">
        {tab === "mun"
          ? OFFICIAL_TOOLS.map((t) => (
              <article key={t.name} className="mx-card mx-tool">
                <small>{t.cat}</small>
                <b>{t.name}</b>
                <p>{t.tag}</p>
              </article>
            ))
          : apps.map((a) => (
              <a key={a.slug} className="mx-card mx-tool" href={`${APP_URL}/apollo`} target="_blank" rel="noreferrer">
                {a.cover && <img src={a.cover} alt="" loading="lazy" />}
                <small>{a.category || "Community"}</small>
                <b>{a.name}</b>
                {a.tagline && <p>{a.tagline}</p>}
                <em>{a.owner && `@${a.owner} · `}{fmtNum(a.runs)} runs</em>
              </a>
            ))}
        {tab === "community" && !apps.length && <p className="mx-empty">Nothing published yet.</p>}
      </div>
    </section>
  );
}

/* ── models (live) ──────────────────────────────────────────────────────── */

const PAGE = 8;

function Models({ models, src, at }: { models: Model[]; src: Source; at: string }) {
  const s = useMemo(() => summarize(models), [models]);
  const [lab, setLab] = useState("");
  const [q, setQ] = useState("");
  const [free, setFree] = useState(false);
  const [n, setN] = useState(PAGE);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return models
      .filter((m) => (!lab || m.lab === lab) && (!free || m.free) && (!t || `${m.name} ${m.lab}`.toLowerCase().includes(t)))
      .sort((a, b) => Number(!!b.logo) - Number(!!a.logo) || b.ctx - a.ctx);
  }, [models, lab, q, free]);
  const vendors = s.vendors.filter((v) => v.logo);

  return (
    <section id="models" className="mx-sec">
      <Head k="05 · Models" title="Every lab, one place.">
        <p>
          The router chooses from the same library you can browse. <Badge src={src} at={at} />
        </p>
      </Head>
      <dl className="mx-stats rv">
        {[
          [fmtNum(s.total), "models"],
          [fmtNum(s.labs), "labs"],
          [fmtNum(s.free), "free"],
          [fmtCtx(s.maxCtx), "longest context"],
        ].map(([v, k]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mx-vendors rv">
        {vendors.map((v) => (
          <button key={v.lab} className={lab === v.lab ? "on" : ""} onClick={() => { setLab(lab === v.lab ? "" : v.lab); setN(PAGE); }} aria-pressed={lab === v.lab}>
            <img src={`/projects/mun/vendors/${v.logo}`} alt="" className={v.mono ? "mono" : ""} />
            {v.lab}
            <em>{v.count}</em>
          </button>
        ))}
      </div>
      <div className="mx-bar rv">
        <input type="search" placeholder={`Search ${fmtNum(models.length)} models`} value={q} onChange={(e) => { setQ(e.target.value); setN(PAGE); }} aria-label="Search models" />
        <label className="mx-check">
          <input type="checkbox" checked={free} onChange={(e) => { setFree(e.target.checked); setN(PAGE); }} />
          Free only
        </label>
        <span className="mx-count">{fmtNum(list.length)} shown</span>
      </div>
      <ul className="mx-list rv">
        {list.slice(0, n).map((m) => (
          <li key={m.id}>
            <span className="mx-logo">{m.logo ? <img src={`/projects/mun/vendors/${m.logo}`} alt="" className={m.mono ? "mono" : ""} /> : <i />}</span>
            <span className="mx-name"><b>{m.name}</b><small>{m.lab}</small></span>
            <span className="mx-tags">{m.vision && <em>vision</em>}{m.tools && <em>tools</em>}</span>
            <span className="mx-num">{fmtCtx(m.ctx)}</span>
            <span className="mx-num">{fmtUsd(m.inPrice)}</span>
          </li>
        ))}
        {!list.length && <li className="mx-empty">No models match.</li>}
      </ul>
      {list.length > n && (
        <button className="mx-more" onClick={() => setN(n + 24)}>Show more</button>
      )}
      <p className="mx-note">Context window, then input price per 1M tokens.</p>
    </section>
  );
}

const NAV_IDS = NAV.map(([id]) => id);

/* ── page ───────────────────────────────────────────────────────────────── */

export default function MunRouterPage() {
  const { models, modelSource, apps, appSource, sort, setSort, snapshotAt } = useMunData();
  const active = useActive(NAV_IDS);
  const intro = useIntroScroll();
  useStylesheets(FONT_CSS);
  useReveal();

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--bg", "#000");
    root.style.setProperty("--fg", "#f2f2f0");
    setMeta({
      title: "MŪN | Launch before lunch",
      description: "MŪN routes every prompt to the right model, builds tools from a description and publishes them to a marketplace.",
      canonical: "/mun-router",
    });
  }, []);

  return (
    <main className="mx">
      {/* intro: the original MŪN hero */}
      <div className="mx-visual" aria-hidden="true">
        <div ref={intro.vis} className="mx-sphere-wrap">
          <Sphere className="mx-sphere" />
        </div>
      </div>

      <div className="mx-overlay">
        <div ref={intro.scl} className="mx-socials">
          {SOCIALS.map((x) => (
            <a key={x.label} className="mx-btn-t2" href={x.href} target="_blank" rel="noreferrer" aria-label={x.label} style={{ "--brand": x.color } as React.CSSProperties}>
              {x.icon === "x" ? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              ) : (
                <i className={`bx ${x.icon}`} />
              )}
            </a>
          ))}
        </div>

        <div className="mx-focal">
          <div ref={intro.top} className="mx-fcl-top">
            <h1 className="mx-main">MŪN</h1>
            <div>
              <h2 className="mx-sub1">Launch before lunch.</h2>
              <p className="mx-sub2">Build full-stack apps with the power of AI</p>
            </div>
            <a className="mx-btn-t1" href={APP_URL} target="_blank" rel="noreferrer">get started</a>
          </div>

          <nav ref={intro.nav} className="mx-hnav" aria-label="Sections">
            {NAV.map(([id, label]) => (
              <a key={id} href={`#${id}`} className={(active || "home") === id ? "on" : ""}>{label}</a>
            ))}
          </nav>
        </div>
      </div>

      <section id="home" className="mx-home" aria-label="MŪN" />

      <ChatScene />
      <Bundles />
      <BuildScene />
      <Marketplace apps={apps} src={appSource} at={snapshotAt} sort={sort} setSort={setSort} />
      <Models models={models} src={modelSource} at={snapshotAt} />

      <footer className="mx-foot">
        <div className="rv">
          <h2>Chat. Route. Build. Publish.</h2>
          <a className="mx-btn solid" href={APP_URL} target="_blank" rel="noreferrer">Open MŪN</a>
        </div>
        <small>
          Interface recreated from the live app. Model and marketplace data come from MŪN’s public API. Routing figures are from{" "}
          <Link to="/research/beyond-best-single">the paper</Link>. <Link to="/">← Back to the story</Link>
        </small>
      </footer>
    </main>
  );
}
