import { auth, db, fbAuth, fs, isConfigured } from "./firebase-config.js";

const ZONES = ["North Lethbridge", "South Lethbridge", "West Lethbridge"];
const HOODS = [
  "Legacy Ridge", "Uplands", "BlackWolf", "Park Meadows", "Staffordville",
  "Westminster", "Senator Buchanan", "St. Edwards", "Winston Churchill", "Hardieville",
  "Downtown", "Henderson", "Fairmont Park", "Chinook Heights", "Fleetwood",
  "Copperwood", "Heritage Heights", "Benton Crossing", "West Highlands"
];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "After Snowfall (24h)"];
const THEME_BG = {
  glacier: { light: "#eff4fb", dark: "#151b22" },
  pine: { light: "#edf6f0", dark: "#131a16" },
  slate: { light: "#f1f3f6", dark: "#17191c" },
  berry: { light: "#f6eff9", dark: "#1b161d" }
};

const state = {
  user: null, myProfile: null, tab: "browse", filter: "all",
  search: "", sort: "newest", listings: [], myListings: [],
  userCache: new Map(), unsubBrowse: null, unsubMyPosts: null, unsubReviews: null
};

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const darkMq = window.matchMedia("(prefers-color-scheme: dark)");
function applyPalette(id) {
  const key = THEME_BG[id] ? id : "glacier";
  document.documentElement.dataset.palette = key;
  try { localStorage.setItem("ls_pal", key); } catch {}
  document.querySelectorAll("#palette-picker .swatch").forEach((b) => {
    b.classList.toggle("active", b.dataset.pal === key);
  });
  const meta = $("meta-theme");
  if (meta) meta.content = darkMq.matches ? THEME_BG[key].dark : THEME_BG[key].light;
}

let toastTimer = null;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg || "Done";
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3000);
}

const fmtDate = (ts) => ts && typeof ts.toDate === "function"
  ? ts.toDate().toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" })
  : "Just now";
const fmtRating = (avg, count) => !count ? "New" : `${Number(avg || 0).toFixed(1)} (${count})`;
const fmtPrice = (rate, unit) => {
  const n = Number(rate || 0);
  return `$${Number.isInteger(n) ? n.toFixed(0) : n.toFixed(2)}/${unit || "job"}`;
};
const tsMs = (ts) => ts && typeof ts.toDate === "function" ? ts.toDate().getTime() : 0;
const shortZone = (z) => String(z || "").replace(" Lethbridge", "");

function closeModal() {
  if (state.unsubReviews) { state.unsubReviews(); state.unsubReviews = null; }
  $("modal-backdrop").classList.add("hidden");
  $("modal-body").replaceChildren();
}
function showModal(title, node) {
  $("modal-title").textContent = title;
  $("modal-body").replaceChildren(node);
  $("modal-backdrop").classList.remove("hidden");
}
function setTab(name) {
  state.tab = name;
  ["browse", "myposts", "account"].forEach((t) => {
    $(`view-${t}`).classList.toggle("hidden", t !== name);
    $(`nav-${t}`).classList.toggle("active", t === name);
  });
  if (name === "myposts") renderMyPosts();
  if (name === "account") renderAccount();
}

async function fetchUserProfile(uid, force = false) {
  if (!db || !uid) return null;
  if (!force && state.userCache.has(uid)) return state.userCache.get(uid);
  try {
    const snap = await fs.getDoc(fs.doc(db, "users", uid));
    const data = snap.exists() ? snap.data() : null;
    state.userCache.set(uid, data);
    return data;
  } catch { return null; }
}
async function fetchRatingsFor(listings, force = false) {
  const uids = [...new Set(listings.map((l) => l.ownerUid).filter(Boolean))];
  await Promise.all(uids.map((uid) => fetchUserProfile(uid, force)));
}

