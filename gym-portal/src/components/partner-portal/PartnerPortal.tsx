"use client";

import { FormEvent, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/useAuthStore";
import { COPY, type Lang } from "./copy";
import { PARTNER_GYMS, SHOW_SAMPLE_GYMS, pickGymImage, type PartnerGym } from "./network";
import "./partner-portal.css";

const ART = [
  "linear-gradient(135deg,#2B8A4B,#0C2416)",
  "linear-gradient(135deg,#8DBE2A,#2B8A4B)",
  "linear-gradient(135deg,#1F7A3F,#3F8230 60%,#8DBE2A)",
  "linear-gradient(135deg,#0F5A2D,#2B8A4B)",
  "linear-gradient(135deg,#3F8230,#14532B)",
];

// BookMyShow-style Udaipur landmark (City Palace, domes, archway, balconies & Lake Pichola ripples)
const UDAIPUR_ART =
  "M8 86H92 M12 89Q21.5 92.5 31 89 M38 89Q47.5 92.5 57 89 M64 89Q73.5 92.5 83 89 M12 80H88 M16 80V53 M84 80V53 M34 80V37H66V80 M42 80V64A8 8 0 0 1 58 64V80 M34 37H66 M34 37A16 13 0 0 1 66 37 M50 19V10 M49 9.5A1 1 0 1 1 51 9.5A1 1 0 1 1 49 9.5 M16 53H34 M16 53A9 8 0 0 1 34 53 M25 41V36 M21 61H29V70H21Z M66 53H84 M66 53A9 8 0 0 1 84 53 M75 41V36 M71 61H79V70H71Z M20 52.5V50.5 M28 52.5V50.5 M36 52.5V50.5 M44 52.5V50.5 M52 52.5V50.5 M60 52.5V50.5 M68 52.5V50.5 M76 52.5V50.5";


const MOUTH: Record<string, string> = {
  idle: "M104 144q16 14 32 0",
  em: "M100 142q20 20 40 0",
  pw: "M112 148a8 8 0 0116 0a8 8 0 01-16 0z",
  joy: "M96 138q24 34 48 0z",
  sad: "M104 154q16-14 32 0",
};

function usernameOk(value: string) {
  const trimmed = value.trim();
  return trimmed.length >= 3 && trimmed.length <= 64 && !/[\u0000-\u001F\u007F\s]/.test(trimmed);
}

export function PartnerPortal({ fontClass }: { fontClass: string }) {
  const router = useRouter();
  const login = useAuthStore((state) => state.login);
  const [lang, setLang] = useState<Lang>("en");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [method, setMethod] = useState<"password" | "passkey">("password");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [badField, setBadField] = useState<"username" | "password" | "">("");
  const [loading, setLoading] = useState(false);
  const [mascot, setMascot] = useState("");
  const [mouth, setMouth] = useState("idle");
  const [bubble, setBubble] = useState("b_idle");
  const [opening, setOpening] = useState(false);
  const [bubbleOn, setBubbleOn] = useState(true);
  const [marqueePause, setMarqueePause] = useState(false);
  const [liveGyms, setLiveGyms] = useState<PartnerGym[]>(PARTNER_GYMS);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
  const mascotRef = useRef<HTMLDivElement>(null);
  const pupilRef = useRef<SVGGElement>(null);

  const t = (key: string) => COPY[lang][key] ?? key;
  const usernameValid = usernameOk(username);
  const secretMin = method === "password" ? 8 : 6;
  const secretValid = secret.length >= secretMin && secret.length <= 72;
  const ready = usernameValid && secretValid;
  const charge = (usernameValid ? 50 : 0) + (secretValid ? 50 : 0);
  const cards = useMemo(() => [...liveGyms, ...liveGyms], [liveGyms]);
  const quoteWords = t("q_text").split(" ");
  const quoteHits = new Set(t("q_hl").split("|"));

  useEffect(() => {
    let active = true;
    fetch("/api/gyms?city=Udaipur&limit=50", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("HTTP " + res.status))))
      .then((data) => {
        if (!active) return;
        const rows = Array.isArray(data?.gyms) ? data.gyms : [];
        const mapped: PartnerGym[] = rows
          .filter((g: any) => g && g.name && !/test arena/i.test(String(g.name)))
          .map((g: any) => {
            const areaRaw =
              (typeof g.landmark === "string" && g.landmark.trim()) ||
              (typeof g.address === "string" ? g.address.split(",").slice(0, 2).join(", ").trim() : "") ||
              "Udaipur";
            const allFacilities = Array.isArray(g.facilities)
              ? g.facilities.filter((f: unknown): f is string => typeof f === "string" && f.trim().length > 0)
              : [];
            return {
              id: g.id,
              name: g.name,
              area: areaRaw.replace(/,?\s*Udaipur.*$/i, "").trim() || areaRaw,
              city: g.city || "Udaipur",
              image: pickGymImage(g),
              facilities: allFacilities.slice(0, 4),
              equipment: [],
              real: true,
            };
          });
        if (mapped.length > 0) {
          setLiveGyms(mapped);
        }
      })
      .catch(() => {
        // Keep seeded Udaipur partner gym list when offline or during build.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("zf_lang");
      if (saved === "hi" || saved === "en") setLang(saved);
    } catch {
      // Language stays English when storage is blocked.
    }
  }, []);

  useEffect(() => {
    setBubbleOn(false);
    const timer = window.setTimeout(() => setBubbleOn(true), 120);
    return () => window.clearTimeout(timer);
  }, [bubble, lang]);

  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      const pupil = pupilRef.current;
      const mascotNode = mascotRef.current;
      if (!pupil || !mascotNode) return;
      if (mascot === "pw" || document.activeElement?.id === "partner-username") return;
      const rect = mascotNode.getBoundingClientRect();
      const dx = event.clientX - (rect.left + rect.width / 2);
      const dy = event.clientY - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy) || 1;
      const reach = Math.min(7, dist / 40);
      pupil.style.transform = `translate(${(dx / dist) * reach}px, ${(dy / dist) * reach}px)`;
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, [mascot]);

  useEffect(() => {
    const nodes = document.querySelectorAll(".zf-portal .rv");
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  const lookAlongUsername = (value: string) => {
    const count = Math.min(value.length, 24);
    if (pupilRef.current) pupilRef.current.style.transform = `translate(${2 + count * 0.18}px, 5px)`;
  };

  const chooseLang = (next: Lang) => {
    setLang(next);
    setBubble("b_idle");
    try {
      localStorage.setItem("zf_lang", next);
    } catch {
      // The toggle still works for this visit.
    }
  };

  const fail = (message: string, field: "username" | "password") => {
    setError(message);
    setBadField(field);
    setMascot("sad");
    setMouth("sad");
    setBubble("b_err");
  };

  const signIn = async () => {
    const trimmed = username.trim();
    if (!usernameOk(trimmed)) {
      fail(t("e1"), "username");
      return;
    }
    if (secret.length < secretMin || secret.length > 72) {
      fail(method === "password" ? t("e2") : t("e3"), "password");
      return;
    }

    setLoading(true);
    setError("");
    setBadField("");
    try {
      const res = await fetch("/api/auth/portal/gym-signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          method === "passkey"
            ? { username: trimmed, passkey: secret }
            : { username: trimmed, password: secret },
        ),
      });
      let data: {
        message?: string;
        error?: string;
        token?: string;
        user?: { id?: string; name?: string; username?: string; role?: string };
      } = {};
      try {
        data = await res.json();
      } catch {
        throw new Error(res.status === 503 || res.status === 502 ? "The portal is starting. Try again in a moment." : "Could not reach the portal.");
      }
      if (!res.ok) {
        throw new Error(data.message || data.error || "Could not sign in.");
      }
      const user = data.user;
      if (!data.token || !user?.id || !user.name || !user.username || user.role !== "GYM_OWNER") {
        throw new Error("This portal is for gym partners.");
      }
      login({ id: user.id, name: user.name, username: user.username, role: "GYM_OWNER" }, data.token);
      setMascot("joy");
      setMouth("joy");
      setBubble("b_ok");
      setOpening(true);
      window.setTimeout(() => router.push("/dashboard"), 900);
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not sign in.", "password");
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void signIn();
  };

  const switchMethod = () => {
    setMethod((current) => (current === "password" ? "passkey" : "password"));
    setSecret("");
    setShowPassword(false);
    setBadField("");
    setError("");
    setMascot("");
    setMouth("idle");
    setBubble("b_idle");
  };

  return (
    <div className={`zf-portal ${fontClass}`} lang={lang}>
      <section className="s1" id="login">
        <div className="orb o1" />
        <div className="orb o2" />
        <div className="orb o3" />
        <div className="grid" />
        <div className="top">
          <div className="brand">
            <span className="logo" aria-hidden="true">
              <img src="/Zonofit_Logo_RemovedBackground.png" alt="" />
            </span>
            Zonofit <small>{t("tag")}</small>
          </div>
          <div className="lang" role="group" aria-label="Language">
            <button type="button" className={lang === "en" ? "on" : ""} onClick={() => chooseLang("en")}>EN</button>
            <button type="button" className={lang === "hi" ? "on" : ""} onClick={() => chooseLang("hi")}>हिं</button>
          </div>
        </div>

        <div className="wrap">
          <div className="l">
            <div className={`mas ${mascot}`} ref={mascotRef} aria-hidden="true">
              <div className={`bub${bubbleOn ? "" : " sw"}`}>{t(bubble)}</div>
              <svg viewBox="0 0 240 230">
                <defs>
                  <linearGradient id="zfp-body" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#9BC82F" />
                    <stop offset="1" stopColor="#3F8230" />
                  </linearGradient>
                </defs>
                <ellipse cx="120" cy="214" rx="72" ry="9" fill="rgba(0,0,0,.28)" />
                <g className="body">
                  <rect x="72" y="176" width="36" height="22" rx="11" fill="#0F2417" />
                  <rect x="132" y="176" width="36" height="22" rx="11" fill="#0F2417" />
                  <rect x="34" y="26" width="172" height="162" rx="48" fill="url(#zfp-body)" />
                  <rect x="34" y="26" width="172" height="162" rx="48" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="2" />
                  <path d="M58 70c0-10 8-18 20-18h104c-2 13-11 24-24 24H58z" fill="#fff" opacity=".96" />
                  <circle cx="70" cy="140" r="9" fill="#F5C84B" opacity=".55" />
                  <circle cx="170" cy="140" r="9" fill="#F5C84B" opacity=".55" />
                  <g className="eyew">
                    <circle cx="92" cy="108" r="19" fill="#fff" stroke="#14532B" strokeWidth="2.5" />
                    <circle cx="148" cy="108" r="19" fill="#fff" stroke="#14532B" strokeWidth="2.5" />
                  </g>
                  <g className="pup" ref={pupilRef}>
                    <circle cx="92" cy="108" r="9" fill="#0F2417" />
                    <circle cx="148" cy="108" r="9" fill="#0F2417" />
                    <circle cx="95" cy="104" r="3" fill="#fff" />
                    <circle cx="151" cy="104" r="3" fill="#fff" />
                  </g>
                  <path d={MOUTH[mouth]} fill={mouth === "joy" || mouth === "pw" ? "#0F2417" : "none"} stroke="#0F2417" strokeWidth="5" strokeLinecap="round" />
                  <g className="hand hl">
                    <circle cx="50" cy="190" r="20" fill="#F3FBDD" stroke="#1F5A31" strokeWidth="3.5" />
                    <path d="M42 184v-5M50 182v-7M58 184v-5" stroke="#1F5A31" strokeWidth="3" strokeLinecap="round" fill="none" />
                  </g>
                  <g className="hand hr">
                    <circle cx="190" cy="190" r="20" fill="#F3FBDD" stroke="#1F5A31" strokeWidth="3.5" />
                    <path d="M182 184v-5M190 182v-7M198 184v-5" stroke="#1F5A31" strokeWidth="3" strokeLinecap="round" fill="none" />
                  </g>
                </g>
              </svg>
            </div>
            <h1>{t("h1")}</h1>
            <p>{t("h1p")}</p>
          </div>

          <form className="card" onSubmit={onSubmit} noValidate>
            <div className="charge" style={{ width: `${charge}%` }} />
            <h2>{t("wl")}</h2>
            <p className="sub">{t("sub")}</p>
            <div className={`f${usernameValid ? " v" : ""}${badField === "username" ? " bad" : ""}`}>
              <input
                id="partner-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder=" "
                value={username}
                aria-label={t("le")}
                onFocus={() => { setMascot(""); setMouth("em"); setBubble("b_em"); lookAlongUsername(username); }}
                onChange={(event) => { setUsername(event.target.value); setBadField(""); setError(""); lookAlongUsername(event.target.value); if (usernameOk(event.target.value) && secret.length >= secretMin) setBubble("b_ready"); }}
              />
              <label htmlFor="partner-username">{t("le")}</label>
              <span className="ok" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </span>
            </div>
            <div className={`f${badField === "password" ? " bad" : ""}`}>
              <input
                id="partner-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder=" "
                value={secret}
                aria-label={method === "passkey" ? t("lk") : t("lp")}
                onFocus={() => { setMascot(showPassword ? "peek" : "pw"); setMouth("pw"); setBubble(showPassword ? "b_peek" : "b_pw"); }}
                onChange={(event) => { setSecret(event.target.value); setBadField(""); setError(""); if (usernameValid && event.target.value.length >= secretMin && event.target.value.length <= 72) setBubble("b_ready"); }}
              />
              <label htmlFor="partner-password">{method === "passkey" ? t("lk") : t("lp")}</label>
              <button
                type="button"
                className="eye"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => {
                  setShowPassword((current) => !current);
                  setMascot(showPassword ? "pw" : "peek");
                  setBubble(showPassword ? "b_pw" : "b_peek");
                }}
              >
                <svg className="i" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z" /></svg>
              </button>
            </div>
            <button type="button" className="alt" onClick={switchMethod}>
              {method === "password" ? t("usePasskey") : t("usePassword")}
            </button>
            <div className="err" role="alert">{error}</div>
            <div className="row">
              <label className="sw">
                <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                <i />
                <span>{t("rm")}</span>
              </label>
            </div>
            <button className={`go${ready && !loading ? " ready" : ""}${loading ? " busy" : ""}`} type="submit" disabled={loading}>
              <span className="tx">{t("si")}</span>
              <span className="sp" />
            </button>
            <div className="help">
              <span>{t("hp")}</span>
              <a href="mailto:zonofitofficial@gmail.com">{t("hp2")}</a>
              <Link href="/auth/signup">{t("join")}</Link>
            </div>
          </form>
        </div>
        <div className="sec">
          <svg className="i" viewBox="0 0 24 24" style={{ width: 15, height: 15 }}><path d="M6 11h12v9H6zM8 11V8a4 4 0 018 0v3" /></svg>
          <span>{t("secure")}</span>
        </div>
        <a className="cue" href="#net">
          <span>{t("cue")}</span>
          <svg className="i" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg>
        </a>
      </section>

      <section className="s2" id="net">
        <div className="in">
          <div className="rv">
            <div className="eyebrow">{t("c_e")}</div>
            <h2>{t("c_h")}</h2>
          </div>
          <article className="hp rv">
            <div className="hp-t">
              <span className="live"><i />{t("live")}</span>
              <h3>{t("c_city")}</h3>
              <p>{t("c_lp")}</p>
              <div className="stub"><span>ZONOFIT</span><span>PARTNER NETWORK</span><span>UDAIPUR</span></div>
            </div>
            <svg className="hp-a" viewBox="0 0 100 100" aria-hidden="true">
              <defs>
                <linearGradient id="zfp-art" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#b6e86a" />
                  <stop offset="45%" stopColor="#8dbe2a" />
                  <stop offset="100%" stopColor="#2b8a4b" />
                </linearGradient>
              </defs>
              <path d={UDAIPUR_ART} stroke="url(#zfp-art)" />
            </svg>
          </article>
          <div className="mqh rv"><h3>{t("mq_h")}</h3></div>
          <div
            id="partner-gyms"
            className={`mq rv${marqueePause ? " pause" : ""}`}
            onTouchStart={() => setMarqueePause(true)}
            onTouchEnd={() => window.setTimeout(() => setMarqueePause(false), 1500)}
          >
            <div className="mqt">
              {cards.map((gym, index) => {
                const photoKey = gym.id || gym.name;
                const photoUrl = brokenPhotos[photoKey] ? null : gym.image;
                return (
                  <article className="gp" key={`${photoKey}-${index}`}>
                    <div className="ph" style={{ background: ART[index % ART.length] }}>
                      {photoUrl ? (
                        <>
                          <img
                            src={photoUrl}
                            alt={gym.name}
                            className="ph-img"
                            loading="lazy"
                            onError={() => setBrokenPhotos((prev) => ({ ...prev, [photoKey]: true }))}
                          />
                          <div className="ph-scrim" />
                        </>
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" width="70" height="70">
                          <path d="M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12" />
                        </svg>
                      )}
                      <span className="pt">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4" /></svg>
                        {t("partner")}
                      </span>
                      {!gym.real && SHOW_SAMPLE_GYMS ? <span className="sm">{t("sample")}</span> : null}
                    </div>
                    <div className="bd">
                      <b>{gym.name}</b>
                      <small>{gym.area}, {gym.city || "Udaipur"}</small>
                      <div className="ch">
                        {[...gym.facilities, ...gym.equipment].map((tag) => <span key={tag}>{tag}</span>)}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="s3">
        <div className="in quote-wrap">
          <figure className="q rv">
            <div className="qm" aria-hidden="true">&ldquo;</div>
            <blockquote>
              {quoteWords.map((word, index) => (
                <span
                  key={`${word}-${index}`}
                  className={quoteHits.has(word.replace(/[.,।]/g, "")) ? "hl" : undefined}
                  style={{ "--i": index } as CSSProperties}
                >
                  {word}
                </span>
              ))}
            </blockquote>
            <figcaption>
              <span className="lg" aria-hidden="true">
                <img src="/Zonofit_Logo_RemovedBackground.png" alt="" />
              </span>
              <span>{t("q_by")}</span>
            </figcaption>
            <div className="qc">
              <span><svg className="i" viewBox="0 0 24 24"><path d="M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2" /></svg><b>{t("qc1")}</b></span>
              <span><svg className="i" viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4" /></svg><b>{t("qc2")}</b></span>
              <span><svg className="i" viewBox="0 0 24 24"><path d="M7 4h10M7 9h10M7 4c5 0 6 5 0 5l7 8" /></svg><b>{t("qc3")}</b></span>
            </div>
          </figure>
          <div className="back rv">
            <span>{t("bk")}</span>
            <a href="#login">{t("bk2")}<svg className="i" viewBox="0 0 24 24"><path d="M18 15l-6-6-6 6" /></svg></a>
          </div>
        </div>
      </section>
      <footer>Zonofit · {t("foot")}</footer>

      <div className={`wipe${opening ? " on" : ""}`} />
      <div className={`done${opening ? " on" : ""}`}>
        <div className="logo">
          <img src="/Zonofit_Logo_RemovedBackground.png" alt="" />
        </div>
        <h2>{t("dh")}</h2>
        <p>{t("dp")}</p>
      </div>
    </div>
  );
}
