import React, { useState, useMemo } from "react";
import { AlertTriangle, Coins, Droplets, PackagePlus, Search, TrendingUp } from "lucide-react";
import StatCard from "./common/StatCard";
import { useApp } from "../context";
import ProductCard from "./inventory/ProductCard";
import RestockModal from "./inventory/RestockModal";
import AddProductModal from "./inventory/AddProductModal";
import EditProductModal from "./inventory/EditProductModal";
import { useNow } from "../hooks/useNow";
import { dailyLiters } from "../services/dashboardStats";
import { calculateInventoryMetrics } from "../services/inventoryService";
import { createRecordId } from "../utils/ids";
import { BEREKINA, LARGO, amharicCategory, amharicName, missingProductNames, productSearchText } from "../utils/productName";

export default function InventoryView(props) {
  const context = useApp();
  const products = props.products ?? context.products;
  const currency = props.currency ?? context.currency;
  const onUpdateProduct = props.onUpdateProduct ?? context.handleUpdateProduct;
  const onAddProduct = props.onAddProduct ?? context.handleAddProduct;
  const onDeleteProduct = props.onDeleteProduct ?? context.handleDeleteProduct;
  const onRestockLiters = props.onRestockLiters ?? context.handleRestockLiters;
  const onCorrectStock = props.onCorrectStock ?? context.handleCorrectStock;

  const sales = context.sales;
  const calendarSystem = context.config?.calendarSystem || "ethiopian";
  const now = useNow(60_000);

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");

  // Modal States
  const [isRestockModalOpen, setIsRestockModalOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // Selected product for restock / edit
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [restockLiters, setRestockLiters] = useState("");
  const [restockCost, setRestockCost] = useState("");

  // New Product Form State
  const [newProduct, setNewProduct] = useState({
    category: LARGO,
    color: "#0d9488",
    pricePerLiter: "",
    pricePerHalfLiter: "",
    costPerLiter: "",
    stockLiters: "",
    minStockAlert: 40,
  });

  const missingNames = missingProductNames(products);
  const openAdd = () => {
    setNewProduct((current) => ({ ...current, category: missingNames[0] }));
    setIsAddModalOpen(true);
  };

  // Edit Product Form State
  const [editForm, setEditForm] = useState(null);

  // Metrics using inventoryService
  const {
    totalLitersInStock,
    totalStockCostValue,
    totalPotentialRetail,
    lowStockCount,
  } = useMemo(() => calculateInventoryMetrics(products), [products]);

  // Unique categories
  const categories = useMemo(() => {
    const set = new Set(products.map((p) => amharicCategory(p.category)).filter(Boolean));
    return ["All", ...Array.from(set)];
  }, [products]);

  // With one ላርጎ and one በረኪና there is nothing to search for.
  const canSearch = products.length > 2;

  // Filtered products
  const filteredProducts = useMemo(() => {
    if (!canSearch) return products;
    const q = (searchQuery || "").toLowerCase();
    return products.filter((p) => {
      const matchSearch =
        productSearchText(p).includes(q) ||
        (p.scent && p.scent.toLowerCase().includes(q));

      const matchCat = categoryFilter === "All" || amharicCategory(p.category) === categoryFilter;
      return matchSearch && matchCat;
    });
  }, [products, canSearch, searchQuery, categoryFilter]);
  const daysByProduct = useMemo(
    () => new Map(products.map((p) => [p.id, dailyLiters(sales, p, now, 14, calendarSystem)])),
    [products, sales, now, calendarSystem],
  );

  // Restock Open
  const handleOpenRestock = (product) => {
    setSelectedProduct(product);
    setRestockLiters("");
    setRestockCost(product.costPerLiter || "");
    setIsRestockModalOpen(true);
  };

  // Submit Restock
  const handleSubmitRestock = (e) => {
    e.preventDefault();
    if (!selectedProduct || !restockLiters) return;
    onRestockLiters(
      selectedProduct.id,
      parseFloat(restockLiters),
      restockCost ? parseFloat(restockCost) : null
    );
    setIsRestockModalOpen(false);
  };

  // Open Edit
  const handleOpenEdit = (product) => {
    setSelectedProduct(product);
    setEditForm({ ...product, name: amharicName(product), category: amharicCategory(product.category), measuredLiters: String(product.stockLiters) });
    setIsEditModalOpen(true);
  };

  // Save Edit
  const handleSaveEdit = (e) => {
    e.preventDefault();
    if (!editForm) return;
    const name = amharicName({ name: editForm.name });
    const current = products.find((p) => p.id === editForm.id);
    if (!current) return;
    if (products.some((p) => p.id !== current.id && amharicName(p) === name) && name !== amharicName(current)) {
      window.alert(`You already have ${name}.`);
      return;
    }
    const { measuredLiters, ...details } = editForm;
    onUpdateProduct({ ...details, name, localName: name, stockLiters: current.stockLiters, soldLiters: current.soldLiters });
    // Only when the owner typed a new amount; sales made while the form was open are kept.
    if (measuredLiters !== "" && Number(measuredLiters) !== Number(selectedProduct.stockLiters)) {
      onCorrectStock(current.id, Number(measuredLiters));
    }
    setIsEditModalOpen(false);
  };

  // Create Product
  const handleCreateProduct = (e) => {
    e.preventDefault();
    const id = createRecordId("soap");
    const isBerekina = newProduct.category === BEREKINA;
    const created = {
      id,
      name: isBerekina ? BEREKINA : LARGO,
      localName: isBerekina ? BEREKINA : LARGO,
      category: isBerekina ? BEREKINA : LARGO,
      scent: "",
      color: isBerekina ? "#0284c7" : "#0d9488",
      pricePerLiter: parseFloat(newProduct.pricePerLiter) || 0,
      pricePerHalfLiter: parseFloat(newProduct.pricePerHalfLiter) || 0,
      costPerLiter: parseFloat(newProduct.costPerLiter) || 0,
      stockLiters: parseFloat(newProduct.stockLiters) || 0,
      minStockAlert: parseFloat(newProduct.minStockAlert) || 40,
      soldLiters: 0,
      description: "",
    };
    onAddProduct(created);
    setIsAddModalOpen(false);
    // Reset form
    setNewProduct({
      category: LARGO,
      color: "#0d9488",
      pricePerLiter: "",
      pricePerHalfLiter: "",
      costPerLiter: "",
      stockLiters: "",
      minStockAlert: 40,
    });
  };

  const handleDelete = (product) => {
    if (window.confirm(`Delete "${amharicName(product)}"? Its sales history is kept.`)) {
      onDeleteProduct(product.id);
    }
  };

  const money = (value) =>
    (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });

  const stats = [
    {
      hero: true,
      icon: Droplets,
      label: "Liquid in tanks",
      value: totalLitersInStock.toLocaleString("en-US"),
      unit: "L",
      sub: `${products.length} ${products.length === 1 ? "product" : "products"}`,
    },
    {
      icon: Coins,
      tone: "var(--accent-purple)",
      label: "Stock value at cost",
      value: money(totalStockCostValue),
      unit: currency,
      sub: "What the stock cost you",
    },
    {
      icon: TrendingUp,
      tone: "var(--accent-emerald)",
      label: "Stock value at retail",
      value: money(totalPotentialRetail),
      unit: currency,
      sub: "If every liter sells",
    },
    {
      icon: AlertTriangle,
      tone: lowStockCount > 0 ? "var(--accent-amber)" : "var(--accent-emerald)",
      label: "Tanks to refill",
      value: lowStockCount,
      unit: lowStockCount === 1 ? "tank" : "tanks",
      sub: lowStockCount > 0 ? "At or below their alert level" : "All tanks are above alert level",
    },
  ];

  return (
    <div className="pg-page animate-fade">
      <div className="stat-grid">
        {stats.map(({ label, ...stat }) => (
          <StatCard key={label} label={label} {...stat} />
        ))}
      </div>

      {(canSearch || missingNames.length > 0) && (
        <div className="sh-toolbar">
          {canSearch && (
            <div className="rg-search sh-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                placeholder="Search by name or scent"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search products"
              />
            </div>
          )}
          {canSearch && categories.length > 2 && (
            <div className="rg-segment" role="radiogroup" aria-label="Category">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={categoryFilter === c}
                  className={categoryFilter === c ? "is-selected" : ""}
                  onClick={() => setCategoryFilter(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          {missingNames.length > 0 && (
            <button type="button" className="ui-btn ui-btn--primary pg-toolbar-end" onClick={openAdd}>
              <PackagePlus size={17} /> Add product
            </button>
          )}
        </div>
      )}

      {filteredProducts.length === 0 ? (
        <div className="ui-card pg-empty">
          <PackagePlus size={28} />
          <strong>{products.length === 0 ? "No products yet" : "No products match"}</strong>
          <span>
            {products.length === 0
              ? "Add your first soap or bleach to start selling."
              : "Try a different search or category."}
          </span>
          {products.length === 0 && (
            <button type="button" className="ui-btn ui-btn--primary" onClick={openAdd}>
              Add product
            </button>
          )}
        </div>
      ) : (
        <div className="inv-grid">
          {filteredProducts.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              days={daysByProduct.get(p.id)}
              currency={currency}
              onRefill={handleOpenRestock}
              onEdit={handleOpenEdit}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      {/* Restock Modal */}
      <RestockModal
        isOpen={isRestockModalOpen}
        onClose={() => setIsRestockModalOpen(false)}
        product={selectedProduct}
        restockLiters={restockLiters}
        setRestockLiters={setRestockLiters}
        restockCost={restockCost}
        setRestockCost={setRestockCost}
        onSubmit={handleSubmitRestock}
        currency={currency}
      />

      {/* Add Product Modal */}
      <AddProductModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        newProduct={newProduct}
        availableNames={missingNames}
        setNewProduct={setNewProduct}
        onSubmit={handleCreateProduct}
        currency={currency}
      />

      {/* Edit Product Modal */}
      <EditProductModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        editForm={editForm}
        setEditForm={setEditForm}
        onSubmit={handleSaveEdit}
        currency={currency}
      />
    </div>
  );
}