function buildListingCard(l, ownerMode) {
  const isOffer = l.type !== "REQUEST";
  const profile = state.userCache.get(l.ownerUid);
  const ownerName = profile?.displayName || l.ownerName || "Member";
  const ratingStr = profile ? fmtRating(profile.avgRating, profile.reviewCount) : "New";

  const cardAttrs = ownerMode ? { class: "card" } : {
    class: "card card-click",
    onclick: () => openProfileModal(l.ownerUid, ownerName, l)
  };

  let foot;
  if (ownerMode) {
    foot = el("div", { class: "card-foot" },
      el("div", { class: "row-gap", style: "margin-top:0" },
        el("button", { class: "btn btn-tonal btn-sm", type: "button", onclick: () => openListingModal(l) }, "Edit"),
        el("button", {
          class: "btn btn-outline btn-sm", type: "button",
          onclick: async () => {
            try {
              await fs.updateDoc(fs.doc(db, "listings", l.id), { active: !l.active });
              toast(l.active ? "Paused." : "Active.");
            } catch (e) { toast(e.message); }
          }
        }, l.active ? "Pause" : "Resume")
      ),
      el("button", {
        class: "btn btn-danger btn-sm", type: "button",
        onclick: async () => {
          if (!confirm(`Delete ${l.neighbourhood} listing?`)) return;
          try { await fs.deleteDoc(fs.doc(db, "listings", l.id)); toast("Deleted."); }
          catch (e) { toast(e.message); }
        }
      }, "Delete")
    );
  } else {
    let rightBtn = null;
    if (l.phone) {
      if (state.user) {
        const body = encodeURIComponent(`Hi, I saw your LethSnow listing in ${l.neighbourhood}.`);
        rightBtn = el("a", {
          class: "btn btn-primary btn-sm",
          href: `sms:${l.phone.trim()}?body=${body}`,
          onclick: (e) => e.stopPropagation()
        }, "Text");
      } else {
        rightBtn = el("button", {
          class: "btn btn-primary btn-sm", type: "button",
          onclick: (e) => { e.stopPropagation(); openAuthModal("login"); }
        }, "Log in");
      }
    } else {
      rightBtn = el("span", { class: "muted" }, "Details");
    }

    foot = el("div", { class: "card-foot" },
      el("button", {
        class: "owner-link", type: "button",
        onclick: (e) => { e.stopPropagation(); openProfileModal(l.ownerUid, ownerName, l); }
      }, el("strong", {}, ownerName), el("span", { class: "star" }, `★ ${ratingStr}`)),
      rightBtn
    );
  }

  return el("article", cardAttrs,
    el("div", { class: "card-top" },
      el("div", { class: "row-gap", style: "margin-top:0" },
        el("span", { class: `badge ${isOffer ? "badge-offer" : "badge-req"}` }, isOffer ? "OFFER" : "NEED"),
        !l.active ? el("span", { class: "badge badge-paused" }, "PAUSED") : null
      ),
      el("div", { class: "price" }, fmtPrice(l.rate, l.rateUnit))
    ),
    el("div", { class: "loc" }, l.neighbourhood, el("span", {}, ` · ${shortZone(l.zone)}`)),
    el("div", { class: "when" }, `${l.days} · ${l.timeWindow}`),
    l.notes ? el("p", { class: "notes" }, l.notes) : null,
    foot
  );
}

