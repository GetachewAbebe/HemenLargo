import React, { useMemo, useState } from "react";
import { Check, FlaskConical } from "lucide-react";
import { soundFX } from "../../utils/audio";
import { createRecordId } from "../../utils/ids";

const FORMULA_PRESETS = [
  {
    id: "largo",
    match: ["largo", "ላርጎ", "soap"],
    name: "Liquid soap",
    localName: "Largo · multipurpose",
    color: "#0d9488",
    defaultPricePerLiter: 60,
    costPerLiter: 35,
    ingredients: [
      { name: "SLES (foaming agent)", ratio: 0.08, unit: "kg" },
      { name: "Sulfonic acid / LABSA", ratio: 0.06, unit: "kg" },
      { name: "Caustic soda", ratio: 0.01, unit: "kg" },
      { name: "Salt (thickener)", ratio: 0.035, unit: "kg" },
      { name: "CDEA foam booster", ratio: 0.01, unit: "kg" },
      { name: "Perfume", ratio: 0.003, unit: "L" },
    ],
  },
  {
    id: "barikina",
    match: ["berekina", "barikina", "bleach", "በረኪና"],
    name: "Bleach",
    localName: "Berekina · chlorine",
    color: "#0284c7",
    defaultPricePerLiter: 50,
    costPerLiter: 28,
    ingredients: [
      { name: "Sodium hypochlorite", ratio: 0.10, unit: "L" },
      { name: "Soda ash (stabilizer)", ratio: 0.02, unit: "kg" },
      { name: "Treated water", ratio: 0.88, unit: "L" },
    ],
  },
  {
    id: "softener",
    match: ["softener", "laundry"],
    name: "Fabric softener",
    localName: "Softener · floral",
    color: "#8b5cf6",
    defaultPricePerLiter: 80,
    costPerLiter: 38,
    ingredients: [
      { name: "Softener flakes", ratio: 0.05, unit: "kg" },
      { name: "Fragrance oil", ratio: 0.015, unit: "L" },
      { name: "Purified water", ratio: 0.935, unit: "L" },
    ],
  },
];

function createProductionExpenseRecord(batchSizeLiters, formulaName, totalCost, costPerLiter, currency) {
  return {
    id: createRecordId("exp-prod"),
    date: new Date().toISOString(),
    title: `Chemicals for ${batchSizeLiters} L ${formulaName}`,
    category: "Chemical",
    amount: totalCost,
    litersBought: batchSizeLiters,
    pricePerLiter: costPerLiter,
    unit: "L",
    paymentMethod: "Cash",
    notes: `Mixed batch: ${batchSizeLiters} L @ ${costPerLiter} ${currency}/L`,
  };
}

const BATCH_SIZES = [100, 200, 400];

const fmt = (value, digits = 0) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

const findTank = (products, formula) =>
  products.find((p) => {
    const text = `${p.name || ""} ${p.localName || ""} ${p.category || ""}`.toLowerCase();
    return formula.match.some((word) => text.includes(word));
  });

