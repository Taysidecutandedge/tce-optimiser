import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SB_URL       = Deno.env.get("SB_URL")!;
const SERVICE_KEY  = Deno.env.get("SB_SERVICE_KEY")!;
const ROB_USER_ID  = Deno.env.get("TCE_USER_ID")!;
const SHARED_SECRET= Deno.env.get("TCE_SECRET")!;

// Limits (Dec 2026 security check). The shared secret sits in the public website page, so this
// endpoint is effectively open: cap what one submission can push into tce_jobs.
const MAX_BODY_BYTES = 2_000_000;   // 2 MB — a big cabinet job is well under this
const MAX_PANELS     = 1500;
const MAX_DOORS      = 500;
const MAX_PWS        = 500;
const MAX_DIM_MM     = 5000;        // no board part is longer than this
const MAX_QTY        = 500;
// Cut text to a sane length and strip control characters (keeps labels/job names printable).
const clip = (v: unknown, n: number) =>
  String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, n);
const dim = (v: unknown) => { const x = Number(v) || 0; return x > 0 && x <= MAX_DIM_MM ? x : 0; };
const qtyOf = (v: unknown) => Math.min(MAX_QTY, Math.max(1, parseInt(String(v)) || 1));

const COLORS = ["#4e9af1","#f1a14e","#7bd16f","#d16fb8","#6fd1c4","#d1cf6f","#9a6fd1","#d18a6f"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const j = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "content-type": "application/json" } });

