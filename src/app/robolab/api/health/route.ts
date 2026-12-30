export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const base = process.env.ROBOLAB_API_URL;
    if (!base) throw new Error("Backend not configured");
    const url = new URL(base.replace(/\/+$/, "") + "/robotics/health");
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Invalid backend URL");
    const res = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4000) });
    const data = await res.json();
    if (!res.ok || data.status !== "ok" || data.service !== "robolab" || data.database !== "connected") throw new Error("Unavailable");
    return Response.json({status:"ok",service:"robolab"}, {headers:{"Cache-Control":"no-store"}});
  } catch {
    return Response.json({status:"unavailable",service:"robolab"}, {status:503,headers:{"Cache-Control":"no-store"}});
  }
}
