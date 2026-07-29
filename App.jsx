import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";

// ---- Menu: one product, three spice levels ----
const SPICE_LEVELS = [
  { id: "regular", symbol: "Ch", number: 1, name: "Regular", desc: "Classic build, house chimichurri." },
  { id: "barely", symbol: "Ch·", number: 2, name: "Barely Spicy", desc: "A light kick of heat." },
  { id: "extra", symbol: "Ch··", number: 3, name: "Extra Spicy", desc: "Chili-oil finish, full heat." },
];

const ADDON = { id: "addon", name: "Extra chimichurri + extra bread", price: 5 };

const PICKUP_WINDOWS = ["ASAP", "12:00 PM", "1:00 PM", "5:30 PM", "6:30 PM", "7:00 PM"];

// Pricing: 1 for $7, 2 for $13, 3 for $20 — the rebate stops there.
// Anything past 3 is full price ($7) per additional sandwich.
function priceForCount(n) {
  if (n <= 0) return 0;
  const table = [0, 7, 13, 20];
  if (n <= 3) return table[n];
  return 20 + (n - 3) * 7;
}

function genOrderCode(n) {
  return `Ch-${String(n).padStart(3, "0")}`;
}

function normalizePhone(p) {
  return p.replace(/\D/g, "");
}

async function getCredit(phone) {
  const digits = normalizePhone(phone);
  if (!digits) return 0;
  const { data, error } = await supabase.from("credits").select("balance").eq("phone", digits).maybeSingle();
  if (error || !data) return 0;
  return data.balance || 0;
}

async function setCredit(phone, balance) {
  const digits = normalizePhone(phone);
  if (!digits) return;
  await supabase.from("credits").upsert({ phone: digits, balance: Math.max(0, balance) });
}

function useOrders() {
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const refresh = async () => {
    const { data, error } = await supabase.from("orders").select("*").order("created_at", { ascending: true });
    if (!error && data) setItems(data);
    setLoaded(true);
  };

  useEffect(() => {
    refresh();
  }, []);

  return { items, refresh, loaded };
}

