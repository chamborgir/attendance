import { useRef, useState } from "react";
import { Check, ImagePlus, LoaderCircle, Shirt, X } from "lucide-react";
import { Modal } from "../lib/ui.jsx";
import { compressImage, kb } from "../lib/image.js";
import { MERCH_SIZES } from "../lib/register.js";

// From the final size chart (inches). 3XL costs extra.
const SIZE_INFO = {
    XS: 'Chest 39"',
    S: 'Chest 41"',
    M: 'Chest 42½"',
    L: 'Chest 44½"',
    XL: 'Chest 46"',
    "2XL": 'Chest 48"',
    "3XL": 'Chest 52"',
};
const SIZE_FEE = { "3XL": 100 }; // extra pesos on top of the shirt price
const CUSTOM_SIZE_FEE = 100;

// Event shirt for the registration form.
// value: { size: '', receipt: null | { blob, ext, size, originalSize, preview } }
export default function MerchPicker({
    value,
    onChange,
    disabled,
    onError,
    showProof = true,
    groupLabel = "Event shirt (lanyard included)",
    lanyardIncluded = true,
}) {
    const [open, setOpen] = useState(false);
    const [packing, setPacking] = useState(false);
    const fileRef = useRef(null);
    const customSize = MERCH_SIZES.includes(value.size) ? "" : value.size;
    const sizeFee =
        SIZE_FEE[value.size] ??
        (customSize ? CUSTOM_SIZE_FEE : 0);

    const choose = (size) => {
        onChange((v) => ({ ...v, size }));
        setOpen(false);
    };

    const clearReceipt = () => {
        onChange((v) => {
            if (v.receipt?.preview) URL.revokeObjectURL(v.receipt.preview);
            return { ...v, receipt: null };
        });
        if (fileRef.current) fileRef.current.value = "";
    };

    const pick = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setPacking(true);
        try {
            const out = await compressImage(file);
            onChange((v) => {
                if (v.receipt?.preview) URL.revokeObjectURL(v.receipt.preview);
                return {
                    ...v,
                    receipt: {
                        ...out,
                        size: out.blob.size,
                        preview: URL.createObjectURL(out.blob),
                    },
                };
            });
        } catch (err) {
            clearReceipt();
            onError?.(err.message);
        } finally {
            setPacking(false);
        }
    };

    return (
        <div className="field-group merch">
            <span className="group-label">{groupLabel}</span>
            <button
                type="button"
                className="merch-btn"
                onClick={() => setOpen(true)}
                disabled={disabled}
            >
                <Shirt size={18} aria-hidden="true" />
                {value.size
                    ? `Shirt size ${value.size}${sizeFee ? ` (+₱${sizeFee})` : ""}`
                    : "Choose your shirt size"}
                <span className="muted small-text">
                    {value.size ? "Change" : "Required"}
                </span>
            </button>

            {showProof && value.size && (
                <>
                    <span className="group-label">
                        Proof of payment for the shirt
                    </span>
                    <input
                        ref={fileRef}
                        id="merch-proof"
                        className="sr"
                        type="file"
                        accept="image/*"
                        onChange={pick}
                        disabled={disabled || packing}
                    />
                    {!value.receipt ? (
                        <label
                            htmlFor="merch-proof"
                            className={"dropzone" + (packing ? " busy" : "")}
                        >
                            {packing ? (
                                <LoaderCircle
                                    size={22}
                                    className="spin"
                                    aria-hidden="true"
                                />
                            ) : (
                                <ImagePlus size={22} aria-hidden="true" />
                            )}
                            <span>
                                {packing
                                    ? "Shrinking your picture"
                                    : "Attach the receipt for the shirt (separate from your registration receipt)"}
                            </span>
                        </label>
                    ) : (
                        <div className="proof-preview">
                            <img
                                src={value.receipt.preview}
                                alt="Your proof of payment for the shirt"
                            />
                            <div>
                                <strong>Ready to send</strong>
                                <span className="muted small-text">
                                    Reduced from{" "}
                                    {kb(value.receipt.originalSize)} to{" "}
                                    {kb(value.receipt.size)}
                                </span>
                            </div>
                            <button
                                type="button"
                                className="icon-btn"
                                onClick={clearReceipt}
                                disabled={disabled}
                                aria-label="Remove shirt receipt"
                            >
                                <X size={18} aria-hidden="true" />
                            </button>
                        </div>
                    )}
                </>
            )}

            <Modal
                open={open}
                onClose={() => setOpen(false)}
                title="Choose your shirt size"
                actions={
                    <button type="button" onClick={() => setOpen(false)}>
                        Close
                    </button>
                }
            >
                <img
                    className="size-chart"
                    src="/size-chart.png"
                    alt="Size chart: width and length in inches for each shirt size"
                    loading="lazy"
                />
                <div className="size-grid" role="group" aria-label="Shirt size">
                    {MERCH_SIZES.map((s) => (
                        <button
                            key={s}
                            type="button"
                            className={
                                "size-btn" + (value.size === s ? " on" : "")
                            }
                            aria-pressed={value.size === s}
                            onClick={() => choose(s)}
                        >
                            <span className="size-name">
                                {value.size === s && (
                                    <Check size={16} aria-hidden="true" />
                                )}
                                {s}
                            </span>
                            {SIZE_INFO[s] && (
                                <span className="size-dim">{SIZE_INFO[s]}</span>
                            )}
                            {SIZE_FEE[s] && (
                                <span className="size-fee">
                                    +₱{SIZE_FEE[s]}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
                <label>
                    4XL and above (enter your size)
                    <input
                        type="text"
                        value={customSize}
                        maxLength={20}
                        placeholder="For example, 4XL or 5XL"
                        aria-label="4XL and above shirt size"
                        onChange={(e) =>
                            onChange((v) => ({ ...v, size: e.target.value }))
                        }
                        onBlur={(e) => {
                            const size = e.target.value.trim().toUpperCase();
                            onChange((v) => ({ ...v, size }));
                        }}
                        disabled={disabled}
                    />
                    <span className="muted small-text">+₱100</span>
                </label>
                <p className="muted small-text">
                    3XL and 4XL+ sizes cost ₱100 more.
                    {lanyardIncluded && " Your lanyard is already included."}
                </p>
            </Modal>
        </div>
    );
}
