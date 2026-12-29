import { createHash } from "node:crypto";
import { lstat, mkdir, open, readFile, unlink } from "node:fs/promises";
import { atomicWrite, guardedPath, missing } from "../core/path-guard.ts";
import { hasSecret } from "../core/redactor.ts";
import { isRecord } from "../core/types.ts";
import { writeAudit } from "../triage/audit-log.ts";
import { readReleaseReport, runIdPattern } from "./reports.ts";

type Target =
  | { service: "jira"; origin: string; project: string }
  | { service: "rally"; projectId: string; workspaceId: string }
  | { service: "sharepoint"; driveId: string; folderId: string }
  | { service: "smtp"; host: string; port: 465 | 587; from: string; to: string };
type State = { delivered: string[]; issue?: string; pending?: string };
type HttpRequest = { url: string; method: "POST" | "PUT"; contentType: string; body: string };
type Email = { from: string; to: string; subject: string; text: string };

const token = /^[A-Za-z0-9!_.-]{1,200}$/;
const mailbox = /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

function targetFrom(value: unknown): Target {
  if (!isRecord(value) || hasSecret(JSON.stringify(value), process.env.OPENAI_API_KEY)) throw new Error("Invalid delivery target");
  const { service } = value;
  const keys = Object.keys(value).sort().join(",");
  if (service === "jira" && keys === "origin,project,service" && typeof value.origin === "string" &&
      /^https:\/\/[a-z0-9-]+\.atlassian\.net$/.test(value.origin) &&
      typeof value.project === "string" && /^[A-Z][A-Z0-9]{1,9}$/.test(value.project)) {
    return { service, origin: value.origin, project: value.project };
  }
  if (service === "rally" && keys === "projectId,service,workspaceId" && typeof value.projectId === "string" &&
      /^\d{1,20}$/.test(value.projectId) && typeof value.workspaceId === "string" && /^\d{1,20}$/.test(value.workspaceId)) {
    return { service, projectId: value.projectId, workspaceId: value.workspaceId };
  }
  if (service === "sharepoint" && keys === "driveId,folderId,service" &&
      typeof value.driveId === "string" && token.test(value.driveId) &&
      typeof value.folderId === "string" && token.test(value.folderId)) {
    return { service, driveId: value.driveId, folderId: value.folderId };
  }
  if (service === "smtp" && keys === "from,host,port,service,to" &&
      typeof value.host === "string" && /^[a-z0-9][a-z0-9.-]{0,251}\.[a-z]{2,}$/.test(value.host) &&
      (value.port === 465 || value.port === 587) &&
      typeof value.from === "string" && mailbox.test(value.from) &&
      typeof value.to === "string" && mailbox.test(value.to)) {
    return { service, host: value.host, port: value.port, from: value.from, to: value.to };
  }
  throw new Error("Invalid delivery target");
}

async function loadTarget(root: string, name: string): Promise<Target> {
  if (!/^[a-z0-9-]{1,40}$/.test(name)) throw new Error("Invalid target name");
  const path = await guardedPath(root, `artifacts/delivery-targets/${name}.json`);
  if ((await lstat(path)).size > 4096) throw new Error("Delivery target file is too large");
  return targetFrom(JSON.parse(await readFile(path, "utf8")) as unknown);
}

async function readState(root: string, group: string): Promise<State> {
  const path = await guardedPath(root, `artifacts/delivery/state/${group}.json`);
  const content = await readFile(path, "utf8").catch(error => {
    if (!missing(error)) throw error;
    return '{"delivered":[]}';
  });
  const state: unknown = JSON.parse(content);
  if (!isRecord(state) || !Array.isArray(state.delivered) ||
      !state.delivered.every(id => typeof id === "string" && runIdPattern.test(id)) ||
      (state.issue !== undefined && (typeof state.issue !== "string" || !token.test(state.issue))) ||
      (state.pending !== undefined && (typeof state.pending !== "string" || !runIdPattern.test(state.pending)))) {
    throw new Error("Invalid delivery state");
  }
  return state as State;
}

function adf(lines: string[]) {
  return { type: "doc", version: 1, content: lines.map(text => ({ type: "paragraph", content: [{ type: "text", text }] })) };
}