export default function App() {
  const [viewMode, setViewMode] = useState("order"); // order | kitchen
  const [qtys, setQtys] = useState({ regular: 0, barely: 0, extra: 0 });
  const [addonQty, setAddonQty] = useState(0);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [mode, setMode] = useState("pickup");
  const [address, setAddress] = useState("");
  const [when, setWhen] = useState(PICKUP_WINDOWS[0]);
  const [notes, setNotes] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [ownCredit, setOwnCredit] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(null);
  const [error, setError] = useState("");

  const { items: orders, refresh } = useOrders();

  const totalSandwiches = qtys.regular + qtys.barely + qtys.extra;
  const sandwichCost = priceForCount(totalSandwiches);
  const addonCost = addonQty * ADDON.price;
  const creditApplied = Math.min(ownCredit, sandwichCost + addonCost);
  const total = Math.max(0, sandwichCost + addonCost - creditApplied);

  useEffect(() => {
    const digits = normalizePhone(phone);
    if (digits.length < 7) {
      setOwnCredit(0);
      return;
    }
    const t = setTimeout(async () => {
      const bal = await getCredit(phone);
      setOwnCredit(bal);
    }, 400);
    return () => clearTimeout(t);
  }, [phone]);

  useEffect(() => {
    // keep add-on count from exceeding number of sandwiches ordered
    if (addonQty > totalSandwiches) setAddonQty(totalSandwiches);
  }, [totalSandwiches]);

  const setQty = (id, delta) => {
    setQtys((q) => ({ ...q, [id]: Math.max(0, q[id] + delta) }));
  };

  const submitOrder = async () => {
    setError("");
    if (totalSandwiches === 0) {
      setError("Add at least one choripan before submitting.");
      return;
    }
    if (!name.trim() || !phone.trim()) {
      setError("Name and phone are required.");
      return;
    }
    if (mode === "delivery" && !address.trim()) {
      setError("Add a delivery address.");
      return;
    }
    setSubmitting(true);
    try {
      const code = genOrderCode(orders.length + 1);
      const refCode = referralCode.trim();
      const isSelfReferral = refCode && normalizePhone(refCode) === normalizePhone(phone);

      const orderRow = {
        code,
        name: name.trim(),
        phone: phone.trim(),
        mode,
        address: mode === "delivery" ? address.trim() : "",
        when_slot: when,
        notes: notes.trim(),
        lines: SPICE_LEVELS.filter((s) => qtys[s.id] > 0).map((s) => ({ name: s.name, symbol: s.symbol, qty: qtys[s.id] })),
        addon_qty: addonQty,
        sandwich_cost: sandwichCost,
        addon_cost: addonCost,
        credit_applied: creditApplied,
        referral_code: isSelfReferral ? "" : refCode,
        total,
      };

      const { data, error: insertError } = await supabase.from("orders").insert(orderRow).select().single();
      if (insertError) throw insertError;

      // deduct whatever credit was just used
      if (creditApplied > 0) {
        await setCredit(phone, ownCredit - creditApplied);
      }
      // pay the referrer $2 automatically, credited to their next order
      if (refCode && !isSelfReferral) {
        const refBalance = await getCredit(refCode);
        await setCredit(refCode, refBalance + 2);
      }

      setConfirmed(data);
      await refresh();
      setQtys({ regular: 0, barely: 0, extra: 0 });
      setAddonQty(0);
      setNotes("");
      setReferralCode("");
      setOwnCredit(0);
    } catch (e) {
      console.error(e);
      setError("Couldn't submit the order. Try again.");
    }
    setSubmitting(false);
  };

  return (
    <div style={styles.page}>
      <style>{fontImports}</style>
      <header style={styles.header}>
        <div style={styles.headerInner}>
          <div style={styles.wordmarkRow}>
            <div style={styles.elementLogo}>
              <span style={styles.elementNumber}>01</span>
              <span style={styles.elementSymbol}>Br</span>
              <span style={styles.elementName}>Breaking Bread</span>
            </div>
            <nav style={styles.nav}>
              <button
                onClick={() => setViewMode("order")}
                style={{ ...styles.navBtn, ...(viewMode === "order" ? styles.navBtnActive : {}) }}
              >
                Order
              </button>
              <button
                onClick={() => setViewMode("kitchen")}
                style={{ ...styles.navBtn, ...(viewMode === "kitchen" ? styles.navBtnActive : {}) }}
              >
                Kitchen ticket rail
              </button>
            </nav>
          </div>
          <p style={styles.tagline}>Argentine choripan, cooked to order. $7 for 1 · $13 for 2 · $20 for 3.</p>
        </div>
      </header>

      {viewMode === "order" ? (
        <main style={styles.main}>
          {confirmed ? (
            <ConfirmationCard order={confirmed} onNew={() => setConfirmed(null)} />
          ) : (
            <>
              <section style={styles.menuSection}>
                <h2 style={styles.sectionTitle}>Pick your heat</h2>
                <div style={styles.menuGrid}>
                  {SPICE_LEVELS.map((s) => (
                    <SpiceTile key={s.id} item={s} qty={qtys[s.id]} onChange={(d) => setQty(s.id, d)} />
                  ))}
                </div>
              </section>

              <section style={styles.addonSection}>
                <h2 style={styles.sectionTitle}>Add-on</h2>
                <div style={styles.addonRow}>
                  <div>
                    <div style={styles.addonName}>{ADDON.name}</div>
                    <div style={styles.addonPrice}>+${ADDON.price} each</div>
                  </div>
                  <div style={styles.qtyRow}>
                    <button style={styles.qtyBtn} onClick={() => setAddonQty((q) => Math.max(0, q - 1))} aria-label="Remove add-on">
                      −
                    </button>
                    <span style={styles.qtyValue}>{addonQty}</span>
                    <button
                      style={styles.qtyBtn}
                      onClick={() => setAddonQty((q) => Math.min(totalSandwiches, q + 1))}
                      aria-label="Add add-on"
                      disabled={addonQty >= totalSandwiches}
                    >
                      +
                    </button>
                  </div>
                </div>
                {totalSandwiches === 0 && <p style={styles.hintText}>Add a choripan first to unlock this.</p>}
              </section>

              <section style={styles.ticketSection}>
                <div style={styles.ticket}>
                  <div style={styles.ticketHeaderRow}>
                    <span style={styles.ticketLabel}>Requisition</span>
                    <span style={styles.ticketCode}>{genOrderCode(orders.length + 1)}</span>
                  </div>

                  {totalSandwiches === 0 ? (
                    <p style={styles.emptyTicket}>Nothing on the slip yet. Pick your heat above.</p>
                  ) : (
                    <div style={styles.ticketLines}>
                      {SPICE_LEVELS.filter((s) => qtys[s.id] > 0).map((s) => (
                        <div style={styles.ticketLine} key={s.id}>
                          <span>
                            {qtys[s.id]}× {s.symbol} — {s.name}
                          </span>
                        </div>
                      ))}
                      <div style={styles.ticketLine}>
                        <span>Subtotal ({totalSandwiches} choripan{totalSandwiches > 1 ? "s" : ""})</span>
                        <span style={styles.mono}>${sandwichCost}</span>
                      </div>
                      {addonQty > 0 && (
                        <div style={styles.ticketLine}>
                          <span>
                            {addonQty}× {ADDON.name}
                          </span>
                          <span style={styles.mono}>${addonCost}</span>
                        </div>
                      )}
                      {creditApplied > 0 && (
                        <div style={styles.ticketLine}>
                          <span>Referral credit applied</span>
                          <span style={styles.mono}>−${creditApplied}</span>
                        </div>
                      )}
                      <div style={styles.ticketDivider} />
                      <div style={styles.ticketTotal}>
                        <span>Total</span>
                        <span style={styles.mono}>${total}</span>
                      </div>
                    </div>
                  )}

                  <div style={styles.formGrid}>
                    <Field label="Name">
                      <input style={styles.input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
                    </Field>
                    <Field label="Phone">
                      <input style={styles.input} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="For pickup/delivery texts" />
                      {ownCredit > 0 && <span style={styles.creditHint}>${ownCredit} credit on this number — applied automatically</span>}
                    </Field>

                    <Field label="Fulfillment">
                      <div style={styles.toggleRow}>
                        <button
                          style={{ ...styles.toggleBtn, ...(mode === "pickup" ? styles.toggleBtnActive : {}) }}
                          onClick={() => setMode("pickup")}
                        >
                          Pickup
                        </button>
                        <button
                          style={{ ...styles.toggleBtn, ...(mode === "delivery" ? styles.toggleBtnActive : {}) }}
                          onClick={() => setMode("delivery")}
                        >
                          Delivery
                        </button>
                      </div>
                    </Field>

                    <Field label="Time">
                      <select style={styles.input} value={when} onChange={(e) => setWhen(e.target.value)}>
                        {PICKUP_WINDOWS.map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>
                    </Field>

                    {mode === "delivery" && (
                      <Field label="Delivery address" full>
                        <input style={styles.input} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, unit, city" />
                      </Field>
                    )}

                    <Field label="Referred by (friend's phone)">
                      <input
                        style={styles.input}
                        value={referralCode}
                        onChange={(e) => setReferralCode(e.target.value)}
                        placeholder="Optional — they get $2 off automatically"
                      />
                    </Field>

                    <Field label="Notes (optional)" full>
                      <input style={styles.input} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Allergies, extra napkins, gate code..." />
                    </Field>
                  </div>

                  {error && <p style={styles.errorText}>{error}</p>}

                  <button style={styles.submitBtn} onClick={submitOrder} disabled={submitting}>
                    {submitting ? "Sending to the kitchen…" : "Send order"}
                  </button>
                  <p style={styles.paymentNote}>Payment settled by Venmo/cash on pickup — I'll confirm by text.</p>
                </div>
              </section>
            </>
          )}
        </main>
      ) : (
        <KitchenRail orders={orders} onRefresh={refresh} />
      )}

      <footer style={styles.footer}>Breaking Bread · made to order · this page is shared with anyone who has the link</footer>
    </div>
  );
}

function SpiceTile({ item, qty, onChange }) {
  return (
    <div style={styles.tile}>
      <div style={styles.tileTop}>
        <span style={styles.tileNumber}>{item.number}</span>
        <span style={styles.tileWeight}>$7</span>
      </div>
      <div style={styles.tileSymbol}>{item.symbol}</div>
      <div style={styles.tileName}>{item.name}</div>
      <div style={styles.tileDesc}>{item.desc}</div>
      <div style={styles.qtyRow}>
        <button style={styles.qtyBtn} onClick={() => onChange(-1)} aria-label={`Remove ${item.name}`}>
          −
        </button>
        <span style={styles.qtyValue}>{qty}</span>
        <button style={styles.qtyBtn} onClick={() => onChange(1)} aria-label={`Add ${item.name}`}>
          +
        </button>
      </div>
    </div>
  );
}

function Field({ label, children, full }) {
  return (
    <label style={{ ...styles.field, ...(full ? { gridColumn: "1 / -1" } : {}) }}>
      <span style={styles.fieldLabel}>{label}</span>
      {children}
    </label>
  );
}

function ConfirmationCard({ order, onNew }) {
  return (
    <div style={styles.confirmWrap}>
      <div style={styles.confirmTicket}>
        <span style={styles.tileNumber}>Confirmed</span>
        <div style={styles.confirmCode}>{order.code}</div>
        <p style={styles.confirmText}>
          Thanks, {order.name.split(" ")[0]}. Your order is in for {order.when_slot?.toLowerCase() === "asap" ? "ASAP" : order.when_slot}
          {order.mode === "delivery" ? ` — delivery to ${order.address}.` : " — pickup."}
        </p>
        <div style={styles.ticketLines}>
          {order.lines.map((l, i) => (
            <div style={styles.ticketLine} key={i}>
              <span>
                {l.qty}× {l.symbol} — {l.name}
              </span>
            </div>
          ))}
          <div style={styles.ticketLine}>
            <span>Subtotal</span>
            <span style={styles.mono}>${order.sandwich_cost}</span>
          </div>
          {order.addon_qty > 0 && (
            <div style={styles.ticketLine}>
              <span>
                {order.addon_qty}× {ADDON.name}
              </span>
              <span style={styles.mono}>${order.addon_cost}</span>
            </div>
          )}
          {order.credit_applied > 0 && (
            <div style={styles.ticketLine}>
              <span>Referral credit applied</span>
              <span style={styles.mono}>−${order.credit_applied}</span>
            </div>
          )}
          <div style={styles.ticketDivider} />
          <div style={styles.ticketTotal}>
            <span>Total</span>
            <span style={styles.mono}>${order.total}</span>
          </div>
        </div>
        <p style={styles.paymentNote}>I'll text {order.phone} to confirm the time.</p>
        <div style={styles.referralBox}>
          <div style={styles.referralLabel}>Your number is your referral code</div>
          <div style={styles.referralCode}>{order.phone}</div>
          <p style={styles.referralText}>
            {order.referral_code
              ? "Thanks for using a referral — your friend just got $2 credited automatically for their next order."
              : "Share your phone number. When a friend enters it as their referral, you get $2 credited automatically for your next order."}
          </p>
        </div>
        <button style={styles.submitBtn} onClick={onNew}>
          Place another order
        </button>
      </div>
    </div>
  );
}

function KitchenRail({ orders, onRefresh }) {
  return (
    <main style={styles.main}>
      <section style={styles.ticketSection}>
        <div style={styles.railHeaderRow}>
          <h2 style={styles.sectionTitle}>Ticket rail</h2>
          <button style={styles.refreshBtn} onClick={onRefresh}>
            Refresh
          </button>
        </div>
        {orders.length === 0 ? (
          <p style={styles.emptyTicket}>No orders yet. New ones show up here as they come in — visible to anyone with this link.</p>
        ) : (
          <div style={styles.railGrid}>
            {orders
              .slice()
              .reverse()
              .map((o) => (
                <div style={styles.railTicket} key={o.id}>
                  <div style={styles.ticketHeaderRow}>
                    <span style={styles.ticketCode}>{o.code}</span>
                    <span style={styles.mono}>{new Date(o.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <div style={styles.railName}>{o.name}</div>
                  <div style={styles.railMeta}>
                    {o.mode === "delivery" ? `Delivery · ${o.address}` : "Pickup"} · {o.when_slot} · {o.phone}
                  </div>
                  <div style={styles.ticketLines}>
                    {o.lines.map((l, i) => (
                      <div style={styles.ticketLine} key={i}>
                        <span>
                          {l.qty}× {l.symbol} — {l.name}
                        </span>
                      </div>
                    ))}
                    {o.addon_qty > 0 && (
                      <div style={styles.ticketLine}>
                        <span>
                          {o.addon_qty}× {ADDON.name}
                        </span>
                      </div>
                    )}
                  </div>
                  {o.notes && <div style={styles.railNotes}>Note: {o.notes}</div>}
                  {o.credit_applied > 0 && <div style={styles.railNotes}>Credit applied: −${o.credit_applied}</div>}
                  {o.referral_code && <div style={styles.railNotes}>Referred by: {o.referral_code} (+$2 credited to them)</div>}
                  <div style={styles.ticketTotal}>
                    <span>Total</span>
                    <span style={styles.mono}>${o.total}</span>
                  </div>
                </div>
              ))}
          </div>
        )}
      </section>
    </main>
  );
}

// ---- Design tokens ----
const COLORS = {
  charcoal: "#1C1815",
  charcoal2: "#242019",
  cream: "#F1E6CF",
  creamDim: "#D9CBAA",
  gold: "#C9973F",
  ember: "#A8321C",
  olive: "#5C6B4F",
  line: "rgba(241,230,207,0.14)",
};

const fontImports = `
@import url('https://fonts.googleapis.com/css2?family=Oswald:wght@400;500;600;700&family=Work+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');
* { box-sizing: border-box; }
body { margin: 0; }
button { font-family: inherit; cursor: pointer; }
button:disabled { opacity: 0.35; cursor: not-allowed; }
input, select { font-family: inherit; }
`;

const styles = {
  page: {
    minHeight: "100vh",
    background: COLORS.charcoal,
    color: COLORS.cream,
    fontFamily: "'Work Sans', sans-serif",
    display: "flex",
    flexDirection: "column",
  },
  header: {
    borderBottom: `1px solid ${COLORS.line}`,
    background: `linear-gradient(180deg, ${COLORS.charcoal2}, ${COLORS.charcoal})`,
  },
  headerInner: { maxWidth: 900, margin: "0 auto", padding: "28px 20px 20px" },
  wordmarkRow: { display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16 },
  elementLogo: { display: "flex", alignItems: "baseline", gap: 10 },
  elementNumber: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: COLORS.gold, letterSpacing: 1 },
  elementSymbol: {
    fontFamily: "'Oswald', sans-serif",
    fontWeight: 700,
    fontSize: 34,
    color: COLORS.cream,
    letterSpacing: 1,
  },
  elementName: {
    fontFamily: "'Oswald', sans-serif",
    fontWeight: 500,
    fontSize: 20,
    color: COLORS.creamDim,
    textTransform: "uppercase",
    letterSpacing: 2,
  },
  nav: { display: "flex", gap: 8 },
  navBtn: {
    background: "transparent",
    border: `1px solid ${COLORS.line}`,
    color: COLORS.creamDim,
    padding: "8px 14px",
    borderRadius: 4,
    fontSize: 13,
    fontFamily: "'IBM Plex Mono', monospace",
  },
  navBtnActive: { borderColor: COLORS.gold, color: COLORS.gold },
  tagline: { marginTop: 10, color: COLORS.creamDim, fontSize: 15, maxWidth: 480 },
  main: { flex: 1, maxWidth: 900, margin: "0 auto", padding: "32px 20px 60px", width: "100%" },
  sectionTitle: {
    fontFamily: "'Oswald', sans-serif",
    fontSize: 15,
    textTransform: "uppercase",
    letterSpacing: 3,
    color: COLORS.gold,
    marginBottom: 16,
  },
  menuSection: { marginBottom: 32 },
  menuGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    gap: 14,
  },
  tile: {
    border: `1px solid ${COLORS.line}`,
    borderRadius: 6,
    padding: 16,
    background: COLORS.charcoal2,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  tileTop: { display: "flex", justifyContent: "space-between", fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: COLORS.creamDim },
  tileNumber: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: COLORS.creamDim, letterSpacing: 1 },
  tileWeight: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: COLORS.gold },
  tileSymbol: { fontFamily: "'Oswald', sans-serif", fontWeight: 700, fontSize: 40, color: COLORS.cream, lineHeight: 1 },
  tileName: { fontFamily: "'Oswald', sans-serif", fontWeight: 500, fontSize: 15, color: COLORS.gold, marginTop: 2 },
  tileDesc: { fontSize: 13, color: COLORS.creamDim, minHeight: 34 },
  qtyRow: { display: "flex", alignItems: "center", gap: 10, marginTop: 8 },
  qtyBtn: {
    width: 30,
    height: 30,
    borderRadius: 4,
    border: `1px solid ${COLORS.line}`,
    background: "transparent",
    color: COLORS.cream,
    fontSize: 16,
  },
  qtyValue: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 15, minWidth: 18, textAlign: "center" },
  addonSection: { marginBottom: 32 },
  addonRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    border: `1px solid ${COLORS.line}`,
    borderRadius: 6,
    padding: "14px 16px",
    background: COLORS.charcoal2,
  },
  addonName: { fontFamily: "'Oswald', sans-serif", fontSize: 15, color: COLORS.cream },
  addonPrice: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: COLORS.olive, marginTop: 2 },
  hintText: { fontSize: 12, color: COLORS.creamDim, marginTop: 8 },
  ticketSection: {},
  ticket: {
    border: `1px dashed ${COLORS.creamDim}`,
    borderRadius: 6,
    padding: 24,
    background: COLORS.charcoal2,
  },
  ticketHeaderRow: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  ticketLabel: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: COLORS.creamDim, textTransform: "uppercase", letterSpacing: 2 },
  ticketCode: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 14, color: COLORS.ember, fontWeight: 500 },
  emptyTicket: { color: COLORS.creamDim, fontSize: 14 },
  ticketLines: { display: "flex", flexDirection: "column", gap: 6, fontSize: 14 },
  ticketLine: { display: "flex", justifyContent: "space-between" },
  ticketDivider: { borderTop: `1px solid ${COLORS.line}`, margin: "8px 0" },
  ticketTotal: { display: "flex", justifyContent: "space-between", fontFamily: "'Oswald', sans-serif", fontSize: 17, color: COLORS.gold },
  mono: { fontFamily: "'IBM Plex Mono', monospace" },
  formGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 20 },
  field: { display: "flex", flexDirection: "column", gap: 4 },
  fieldLabel: { fontSize: 11, textTransform: "uppercase", letterSpacing: 1.5, color: COLORS.creamDim },
  creditHint: { fontSize: 11, color: COLORS.olive, marginTop: 2 },
  input: {
    background: COLORS.charcoal,
    border: `1px solid ${COLORS.line}`,
    borderRadius: 4,
    padding: "9px 10px",
    color: COLORS.cream,
    fontSize: 14,
    outline: "none",
  },
  toggleRow: { display: "flex", gap: 8 },
  toggleBtn: {
    flex: 1,
    padding: "9px 10px",
    borderRadius: 4,
    border: `1px solid ${COLORS.line}`,
    background: "transparent",
    color: COLORS.creamDim,
    fontSize: 13,
  },
  toggleBtnActive: { borderColor: COLORS.olive, color: COLORS.cream, background: "rgba(92,107,79,0.25)" },
  errorText: { color: COLORS.ember, fontSize: 13, marginTop: 12 },
  submitBtn: {
    width: "100%",
    marginTop: 18,
    padding: "13px 16px",
    borderRadius: 4,
    border: "none",
    background: COLORS.ember,
    color: COLORS.cream,
    fontFamily: "'Oswald', sans-serif",
    fontWeight: 600,
    fontSize: 15,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  paymentNote: { fontSize: 12, color: COLORS.creamDim, marginTop: 10, textAlign: "center" },
  confirmWrap: { display: "flex", justifyContent: "center" },
  confirmTicket: {
    border: `1px dashed ${COLORS.gold}`,
    borderRadius: 6,
    padding: 28,
    background: COLORS.charcoal2,
    maxWidth: 460,
    width: "100%",
    textAlign: "left",
  },
  confirmCode: { fontFamily: "'Oswald', sans-serif", fontWeight: 700, fontSize: 30, color: COLORS.gold, margin: "6px 0 12px" },
  confirmText: { fontSize: 14, color: COLORS.creamDim, marginBottom: 16 },
  referralBox: {
    marginTop: 16,
    padding: "14px 16px",
    borderRadius: 6,
    border: `1px solid ${COLORS.olive}`,
    background: "rgba(92,107,79,0.15)",
    textAlign: "center",
  },
  referralLabel: { fontSize: 11, textTransform: "uppercase", letterSpacing: 1.5, color: COLORS.creamDim },
  referralCode: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 20, color: COLORS.cream, margin: "4px 0" },
  referralText: { fontSize: 12, color: COLORS.creamDim },
  railHeaderRow: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  refreshBtn: {
    background: "transparent",
    border: `1px solid ${COLORS.line}`,
    color: COLORS.creamDim,
    padding: "6px 12px",
    borderRadius: 4,
    fontSize: 12,
    fontFamily: "'IBM Plex Mono', monospace",
  },
  railGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 },
  railTicket: {
    border: `1px solid ${COLORS.line}`,
    borderRadius: 6,
    padding: 16,
    background: COLORS.charcoal2,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  railName: { fontFamily: "'Oswald', sans-serif", fontSize: 16, color: COLORS.cream },
  railMeta: { fontSize: 12, color: COLORS.creamDim },
  railNotes: { fontSize: 12, color: COLORS.gold, fontStyle: "italic" },
  footer: {
    borderTop: `1px solid ${COLORS.line}`,
    padding: "16px 20px",
    textAlign: "center",
    fontSize: 12,
    color: COLORS.creamDim,
    fontFamily: "'IBM Plex Mono', monospace",
  },
};
