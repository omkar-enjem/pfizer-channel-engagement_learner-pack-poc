// Claim Check · Project Sankalp. Talks only to /api/health, /api/emails and /api/check.
const $ = (id) => document.getElementById(id);

const EXAMPLES = {
  claim: [
    { id: "CLM-2608-01778", label: "Clean claim", tone: "ok" },
    { id: "CLM-2608-02777", label: "Window + invoice", tone: "hold" },
    { id: "CLM-2608-04515", label: "Window + repeat", tone: "hold" },
    { id: "CLM-2511-01801", label: "Date conflict", tone: "np" },
    { id: "CLM-2609-99999", label: "Not in file", tone: "np" },
  ],
  email: [
    { id: "EML-001", label: "Clean claim", tone: "ok" },
    { id: "EML-014", label: "Over quantity", tone: "hold" },
    { id: "EML-009", label: "2 lines, mixed", tone: "hold" },
    { id: "EML-002", label: "Boxes, no pack size", tone: "np" },
    { id: "EML-030", label: "Not a claim", tone: "np" },
  ],
  paste: [
    { id: "Email 1", label: "Clean claim", tone: "ok", stockist: "STK0119", received: "2026-10-11", text: "Dear Sir,\n\nPlease find below our near expiry claim for credit.\n\nProduct batch: M2400719\nQuantity: 300 strips\nOriginal invoice: INV/S01/2506/041964\n\nKindly arrange the credit note at the earliest.\n\nRegards,\nAccounts Team\nUnique Healthcare" },
    { id: "Email 2", label: "Over quantity", tone: "hold", stockist: "STK0119", received: "2026-10-11", text: "Dear Sir,\n\nWe are sending back near expiry stock against batch M2400719. Quantity 693 strips. Invoice ref INV/S01/2506/041964. Please process credit urgently, our payment is pending.\n\nThanks,\nUnique Healthcare" },
    { id: "Email 3", label: "No invoice", tone: "hold", stockist: "STK0119", received: "2026-10-11", text: "Hi,\n\nExpiry return for batch M2400719, 120 strips. Invoice copy is misplaced, we will send it later. Please process the credit.\n\nRegards,\nUnique Healthcare" },
    { id: "Email 4", label: "Boxes, Hinglish", tone: "np", stockist: "STK0119", received: "2026-10-11", text: "Sir,\n\nExpiry maal wapas bhej rahe hain - batch M2400719, 6 boxes. Invoice INV/S01/2506/041964. Credit note jaldi bhejiye.\n\nDhanyavaad" },
    { id: "Email 5", label: "Not a claim", tone: "np", stockist: "", received: "", text: "Hello team,\n\nIs there any December scheme on the Pfizer range? Please share the scheme letter and the latest price list.\n\nRegards,\nRoyal Drug House" },
  ],
};
const RULES = {
  R1: "Claim window", R2: "Invoice / approval", R3: "Quantity supplied", R4: "Repeat claim",
  R5: "Value at PTS", R6: "Credit-note timing", R12: "Claim no. vs date",
};
const REC = { credit_for_review: "ok", hold: "hold", needs_person: "np" };
const STATUS = { pass: ["Pass", "ok"], flag: ["Flagged", "hold"], needs_person: ["Needs a person", "np"], not_testable: ["Not testable", "na"] };
const FILES = { "expiry_claims.csv": "Claims file", "primary_sales.csv": "Primary sales", "batch_master.csv": "Batch master", "sku_master.csv": "SKU master", "claim_emails.csv": "Claims inbox" };

let mode = "claim", answers = [], shown = 0, lastKind = "", reqId = 0;

/* helpers */
function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
function ico(kind) { return el("span", null, "ico ico--" + kind); }
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n) => Number(n).toLocaleString("en-IN");
const fmtDate = (s) => { if (!s) return null; const d = new Date(s + "T00:00:00"); return isNaN(d) ? s : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const humanKey = (k) => k.replace(/_inr$/, "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
function splitRule(t) { const m = /^(R\d+):\s*(.*)$/.exec(t); return m ? [m[1], m[2]] : [null, t]; }
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2200); }
function show(view) { $("empty").hidden = view !== "empty"; $("loading").hidden = view !== "loading"; $("out").hidden = view !== "out"; }
function setError(msg) { $("alert").textContent = msg || ""; $("alert").hidden = !msg; }
function busy(on) { const b = $("go"); b.disabled = on; b.classList.toggle("is-busy", on); b.querySelector(".btn__label").textContent = on ? "Checking" : "Run checks"; }
function ruleStatus(a, code) { const c = (a.checks || []).find((x) => x.rule === code); return c ? STATUS[c.status][1] : null; }

