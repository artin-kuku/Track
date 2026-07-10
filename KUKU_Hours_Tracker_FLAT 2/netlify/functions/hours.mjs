import { getStore } from "@netlify/blobs";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

export default async (req) => {
  // Optional shared PIN — set APP_PIN in Netlify env vars to enable.
  const pin = process.env.APP_PIN;
  if (pin && req.headers.get("x-app-pin") !== pin) {
    return json({ error: "unauthorized" }, 401);
  }

  const store = getStore({ name: "kuku-hours", consistency: "strong" });
  const url = new URL(req.url);
  const KEY = "entries";

  const read = async () => (await store.get(KEY, { type: "json" })) ?? [];
  const today = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());

  try {
    if (req.method === "GET") {
      return json(await read());
    }

    // Bulk action: mark every unpaid entry (optionally for one person) as paid.
    if (req.method === "POST" && url.pathname.endsWith("/markpaid")) {
      const body = await req.json().catch(() => ({}));
      const person = body.person;
      const stamp = today();
      let all = await read();
      all = all.map((x) =>
        (!person || x.person === person) && !x.paid
          ? { ...x, paid: true, paidDate: stamp }
          : x
      );
      await store.setJSON(KEY, all);
      return json(all);
    }

    if (req.method === "POST") {
      const e = await req.json();
      if (!e.id || !e.date || !e.stream || !(Number(e.hours) > 0)) {
        return json({ error: "invalid entry" }, 400);
      }
      const all = await read();
      all.push({
        id: String(e.id),
        date: String(e.date),
        person: String(e.person || "Sahar"),
        stream: String(e.stream),
        hours: Number(e.hours),
        note: String(e.note || ""),
        paid: false,
        paidDate: "",
        createdAt: new Date().toISOString(),
      });
      await store.setJSON(KEY, all);
      return json(all);
    }

    if (req.method === "PUT") {
      const e = await req.json();
      let all = await read();
      all = all.map((x) => {
        if (x.id !== e.id) return x;
        const merged = { ...x, ...e };
        merged.hours = Number(merged.hours);
        if (merged.paid && !merged.paidDate) merged.paidDate = today();
        if (!merged.paid) merged.paidDate = "";
        return merged;
      });
      await store.setJSON(KEY, all);
      return json(all);
    }

    if (req.method === "DELETE") {
      const { id } = await req.json();
      let all = await read();
      all = all.filter((x) => x.id !== id);
      await store.setJSON(KEY, all);
      return json(all);
    }

    return json({ error: "method not allowed" }, 405);
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
};

export const config = { path: ["/api/hours", "/api/markpaid"] };
