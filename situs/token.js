// Shows the token's contract address (CA) in the footer once the owner has set one on /admin.
(async () => {
  try {   // X and GitHub icons in the top bar and footer, shown only for the links the owner has set
    const l = await (await fetch("/api/links")).json();
    for (const [key, sel] of [["x", "[data-x]"], ["github", "[data-github]"]]) if (l?.[key]) for (const a of document.querySelectorAll(sel)) { a.href = l[key]; a.hidden = false; }
  } catch { /* the icons just stay hidden */ }
  const box = document.querySelector("[data-ca]"); if (!box) return;
  let t; try { const r = await fetch("/api/token"); t = r.ok ? await r.json() : null; } catch { return; }
  if (!t?.address) return;
  const short = t.address.length > 20 ? `${t.address.slice(0, 6)}…${t.address.slice(-4)}` : t.address;
  const label = Object.assign(document.createElement("span"), { textContent: `${t.symbol ? "$" + t.symbol + " " : ""}CA on ${t.chainName}:` });
  const code = Object.assign(document.createElement("code"), { textContent: short, title: t.address });
  const copy = Object.assign(document.createElement("button"), { type: "button", textContent: "Copy" });
  copy.addEventListener("click", async () => { try { await navigator.clipboard.writeText(t.address); copy.textContent = "Copied"; setTimeout(() => copy.textContent = "Copy", 1500); } catch { copy.textContent = "Press Ctrl+C"; code.textContent = t.address; getSelection().selectAllChildren(code); } });
  const link = Object.assign(document.createElement("a"), { href: t.gmgn, target: "_blank", rel: "noopener noreferrer", textContent: "View on GMGN" });
  const note = Object.assign(document.createElement("span"), { textContent: "Check the address in the explorer before you buy." });
  box.replaceChildren(label, code, copy, link, note); box.hidden = false;
})();
