import { useEffect, useState } from "react";
import { SNAPSHOT_AT, SNAP_APPS, SNAP_MODELS } from "./snapshot";

/* ── live data ──────────────────────────────────────────────────────────────
   MŪN's public API (CORS open, no auth). Order of preference:
   sessionStorage cache → network → bundled snapshot. */

const API = "https://mun-production-9b8c.up.railway.app";
const CACHE_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 8000;

export type Source = "live" | "snapshot";

export interface Model {
  id: string;
  lab: string;
  logo: string | null;
  mono: boolean;
  name: string;
  ctx: number;
  vision: boolean;
  free: boolean;
  tools: boolean;
  /** USD per 1M input tokens; null when the price is variable or unknown. */
  inPrice: number | null;
}

export interface App {
  slug: string;
  name: string;
  tagline: string;
  category: string;
  cover: string;
  runs: number;
  owner: string;
  published: string;
}

export interface Summary {
  total: number;
  labs: number;
  free: number;
  vision: number;
  maxCtx: number;
  vendors: { lab: string; count: number; logo: string | null; mono: boolean }[];
}

async function getJSON<T>(path: string): Promise<T> {
  const key = `mun:${path}`;
  try {
    const hit = JSON.parse(sessionStorage.getItem(key) || "null");
    if (hit && Date.now() - hit.t < CACHE_MS) return hit.d as T;
  } catch {
    /* storage unavailable */
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API}${path}`, { signal: ctl.signal, headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as T;
    try {
      sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), d: data }));
    } catch {
      /* quota */
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

const LABS: Record<string, string> = {
  openai: "OpenAI", anthropic: "Anthropic", google: "Google", meta: "Meta", "meta-llama": "Meta", mistralai: "Mistral",
  deepseek: "DeepSeek", qwen: "Qwen", nvidia: "NVIDIA", "x-ai": "xAI", microsoft: "Microsoft", cohere: "Cohere",
  perplexity: "Perplexity", moonshotai: "Moonshot", amazon: "Amazon", "z-ai": "Z.ai",
};
const LOGOS: Record<string, string> = {
  OpenAI: "openai.svg", Anthropic: "anthropic.svg", Google: "google-color.svg", Meta: "meta-color.svg", Mistral: "mistral-color.svg",
  DeepSeek: "deepseek-color.svg", Qwen: "qwen-color.svg", NVIDIA: "nvidia-color.svg", xAI: "xai.svg", Microsoft: "microsoft-color.svg",
  Cohere: "cohere-color.svg", Perplexity: "perplexity-color.svg", Moonshot: "moonshot.svg", Amazon: "bedrock-color.svg",
};
const MONO = new Set(["openai.svg", "anthropic.svg", "xai.svg", "moonshot.svg"]);

const labOf = (id: string) => {
  const slug = id.split("/")[0];
  return LABS[slug] ?? slug.replace(/(^|[-_])(\w)/g, (_, a: string, c: string) => (a ? " " : "") + c.toUpperCase());
};

function toModel(id: string, name: string, ctx: number, vision: unknown, free: unknown, tools: unknown, prompt: unknown): Model {
  const lab = labOf(id);
  const logo = LOGOS[lab] ?? null;
  const p = typeof prompt === "number" && prompt >= 0 ? prompt * 1e6 : null;
  return {
    id, lab, logo, mono: logo ? MONO.has(logo) : false,
    name: String(name).replace(/^[^:]+:\s*/, ""),
    ctx: Number(ctx) || 0, vision: !!vision, free: !!free, tools: !!tools,
    inPrice: free ? 0 : p,
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const toApp = (a: any): App => ({
  slug: String(a.slug ?? ""),
  name: String(a.name ?? ""),
  tagline: String(a.tagline ?? ""),
  category: String(a.category ?? ""),
  cover: typeof a.cover_url === "string" && /^https:\/\//.test(a.cover_url) ? a.cover_url : "",
  runs: Number(a.run_count) || 0,
  owner: a.owner?.handle ? String(a.owner.handle) : "",
  published: String(a.published_at ?? ""),
});

export function summarize(models: Model[]): Summary {
  const by = new Map<string, Model[]>();
  for (const m of models) by.set(m.lab, [...(by.get(m.lab) ?? []), m]);
  const vendors = [...by].map(([lab, ms]) => ({ lab, count: ms.length, logo: ms[0].logo, mono: ms[0].mono }))
    .sort((a, b) => Number(!!b.logo) - Number(!!a.logo) || b.count - a.count);
  return {
    total: models.length,
    labs: by.size,
    free: models.filter((m) => m.free).length,
    vision: models.filter((m) => m.vision).length,
    maxCtx: Math.max(0, ...models.map((m) => m.ctx)),
    vendors,
  };
}

const snapModels = () => SNAP_MODELS.map((r) => toModel(r[0], r[1], r[2], r[3], r[4], r[5], r[6]));
const sortApps = (apps: App[], sort: "popular" | "new") =>
  [...apps].sort((a, b) => (sort === "new" ? (b.published > a.published ? 1 : -1) : b.runs - a.runs));

/** First render uses the snapshot; live data replaces it as soon as it lands. */
export function useMunData() {
  const [models, setModels] = useState<Model[]>(snapModels);
  const [modelSource, setModelSource] = useState<Source>("snapshot");
  const [apps, setApps] = useState<App[]>(() => sortApps(SNAP_APPS.map(toApp), "popular"));
  const [appSource, setAppSource] = useState<Source>("snapshot");
  const [sort, setSort] = useState<"popular" | "new">("popular");

  useEffect(() => {
    let alive = true;
    getJSON<any[]>("/models")
      .then((raw) => {
        if (!alive || !Array.isArray(raw) || !raw.length) return;
        setModels(raw.map((x) => toModel(x.id, x.name, x.context, x.vision, x.free, x.tools, x.fees?.prompt)));
        setModelSource("live");
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    getJSON<{ apps: any[] }>(`/marketplace/apps?sort=${sort}`)
      .then((d) => {
        if (!alive || !Array.isArray(d?.apps)) return;
        setApps(d.apps.map(toApp));
        setAppSource("live");
      })
      .catch(() => {
        if (alive) setApps((prev) => sortApps(prev, sort));
      });
    return () => {
      alive = false;
    };
  }, [sort]);

  return { models, modelSource, apps, appSource, sort, setSort, snapshotAt: SNAPSHOT_AT };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/* ── copy, read off the live app ─────────────────────────────────────────── */

export const BUNDLES: [string, string][] = [
  ["Auto", "Makes anything you ask for. Splits the request across as many specialist models as it needs."],
  ["Everyday", "Everyday help, productivity and balanced reasoning. Leans toward a specialist when a question calls for one."],
  ["Research", "Academic research, source evaluation and factual verification."],
  ["Developer", "Coding, debugging, software architecture and engineering."],
  ["Mathematics", "Mathematics, proofs, quantitative reasoning and calculation."],
  ["Science", "Physics, chemistry, biology and scientific reasoning."],
  ["Medicine & Health", "Biomedical research, medical education and health information."],
  ["Writing", "Professional, academic, technical and creative writing."],
  ["Creative", "Design, brainstorming, branding and creative production."],
  ["Photography & Film", "Photography, cinematography, lighting and color science."],
  ["Business", "Business strategy, entrepreneurship and market analysis."],
  ["Data & Analytics", "Statistical analysis, SQL, forecasting and data interpretation."],
  ["Learning & Tutoring", "Education, personalized explanations and guided learning."],
  ["Cybersecurity", "Defensive security, security engineering and threat analysis."],
  ["Advanced Reasoning", "Complex analytical, multi-step and cross-domain problems."],
];

export const OFFICIAL_TOOLS = [
  { name: "Chapter Visualizer", cat: "Education", tag: "Turn dense reading into an outline, glossary, and flip-card deck." },
  { name: "ATS Resume Builder", cat: "Education", tag: "Build a clean, ATS-safe resume with a live consensus critique." },
  { name: "Degree Audit & Planner", cat: "Education", tag: "Turn a transcript into a real course plan for your school." },
  { name: "Vocal", cat: "Create", tag: "Turn text into lifelike speech with ElevenLabs voices." },
  { name: "Live", cat: "Create", tag: "Hears your call and sees your screen, then answers on a private overlay." },
  { name: "Studio", cat: "Create", tag: "Images, mockups and illustrations from the single best model in your lineup." },
  { name: "Replica", cat: "Build", tag: "Clone an app's features and flows, never its code or brand." },
  { name: "Job Finder & App Assist", cat: "Education", tag: "Search real listings, draft a tailored application packet." },
  { name: "Org & Club Connector", cat: "Education", tag: "Describe yourself and get AI-matched campus org archetypes." },
];

export const BUILD_STEPS: [string, string][] = [
  ["Plan", "Turns your idea into a build plan."],
  ["Build", "Writes it on the best model for the job."],
  ["Test", "Runs it before you see it."],
  ["Fix", "Repairs what broke and hands it back."],
];

export const fmtNum = (n: number) => n.toLocaleString("en-US");
export const fmtCtx = (c: number) => (c >= 1e6 ? `${+(c / 1e6).toFixed(1)}M` : `${Math.round(c / 1000)}K`);
export const fmtUsd = (v: number | null) =>
  v == null ? "varies" : v === 0 ? "free" : v < 1 ? `$${v.toFixed(2)}` : `$${v.toFixed(v < 10 ? 2 : 1)}`;
