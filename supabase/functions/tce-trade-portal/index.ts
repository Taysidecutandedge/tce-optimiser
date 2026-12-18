// tce-trade-portal: logins + orders for trade customers (media wall range and the cabinet range). v11: admin company switcher (b.as)
// Trade users are kept OUT of Supabase Auth on purpose: most TCE tables let any signed-in Supabase user
// read everything. Here a trade user only ever gets what this function hands back for their own account.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SB_URL      = Deno.env.get("SB_URL") ?? Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SB_SERVICE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ROB_USER_ID = Deno.env.get("TCE_USER_ID")!;
const RESEND = Deno.env.get("RESEND_API_KEY") ?? "";
const MAIL_FROM = Deno.env.get("QUOTE_FROM") || "Tayside Cut & Edge <cutlist@taysidecutandedge.co.uk>";
const TCE_INBOX = Deno.env.get("QUOTE_BCC") || "cutlist@taysidecutandedge.co.uk";
const db = createClient(SB_URL, SERVICE_KEY, { auth: { persistSession: false } });

const SESSION_DAYS = 30, MAX_FAILS = 5, LOCK_MIN = 15;
const MAX_BODY = 2_000_000, MAX_PARTS = 1500, MAX_WALLS = 100, MAX_DIM = 5000, MAX_QTY = 500;
const COLORS = ["#4e9af1","#f1a14e","#7bd16f","#d16fb8","#6fd1c4","#d1cf6f","#9a6fd1","#d18a6f"];

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const j = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "content-type": "application/json" } });
const clip = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, n);
const clipML = (v: unknown, n: number) => String(v ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ").trim().slice(0, n);
const dim = (v: unknown) => { const x = Math.round(Number(v) || 0); return x > 0 && x <= MAX_DIM ? x : 0; };
const qtyOf = (v: unknown) => Math.min(MAX_QTY, Math.max(1, parseInt(String(v)) || 1));
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
const thickFrom = (m: string) => { const x = m.match(/(\d+(?:\.\d+)?)\s*mm/i); return x ? parseFloat(x[1]) : 18; };

async function session(token: unknown) {
  if (typeof token !== "string" || token.length < 32) return null;
  const { data } = await db.from("tce_trade_sessions").select("user_id, expires_at").eq("token_hash", await sha(token)).maybeSingle();
  if (!data || new Date(data.expires_at) < new Date()) return null;
  const { data: u } = await db.from("tce_trade_users").select("id, email, name, active, is_admin, account_id, tce_trade_accounts(id, company, ref_prefix, range_key, active)").eq("id", data.user_id).maybeSingle();
  const a: any = (u as any)?.tce_trade_accounts;
  if (!u || !u.active || !a?.active) return null;
  return { user: u, account: a };
}
async function startSession(userId: string) {
  const token = newToken();
  await db.from("tce_trade_sessions").insert({ token_hash: await sha(token), user_id: userId, expires_at: new Date(Date.now() + SESSION_DAYS * 864e5).toISOString() });
  await db.from("tce_trade_users").update({ last_login: new Date().toISOString(), failed_count: 0, locked_until: null }).eq("id", userId);
  await db.from("tce_trade_sessions").delete().lt("expires_at", new Date().toISOString());
  return token;
}
const pub = (s: any) => ({ email: s.user.email, name: s.user.name, company: s.account.company, prefix: s.account.ref_prefix, range: s.account.range_key, admin: !!s.user.is_admin });
// TCE admins also get the list of trade companies, for the company switcher
async function meOf(s: any) {
  const me: any = pub(s);
  if (s.user.is_admin) {
    const { data } = await db.from("tce_trade_accounts").select("company, ref_prefix, range_key").eq("active", true).order("company");
    me.accounts = (data ?? []).map((a: any) => ({ company: a.company, prefix: a.ref_prefix, range: a.range_key }));
  }
  return me;
}
// activity log for TCE: sign-ins, draft edits (one row per editing spell, with the draft before and after) and orders
async function logEvent(s: any, kind: string, extra: Record<string, unknown> = {}) {
  try { await db.from("tce_trade_events").insert({ account_id: s.account.id, user_id: s.user.id, kind, ...extra }); } catch (e) { console.error("log", e); }
}

// email through Resend (same account as tce-send-quote). A failed email never fails the order: it's already in Cloud Jobs.
async function mail(to: string, subject: string, text: string, replyTo?: string) {
  if (!RESEND || !to || /\.(test|example|invalid)$/i.test(to)) return "skipped";
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, text, reply_to: replyTo || undefined }) });
    if (!r.ok) { console.error("mail", r.status, await r.text()); return "failed"; }
    return "sent";
  } catch (e) { console.error("mail", e); return "failed"; }
}

