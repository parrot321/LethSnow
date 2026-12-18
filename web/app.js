import { auth, db, fbAuth, fs, isConfigured } from "./firebase-config.js";

const ZONES = ["North Lethbridge", "South Lethbridge", "West Lethbridge"];
const HOODS = [
  "Legacy Ridge", "Uplands", "BlackWolf", "Park Meadows", "Staffordville",
  "Westminster", "Senator Buchanan", "St. Edwards", "Winston Churchill", "Hardieville",
  "Downtown", "Henderson", "Fairmont Park", "Chinook Heights", "Fleetwood",
  "Copperwood", "Heritage Heights", "Benton Crossing", "West Highlands"
];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "After Snowfall (24h)"];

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

let toastTimer = null;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg || "Done";
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3200);
}

function fmtDate(ts) {
  if (!ts || typeof ts.toDate !== "function") return "Just now";
  return ts.toDate().toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}
function fmtRating(avg, count) {
  return !count ? "New" : `${Number(avg || 0).toFixed(1)} (${count})`;
}
function fmtPrice(rate, unit) {
  const n = Number(rate || 0);
  const val = Number.isInteger(n) ? n.toFixed(0) : n.toFixed(2);
  return `$${val}/${unit || "job"}`;
}
function tsMs(ts) {
  return ts && typeof ts.toDate === "function" ? ts.toDate().getTime() : 0;
}

function closeModal() {
  if (state.unsubReviews) { state.unsubReviews(); state.unsubReviews = null; }
  $("modal-backdrop").classList.add("hidden");
  $("modal-body").replaceChildren();
}
function showModal(title, contentNode) {
  $("modal-title").textContent = title;
  $("modal-body").replaceChildren(contentNode);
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
  const ratingStr = profile ? fmtRating(profile.avgRating, profile.reviewCount) : "New";
  const actions = el("div", { class: "row-gap" });
  if (ownerMode) {
    actions.append(
      el("button", { class: "btn btn-outline btn-sm", type: "button", onclick: () => openListingModal(l) }, "Edit"),
      el("button", {
        class: "btn btn-outline btn-sm", type: "button",
        onclick: async () => {
          try {
            await fs.updateDoc(fs.doc(db, "listings", l.id), { active: !l.active });
            toast(l.active ? "Listing paused." : "Listing active.");
          } catch (e) { toast(e.message); }
        }
      }, l.active ? "Pause" : "Activate"),
      el("button", {
        class: "btn btn-danger btn-sm", type: "button",
        onclick: async () => {
          if (!confirm(`Delete your ${l.neighbourhood} listing permanently?`)) return;
          try { await fs.deleteDoc(fs.doc(db, "listings", l.id)); toast("Listing deleted."); }
          catch (e) { toast(e.message); }
        }
      }, "Delete")
    );
  } else {
    actions.append(
      el("button", {
        class: "btn btn-outline btn-sm", type: "button",
        onclick: () => openProfileModal(l.ownerUid, l.ownerName || "Lethbridge Member")
      }, "Account & Reviews")
    );
    if (l.phone) {
      if (state.user) {
        const body = encodeURIComponent(`Hi! Saw your LethSnow listing in ${l.neighbourhood}.`);
        actions.append(
          el("a", { class: "btn btn-primary btn-sm", href: `sms:${l.phone.trim()}?body=${body}` }, "Text"),
          el("button", {
            class: "btn btn-outline btn-sm", type: "button",
            onclick: async () => {
              try { await navigator.clipboard.writeText(l.phone.trim()); toast("Phone copied."); }
              catch { toast(l.phone.trim()); }
            }
          }, "Copy #")
        );
      } else {
        actions.append(
          el("button", { class: "btn btn-primary btn-sm", type: "button", onclick: () => openAuthModal("login") }, "Sign in to Contact")
        );
      }
    }
    if (state.user && state.user.uid !== l.ownerUid) {
      actions.append(
        el("button", { class: "btn btn-outline btn-sm", type: "button", onclick: () => openReportModal(l.id) }, "Report")
      );
    }
  }
  return el("article", { class: "card" },
    el("div", { class: "card-top" },
      el("div", { class: "row-gap", style: "margin-top:0" },
        el("span", { class: `badge ${isOffer ? "badge-offer" : "badge-req"}` }, isOffer ? "OFFERING" : "NEED HELP"),
        !l.active ? el("span", { class: "badge badge-paused" }, "PAUSED") : null
      ),
      el("div", { class: "price" }, fmtPrice(l.rate, l.rateUnit))
    ),
    el("div", { class: "loc" }, `${l.neighbourhood} • ${l.zone}`),
    el("div", { class: "when" }, `${l.days}  |  ${l.timeWindow}`),
    l.notes ? el("p", { class: "notes" }, l.notes) : null,
    el("div", { class: "owner-row" },
      el("strong", {}, l.ownerName || "Lethbridge Member"),
      el("span", { class: "star" }, `★ ${ratingStr}`)
    ),
    actions
  );
}