function requestFor(target: Target, group: string, runId: string, title: string, lines: string[], issue?: string) {
  const json = (url: string, body: unknown): HttpRequest => ({
    url, method: "POST", contentType: "application/json", body: JSON.stringify(body),
  });
  if (target.service === "jira") {
    if (issue) return json(`${target.origin}/rest/api/3/issue/${issue}/comment`, { body: adf(lines) });
    return json(`${target.origin}/rest/api/3/issue`, {
      fields: {
        project: { key: target.project }, issuetype: { name: "Bug" },
        summary: title, description: adf(lines), labels: ["healspec", `healspec-${group}`],
      },
    });
  }
  if (target.service === "rally") {
    const base = "https://rally1.rallydev.com/slm/webservice/v2.0";
    if (issue) return json(`${base}/conversationpost/create?workspace=/workspace/${target.workspaceId}`, { ConversationPost: {
      Artifact: `/defect/${issue}`, Text: lines.join("<br>"),
    } });
    return json(`${base}/defect/create`, { Defect: {
      Workspace: `/workspace/${target.workspaceId}`, Project: `/project/${target.projectId}`,
      Name: title, Description: [...lines, `HealSpec group ${group}`].join("<br>"),
    } });
  }
  if (target.service === "sharepoint") {
    const url = `https://graph.microsoft.com/v1.0/drives/${target.driveId}/items/${target.folderId}:/healspec-${runId}.txt:/content`;
    return { url, method: "PUT" as const, contentType: "text/plain", body: [title, ...lines].join("\n") };
  }
  return { from: target.from, to: target.to, subject: title, text: lines.join("\n") };
}

async function buildPlan(root: string, name: string, runId: string) {
  const [target, report] = await Promise.all([loadTarget(root, name), readReleaseReport(root, runId)]);
  if (report.decision !== "NO-GO" || !report.failures.length) throw new Error("Select a blocked release report");
  const rules = [...report.failures].sort();
  const group = sha(JSON.stringify([target, report.scope, rules]));
  const state = await readState(root, group);
  if (state.issue && (target.service === "jira" ? !/^[A-Z][A-Z0-9]+-\d+$/.test(state.issue)
    : target.service === "rally" ? !/^\d{1,20}$/.test(state.issue) : true)) throw new Error("Invalid stored issue reference");
  const title = "HealSpec release blocked";
  const lines = [
    `Run ${runId}`, `Rules: ${rules.join(", ")}`, `Local report: ${report.file}`,
    ...report.evidence.map(item => `${item.rule}: ${item.source}`),
  ];
  const request = requestFor(target, group, runId, title, lines, state.issue);
  const action = state.delivered.includes(runId) ? "already-delivered" : state.pending ? "pending-reconciliation" : "send";
  const plan = { target, name, runId, group, action, request };
  return { plan, state, approval: sha(JSON.stringify(plan)) };
}

export async function previewDelivery(root: string, name: string, runId: string) {
  const { plan, approval } = await buildPlan(root, name, runId);
  const preview = { ...plan, approval, requiresExplicitApproval: true };
  const audit = await writeAudit(root, { command: "delivery-preview", ...preview });
  return { ...preview, audit: audit.file };
}

type Transport = (target: Target, request: HttpRequest | Email) => Promise<string | undefined>;

async function send(target: Target, request: HttpRequest | Email): Promise<string | undefined> {
  const credential = process.env.HEALSPEC_DELIVERY_TOKEN;
  if (!credential) throw new Error("Delivery credentials are required");
  if (target.service === "smtp" && "to" in request) {
    const user = process.env.HEALSPEC_DELIVERY_USER;
    if (!user) throw new Error("SMTP user is required");
    const { default: nodemailer } = await import("nodemailer");
    const transport = nodemailer.createTransport({
      host: target.host, port: target.port, secure: target.port === 465, requireTLS: true,
      auth: { user, pass: credential }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
      disableFileAccess: true, disableUrlAccess: true,
    });
    try {
      const result = await transport.sendMail(request);
      if (result.accepted.length !== 1) throw new Error("SMTP recipient was not accepted");
      return undefined;
    } finally { transport.close(); }
  }
  if (!("url" in request)) throw new Error("Expected HTTP delivery request");
  let auth = { Authorization: `Bearer ${credential}` };
  if (target.service === "jira") {
    const user = process.env.HEALSPEC_DELIVERY_USER;
    if (!user) throw new Error("Jira account email is required");
    auth = { Authorization: `Basic ${Buffer.from(`${user}:${credential}`).toString("base64")}` };
  }
  const headers = target.service === "rally" ? { ZSESSIONID: credential } : auth;
  const response = await fetch(request.url, {
    method: request.method, redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { ...headers, "Content-Type": request.contentType, Accept: "application/json" },
    body: request.body,
  });
  if (!response.ok) throw new Error("Delivery request failed");
  if (target.service === "jira" && request.url.endsWith("/issue")) {
    const result: unknown = await response.json();
    if (!isRecord(result) || typeof result.key !== "string" || !/^[A-Z][A-Z0-9]+-\d+$/.test(result.key)) throw new Error("Missing Jira issue key");
    return result.key;
  }
  if (target.service === "rally") {
    const value: unknown = await response.json();
    const result = isRecord(value) ? value.CreateResult : undefined;
    if (!isRecord(result) || !Array.isArray(result.Errors) || result.Errors.length) throw new Error("Rally rejected delivery");
    if (request.url.endsWith("/defect/create")) {
      const id = isRecord(result.Object) ? result.Object.ObjectID : undefined;
      if ((typeof id !== "number" && typeof id !== "string") || !/^\d{1,20}$/.test(String(id))) throw new Error("Missing Rally object ID");
      return String(id);
    }
  } else {
    await response.body?.cancel();
  }
  return undefined;
}

