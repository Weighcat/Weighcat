const $ = id => document.getElementById(id);
async function call(path, method = "GET", data) {
  const r = await fetch("/api/admin/" + path, { method, headers: data ? { "content-type": "application/json" } : data === null ? { "content-type": "application/json" } : {}, body: data ? JSON.stringify(data) : data === null ? "{}" : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || "Something went wrong"), { status: r.status }); return j;
}
const say = (id, text, bad) => { const e = $(id); e.textContent = text; e.classList.toggle("bad", !!bad); };
function show(me) {
  $("masuk").hidden = true; $("dalam").hidden = false;
  $("chain").replaceChildren(...Object.entries(me.chains).map(([k, v]) => Object.assign(document.createElement("option"), { value: k, textContent: v })));
  $("linkX").value = me.links?.x || ""; $("linkGh").value = me.links?.github || "";
  const t = me.token; $("sekarang").hidden = $("hapus").hidden = !t;
  if (t) {
    $("sekarang").replaceChildren(Object.assign(document.createElement("code"), { textContent: t.address }), Object.assign(document.createElement("span"), { textContent: `${t.chainName}${t.symbol ? " · $" + t.symbol : ""}` }));
    $("chain").value = t.chain; $("alamat").value = t.address; $("simbol").value = t.symbol || "";
  }
}
const out = () => { $("dalam").hidden = true; $("masuk").hidden = false; $("pw").value = ""; $("pw").focus(); };
call("me").then(show).catch(() => $("pw").focus());
$("masuk").addEventListener("submit", async e => {
  e.preventDefault(); say("msgMasuk", "");
  try { await call("login", "POST", { password: $("pw").value }); $("pw").value = ""; show(await call("me")); }
  catch (err) { say("msgMasuk", err.message, true); }
});
$("formCa").addEventListener("submit", async e => {
  e.preventDefault(); say("msgCa", "");
  try { await call("token", "PUT", { chain: $("chain").value, address: $("alamat").value, symbol: $("simbol").value }); show(await call("me")); say("msgCa", "Saved. It now shows at the top of the home page and in every footer. Reload the site to see it."); }
  catch (err) { if (err.status === 401) out(); else say("msgCa", err.message, true); }
});
$("hapus").addEventListener("click", async () => {
  if (!confirm("Remove the contract address from the site?")) return;
  try { await call("token", "DELETE", null); $("alamat").value = $("simbol").value = ""; show(await call("me")); say("msgCa", "Removed."); }
  catch (err) { if (err.status === 401) out(); else say("msgCa", err.message, true); }
});
$("keluar").addEventListener("click", async () => { await call("logout", "POST", null).catch(() => {}); out(); });
$("baru").addEventListener("click", async () => {
  if (!confirm("Make a new password? The old one stops working right away.")) return;
  try { const { password } = await call("password", "POST", null); $("pwTeks").textContent = password; $("pwBaru").hidden = false; say("msgPw", "Copy it now. It is not stored anywhere you can read it again. You are signed out."); }
  catch (err) { say("msgPw", err.message, true); }
});
$("salin").addEventListener("click", async () => { await navigator.clipboard.writeText($("pwTeks").textContent); $("salin").textContent = "Copied"; setTimeout(() => $("salin").textContent = "Copy", 1500); });
$("formLn").addEventListener("submit", async e => {
  e.preventDefault(); say("msgLn", "");
  try { await call("links", "PUT", { x: $("linkX").value, github: $("linkGh").value }); say("msgLn", "Saved. Reload the site to see the icons."); }
  catch (err) { if (err.status === 401) out(); else say("msgLn", err.message, true); }
});