function renderBrowse() {
  const q = state.search.trim().toLowerCase();
  let items = state.listings.filter((l) => {
    if (state.filter === "North" && !String(l.zone).startsWith("North")) return false;
    if (state.filter === "South" && !String(l.zone).startsWith("South")) return false;
    if (state.filter === "West" && !String(l.zone).startsWith("West")) return false;
    if (state.filter === "OFFER" && l.type !== "OFFER") return false;
    if (state.filter === "REQUEST" && l.type !== "REQUEST") return false;
    if (q) {
      const hay = `${l.neighbourhood} ${l.zone} ${l.notes} ${l.ownerName} ${l.days} ${l.timeWindow}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if (state.sort === "price-asc") {
    items.sort((a, b) => Number(a.rate || 0) - Number(b.rate || 0));
  } else if (state.sort === "rating-desc") {
    items.sort((a, b) => Number(state.userCache.get(b.ownerUid)?.avgRating || 0) - Number(state.userCache.get(a.ownerUid)?.avgRating || 0));
  } else {
    items.sort((a, b) => tsMs(b.createdAt) - tsMs(a.createdAt));
  }
  $("listings-grid").replaceChildren(...items.map((l) => buildListingCard(l, false)));
  $("browse-empty").classList.toggle("hidden", items.length > 0);
}

function openAuthModal(initialMode = "login") {
  if (!isConfigured) { toast("Configure web/firebase-config.js first."); return; }
  let mode = initialMode;
  const nameInput = el("input", { type: "text", maxlength: "60", placeholder: "Full Name" });
  const nameWrap = el("label", {}, "Full Name", nameInput);
  const hoodInput = el("input", { type: "text", list: "hood-list", maxlength: "80", placeholder: "e.g. Legacy Ridge" });
  const hoodWrap = el("label", {}, "Home Neighbourhood (optional)", hoodInput);
  const emailInput = el("input", { type: "email", required: true, placeholder: "you@email.com" });
  const pwInput = el("input", { type: "password", required: true, minlength: "6", placeholder: "6+ characters" });
  const submitBtn = el("button", { class: "btn btn-primary", type: "submit" }, "Log In");
  const resetBtn = el("button", {
    class: "btn btn-outline", type: "button",
    onclick: async () => {
      const em = emailInput.value.trim();
      if (!em) { toast("Enter your email first."); return; }
      try { await fbAuth.sendPasswordResetEmail(auth, em); toast("Password reset email sent."); }
      catch (e) { toast(e.message); }
    }
  }, "Forgot password?");
  const loginTab = el("button", { class: "chip", type: "button", onclick: () => syncMode("login") }, "Log In");
  const signupTab = el("button", { class: "chip", type: "button", onclick: () => syncMode("signup") }, "Sign Up");
  function syncMode(m) {
    mode = m;
    const isSignup = m === "signup";
    loginTab.classList.toggle("active", !isSignup);
    signupTab.classList.toggle("active", isSignup);
    nameWrap.classList.toggle("hidden", !isSignup);
    hoodWrap.classList.toggle("hidden", !isSignup);
    resetBtn.classList.toggle("hidden", isSignup);
    nameInput.required = isSignup;
    submitBtn.textContent = isSignup ? "Create Account" : "Log In";
    $("modal-title").textContent = isSignup ? "Create Account" : "Log In";
  }
  const form = el("form", {
    class: "form-stack",
    onsubmit: async (ev) => {
      ev.preventDefault();
      const email = emailInput.value.trim(), pw = pwInput.value;
      const name = nameInput.value.trim(), hood = hoodInput.value.trim();
      if (!email || pw.length < 6) { toast("Enter a valid email and 6+ character password."); return; }
      if (mode === "signup" && !name) { toast("Enter your full name."); return; }
      submitBtn.disabled = true;
      try {
        if (mode === "signup") {
          const cred = await fbAuth.createUserWithEmailAndPassword(auth, email, pw);
          await fs.setDoc(fs.doc(db, "users", cred.user.uid), {
            displayName: name, neighbourhood: hood, phone: "", bio: "",
            avgRating: 0, reviewCount: 0, createdAt: fs.serverTimestamp()
          });
          toast("Account created!");
        } else {
          await fbAuth.signInWithEmailAndPassword(auth, email, pw);
          toast("Signed in!");
        }
        closeModal();
      } catch (e) { toast(e.message); submitBtn.disabled = false; }
    }
  }, el("div", { class: "chips" }, loginTab, signupTab), nameWrap,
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
    placeholder: "e.g. 4 PM - 8 PM, Mornings", value: editing ? existing.timeWindow : ""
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
  const submitBtn = el("button", { class: "btn btn-primary", type: "submit" }, editing ? "Save Changes" : "Publish Listing");
  const form = el("form", {
    class: "form-stack",
    onsubmit: async (ev) => {
      ev.preventDefault();
      const days = dayChecks.filter((x) => x.cb.checked).map((x) => x.d);
      const hood = hoodInput.value.trim(), timeWindow = timeInput.value.trim(), rate = Number(rateInput.value);
      if (!hood || !timeWindow || !days.length || !(rate > 0 && rate <= 10000)) {
        toast("Fill neighbourhood, at least one day, time window, and valid rate."); return;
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
          toast("Listing updated!");
        } else {
          const prof = await fetchUserProfile(state.user.uid, true);
          await fs.addDoc(fs.collection(db, "listings"), {
            ...payload, ownerUid: state.user.uid, ownerName: prof?.displayName || "Lethbridge Member",
            active: true, createdAt: fs.serverTimestamp()
          });
          toast("Listing published!");
        }
        closeModal();
      } catch (e) { toast(e.message); submitBtn.disabled = false; }
    }
  },
    el("label", {}, "Listing Type", typeSel),
    el("label", {}, "Lethbridge Side", zoneSel),
    el("label", {}, "Neighbourhood or Street", hoodInput),
    el("div", {}, el("div", { style: "font-size:13px;font-weight:600;margin-bottom:4px" }, "Available Days"),
      el("div", { class: "days-grid" }, ...dayChecks.map((x) => x.node))),
    el("label", {}, "Time Window", timeInput),
    el("div", { class: "form-row" }, el("label", {}, "Rate ($ CAD)", rateInput), el("label", {}, "Unit", unitSel)),
    el("label", {}, "Phone Number (shown only to signed-in users)", phoneInput),
    el("label", {}, "Notes & Equipment", notesInput), submitBtn
  );
  showModal(editing ? "Edit Listing" : "New Shoveling Listing", form);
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

async function openProfileModal(targetUid, fallbackName) {
  if (!db) return;
  const headerName = el("h3", { style: "margin:0" }, fallbackName);
  const headerHood = el("div", { class: "muted" }, "Loading profile...");
  const headerRating = el("div", { class: "star", style: "margin-top:6px" }, "");
  const headerBio = el("p", { class: "notes" }, "");
  const actionRow = el("div", { class: "row-gap" });
  const revList = el("div", {}, el("p", { class: "muted" }, "Loading reviews..."));
  const wrap = el("div", {},
    el("div", { class: "panel" }, headerName, headerHood, headerRating, headerBio, actionRow),
    el("h4", { style: "margin:10px 0 4px" }, "Account Reviews"), revList
  );
  showModal("Account & Reviews", wrap);

  const loadHeader = async () => {
    const p = await fetchUserProfile(targetUid, true);
    if (!p) { headerHood.textContent = "Lethbridge, AB"; return; }
    headerName.textContent = p.displayName || fallbackName;
    headerHood.textContent = p.neighbourhood ? `${p.neighbourhood}, Lethbridge` : "Lethbridge, AB";
    headerRating.textContent = p.reviewCount > 0 ? `★ ${fmtRating(p.avgRating, p.reviewCount)}` : "No reviews yet";
    headerBio.textContent = p.bio || "No bio added yet.";
    actionRow.replaceChildren();
    if (!state.user || state.user.uid !== targetUid) {
      actionRow.append(el("button", {
        class: "btn btn-primary btn-sm", type: "button",
        onclick: () => state.user ? openReviewModal(targetUid, headerName.textContent) : openAuthModal("login")
      }, "Write Review"));
    }
    if (p.phone && state.user) {
      actionRow.append(el("a", { class: "btn btn-outline btn-sm", href: `sms:${p.phone.trim()}` }, "Text"));
    }
  };
  loadHeader();

  if (state.unsubReviews) state.unsubReviews();
  const rq = fs.query(fs.collection(db, "reviews"), fs.where("targetUid", "==", targetUid));
  state.unsubReviews = fs.onSnapshot(rq, (snap) => {
    const revs = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => tsMs(b.createdAt) - tsMs(a.createdAt));
    if (!revs.length) {
      revList.replaceChildren(el("p", { class: "muted" }, "No reviews yet for this account.")); return;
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

function openReviewModal(targetUid, targetName) {
  const starSel = el("select", {}, ...[5, 4, 3, 2, 1].map((n) => el("option", { value: String(n) }, `${n} star${n > 1 ? "s" : ""}`)));
  const commentInput = el("textarea", { rows: "3", maxlength: "600", required: true, placeholder: "Punctuality, quality, sidewalk clean?" });
  const submitBtn = el("button", { class: "btn btn-primary", type: "submit" }, "Post Review");
  const form = el("form", {
    class: "form-stack",
    onsubmit: async (ev) => {
      ev.preventDefault();
      const stars = Math.max(1, Math.min(5, Math.round(Number(starSel.value))));
      const comment = commentInput.value.trim();
      if (!comment) { toast("Add a brief comment."); return; }
      submitBtn.disabled = true;
      try {
        const me = await fetchUserProfile(state.user.uid, true);
        const myName = me?.displayName || "Lethbridge Member";
        const userRef = fs.doc(db, "users", targetUid);
        const revRef = fs.doc(db, "reviews", `${targetUid}_${state.user.uid}`);
        await fs.runTransaction(db, async (tx) => {
          const userSnap = await tx.get(userRef);
          const oldRev = await tx.get(revRef);
          if (!userSnap.exists()) throw new Error("Profile not found.");
          const u = userSnap.data();
          const oldAvg = typeof u.avgRating === "number" ? u.avgRating : 0;
          const oldCnt = typeof u.reviewCount === "number" ? u.reviewCount : 0;
          let sum = oldAvg * oldCnt, newCnt = oldCnt;
          if (oldRev.exists() && typeof oldRev.data().rating === "number") {
            sum = sum - oldRev.data().rating + stars;
          } else { sum += stars; newCnt += 1; }
          tx.set(revRef, {
            targetUid, reviewerUid: state.user.uid, reviewerName: myName,
            rating: stars, comment, createdAt: fs.serverTimestamp()
          });
          tx.update(userRef, { avgRating: newCnt > 0 ? sum / newCnt : 0, reviewCount: newCnt });
        });
        state.userCache.delete(targetUid);
        toast("Review posted!");
        openProfileModal(targetUid, targetName);
      } catch (e) { toast(e.message); submitBtn.disabled = false; }
    }
  }, el("label", {}, "Rating", starSel), el("label", {}, "Comment", commentInput),
     el("div", { class: "row-gap" }, submitBtn,
       el("button", { class: "btn btn-outline", type: "button", onclick: () => openProfileModal(targetUid, targetName) }, "Back")));
  showModal(`Review ${targetName}`, form);
}

function openReportModal(listingId) {
  const reasonInput = el("textarea", { rows: "3", maxlength: "300", required: true, placeholder: "Spam, scam, wrong location, or inappropriate content..." });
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
        toast("Report sent for review."); closeModal();
      } catch (e) { toast(e.message); submitBtn.disabled = false; }
    }
  }, el("label", {}, "Why are you reporting this listing?", reasonInput), submitBtn);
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
  $("btn-header-auth").onclick = () => state.user ? setTab("account") : openAuthModal("login");
  $("btn-new-listing").onclick = () => openListingModal(null);
  $("btn-myposts-new").onclick = () => openListingModal(null);
  $("btn-myposts-signin").onclick = () => openAuthModal("login");
  $("btn-acct-signin").onclick = () => openAuthModal("login");
  $("btn-refresh-browse").onclick = async () => {
    await fetchRatingsFor(state.listings, true); renderBrowse(); toast("Refreshed.");
  };
  $("search-input").addEventListener("input", (e) => { state.search = e.target.value; renderBrowse(); });
  $("sort-select").addEventListener("change", (e) => { state.sort = e.target.value; renderBrowse(); });
  $("zone-chips").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip"); if (!btn) return;
    document.querySelectorAll("#zone-chips .chip").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active"); state.filter = btn.dataset.filter; renderBrowse();
  });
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
      toast("Profile saved!"); renderAccount();
    } catch (err) { toast(err.message); }
  });
  $("btn-acct-signout").onclick = async () => { await fbAuth.signOut(auth); toast("Signed out."); };
  $("modal-close").onclick = closeModal;
  $("modal-backdrop").addEventListener("click", (e) => { if (e.target === $("modal-backdrop")) closeModal(); });
}

function boot() {
  bindEvents();
  if (!isConfigured) {
    const b = $("config-banner");
    b.textContent = "Finish setup: add your firebaseConfig values in web/firebase-config.js, then push to GitHub.";
    b.classList.remove("hidden"); return;
  }
  attachBrowseListener();
  fbAuth.onAuthStateChanged(auth, async (u) => {
    state.user = u;
    $("btn-header-auth").textContent = u ? "Account" : "Log In";
    state.myProfile = u ? await fetchUserProfile(u.uid, true) : null;
    attachMyPostsListener(); renderBrowse();
    if (state.tab === "account") renderAccount();
    if (state.tab === "myposts") renderMyPosts();
  });
}

boot();
