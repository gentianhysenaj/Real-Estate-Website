/* Down payment and mortgage calculator for GTA buyers (calculators page).
   Rules as checked on Dec 11, 2026:
   - Minimum down payment (FCAC): 5% of the first $500k, 10% of the part from $500k to $1.5M, 20% at $1.5M or more.
   - Mortgage insurance (CMHC homeowner premium table), needed under 20% down; insured price must be under $1.5M.
     30-year amortization on an insured loan only for a first-time buyer or a new build (CMHC Home Start), +0.20% premium.
     Ontario charges 8% retail sales tax on the premium, paid at closing, not added to the loan.
   - Ontario land transfer tax (one or two single family homes) and first-time buyer refund up to $4,000.
   - Toronto municipal land transfer tax (rates from Apr 1, 2026) and first-time buyer rebate up to $4,475.
   - Stress test: the higher of the contract rate plus 2% or 5.25%. */
(() => {
  const $ = id => document.getElementById(id);
  if (!$("dp")) return;
  const money = new Intl.NumberFormat("en-CA", {style: "currency", currency: "CAD", maximumFractionDigits: 0});
  const num = id => parseFloat($(id).value.replace(/[^\d.]/g, "")) || 0;
  const fmt = v => money.format(Math.round(v));
  const pct = v => (+v.toFixed(2)) + "%";

  const minDown = p => p >= 1500000 ? p * .2 : p <= 500000 ? p * .05 : 25000 + (p - 500000) * .1;
  const premiumRate = ltv => ltv <= .65 ? .6 : ltv <= .75 ? 1.7 : ltv <= .8 ? 2.4 : ltv <= .85 ? 2.8 : ltv <= .9 ? 3.1 : 4.0;
  const brackets = (v, list) => { let tax = 0, low = 0;
    for (const [top, rate] of list) { if (v <= low) break; tax += (Math.min(v, top) - low) * rate; low = top; }
    return tax; };
  const ONTARIO = [[55000, .005], [250000, .01], [400000, .015], [2000000, .02], [Infinity, .025]];
  const TORONTO = [[55000, .005], [250000, .01], [400000, .015], [2000000, .02], [3000000, .025], [4000000, .044],
                   [5000000, .0545], [10000000, .065], [20000000, .0755], [Infinity, .086]];
  const payment = (loan, rate, years) => { const n = years * 12; if (!loan) return 0;
    if (!rate) return loan / n; const i = Math.pow(1 + rate / 200, 1 / 6) - 1; return loan * i / (1 - Math.pow(1 + i, -n)); };

  let downTouched = false;
  const calc = () => {
    const price = num("d-price"), rate = Math.min(num("d-rate"), 30), legal = num("d-legal");
    const first = $("d-first").value === "yes", newBuild = $("d-new").value === "yes", toronto = $("d-city").value === "toronto";
    const min = minDown(price);
    if (!downTouched) $("d-down").value = Math.round(min).toLocaleString("en-CA");
    const down = Math.min(num("d-down"), price), loanBase = price - down;
    const insured = price > 0 && down < price * .2 && price < 1500000;
    let years = +$("d-amort").value, amortNote = "";
    if (years === 30 && insured && !first && !newBuild) { years = 25; amortNote = "With under 20% down, 30 years is only for first-time buyers or new builds, so this uses 25."; }
    $("d-amort-note").textContent = amortNote;
    const pRate = insured ? premiumRate(loanBase / price) + (years === 30 ? .2 : 0) : 0;
    const prem = loanBase * pRate / 100, pst = prem * .08, loan = loanBase + prem;
    let ltt = brackets(price, ONTARIO), mltt = toronto ? brackets(price, TORONTO) : 0;
    const lttSave = first ? Math.min(ltt, 4000) : 0, mlttSave = first && toronto ? Math.min(mltt, 4475) : 0;
    ltt -= lttSave; mltt -= mlttSave;
    const cash = down + ltt + mltt + pst + legal;
    const qRate = Math.max(rate + 2, 5.25);

    let note = "";
    if (down < min - 1) note = `Below the minimum of ${fmt(min)} for this price.`;
    else if (price >= 1500000) note = "At $1.5 million or more, lenders need 20% down and mortgage insurance isn't available.";
    $("d-down-note").textContent = note;
    $("d-down").setAttribute("aria-invalid", down < min - 1 ? "true" : "false");

    $("d-cash").textContent = fmt(cash);
    $("d-o-min").textContent = fmt(min);
    $("d-o-pct").textContent = price ? pct(down / price * 100) : "0%";
    $("d-o-down").textContent = fmt(down);
    $("d-o-ltt").textContent = fmt(ltt) + (lttSave ? ` (after ${fmt(lttSave)} refund)` : "");
    $("d-row-mltt").hidden = !toronto;
    $("d-o-mltt").textContent = fmt(mltt) + (mlttSave ? ` (after ${fmt(mlttSave)} rebate)` : "");
    $("d-o-pst").textContent = fmt(pst);
    $("d-o-legal").textContent = fmt(legal);
    $("d-o-prate").textContent = insured ? pct(pRate) : "none";
    $("d-o-prem").textContent = fmt(prem);
    $("d-o-loan").textContent = fmt(loan);
    $("d-o-pay").textContent = fmt(payment(loan, rate, years)) + ` (${years} years)`;
    $("d-o-qrate").textContent = pct(qRate);
    $("d-o-qpay").textContent = fmt(payment(loan, qRate, years));

    let nudge = "";
    if (insured) nudge = `Putting 20% down (${fmt(price * .2)}) would skip ${fmt(prem + pst)} in mortgage insurance and its tax.`;
    else if (lttSave + mlttSave) nudge = `As a first-time buyer you save ${fmt(lttSave + mlttSave)} in land transfer tax.`;
    else if (toronto) nudge = `Buying in Toronto adds ${fmt(mltt)} of city land transfer tax on top of Ontario's.`;
    $("d-nudge").textContent = nudge;
  };

  ["d-price", "d-down", "d-rate", "d-legal"].forEach(id => {
    const el = $(id);
    el.addEventListener("input", () => { if (id === "d-down") downTouched = el.value.trim() !== ""; calc(); });
    if (id !== "d-rate") el.addEventListener("blur", () => { const v = num(id); el.value = v ? Math.round(v).toLocaleString("en-CA") : (id === "d-down" ? "" : "0"); if (id === "d-down" && !v) { downTouched = false; calc(); } });
  });
  ["d-city", "d-first", "d-new", "d-amort"].forEach(id => $(id).addEventListener("change", calc));
  calc();
})();