/* rendering */
function reasonItem(text, a) {
  const li = el("li"); const parts = splitRule(text);
  if (parts[0]) { const t = el("span", parts[0], "tagc c-" + (ruleStatus(a, parts[0]) || "na")); li.append(t); }
  li.append(el("span", parts[1])); return li;
}

function renderHero(a) {
  const tone = REC[a.recommendation] || "na";
  $("hero").className = "card hero c-" + tone;
  $("vicon").replaceChildren(ico(tone));
  $("verdict").textContent = a.label;
  $("amount").textContent = a.amount_at_issue_inr ? inr(a.amount_at_issue_inr) : "";
  $("kpi").hidden = !a.amount_at_issue_inr;

  const c = a.claim, m = $("meta"); m.replaceChildren();
  const add = (k, v, cls) => { if (v == null || v === "") return; const s = el("span"); if (k) s.append(el("span", k, "k")); s.append(el("span", v, cls)); m.append(s); };
  add(null, (c && c.claim_no) || (lastKind === "email_id" ? a.input : "Pasted email"), "id");
  if (a.case_count > 1) add(null, "Line " + a.case_number + " of " + a.case_count);
  if (c) {
    add(null, c.claim_type);
    add("Stockist", c.stockist_code);
    add("Claimed", c.claim_value_used_inr != null ? inr(c.claim_value_used_inr) : null);
  }

  const sc = $("score"); sc.replaceChildren();
  (a.checks || []).forEach((k) => {
    const st = STATUS[k.status] || ["", "na"];
    const card = el("div", null, "sc c-" + st[1]); card.title = k.summary;
    const top = el("div", null, "sc__top"); const i = el("span", null, "sc__ico"); i.append(ico(st[1]));
    top.append(el("span", k.rule, "sc__code"), i);
    card.append(top, el("div", RULES[k.rule] || k.rule, "sc__name")); sc.append(card);
  });
  sc.style.setProperty("--n", Math.max((a.checks || []).length, 1));
  sc.hidden = !(a.checks || []).length;
}

function renderWhy(a) {
  const rs = $("reasons");
  if (a.reasons.length) rs.replaceChildren(...a.reasons.map((r) => reasonItem(r, a)));
  else { const li = el("li", null, "is-clear"); li.append(ico("ok"), el("span", "No blocking issues. Every deciding check passed.")); rs.replaceChildren(li); }
  const info = (a.informational || []).concat(a.notes || []);
  $("info").replaceChildren(...info.map((r) => reasonItem(r, a)));
  $("infoWrap").hidden = !info.length;
}

function renderChecks(checks) {
  $("nChecks").textContent = checks.length || "";
  $("checks").tBodies[0].replaceChildren(...checks.map((c) => {
    const st = STATUS[c.status] || [c.status, "na"];
    const tr = el("tr");
    const n = el("div", null, "rname"); n.append(el("span", c.rule, "tagc c-" + st[1]), el("span", RULES[c.rule] || ""));
    const p = el("span", null, "pill c-" + st[1]); p.append(ico(st[1]), el("span", st[0]));
    const f = el("td", c.summary); f.append(el("span", c.clause, "clause"));
    const t1 = el("td"); t1.append(n); const t2 = el("td"); t2.append(p);
    tr.append(t1, t2, f); return tr;
  }));
}

