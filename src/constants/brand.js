// The shop's name and what it sells, as shown in the app.
export const SHOP_NAME = "ሄመን ላርጎ";
export const SHOP_LINE = "ላርጎ እና በረኪና";

// Shops saved before the rename still carry the old name; show the new one instead.
export const currentShopName = (saved) => (!saved?.trim() || /sukie|ሱቄ/i.test(saved) ? SHOP_NAME : saved);