// what the customer sees: never TCE's internal statuses or prices
function custStatus(job: any) {
  if (!job) return "Received";
  const st = job.status, js = job.job_data?.status;
  if (["paid", "invoiced", "part_invoiced"].includes(st) || job.archived) return "Completed";
  if (st === "progress" || ["cutting", "edging", "ready", "progress"].includes(js)) return "In progress";
  return "Received";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return j({ error: "POST only" }, 405);
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return j({ error: "too large" }, 413);
    let b: any; try { b = JSON.parse(raw); } catch { return j({ error: "bad JSON" }, 400); }
    const act = String(b?.action ?? "");

    if (act === "login") {
      const email = clip(b.email, 160).toLowerCase(), pw = String(b.password ?? "").slice(0, 200);
      const { data: u } = await db.from("tce_trade_users").select("id, failed_count, locked_until").eq("email", email).maybeSingle();
      if (u?.locked_until && new Date(u.locked_until) > new Date()) return j({ error: "Too many tries. Wait 15 minutes, or call TCE." }, 429);
      const { data: id } = await db.rpc("tce_trade_check_pw", { p_email: email, p_pw: pw });
      if (!id) {
        if (u) { const f = (u.failed_count || 0) + 1; await db.from("tce_trade_users").update({ failed_count: f, locked_until: f >= MAX_FAILS ? new Date(Date.now() + LOCK_MIN * 6e4).toISOString() : null }).eq("id", u.id); }
        return j({ error: "Email or password not right." }, 401);
      }
      const token = await startSession(id as string), s = await session(token);
      if (!s) return j({ error: "This account is switched off. Call TCE." }, 403);
      await logEvent(s, "login");
      return j({ token, me: await meOf(s) });
    }

    if (act === "setup") {   // one-time link from TCE: choose a password (also the reset)
      const pw = String(b.password ?? "");
      if (pw.length < 10 || pw.length > 200) return j({ error: "Use at least 10 characters." }, 400);
      const { data: u } = await db.from("tce_trade_users").select("id, setup_expires, active").eq("setup_hash", await sha(String(b.setup ?? ""))).maybeSingle();
      if (!u || !u.active || !u.setup_expires || new Date(u.setup_expires) < new Date()) return j({ error: "This link has expired or been used. Ask TCE for a new one." }, 400);
      await db.rpc("tce_trade_set_pw", { p_user: u.id, p_pw: pw });
      await db.from("tce_trade_sessions").delete().eq("user_id", u.id);
      const token = await startSession(u.id), s = await session(token);
      if (s) await logEvent(s, "login", { note: "set password" });
      return j({ token, me: s ? await meOf(s) : null });
    }

    const s: any = await session(b?.token);
    if (!s) return j({ error: "signed out" }, 401);
    // company switcher (TCE admins only): act for another trade company's account; drafts, orders and the log go to that account
    if (s.user.is_admin && b.as) {
      const { data: a } = await db.from("tce_trade_accounts").select("id, company, ref_prefix, range_key, active").eq("ref_prefix", clip(b.as, 20)).maybeSingle();
      if (!a || !a.active) return j({ error: "That company isn't on the portal." }, 404);
      s.account = a;
    }

    if (act === "me") return j({ me: await meOf(s) });

    if (act === "logout") { await db.from("tce_trade_sessions").delete().eq("token_hash", await sha(b.token)); return j({ ok: true }); }

    // the order being built, kept per account so it follows the user between devices (and TCE can load walls in for them)
    if (act === "draft_get") {
      const { data: d } = await db.from("tce_trade_accounts").select("draft, draft_at").eq("id", s.account.id).maybeSingle();
      const ex = (d as any)?.draft?.extra;
      return j({ walls: Array.isArray((d as any)?.draft?.walls) ? (d as any).draft.walls : [], extra: ex && typeof ex === "object" ? ex : null, at: (d as any)?.draft_at ?? null });
    }
    if (act === "draft_set") {
      const walls = Array.isArray(b.walls) ? b.walls.slice(0, MAX_WALLS) : [];
      if (JSON.stringify(walls).length > 400000) return j({ error: "Order too big to save." }, 413);
      const at = new Date().toISOString();
      const { data: old } = await db.from("tce_trade_accounts").select("draft").eq("id", s.account.id).maybeSingle();
      const before = Array.isArray((old as any)?.draft?.walls) ? (old as any).draft.walls : [];
      // extra: anything else the page keeps with the draft (cabinet portal: build settings, saved units). Kept as it was when a page sends none.
      let extra = (old as any)?.draft?.extra ?? null;
      if (b.extra && typeof b.extra === "object") { if (JSON.stringify(b.extra).length > 300000) return j({ error: "Too much to save." }, 413); extra = b.extra; }
      await db.from("tce_trade_accounts").update({ draft: extra ? { walls, extra } : { walls }, draft_at: at }).eq("id", s.account.id);
      if (JSON.stringify(before) !== JSON.stringify(walls)) {
        // same person still editing (last save under 20 minutes ago): extend that row, keeping the draft as it was before they started
        const { data: last } = await db.from("tce_trade_events").select("id, at").eq("user_id", s.user.id).eq("kind", "draft").order("at", { ascending: false }).limit(1).maybeSingle();
        if (last && Date.now() - new Date(last.at).getTime() < 20 * 6e4) await db.from("tce_trade_events").update({ after: walls, at }).eq("id", last.id);
        else await logEvent(s, "draft", { before, after: walls, at, started_at: at });
      }
      return j({ ok: true, at });
    }

    // TCE only: who has logins, when they last signed in, and what they changed
    if (act === "admin") {
      if (!s.user.is_admin) return j({ error: "Not allowed." }, 403);
      const [{ data: us }, { data: ac }, { data: ev }] = await Promise.all([
        db.from("tce_trade_users").select("id, email, name, active, is_admin, last_login, pw_hash, setup_expires, account_id").order("email"),
        db.from("tce_trade_accounts").select("id, company, ref_prefix, active, draft_at, draft"),
        db.from("tce_trade_events").select("id, account_id, user_id, kind, at, started_at, before, after, note").order("at", { ascending: false }).limit(200),
      ]);
      const acc = new Map<string, any>((ac ?? []).map((a: any) => [a.id, a]));
      const usr = new Map<string, any>((us ?? []).map((u: any) => [u.id, u]));
      return j({
        accounts: (ac ?? []).map((a: any) => ({ company: a.company, prefix: a.ref_prefix, active: a.active, draftAt: a.draft_at, draftWalls: Array.isArray(a.draft?.walls) ? a.draft.walls.length : 0 })),
        users: (us ?? []).map((u: any) => ({ email: u.email, name: u.name, active: u.active, admin: u.is_admin, lastLogin: u.last_login, passwordSet: !!u.pw_hash,
          linkExpires: u.pw_hash ? null : u.setup_expires, company: acc.get(u.account_id)?.company ?? "" })),
        events: (ev ?? []).map((e: any) => ({ kind: e.kind, at: e.at, from: e.started_at, note: e.note, before: e.before, after: e.after,
          who: usr.get(e.user_id)?.name || usr.get(e.user_id)?.email || "", email: usr.get(e.user_id)?.email || "", company: acc.get(e.account_id)?.company ?? "" })),
      });
    }

    if (act === "orders") {
      const { data: os } = await db.from("tce_trade_orders").select("id, ref, created_at, wall_count, walls, tce_job_id").eq("account_id", s.account.id).order("created_at", { ascending: false }).limit(200);
      const ids = (os ?? []).map((o) => o.tce_job_id).filter(Boolean);
      const { data: jobs } = ids.length ? await db.from("tce_jobs").select("id, status, archived, js:job_data->>status").in("id", ids) : { data: [] as any[] };
      const byId = new Map((jobs ?? []).map((x: any) => [x.id, { status: x.status, archived: x.archived, job_data: { status: x.js } }]));
      return j({ orders: (os ?? []).map((o) => ({ ref: o.ref, date: o.created_at, walls: o.wall_count, w: o.walls, st: custStatus(byId.get(o.tce_job_id)) })) });
    }

    if (act === "order") {
      const walls = Array.isArray(b.walls) ? b.walls.slice(0, MAX_WALLS) : [];
      const partsIn = Array.isArray(b.parts) ? b.parts : [];
      if (!walls.length || !partsIn.length) return j({ error: "Nothing to order." }, 400);
      if (partsIn.length > MAX_PARTS) return j({ error: "Too many parts in one order. Split it or call TCE." }, 413);
      const company = s.account.company;
      const cabs = s.account.range_key === "cabinets", word = cabs ? "unit" : "wall", W1 = word[0].toUpperCase();
      const jobRef = clip(b.jobRef, 60);
      let pid = 1, ci = 0;
      const parts = partsIn.map((p: any) => {
        const mat = clip(p?.mat, 120), g = p?.grain === "N" ? "N" : p?.grain === "W" ? "W" : "L";
        return { id: pid++, label: clip(p?.label, 80) || `Part ${pid - 1}`, l: dim(p?.l), w: dim(p?.w), qty: qtyOf(p?.qty),
          grainOverride: g, matName: mat, thick: thickFrom(mat), company,
          eb: { L1: !!p?.eb?.L1, L2: !!p?.eb?.L2, W1: !!p?.eb?.W1, W2: !!p?.eb?.W2, tk: { L1: "1", L2: "1", W1: "1", W2: "1" } },
          laminate: false, color: COLORS[ci++ % COLORS.length] };
      });
      if (parts.some((p: any) => !p.l || !p.w || !p.matName)) return j({ error: "A part has no size or board. Refresh and try again." }, 400);
      const seen = new Set<string>(), jobSheets: any[] = []; let jsid = 1;
      for (const p of parts) { const k = p.matName.toLowerCase() + "|" + p.thick; if (seen.has(k)) continue; seen.add(k);
        jobSheets.push({ id: jsid++, libRef: null, name: p.matName, thickName: p.matName, l: 2800, w: 2070, thick: p.thick, cost: 0,
          color: COLORS[jsid % COLORS.length], grainLen: true, qty: 1, trimT: 15, trimB: 15, trimL: 15, trimR: 15 }); }
      const wallCount = walls.reduce((a: number, w: any) => a + qtyOf(w?.qty), 0);
      const notes = clipML(b.notes, 4000);
      // CNC data for the optimiser's CNC page (tce-fixings). Stored in the tce_jobs.cabinet_job COLUMN (the optimiser's save rewrites job_data and drops job_data.cabinetJob; the column is what it and cnc.html read): the portal's units as a tce-cabinet-job. Optional; the cutlist goes either way.
      const cj = b.cabinetJob;
      const cabinetJob = cj && typeof cj === "object" && cj.format === "tce-cabinet-job" && Array.isArray(cj.cabinets) && Array.isArray(cj.parts)
        && cj.parts.length <= MAX_PARTS * 4 && JSON.stringify(cj).length < 900000 ? { ...cj, customer: company } : null;

      const { data: ord, error: oe } = await db.from("tce_trade_orders").insert({ account_id: s.account.id, user_id: s.user.id, walls, wall_count: wallCount, part_count: parts.length, notes }).select("id").single();
      if (oe || !ord) { console.error(oe); return j({ error: "Could not save the order." }, 500); }
      const ref = `${s.account.ref_prefix}-${String(ord.id).padStart(4, "0")}`;
      const now = new Date().toISOString();
      const job_data = {
        version: 2, saved: now, projectName: `${ref} ${company}${jobRef ? " " + jobRef : ""}`, jobRef: ref, library: [], jobSheets, parts,
        doors: [], pwsOrder: [], cabinetJob: cabinetJob ? { ...cabinetJob, job: `${ref} ${company}${jobRef ? " " + jobRef : ""}` } : null, ids: { libId: 1, jsid, pid, ci }, lastResult: null,
        customer: company, customerTier: "trade", status: "new", source: "trade-portal", ref,
        trade: { company, orderRef: ref, jobRef, range: s.account.range_key, build: b.build && typeof b.build === "object" && JSON.stringify(b.build).length < 20000 ? b.build : undefined, walls: walls.map((w: any, i: number) => ({ n: i + 1, ref: clip(w?.ref, 30), desc: clip(w?.desc, 200), qty: qtyOf(w?.qty) })) },
        contact: { name: clip(s.user.name, 120), email: s.user.email, phone: "", notes },
      };
      const { data: job, error: je } = await db.from("tce_jobs").insert({ user_id: ROB_USER_ID, job_name: `${ref} — ${company}${jobRef ? " " + jobRef : ""} (${wallCount} ${word}${wallCount === 1 ? "" : "s"})`, client_name: company, saved_at: now, job_data, cabinet_job: job_data.cabinetJob }).select("id").single();
      if (je || !job) { console.error(je); await db.from("tce_trade_orders").delete().eq("id", ord.id); return j({ error: "Could not send the order to TCE." }, 500); }
      await db.from("tce_trade_orders").update({ ref, tce_job_id: job.id }).eq("id", ord.id);
      const list = job_data.trade.walls.map((w: any) => `${W1}${w.n}  ${w.ref || "(no ref)"}  ${w.desc}${w.qty > 1 ? "  x " + w.qty : ""}`).join("\n");
      const who = s.user.name ? `${s.user.name} (${s.user.email})` : s.user.email;
      const [tceMail, custMail] = await Promise.all([
        mail(TCE_INBOX, `New trade order ${ref} — ${company}${jobRef ? " " + jobRef : ""} (${wallCount} ${word}${wallCount === 1 ? "" : "s"})`,
          `New order from ${company} (trade portal).\n\nOrder: ${ref}${jobRef ? "\nTheir job: " + jobRef : ""}\nPlaced by: ${who}\n${W1}${word.slice(1)}s: ${wallCount}, parts: ${parts.length}\n\n${list}\n\n${notes ? "Notes:\n" + notes + "\n\n" : ""}It's in Cloud Jobs in the optimiser as "${ref} — ${company}".`, s.user.email),
        mail(s.user.email, `Order received: ${ref}${jobRef ? " (" + jobRef + ")" : ""}`,
          `Thanks, we've got your order.\n\nOrder number: ${ref}${jobRef ? "\nYour job: " + jobRef : ""}\n${W1}${word.slice(1)}s: ${wallCount}\n\n${list}\n\nKeep the order number for any questions. You can see its status under Orders in the trade portal.\n\nTayside Cut & Edge`, TCE_INBOX),
      ]);
      await logEvent(s, "order", { note: `${ref}${jobRef ? " " + jobRef : ""}: ${wallCount} ${word}${wallCount === 1 ? "" : "s"}, ${parts.length} parts${cabinetJob ? ", CNC data" : ""}` });
      return j({ ok: true, ref, walls: wallCount, parts: parts.length, cnc: !!cabinetJob, mail: { tce: tceMail, you: custMail } });
    }
    return j({ error: "unknown action" }, 400);
  } catch (e) { console.error(e); return j({ error: "Something went wrong." }, 500); }
});
