import { createRecordId } from "../utils/ids";
import { getProductSalePrice } from "./productPricing";
import { amharicName } from "../utils/productName";

// Domain service for sales, inventory deductions, and credit conversions

export const deductStockForSale = (products, saleItems) => {
  const quantities = new Map();
  for (const item of saleItems) {
    quantities.set(item.productId, (quantities.get(item.productId) || 0) + (Number(item.liters) || 0));
  }

  return products.map((prod) => {
    const litersSold = quantities.get(prod.id);
    if (litersSold) {
      const newStock = Math.max(0, prod.stockLiters - litersSold);
      const newSold = (prod.soldLiters || 0) + litersSold;
      return {
        ...prod,
        stockLiters: Number(newStock.toFixed(2)),
        soldLiters: Number(newSold.toFixed(2)),
      };
    }
    return prod;
  });
};

export const restoreStockForVoidedSale = (products, saleItems) => {
  const quantities = new Map();
  for (const item of saleItems || []) {
    quantities.set(item.productId, (quantities.get(item.productId) || 0) + (Number(item.liters) || 0));
  }

  return products.map((prod) => {
    const litersRestored = quantities.get(prod.id);
    if (litersRestored) {
      const restoredStock = Number((prod.stockLiters + litersRestored).toFixed(2));
      const restoredSold = Number(Math.max(0, (prod.soldLiters || 0) - litersRestored).toFixed(2));
      return {
        ...prod,
        stockLiters: restoredStock,
        soldLiters: restoredSold,
      };
    }
    return prod;
  });
};

// A sale line for `liters` of `product`, priced with its 1 L / 0.5 L prices.
export const buildSaleLine = (product, liters) => {
  const totalPrice = getProductSalePrice(product, liters);
  return {
    productId: product.id,
    name: amharicName(product),
    localName: product.localName,
    pricePerLiter: Number((totalPrice / liters).toFixed(2)),
    costPerLiter: product.costPerLiter,
    liters: Number(liters.toFixed(2)),
    totalPrice,
    totalCost: Number((liters * product.costPerLiter).toFixed(2)),
    color: product.color,
    scent: product.scent,
  };
};

// Net liters per product between two versions of a sale: positive takes more from the tank.
export const saleStockChanges = (oldItems = [], newItems = []) => {
  const changes = new Map();
  const add = (items, sign) => {
    for (const item of items || []) {
      const liters = Number(item.liters) || 0;
      changes.set(item.productId, (changes.get(item.productId) || 0) + sign * liters);
    }
  };
  add(newItems, 1);
  add(oldItems, -1);
  for (const [id, liters] of changes) {
    const rounded = Number(liters.toFixed(3));
    if (rounded === 0) changes.delete(id);
    else changes.set(id, rounded);
  }
  return changes;
};

/**
 * Applies an edited sale to tank stock. Returns { products } or { error } when a tank
 * does not hold the extra liters. Mirrors the update_sale database function.
 */
export const applySaleEditToStock = (products, oldItems, newItems) => {
  const changes = saleStockChanges(oldItems, newItems);
  for (const [productId, liters] of changes) {
    if (liters <= 0) continue;
    const product = products.find((p) => p.id === productId);
    if (!product) return { error: "A product in this sale no longer exists." };
    if ((Number(product.stockLiters) || 0) < liters) {
      return { error: `Only ${(Number(product.stockLiters) || 0).toFixed(1)} L of ${amharicName(product)} left in the tank.` };
    }
  }
  return {
    products: products.map((product) => {
      const liters = changes.get(product.id);
      if (!liters) return product;
      return {
        ...product,
        stockLiters: Number(((Number(product.stockLiters) || 0) - liters).toFixed(2)),
        soldLiters: Number(Math.max(0, (Number(product.soldLiters) || 0) + liters).toFixed(2)),
      };
    }),
  };
};

export const calculateCartTotals = (cart = [], discountAmount = 0, byocDiscountActive = false, byocFlatDiscount = 5) => {
  const totalLiters = cart.reduce((acc, item) => acc + (Number(item.liters) || 0), 0);
  const grossSubtotal = cart.reduce((acc, item) => acc + (Number(item.totalPrice ?? item.total) || 0), 0);
  const totalCost = cart.reduce((acc, item) => acc + (Number(item.totalCost) || 0), 0);
  const byocDiscountVal = byocDiscountActive ? byocFlatDiscount : 0;
  const numDiscount = parseFloat(discountAmount) || 0;
  const totalDiscount = byocDiscountVal + numDiscount;
  const finalTotal = Math.max(0, grossSubtotal - totalDiscount);
  // Negative when a discount takes the sale below cost: a loss must not be reported as zero profit.
  const estimatedProfit = finalTotal - totalCost;

  return {
    totalLiters: Number(totalLiters.toFixed(2)),
    grossSubtotal: Number(grossSubtotal.toFixed(2)),
    totalCost: Number(totalCost.toFixed(2)),
    byocDiscountVal: Number(byocDiscountVal.toFixed(2)),
    totalDiscount: Number(totalDiscount.toFixed(2)),
    finalTotal: Number(finalTotal.toFixed(2)),
    estimatedProfit: Number(estimatedProfit.toFixed(2)),
  };
};

export const applyDebtRepayment = (debt, paymentAmount, paymentMethod = "Cash", note = "") => {
  const remainingBalance = Math.max(
    0,
    Number(debt.remainingBalance ?? debt.totalAmount - (debt.paidAmount || 0))
  );
  const amount = Math.min(remainingBalance, Math.max(0, parseFloat(paymentAmount) || 0));
  if (amount === 0) return debt;
  const newPaid = Number(((debt.paidAmount || 0) + amount).toFixed(2));
  const newRemaining = Math.max(0, Number((remainingBalance - amount).toFixed(2)));
  const newStatus = newRemaining <= 0 ? "Settled" : "Partially Paid";
  const newPayment = {
    id: createRecordId("pay"),
    date: new Date().toISOString(),
    amount,
    paymentMethod,
    note,
  };

  return {
    ...debt,
    paidAmount: newPaid,
    remainingBalance: newRemaining,
    status: newStatus,
    payments: [newPayment, ...(debt.payments || [])],
  };
};
