/**
 * Prototype (views): the live data of a message's view blocks, kept in memory.
 *
 *   POST /api/inbox/messages/:id/view-data   `{ data }`: the agent replaces the message's data (loopback, no Origin)
 *   GET  /api/inbox/messages/:id/view-data   an event stream: the current data, then each change (the window)
 *
 * The window hands each change to the message's view frames (`plannotator.onData`). In the proposal the write is
 * an Inbox tool action, allowed only for the session that sent the message, and the data rides the store.
 */

import { InboxError } from "@plannotator/shared/inbox/schema";
import { VIEW_SEND_MAX_DATA } from "@plannotator/core/html-embed";

/** A reply's `view_send` (`{ data }`), checked: any JSON value, at most VIEW_SEND_MAX_DATA bytes. */
export function viewSendOf(value: unknown): { data: unknown } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InboxError("validation_error", "view_send: { data }.", { field: "view_send" });
  const data = (value as { data?: unknown }).data ?? null;
  let size = 0;
  try {
    size = JSON.stringify(data).length;
  } catch {
    throw new InboxError("validation_error", "view_send.data: a JSON value.", { field: "view_send" });
  }
  if (size > VIEW_SEND_MAX_DATA) throw new InboxError("validation_error", `view_send.data: at most ${VIEW_SEND_MAX_DATA} bytes.`, { field: "view_send" });
  return { data };
}

const PATH = /^\/api\/inbox\/messages\/([A-Za-z0-9_]+)\/view-data$/;
const MAX_BYTES = 512 * 1024;

export function createInboxViewData(options: {
  readBody: (req: Request) => Promise<Record<string, unknown>>;
  json: (body: unknown, status?: number) => Response;
  messageExists: (id: string) => boolean;
}) {
  const { json } = options;
  const current = new Map<string, string>();
  const listeners = new Map<string, Set<(data: string) => void>>();

  const route = async (req: Request, url: URL): Promise<Response | null> => {
    const match = PATH.exec(url.pathname);
    if (!match) return null;
    const id = match[1]!;
    if (!options.messageExists(id)) return json({ error: `No message ${id}.`, code: "message_not_found" }, 404);
    if (req.method === "POST") {
      if (req.headers.get("origin") !== null) return json({ error: "Agents only.", code: "cross_origin" }, 403);
      const body = await options.readBody(req);
      const data = JSON.stringify(body.data ?? null);
      if (data.length > MAX_BYTES) return json({ error: `data: at most ${MAX_BYTES} bytes.`, code: "view_data_too_large" }, 413);
      current.set(id, data);
      for (const listener of listeners.get(id) ?? []) listener(data);
      return json({ ok: true, message_id: id, bytes: data.length });
    }
    if (req.method !== "GET") return json({ error: "Use GET or POST.", code: "method_not_allowed" }, 405);
    let off = () => {};
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        const send = (data: string) => controller.enqueue(encoder.encode(`event: data\ndata: ${data}\n\n`));
        const had = current.get(id);
        if (had !== undefined) send(had);
        const set = listeners.get(id) ?? new Set();
        set.add(send);
        listeners.set(id, set);
        const ping = setInterval(() => controller.enqueue(encoder.encode(": ping\n\n")), 25_000);
        off = () => {
          clearInterval(ping);
          set.delete(send);
        };
        req.signal.addEventListener("abort", () => {
          off();
          try {
            controller.close();
          } catch {}
        });
      },
      cancel() {
        off();
      },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
  };

  return { route };
}