function renderClaim(c) {
  const dl = $("claim"); dl.replaceChildren();
  if (!c) { const d = el("div", null, "is-wide"); d.append(el("dd", "No claim record to show.", "is-null")); dl.append(d); return; }
  const f = [
    ["Claim date", fmtDate(c.claim_date)], ["Claim type", c.claim_type], ["Status in file", c.status], ["Claim value", c.claim_value_inr != null ? inr(c.claim_value_inr) : (c.claim_value_derived_inr != null ? inr(c.claim_value_derived_inr) + " (derived)" : null)],
    ["Stockist", c.stockist_code, 1], ["C&F", c.cnf_code, 1], ["SKU", c.sku_code, 1], ["Batch", c.batch_no, 1],
    ["Expiry", fmtDate(c.expiry_date_as_claimed)], ["Quantity", c.qty_claimed != null ? num(c.qty_claimed) + " packs" : null], ["Invoice", c.original_invoice_ref, 1], ["Credit note", c.credit_note_no, 1],
  ];
  f.forEach((x) => { const d = el("div"); d.append(el("dt", x[0]), el("dd", x[1] == null ? "—" : x[1], (x[2] && x[1] ? "mono" : "") + (x[1] == null ? " is-null" : ""))); dl.append(d); });
  if (c.remarks) { const d = el("div", null, "is-wide"); d.append(el("dt", "Remarks"), el("dd", c.remarks)); dl.append(d); }
}

function renderEvidence(ev) {
  $("nEv").textContent = ev.length || "";
  const body = $("evidence").tBodies[0];
  if (!ev.length) { const tr = el("tr"); const td = el("td", "No source records for this input.", "clause"); td.colSpan = 3; tr.append(td); body.replaceChildren(tr); return; }
  body.replaceChildren(...ev.map((e) => {
    const src = el("td", null, "src"); src.append(el("span", e.file));
    src.append(el("small", (FILES[e.file] ? FILES[e.file] + " · " : "") + (e.row_count > 1 ? e.row_count + " rows: " : "row ") + e.rows.join(", ") + (e.row_count > e.rows.length ? "…" : "")));
    const vals = el("div", null, "vals");
    Object.entries(e.values).forEach((kv) => { if (kv[1] == null) return; const v = el("span", null, "v"); v.append(el("b", humanKey(kv[0])), el("span", typeof kv[1] === "number" ? num(kv[1]) : String(kv[1]))); vals.append(v); });
    const td = el("td"); td.append(vals);
    const tr = el("tr"); tr.append(el("td", e.fact), src, td); return tr;
  }));
}

function render(a) {
  show("out");
  renderHero(a); renderWhy(a);
  renderChecks(a.checks || []); renderClaim(a.claim); renderEvidence(a.evidence || []);
  setTab("checks");
  $("foot").textContent = "Outcome decided by code against the written policy" + (a.explanation_source === "model" ? " · wording checked against verified numbers" : "") + " · nothing is posted to the ERP";
}

function renderLines() {
  const nav = $("lines"); nav.replaceChildren(); nav.hidden = answers.length < 2;
  if (answers.length < 2) return;
  answers.forEach((a, i) => {
    const b = el("button", null, "line"); b.type = "button";
    if (i === shown) b.setAttribute("aria-current", "true");
    b.append(el("span", null, "dot c-" + (REC[a.recommendation] || "na")), el("span", "Line " + (i + 1) + " · " + a.label));
    b.onclick = () => { shown = i; renderLines(); render(answers[i]); };
    nav.append(b);
  });
}

function setTab(name) {
  document.querySelectorAll(".tab").forEach((t) => { const on = t.dataset.tab === name; t.classList.toggle("is-on", on); t.setAttribute("aria-selected", on); });
  document.querySelectorAll(".tabpane").forEach((p) => (p.hidden = p.dataset.tabpane !== name));
}

function setMode(m) {
  mode = m;
  document.querySelectorAll(".seg__btn").forEach((b) => { const on = b.dataset.mode === m; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", on); });
  document.querySelectorAll(".pane").forEach((p) => (p.hidden = p.dataset.pane !== m));
  setError("");
  if ($("samples")) renderExamples();
}

function currentInput() {
  if (mode === "claim") return $("claimNo").value.trim().toUpperCase();
  if (mode === "email") return $("emails").value;
  return $("pasted").value.trim();
}

async function run(text) {
  setError("");
  if (!text) {
    const id = mode === "claim" ? "claimNo" : mode === "email" ? "emails" : "pasted";
    $(id).setAttribute("aria-invalid", "true"); $(id).focus();
    setError(mode === "claim" ? "Enter a claim number." : mode === "email" ? "Choose an email." : "Paste the email text.");
    return;
  }
  ["claimNo", "emails", "pasted"].forEach((id) => $(id).removeAttribute("aria-invalid"));
  const my = ++reqId;
  busy(true); show("loading");
  try {
    const r = await fetch("/api/check", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: text, stockist_code: mode === "paste" ? $("stockist").value : "", received_date: mode === "paste" ? $("received").value : "" }),
    });
    const j = await r.json().catch(() => ({}));
    if (my !== reqId) return;
    if (!r.ok) { show("empty"); setError(j.error || "Something went wrong. Please try again."); return; }
    answers = j.results || []; shown = 0; lastKind = j.input_kind || "";
    if (!answers.length) { show("empty"); setError("No claim lines found in this input."); return; }
    renderLines(); render(answers[0]);
  } catch (e) {
    if (my !== reqId) return;
    show("empty"); setError("Can't reach the server. Check your connection and try again.");
  } finally { if (my === reqId) busy(false); }
}

