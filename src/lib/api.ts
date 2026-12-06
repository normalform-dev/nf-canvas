import type { Board, Widget } from "../types";

// Each tab names itself, so it can skip the echo of its own changes on the event stream.
export const CLIENT_ID = crypto.randomUUID();
const headers = { "content-type": "application/json", "x-canvas-client": CLIENT_ID };

export async function loadBoard(): Promise<Board> {
  const res = await fetch("/api/board");
  if (!res.ok) throw new Error(`The board did not load (${res.status})`);
  return res.json();
}

export async function patchWidget(id: string, patch: Partial<Pick<Widget, "title" | "question" | "position" | "size" | "config">>) {
  const res = await fetch(`/api/widgets/${id}`, { method: "PATCH", headers, body: JSON.stringify(patch) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `The change was not saved (${res.status})`);
}

export async function deleteWidget(id: string) {
  await fetch(`/api/widgets/${id}`, { method: "DELETE", headers });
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
