import { after } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { integrations } from "@/lib/env";
import { allow, sameOrigin } from "@/lib/security";
import { processLead } from "@/lib/agent";
import { runChat, type ChatEvent } from "@/lib/chat";

export const dynamic = "force-dynamic";

const Body = z.object({ messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(3000) })).min(1).max(60), uploads: z.array(z.string().max(300)).max(6).default([]) });
export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Request blocked." }, { status: 403 });
  if (!integrations().ai) return Response.json({ error: "The assistant is offline right now. Please use WhatsApp or the quotation form." }, { status: 503 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success || p.data.messages.at(-1)!.role !== "user") return Response.json({ error: "Please start a new chat, or continue on WhatsApp." }, { status: 400 });
  if (!(await allow(req, "chat", 25, 600)) || !(await allow(req, "chat-day", 120, 86400))) return Response.json({ error: "You have sent a lot of messages. Please continue on WhatsApp." }, { status: 429 });
  const first = p.data.messages.findIndex((m) => m.role === "user"), msgs = p.data.messages.slice(first);
  const enc = new TextEncoder(), ac = new AbortController();
  let leadId: string | null = null, finished!: () => void;
  const done = new Promise<void>((r) => (finished = r));
  after(async () => { await done; if (leadId) await processLead(leadId); });
  const stream = new ReadableStream({
    async start(c) {
      let open = true;
      const emit = (e: ChatEvent) => { if (open) try { c.enqueue(enc.encode(JSON.stringify(e) + "\n")); } catch { open = false; } };
      try { await runChat(msgs, p.data.uploads, emit, (id) => (leadId = id), ac.signal); }
      catch (e) {
        if (!ac.signal.aborted) {
          const why = e instanceof Anthropic.AuthenticationError ? "API key rejected" : e instanceof Anthropic.RateLimitError ? "rate limited" : e instanceof Anthropic.NotFoundError ? "ANTHROPIC_MODEL not found" : e instanceof Error ? e.message : String(e);
          console.error("chat failed:", why);
          emit({ type: "error", text: "Sorry, I could not answer just now. Please try again, or message us on WhatsApp." });
        }
      }
      emit({ type: "done" }); open = false; finished();
      try { c.close(); } catch {}
    },
    cancel() { if (!leadId) ac.abort(); },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}
