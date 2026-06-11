// Higgsfield API-klient til AI annonce-kreativer (billeder + video).
// Uden API-noegler koerer klienten i simuleret tilstand, saa hub'en kan
// testes end-to-end. Endpoints kan justeres mod den aktuelle Higgsfield-dokumentation
// via HIGGSFIELD_BASE_URL uden at roere resten af koden.

const BASE = process.env.HIGGSFIELD_BASE_URL || "https://platform.higgsfield.ai";

function hasKeys() {
  return Boolean(process.env.HIGGSFIELD_API_KEY && process.env.HIGGSFIELD_SECRET);
}

function headers() {
  return {
    "Content-Type": "application/json",
    "hf-api-key": process.env.HIGGSFIELD_API_KEY,
    "hf-secret": process.env.HIGGSFIELD_SECRET,
  };
}

async function call(endpoint, body) {
  if (!hasKeys()) {
    return {
      simulated: true,
      job_set_id: `sim_${Date.now()}`,
      note: "Higgsfield koerer i simuleret tilstand - saet HIGGSFIELD_API_KEY og HIGGSFIELD_SECRET i .env for rigtige genereringer.",
      request: { endpoint, body },
    };
  }
  const res = await fetch(`${BASE}${endpoint}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Higgsfield ${endpoint} fejlede (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

// Statisk annonce-billede ud fra en prompt
export function createAdImage({ prompt, aspect_ratio = "9:16" }) {
  return call("/v1/text2image", { params: { prompt, aspect_ratio } });
}

// Video-annonce (UGC/produkt-video) ud fra en prompt
export function createAdVideo({ prompt, motion = "general", duration = 5 }) {
  return call("/v1/text2video", { params: { prompt, motion, duration } });
}

// Status paa et genererings-job
export async function getJob(jobSetId) {
  if (!hasKeys() || String(jobSetId).startsWith("sim_")) {
    return { simulated: true, job_set_id: jobSetId, status: "completed", results: [] };
  }
  const res = await fetch(`${BASE}/v1/job-sets/${jobSetId}`, { headers: headers() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Higgsfield job-status fejlede (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

export function higgsfieldMode() {
  return hasKeys() ? "live" : "simuleret";
}