/** Plans a mixing batch, then refills the chosen tank and records the chemical cost as an expense. */
export default function BatchProductionWidget({ products = [], currency = "ETB", onRestockLiters, onAddExpense }) {
  const [formulaId, setFormulaId] = useState("largo");
  const [liters, setLiters] = useState(200);
  const [tankChoice, setTankChoice] = useState(null);
  const [costInput, setCostInput] = useState(null);
  const [done, setDone] = useState(null);

  const formula = FORMULA_PRESETS.find((f) => f.id === formulaId) || FORMULA_PRESETS[0];
  const suggestedTank = useMemo(() => findTank(products, formula), [products, formula]);
  const tank = products.find((p) => p.id === tankChoice) || suggestedTank || null;
  const costPerLiter = costInput === null ? formula.costPerLiter : parseFloat(costInput) || 0;
  const size = Math.max(0, Number(liters) || 0);
  const retailRate = Number(tank?.pricePerLiter) || formula.defaultPricePerLiter;
  const totalCost = Math.round(size * costPerLiter);
  const totalRetail = Math.round(size * retailRate);
  const profit = totalRetail - totalCost;
  const margin = totalRetail > 0 ? Math.round((profit / totalRetail) * 100) : 0;
  const canMix = Boolean(tank && size > 0 && onRestockLiters);

  const pickFormula = (id) => {
    soundFX.playPop();
    setFormulaId(id);
    setTankChoice(null);
    setCostInput(null);
    setDone(null);
  };

  const mix = () => {
    if (!canMix) return;
    soundFX.playCheckoutChime();
    onRestockLiters(tank.id, size, costPerLiter);
    onAddExpense?.(createProductionExpenseRecord(size, formula.name.toLowerCase(), totalCost, costPerLiter, currency));
    setDone({ liters: size, tank: tank.name });
  };

  return (
    <div className="pp">
      <div className="pp-controls">
        <div className="form-group">
          <span className="form-label">What are you mixing?</span>
          <div className="option-cards">
            {FORMULA_PRESETS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`option-card${formulaId === f.id ? " is-selected" : ""}`}
                aria-pressed={formulaId === f.id}
                onClick={() => pickFormula(f.id)}
              >
                <span className="option-card-mark" style={{ background: f.color }} />
                <span className="option-card-text">
                  <strong>{f.name}</strong>
                  <small>{f.localName}</small>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="pp-fields">
          <div className="form-group">
            <label className="form-label" htmlFor="pp-liters">
              Batch size (L)
            </label>
            <input
              id="pp-liters"
              type="number"
              min="1"
              step="any"
              className="form-input"
              value={liters}
              onChange={(e) => setLiters(e.target.value)}
            />
            <div className="chip-row">
              {BATCH_SIZES.map((v) => (
                <button key={v} type="button" className={`chip${size === v ? " is-selected" : ""}`} onClick={() => setLiters(v)}>
                  {v} L
                </button>
              ))}
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="pp-tank">
              Pour into tank
            </label>
            <select
              id="pp-tank"
              className="form-input"
              value={tank?.id || ""}
              onChange={(e) => setTankChoice(e.target.value || null)}
            >
              {!tank && <option value="">Choose a tank…</option>}
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {fmt(p.stockLiters, 1)} L now
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="pp-cost">
              Chemical cost / L ({currency})
            </label>
            <input
              id="pp-cost"
              type="number"
              min="0"
              step="any"
              className="form-input"
              value={costInput ?? formula.costPerLiter}
              onChange={(e) => setCostInput(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="pp-recipe">
        <span className="form-label">Recipe for {fmt(size)} L</span>
        <ul>
          {formula.ingredients.map((ing) => (
            <li key={ing.name}>
              <span>{ing.name}</span>
              <strong>
                {fmt(ing.ratio * size, 1)} {ing.unit}
              </strong>
            </li>
          ))}
        </ul>
      </div>

      <div className="modal-summary">
        <div>
          <span>Chemical cost</span>
          <strong>
            {fmt(totalCost)} {currency}
          </strong>
        </div>
        <div>
          <span>Sells for ({fmt(retailRate, 2)} / L)</span>
          <strong>
            {fmt(totalRetail)} {currency}
          </strong>
        </div>
        <div>
          <span>Expected profit</span>
          <strong className={profit < 0 ? "profit-loss" : "pp-profit"}>
            {profit >= 0 ? "+" : ""}
            {fmt(profit)} · {margin}%
          </strong>
        </div>
      </div>

      <div className="pp-action">
        {done ? (
          <span className="set-saved">
            <Check size={16} /> Added {fmt(done.liters)} L to {done.tank} and recorded the chemical cost.
          </span>
        ) : (
          <span className="input-hint">
            This adds the liters to the tank and records {fmt(totalCost)} {currency} as a chemical expense.
          </span>
        )}
        <button type="button" className="ui-btn ui-btn--primary" disabled={!canMix} onClick={mix}>
          <FlaskConical size={16} /> Mix {fmt(size)} L{tank ? ` into ${tank.name}` : ""}
        </button>
      </div>
    </div>
  );
}
