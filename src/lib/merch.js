export const MERCH_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];

export const isMerchSize = (size) =>
    typeof size === "string" &&
    (MERCH_SIZES.includes(size) || /^(?:[4-9]|[1-9]\d+)XL$/.test(size));

export const requiresSizeFeeProof = (size) => {
    const match = typeof size === "string" && /^(\d+)XL$/i.exec(size.trim());
    return Boolean(match && Number(match[1]) >= 3);
};
