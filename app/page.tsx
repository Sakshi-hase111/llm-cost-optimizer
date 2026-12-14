


"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { models } from "@/lib/models";
import { calculate, Workload } from "@/lib/cost";

type SharedResult = {
  id: string;
  provider: string;
  model: string;
  recommendedModel: string;
  currentCost: number;
  optimizedCost: number;
  monthlySavings: number;
};

type SharedReport = {
  share_id: string;
  workload: Workload[];
  results: SharedResult[];
  created_at: string;
};

const initial: Workload = {
  id: "1",
  provider: "OpenAI",
  model: "GPT-4o",
  requests: 40000,
  inputTokens: 1200,
  outputTokens: 300,
  task: "chat",
  quality: "good enough",
  cacheShare: 30,
  batchShare: 10,
};

const money = (n: number) =>
  "$" + (Number(n) || 0).toFixed(2);

export default function Home() {
  const [lines, setLines] = useState<Workload[]>([initial]);
  const [notice, setNotice] = useState("");
  const [description, setDescription] = useState("");

  const [shareLoading, setShareLoading] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);

  const [sharedReportId, setSharedReportId] = useState<string | null>(null);
  const [sharedReport, setSharedReport] = useState<SharedReport | null>(null);

  // Lead capture states
  const [savedShareId, setSavedShareId] = useState<string | null>(null);
  const [leadEmail, setLeadEmail] = useState("");
  const [leadLoading, setLeadLoading] = useState(false);
  const [leadNotice, setLeadNotice] = useState("");

  // Load saved workloads
  useEffect(() => {
    const saved = localStorage.getItem("tokenwise-workloads");

    if (saved) {
      try {
        const parsed = JSON.parse(saved);

        if (Array.isArray(parsed) && parsed.length > 0) {
          setLines(parsed);
        }
      } catch {
        console.error("Unable to load saved workloads");
      }
    }
  }, []);

  // Save workloads in local storage
  useEffect(() => {
    localStorage.setItem(
      "tokenwise-workloads",
      JSON.stringify(lines)
    );
  }, [lines]);

  // Load a shared report from Supabase
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get("share_id");

    if (!shareId) return;

    setSharedReportId(shareId);
    setReportLoading(true);

    async function fetchReport() {
      try {
        const response = await fetch(
          `/api/reports?share_id=${encodeURIComponent(shareId ?? "")}`
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.details || data.error || "Report not found."
          );
        }

        setSharedReport(data.report);
      } catch (error) {
        setNotice(
          error instanceof Error
            ? error.message
            : "Unable to load report."
        );
      } finally {
        setReportLoading(false);
      }
    }

    fetchReport();
  }, []);

  // Calculate costs and recommendations
  const results = useMemo(
    () =>
      lines.map((line) => {
        const current =
          models.find(
            (m) =>
              m.provider === line.provider &&
              m.name === line.model
          ) || models[0];

        const alternatives = models
          .filter(
            (m) =>
              m.name !== current.name &&
              (line.quality === "must stay frontier"
                ? m.tier === "frontier"
                : true)
          )
          .sort(
            (a, b) =>
              a.input + a.output - (b.input + b.output)
          );

        const recommended = alternatives[0] || current;

        return {
          line,
          current,
          recommended,
          result: calculate(line, current, recommended),
        };
      }),
    [lines]
  );

  const totalCurrent = results.reduce(
    (s, x) => s + x.result.currentCost,
    0
  );

  const totalOptimized = results.reduce(
    (s, x) => s + x.result.optimizedCost,
    0
  );

  const totalSavings = totalCurrent - totalOptimized;

  // Update workload
  function update(id: string, patch: Partial<Workload>) {
    setLines((old) =>
      old.map((x) =>
        x.id === id ? { ...x, ...patch } : x
      )
    );
  }

  // Add workload
  function add() {
    const firstModel = models[0];

    setLines((old) => [
      ...old,
      {
        ...initial,
        id: crypto.randomUUID(),
        provider: firstModel.provider,
        model: firstModel.name,
        requests: 10000,
        inputTokens: 1000,
        outputTokens: 500,
      },
    ]);

    setNotice("New workload added successfully.");
  }

  // Remove workload
  function remove(id: string) {
    if (lines.length === 1) {
      setNotice("At least one workload is required.");
      return;
    }

    setLines((old) => old.filter((x) => x.id !== id));
    setNotice("Workload removed successfully.");
  }

  // Manual intake
  function startManualEntry() {
    if (!description.trim()) {
      setNotice(
        "Please enter a short workload note, then fill in the details below."
      );
      return;
    }

    setNotice(
      "Your description is saved as a reference. Please enter the exact workload values manually below. No AI API is used."
    );
  }

  // Save report to Supabase and copy public link
  async function share() {
    setShareLoading(true);
    setNotice("");
    setSavedShareId(null);
    setLeadNotice("");

    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          workload: lines,
          results: results.map((x) => ({
            id: x.line.id,
            provider: x.current.provider,
            model: x.current.name,
            recommendedModel: x.recommended.name,
            currentCost: x.result.currentCost,
            optimizedCost: x.result.optimizedCost,
            monthlySavings: x.result.monthlySavings,
          })),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.details || data.error || "Unable to save report."
        );
      }

      if (!data.report?.share_id) {
        throw new Error("Share ID was not returned by the server.");
      }

      const shareId = data.report.share_id;

      const shareUrl =
        `${window.location.origin}/?share_id=${shareId}`;

      await navigator.clipboard.writeText(shareUrl);

      setSavedShareId(shareId);

      setNotice(
        "Report saved to Supabase. Share link copied successfully!"
      );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Unable to save or share report."
      );
    } finally {
      setShareLoading(false);
    }
  }

  // Save lead email to Supabase
  async function saveLead(
    event: FormEvent<HTMLFormElement>,
    shareId: string
  ) {
    event.preventDefault();

    if (!leadEmail.trim()) {
      setLeadNotice("Please enter your email address.");
      return;
    }

    setLeadLoading(true);
    setLeadNotice("");

    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: leadEmail.trim(),
          shareId,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.details || data.error || "Unable to save email."
        );
      }

      setLeadNotice("Success! Your email has been saved.");
      setLeadEmail("");
    } catch (error) {
      setLeadNotice(
        error instanceof Error
          ? error.message
          : "Unable to save your email."
      );
    } finally {
      setLeadLoading(false);
    }
  }

  // Public shared report page
  if (sharedReportId) {
    return (
      <main className="shell">
        <nav>
          <div className="brand">◈ TokenWise</div>
          <span>SHARED REPORT</span>
        </nav>

        <section className="hero">
          <div className="eyebrow">TOKENWISE REPORT</div>
          <h1>
            Shared Optimization
            <br />
            <em>Report</em>
          </h1>
          <p>
            View the saved LLM workload and cost optimization results.
          </p>
        </section>

        <section className="panel">
          {reportLoading ? (
            <h2>Loading shared report...</h2>
          ) : sharedReport ? (
            <>
              <div className="sectionHead">
                <div>
                  <div className="eyebrow">REPORT DETAILS</div>
                  <h2>Saved Report</h2>
                </div>
              </div>

              <p>
                <strong>Share ID:</strong> {sharedReport.share_id}
              </p>

              <p>
                <strong>Created:</strong>{" "}
                {new Date(sharedReport.created_at).toLocaleString()}
              </p>

              <h2>Workload Details</h2>

              {sharedReport.workload.map((item) => (
                <div className="workload" key={item.id}>
                  <div className="workloadTitle">
                    {item.provider} - {item.model}
                  </div>

                  <p>Requests / month: {item.requests}</p>
                  <p>Input tokens / request: {item.inputTokens}</p>
                  <p>Output tokens / request: {item.outputTokens}</p>
                  <p>Task type: {item.task}</p>
                  <p>Quality: {item.quality}</p>
                </div>
              ))}

              <h2>Optimization Results</h2>

              {sharedReport.results.map((item, index) => (
                <div className="result" key={item.id || index}>
                  <div>
                    <b>{item.provider} - {item.model}</b>

                    <p>
                      Recommended:{" "}
                      <strong>{item.recommendedModel}</strong>
                    </p>

                    <p>
                      Current Cost: {money(item.currentCost)}
                    </p>

                    <p>
                      Optimized Cost: {money(item.optimizedCost)}
                    </p>
                  </div>

                  <div className="saving">
                    {money(item.monthlySavings)}
                    <small>/ month saved</small>
                  </div>
                </div>
              ))}

              <p className="disclaimer">
                Estimates only. Model prices and savings are illustrative.
                Verify official provider pricing before making decisions.
              </p>

              <div className="sectionHead">
                <div>
                  <div className="eyebrow">STAY CONNECTED</div>
                  <h2>Get in touch</h2>
                </div>
              </div>

              <p>
                Enter your email to share your interest in this report.
              </p>

              <form onSubmit={(event) => saveLead(event, sharedReportId)}>
                <label htmlFor="shared-lead-email">Email Address</label>

                <input
                  id="shared-lead-email"
                  type="email"
                  value={leadEmail}
                  onChange={(e) => setLeadEmail(e.target.value)}
                  placeholder="Enter your email address"
                  required
                />

                <button type="submit" disabled={leadLoading}>
                  {leadLoading ? "Saving..." : "Submit Email"}
                </button>
              </form>

              {leadNotice && (
                <p className="notice">{leadNotice}</p>
              )}
            </>
          ) : (
            <>
              <h2>Unable to load report</h2>
              <p>{notice || "Report not found."}</p>
            </>
          )}
        </section>

        <footer>
          TokenWise · Shared Optimization Report
        </footer>
      </main>
    );
  }

  // Main application
  return (
    <main className="shell">
      <nav>
        <div className="brand">◈ TokenWise</div>
        <span>LLM COST OPTIMIZER</span>
      </nav>

      <section className="hero">
        <div className="eyebrow">MAKE EVERY TOKEN COUNT</div>

        <h1>
          Spend less on AI.
          <br />
          <em>Keep the quality.</em>
        </h1>

        <p>
          Understand your LLM API spend and explore practical
          ways to reduce it.
        </p>
      </section>

      <section className="panel">
        <div className="sectionHead">
          <div>
            <div className="eyebrow">STEP 01</div>
            <h2>Manual workload intake</h2>
          </div>

          <span className="muted">Free · No API required</span>
        </div>

        <label>Describe your workload (optional notes)</label>

        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Example: We run a customer support bot using GPT-4o for 40,000 requests per month."
        />

        <button
          className="secondary"
          onClick={startManualEntry}
        >
          Continue with Manual Entry
        </button>

        {notice && <p className="notice">{notice}</p>}

        <p className="muted">
          No AI API is called. Enter your actual workload
          information in the form below.
        </p>
      </section>

      <section className="panel">
        <div className="sectionHead">
          <div>
            <div className="eyebrow">STEP 02</div>
            <h2>Enter workload details</h2>
          </div>

          <button onClick={add}>+ Add workload</button>
        </div>

        {lines.map((line, i) => (
          <div className="workload" key={line.id}>
            <div className="workloadTitle">
              Workload {i + 1}

              <button
                className="link"
                onClick={() => remove(line.id)}
              >
                Remove
              </button>
            </div>

            <div className="fields">
              <div>
                <label>Provider</label>

                <select
                  value={line.provider}
                  onChange={(e) => {
                    const provider = e.target.value;

                    const first = models.find(
                      (m) => m.provider === provider
                    );

                    if (first) {
                      update(line.id, {
                        provider,
                        model: first.name,
                      });
                    }
                  }}
                >
                  {[...new Set(models.map((m) => m.provider))].map(
                    (provider) => (
                      <option key={provider} value={provider}>
                        {provider}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label>Model</label>

                <select
                  value={line.model}
                  onChange={(e) =>
                    update(line.id, {
                      model: e.target.value,
                    })
                  }
                >
                  {models
                    .filter(
                      (m) => m.provider === line.provider
                    )
                    .map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label>Requests / month</label>

                <input
                  type="number"
                  min="0"
                  value={line.requests}
                  onChange={(e) =>
                    update(line.id, {
                      requests: Math.max(0, Number(e.target.value)),
                    })
                  }
                />
              </div>

              <div>
                <label>Input tokens / request</label>

                <input
                  type="number"
                  min="0"
                  value={line.inputTokens}
                  onChange={(e) =>
                    update(line.id, {
                      inputTokens: Math.max(0, Number(e.target.value)),
                    })
                  }
                />
              </div>

              <div>
                <label>Output tokens / request</label>

                <input
                  type="number"
                  min="0"
                  value={line.outputTokens}
                  onChange={(e) =>
                    update(line.id, {
                      outputTokens: Math.max(0, Number(e.target.value)),
                    })
                  }
                />
              </div>

              <div>
                <label>Task type</label>

                <select
                  value={line.task}
                  onChange={(e) =>
                    update(line.id, { task: e.target.value })
                  }
                >
                  {[
                    "chat",
                    "classification/extraction",
                    "summarisation",
                    "code generation",
                    "RAG/Q&A",
                    "agentic/multi-step",
                  ].map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label>Quality requirement</label>

                <select
                  value={line.quality}
                  onChange={(e) =>
                    update(line.id, { quality: e.target.value })
                  }
                >
                  <option value="must stay frontier">
                    must stay frontier
                  </option>
                  <option value="good enough">good enough</option>
                  <option value="cheapest that works">
                    cheapest that works
                  </option>
                </select>
              </div>

              <div>
                <label>Repeated prefix (%)</label>

                <input
                  type="number"
                  min="0"
                  max="100"
                  value={line.cacheShare}
                  onChange={(e) =>
                    update(line.id, {
                      cacheShare: Math.min(
                        100,
                        Math.max(0, Number(e.target.value))
                      ),
                    })
                  }
                />
              </div>

              <div>
                <label>Can wait 24 hours (%)</label>

                <input
                  type="number"
                  min="0"
                  max="100"
                  value={line.batchShare}
                  onChange={(e) =>
                    update(line.id, {
                      batchShare: Math.min(
                        100,
                        Math.max(0, Number(e.target.value))
                      ),
                    })
                  }
                />
              </div>
            </div>
          </div>
        ))}
      </section>

      <section className="summary">
        <div>
          <div className="eyebrow">
            ESTIMATED MONTHLY SPEND
          </div>

          <div className="metrics">
            <div>
              <small>Current spend</small>
              <strong>{money(totalCurrent)}</strong>
            </div>

            <div>
              <small>Optimized estimate</small>
              <strong>{money(totalOptimized)}</strong>
            </div>

            <div>
              <small>Monthly savings</small>
              <strong className="green">
                {money(totalSavings)}
              </strong>
            </div>

            <div>
              <small>Annual savings</small>
              <strong className="green">
                {money(totalSavings * 12)}
              </strong>
            </div>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="eyebrow">STEP 03</div>
        <h2>Your optimization report</h2>

        {results.map(
          ({ line, current, recommended, result }) => (
            <div className="result" key={line.id}>
              <div>
                <b>{line.task}</b>

                <p>
                  {current.name} →{" "}
                  <strong>{recommended.name}</strong>
                </p>

                <small>
                  Illustrative comparison; validate model
                  quality for your workload.
                </small>
              </div>

              <div className="saving">
                {money(result.monthlySavings)}
                <small>/ month saved</small>
              </div>
            </div>
          )
        )}

        <div className="barTitle">
          Estimated contribution by lever
        </div>

        {(
          [
            "downgradeSaving",
            "cacheSaving",
            "batchSaving",
            "committedSaving",
          ] as const
        ).map((key, i) => {
          const value = results.reduce(
            (s, x) => s + x.result[key],
            0
          );

          const pct = totalCurrent
            ? Math.min(100, (value / totalCurrent) * 100)
            : 0;

          return (
            <div className="lever" key={key}>
              <div>
                <span>
                  {
                    [
                      "Model downgrade",
                      "Prompt caching",
                      "Batch pricing",
                      "Committed capacity (assumed 20%)",
                    ][i]
                  }
                </span>

                <b>{money(value)}</b>
              </div>

              <div className="track">
                <div style={{ width: pct + "%" }} />
              </div>
            </div>
          );
        })}

        <p className="disclaimer">
          Estimates only. Starter price data is illustrative.
          Verify official provider prices and provider-specific
          rules before relying on these estimates.
        </p>

        <button
          onClick={share}
          disabled={shareLoading}
        >
          {shareLoading
            ? "Saving Report..."
            : "Save & Copy Share Link"}
        </button>

        {notice && <p className="notice">{notice}</p>}

        {savedShareId && (
          <div className="workload">
            <div className="eyebrow">STEP 04</div>
            <h2>Save Your Email</h2>

            <p>
              Enter your email address to submit your interest
              in this optimization report.
            </p>

            <form onSubmit={(event) => saveLead(event, savedShareId)}>
              <label htmlFor="lead-email">Email Address</label>

              <input
                id="lead-email"
                type="email"
                value={leadEmail}
                onChange={(e) => setLeadEmail(e.target.value)}
                placeholder="Enter your email address"
                required
              />

              <button type="submit" disabled={leadLoading}>
                {leadLoading ? "Saving Email..." : "Save Email"}
              </button>
            </form>

            {leadNotice && (
              <p className="notice">{leadNotice}</p>
            )}
          </div>
        )}
      </section>

      <footer>
        TokenWise · Free Manual LLM Cost Planning Tool
      </footer>
    </main>
  );
}
