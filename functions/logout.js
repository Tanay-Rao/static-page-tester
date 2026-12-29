export async function onRequest() {
  return new Response(null, {
    status: 302,
    headers: {
      Location: "https://tech404.dpdns.org",
      "Set-Cookie": "gate_sess=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
    },
  });
}