export async function deliver(root: string, name: string, runId: string, approval: string, transport: Transport = send) {
  const draft = await buildPlan(root, name, runId);
  if (draft.approval !== approval || draft.plan.action !== "send") throw new Error("Review the current send plan and pass its approval fingerprint");
  if (transport === send && (!process.env.HEALSPEC_DELIVERY_TOKEN ||
      (["jira", "smtp"].includes(draft.plan.target.service) && !process.env.HEALSPEC_DELIVERY_USER))) {
    throw new Error("Set credentials for the approved destination before delivery");
  }
  const group = draft.plan.group;
  await mkdir(await guardedPath(root, "artifacts/delivery/state"), { recursive: true });
  const lockPath = await guardedPath(root, `artifacts/delivery/state/${group}.lock`);
  const lock = await open(lockPath, "wx");
  try {
    const { plan, state, approval: current } = await buildPlan(root, name, runId);
    if (current !== approval || plan.group !== group || plan.action !== "send") throw new Error("Delivery plan changed. Preview it again.");
    const path = await guardedPath(root, `artifacts/delivery/state/${group}.json`);
    const log = (outcome: string) => writeAudit(root, {
      command: "deliver", group, runId, service: plan.target.service, approval, outcome,
    });
    await log("starting");
    await atomicWrite(path, JSON.stringify({ ...state, pending: runId }) + "\n");
    try {
      const issue = await transport(plan.target, plan.request);
      if (!issue && !state.issue && (plan.target.service === "jira" || plan.target.service === "rally")) {
        throw new Error("Missing created issue reference");
      }
      const stored = { delivered: [...state.delivered, runId], issue: issue ?? state.issue };
      await atomicWrite(path, JSON.stringify(stored) + "\n");
    } catch {
      await log("pending-reconciliation");
      throw new Error("Delivery outcome is uncertain. Confirm it at the destination before retrying.");
    }
    return { runId, service: plan.target.service, outcome: "delivered", audit: (await log("delivered")).file };
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

export async function reconcileDelivery(root: string, name: string, runId: string, approval: string,
  outcome: "confirmed-sent" | "confirmed-unsent", issue?: string) {
  const draft = await buildPlan(root, name, runId);
  const group = draft.plan.group;
  const lockPath = await guardedPath(root, `artifacts/delivery/state/${group}.lock`);
  const lock = await open(lockPath, "wx");
  try {
    const { state, plan, approval: current } = await buildPlan(root, name, runId);
    if (plan.group !== group || approval !== current || state.pending !== runId) {
      throw new Error("Use the current pending preview to reconcile this run");
    }
    const tracker = plan.target.service === "jira" || plan.target.service === "rally";
    const validIssue = issue && (plan.target.service === "jira" ? /^[A-Z][A-Z0-9]+-\d+$/.test(issue)
      : plan.target.service === "rally" && /^\d{1,20}$/.test(issue));
    if ((issue && (!validIssue || outcome !== "confirmed-sent" || state.issue)) ||
        (outcome === "confirmed-sent" && tracker && !state.issue && !validIssue)) {
      throw new Error("Supply the confirmed issue reference for a tracker creation");
    }
    const audit = await writeAudit(root, { command: "delivery-reconciled", group, runId, outcome, approval });
    await atomicWrite(await guardedPath(root, `artifacts/delivery/state/${group}.json`), JSON.stringify({
      delivered: outcome === "confirmed-sent" ? [...state.delivered, runId] : state.delivered,
      issue: issue ?? state.issue,
    }) + "\n");
    return { outcome, audit: audit.file };
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}
