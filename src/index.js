const encoder = new TextEncoder();

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const buf = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(message) {
  const buf = await crypto.subtle.digest("SHA-256", encoder.encode(message));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function parseCookies(header) {
  const out = {};
  for (const part of (header || "").split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    out[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const loginUrl = "https://tech404.dpdns.org";
    const secret = env.GATE_KEY;

    // Logout route
    if (url.pathname === "/logout") {
      return new Response(null, {
        status: 302,
        headers: {
          Location: loginUrl,
          "Set-Cookie": "gate_sess=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
        },
      });
    }

    if (!secret) return Response.redirect(loginUrl, 302);

    const expParam = url.searchParams.get("exp");
    const sigParam = (url.searchParams.get("sig") || "").toLowerCase();
    const nowSec = Math.floor(Date.now() / 1000);

    // 1. Fresh handoff from Archer C6 (?exp=TIMESTAMP&sig=HEX)
    if (expParam && sigParam && /^\d+$/.test(expParam)) {
      const expNum = Number(expParam);
      let valid = false;

      if (expNum >= nowSec) {
        if (sigParam.startsWith("fb_")) {
          const expectedFb = await sha256Hex(`${secret}:${expNum}`);
          valid = timingSafeEqual(sigParam.slice(3), expectedFb);
        } else {
          const expectedHmac = await hmacHex(secret, String(expNum));
          valid = timingSafeEqual(sigParam, expectedHmac);
        }
      }

      if (valid) {
        const sessExp = nowSec + 86400;
        const sessSig = await hmacHex(secret, `sess:${sessExp}`);
        url.searchParams.delete("exp");
        url.searchParams.delete("sig");
        return new Response(null, {
          status: 302,
          headers: {
            Location: url.pathname + url.search,
            "Set-Cookie": `gate_sess=${sessExp}.${sessSig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=86400`,
          },
        });
      }
    }

    // 2. Existing signed session cookie
    const cookies = parseCookies(request.headers.get("Cookie"));
    const raw = cookies.gate_sess || "";
    const dot = raw.indexOf(".");
    if (dot > 0) {
      const sessExpStr = raw.slice(0, dot);
      const sessSig = raw.slice(dot + 1).toLowerCase();
      if (/^\d+$/.test(sessExpStr) && Number(sessExpStr) >= nowSec) {
        const expectedSessSig = await hmacHex(secret, `sess:${sessExpStr}`);
        if (timingSafeEqual(sessSig, expectedSessSig)) {
          return env.ASSETS.fetch(request);
        }
      }
    }

    // 3. Not unlocked -> bounce to router login
    return Response.redirect(loginUrl, 302);
  },
};
