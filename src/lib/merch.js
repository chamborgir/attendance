export const MERCH_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];

export const MERCH_PRICES = { shirt: 350, lanyard: 100 };
export const MERCH_ITEMS = ["shirt", "lanyard"];

export const isMerchSize = (size) =>
    typeof size === "string" &&
    (MERCH_SIZES.includes(size) || /^(?:[4-9]|[1-9]\d+)XL$/.test(size));

export const requiresSizeFeeProof = (size) => {
    const match = typeof size === "string" && /^(\d+)XL$/i.exec(size.trim());
    return Boolean(match && Number(match[1]) >= 3);
};

export const merchTotal = (items, size) =>
    items.reduce((total, item) => total + (MERCH_PRICES[item] || 0), 0) +
    (items.includes("shirt") && requiresSizeFeeProof(size) ? 100 : 0);

export const merchOrderTotal = (order) =>
    order.reduce((total, line) => total + merchOrderLineTotal(line), 0);

export const merchOrderLineTotal = ({ item, size = "", quantity }) =>
    (MERCH_PRICES[item] +
        (item === "shirt" && requiresSizeFeeProof(size) ? 100 : 0)) *
    quantity;

export const merchOrderItems = (order) => [
    ...new Set(order.map(({ item }) => item)),
];

export const merchOrderSummary = (order) =>
    order
        .map(({ item, size, quantity }) => {
            const name =
                item === "shirt"
                    ? `Shirt${size ? ` (${size})` : " (size not selected)"}`
                    : "Lanyard";
            return `${quantity} × ${name}`;
        })
        .join(", ");

export const merchOrderSizeSummary = (order) =>
    order
        .filter(({ item }) => item === "shirt")
        .map(({ size, quantity }) => `${size} × ${quantity}`)
        .join(", ");

export const merchOrderFromSelections = (shirtSizes, lanyardQuantity) => {
    const sizes = [...new Set(shirtSizes)];
    const order = sizes.map((size) => ({
        item: "shirt",
        size,
        quantity: shirtSizes.filter((selectedSize) => selectedSize === size)
            .length,
    }));
    if (lanyardQuantity > 0)
        order.push({ item: "lanyard", quantity: lanyardQuantity });
    return order;
};
