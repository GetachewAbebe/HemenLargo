// Domain service for product tank inventory and valuations

export const calculateInventoryMetrics = (products = []) => {
  const totalLitersInStock = products.reduce((acc, p) => acc + (p.stockLiters || 0), 0);
  const totalStockCostValue = products.reduce((acc, p) => acc + ((p.stockLiters || 0) * (p.costPerLiter || 0)), 0);
  const totalPotentialRetail = products.reduce((acc, p) => acc + ((p.stockLiters || 0) * (p.pricePerLiter || 0)), 0);
  const lowStockCount = products.filter((p) => (p.stockLiters || 0) <= (p.minStockAlert || 40)).length;

  return {
    totalLitersInStock: Number(totalLitersInStock.toFixed(1)),
    totalStockCostValue: Number(totalStockCostValue.toFixed(2)),
    totalPotentialRetail: Number(totalPotentialRetail.toFixed(2)),
    lowStockCount,
  };
};

// Weighted-average cost: the liters already in the tank keep their old cost and the
// new batch adds its own, so profit on remaining stock stays accurate after a restock.
export const blendCostPerLiter = (currentStock, currentCost, addedLiters, batchCostPerLiter) => {
  const stock = Math.max(0, Number(currentStock) || 0);
  const added = Math.max(0, Number(addedLiters) || 0);
  const oldCost = Number(currentCost) || 0;
  if (batchCostPerLiter == null || !Number.isFinite(Number(batchCostPerLiter))) return oldCost;
  const newCost = Number(batchCostPerLiter);
  if (stock + added <= 0) return newCost;
  return Number(((stock * oldCost + added * newCost) / (stock + added)).toFixed(2));
};

// Sets a tank to the liters measured. Returns the change to send, so sales made on other
// devices in the meantime are kept.
export const correctProductStock = (products, productId, measuredLiters) => {
  const product = products.find((p) => p.id === productId);
  const measured = Number(measuredLiters);
  if (!product || !Number.isFinite(measured) || measured < 0) return { products, change: 0 };
  const change = Number((measured - (Number(product.stockLiters) || 0)).toFixed(2));
  if (change === 0) return { products, change };
  return {
    change,
    products: products.map((p) => (p.id === productId ? { ...p, stockLiters: Number(measured.toFixed(2)) } : p)),
  };
};

export const restockProductStock = (products, productId, litersToAdd, batchCost) => {
  const liters = parseFloat(litersToAdd) || 0;
  const cost = batchCost === "" || batchCost == null ? null : parseFloat(batchCost);

  return products.map((p) => {
    if (p.id === productId) {
      return {
        ...p,
        stockLiters: Number(((p.stockLiters || 0) + liters).toFixed(2)),
        costPerLiter: blendCostPerLiter(p.stockLiters, p.costPerLiter, liters, Number.isFinite(cost) ? cost : null),
      };
    }
    return p;
  });
};

const NOT_ENOUGH = "There aren't enough liters left in the tank for this change.";

const changeRefill = (products, restocks, restockId, applyTo) => {
  const refill = restocks.find((r) => r.id === restockId);
  if (!refill) return { error: "This refill no longer exists." };
  const product = products.find((p) => p.id === refill.productId);
  if (!product) return { error: "This product no longer exists." };
  const updated = applyTo(refill);
  const change = (updated ? updated.liters : 0) - refill.liters;
  const stockLiters = Number(((Number(product.stockLiters) || 0) + change).toFixed(2));
  if (change < 0 && stockLiters < 0) return { error: NOT_ENOUGH };
  return {
    stockLiters,
    products: products.map((p) => (p.id === product.id ? { ...p, stockLiters } : p)),
    restocks: updated ? restocks.map((r) => (r.id === restockId ? updated : r)) : restocks.filter((r) => r.id !== restockId),
  };
};

// Correcting a refill moves the tank by the difference. Returns { products, restocks, stockLiters } or { error }.
export const editRefill = (products, restocks, restockId, { liters, date }) => {
  const amount = Number(liters);
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Type the liters that were added." };
  return changeRefill(products, restocks, restockId, (refill) => ({ ...refill, liters: amount, date: date || refill.date }));
};

// Deleting a refill takes its liters back out of the tank.
export const deleteRefill = (products, restocks, restockId) => changeRefill(products, restocks, restockId, () => null);
