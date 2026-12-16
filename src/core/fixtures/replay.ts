export type Recording = { method: string; url: string; body?: string; status: number; json: unknown }[];

/** A fetch that answers only from recorded responses, so tests make no network calls. */
export function replayFetch(recording: Recording): typeof fetch {
  return async (input, init) => {
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? init.body : undefined;
    const hit = recording.find((r) => r.method === method && r.url === String(input) && r.body === body);
    if (!hit) throw new Error(`No recorded response for ${method} ${String(input)}`);
    return new Response(JSON.stringify(hit.json), { status: hit.status, headers: { "content-type": "application/json" } });
  };
}