function renderBrowse() {
  const q = state.search.trim().toLowerCase();
  const items = state.listings.filter((l) => {
    if (state.filter === "North" && !String(l.zone).startsWith("North")) return false;
    if (state.filter === "South" && !String(l.zone).startsWith("South")) return false;
    if (state.filter === "West" && !String(l.zone).startsWith("West")) return false;
    if (state.filter === "OFFER" && l.type !== "OFFER") return false;
    if (state.filter === "REQUEST" && l.type !== "REQUEST") return false;
    if (q) {
      const p = state.userCache.get(l.ownerUid);
      const hay = `${l.neighbourhood} ${l.zone} ${l.notes} ${p?.displayName || l.ownerName} ${l.days} ${l.timeWindow}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if (state.sort === "price-asc") items.sort((a, b) => Number(a.rate || 0) - Number(b.rate || 0));
  else if (state.sort === "rating-desc") items.sort((a, b) => Number(state.userCache.get(b.ownerUid)?.avgRating || 0) - Number(state.userCache.get(a.ownerUid)?.avgRating || 0));
  else items.sort((a, b) => tsMs(b.createdAt) - tsMs(a.createdAt));
  $("listings-grid").replaceChildren(...items.map((l) => buildListingCard(l, false)));
  $("browse-empty").classList.toggle("hidden", items.length > 0);
}

function openAuthModal(initialMode = "login") {
  if (!isConfigured) { toast("Configure web/firebase-config.js first."); return; }
  let mode = initialMode;
  const nameInput = el("input", { type: "text", maxlength: "60", placeholder: "Full Name" });
  const nameWrap = el("label", {}, "Full Name", nameInput);
  const hoodInput = el("input", { type: "text", list: "hood-list", maxlength: "80", placeholder: "e.g. Legacy Ridge" });
  const hoodWrap = el("label", {}, "Neighbourhood (optional)", hoodInput);
  const emailInput = el("input", { type: "email", required: true, placeholder: "you@email.com" });
  const pwInput = el("input", { type: "password", required: true, minlength: "6", placeholder: "6+ characters" });
  const submitBtn = el("button", { class: "btn btn-primary", type: "submit" }, "Log In");
  const resetBtn = el("button", {
    class: "btn btn-outline", type: "button",
    onclick: async () => {
      const em = emailInput.value.trim();
      if (!em) { toast("Enter your email first."); return; }
      try { await fbAuth.sendPasswordResetEmail(auth, em); toast("Reset email sent."); }
      catch (e) { toast(e.message); }
    }
  }, "Forgot password?");
  const loginTab = el("button", { class: "chip", type: "button", onclick: () => syncMode("login") }, "Log In");
  const signupTab = el("button", { class: "chip", type: "button", onclick: () => syncMode("signup") }, "Sign Up");
  function syncMode(m) {
    mode = m;
    const s = m === "signup";
    loginTab.classList.toggle("active", !s);
    signupTab.classList.toggle("active", s);
    nameWrap.classList.toggle("hidden", !s);
    hoodWrap.classList.toggle("hidden", !s);
    resetBtn.classList.toggle("hidden", s);
    nameInput.required = s;
    submitBtn.textContent = s ? "Create Account" : "Log In";
    $("modal-title").textContent = s ? "Create Account" : "Log In";
  }
  const form = el("form", {
    class: "form-stack",
    onsubmit: async (ev) => {
      ev.preventDefault();
      const email = emailInput.value.trim(), pw = pwInput.value;
      const name = nameInput.value.trim(), hood = hoodInput.value.trim();
      if (!email || pw.length < 6 || (mode === "signup" && !name)) { toast("Check required fields."); return; }
      submitBtn.disabled = true;
      try {
        if (mode === "signup") {
          const cred = await fbAuth.createUserWithEmailAndPassword(auth, email, pw);
          await fs.setDoc(fs.doc(db, "users", cred.user.uid), {
            displayName: name, neighbourhood: hood, phone: "", bio: "",
            avgRating: 0, reviewCount: 0, createdAt: fs.serverTimestamp()
          });
          toast("Account created.");
        } else {
          await fbAuth.signInWithEmailAndPassword(auth, email, pw);
          toast("Signed in.");
        }
        closeModal();
      } catch (e) { toast(e.message); submitBtn.disabled = false; }
    }
  }, el("div", { class: "chips", style: "margin-bottom:0" }, loginTab, signupTab), nameWrap,
     el("label", {}, "Email", emailInput), el("label", {}, "Password", pwInput),
     hoodWrap, submitBtn, resetBtn);
  showModal("Log In", form);
  syncMode(mode);
}

function openListingModal(existing = null) {
  if (!state.user) { openAuthModal("login"); return; }
  const editing = Boolean(existing);
  const selectedDays = new Set(editing ? String(existing.days || "").split(",").map((s) => s.trim()).filter(Boolean) : []);
  const typeSel = el("select", {},
    el("option", { value: "OFFER", selected: !editing || existing.type === "OFFER" }, "Offering Shoveling"),
    el("option", { value: "REQUEST", selected: editing && existing.type === "REQUEST" }, "Need Shoveling")
  );
  const zoneSel = el("select", {}, ...ZONES.map((z) =>
    el("option", { value: z, selected: editing ? existing.zone === z : z === ZONES[0] }, z)
  ));
  const hoodInput = el("input", {
    type: "text", list: "hood-list", maxlength: "80", required: true,
    value: editing ? existing.neighbourhood : (state.myProfile?.neighbourhood || "")
  });
  const dayChecks = DAYS.map((d) => {
    const cb = el("input", { type: "checkbox", checked: selectedDays.has(d) });
    return { d, cb, node: el("label", { class: "day-toggle" }, cb, d) };
  });
  const timeInput = el("input", {
    type: "text", maxlength: "80", required: true,
    placeholder: "e.g. 4 PM - 8 PM", value: editing ? existing.timeWindow : ""
  });
  const rateInput = el("input", {
    type: "number", step: "0.01", min: "1", max: "10000", required: true,
    value: editing ? String(existing.rate) : ""
  });
  const unitSel = el("select", {},
    el("option", { value: "job", selected: !editing || existing.rateUnit === "job" }, "/job"),
    el("option", { value: "hr", selected: editing && existing.rateUnit === "hr" }, "/hr")
  );
  const phoneInput = el("input", {
    type: "tel", maxlength: "25", placeholder: "Optional",
    value: editing ? (existing.phone || "") : (state.myProfile?.phone || "")
  });
  const notesInput = el("textarea", {
    rows: "3", maxlength: "800", placeholder: "Shovel, snowblower, salt, driveway size..."
  }, editing ? (existing.notes || "") : "");
  const submitBtn = el("button", { class: "btn btn-primary", type: "submit" }, editing ? "Save Changes" : "Publish");
  const form = el("form", {
    class: "form-stack",
    onsubmit: async (ev) => {
      ev.preventDefault();
      const days = dayChecks.filter((x) => x.cb.checked).map((x) => x.d);
      const hood = hoodInput.value.trim(), timeWindow = timeInput.value.trim(), rate = Number(rateInput.value);
      if (!hood || !timeWindow || !days.length || !(rate > 0 && rate <= 10000)) {
        toast("Pick area, day(s), time window, and rate."); return;
      }
      submitBtn.disabled = true;
      const payload = {
        type: typeSel.value, zone: zoneSel.value, neighbourhood: hood,
        days: days.join(", "), timeWindow, rate, rateUnit: unitSel.value,
        phone: phoneInput.value.trim(), notes: notesInput.value.trim()
      };
      try {
        if (editing) {
          await fs.updateDoc(fs.doc(db, "listings", existing.id), payload);
          toast("Updated.");
        } else {
          const prof = await fetchUserProfile(state.user.uid, true);
          await fs.addDoc(fs.collection(db, "listings"), {
            ...payload, ownerUid: state.user.uid, ownerName: prof?.displayName || "Member",
            active: true, createdAt: fs.serverTimestamp()
          });
          toast("Published.");
        }
        closeModal();
      } catch (e) { toast(e.message); submitBtn.disabled = false; }
    }
  },
    el("label", {}, "Type", typeSel),
    el("label", {}, "Side", zoneSel),
    el("label", {}, "Neighbourhood or Street", hoodInput),
    el("div", {}, el("div", { style: "font-size:12.5px;font-weight:600;color:var(--muted);margin-bottom:5px" }, "Days"),
      el("div", { class: "days-grid" }, ...dayChecks.map((x) => x.node))),
    el("label", {}, "Time Window", timeInput),
    el("div", { class: "form-row" }, el("label", {}, "Rate ($)", rateInput), el("label", {}, "Unit", unitSel)),
    el("label", {}, "Phone (signed-in users only)", phoneInput),
    el("label", {}, "Notes", notesInput), submitBtn
  );
  showModal(editing ? "Edit Listing" : "New Listing", form);
}

function renderMyPosts() {
  const signedIn = Boolean(state.user);
  $("myposts-auth-gate").classList.toggle("hidden", signedIn);
  $("myposts-content").classList.toggle("hidden", !signedIn);
  if (!signedIn) return;
  const sorted = [...state.myListings].sort((a, b) => tsMs(b.createdAt) - tsMs(a.createdAt));
  $("myposts-grid").replaceChildren(...sorted.map((l) => buildListingCard(l, true)));
  $("myposts-empty").classList.toggle("hidden", sorted.length > 0);
}

async function renderAccount() {
  const signedIn = Boolean(state.user);
  $("account-auth-gate").classList.toggle("hidden", signedIn);
  $("account-content").classList.toggle("hidden", !signedIn);
  if (!signedIn) return;
  $("acct-email").textContent = state.user.email || "";
  const p = await fetchUserProfile(state.user.uid, true);
  state.myProfile = p;
  $("acct-name").value = p?.displayName || "";
  $("acct-hood").value = p?.neighbourhood || "";
  $("acct-phone").value = p?.phone || "";
  $("acct-bio").value = p?.bio || "";
  $("acct-rating").textContent = p?.reviewCount > 0 ? `★ ${fmtRating(p.avgRating, p.reviewCount)}` : "No reviews yet";
}

function openProfileModal(targetUid, fallbackName, listing = null) {
  if (!db) return;
  const headerName = el("h3", { style: "margin:0;font-size:17px" }, fallbackName);
  const headerHood = el("div", { class: "muted" }, "Loading...");
  const headerRating = el("div", { class: "star", style: "margin-top:4px" }, "");
  const headerBio = el("p", { class: "notes" }, "");
  const actionRow = el("div", { class: "row-gap" });
  const revList = el("div", {}, el("p", { class: "muted" }, "Loading reviews..."));
  const wrap = el("div", {},
    el("div", { class: "panel", style: "background:var(--surface-low)" }, headerName, headerHood, headerRating, headerBio, actionRow),
    el("div", { class: "muted", style: "font-weight:700;margin-top:10px" }, "Reviews"), revList
  );
  showModal(listing ? `${listing.neighbourhood} · ${shortZone(listing.zone)}` : "Account", wrap);

  (async () => {
    const p = await fetchUserProfile(targetUid, true);
    headerName.textContent = p?.displayName || fallbackName;
    headerHood.textContent = p?.neighbourhood ? `${p.neighbourhood}, Lethbridge` : "Lethbridge, AB";
    headerRating.textContent = p?.reviewCount > 0 ? `★ ${fmtRating(p.avgRating, p.reviewCount)}` : "No reviews yet";
    headerBio.textContent = p?.bio || (listing?.notes || "No bio yet.");
    const phone = (listing?.phone || p?.phone || "").trim();
    actionRow.replaceChildren();
    if (phone && state.user) {
      actionRow.append(
        el("a", { class: "btn btn-primary btn-sm", href: `sms:${phone}` }, "Text"),
        el("button", {
          class: "btn btn-tonal btn-sm", type: "button",
          onclick: async () => {
            try { await navigator.clipboard.writeText(phone); toast("Phone copied."); }
            catch { toast(phone); }
          }
        }, "Copy #")
      );
    }
    if (!state.user || state.user.uid !== targetUid) {
      actionRow.append(el("button", {
        class: "btn btn-outline btn-sm", type: "button",
        onclick: () => state.user ? openReviewModal(targetUid, headerName.textContent, listing) : openAuthModal("login")
      }, "Review"));
    }
    if (listing && state.user && state.user.uid !== targetUid) {
      actionRow.append(el("button", {
        class: "btn btn-danger btn-sm", type: "button",
        onclick: () => openReportModal(listing.id)
      }, "Report"));
    }
  })();

  if (state.unsubReviews) state.unsubReviews();
  const rq = fs.query(fs.collection(db, "reviews"), fs.where("targetUid", "==", targetUid));
  state.unsubReviews = fs.onSnapshot(rq, (snap) => {
    const revs = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => tsMs(b.createdAt) - tsMs(a.createdAt));
    if (!revs.length) {
      revList.replaceChildren(el("p", { class: "muted" }, "No reviews yet.")); return;
    }
    revList.replaceChildren(...revs.map((r) =>
      el("div", { class: "review-item" },
        el("div", { class: "row-between" }, el("strong", {}, r.reviewerName || "Member"), el("span", { class: "star" }, `★ ${r.rating}/5`)),
        el("div", { class: "muted" }, fmtDate(r.createdAt)),
        el("p", { class: "notes" }, r.comment || "")
      )
    ));
  }, (e) => toast(e.message));
}

function openReviewModal(targetUid, targetName, listing = null) {
  const starSel = el("select", {}, ...[5, 4, 3, 2, 1].map((n) => el("option", { value: String(n) }, `${n} star${n > 1 ? "s" : ""}`)));
  const commentInput = el("textarea", { rows: "3", maxlength: "600", required: true, placeholder: "Punctuality, quality, sidewalk clean?" });
  const submitBtn = el("button", { class: "btn btn-primary", type: "submit" }, "Post Review");
  const form = el("form", {
    class: "form-stack",
    onsubmit: async (ev) => {
      ev.preventDefault();
      const stars = Math.max(1, Math.min(5, Math.round(Number(starSel.value))));
      const comment = commentInput.value.trim();
      if (!comment) { toast("Add a comment."); return; }
      submitBtn.disabled = true;
      try {
        const me = await fetchUserProfile(state.user.uid, true);
        const userRef = fs.doc(db, "users", targetUid);
        const revRef = fs.doc(db, "reviews", `${targetUid}_${state.user.uid}`);
        await fs.runTransaction(db, async (tx) => {
          const userSnap = await tx.get(userRef);
          const oldRev = await tx.get(revRef);
          if (!userSnap.exists()) throw new Error("Profile not found.");
          const u = userSnap.data();
          let sum = (typeof u.avgRating === "number" ? u.avgRating : 0) * (typeof u.reviewCount === "number" ? u.reviewCount : 0);
          let newCnt = typeof u.reviewCount === "number" ? u.reviewCount : 0;
          if (oldRev.exists() && typeof oldRev.data().rating === "number") sum = sum - oldRev.data().rating + stars;
          else { sum += stars; newCnt += 1; }
          tx.set(revRef, {
            targetUid, reviewerUid: state.user.uid, reviewerName: me?.displayName || "Member",
            rating: stars, comment, createdAt: fs.serverTimestamp()
          });
          tx.update(userRef, { avgRating: newCnt > 0 ? sum / newCnt : 0, reviewCount: newCnt });
        });
        state.userCache.delete(targetUid);
        toast("Review posted.");
        openProfileModal(targetUid, targetName, listing);
      } catch (e) { toast(e.message); submitBtn.disabled = false; }
    }
  }, el("label", {}, "Rating", starSel), el("label", {}, "Comment", commentInput),
     el("div", { class: "row-gap" }, submitBtn,
       el("button", { class: "btn btn-outline", type: "button", onclick: () => openProfileModal(targetUid, targetName, listing) }, "Back")));
  showModal(`Review ${targetName}`, form);
}

function openReportModal(listingId) {
  const reasonInput = el("textarea", { rows: "3", maxlength: "300", required: true, placeholder: "Spam, scam, wrong area..." });
  const submitBtn = el("button", { class: "btn btn-danger", type: "submit" }, "Submit Report");
  const form = el("form", {
    class: "form-stack",
    onsubmit: async (ev) => {
      ev.preventDefault();
      const reason = reasonInput.value.trim();
      if (!reason) return;
      submitBtn.disabled = true;
      try {
        await fs.addDoc(fs.collection(db, "reports"), {
          listingId, reporterUid: state.user.uid, reason, createdAt: fs.serverTimestamp()
        });
        toast("Reported."); closeModal();
      } catch (e) { toast(e.message); submitBtn.disabled = false; }
    }
  }, el("label", {}, "Reason", reasonInput), submitBtn);
  showModal("Report Listing", form);
}

function attachBrowseListener() {
  if (state.unsubBrowse) state.unsubBrowse();
  const q = fs.query(fs.collection(db, "listings"), fs.where("active", "==", true));
  state.unsubBrowse = fs.onSnapshot(q, async (snap) => {
    state.listings = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    await fetchRatingsFor(state.listings);
    renderBrowse();
  }, (e) => toast(e.message));
}

function attachMyPostsListener() {
  if (state.unsubMyPosts) { state.unsubMyPosts(); state.unsubMyPosts = null; }
  if (!state.user) { state.myListings = []; renderMyPosts(); return; }
  const q = fs.query(fs.collection(db, "listings"), fs.where("ownerUid", "==", state.user.uid));
  state.unsubMyPosts = fs.onSnapshot(q, (snap) => {
    state.myListings = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (state.tab === "myposts") renderMyPosts();
  }, (e) => toast(e.message));
}

function bindEvents() {
  $("hood-list").replaceChildren(...HOODS.map((h) => el("option", { value: h })));
  $("nav-browse").onclick = () => setTab("browse");
  $("nav-myposts").onclick = () => setTab("myposts");
  $("nav-account").onclick = () => setTab("account");
  $("btn-new-listing").onclick = () => openListingModal(null);
  $("btn-myposts-signin").onclick = () => openAuthModal("login");
  $("btn-acct-signin").onclick = () => openAuthModal("login");
  $("search-input").addEventListener("input", (e) => { state.search = e.target.value; renderBrowse(); });
  $("sort-select").addEventListener("change", (e) => { state.sort = e.target.value; renderBrowse(); });
  $("zone-chips").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip"); if (!btn) return;
    document.querySelectorAll("#zone-chips .chip").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active"); state.filter = btn.dataset.filter; renderBrowse();
  });
  $("palette-picker").addEventListener("click", (e) => {
    const btn = e.target.closest(".swatch"); if (!btn) return;
    applyPalette(btn.dataset.pal);
  });
  darkMq.addEventListener("change", () => applyPalette(document.documentElement.dataset.palette));
  $("btn-acct-reviews").onclick = () => {
    if (state.user) openProfileModal(state.user.uid, $("acct-name").value.trim() || "My Profile");
  };
  $("acct-form").addEventListener("submit", async (e) => {
    e.preventDefault(); if (!state.user) return;
    const displayName = $("acct-name").value.trim();
    if (!displayName) { toast("Display name is required."); return; }
    try {
      const updates = {
        displayName, neighbourhood: $("acct-hood").value.trim(),
        phone: $("acct-phone").value.trim(), bio: $("acct-bio").value.trim()
      };
      const ref = fs.doc(db, "users", state.user.uid);
      const snap = await fs.getDoc(ref);
      await fs.setDoc(ref, snap.exists() ? updates : { ...updates, avgRating: 0, reviewCount: 0, createdAt: fs.serverTimestamp() }, { merge: true });
      state.userCache.delete(state.user.uid);
      toast("Saved."); renderAccount(); renderBrowse();
    } catch (err) { toast(err.message); }
  });
  $("btn-acct-signout").onclick = async () => { await fbAuth.signOut(auth); toast("Signed out."); };
  $("modal-close").onclick = closeModal;
  $("modal-backdrop").addEventListener("click", (e) => { if (e.target === $("modal-backdrop")) closeModal(); });
}

function boot() {
  applyPalette(document.documentElement.dataset.palette);
  bindEvents();
  if (!isConfigured) {
    const b = $("config-banner");
    b.textContent = "Finish setup: add your firebaseConfig values in web/firebase-config.js.";
    b.classList.remove("hidden"); return;
  }
  attachBrowseListener();
  fbAuth.onAuthStateChanged(auth, async (u) => {
    state.user = u;
    $("nav-account").textContent = u ? "Account" : "Log In";
    state.myProfile = u ? await fetchUserProfile(u.uid, true) : null;
    attachMyPostsListener(); renderBrowse();
    if (state.tab === "account") renderAccount();
    if (state.tab === "myposts") renderMyPosts();
  });
}

boot();
