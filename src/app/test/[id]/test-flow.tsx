"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { PublicStudy, VariantId } from "@/types/study";

type Step = "intro" | "exposure" | "impression" | "ratings" | "thanks";
const exposureMs = 5000;
const impressionQuestion = "What stood out most, and what do you think this product is promising?";
const ratingFields = [
  { key: "clarityScore", label: "Clarity", hint: "How clearly does the pack communicate what the product is and promises?" },
  { key: "appealScore", label: "Appeal", hint: "How appealing is this packaging to you?" },
  { key: "credibilityScore", label: "Credibility", hint: "How believable are the claims or cues on the pack?" },
] as const;
type Ratings = Record<(typeof ratingFields)[number]["key"], number>;

async function jsonRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...options });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) throw new Error(payload?.error || "The test could not reach the server. Try again.");
  return payload;
}

function post<T>(url: string, body: object) {
  return jsonRequest<T>(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

export default function TestFlow({ id, variant }: { id: string; variant: VariantId }) {
  const endpoint = "/api/public/studies/" + encodeURIComponent(id);
  const query = "?variant=" + variant;
  const [study, setStudy] = useState<PublicStudy>();
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [step, setStep] = useState<Step>("intro");
  const [seconds, setSeconds] = useState(5);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [firstImpression, setFirstImpression] = useState("");
  const [mcqAnswers, setMcqAnswers] = useState<Record<number, string>>({});
  const [scores, setScores] = useState<Ratings>({ clarityScore: 0, appealScore: 0, credibilityScore: 0 });
  const [scoreReason, setScoreReason] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const submissionId = useRef("");
  const image = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    jsonRequest<PublicStudy>(endpoint + query, { signal: controller.signal })
      .then(setStudy)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load the test.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, query, loadAttempt]);

  useEffect(() => { heading.current?.focus(); }, [step]);

  useEffect(() => {
    if (step !== "exposure") return;
    let finishTimer: number | undefined;
    let interval: number | undefined;
    const imageNode = image.current;
    const interrupt = () => {
      setError("The image was hidden before the timer ended. Start again for a full five seconds.");
      setStep("intro");
    };
    const onVisibility = () => { if (document.hidden) interrupt(); };
    const finish = () => {
      if (document.hidden) { interrupt(); return; }
      setSeconds(0);
      setStep("impression");
    };
    const start = () => {
      if (document.hidden) { interrupt(); return; }
      const deadline = performance.now() + exposureMs;
      interval = window.setInterval(() => {
        const remaining = Math.ceil((deadline - performance.now()) / 1000);
        if (remaining <= 0) finish();
        else setSeconds(remaining);
      }, 100);
      finishTimer = window.setTimeout(finish, exposureMs);
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (imageNode?.complete && imageNode.naturalWidth) start();
    else imageNode?.addEventListener("load", start, { once: true });
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      imageNode?.removeEventListener("load", start);
      window.clearInterval(interval);
      window.clearTimeout(finishTimer);
    };
  }, [step]);

  function startTest() {
    setError("");
    setSeconds(5);
    setStep("exposure");
  }

  function rememberImpression(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!firstImpression.trim()) { setError("Enter your first impression to continue."); return; }
    setError("");
    setStep("ratings");
  }

  async function submitRatings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    const ratings = { firstImpression, ...scores, scoreReason };
    try {
      if (!question) {
        const result = await post<{ question: string }>(endpoint + "/followup" + query, ratings);
        setQuestion(result.question);
      } else {
        if (!answer.trim()) { setError("Answer the follow-up question before submitting."); return; }
        if (!submissionId.current) submissionId.current = crypto.randomUUID();
        await post(endpoint + "/responses" + query, {
          ...ratings, submissionId: submissionId.current, followupQuestion: question, followupAnswer: answer,
          ...(study?.human_mcq_questions?.length ? {
            mcqAnswers: study.human_mcq_questions.map((_, index) => mcqAnswers[index] || null),
          } : {}),
        });
        setStep("thanks");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const titles = {
    intro: "5-second packaging test", exposure: "Look at the packaging",
    impression: "Your first impression", ratings: "Take a closer look", thanks: "Thank you",
  };
  const pack = (timed = false) => study && (
    <div className="pack-preview">
      <img
        ref={timed ? image : undefined}
        src={study.image_data_url}
        alt="Front of the packaging under review"
        style={{ height: "auto", maxHeight: "min(55vh, 460px)" }}
        onError={timed ? () => {
          setError("The packaging image could not load. Try starting again.");
          setStep("intro");
        } : undefined}
      />
    </div>
  );

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <span className="brand"><span className="brand-icon" aria-hidden="true"><i /><i /></span>shelfnotes<span className="brand-period">.</span></span>
        </div>
      </header>
      <main className="container workspace" style={{ maxWidth: step === "ratings" ? 960 : 720 }}>
        <div className="folder-shell"><div className="inner-paper" style={{
          background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 16,
          padding: "clamp(18px, 5vw, 40px)",
        }}>
          <div className="paper-heading"><div>
            <h1 ref={heading} tabIndex={-1} style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>{titles[step]}</h1>
            {step === "intro" && study && <p>{study.product_category}</p>}
          </div></div>
          {error && <p className="notice" role="alert">{error}</p>}
          {step === "intro" && (loading ? <p role="status">Loading the test…</p> : study ? (
            <>
              <p>You’ll see the package for five seconds, then describe what you remember. You’ll see it again to rate it and answer one follow-up.</p>
              <p>Your response is anonymous. Please omit names or other identifying details. Short excerpts may appear in the study findings.</p>
              <div className="paper-actions"><button className="button dark" onClick={startTest}>Start 5-Second Test</button></div>
            </>
          ) : (
            <button className="button outline" onClick={() => { setError(""); setLoading(true); setLoadAttempt(n => n + 1); }}>Try again</button>
          ))}
          {step === "exposure" && <><p aria-label="Seconds remaining">{seconds}s</p>{pack(true)}</>}
          {step === "impression" && (
            <form onSubmit={rememberImpression}>
              <p className="field-note">0s · The image is hidden.</p>
              <div className="field"><label htmlFor="impression">{impressionQuestion}</label>
                <textarea id="impression" rows={4} required maxLength={600} value={firstImpression} onChange={e => setFirstImpression(e.target.value)} />
              </div>
              {study?.human_mcq_questions?.map(({ question, options }, index) => (
                <div className="field" key={index}>
                  <label htmlFor={`recall-${index}`}>{question}</label>
                  <select id={`recall-${index}`} value={mcqAnswers[index] ?? ""}
                    onChange={event => setMcqAnswers(previous => ({ ...previous, [index]: event.target.value }))}>
                    <option value="">Choose an answer (optional)</option>
                    {options.map(option => <option key={option} value={option}>{option}</option>)}
                  </select>
                </div>
              ))}
              <div className="paper-actions"><button className="button dark">Continue to ratings</button></div>
            </form>
          )}
          {step === "ratings" && (
            <div className="brief-grid">
              <div>{pack()}</div>
              <form onSubmit={submitRatings}>
                {ratingFields.map(({ key, label, hint }) => (
                  <div className="field" key={key}>
                    <label htmlFor={key}>{label}</label>
                    <select id={key} required value={scores[key] || ""} disabled={busy || !!question} aria-describedby={key + "-hint"}
                      onChange={e => setScores(previous => ({ ...previous, [key]: Number(e.target.value) }))}>
                      <option value="">Choose a score</option>
                      {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}{n === 1 ? " — Very low" : n === 5 ? " — Very high" : ""}</option>)}
                    </select>
                    <small id={key + "-hint"}>{hint}</small>
                  </div>
                ))}
                <div className="field"><label htmlFor="score-reason">What influenced your ratings? (optional)</label>
                  <textarea id="score-reason" maxLength={300} value={scoreReason} disabled={busy || !!question} onChange={e => setScoreReason(e.target.value)} />
                </div>
                {question && <div className="field"><label htmlFor="followup">{question}</label>
                  <textarea id="followup" required maxLength={600} value={answer} disabled={busy} onChange={e => setAnswer(e.target.value)} />
                </div>}
                <button className="button dark" disabled={busy}>
                  {busy ? (question ? "Saving response…" : "Preparing follow-up…") : (question ? "Submit anonymous response" : "Get follow-up question")}
                </button>
              </form>
            </div>
          )}
          {step === "thanks" && <p>Your anonymous response has been saved. You can close this page.</p>}
        </div></div>
      </main>
    </>
  );
}