const yn = (v: unknown) => {
  const s = String(v ?? "").trim().toUpperCase();
  return s === "Y" || s === "YES" || s === "1" || s === "TRUE" || s === "X";
};
const thickFromName = (name: string) => {
  const m = String(name ?? "").match(/(\d+(?:\.\d+)?)\s*mm/i);
  return m ? parseFloat(m[1]) : 18;
};
// strict laminate reader: real boolean true, or an explicit yes-string. Everything else (incl. "N") = false — doubling by mistake is the costly error.
const lam = (v: unknown) =>
  v === true || ["Y", "YES", "TRUE", "1", "X", "✓"].includes(String(v ?? "").trim().toUpperCase());

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST")    return j({ error: "POST only" }, 405);
  try {
    const declared = Number(req.headers.get("content-length") || 0);
    if (declared > MAX_BODY_BYTES) return j({ error: "submission too large" }, 413);
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return j({ error: "submission too large" }, 413);
    let body: any;
    try { body = JSON.parse(raw); } catch { return j({ error: "bad JSON" }, 400); }
    if (!body || typeof body !== "object") return j({ error: "bad JSON" }, 400);
    if (body.secret !== SHARED_SECRET) return j({ error: "unauthorized" }, 401);

    const company = clip(body.company, 120).trim() || "Unknown";
    const ref     = clip(body.ref, 60).trim() || ("TCE-" + Date.now());
    // The customer's own job name / reference ("Your Job / Ref No." box on the submit page). Take the first of the
    // likely field names that is filled in; the cabinet builder also carries it in cabinetJob.job.
    const jobName = clip(
      body.job ?? body.jobRef ?? body.jobName ?? body.jobref ?? body.job_ref ?? body.yourRef ?? body.yourJob ??
      body.reference ?? body.projectName ?? body.project ?? body.cabinetJob?.job ?? "", 150
    ).trim();
    const panels  = Array.isArray(body.panels)   ? body.panels   : [];
    const doors   = Array.isArray(body.doors)    ? body.doors    : [];   // shaker doors
    const pwsIn   = Array.isArray(body.pwsDoors) ? body.pwsDoors : [];   // PWS supplier doors (upload tool)
    if (!panels.length && !doors.length) return j({ error: "no panels or doors" }, 400);
    if (panels.length > MAX_PANELS || doors.length > MAX_DOORS || pwsIn.length > MAX_PWS)
      return j({ error: "too many parts in one submission — please call us" }, 413);

    let pid = 1, ci = 0;
    const parts = panels.map((p: any) => ({
      id: pid++,
      label: clip(p?.label ?? `Part ${pid - 1}`, 80),
      l: dim(p?.length),
      w: dim(p?.width),
      qty: qtyOf(p?.qty),
      grainOverride: null,
      matName: clip(p?.material, 120),
      thick: Number(p?.thickness) || thickFromName(String(p?.material ?? "")) || 18,  // real per-panel thickness from the upload
      company,
      eb: { L1: yn(p?.l1), L2: yn(p?.l2), W1: yn(p?.w1), W2: yn(p?.w2),
            tk: { L1: "1", L2: "1", W1: "1", W2: "1" } },
      laminate: lam(p?.laminate),   // glue two layers into one thick panel — optimiser doubles/oversizes/bands-once
      color: COLORS[ci++ % COLORS.length],
    }));

    // one board per material + thickness (a material used at 18mm and 36mm needs two boards)
    let jsid = 1;
    const seen = new Set<string>();
    const jobSheets: any[] = [];
    for (const p of panels) {
      const mn = clip(p?.material, 120).trim();
      if (!mn) continue;
      if (/shaker\s*door/i.test(mn)) continue;
      const th = Number(p?.thickness) || thickFromName(mn) || 18;
      const key = mn.toLowerCase() + "|" + th;
      if (seen.has(key)) continue;
      seen.add(key);
      jobSheets.push({
        id: jsid++, libRef: null, name: mn, thickName: mn + " " + th + "mm",
        l: 2800, w: 2070, thick: th,
        cost: 0, color: COLORS[jsid % COLORS.length], grainLen: true,
        qty: 1, trimT: 15, trimB: 15, trimL: 15, trimR: 15,
      });
    }

    // PWS supplier doors → supply-only order list (never cut; optimiser keeps them out of the nest)
    const pwsOrder = pwsIn.map((p: any) => ({
      label:    clip(p?.label, 80),
      material: clip(p?.colour ?? p?.material, 120),
      l:        dim(p?.L ?? p?.l),
      w:        dim(p?.W ?? p?.w),
      qty:      qtyOf(p?.qty),
    }));

    const nowISO = new Date().toISOString();
    const job_data = {
      version: 2, saved: nowISO,
      projectName: jobName || company,   // the customer's job name when they gave one, otherwise the company
      jobRef: jobName || null,
      library: [],
      jobSheets,
      parts,
      doors,      // pass through untouched — the optimiser explodes these into stiles/rails/panels in its shaker review step
      pwsOrder,   // supply-only, never cut
      cabinetJob: body.cabinetJob ?? null,        // Cabinet Builder job (tce-cabinet-job) — read by tce-fixings.js for CNC machining
      edgingWarning: body.edgingWarning ?? null,  // was the banding-mismatch warning shown, and did the customer submit anyway?
      narrowEdge: body.narrowEdge ?? null,        // panels under 65mm edged both sides — did the customer tick the "checked with TCE" override?
      intakeKeys: Object.keys(body).filter((k) => k !== "secret").slice(0, 60),   // which fields the website sent (for checking)
      ids: { libId: 1, jsid, pid, ci },
      lastResult: null,
      customer: company || null,
      customerTier: "retail",
      status: "new",
      source: "website",
      ref,
      contact: { name: clip(body.customerName, 120), email: clip(body.email, 160),
                 phone: clip(body.phone, 40), notes: clip(body.notes, 2000) },
    };

    const supabase = createClient(SB_URL, SERVICE_KEY);
    const { error } = await supabase.from("tce_jobs").insert({
      user_id: ROB_USER_ID,
      job_name: jobName ? `${jobName} — ${company}` : `${company} — ${ref}`,
      client_name: company,
      saved_at: nowISO,
      job_data,
      // Cabinet Builder job also kept in its own column: the optimiser replaces job_data on every
      // save, which would drop cabinetJob — this copy survives for fixings.html / cnc.html.
      cabinet_job: body.cabinetJob ?? null,
    });
    if (error) { console.error(error); return j({ error: "could not save the job" }, 500); }
    return j({ success: true, ref, parts: parts.length, doors: doors.length, pws: pwsOrder.length });
  } catch (e) {
    console.error(e);
    return j({ error: "something went wrong" }, 500);
  }
});
