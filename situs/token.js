// Shows the token's contract address (CA) at the top of Home and in every footer once the owner has set one on /admin.
(async () => {
  try {   // X and GitHub icons in the top bar and footer, shown only for the links the owner has set
    const l = await (await fetch("/api/links")).json();
    for (const [key, sel] of [["x", "[data-x]"], ["github", "[data-github]"]]) if (l?.[key]) for (const a of document.querySelectorAll(sel)) { a.href = l[key]; a.hidden = false; }
  } catch { /* the icons just stay hidden */ }
  const boxes = document.querySelectorAll("[data-ca]"); if (!boxes.length) return;
  let t; try { const r = await fetch("/api/token"); t = r.ok ? await r.json() : null; } catch { return; }
  if (!t?.address) return;
  const el = (tag, props) => Object.assign(document.createElement(tag), props);
  for (const box of boxes) {   // the whole address is shown, so people can match every character
    const code = el("code", { textContent: t.address }), copy = el("button", { type: "button", textContent: "Copy" }); copy.setAttribute("aria-label", "Copy the contract address");
    copy.addEventListener("click", async () => { try { await navigator.clipboard.writeText(t.address); copy.textContent = "Copied"; setTimeout(() => copy.textContent = "Copy", 1500); } catch { copy.textContent = "Press Ctrl+C"; getSelection().selectAllChildren(code); } });
    box.replaceChildren(el("span", { textContent: `${t.symbol ? "$" + t.symbol + " " : ""}CA on ${t.chainName}` }), code, copy, el("a", { href: t.gmgn, target: "_blank", rel: "noopener noreferrer", textContent: "View on GMGN" }));
    if (!box.classList.contains("atas")) box.append(el("span", { textContent: "Check the address in the explorer before you buy." }));
    box.hidden = false;
  }
  document.querySelector(".dasar")?.classList.add("ada-ca");
})();