function summaryText(a) {
  const out = ["Claim check: " + ((a.claim && a.claim.claim_no) || a.input), "Recommendation: " + a.label];
  if (a.amount_at_issue_inr) out.push("Amount at issue: " + inr(a.amount_at_issue_inr));
  if (a.reasons.length) out.push("Why:", ...a.reasons.map((r) => "  - " + r));
  if ((a.informational || []).length) out.push("Also noted:", ...a.informational.map((r) => "  - " + r));
  if ((a.checks || []).length) out.push("Checks:", ...a.checks.map((c) => "  " + c.rule + " " + (RULES[c.rule] || "") + ": " + (STATUS[c.status] || [c.status])[0]));
  out.push("", "Read-only recommendation. The Controller decides.");
  return out.join("\n");
}

/* wiring */
document.querySelectorAll(".seg__btn").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => setTab(t.dataset.tab)));
$("form").addEventListener("submit", (e) => { e.preventDefault(); run(currentInput()); });
["claimNo", "emails", "pasted"].forEach((id) => $(id).addEventListener("input", () => $(id).removeAttribute("aria-invalid")));
$("pasted").addEventListener("input", () => ($("count").textContent = $("pasted").value.length));
$("emails").addEventListener("change", (e) => { if (e.target.value) run(e.target.value); });
$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(summaryText(answers[shown])); toast("Summary copied"); } catch (e) { toast("Copy isn't available in this browser"); }
});
$("print").addEventListener("click", () => window.print());

/* theme: follows the device until the user picks one */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $("theme").setAttribute("aria-label", t === "dark" ? "Switch to light mode" : "Switch to dark mode");
}
if (!document.documentElement.dataset.theme) applyTheme(matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
applyTheme(document.documentElement.dataset.theme);
$("theme").addEventListener("click", () => {
  const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(t); try { localStorage.setItem("cc-theme", t); } catch (e) {}
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
  let saved = null; try { saved = localStorage.getItem("cc-theme"); } catch (x) {}
  if (!saved) applyTheme(e.matches ? "dark" : "light");
});

function renderExamples() {
  const ul = $("samples"); ul.replaceChildren();
  EXAMPLES[mode].forEach((s) => {
    const li = el("li"); const b = el("button", null, "ex"); b.type = "button";
    b.append(el("span", null, "dot c-" + s.tone), el("span", s.id, "mono"), el("small", s.label));
    b.onclick = () => useExample(s);
    li.append(b); ul.append(li);
  });
}

function useExample(s) {
  if (mode === "claim") { $("claimNo").value = s.id; }
  else if (mode === "email") { $("emails").value = s.id; }
  else {
    $("pasted").value = s.text; $("stockist").value = s.stockist; $("received").value = s.received;
    $("count").textContent = s.text.length;
  }
  run(currentInput());
}
renderExamples();

fetch("/api/emails").then((r) => r.json()).then((list) => {
  list.forEach((m) => { const o = el("option", m.email_id + " · " + m.from + " · " + m.subject); o.value = m.email_id; $("emails").append(o); });
}).catch(() => {});

fetch("/api/health").then((r) => r.json()).then((h) => {
  $("sysdot").className = "dot is-up"; $("systext").textContent = "Live · " + num(h.claims) + " claims";
}).catch(() => { $("sysdot").className = "dot is-down"; $("systext").textContent = "Offline"; });

show("empty");
