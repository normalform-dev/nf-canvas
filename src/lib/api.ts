import type { Board, Widget } from "../types";

// Each tab names itself, so it can skip the echo of its own changes on the event stream.
export const CLIENT_ID = crypto.randomUUID();
const headers = { "content-type": "application/json", "x-canvas-client": CLIENT_ID };

export async function loadBoard(): Promise<Board> {
  const res = await fetch("/api/board").catch(() => {
    throw new Error("The board did not load because the canvas server did not answer. Start it with nf-canvas start, then reload this page.");
  });
  if (!res.ok) {
    const reason = String((await res.json().catch(() => ({}))).error ?? `the server answered ${res.status}`).replace(/\.$/, "");
    throw new Error(`The board did not load: ${reason}. Check the canvas log in ~/.nf-canvas, or restart the canvas with nf-canvas stop and nf-canvas start, then reload this page.`);
  }
  return res.json();
}

export async function patchWidget(id: string, patch: Partial<Pick<Widget, "title" | "question" | "position" | "size" | "config">>) {
  const res = await fetch(`/api/widgets/${id}`, { method: "PATCH", headers, body: JSON.stringify(patch) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `The change was not saved (${res.status})`);
}

export async function deleteWidget(id: string) {
  // keepalive lets a delete that is sent as the tab closes still reach the server.
  await fetch(`/api/widgets/${id}`, { method: "DELETE", headers, keepalive: true });
}

export async function duplicateWidget(id: string) {
  await fetch("/api/widgets", { method: "POST", headers, body: JSON.stringify({ duplicateOf: id }) });
}

export type BoardEvent =
  | { type: "created"; widget: Widget; own: boolean }
  | { type: "updated"; widget: Widget; own: boolean }
  | { type: "deleted"; id: string; own: boolean };

export function subscribe(onEvent: (e: BoardEvent) => void, onStatus: (live: boolean) => void) {
  const es = new EventSource("/api/events");
  es.onopen = () => onStatus(true);
  es.onerror = () => onStatus(false);
  for (const type of ["created", "updated", "deleted"] as const) {
    es.addEventListener(type, (msg) => {
      const { origin, payload } = JSON.parse((msg as MessageEvent).data);
      const own = origin === CLIENT_ID;
      if (type === "deleted") onEvent({ type, id: payload.id, own });
      else onEvent({ type, widget: payload, own });
    });
  }
  return () => es.close();
}
